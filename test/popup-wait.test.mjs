import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { marketStyles } from '../src/market-styles.mjs';

const origin = 'http://sulimarket-popup-fixture.invalid';
const waiting = 'Жду ответа вкладки...';
const idle = {
    site: 'ozon', count: 5, sorted: false, busy: false, keepSorted: false,
    showButton: true, lastSeconds: 15, customSeconds: 0
};
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
const fixtureFiles = new Map([
    ...['popup.html', 'popup.js', 'popup.css', 'brand.css', 'sort-ui.js'].map(name => [name, '../src/' + name]),
    ...['button.js', 'focus.js', 'energy-dots.css', 'primitives.css'].map(name => ['vendor/' + name, '../vendor/energy-dots/' + name]),
    ['fonts/InterVariable.woff2', '../assets/fonts/InterVariable.woff2']
]);
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function mount(theme, run) {
    const context = await browser.newContext({
        colorScheme: theme, viewport: { width: 390, height: 700 }, serviceWorkers: 'block'
    });
    try {
        await context.routeWebSocket('**/*', socket => socket.close());
        await context.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            const path = url.pathname.slice(1) || 'popup.html';
            const file = fixtureFiles.get(path);
            if (!file) return route.fulfill({ status: 404, body: '' });
            return route.fulfill({
                body: await readFile(new URL(file, import.meta.url)),
                contentType: mime[path.split('.').at(-1)]
            });
        });
        await context.addInitScript(initial => {
            window.calls = [];
            window.replies = [];
            window.state = initial;
            window.heldCommands = {};
            window.chrome = {
                runtime: { getManifest: () => ({ version: 'fixture' }) },
                tabs: {
                    query: async () => [{ id: 101, url: 'https://www.ozon.ru/fixture' }],
                    async sendMessage(tab, message) {
                        window.calls.push({ tab, ...message });
                        if (!window.heldCommands[message.command]) return window.state;
                        return new Promise((resolve, reject) => {
                            window.replies.push({
                                command: message.command,
                                respond: (state, error) => error ? reject(new Error(error)) : resolve(state)
                            });
                        });
                    }
                }
            };
        }, idle);
        const page = await context.newPage();
        page.setDefaultTimeout(2700);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(origin);
        await page.locator('#controls').waitFor();
        await run(page);
        assert.deepEqual(errors, []);
    } finally {
        await context.close();
    }
}

const waitForReply = (page, command, count) => page.waitForFunction(([op, length]) =>
    window.replies.filter(reply => reply.command === op).length === length, [command, count]);

const resolve = (page, command, index, state, error) => page.evaluate(([op, i, data, message]) =>
    window.replies.filter(reply => reply.command === op)[i].respond(data, message), [command, index, state, error]);

const settled = page => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function capture(page, name) {
    const dir = process.env.SULIMARKET_POPUP_PROOF_DIR;
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    await page.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' });
}

for (const theme of ['light', 'dark']) {
    test(`a delayed action announces waiting, can fail, and retries the same preset (${theme})`, async () => {
        await mount(theme, async page => {
            const choice = page.getByRole('button', { name: '3 с', exact: true });
            const status = page.getByRole('status');
            const alert = page.locator('#error');
            await capture(page, theme + '-idle');
            await page.evaluate(() => { window.heldCommands.load = true; });
            await choice.click();
            await waitForReply(page, 'load', 1);
            await status.getByText(waiting, { exact: true }).waitFor();
            assert.equal(await choice.getAttribute('aria-disabled'), 'true');
            await capture(page, theme + '-waiting');
            await choice.evaluate(button => button.click());
            await settled(page);
            assert.equal(await page.evaluate(() => window.calls.filter(call => call.command === 'load').length), 1);
            await resolve(page, 'load', 0, null, 'Fixture: no tab listener');
            await alert.getByText('Не удалось начать догрузку товаров.', { exact: false }).waitFor();
            await status.getByText('Загружено 5', { exact: false }).waitFor();
            assert.equal(await choice.getAttribute('aria-disabled'), null);
            assert.equal(await choice.evaluate(button => document.activeElement === button), true);
            await capture(page, theme + '-error');

            await choice.press('Enter');
            await waitForReply(page, 'load', 2);
            await status.getByText(waiting, { exact: true }).waitFor();
            // Subsequent status polls must see the same accepted operation.
            await page.evaluate(() => { window.state.busy = true; });
            await resolve(page, 'load', 1, { ...idle, busy: true });
            await alert.waitFor({ state: 'hidden' });
            await status.getByText('Догружаю товары.', { exact: false }).waitFor();
            const stop = page.getByRole('button', { name: 'Хватит, сортировать' });
            await stop.waitFor();
            assert.equal(await stop.evaluate(button => document.activeElement === button), true);
            await capture(page, theme + '-accepted');
            const calls = await page.evaluate(() => window.calls.filter(call => call.command === 'load'));
            assert.equal(calls.length, 2);
            assert.deepEqual(calls[0], calls[1]);
        });
    });
}

for (const stale of ['success','failure']) {
    test(`a late status ${stale} cannot overwrite the result of a newer action`, async () => {
        await mount('light', async page => {
            await page.evaluate(() => { window.heldCommands.status = true; window.heldCommands.sort = true; });
            await waitForReply(page, 'status', 1);
            await page.locator('#sort').click();
            await waitForReply(page, 'sort', 1);
            const sorted = { ...idle, sorted: true, count: 42, top: 87019 };
            await page.evaluate(state => { window.state = state; }, sorted);
            await resolve(page, 'sort', 0, sorted);
            await page.getByRole('status').getByText('42').waitFor();
            const staleState = { ...idle, sorted: true, count: 99, top: 10 };
            await resolve(page, 'status', 0, staleState, stale === 'failure' ? 'Fixture: old poll failed' : null);
            await settled(page);
            assert.match(await page.getByRole('status').textContent(), /42/);
            assert.doesNotMatch(await page.getByRole('status').textContent(), /99/);
            assert.equal(await page.locator('#error').isHidden(), true);
            await capture(page, 'late-status-' + stale);
        });
    });
}

for (const moveAway of [false, true]) {
    test(`restore returns to sort only if focus stayed on restore (moved away: ${moveAway})`, async () => {
        await mount('light', async page => {
            await page.evaluate(() => { window.heldCommands.status = true; window.heldCommands.restore = true; });
            await waitForReply(page, 'status', 1);
            await resolve(page, 'status', 0, { ...idle, sorted: true, top: 12 });
            await page.locator('#restore:enabled').waitFor();
            for (let i = 0; i < 12 && !await page.locator('#restore:focus').count(); i++) await page.keyboard.press('Tab');
            assert.equal(await page.locator('#restore:focus').count(), 1);
            await page.keyboard.press('Enter');
            await waitForReply(page, 'restore', 1);
            if (moveAway) await page.keyboard.press('Tab');
            const next = await page.evaluate(() => document.activeElement.id);
            if (moveAway) assert.ok(next && next !== 'restore');
            await resolve(page, 'restore', 0, idle);
            await page.locator('#restore:disabled').waitFor();
            await settled(page);
            assert.equal(await page.evaluate(() => document.activeElement.id), moveAway ? next : 'sort');
        });
    });
}

for (const theme of ['light', 'dark']) {
    test(`skipping the rating prompt returns focus without another sort (${theme})`, async () => {
        await mount(theme, async page => {
            await page.evaluate(() => {
                Object.assign(window.state, { sorted: true, top: 123, sortCount: 3 });
            });
            await page.locator('#sort').press('Enter');
            const skip = page.locator('#rate-skip');
            await skip.waitFor();
            await page.evaluate(() => { window.state.rateAsked = true; });
            await page.locator('#rate-go').focus();
            await page.keyboard.press('Tab');
            assert.equal(await skip.evaluate(node => node.matches(':focus')), true);
            await page.keyboard.press('Enter');
            await page.locator('#rate').waitFor({ state: 'hidden' });
            await settled(page);
            assert.equal(await page.evaluate(() => document.activeElement.id), 'sort');
            assert.equal(await page.locator('#sort').evaluate(node => node.matches(':focus-visible')), true);
            assert.equal(await page.evaluate(() => window.calls.filter(call => call.command === 'sort').length), 1);
            assert.equal(await page.locator('#restore').isEnabled(), true);
            await page.keyboard.press('Tab');
            assert.equal(await page.evaluate(() => document.activeElement.matches('[data-seconds]')), true);
        });
    });
}

test('the popup keeps one size for both duration inputs and one for service text', async () => {
    await mount('light', async page => {
        const sizes = () => page.locator('.segments').evaluate(row => [
            getComputedStyle(row.querySelector('.ed-segment-option')).fontSize,
            getComputedStyle(row.querySelector('#seconds')).fontSize
        ]);
        assert.deepEqual(await sizes(), ['15px', '15px']);
        await page.locator('.segments').evaluate(row => row.style.setProperty('--ssm-popup-duration-font-size', '16px'));
        assert.deepEqual(await sizes(), ['16px', '16px']);

        const sharedMessageSize = await page.evaluate(() => {
            const notices = ['#error', '#rate p'].map(selector => document.querySelector(selector));
            const sheet = Array.from(document.styleSheets).find(sheet => sheet.href.endsWith('/popup.css'));
            const rules = Array.from(sheet.cssRules).filter(rule =>
                rule instanceof CSSStyleRule && rule.style.fontSize &&
                notices.every(node => node.matches(rule.selectorText)));
            return { values: notices.map(node => getComputedStyle(node).fontSize), rules: rules.length };
        });
        assert.deepEqual(sharedMessageSize, { values: ['14px', '14px'], rules: 1 });
    });
});

test('one scoped market style keeps both numeric roles tabular', async () => {
    const css = await readFile(new URL('../src/market.css', import.meta.url), 'utf8');
    const { shadow } = marketStyles('', '', '', css, '');
    await mount('light', async page => {
        const result = await page.evaluate(css => {
            const host = document.body.appendChild(document.createElement('div'));
            const root = host.attachShadow({ mode: 'open' });
            root.innerHTML = '<button class="fab"><span class="badge">123</span></button><label class="custom"><input type="number" value="180"></label>';
            const style = root.appendChild(document.createElement('style'));
            style.textContent = css;
            const figures = ['.badge', '.custom input'].map(selector => root.querySelector(selector));
            const rules = Array.from(style.sheet.cssRules).filter(rule =>
                rule instanceof CSSStyleRule && rule.style.fontVariantNumeric === 'tabular-nums' &&
                figures.every(node => node.matches(rule.selectorText)));
            return { values: figures.map(node => getComputedStyle(node).fontVariantNumeric), rules: rules.length };
        }, shadow);
        assert.deepEqual(result, { values: ['tabular-nums', 'tabular-nums'], rules: 1 });
    });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const shared = readFileSync(new URL('../src/sort-ui.js', import.meta.url), 'utf8');
const source = readFileSync(new URL('../src/popup-bridge.js', import.meta.url), 'utf8');
function setup() {
    const calls = [];
    const values = {};
    let listener;
    const scope = {
        site: { id: 'ozon', capture() {}, isSorted: () => false, visibleCount: () => 20, isListing: () => true },
        lastResult: null, scrollRun: null, listingProgress: null,
        listingState() {
            return {
                site: scope.site.id,
                sorted: Boolean(scope.lastResult),
                count: scope.lastResult?.count ?? scope.site.visibleCount(),
                top: scope.lastResult?.top ?? 0,
                progress: scope.listingProgress,
                stoppable: Boolean(scope.scrollRun)
            };
        },
        store: { get: (key, fallback) => values[key] ?? fallback, set: (key, value) => { values[key] = value; } },
        ui: { keepSorted: () => true, setKeepSorted: value => calls.push(['keep', value]), setVisible: value => calls.push(['show', value]) },
        actions: Object.fromEntries(['sort', 'stopScroll', 'restore', 'scrollAndSort'].map(name => [name, (...args) => calls.push([name, ...args])])),
        chrome: { runtime: { id: 'our-extension', onMessage: { addListener(fn) { listener = fn; } } } }
    };
    vm.runInNewContext(shared + "\n" + source, scope);
    return {
        calls, scope, values,
        send(command, extra = {}, id = 'our-extension') {
            let response;
            listener({ channel: 'sulimarket:popup', command, ...extra }, { id }, value => { response = value; });
            return response;
        }
    };
}

test('messages from another extension and another channel have no effect', () => {
    const bridge = setup();
    assert.equal(bridge.send('sort', {}, 'another-extension'), undefined);
    assert.equal(bridge.send('sort', { channel: 'other' }), undefined);
    assert.deepEqual(bridge.calls, []);
});

test('timed loading accepts whole seconds within the core limit only', () => {
    const bridge = setup();
    for (const seconds of [0, -1, 181, 1.5, '5', null, Infinity]) {
        assert.ok(bridge.send('load', { seconds }).error);
    }
    assert.deepEqual(bridge.calls, []);
    bridge.send('load', { seconds: 8, custom: true });
    assert.deepEqual(bridge.calls, [['scrollAndSort', 8]]);
    assert.equal(bridge.values.duration.customSeconds, 8);
    assert.equal(bridge.send('load', { seconds: 5, custom: true }).duration.custom, true);
    assert.equal(bridge.send('load', { seconds: 5 }).duration.custom, false);
});

test('busy work cannot be replaced by sort, restore or a second load', () => {
    const bridge = setup();
    bridge.scope.scrollRun = { stop: false };
    bridge.send('sort'); bridge.send('restore'); bridge.send('load', { seconds: 3 });
    assert.deepEqual(bridge.calls, []);
    bridge.send('stop');
    assert.deepEqual(bridge.calls, [['stopScroll']]);
});

test('preference values must be booleans and persist through the existing store', () => {
    const bridge = setup();
    bridge.send('keep', { value: 'false' }); bridge.send('show', { value: null });
    assert.deepEqual(bridge.calls, []);
    bridge.send('keep', { value: false }); bridge.send('show', { value: false });
    assert.equal(bridge.values.keepSorted, false);
    assert.equal(bridge.values.showButton, false);
    assert.deepEqual(bridge.calls, [['keep', false], ['show', true]]);
});

test('popup status uses the current core result, without fabricated values', () => {
    const bridge = setup();
    bridge.scope.lastResult = { count: 72, top: 87019 };
    const state = bridge.send('status');
    assert.equal(state.count, 72); assert.equal(state.top, 87019);
    bridge.scope.lastResult = null;
    assert.equal(bridge.send('status').count, 20);
    assert.equal(bridge.send('unknown'), undefined);
});

test('the rating ask is saved as shown once the popup reports it, and the counter comes from the core store', () => {
    const bridge = setup();
    let state = bridge.send('status');
    assert.equal(state.sortCount, 0); assert.equal(state.rateAsked, false);
    bridge.values.sortCount = 3;
    assert.equal(bridge.send('status').sortCount, 3);
    state = bridge.send('rated');
    assert.equal(bridge.values.rateAsked, true);
    assert.equal(state.rateAsked, true);
});


test('the popup applies a saved custom interval after editing ends', () => {
    const popup = readFileSync(new URL('../src/popup.js', import.meta.url), 'utf8');
    const elements = new Map();
    function element(selector) {
        if (!elements.has(selector)) {
            elements.set(selector, {
                value: '', hidden: true, addEventListener() {}, setAttribute() {}, toggleAttribute() {},
                getRootNode: () => document, dataset: {}
            });
        }
        return elements.get(selector);
    }
    const document = { activeElement: null, querySelector: element, querySelectorAll: () => [] };
    const scope = vm.createContext({ document, chrome: {
        runtime: { getManifest: () => ({ version: '0' }) },
        tabs: { query: () => new Promise(() => {}) }
    } });
    vm.runInContext(`${shared}\n${popup}`, scope);
    const draw = seconds => vm.runInContext(`render({ site: 'ozon', count: 10,
        duration: { seconds: ${seconds}, custom: true, customSeconds: ${seconds} } })`, scope);
    const input = element('#seconds');
    draw(7);
    assert.equal(input.value, 7);
    document.activeElement = input;
    input.value = '11';
    draw(12);
    assert.equal(input.value, '11');
    document.activeElement = null;
    draw(12);
    assert.equal(input.value, 12);
});

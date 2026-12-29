const $ = selector => document.querySelector(selector);
function countMarkup(count, forms) {
    const formatted = formatNumber(count);
    const node = document.createElement('strong');
    node.textContent = formatted;
    return [node, counted(count, forms).slice(formatted.length)];
}
// Ask for a store rating once, after the third sort the user asked for; "asked" is saved the moment the ask shows.
const RATE_AFTER_SORTS = 3;
let rateShown = false;
let tabId;
let lastState;
let pendingCount = 0;
let actionRevision = 0;
let readingStatus = false;
let listingWaiting = false;
let queue = Promise.resolve();
const listingCommands = new Set(['sort', 'restore', 'load', 'stop']);
const listingControls = document.querySelectorAll('#sort, #restore, #stop, #loading button, #seconds');
const renderDuration = wireDuration(document.querySelectorAll('[data-seconds]'), $('#seconds'), $('#play'), $('#seconds-error'),
    (seconds, custom) => send('load', custom ? { seconds, custom } : { seconds }));

function render(state) {
    $('footer').hidden = true;
    $('#controls').hidden = false;
    $('#other').hidden = true;
    $('#site').hidden = false;
    $('#site').textContent = state.site === 'ozon' ? 'Ozon' : 'Wildberries';
    const focused = document.activeElement;
    const progress = state.progress ?? (state.busy ? { main: 'Догружаю товары. Затем отсортирую.', sub: '' } : null);
    const stoppable = state.stoppable ?? (state.busy && !state.progress);
    const copy = listingCopy({ ...state, progress });
    const sort = $('#sort');
    const stop = $('#stop');
    if (sort.textContent !== copy.sort) sort.textContent = copy.sort;
    const status = $('#status');
    const summary = copy.sub ? `${copy.main}. ${copy.sub}.` : copy.main;
    if (!listingWaiting && status.dataset.summary !== summary) {
        status.dataset.summary = summary;
        if (state.sorted && !state.busy && !state.fresh) {
            status.replaceChildren('Отсортировано ', ...countMarkup(state.count, GOODS), '.', document.createElement('br'),
                'Наверху ', ...countMarkup(state.top, state.site === 'ozon' ? REVIEWS : RATINGS), '.');
        } else {
            status.textContent = summary;
        }
    }
    sort.hidden = stoppable;
    sort.disabled = state.busy || !state.count;
    stop.hidden = !stoppable;
    $('#loading').disabled = state.busy;
    $('#loading').inert = !state.count && !state.busy;
    const restore = $('#restore');
    restore.disabled = !state.sorted || state.busy;
    if (stoppable && (focused === sort || focused === restore || $('#loading').contains(focused))) stop.focus();
    // Capture focus before disabling Restore. The browser otherwise leaves the keyboard on the document.
    if (!stoppable && (focused === stop || (focused === restore && restore.disabled))) {
        (sort.disabled ? $('#keep') : sort).focus();
    }
    if (!rateShown && state.sorted && !state.busy && state.sortCount >= RATE_AFTER_SORTS && !state.rateAsked) {
        rateShown = true;
        send('rated');
    }
    $('#rate').hidden = !rateShown;
    $('#keep').checked = state.keepSorted;
    $('#show').checked = state.showButton;
    renderDuration(state.duration ?? { seconds: state.lastSeconds, custom: false, customSeconds: state.customSeconds });
}

function setListingWaiting(waiting) {
    listingWaiting = waiting;
    for (const control of listingControls) {
        if (waiting) control.setAttribute('aria-disabled', 'true');
        else control.removeAttribute('aria-disabled');
    }
    if (waiting) {
        $('#error').hidden = true;
        const status = $('#status');
        delete status.dataset.summary;
        status.textContent = 'Жду ответа вкладки...';
    }
}

async function requestState(command, extra = {}) {
    const state = await chrome.tabs.sendMessage(tabId, { channel: 'sulimarket:popup', command, ...extra });
    if (state.error) throw new Error(state.error);
    return state;
}

function showState(command, state) {
    lastState = state;
    if (command !== 'status' || $('#error').dataset.source === 'status') $('#error').hidden = true;
    render(state);
}

function showFailure(command) {
    $('#error').dataset.source = command;
    const action = {
        sort: 'отсортировать товары',
        restore: 'вернуть порядок магазина',
        load: 'начать догрузку товаров',
        stop: 'остановить догрузку товаров',
        keep: 'изменить настройку сортировки',
        show: 'изменить видимость кнопки',
        rated: 'сохранить отметку о показе оценки'
    }[command];
    $('#error').textContent = action
        ? `Не удалось ${action}. Обновите страницу магазина и попробуйте снова.`
        : 'Обновите страницу магазина, чтобы подключить SuliMarket.';
    $('#error').hidden = false;
    if (command === 'status' && $('#controls').hidden) $('#status').textContent = 'SuliMarket пока не подключён к этой странице.';
}

async function refreshStatus() {
    if (pendingCount || readingStatus) return;
    readingStatus = true;
    const revision = actionRevision;
    try {
        const state = await requestState('status');
        // A slow poll must neither delay an action nor repaint it with the earlier state.
        if (revision === actionRevision) showState('status', state);
    } catch {
        if (revision === actionRevision) showFailure('status');
    } finally {
        readingStatus = false;
    }
}

function send(command, extra = {}) {
    const listing = listingCommands.has(command);
    if (listing && listingWaiting) return;
    if (listing) setListingWaiting(true);
    actionRevision += 1;
    pendingCount += 1;
    queue = queue.then(async () => {
        try {
            const state = await requestState(command, extra);
            if (listing) setListingWaiting(false);
            showState(command, state);
        } catch {
            if (listing) {
                setListingWaiting(false);
                if (lastState) render(lastState);
            }
            showFailure(command);
        } finally {
            pendingCount -= 1;
        }
    });
    return queue;
}

$('#rate-go').addEventListener('click', () => { $('#rate').hidden = true; rateShown = false; });
$('#rate-skip').addEventListener('click', () => {
    const returnFocus = $('#rate').contains(document.activeElement);
    $('#rate').hidden = true;
    rateShown = false;
    if (returnFocus) {
        const primary = $('#stop').hidden ? $('#sort') : $('#stop');
        (primary.disabled ? $('#keep') : primary).focus();
    }
});
$('#sort').addEventListener('click', () => send('sort'));
$('#stop').addEventListener('click', () => send('stop'));
$('#restore').addEventListener('click', () => send('restore'));
$('#keep').addEventListener('change', () => send('keep', { value: $('#keep').checked }));
$('#show').addEventListener('change', () => send('show', { value: $('#show').checked }));

async function start() {
    $('#play').innerHTML = ICON_PLAY;
    $('#version').textContent = `v${chrome.runtime.getManifest().version}`;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
    if (!tab?.url || !/^https:\/\/www\.(ozon|wildberries)\.ru\//.test(tab.url)) {
        $('#status').textContent = 'SuliMarket работает на Ozon и Wildberries';
        $('#other').hidden = false;
        return;
    }
    await refreshStatus();
    // Popup lifetime owns this timer; loading continues in the content script after it closes.
    setInterval(refreshStatus, 700);
}
start().catch(() => {
    $('#status').textContent = 'Не удалось подключиться к вкладке. Откройте окно расширения ещё раз.';
});

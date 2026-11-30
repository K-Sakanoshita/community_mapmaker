const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('cmapmaker.js', 'utf8');
const methods = source.slice(source.indexOf('    initPlaybackControls() {'), source.indexOf('    download() {'));
const handlers = {};
const rows = [['node/1'], ['node/2'], ['node/3']];
let timer;
let inDetail = false;
let virtualStartIndex = null;
const shown = [];
const button = { closest: () => inDetail, setAttribute() {} };
const icon = { parentElement: button };
const slider = { max: 10000, value: 0, closest: () => inDetail, addEventListener: (name, fn) => { handlers[name] = fn; } };
const pane = {
    scrollHeight: 300, clientHeight: 100, scrollTop: 0,
    scrollTo({ top }) { this.scrollTop = top; },
    addEventListener() {},
    getBoundingClientRect: () => ({ top: 0 })
};
const accordion = { addEventListener() {}, classList: { contains: () => true } };
const speed = { addEventListener: (_, fn) => { handlers.speed = fn; }, setAttribute() {} };
const elements = { listArea: pane, listAccordion: accordion, list_position: slider, list_playback_speed: speed, list_playback: icon };
const Observer = class { observe() {} };
const context = vm.createContext({
    Conf: { listTable: { playback: { view: true, timer: 4000 } } },
    list_playback: icon,
    listTable: { getDisplayList: () => rows, getViewportStartIndex: () => virtualStartIndex, disabled() {} },
    document: {
        getElementById: id => elements[id] ?? null,
        querySelector: () => ({ children: rows.map((_, i) => ({
            getBoundingClientRect: () => ({ bottom: (i + 1) * 100 - pane.scrollTop })
        })) })
    },
    ResizeObserver: Observer, MutationObserver: Observer,
    setTimeout(fn, delay) { timer = { fn, delay }; return timer; },
    clearTimeout() { timer = null; }
});
vm.runInContext(source.match(/const PLAYBACK_SPEEDS = .*;/)[0] + '\nclass App {\n' + methods + '\n}\nthis.app = new App();', context);
const app = context.app;
Object.assign(app, {
    status: 'normal', playbackSpeed: 1, changeMode() {}, eventMoveMap() {},
    showPlaybackEntry(id) { shown.push(id); }, clearPlaybackEntry() {}
});
app.initPlaybackControls();
slider.value = 5000;
handlers.input();
handlers.change();
assert.equal(pane.scrollTop, 100);
assert.deepEqual(shown, ['node/2'], 'slider selects the first visible row');
app.playback();
timer.fn();
assert.deepEqual(shown, ['node/2', 'node/2'], 'playback starts from the selected row');
handlers.speed();
assert.equal(timer.delay, 2000);
app.playback();
assert.equal(timer, null, 'stopping cancels the next step');
assert.equal(app.status, 'normal');

virtualStartIndex = 2;
pane.scrollTop = 100;
assert.equal(app.getPlaybackStartIndex(), 2, 'virtual lists use the logical row index');

context.Conf.listTable.playback.view = false;
delete elements.list_position;
inDetail = true;
app.playback();
assert.equal(timer, null, 'disabled playback works with older page markup');
console.log('PASS: slider selection, start position, playback speed, cancellation, and disabled playback');

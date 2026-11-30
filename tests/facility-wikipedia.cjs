const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('cmapmaker.js', 'utf8');
const method = source.slice(source.indexOf('    viewDetail('), source.indexOf('    syncPoiStatus('));
let activities = [], selected = null, hasWikipedia = true, output, detail;
const context = vm.createContext({
    console: { log() {}, warn() {} },
    Conf: { icon: { fgPath: 'icons' }, menu: { modal: [], activities: [] }, etc: {} },
    poiCont: {
        get_osmid: () => ({ geojson: { properties: hasWikipedia ? { wikipedia: 'ja:会場' } : {} }, targets: [] }),
        getActlistByOsmid: () => activities,
        getCatnames: () => ['会場'], getIcon: () => 'venue.svg', getOSMname: () => 'Venue'
    },
    glot: { lang: 'ja', get: () => 'この場所について（Wikipedia）' },
    listTable: { getSelCategory: () => ['イベント'], matchesSelectedEventDate: activity => !selected || activity.id === selected,
        recordView() {} },
    osmBasic: { make: () => 'BASIC', makeAreaFacilities: () => '' },
    areaSearchController: { matchReasonHtml: () => '' },
    modalActs: { make: items => 'ACTIVITY:' + items.map(a => a.id).join(',') },
    wikimedia: { makeWikipediaOverView: () => '<div id="wikipedia">WIKIPEDIA</div>' },
    winCont: { setSidebar: async () => {}, menu_make() {}, setProgress() {}, makeDetail: params => {
        detail = params;
        output = params.message;
    } },
    mapLibre: { viewMiniMap() {} }, location: { pathname: '/', hash: '' }, history: { replaceState() {} },
    document: { getElementById: () => ({ scrollTo() {} }) }
});
vm.runInContext('this.cMapMaker = ({ loadDetailLibraries: async () => {}, withIndoorLevel: value => value, changeMode() {}, ' + method + ' });', context);
(async () => {
    activities = [{ id: 'one' }];
    await context.cMapMaker.viewDetail('node/1');
    assert.match(output, /<details class="facility-wikipedia">/);
    assert(output.indexOf('BASIC') < output.indexOf('ACTIVITY:one'));
    assert(output.indexOf('ACTIVITY:one') < output.indexOf('WIKIPEDIA'));
    assert.equal(detail.timelineEntries.length, 1);
    selected = 'other-day';
    await context.cMapMaker.viewDetail('node/1');
    assert.doesNotMatch(output, /ACTIVITY:/);
    assert.equal(detail.timelineEntries.length, 0, 'the detail timeline uses the same date-filtered records');
    assert.match(output, /<details class="facility-wikipedia">/, 'a facility with posts stays collapsed even if no posts match the day');
    activities = [];
    await context.cMapMaker.viewDetail('node/1');
    assert.match(output, /<details class="facility-wikipedia" open>/);
    hasWikipedia = false;
    await context.cMapMaker.viewDetail('node/1');
    assert.doesNotMatch(output, /facility-wikipedia/);
    Object.assign(context, {
        basic: { htmlspecialchars: value => value.replace(/</g, '&lt;').replace(/"/g, '&quot;') },
        PhotoMarkerController: { firstImage: () => 'https://example.test/photo.png' },
        ActivityThumbnails: { forSource: () => 'https://example.test/thumb.png' }
    });
    context.Conf.etc.loadingUrl = '/loading.gif';
    context.Conf.eventDateFilter = { dates: [{ value: '2026-04-01', label: '4月1日' }] };
    vm.runInContext(fs.readFileSync('detail/activities.js', 'utf8') + '\nthis.activityRenderer = new Activities();', context);
    const entry = { id: 'event/1', title: '<展示', event_dates: ['2026-04-01'], memo: '会場案内' };
    const preview = context.activityRenderer.makeActivityList([entry]);
    assert.match(preview, /data-activity-id="event1"/);
    assert.match(preview, /data-thumbnail-url="https:\/\/example\.test\/thumb\.png"/);
    assert.match(preview, /&lt;展示/);
    assert.match(preview, /4月1日/);
    assert.match(preview, /会場案内/);
    context.Conf.activity = { chronology: true };
    assert.equal(context.activityRenderer.makeActivityList([entry]), '', 'chronology keeps the compact index by default');
    context.Conf.activity.showPreview = true;
    assert.match(context.activityRenderer.makeActivityList([entry]), /facility-activity-preview/);
    console.log('PASS: Wikipedia follows activities, collapsed with any facility posts, expanded without posts, absent without a Wikipedia tag');
})().catch(error => { console.error(error); process.exitCode = 1; });

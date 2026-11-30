const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class FakeMap {
    constructor(options) {
        this.options = options;
        this.handlers = new Map();
        this.projection = 'mercator';
        this.scrollZoom = { setWheelZoomRate() {}, setZoomRate() {} };
        queueMicrotask(() => this.loadStyle());
    }
    on(name, callback) {
        const callbacks = this.handlers.get(name) || [];
        callbacks.push(callback);
        this.handlers.set(name, callbacks);
    }
    once(name, callback) {
        const handler = () => { this.off(name, handler); callback(); };
        this.on(name, handler);
    }
    off(name, callback) {
        this.handlers.set(name, (this.handlers.get(name) || []).filter(fn => fn !== callback));
    }
    loadStyle() {
        this.loaded = true;
        for (const callback of [...(this.handlers.get('style.load') || [])]) callback();
    }
    setStyle(style) {
        this.style = style;
        this.loaded = false;
        this.projection = 'mercator';
    }
    setProjection(projection) {
        assert.equal(this.loaded, true, 'projection must be set after style loading');
        this.projection = projection.type;
    }
    isStyleLoaded() { return this.loaded; }
    getContainer() { return { contains: () => false }; }
    getCanvas() { return { addEventListener() {} }; }
    triggerRepaint() {}
}

const conf = {
    map: { tileName: 'vector', initZoom: 1.07, viewCenter: [96, 0] },
    tile: { vector: { style: 'vector.json' }, raster: { style: 'raster.json' } },
    marker: { tag: {}, subtag: {}, background: [] },
    icon: {}
};
const context = vm.createContext({
    console, setTimeout, clearTimeout,
    window: { withAppAssetVersion: value => value },
    document: { addEventListener() {} },
    pmtiles: { Protocol: class { tile() {} } },
    maplibregl: { Map: FakeMap, addProtocol() {} },
    Conf: conf
});
vm.runInContext(fs.readFileSync('lib/maplib.js', 'utf8') + '\nthis.mapLibre = new Maplibre();', context);
context.mapLibre.bindIndoorBuildingSourceEvents = () => {};
// Sky initialization is unrelated to projection; skip its delayed UI update.
context.setTimeout = (callback, delay) => delay === 1000 ? 0 : setTimeout(callback, delay);

(async () => {
    await context.mapLibre.init(conf);
    const renderer = context.mapLibre;
    assert.equal(renderer.map.projection, 'globe', 'initial low-zoom map uses globe');
    assert.equal(renderer.map.options.zoom, 1.07, 'requested zoom is preserved');
    for (const style of ['raster', 'vector']) {
        assert.equal(renderer.changeMap(style), style);
        assert.equal(renderer.map.projection, 'mercator', 'new style starts with default projection');
        renderer.map.loadStyle();
        assert.equal(renderer.map.projection, 'globe', 'style change restores globe');
    }
    const cameraMoves = [];
    Object.assign(renderer.map, {
        project: ([x, y]) => ({ x, y }),
        getCenter: () => [0, 0],
        getCanvas: () => ({ clientWidth: 800, clientHeight: 400 }),
        getZoom: () => 5,
        isMoving: () => false,
        easeTo: options => cameraMoves.push(options)
    });
    renderer.panToPlaybackEntry([0, 0], 4000);
    assert.equal(cameraMoves.length, 0, 'stationary entries need no pan');
    renderer.panToPlaybackEntry([40, 0], 4000);
    renderer.panToPlaybackEntry([600, 0], 4000);
    renderer.panToPlaybackEntry([600, 0], 500);
    assert.deepEqual(cameraMoves.map(move => move.duration), [500, 1600, 400]);
    assert(cameraMoves.every(move => move.zoom === 5), 'chronology playback preserves zoom');
    const navigation = [];
    const cameraEvents = [];
    let initialFits = 0;
    context.maplibregl.AttributionControl = class {};
    context.maplibregl.NavigationControl = class {};
    context.maplibregl.GeolocateControl = class {
        on(name, handler) { this[name] = handler; }
        _updateCamera() { initialFits++; }
    };
    renderer.map.addControl = control => navigation.push(control);
    renderer.map.easeTo = (options, eventData) => cameraEvents.push({ options, eventData });
    renderer.addNavigation('top-right');
    const tracker = navigation[2];
    tracker._updateCamera({ coords: { longitude: 135, latitude: 34 } });
    tracker._updateCamera({ coords: { longitude: 136, latitude: 35 } });
    assert.equal(initialFits, 1);
    assert.equal(JSON.stringify(cameraEvents), JSON.stringify([
        { options: { center: [136, 35] }, eventData: { geolocateSource: true } }
    ]), 'subsequent fixes update only the center and keep tracking active');
    tracker.geolocate({ coords: { longitude: 136, latitude: 35 } });
    assert.equal(JSON.stringify(renderer.getUserLocation()), '[136,35]');
    console.log('maplib globe and chronology playback: ok');
})().catch(error => { console.error(error); process.exitCode = 1; });

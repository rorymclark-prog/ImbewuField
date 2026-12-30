import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildOwnSimulation, initialMapsFromParam, isEmptyDesign, ownContours, tracedShapesFromMap } from '../lib/sim/own.ts';
import { simulateHref } from '../lib/sim/own-link.ts';
import { mapKeys } from '../lib/sim/map-colors.ts';
import type { DesignCanvasState } from '../lib/design-canvas.ts';
import type { TracedShape } from '../lib/sim/scene.ts';
import type { LocationData } from '../lib/types.ts';

const square = (a: number, b: number): Array<[number, number]> => [[a, a], [b, a], [b, b], [a, b]];
const design = (over: Partial<DesignCanvasState> = {}): DesignCanvasState => ({
  siteId: 'site:-29.12345,30.54321',
  frame: { imgW: 800, imgH: 600, mPerPx: 0.1, centerLng: 30.54321, centerLat: -29.12345, zoom: 19 },
  items: [{ id: 't1', defId: 'tree_indigenous', x: 0.5, y: 0.5 }],
  lines: [], zones: [], step: 'glossy',
  ...over,
} as DesignCanvasState);

const location = {
  lat: -29.12345, lon: 30.54321,
  biome: { name: 'Savanna', rainfallPattern: 'summer' },
  rainfall: { monthly: [120, 100, 80, 40, 20, 10, 10, 15, 35, 70, 100, 110], annual: 710, pattern: 'summer', rainfallSource: 'nasa-power' },
  elevation: { elevation: 600, slopeDeg: 4, slopePct: 7, aspectDeg: 90, aspectLabel: 'E' },
} as unknown as LocationData;

const traced: TracedShape[] = [
  { id: 'traced-boundary', feature: 'boundary', status: 'existing', points: square(0.1, 0.9) },
  { id: 'traced-house', feature: 'house', status: 'existing', points: square(0.2, 0.3) },
];

/** Everything a person can read or that can leave the screen. */
const words = (r: ReturnType<typeof buildOwnSimulation>) => JSON.stringify([r.scene, r.plan, r.tour, r.missing]);

describe('the simulation of a saved design', () => {
  it('does not describe a shade tree as a fruit crop', () => {
    const r = buildOwnSimulation({ state: design() });
    assert.deepEqual(mapKeys('planting', r.scene).map(key => key.label), ['Shade and other trees']);
  });
  it('uses the site\'s own rain, slope, biome and traced shapes', () => {
    const r = buildOwnSimulation({ state: design(), location, tracedShapes: traced });
    assert.deepEqual(r.scene.monthlyRainMm, location.rainfall.monthly);
    assert.equal(r.scene.slopePct, 7);
    assert.equal(r.scene.aspectDeg, 90);
    assert.equal(r.scene.slopeBasis, 'site-report');
    assert.ok(r.scene.objects.some(o => o.kind === 'boundary'));
    assert.ok(r.scene.objects.some(o => o.kind === 'house'));
    assert.ok(!r.missing.some(m => /rainfall|slope|boundary|house/i.test(m)));
  });

  it('says what is missing and marks the slope as an example when there is no location data', () => {
    const r = buildOwnSimulation({ state: design() });
    assert.deepEqual(r.scene.monthlyRainMm, []);
    assert.equal(r.scene.slopeBasis, 'example-assumption');
    for (const part of [/rainfall/i, /example slope/i, /vegetation/i, /wind/i, /boundary/i, /house/i]) {
      assert.ok(r.missing.some(m => part.test(m)), String(part));
    }
  });

  it('never draws a traced shape the design already holds, or the same one twice', () => {
    const state = design({ zones: [{ id: 'z-house', name: 'House', feature: 'house', points: square(0.21, 0.31), status: 'existing' }] as DesignCanvasState['zones'] });
    const r = buildOwnSimulation({ state, location, tracedShapes: [...traced, { ...traced[0], id: 'again' }] });
    assert.equal(r.scene.objects.filter(o => o.kind === 'house').length, 1);
    assert.equal(r.scene.objects.filter(o => o.kind === 'boundary').length, 1);
  });

  it('shows a driveway traced as a line without changing the saved design', () => {
    const state = design();
    const r = buildOwnSimulation({ state, drivewayLine: [[0.1, 0.1], [0.4, 0.4]] });
    assert.ok(r.scene.objects.some(o => o.id === 'traced-driveway'));
    assert.equal(state.lines.length, 0);
  });

  it('works for a design that only has zones', () => {
    const state = design({ items: [], zones: [{ id: 'z1', name: 'Zone 1', zone: 1, points: square(0.3, 0.6) }] as unknown as DesignCanvasState['zones'] });
    assert.equal(isEmptyDesign(state), false);
    const r = buildOwnSimulation({ state, location });
    assert.equal(r.scene.effortZones.length, 1);
    assert.ok(r.tour);
    assert.equal(isEmptyDesign(design({ items: [] })), true);
  });

  it('puts contour lines inside the traced boundary, in metres', () => {
    const r = buildOwnSimulation({ state: design(), location, tracedShapes: traced });
    const contours = ownContours({ status: 'ok', tooFlat: false, source: 'mapbox-terrain-rgb', intervalM: 1,
      lines: [{ elevM: 600, major: true, points: [[0.1, 0.5], [0.9, 0.5]] }] }, r.scene);
    const boundary = r.scene.objects.find(o => o.kind === 'boundary');
    assert.ok(contours && boundary?.type === 'area');
    const xs = boundary.ring.map(p => p[0]), zs = boundary.ring.map(p => p[1]);
    for (const [x, z] of contours.lines[0].pts) {
      assert.ok(x >= Math.min(...xs) - 1e-9 && x <= Math.max(...xs) + 1e-9);
      assert.ok(z >= Math.min(...zs) && z <= Math.max(...zs));
    }
    assert.equal(ownContours({ status: 'too-flat', tooFlat: true, source: null, intervalM: 0, lines: [] }, r.scene), undefined);
  });

  it('keeps coordinates out of every label, name and link', () => {
    const r = buildOwnSimulation({ state: design(), location, tracedShapes: traced,
      savedPlace: { name: '-29.12345, 30.54321' } as never });
    assert.equal(r.scene.name, 'Your site');
    assert.equal(r.scene.siteId, 'own-design');
    assert.doesNotMatch(words(r), /29\.12345|30\.54321/);
    assert.equal(simulateHref(), '/design/simulate');
    assert.equal(simulateHref('water'), '/design/simulate?map=water');
  });

  it('accepts only the nine maps from the address', () => {
    assert.deepEqual(initialMapsFromParam('water'), ['water']);
    for (const bad of [null, undefined, '', 'other:3', 'WATER', '<script>']) assert.deepEqual(initialMapsFromParam(bad), []);
  });

  it('finds nothing traced when the map holds no shapes', () => {
    assert.deepEqual(tracedShapesFromMap(null, design(), -29.12345, 30.54321).shapes, []);
  });
});

import { setSimulationSite, getSimulationSite } from '../lib/sim/own-link.ts';
it('a blocked or stale tab selection must not send the grower to a different garden',()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  let saved:string|null=null;
  const sessionStorage={getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value;}};
  try {
    Object.defineProperty(globalThis,'window',{configurable:true,value:{sessionStorage}});
    assert.equal(setSimulationSite('garden-one'),true);
    assert.equal(getSimulationSite(),'garden-one');
    sessionStorage.setItem=()=>{};
    assert.equal(setSimulationSite('garden-two'),false);
    sessionStorage.setItem=()=>{throw Error('Storage unavailable');};
    assert.equal(setSimulationSite('garden-three'),false);
  } finally {
    if (original) Object.defineProperty(globalThis,'window',original);
    else Reflect.deleteProperty(globalThis,'window');
  }
});

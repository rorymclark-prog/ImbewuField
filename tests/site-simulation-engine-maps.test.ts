import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapKeys, sortOf } from '../lib/sim/map-colors';
import { sectionLine } from '../lib/sim/section';
import type { SimObject, SimScene } from '../lib/sim/types';

const base = { stage: 'today', existing: true, maps: ['base'] } as const;
const boundary = { ...base, type: 'area', id: 'b', name: 'Plot', kind: 'boundary', areaM2: 800, ring: [[-20, -10], [20, -10], [20, 10], [-20, 10]] } as unknown as SimObject;
const scene = (over: Partial<SimScene> = {}): SimScene => ({
  siteId: 't', name: 't', latDeg: -28, widthM: 40, depthM: 20, slopePct: 10, aspectDeg: 180, slopeBasis: 'example-assumption',
  objects: [boundary], effortZones: [], monthlyRainMm: [], winds: [], fire: null, ...over,
} as SimScene);
const near = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} is not ${b}`));

test('the side profile line runs from the top of the plot to the bottom, through its middle', () => {
  const south = sectionLine(scene());
  near(south.a, [0, -10]); near(south.b, [0, 10]);
  const east = sectionLine(scene({ aspectDeg: 90 }));
  near(east.a, [-20, 0]); near(east.b, [20, 0]);
});

test('with no boundary the line spans what is on the site', () => {
  const tank = { ...base, type: 'point', id: 'k', name: 'Tank', kind: 'tank', defId: 'jojo_2500', x: 5, z: 2, wM: 2, dM: 2, rotDeg: 0 } as unknown as SimObject;
  const l = sectionLine(scene({ objects: [tank] }));
  near(l.a, [5, 1]); near(l.b, [5, 3]);
});

test('a legend lists only what the design has', () => {
  assert.deepEqual(mapKeys('zones', scene()), []);
  assert.deepEqual(mapKeys('water', scene()), []);
  assert.deepEqual(mapKeys('phasing', scene()), []);
  const swale = { id: 's', name: 'Swale', kind: 'swale', type: 'line', pts: [[0, 0], [5, 0]], widthM: 1, stage: 'earthworks', existing: false, maps: ['water', 'earthworks', 'phasing'] } as unknown as SimObject;
  const s = scene({ objects: [boundary, swale] });
  assert.equal(sortOf(swale), 'swale');
  // A drawn swale survives a missing survey. The example tilt must never imply an outlet.
  assert.deepEqual(mapKeys('water', s).map((k) => k.label), ['Swale']);
  const reported = { ...s, slopeBasis: 'site-report' as const };
  assert.deepEqual(mapKeys('water', reported).map((k) => k.label), ['Swale', 'Possible downhill flow']);
  assert.deepEqual(mapKeys('earthworks', s).filter(k => k.shape === 'arrow'), []);
  assert.deepEqual(mapKeys('earthworks', reported).filter(k => k.shape === 'arrow').map(k => k.label), ['Possible run-off']);
  assert.deepEqual(mapKeys('phasing', s).map((k) => k.label), ['Earthworks']);
});

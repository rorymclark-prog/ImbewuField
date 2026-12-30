import test from 'node:test';
import assert from 'node:assert/strict';
import { mapKeys } from '../lib/sim/map-colors.ts';
import { buildDemoSimulation } from '../lib/sim/demo.ts';
import { mapFacts, middaySun, MAP_STRINGS, monthForMap, pointInRing } from '../lib/sim/map-facts.ts';
import { buildProfile, heightAt } from '../lib/sim/profile.ts';
import { sectionLine } from '../lib/sim/section.ts';
import { REPORT_MAP_TYPES } from '../lib/report-map-selection.ts';
import type { SimPlan, SimScene } from '../lib/sim/types.ts';

const { scene, plan } = buildDemoSimulation();
const view = { dayOfYear: 15 };
const bare: SimScene = { ...scene, objects: [], effortZones: [], winds: [], fire: null, monthlyRainMm: [], contours: undefined };
const noPlan: SimPlan = { stages: [], months: [], assumptions: [] };
const close = (a: number, b: number, tolerance = 0.01) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);

test('every map has a title, text and facts with a basis', () => {
  for (const { key } of REPORT_MAP_TYPES) {
    const m = mapFacts(key, scene, plan, view);
    assert.ok(MAP_STRINGS.labels[key] && m.title && m.text, key);
    assert.ok(m.facts.length || m.empty, key);
    // The sample draws no effort zones; every other map has something to say.
    if (key !== 'zones' || scene.effortZones.length) assert.ok(m.facts.length, key);
    for (const f of m.facts) {
      assert.ok(f.text && f.basis && f.source, `${key}: ${f.text}`);
      assert.doesNotMatch(f.text, /NaN|undefined|Infinity|null/, key);
    }
  }
});

test('a design with nothing on it says so for each map', () => {
  for (const { key } of REPORT_MAP_TYPES) {
    const m = mapFacts(key, bare, noPlan, view);
    assert.ok(m.empty, key);
    for (const f of m.facts) assert.doesNotMatch(f.text, /NaN|undefined/, key);
  }
  assert.match(mapFacts('zones', bare, noPlan, view).empty!, /No zones are drawn.*Zones step\./);
});

test('zones list what stands inside them', () => {
  const zoned: SimScene = { ...scene, effortZones: [{ id: 'z', zone: 1, name: 'Daily garden', ring: [[-50, -50], [50, -50], [50, 50], [-50, 50]], areaM2: 10000 }] };
  const [f] = mapFacts('zones', zoned, plan, view).facts;
  assert.match(f.text, /Zone 1.*10000 m².*Inside it: /);
  assert.ok(pointInRing(0, 0, zoned.effortZones[0].ring));
  assert.ok(!pointInRing(60, 0, zoned.effortZones[0].ring));
});

test('the water map never presents a fallback slope as a tank outlet', () => {
  const reported: SimScene = { ...scene, slopeBasis: 'site-report', slopePct: 5 };
  const arrows = (s: SimScene) => mapKeys('water', s).filter(k => k.shape === 'arrow').map(k => k.label);
  assert.deepEqual(arrows(reported), ['Possible downhill flow']);
  assert.deepEqual(arrows({ ...reported, slopePct: 0 }), []);
  assert.deepEqual(arrows({ ...reported, slopeBasis: 'example-assumption' }), []);
  assert.deepEqual(arrows({ ...reported, directionUnconfirmed: true }), []);
  assert.match(mapFacts('water', reported, plan, view).text, /simulated/);
});

test('water counts only stated tank sizes and names its roof assumption', () => {
  const text = mapFacts('water', scene, plan, view).facts.map(f => `${f.text} ${f.source}`).join(' ');
  assert.match(text, /water tank/);
  assert.match(text, /January rain \(129 mm\).*Assumes \d+%/);
});

test('midday sun is higher in December south of the equator', () => {
  const june = middaySun(-29, 172), dec = middaySun(-29, 355);
  close(june.heightDeg, 37.6, 0.3);
  close(dec.heightDeg, 84.4, 0.3);
  assert.equal(dec.side, 'north');
});

test('the side profile follows the recorded slope', () => {
  const line = sectionLine(scene);
  const p = buildProfile(scene, line);
  close(p.slopePct, scene.slopePct);
  close(p.fallM, p.lengthM * scene.slopePct / 100);
  close(p.slopeDeg, Math.atan(scene.slopePct / 100) * 180 / Math.PI);
  close(heightAt(p, 0), p.fallM);
  close(heightAt(p, p.lengthM), 0);
  assert.ok(p.contours.length > 0 && p.contours.length <= 8);
  for (const c of p.contours) close(heightAt(p, c.d), c.h);
  for (const f of p.features) assert.ok(f.d0 >= 0 && f.d1 <= p.lengthM + 1e-6 && f.d1 >= f.d0, f.id);
});

test('features are placed where the cut crosses them', () => {
  const cut: SimScene = {
    ...bare, slopePct: 10, aspectDeg: 180,
    objects: [
      { type: 'line', id: 's', name: 'Swale', kind: 'swale', stage: 'earthworks', existing: false, maps: [], widthM: 1, pts: [[-5, 2], [5, 2]] },
      { type: 'point', id: 't', name: 'Tree', defId: 'tree_fig', kind: 'tree', stage: 'trees', existing: false, maps: [], x: 0, z: -4, wM: 4, dM: 4, rotDeg: 0 },
      { type: 'area', id: 'h', name: 'House', kind: 'house', stage: 'today', existing: true, maps: [], ring: [[-3, 5], [3, 5], [3, 8], [-3, 8]], areaM2: 18 },
    ],
  };
  const p = buildProfile(cut, { a: [0, -10], b: [0, 10] });
  assert.deepEqual(p.features.map(f => [f.kind, f.d0, f.d1].join(' ')), ['tree 4 8', 'swale 11.5 12.5', 'building 15 18']);
  close(p.fallM, 2);
});

test('flat sites, slope 0 and sites with no boundary still draw', () => {
  for (const s of [{ ...scene, slopePct: 0 }, { ...scene, objects: scene.objects.filter(o => o.kind !== 'boundary') }, bare, { ...bare, slopePct: 0 }]) {
    const p = buildProfile(s, sectionLine(s));
    assert.ok(Number.isFinite(p.fallM) && Number.isFinite(p.slopePct) && p.lengthM > 0);
    assert.ok(p.ground.every(g => Number.isFinite(g.d) && Number.isFinite(g.h) && g.h >= 0));
    if (!s.slopePct) { assert.equal(Math.abs(p.fallM), 0); assert.equal(p.contours.length, 0); }
  }
  assert.match(mapFacts('base', { ...scene, slopePct: 0 }, plan, view).facts.map(f => f.text).join(' '), /flat/);
});

test('contour lines, when held, give the ground line', () => {
  const s: SimScene = { ...bare, contours: { intervalM: 1, source: 'terrain service', lines: [{ elevM: 102, pts: [[-10, -5], [10, -5]] }, { elevM: 101, pts: [[-10, 5], [10, 5]] }] } };
  const p = buildProfile(s, { a: [0, -10], b: [0, 10] });
  assert.ok(p.fromContours);
  close(p.fallM, 2);
  assert.deepEqual(p.contours.map(c => c.elevM), [102, 101]);
});

test('a map that shows new work never opens on bare ground', () => {
  const starts = Object.fromEntries(plan.stages.filter(s => s.id !== 'today').flatMap(s => s.objectIds.map(id => [id, { start: s.startMonth - 1 }])));
  const last = plan.stages[plan.stages.length - 1], end = last.startMonth - 1 + last.months;
  for (const key of ['water', 'earthworks', 'planting', 'structures', 'whole', 'phasing'] as const) {
    const month = monthForMap(key, scene, starts, 0, end);
    assert.ok(month !== undefined && month >= end, key);
    assert.ok(scene.objects.some(o => !o.existing && o.maps.includes(key) && month > starts[o.id].start), key);
    assert.equal(monthForMap(key, scene, starts, month, end), undefined, `${key} leaves the time alone once its work shows`);
    assert.equal(monthForMap(key, bare, {}, 0, end), undefined, key);
  }
  for (const key of ['base', 'sector', 'zones'] as const) assert.equal(monthForMap(key, scene, starts, 0, end), undefined, key);
});

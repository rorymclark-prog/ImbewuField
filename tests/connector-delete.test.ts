import test from 'node:test';
import assert from 'node:assert/strict';
import { removeFeatures, backupName, type Removal } from '../functions/src/connector/design-removal.ts';
import { mergeDesignCanvasStore } from '../lib/design-canvas-sync.ts';
import { reconcileFieldBlockEdit } from '../lib/bed-block.ts';
import type { DesignCanvasState } from '../lib/design-canvas.ts';

const siteId = 'site:-29.00000,31.00000';
const ring: [number, number][] = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4], [0.1, 0.4]];
const garden = (): DesignCanvasState => ({
  siteId, rev: 7, updatedAt: '2026-03-01T00:00:00Z', step: 'planting',
  frame: { centerLng: 31, centerLat: -29, zoom: 18, imgW: 960, imgH: 640, mPerPx: 0.4 },
  items: [
    { id: 'tank', defId: 'jojo_2500', status: 'existing', x: 0.2, y: 0.3 },
    { id: 'field:bed:1', defId: 'veg_bed', fieldBlockId: 'field', x: 0.2, y: 0.2 },
    { id: 'field:bed:2', defId: 'veg_bed', fieldBlockId: 'field', x: 0.3, y: 0.2 },
    { id: 'tree', defId: 'tree_mango', status: 'proposed', x: 0.7, y: 0.7 },
  ],
  zones: [
    { id: 'edge', zone: 0, feature: 'boundary', status: 'existing', points: ring },
    { id: 'house', zone: 0, feature: 'house', status: 'existing', points: ring },
    { id: 'field', zone: 3, feature: 'staple_garden', status: 'proposed', points: ring,
      fieldBlock: { mode: 'beds', bedLengthM: 3, bedWidthM: 1.2, pathWidthM: 0.5, angleDeg: 0 } },
    { id: 'effort', zone: 3, name: 'Field_crops', status: 'proposed', points: ring },
  ],
  lines: [
    { id: 'field:path:1', kind: 'bedpath', fieldBlockId: 'field', points: [[0.1, 0.1], [0.2, 0.2]] },
    { id: 'pipe', kind: 'pipe', status: 'proposed', points: [[0.1, 0.1], [0.6, 0.6]] },
  ],
  mapSketchNotes: [{ id: 'note', text: 'Check the gate', points: [[0.1, 0.1], [0.2, 0.2]] }],
  roofDrainage: [{ id: 'water', roof: 'Main roof', period: 'current', gutter: 'working', downpipe: 'working',
    destination: 'tank', evidence: 'Grower', roofId: 'house', tankId: 'tank' }],
} as unknown as DesignCanvasState);
const remove = (state: DesignCanvasState, features: Removal[], copy = false) =>
  removeFeatures(state as unknown as Parameters<typeof removeFeatures>[0], features, copy);

test('one choice from every kind of record goes, and nothing else on the drawing changes', () => {
  const all: Removal[] = [
    { section: 'items', featureId: 'tree' }, { section: 'zones', featureId: 'effort' }, { section: 'lines', featureId: 'pipe' },
    { section: 'notes', featureId: 'note' }, { section: 'water_records', featureId: 'water' },
  ];
  for (const chosen of [...all.map(row => [row]), all]) {
    const state = garden(), expected = garden() as unknown as Record<string, { id: string }[]>;
    for (const { section, featureId } of chosen) {
      const key = section === 'notes' ? 'mapSketchNotes' : section === 'water_records' ? 'roofDrainage' : section;
      expected[key] = expected[key].filter(row => row.id !== featureId);
    }
    const { changes, summary } = remove(state, chosen);
    assert.deepEqual(state, expected);
    assert.deepEqual(changes.map(row => row.id), chosen.map(row => row.featureId));
    assert.deepEqual(summary.alsoRemoved, { beds: 0, paths: 0 });
    assert.deepEqual(summary.warnings, []);
  }
});

test('the preview names each thing and says whether it is on the ground', () => {
  const { changes, summary } = remove(garden(), [
    { section: 'items', featureId: 'tank' }, { section: 'zones', featureId: 'edge' }, { section: 'zones', featureId: 'effort' },
  ]);
  assert.match(changes[0].label, /\S/);
  assert.notEqual(changes[0].label, 'Uncatalogued item');
  assert.deepEqual(changes.map(row => row.status), ['existing', 'existing', 'proposed']);
  assert.equal(changes[2].label, 'Field crops');
  assert.ok(summary.warnings.some(text => /existing on the ground/.test(text)));
  assert.ok(summary.warnings.some(text => /boundary/.test(text)));
});

test('a field takes its generated beds and paths with it, exactly as Studio does', () => {
  const state = garden(), before = garden();
  const { summary } = remove(state, [{ section: 'zones', featureId: 'field' }]);
  const studio = reconcileFieldBlockEdit(before, { ...before, zones: before.zones.filter(z => z.id !== 'field') }, new Set());
  assert.deepEqual(state, studio);
  assert.deepEqual(summary.alsoRemoved, { beds: 2, paths: 1 });
  assert.ok(summary.warnings.some(text => /Crop Planner/.test(text)), 'a chat cannot see sowings held on the device');
  const mixed = garden();
  const both = remove(mixed, [{ section: 'items', featureId: 'field:bed:1' }, { section: 'zones', featureId: 'field' }]);
  assert.deepEqual(mixed, studio);
  assert.deepEqual(both.summary.alsoRemoved, { beds: 1, paths: 1 });
});

test('a roof observation outlives its symbol and its broken link is announced', () => {
  for (const choice of [{ section: 'items', featureId: 'tank' }, { section: 'zones', featureId: 'house' }] as Removal[]) {
    const state = garden();
    const { summary } = remove(state, [choice]);
    assert.deepEqual(state.roofDrainage, garden().roofDrainage);
    assert.ok(summary.warnings.some(text => /1 water record linked/.test(text)));
  }
});

test('unknown, repeated, mislabelled and unreadable choices delete nothing', () => {
  const refuse = (state: DesignCanvasState, chosen: Removal[]) => {
    const before = structuredClone(state);
    assert.throws(() => remove(state, chosen), { status: 409 });
    assert.deepEqual(state, before);
  };
  refuse(garden(), [{ section: 'items', featureId: 'missing' }]);
  refuse(garden(), [{ section: 'lines', featureId: 'tree' }]);
  refuse(garden(), [{ section: 'items', featureId: 'tree' }, { section: 'items', featureId: 'tree' }]);
  refuse(garden(), [{ section: 'items', featureId: 'tree' }, { section: 'zones', featureId: 'missing' }]);
  refuse({ ...garden(), mapSketchNotes: [...garden().mapSketchNotes!, { id: 'bad' }] } as never, [{ section: 'notes', featureId: 'note' }]);
  refuse({ ...garden(), roofDrainage: [{ id: 'water' }] } as never, [{ section: 'water_records', featureId: 'water' }]);
});

test('a deletion holds against a device that still has the old drawing', () => {
  const state = garden();
  remove(state, [{ section: 'zones', featureId: 'effort' }]);
  // The connector moves the sync clock on by one with every save.
  const saved = { ...state, rev: 8, updatedAt: '2026-03-02T00:00:00Z' };
  const stale = { ...garden(), updatedAt: '2026-04-01T00:00:00Z' };
  const { winner } = mergeDesignCanvasStore(JSON.stringify({ [siteId]: saved }), siteId, stale);
  assert.equal(winner?.rev, 8);
  assert.ok(!winner?.zones.some(z => z.id === 'effort'));
});

test('emptying the working drawing is refused because device sync would undo it', () => {
  const one = (): DesignCanvasState => ({ ...garden(), items: [garden().items[3]], zones: [], lines: [] });
  const empty = { ...one(), items: [], rev: 8 };
  const { winner } = mergeDesignCanvasStore(JSON.stringify({ [siteId]: empty }), siteId, one());
  assert.equal(winner?.items.length, 1, 'the rule that makes this refusal necessary');
  assert.throws(() => remove(one(), [{ section: 'items', featureId: 'tree' }]), /empty the drawing/);
  const copy = one();
  remove(copy, [{ section: 'items', featureId: 'tree' }], true);
  assert.equal(copy.items.length, 0, 'a named copy is never synced over a device');
});

test('the kept copy has a readable name that a saved version accepts', () => {
  assert.equal(backupName([{ label: 'staple garden' }]), 'Before deleting staple garden');
  assert.equal(backupName([{}, {}, {}]), 'Before deleting 3 features');
  for (const label of ['x'.repeat(200), '🌳'.repeat(100), 'x' + '🌳'.repeat(100), 'word '.repeat(30)]) {
    const name = backupName([{ label }]);
    assert.ok(name.length <= 64 && name === name.trim() && !/[\ud800-\udbff]$/.test(name), JSON.stringify(name));
  }
});

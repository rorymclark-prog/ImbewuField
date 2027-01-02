const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { z } = require('zod');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { registerDesign } = require('./lib/functions/src/connector/design.js');
const { layoutBedBlock, bedBlockPaths } = require('./lib/lib/bed-grid-layout.js');

const uid = 'synthetic-owner', siteId = 'site:-28.12345,30.12345';
const digest = value => createHash('sha256').update(value).digest('hex');
const frame = { centerLng: 30.12345, centerLat: -28.12345, zoom: 18, imgW: 960, imgH: 640, mPerPx: 0.25 };
// Nine beds traced one at a time: a little crooked, unevenly spaced and out of order.
const traced = [[0.4923, 0.5444, 331], [0.4990, 0.5410, 331], [0.5054, 0.5377, 331], [0.5119, 0.5344, 332], [0.5185, 0.5310, 332],
  [0.5238, 0.5283, 333], [0.5288, 0.5257, 335], [0.5346, 0.5227, 336], [0.5407, 0.5196, 336]];
const beds = traced.map(([x, y, rot], i) => ({ id: `bed-${i + 1}`, defId: 'raised_bed', x, y, rot, wM: 1.05, hM: 11,
  status: 'existing', label: `Bed ${i + 1}`, sourceNote: 'Traced from a photo', unknownFutureField: { kept: i } }));
const design = {
  siteId, rev: 5, updatedAt: '2026-01-01T00:00:00.000Z', step: 'base', baseMode: 'satellite', frame,
  items: [{ id: 'tree', defId: 'tree_mango', x: 0.2, y: 0.2, status: 'existing' },
    { id: 'keyhole', defId: 'keyhole_bed', x: 0.3, y: 0.2, status: 'existing' },
    { id: 'field-bed', defId: 'veg_bed', x: 0.8, y: 0.2, status: 'proposed', fieldBlockId: 'field' },
    ...[8, 2, 5, 0, 7, 3, 1, 6, 4].map(i => beds[i])],
  lines: [{ id: 'drip', kind: 'drip', status: 'proposed', points: [[0.49, 0.56], [0.5, 0.53]] }],
  zones: [{ id: 'field', zone: 3, feature: 'staple_garden', status: 'proposed', points: [[0.75, 0.1], [0.9, 0.1], [0.9, 0.3], [0.75, 0.3]] },
    { id: 'house', zone: 0, feature: 'house', status: 'existing', points: [[0.1, 0.7], [0.2, 0.7], [0.2, 0.8], [0.1, 0.8]] }],
};
const grid = { at: { x: 0.518, y: 0.533 }, angleDeg: 65, bedLengthM: 11, bedWidthM: 1.05, pathWidthM: 0.5 };
const ids = beds.map(bed => bed.id);

async function fixture() {
  const store = new ConnectorStorage(new MemoryFirestore());
  const grant = { uid, clientId: 'synthetic', orgId: null, scopes: ['field:read', 'field:design'], siteIds: [siteId],
    createdAt: Date.now() - 1000, expiresAt: Date.now() + 3_600_000, revoked: false, directDesignEdits: true, accessRevision: 2 };
  const context = { grantId: 'grant', profile: { role: 'farmer', org_id: null }, grant, operator: false };
  const canvas = store.map(uid, 'design_canvas');
  await canvas.set({ designCanvasJson: JSON.stringify({ [siteId]: design }) });
  await store.map(uid, 'places').set({ places: [{ id: 'one', name: 'Fictional', lat: -28.12345, lon: 30.12345 }] });
  await store.db.doc(`profiles/${uid}`).set(context.profile);
  await store.put('grants', 'grant', grant);
  const tools = new Map();
  registerDesign((key, _d, scope, shape, write, run) => tools.set(key, { scope, write, schema: z.strictObject(shape), run }), store, 'https://example.test', {});
  const call = async args => {
    const { schema, run } = tools.get('place_bed_grid');
    return run(schema.parse({ siteId, expectedRevision: digest(JSON.stringify(design)), source: 'Measured by the grower',
      retryKey: 'lay-out-the-beds', ...args }), context);
  };
  const saved = async () => JSON.parse((await canvas.get()).data().designCanvasJson)[siteId];
  const books = () => structuredClone([...store.db.documents.entries()]);
  return { store, tools, call, saved, books };
}
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-9, `${message ?? ''} ${a} is not ${b}`);
const apart = (a, b) => Math.hypot((a.x - b.x) * frame.imgW, (a.y - b.y) * frame.imgH) * frame.mPerPx;

test('a new block lands exactly where Studio would put it, paths included', async () => {
  const f = await fixture();
  assert.deepEqual([f.tools.get('place_bed_grid').scope, f.tools.get('place_bed_grid').write], ['field:design', true]);
  const block = { ...grid, at: { x: 0.3, y: 0.4 }, atIs: 'first_corner', count: 6 };
  const before = f.books();
  const preview = await f.call({ grid: block, includeDrawing: true });
  assert.deepEqual(f.books(), before, 'a preview saves nothing');
  assert.deepEqual(preview.block, { beds: 6, lengthM: 11, acrossM: 8.8, paths: 5 });
  assert.deepEqual(preview.warnings, []);
  assert.equal(preview.safetyCopy, undefined);
  assert.match(preview.drawing, /<svg/);
  const receipt = await f.call({ grid: block, includeDrawing: true, apply: true, previewId: preview.previewId });
  const state = await f.saved();
  const spec = { bedLengthM: 11, bedWidthM: 1.05, pathWidthM: 0.5, count: 6 };
  const added = state.items.slice(design.items.length);
  assert.deepEqual(added.map(({ x, y, wM, hM, rot }) => ({ x, y, wM, hM, rot })), layoutBedBlock(spec, [0.3, 0.4], 65, 0.25, 960, 640));
  assert.ok(added.every(bed => bed.defId === 'veg_bed' && bed.status === 'proposed' && bed.rot === 335));
  const paths = state.lines.slice(1);
  assert.deepEqual(paths.map(row => [row.kind, row.status, row.points]), bedBlockPaths(spec, [0.3, 0.4], 65, 0.25, 960, 640).map(points => ['bedpath', 'proposed', points]));
  assert.deepEqual([state.items.slice(0, design.items.length), state.lines[0], state.zones], [design.items, design.lines[0], design.zones]);
  assert.equal(receipt.changed.length, 11);
  assert.deepEqual(await f.call({ grid: block, includeDrawing: true, apply: true, previewId: preview.previewId }), receipt, 'a retry adds nothing');
  assert.equal((await f.saved()).items.length, design.items.length + 6);
});

test('crooked beds come out parallel and even, and stay the same beds', async () => {
  const f = await fixture();
  const args = { grid: { ...grid, lineUpItemIds: [...ids].reverse() } };
  const preview = await f.call(args);
  assert.deepEqual(preview.safetyCopy, { name: 'Before lining up beds' });
  assert.ok(preview.warnings.some(text => /existing on the ground/.test(text)));
  assert.ok(preview.warnings.some(text => /drip lines stay/.test(text)));
  assert.ok(!preview.warnings.some(text => /sizes change/.test(text)));
  const receipt = await f.call({ ...args, apply: true, previewId: preview.previewId });
  const state = await f.saved();
  const after = ids.map(id => state.items.find(item => item.id === id));
  for (const [i, bed] of after.entries()) {
    const { x, y, rot, ...kept } = bed, { x: _x, y: _y, rot: _r, ...original } = beds[i];
    assert.deepEqual(kept, original, 'name, status, notes and unknown fields stay');
    assert.equal(rot, 335);
    if (i) near(apart(after[i - 1], bed), 1.55, 'spacing');
    assert.ok(apart(beds[i], bed) < 2, 'no bed jumps to another place in the row');
  }
  near((after[0].x + after[8].x) / 2, 0.518);
  near((after[0].y + after[8].y) / 2, 0.533);
  assert.deepEqual(state.lines, design.lines, 'no paths unless asked');
  assert.deepEqual(state.items.map(item => item.id), design.items.map(item => item.id));
  const copy = (await f.store.map(uid, 'design_version_' + receipt.safetyCopy.versionId).get()).data();
  assert.equal(copy.canvasJson, JSON.stringify(design));
  // Measuring the same block again has nothing left to move.
  await assert.rejects(f.call({ ...args, retryKey: 'line-up-again', expectedRevision: receipt.revision }), /already lined up/);
});

test('lining up on a named copy leaves the working drawing alone', async () => {
  const f = await fixture();
  const args = { grid: { ...grid, bedLengthM: 10, drawPaths: true, lineUpItemIds: ids }, alternative: { name: 'Straight beds' } };
  const preview = await f.call(args);
  assert.equal(preview.safetyCopy, undefined);
  assert.ok(preview.warnings.some(text => /sizes change/.test(text)));
  const receipt = await f.call({ ...args, apply: true, previewId: preview.previewId });
  assert.deepEqual(await f.saved(), design);
  const copy = JSON.parse((await f.store.map(uid, 'design_version_' + receipt.versionId).get()).data().canvasJson);
  assert.equal(copy.lines.length, 9);
  assert.ok(copy.items.filter(item => ids.includes(item.id)).every(item => item.hM === 10 && item.rot === 335));
});

test('a block that cannot be right is refused, and doubtful ground is pointed out', async () => {
  const f = await fixture();
  const before = f.books();
  const line = lineUpItemIds => f.call({ grid: { ...grid, lineUpItemIds } });
  await assert.rejects(f.call({ grid }), /Not both/);
  await assert.rejects(f.call({ grid: { ...grid, count: 9, lineUpItemIds: ids } }), /Not both/);
  await assert.rejects(f.call({ grid: { ...grid, at: { x: 0.01, y: 0.5 }, count: 9 } }), /outside the map/);
  await assert.rejects(line(['bed-1', 'bed-1']), { status: 409 });
  await assert.rejects(line(['bed-1', 'missing']), { status: 409 });
  await assert.rejects(line(['bed-1', 'tree']), /Only vegetable beds/);
  await assert.rejects(line(['bed-1', 'keyhole']), /Only vegetable beds/);
  await assert.rejects(line(['bed-1', 'field-bed']), { status: 409 });
  for (const bad of [{ count: 0 }, { count: 61 }, { count: 2.5 }, { count: 3, angleDeg: 360 }, { count: 3, bedWidthM: 0 }, { count: 3, pathWidthM: -1 }, { count: 3, extra: 1 }])
    await assert.rejects(f.call({ grid: { ...grid, ...bad } }), z.ZodError);
  assert.ok((await f.call({ grid: { ...grid, count: 9 } })).warnings.some(text => /covers 9 other beds/.test(text)));
  assert.ok((await f.call({ grid: { ...grid, at: { x: 0.15, y: 0.75 }, count: 2 } })).warnings.some(text => /building or paved/.test(text)));
  assert.deepEqual(f.books(), before);
});

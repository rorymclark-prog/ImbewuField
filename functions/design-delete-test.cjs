const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { z } = require('zod');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { registerDesign } = require('./lib/functions/src/connector/design.js');

const uid = 'synthetic-owner', origin = 'https://example.test';
const siteId = 'site:-28.12345,30.12345', otherSite = 'site:-28.54321,30.54321';
const digest = value => createHash('sha256').update(value).digest('hex');
const ring = [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3], [0.1, 0.3]];
const design = {
  siteId, rev: 5, updatedAt: '2026-01-01T00:00:00.000Z', step: 'base', baseMode: 'satellite',
  frame: { centerLng: 30.12345, centerLat: -28.12345, zoom: 18, imgW: 600, imgH: 400, mPerPx: 0.25 },
  items: [{ id: 'tree', defId: 'tree_mango', x: 0.6, y: 0.6, status: 'existing' }],
  lines: [{ id: 'pipe', kind: 'pipe', status: 'proposed', points: [[0.1, 0.1], [0.5, 0.5]] }],
  zones: [{ id: 'plot', zone: 3, feature: 'staple_garden', status: 'proposed', points: ring }],
};
const neighbour = { ...design, siteId: otherSite, unknownFutureField: { kept: true } };
const name = 'delete_design_features';

async function fixture() {
  const store = new ConnectorStorage(new MemoryFirestore());
  const grant = { uid, clientId: 'synthetic', orgId: null, scopes: ['field:read', 'field:design'], siteIds: [siteId],
    createdAt: Date.now() - 1000, expiresAt: Date.now() + 3_600_000, revoked: false, directDesignEdits: true, accessRevision: 2 };
  const context = { grantId: 'grant', profile: { role: 'farmer', org_id: null }, grant, operator: false };
  const canvas = store.map(uid, 'design_canvas');
  await canvas.set({ designCanvasJson: JSON.stringify({ [siteId]: design, [otherSite]: neighbour }) });
  await store.map(uid, 'places').set({ places: [{ id: 'one', name: 'Fictional', lat: -28.12345, lon: 30.12345 },
    { id: 'two', name: 'Second', lat: -28.54321, lon: 30.54321 }] });
  await store.db.doc(`profiles/${uid}`).set(context.profile);
  await store.put('grants', 'grant', grant);
  const tools = new Map();
  registerDesign((key, _d, scope, shape, write, run) => tools.set(key, { scope, write, schema: z.strictObject(shape), run }), store, origin, {});
  const call = async (args, current = context) => {
    const { schema, run } = tools.get(name);
    return run(schema.parse({ siteId, expectedRevision: digest(JSON.stringify(design)), source: 'Requested by the grower',
      retryKey: 'remove-old-plot', features: [{ section: 'zones', featureId: 'plot' }], ...args }), current);
  };
  const saved = async () => JSON.parse((await canvas.get()).data().designCanvasJson);
  const books = () => structuredClone([...store.db.documents.entries()]);
  return { store, context, grant, tools, canvas, call, saved, books };
}

test('a deletion always needs its own preview, and a preview changes nothing', async () => {
  const f = await fixture();
  assert.deepEqual([f.tools.get(name).scope, f.tools.get(name).write], ['field:design', true]);
  const before = f.books();
  const preview = await f.call();
  assert.equal(preview.status, 'preview');
  assert.deepEqual(preview.changes, [{ id: 'plot', section: 'zones', label: 'staple garden', zone: 3, feature: 'staple_garden', status: 'proposed' }]);
  assert.deepEqual(preview.remaining, { items: 1, zones: 0, lines: 1 });
  assert.deepEqual(preview.safetyCopy, { name: 'Before deleting staple garden' });
  assert.ok(preview.warnings.some(text => /Crop Planner/.test(text)));
  assert.equal(preview.drawing, undefined);
  assert.match((await f.call({ includeDrawing: true })).drawing, /<svg/);
  const apply = { apply: true, previewId: preview.previewId };
  await assert.rejects(f.call({ apply: true }), { status: 409 });
  await assert.rejects(f.call({ ...apply, features: [{ section: 'lines', featureId: 'pipe' }] }), { status: 409 });
  await assert.rejects(f.call({ ...apply, expectedRevision: '0'.repeat(64) }), { status: 409 });
  // The owner's switch for quick proposals never covers a deletion.
  await assert.rejects(f.call({ apply: true, directDesignRevision: 2 }), z.ZodError);
  for (const features of [[], Array(51).fill({ section: 'zones', featureId: 'plot' }), [{ section: 'frame', featureId: 'plot' }]])
    await assert.rejects(f.call({ features }), z.ZodError);
  assert.deepEqual(f.books(), before);
});

test('an approved deletion removes only the choice, keeps the earlier drawing and survives a retry', async () => {
  const f = await fixture();
  const { previewId } = await f.call();
  const receipt = await f.call({ apply: true, previewId });
  const store = await f.saved();
  assert.deepEqual(store, { [siteId]: { ...design, zones: [], rev: 6, updatedAt: store[siteId].updatedAt }, [otherSite]: neighbour });
  assert.equal(receipt.revision, digest(JSON.stringify(store[siteId])));
  const copy = (await f.store.map(uid, 'design_version_' + receipt.safetyCopy.versionId).get()).data();
  assert.equal(copy.canvasJson, JSON.stringify(design));
  assert.equal(copy.entry.name, 'Before deleting staple garden');
  assert.equal(new URL(receipt.safetyCopy.studioUrl).searchParams.get('versionId'), receipt.safetyCopy.versionId);
  const after = f.books();
  assert.deepEqual(await f.call({ apply: true, previewId }), receipt);
  assert.deepEqual(f.books(), after, 'a retry deletes nothing more and keeps one copy');
  await assert.rejects(f.call({ retryKey: 'second-attempt' }), { status: 409 });
});

test('nothing is deleted when the earlier drawing cannot be kept', async () => {
  const f = await fixture();
  const { previewId } = await f.call();
  await f.store.map(uid, 'design_versions_' + encodeURIComponent(siteId)).set({ entries: 'damaged' });
  const before = f.books();
  await assert.rejects(f.call({ apply: true, previewId }), { status: 409 });
  await assert.rejects(f.call(), { status: 409 }, 'the preview already says so');
  assert.deepEqual(f.books(), before);
});

test('a named alternative loses the feature while the working drawing stays whole', async () => {
  const f = await fixture();
  const before = (await f.canvas.get()).data();
  const alternative = { name: 'Without the plot' };
  const preview = await f.call({ alternative });
  assert.equal(preview.safetyCopy, undefined, 'the working drawing is its own original');
  const receipt = await f.call({ alternative, apply: true, previewId: preview.previewId });
  const copy = (await f.store.map(uid, 'design_version_' + receipt.versionId).get()).data();
  assert.deepEqual(JSON.parse(copy.canvasJson).zones, []);
  assert.deepEqual((await f.canvas.get()).data(), before);
});

test('reading, another garden, a paused or revoked connection and another assistant’s preview cannot delete', async () => {
  const f = await fixture();
  const { previewId } = await f.call();
  const as = fields => ({ ...f.context, ...fields });
  const refused = error => error.status >= 400 && error.status < 500;
  const before = f.books();
  await assert.rejects(f.call({}, as({ grant: { ...f.grant, scopes: ['field:read'] } })), refused);
  await assert.rejects(f.call({ siteId: otherSite }), refused);
  await f.store.put('grants', 'second', f.grant);
  const second = f.books();
  await assert.rejects(f.call({ apply: true, previewId }, as({ grantId: 'second' })), { status: 409 });
  assert.deepEqual(f.books(), second);
  for (const fields of [{ revoked: true }, { gardenEditingPaused: true }, { scopes: ['field:read'] }, { siteIds: [otherSite] }]) {
    await f.store.put('grants', 'grant', { ...f.grant, ...fields });
    await assert.rejects(f.call({ apply: true, previewId }), refused, JSON.stringify(fields));
  }
  assert.deepEqual((await f.canvas.get()).data(), new Map(before).get(`user_map_data/${uid}/data/design_canvas`));
});

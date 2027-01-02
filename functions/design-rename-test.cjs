const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { z } = require('zod');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { registerDesign } = require('./lib/functions/src/connector/design.js');

const uid = 'synthetic-owner', siteId = 'site:-28.12345,30.12345';
const digest = value => createHash('sha256').update(value).digest('hex');
const ring = [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3], [0.1, 0.3]];
const design = {
  siteId, rev: 5, updatedAt: '2026-01-01T00:00:00.000Z', step: 'base', baseMode: 'satellite',
  frame: { centerLng: 30.12345, centerLat: -28.12345, zoom: 18, imgW: 600, imgH: 400, mPerPx: 0.25 },
  items: [], lines: [],
  zones: [{ id: 'yard', zone: 0, feature: 'patio', status: 'existing', name: 'Level platform', points: ring }],
};

async function fixture() {
  const store = new ConnectorStorage(new MemoryFirestore());
  const grant = { uid, clientId: 'synthetic', orgId: null, scopes: ['field:read', 'field:design'], siteIds: [siteId],
    createdAt: Date.now() - 1000, expiresAt: Date.now() + 3_600_000, revoked: false, accessRevision: 2 };
  const context = { grantId: 'grant', profile: { role: 'farmer', org_id: null }, grant, operator: false };
  const canvas = store.map(uid, 'design_canvas');
  await canvas.set({ designCanvasJson: JSON.stringify({ [siteId]: design }) });
  await store.map(uid, 'places').set({ places: [{ id: 'one', name: 'Fictional', lat: -28.12345, lon: 30.12345 }] });
  await store.db.doc(`profiles/${uid}`).set(context.profile);
  await store.put('grants', 'grant', grant);
  const tools = new Map();
  registerDesign((key, _d, scope, shape, write, run) => tools.set(key, { scope, write, schema: z.strictObject(shape), run }), store, 'https://example.test', {});
  const call = (args, current = context) => {
    const { schema, run } = tools.get('rename_design_features');
    return run(schema.parse({ siteId, expectedRevision: digest(JSON.stringify(design)), source: 'Requested by the grower',
      retryKey: 'name-the-yard', alternative: { name: '2019 Base Map' },
      names: [{ section: 'zones', featureId: 'yard', label: 'Yard & parking' }], ...args }), current);
  };
  const version = async id => JSON.parse((await store.map(uid, 'design_version_' + id).get()).data().canvasJson);
  return { store, context, grant, tools, canvas, call, version, books: () => structuredClone([...store.db.documents.entries()]) };
}

test('renaming a saved version makes one new copy and leaves that version and the working drawing alone', async () => {
  const f = await fixture();
  assert.deepEqual([f.tools.get('rename_design_features').scope, f.tools.get('rename_design_features').write], ['field:design', true]);
  const working = (await f.canvas.get()).data();
  const first = await f.call({ apply: true, previewId: (await f.call()).previewId });
  const original = await f.version(first.versionId);
  const next = { retryKey: 'correct-the-name', expectedRevision: first.revision,
    alternative: { name: '2019 Base Map - Yard', fromVersionId: first.versionId },
    names: [{ section: 'zones', featureId: 'yard', label: 'Parking yard' }] };
  const before = f.books();
  const preview = await f.call(next);
  assert.deepEqual(f.books(), before, 'a preview changes nothing');
  assert.deepEqual([preview.changes[0].before, preview.changes[0].after], ['Yard & parking', 'Parking yard']);
  const receipt = await f.call({ ...next, apply: true, previewId: preview.previewId });
  const copy = await f.version(receipt.versionId);
  assert.deepEqual(copy.zones, [{ ...design.zones[0], name: 'Parking yard' }]);
  assert.deepEqual(await f.version(first.versionId), original);
  assert.deepEqual((await f.canvas.get()).data(), working);
  const after = f.books();
  assert.deepEqual(await f.call({ ...next, apply: true, previewId: preview.previewId }), receipt);
  assert.deepEqual(f.books(), after, 'a retry makes no second copy');
});

test('a rename needs a named copy, its own preview, the current source and design permission', async () => {
  const f = await fixture();
  const { previewId } = await f.call();
  const before = f.books();
  await assert.rejects(async () => f.call({ alternative: undefined }), z.ZodError);
  const yard = { section: 'zones', featureId: 'yard', label: 'Yard' };
  for (const names of [[], [{ ...yard, label: '  ' }], [{ ...yard, label: 'a\nb' }], [{ ...yard, section: 'items' }], [{ ...yard, points: ring }]])
    await assert.rejects(async () => f.call({ names }), z.ZodError);
  await assert.rejects(f.call({ apply: true }), { status: 409 });
  await assert.rejects(f.call({ apply: true, previewId, names: [{ section: 'zones', featureId: 'yard', label: 'Other' }] }), { status: 409 });
  await assert.rejects(f.call({ expectedRevision: '0'.repeat(64) }), { status: 409 });
  await assert.rejects(f.call({}, { ...f.context, grant: { ...f.grant, scopes: ['field:read'] } }), { status: 403 });
  assert.deepEqual(f.books(), before);
});

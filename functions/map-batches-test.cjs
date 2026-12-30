const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PNG } = require('pngjs');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { mapModel } = require('./lib/functions/src/map-batch.js');
const { hash } = require('./lib/functions/src/connector/policy.js');
const {
  registerMapBatches,
  savePack,
  reviewBatch,
  authorisedInput,
} = require('./lib/functions/src/connector/map-batches.js');
const { assembleReviewMap } = require('./lib/functions/src/map-gallery.js');

class LocalStore extends MemoryFirestore {
  doc(path) {
    const ref = super.doc(path);
    ref.collection = (name) => this.collection(path + '/' + name);
    ref.create = async (value) => this.runTransaction(async (tx) => tx.create(ref, value));
    return ref;
  }
}
function picture(redrawn) {
  const img = new PNG({ width: 480, height: 320 });
  for (let y = 0; y < 320; y++)
    for (let x = 0; x < 480; x++)
      img.data.set(
        redrawn
          ? (x + y) % 8 < 4
            ? [180, 110, 45, 255]
            : [35, 145, 185, 255]
          : x < 240
            ? [70, 120, 80, 255]
            : [130, 90, 60, 255],
        4 * (480 * y + x),
      );
  return PNG.sync.write(img);
}
test('exact artwork survives final PNG assembly, while copies cannot enter the gallery', async () => {
  const input = picture(false);
  await assert.rejects(assembleReviewMap(input, input, 'gemini'));
  const assembled = await assembleReviewMap(input, picture(true), 'openai');
  const page = PNG.sync.read(assembled.page),
    src = PNG.sync.read(input);
  assert.equal(page.width, 2 * src.width);
  for (let y = 0; y < src.height; y++) {
    const start = (page.height - src.height + y) * page.width * 4;
    assert.deepEqual(
      page.data.subarray(start, start + src.width * 4),
      src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4),
    );
  }
});
test('a garden grant alone cannot spend, race a second claim, change a frozen PNG or survive revocation', async (t) => {
  const app = initializeApp({ projectId: 'demo-imbewu-map-test' });
  t.after(() => app.delete());
  const db = new LocalStore(),
    store = new ConnectorStorage(db);
  const uid = 'owner',
    siteId = 'site:-1.00000,2.00000',
    grantId = 'connection';
  t.mock.method(getAuth(), 'getUser', async (id) => ({ uid: id, disabled: false }));
  const grant = {
    uid,
    orgId: null,
    revoked: false,
    siteIds: [siteId],
    scopes: ['field:read', 'field:design'],
    expiresAt: Date.now() + 100000,
  };
  const c = { grantId, grant };
  await store.ref('grants', grantId).set(grant);
  await db.doc('profiles/' + uid).set({ role: 'farmer' });
  await db.doc('ai_map_accounts/' + uid).set({ enabled: true, granted: true });
  await db.doc('app_config/renders').set({
    enabled: true,
    mapRates: {
      openai: {
        low: {
          estimateMicros: 10,
          ceilingMicros: 20,
          model: mapModel('openai', 'low'),
          validUntil: Date.now() + 100000,
        },
      },
    },
  });
  await store.map(uid, 'places').set({
    places: [
      { id: 'one', lat: -1, lon: 2 },
      { id: 'two', lat: -2, lon: 3 },
    ],
  });
  const actions = {};
  registerMapBatches(
    (name, _description, _scope, _shape, _write, run) => (actions[name] = run),
    store,
    'https://example.test',
  );
  const packId = randomUUID();
  let bytes = picture(false);
  store.bucket = () => ({ file: () => ({ download: async () => [bytes] }) });
  const sceneJson = JSON.stringify({
    schemaVersion: 1,
    sourceImageDigest: null,
    state: { siteId, items: [], lines: [], zones: [], frame: {} },
    underlay: 'plain',
  });
  const designRevision = hash(sceneJson);
  await savePack(store, uid, {
    packId,
    designRevision,
    sceneJson,
    style: 'precision_atlas',
    view: 'overhead',
    sheets: [{ key: 'water', sha256: hash(bytes) }],
  });
  const input = {
    siteId,
    packId,
    designRevision,
    sheets: ['water'],
    engine: 'openai',
    quality: 'low',
    retryKey: randomUUID(),
  };
  await assert.rejects(actions.preview_map_batch({ ...input, siteId: 'site:-2.00000,3.00000' }, c));
  const { batchId, digest } = await actions.preview_map_batch(input, c);
  const submit = () => actions.submit_map_batch({ batchId, digest }, c);
  await assert.rejects(submit(), /approve/);
  const { sheetProof } = require('./lib/functions/src/connector/map-batches.js');
  const proof = await sheetProof(store, uid, { id: batchId, key: 'water' });
  assert.match(proof.image, /^data:image\/png;base64,/);
  await assert.rejects(sheetProof(store, 'other', { id: batchId, key: 'water' }));
  await assert.rejects(sheetProof(store, uid, { id: batchId, key: 'base' }));
  const approval = { id: batchId, digest, limitMicros: 20 };
  await assert.rejects(reviewBatch(store, 'someone-else', approval));
  await reviewBatch(store, uid, approval);
  const [a, b] = await Promise.all([submit(), submit()]);
  assert.deepEqual(a.jobIds, b.jobIds);
  assert.notEqual(a.replayed, b.replayed);
  const dispatch = () => authorisedInput(store, uid, a.jobIds[0], batchId, 'water');
  bytes = picture(true);
  await assert.rejects(dispatch(), /changed/);
  bytes = picture(false);
  await store.ref('grants', grantId).update({ revoked: true });
  await assert.rejects(dispatch(), /connection/);
  await store.ref('grants', grantId).update({ revoked: false });
  assert.deepEqual((await dispatch()).bytes, bytes);
  await assert.rejects(dispatch(), /Duplicate/);
});

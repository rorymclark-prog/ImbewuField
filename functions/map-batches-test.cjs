const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PNG } = require('pngjs');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { mapModel, pricedMapOptions } = require('./lib/functions/src/map-batch.js');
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
function guidePicture() {
  const img = new PNG({ width: 480, height: 320 });
  for (let y = 0; y < 320; y++)
    for (let x = 0; x < 480; x++)
      img.data.set(x % 60 < 2 || y % 60 < 2 ? [90, 90, 90, 255] : [255, 255, 255, 255], 4 * (480 * y + x));
  return PNG.sync.write(img);
}
test('the AI draws the entire page including the legend, and the exact plan is a separate intact file', async () => {
  const input = picture(false), output = picture(true);
  for (const engine of ['openai','gemini']) {
    await assert.rejects(assembleReviewMap(input, input, engine));
    const result = await assembleReviewMap(input, output, engine);
    assert.deepEqual(result.page, output);
    assert.deepEqual(result.exact, input);
    assert.deepEqual([result.width, result.height], [480, 320]);
    assert.equal(result.shapeChanged, false);
    const changed = PNG.sync.read(output);
    changed.width = 384;
    changed.height = 400;
    const native = PNG.sync.write(changed);
    const resized = await assembleReviewMap(input, native, engine);
    assert.equal(resized.shapeChanged, true);
    assert.deepEqual(resized.page, native);
    // The guide is what the painter saw. Its own lines coming back are not a finished page either.
    const guide = guidePicture();
    await assert.rejects(assembleReviewMap(input, guide, engine, guide));
    const guided = await assembleReviewMap(input, output, engine, guide);
    assert.equal(guided.guideSha256 ?? guided.verification?.guideSha256, hash(guide));
    assert.deepEqual(guided.exact, input);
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
  let guideBytes = guidePicture();
  store.bucket = () => ({ file: (path) => ({ download: async () => [/\/guide-/.test(path) ? guideBytes : bytes] }) });
  const sceneJson = JSON.stringify({
    schemaVersion: 1,
    sourceImageDigest: null,
    state: { siteId, items: [], lines: [], zones: [], frame: {} },
    underlay: 'plain',
  });
  const designRevision = hash(sceneJson);
  const guide = { key: 'water', sha256: hash(guideBytes), features: ['Key: Tap Point ×1 | 43.9,36.0'] };
  const pack = {
    packId,
    designRevision,
    sceneJson,
    style: 'precision_atlas',
    view: 'overhead',
    sheets: [{ key: 'water', sha256: hash(bytes) }],
    guides: [guide],
  };
  // A set from an older Studio tab, a guide for another sheet, and the exact map posing as a guide.
  await assert.rejects(savePack(store, uid, { ...pack, guides: undefined }));
  await assert.rejects(savePack(store, uid, { ...pack, guides: [{ ...guide, key: 'base' }] }), /one illustration guide/);
  await assert.rejects(savePack(store, uid, { ...pack, guides: [{ ...guide, sha256: hash(bytes) }] }));
  await savePack(store, uid, pack);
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
  assert.match(proof.guide, /^data:image\/png;base64,/);
  assert.notEqual(proof.guide, proof.image, 'the free preview shows the guide and the exact map apart');
  await assert.rejects(sheetProof(store, 'other', { id: batchId, key: 'water' }));
  await assert.rejects(sheetProof(store, uid, { id: batchId, key: 'base' }));
  const approval = { id: batchId, digest, limitMicros: 20 };
  await assert.rejects(reviewBatch(store, 'someone-else', approval));
  await reviewBatch(store, uid, approval);
  const [a, b] = await Promise.all([submit(), submit()]);
  assert.deepEqual(a.jobIds, b.jobIds);
  assert.notEqual(a.replayed, b.replayed);
  const job = (await db.doc('render_jobs/' + a.jobIds[0]).get()).data();
  assert.equal(require('./lib/functions/src/render-job-contract.js').workerRenderJobContractError(job), null);
  const page = job.sheets[0];
  assert.equal(page.resultKind, 'ai-page');
  assert.match(page.prompt, /^STUDIO_WHOLE_PAGE_V1\n/);
  assert.match(page.prompt, /heading, label, leader and legend/);
  assert.match(page.prompt, /Tap Point ×1/);
  assert.equal(page.geometryLock, false);
  assert.equal(page.protectMaskPath, undefined);
  const dispatch = () => authorisedInput(store, uid, a.jobIds[0], batchId, 'water');
  bytes = picture(true);
  await assert.rejects(dispatch(), /changed/);
  bytes = picture(false);
  guideBytes = picture(true);
  await assert.rejects(dispatch(), /changed/, 'a swapped guide stops before the provider');
  guideBytes = guidePicture();
  await store.ref('grants', grantId).update({ revoked: true });
  await assert.rejects(dispatch(), /connection/);
  await store.ref('grants', grantId).update({ revoked: false });
  const sent = await dispatch();
  assert.deepEqual(sent.bytes, bytes);
  assert.deepEqual(sent.guide, guideBytes);
  await assert.rejects(dispatch(), /Duplicate/);
});

test('the design photo is owner-only, bound to its registered pixels and unavailable after expiry or removal', async (t) => {
  const { ConnectorMedia } = require('./lib/functions/src/connector/media.js');
  const { ownerMap, mapLink } = require('./lib/functions/src/connector/map-library.js');
  const app = initializeApp({ projectId: 'demo-imbewu-map-test' });
  t.after(() => app.delete());
  t.mock.method(getAuth(), 'getUser', async (uid) => ({ uid, disabled: false }));
  const db = new LocalStore();
  const store = new ConnectorStorage(db);
  const media = new ConnectorMedia(store, 'https://test.invalid');
  const uid = 'owner',
    siteId = 'site:-1.00000,2.00000',
    packId = randomUUID();
  await store.map(uid, 'places').set({ places: [{ id: 'one', lat: -1, lon: 2 }] });
  const sceneJson = JSON.stringify({
    schemaVersion: 1,
    sourceImageDigest: hash('photo'),
    state: { siteId, items: [], lines: [], zones: [], frame: {} },
    underlay: 'photo',
  });
  const reference = { width: 480, height: 320, sha256: hash(picture(false)) };
  let bytes = picture(true);
  store.bucket = () => ({
    file: (path) => {
      const name = path.replace('renders/owner/prepared-' + packId + '/', '');
      assert.match(name, /^(reference|water|guide-water)\.png$/);
      return { download: async () => [name === 'reference.png' ? bytes : name === 'water.png' ? picture(false) : guidePicture()] };
    },
  });
  const pack = {
    packId,
    sceneJson,
    reference,
    designRevision: hash(sceneJson),
    style: 'precision_atlas',
    view: 'overhead',
    sheets: [{ key: 'water', sha256: hash(picture(false)) }],
    guides: [{ key: 'water', sha256: hash(guidePicture()), features: ['Key: Tap Point ×1'] }],
  };
  await assert.rejects(savePack(store, uid, pack), /changed/);
  bytes = picture(false);
  await assert.rejects(
    savePack(store, uid, { ...pack, reference: { ...reference, width: 479 } }),
    /dimensions/,
  );
  await savePack(store, uid, pack);
  const id = hash('map');
  await store
    .ref('finished_maps', id)
    .set({ id, siteId, uid, packId, reference, status: 'verified', imagery: 'photo' });
  assert.equal((await mapLink(media, uid, id, 'grant')).referenceUrl, undefined);
  await assert.rejects(ownerMap(media, 'other', { id }));
  const link = async () => (await ownerMap(media, uid, { id })).referenceUrl.split('/').pop();
  const cap = await link();
  assert.equal((await media.readDownload(cap)).metadata.sha256, reference.sha256);
  await store.ref('downloads', cap).update({ expiresAt: 0 });
  await assert.rejects(media.readDownload(cap), /expired/);
  const renewed = await link();
  await store.map(uid, 'places').set({ places: [{ id: 'two', lat: -2, lon: 3 }] });
  await assert.rejects(media.readDownload(renewed), /unavailable/);
});

test('ChatGPT only offers tiers with a live ceiling for the deployed model', () => {
  const valid = { model: mapModel('openai', 'low'), validUntil: 101, estimateMicros: 10, ceilingMicros: 12 };
  assert.deepEqual(pricedMapOptions(undefined, 100), []);
  const rates = {
    openai: {low: valid, medium: {...valid, ceilingMicros: 9}, high: {...valid, validUntil: 100}},
    gemini: {low: valid},
  };
  assert.deepEqual(pricedMapOptions(rates, 100), [{engine: 'openai', quality: 'low'}]);
  assert.deepEqual(pricedMapOptions(rates, 101), []);
});

test('Studio recovery publishes both private files once, only for the owner and protected worker verdict', async () => {
  const {syncStudioPage} = require('./lib/functions/src/connector/studio-gallery.js');
  const {jobSummary} = require('./lib/functions/src/connector/render-artwork.js');
  const {wholePageSettings} = require('./lib/lib/ai-render/whole-page.js');
  const {Timestamp} = require('firebase-admin/firestore');
  const db = new LocalStore(), store = new ConnectorStorage(db);
  const snapshot = db.snapshot.bind(db);
  db.snapshot = path => ({...snapshot(path), createTime: Timestamp.fromMillis(123)});
  const uid = 'owner', jobId = 'owner_saved', siteId = 'garden', sheetKey = 'all';
  const root = 'renders/' + uid + '/' + jobId;
  const inputPath = root + '/input-all.jpg', outputPath = root + '/output-all.png';
  const input = picture(false), output = picture(true);
  const files = new Map([[inputPath, input], [outputPath, output]]);
  let corrupt = true;
  store.sites = async () => [{id:siteId}];
  store.bucket = () => ({file: path => ({
    getMetadata: async () => [{size: files.get(path).length}],
    download: async () => [corrupt && path.endsWith('-exact.png') ? output : files.get(path)],
    save: async (bytes, options) => {
      assert.equal(options.preconditionOpts.ifGenerationMatch, 0);
      if (files.has(path)) throw Object.assign(Error('already saved'), {code:412});
      files.set(path, bytes);
    },
  })});
  const sceneJson = JSON.stringify({state:{siteId}, underlay:'plain', sourceImageDigest:null});
  const designRevision = hash(sceneJson);
  const params = {jobId, sheetKey, siteId, designRevision};
  const sheet = {...wholePageSettings('Whole design','Atlas','Paper',[]), key:sheetKey,
    status:'done', inputPath, outputPath};
  const job = {uid, siteId, sceneJson, designRevision, engine:'openai', model:'fixture',
    style:'photo_plan', status:'complete', sheets:[sheet]};
  const ref = db.collection('render_jobs').doc(jobId);
  const check = ref.collection('internal').doc('artwork');
  const evidence = {jobCreatedAt:123, sheets:{all:{
    status:'redrawn', sourceSha256:hash(input), outputSha256:hash(output),
  }, water:{status:'unchanged'}}};
  await ref.set(job);
  await assert.rejects(syncStudioPage(store, uid, params), /verification unavailable/);
  await check.set({...evidence, jobCreatedAt:124});
  await assert.rejects(syncStudioPage(store, uid, params), /verification unavailable/);
  await check.set(evidence);
  await assert.rejects(syncStudioPage(store, 'other', params), /unavailable/);
  await assert.rejects(syncStudioPage(store, uid, {...params,designRevision:hash('wrong')}), /completed Studio/);
  assert.equal(files.size, 2);
  await assert.rejects(syncStudioPage(store, uid, params), /changed/);
  const summary = async () => jobSummary(jobId,job,(await check.get()).data().sheets);
  assert.equal((await summary()).status, 'awaiting-finishing');
  const id = hash(JSON.stringify([uid,jobId,sheetKey]));
  assert.equal(await store.get('finished_maps',id), undefined);
  corrupt = false;
  const sync = () => syncStudioPage(store,uid,params);
  const pair = await Promise.all([sync(), sync()]);
  assert.deepEqual(pair[0],pair[1]);
  assert.equal(pair[0].mapId,id);
  const saved = await store.get('finished_maps',id);
  assert.equal(saved.sha256,hash(output));
  assert.equal(saved.sourceSha256,hash(input));
  assert.equal(saved.visualReview,'required');
  assert.equal((await check.get()).data().sheets.water.status,'unchanged');
  assert.equal((await summary()).status,'verified');
  assert.match((await summary()).next,/get_finished_map/);
  files.delete(inputPath);
  files.delete(outputPath);
  assert.deepEqual(await sync(),pair[0]);
  assert.equal(files.size,2);
});

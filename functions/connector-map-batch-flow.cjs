// The connector harness runs without Functions triggers. No live engine or
// production project may be used for a billing test.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PNG } = require('pngjs');
const { getStorage } = require('firebase-admin/storage');
const { mapModel } = require('./lib/functions/src/map-batch.js');
const { assembleReviewMap, galleryMetadata } = require('./lib/functions/src/map-gallery.js');
const { authorisedInput } = require('./lib/functions/src/connector/map-batches.js');
const { galleryPath } = require('./lib/functions/src/connector/map-library.js');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');

module.exports = async function run({ db, seed, fixture, request, oauth, connect, tool, digest, reader }) {
  assert(
    process.env.FIRESTORE_EMULATOR_HOST &&
      process.env.FIREBASE_AUTH_EMULATOR_HOST &&
      process.env.FIREBASE_STORAGE_EMULATOR_HOST,
  );
  const user = await seed('connector-map-batch', 'farmer', null);
  const uid = user.id,
    siteId = fixture.siteA;
  const store = new ConnectorStorage(db);
  const cfg = db.doc('app_config/renders'),
    old = await cfg.get();
  const client = await connect(await oauth(user, 'field:read field:design', [siteId], ['field:design']));
  try {
    await cfg.set({
      enabled: true,
      mapRates: {
        gemini: {
          high: {
            model: mapModel('gemini', 'high'),
            estimateMicros: 10,
            ceilingMicros: 20,
            validUntil: Date.now() + 600000,
          },
        },
      },
    });
    await db.doc('ai_map_accounts/' + uid).set({ enabled: true, granted: true });
    const packId = randomUUID();
    const scene = {
      schemaVersion: 1,
      sourceImageDigest: null,
      state: { siteId, items: [], lines: [], zones: [], frame: {} },
      underlay: 'plain',
    };
    const designRevision = digest(JSON.stringify(scene));
    const make = (drawn) => {
      const p = new PNG({ width: 480, height: 320 });
      for (let y = 0; y < p.height; y++)
        for (let x = 0; x < p.width; x++)
          p.data.set(
            drawn
              ? (x + y) % 8 < 4
                ? [180, 110, 45, 255]
                : [35, 145, 185, 255]
              : x < 240
                ? [70, 120, 80, 255]
                : [130, 90, 60, 255],
            4 * (y * p.width + x),
          );
      return PNG.sync.write(p);
    };
    const lines = () => {
      const p = new PNG({ width: 480, height: 320 });
      for (let y = 0; y < p.height; y++)
        for (let x = 0; x < p.width; x++)
          p.data.set(x % 60 < 2 || y % 60 < 2 ? [90, 90, 90, 255] : [255, 255, 255, 255], 4 * (y * p.width + x));
      return PNG.sync.write(p);
    };
    const source = make(false),
      output = make(true),
      guide = lines(),
      bucket = getStorage().bucket();
    const pack = {
      sceneJson: JSON.stringify(scene),
      designRevision,
      packId,
      style: 'precision_atlas',
      view: 'overhead',
      sheets: [{ key: 'water', sha256: digest(source) }],
      guides: [{ key: 'water', sha256: digest(guide), features: ['Key: Tap Point ×1 | 43.9,36.0'] }],
    };
    // Studio uploads both files first. The set is checked against the stored bytes.
    await bucket.file('renders/' + uid + '/prepared-' + packId + '/water.png').save(source);
    await bucket.file('renders/' + uid + '/prepared-' + packId + '/guide-water.png').save(guide);
    const staged = await request('/map-pack', pack, user.idToken);
    assert.equal(staged.res.status, 200);
    assert.equal((await tool(client, 'list_map_packs', { siteId })).packs[0].packId, packId);
    await tool(client, 'list_map_packs', { siteId: fixture.siteB }, true);
    const input = {
      siteId,
      packId,
      designRevision,
      sheets: ['water'],
      engine: 'gemini',
      quality: 'high',
      retryKey: randomUUID(),
    };
    const quote = await tool(client, 'preview_map_batch', input);
    const arg = { batchId: quote.batchId, digest: quote.digest };
    await tool(client, 'submit_map_batch', arg, true);
    const approve = { id: quote.batchId, digest: quote.digest, limitMicros: 20 };
    assert.notEqual(
      (await request('/map-review', { ...approve, limitMicros: 19 }, user.idToken)).res.status,
      200,
    );
    assert.equal((await request('/map-review', approve, user.idToken)).res.status, 200);
    const result = await tool(client, 'submit_map_batch', arg);
    const jobId = result.jobIds[0];
    assert.deepEqual((await tool(client, 'submit_map_batch', arg)).jobIds, [jobId]);
    const d = await authorisedInput(store, uid, jobId, arg.batchId, 'water');
    assert.deepEqual(d.bytes, source);
    assert.deepEqual(d.guide, guide);
    await assert.rejects(authorisedInput(store, uid, jobId, arg.batchId, 'water'));
    await assert.rejects(assembleReviewMap(source, source, 'gemini', guide));
    const page = await assembleReviewMap(source, output, 'gemini', guide);
    const id = digest(jobId);
    assert.deepEqual(page.page, output);
    assert.deepEqual(page.exact, source);
    await bucket.file(galleryPath(uid, id)).save(page.page);
    const { exactPath } = require('./lib/functions/src/connector/map-library.js');
    await bucket.file(exactPath(uid, id)).save(page.exact);
    await store
      .ref('finished_maps', id)
      .create({ ...galleryMetadata(d.quote, jobId, 'water', source, output, page,
        'STUDIO_WHOLE_PAGE_V1\n' + JSON.stringify(['Key: Tank ×4 | 10.0,10.0'])), id, uid });
    assert.equal((await tool(client, 'list_finished_maps', { siteId })).maps[0].id, id);
    await tool(reader, 'get_finished_map', { mapId: id }, true);
    const map = await tool(client, 'get_finished_map', { mapId: id });
    // The plan's own counts travel with the painted page, which nothing else reads.
    assert.deepEqual(map.planFacts, ['Tank ×4']);
    assert.equal(digest(Buffer.from(await (await fetch(map.downloadUrl)).arrayBuffer())), map.sha256);
    assert.equal(map.sha256, digest(output));
    assert.deepEqual(Buffer.from(await (await fetch(map.exactUrl)).arrayBuffer()), source);
    const legacy = 'renders/' + uid + '/probe/';
    await bucket.file(legacy + 'input-water.jpg').save(source);
    await bucket.file(legacy + 'output-water.png').save(source);
    await db
      .doc('render_jobs/probe')
      .set({
        uid,
        siteId,
        engine: 'gemini',
        status: 'complete',
        sheets: [{ key: 'water', status: 'done', outputPath: legacy + 'output-water.png' }],
      });
    assert.equal(
      (await tool(client, 'inspect_render_artwork', { jobId: 'probe', sheetKey: 'water' })).artwork.status,
      'unchanged',
    );
  } finally {
    await client.close();
    if (old.exists) await cfg.set(old.data());
    else await cfg.delete();
  }
};

// The actions only this flow calls. The full connector run checks that nothing else was missed.
module.exports.MAP_TOOLS = ['list_map_packs', 'preview_map_batch', 'submit_map_batch', 'list_finished_maps',
  'get_finished_map', 'inspect_render_artwork'];

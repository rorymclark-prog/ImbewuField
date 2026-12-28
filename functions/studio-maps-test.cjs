const assert = require('node:assert/strict');
const test = require('node:test');
const { z } = require('zod');

class MemoryFirestore {
  constructor() {
    this.documents = new Map();
    this.nextId = 0;
    this.pending = Promise.resolve();
  }

  collection(path) {
    return { doc: (id = 'auto-' + this.nextId++) => this.doc(`${path}/${id}`) };
  }

  doc(path) {
    const id = path.split('/').at(-1);
    return {
      path,
      id,
      get: async () => this.snapshot(path),
      set: async value => this.documents.set(path, structuredClone(value)),
      update: async fields => this.update(path, fields),
    };
  }

  snapshot(path) {
    const value = this.documents.get(path);
    return { exists: value !== undefined, data: () => structuredClone(value) };
  }

  update(path, fields) {
    assert.ok(this.documents.has(path), `Missing document ${path}`);
    this.documents.set(path, { ...this.documents.get(path), ...structuredClone(fields) });
  }

  runTransaction(work) {
    // Serialize transactions like a retry after a competing claim commits.
    const result = this.pending.then(async () => {
      const commits = [];
      const read = ref => {
        assert.equal(commits.length, 0, 'Firestore transactions must read before writing');
        return this.snapshot(ref.path);
      };
      const value = await work({
        get: async ref => read(ref),
        getAll: async (...refs) => refs.filter(ref => ref.path).map(read),
        create: (ref, fields) => commits.push(() => {
          assert.ok(!this.documents.has(ref.path), 'Duplicate document ' + ref.path);
          this.documents.set(ref.path, structuredClone(fields));
        }),
        set: (ref, fields) => commits.push(() => this.documents.set(ref.path, structuredClone(fields))),
        update: (ref, fields) => commits.push(() => this.update(ref.path, fields)),
      });
      for (const commit of commits) commit();
      return value;
    });
    this.pending = result.catch(() => {});
    return result;
  }
}

const { createHash } = require('node:crypto');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { handleStudioMaps, registerStudioMaps } = require('./lib/functions/src/connector/studio-maps.js');

const uid = 'synthetic-sheet-owner';
const outsider = 'synthetic-outsider';
const siteId = 'site:-28.12345,30.12345';
const otherSite = 'site:-28.54321,30.54321';
const origin = 'https://example.test';
const design = {
  siteId,
  rev: 5,
  updatedAt: '2026-02-01T00:00:00.000Z',
  step: 'base',
  frame: { centerLng: 30.12345, centerLat: -28.12345, zoom: 18, imgW: 600, imgH: 400, mPerPx: 0.25 },
  baseMode: 'satellite',
  items: [{ id: 'fixture-tree', defId: 'tree_mango', x: 0.4, y: 0.6, status: 'proposed' }],
  lines: [],
  zones: [],
};
const denied = error => Number.isInteger(error.status) && error.status >= 400 && error.status < 500;
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
// The fixture spells out the canonical key order independently of the server helper.
const geometryHash = sha([
  { centerLat: -28.12345, centerLng: 30.12345, imgH: 400, imgW: 600, mPerPx: 0.25, zoom: 18 },
  [{ defId: 'tree_mango', id: 'fixture-tree', status: 'proposed', x: 0.4, y: 0.6 }],
  [], [],
  { baseMode: 'satellite' },
]);

async function fixture() {
  const store = new ConnectorStorage(new MemoryFirestore());
  const profile = { role: 'farmer', org_id: null };
  const grant = {
    uid, clientId: 'synthetic-client', orgId: null, scopes: ['field:read', 'field:design'],
    siteIds: [siteId, otherSite], createdAt: Date.now() - 1000, expiresAt: Date.now() + 600_000, revoked: false,
  };
  const c = { grantId: 'synthetic-grant', profile, grant, operator: false };
  const saveDesign = state => store.map(uid, 'design_canvas').set({ designCanvasJson: JSON.stringify({ [siteId]: state }) });
  await saveDesign(design);
  await store.map(uid, 'places').set({
    places: [
      { id: 'first', name: 'Fictional garden', lat: -28.12345, lon: 30.12345 },
      { id: 'second', name: 'Fictional second garden', lat: -28.54321, lon: 30.54321 },
    ],
  });
  await store.db.doc(`profiles/${uid}`).set(profile);
  await store.put('grants', c.grantId, grant);
  const registry = new Map();
  registerStudioMaps((name, _description, scope, shape, write, run) => {
    registry.set(name, { scope, write, schema: z.strictObject(shape), run });
  }, store, origin);
  const call = (name, args, context = c) => {
    const { schema, run } = registry.get(name);
    return run(schema.parse(args), context);
  };
  const prepare = (args, context) => call('request_studio_maps', {
    siteId, expectedRevision: sha(design), retryKey: 'fixture-request', ...args,
  }, context);
  const status = (requestId, context = c, site = siteId) =>
    call('get_studio_map_status', { requestId, siteId: site }, context);
  const claim = (requestId, body, owner = uid) =>
    handleStudioMaps(store, owner, { action: 'claim', requestId, siteId, geometryHash, ...body });
  const finish = (requestId, claimId, body, owner = uid) =>
    handleStudioMaps(store, owner, { action: 'finish', requestId, siteId, claimId, status: 'saved', saved: 2, rendered: 2, ...body });
  return { c, store, registry, saveDesign, prepare, status, claim, finish };
}

test('the design scope and exact revision are required to prepare a native Studio sheet request', async () => {
  const f = await fixture();
  const request = f.registry.get('request_studio_maps');
  const status = f.registry.get('get_studio_map_status');
  assert.equal(request.scope, 'field:design');
  assert.equal(request.write, true);
  assert.equal(status.scope, 'field:read');
  assert.equal(status.write, false);
  const reader = { ...f.c, grant: { ...f.c.grant, scopes: ['field:read'] } };
  await assert.rejects(() => f.prepare({}, reader), { status: 403 });
  await assert.rejects(() => f.prepare({ expectedRevision: '0'.repeat(64) }), { status: 409 });
  const pending = await f.prepare();
  assert.equal(pending.status, 'pending');
  assert.equal(pending.siteId, siteId);
  assert.equal(pending.expectedRevision, sha(design));
  assert.equal(new URL(pending.studioUrl).origin, origin);
  assert.equal((await f.prepare()).requestId, pending.requestId);
});

test('a different account, connection, or site cannot claim or read a private sheet request', async () => {
  const f = await fixture();
  const { requestId } = await f.prepare();
  const outsiderContext = { ...f.c, grant: { ...f.c.grant, uid: outsider } };
  const otherConnection = { ...f.c, grantId: 'synthetic-other-grant' };
  await f.store.put('grants', otherConnection.grantId, otherConnection.grant);
  await assert.rejects(() => f.status(requestId, outsiderContext), denied);
  await assert.rejects(() => f.status(requestId, otherConnection), denied);
  await assert.rejects(() => f.status(requestId, f.c, otherSite), denied);
  await assert.rejects(() => f.claim(requestId, {}, outsider), denied);
  await assert.rejects(() => f.claim(requestId, { siteId: otherSite }), denied);
  assert.equal((await f.status(requestId)).status, 'pending');
});

test('withdrawn design scope or garden selection blocks a claim from a previously approved link', async () => {
  for (const change of [{ scopes: ['field:read'] }, { siteIds: [otherSite] }]) {
    const f = await fixture();
    const { requestId } = await f.prepare();
    await f.store.put('grants', f.c.grantId, { ...f.c.grant, ...change });
    await assert.rejects(() => f.claim(requestId), { status: 403 });
    await f.store.put('grants', f.c.grantId, f.c.grant);
    assert.equal((await f.status(requestId)).status, 'pending');
  }
});

test('a sheet claim checks the device geometry and saved revision, allowing only Studio navigation', async () => {
  const f = await fixture();
  const { requestId } = await f.prepare();
  await assert.rejects(() => f.claim(requestId, { geometryHash: '0'.repeat(64) }), denied);
  await f.saveDesign({ ...design, items: [{ ...design.items[0], x: 0.7 }] });
  await assert.rejects(() => f.claim(requestId), denied);
  await f.saveDesign({ ...design, rev: 6 });
  await assert.rejects(() => f.claim(requestId), denied);
  await f.saveDesign({ ...design, step: 'review' });
  assert.equal(typeof (await f.claim(requestId)).claimId, 'string');
});

test('only one Studio window claims a sheet and only its receipt records the terminal status', async () => {
  const f = await fixture();
  const { requestId } = await f.prepare();
  assert.equal((await f.status(requestId)).status, 'pending');
  const attempts = await Promise.allSettled([f.claim(requestId), f.claim(requestId)]);
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
  const { claimId } = attempts.find(result => result.status === 'fulfilled').value;
  const running = await f.status(requestId);
  assert.equal(running.status, 'claimed');
  assert.equal(running.claimId, undefined);
  await assert.rejects(() => f.finish(requestId, '0'.repeat(64)), denied);
  await assert.rejects(() => f.finish(requestId, claimId, {}, outsider), denied);
  await assert.rejects(() => f.finish(requestId, claimId, { saved: 3, rendered: 2 }), denied);
  assert.equal((await f.status(requestId)).status, 'claimed');
  await f.finish(requestId, claimId, { status: 'partial', saved: 1, rendered: 2 });
  const reported = await f.status(requestId);
  assert.equal(reported.status, 'partial');
  assert.equal(reported.saved, 1);
  assert.equal(reported.rendered, 2);
  assert.equal(reported.source, 'device-reported');
  const replay = await f.prepare();
  assert.equal(replay.requestId, requestId);
  assert.equal(replay.status, 'partial');
  assert.equal(replay.saved, 1);
  assert.equal(replay.rendered, 2);
  await assert.rejects(() => f.finish(requestId, claimId), denied);
  await assert.rejects(() => f.claim(requestId), denied);
  assert.deepEqual(await f.status(requestId), reported);
});

test('an expired request cannot start after the owner reopens its Studio link', async () => {
  const f = await fixture();
  const { requestId } = await f.prepare();
  const records = [...f.store.db.documents.entries()].filter(([path]) =>
    path.startsWith('assistant_studio_maps/'));
  assert.equal(records.length, 1);
  const expiresAt = Date.now() - 1;
  f.store.db.update(records[0][0], { createdAt: expiresAt - 1000, expiresAt });
  assert.equal((await f.status(requestId)).status, 'expired');
  await assert.rejects(() => f.claim(requestId), { status: 410 });
});

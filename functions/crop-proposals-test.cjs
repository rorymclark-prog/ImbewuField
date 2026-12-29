const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { z } = require('zod');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { handleCropProposals, registerCropProposals } = require('./lib/functions/src/connector/crop-proposals.js');
const { bindSiteContext } = require('./lib/lib/international/site-context.js');

const uid = 'synthetic-crop-owner';
const outsider = 'synthetic-crop-outsider';
const siteId = 'site:-28.12345,30.12345';
const otherSite = 'site:-28.54321,30.54321';
const origin = 'https://example.test';
const savedAt = '2026-01-01T00:00:00.000Z';
const design = {
  siteId,
  rev: 5,
  updatedAt: savedAt,
  step: 'base',
  frame: { centerLng: 30.12345, centerLat: -28.12345, zoom: 18, imgW: 600, imgH: 400, mPerPx: 0.25 },
  baseMode: 'satellite',
  items: [
    { id: 'raised-bed-a', defId: 'raised_bed', x: 0.4, y: 0.6, wM: 2, hM: 1, status: 'proposed' },
    { id: 'raised-bed-b', defId: 'raised_bed', x: 0.5, y: 0.6, wM: 2, hM: 1, status: 'proposed' },
    { id: 'fixture-tree', defId: 'tree_mango', x: 0.6, y: 0.6, status: 'proposed' },
  ],
  lines: [],
  zones: [],
};
const row = { bedId: 'raised-bed-a', cropKey: 'tomatoes', sowMonth: 9, areaFraction: 0.5 };
const revision = createHash('sha256').update(JSON.stringify(design)).digest('hex');
const denied = error => Number.isInteger(error.status) && error.status >= 400 && error.status < 500;

async function fixture(countryCode = 'ZA') {
  const store = new ConnectorStorage(new MemoryFirestore());
  const profile = { role: 'farmer', org_id: null };
  const grant = {
    uid, clientId: 'synthetic-client', orgId: null, scopes: ['field:read', 'field:design'],
    siteIds: [siteId, otherSite], createdAt: Date.now() - 1000, expiresAt: Date.now() + 2 * 60 * 60_000, revoked: false,
  };
  const context = { grantId: 'synthetic-grant', profile, grant, operator: false };
  const bedDesign = store.map(uid, 'design_canvas');
  const saveDesign = state => bedDesign.set({ designCanvasJson: JSON.stringify({ [siteId]: state }) });
  const places = store.map(uid, 'places');
  const savePlace = code => {
    const place = { id: 'fixture-place', name: 'Fictional garden', lat: -28.12345, lon: 30.12345, savedAt };
    if (code) place.siteCountryContext = bindSiteContext({
      version: 1, siteId, countryCode: code, provenance: 'grower-confirmed', confirmedAt: savedAt,
      jurisdictionReference: null, agriculturalRegionReference: null,
    }, place);
    return places.set({ places: [place, { id: 'other-place', name: 'Second fictional garden', lat: -28.54321, lon: 30.54321 }] });
  };
  const saveGrant = fields => store.put('grants', context.grantId, { ...grant, ...fields });
  await saveDesign(design);
  await savePlace(countryCode);
  await store.db.doc(`profiles/${uid}`).set(profile);
  await saveGrant();
  const registry = new Map();
  registerCropProposals((name, _description, scope, shape, write, run) => {
    registry.set(name, { scope, write, schema: z.strictObject(shape), run });
  }, store, origin);
  const call = async (name, args, current = context) => {
    const { schema, run } = registry.get(name);
    return run(schema.parse(args), current);
  };
  const prepare = (args, current) => call('prepare_crop_proposal', {
    siteId, expectedRevision: revision, retryKey: 'synthetic-proposal', calendar: 'summer', rows: [row], ...args,
  }, current);
  const status = (requestId, current, site = siteId) => call('get_crop_proposal_status', { requestId, siteId: site }, current);
  const browser = (action, requestId, fields, owner = uid) => handleCropProposals(store, owner, {
    action, requestId, siteId, ...fields,
  });
  return { store, context, registry, saveGrant, saveDesign, savePlace, bedDesign, prepare, status, browser };
}

test('a proposal is scoped as a request, retries by ID and leaves the saved design and crop book untouched', async () => {
  const f = await fixture();
  const prepare = f.registry.get('prepare_crop_proposal');
  const status = f.registry.get('get_crop_proposal_status');
  assert.deepEqual([prepare.scope, prepare.write], ['field:design', true]);
  assert.deepEqual([status.scope, status.write], ['field:read', false]);
  const accountBooks = () => [...f.store.db.documents.entries()].filter(([path]) => path.startsWith(`user_map_data/${uid}/`));
  const before = structuredClone(accountBooks());
  const readOnly = { ...f.context, grant: { ...f.context.grant, scopes: ['field:read'] } };
  await assert.rejects(() => f.prepare({}, readOnly), denied);
  await assert.rejects(() => f.prepare({ apply: true }), z.ZodError);
  await assert.rejects(() => f.prepare({ expectedRevision: '0'.repeat(64) }), { status: 409 });
  const pending = await f.prepare();
  assert.equal(pending.status, 'pending');
  assert.equal(pending.siteId, siteId);
  assert.ok(pending.expiresAt > Date.now());
  const link = new URL(pending.plannerUrl);
  assert.equal(link.origin, origin);
  assert.equal(link.pathname, '/facilitator/crops');
  assert.equal(link.searchParams.get('canvasSite'), siteId);
  assert.match(link.hash, new RegExp(pending.requestId));
  assert.ok(!link.search.includes(pending.requestId));
  assert.equal((await f.prepare()).requestId, pending.requestId);
  await assert.rejects(() => f.prepare({ rows: [{ ...row, areaFraction: 0.75 }] }), { status: 409 });
  assert.deepEqual(accountBooks(), before);
});

test('only the exact signed-in owner and selected garden can see a proposal and only its assistant can check status', async () => {
  const f = await fixture();
  const { requestId } = await f.prepare();
  await assert.rejects(() => f.browser('review', requestId, {}, outsider), denied);
  await assert.rejects(() => f.browser('claim', requestId, {}, outsider), denied);
  await assert.rejects(() => f.browser('review', requestId, { siteId: otherSite }), denied);
  const otherConnection = { ...f.context, grantId: 'other-synthetic-grant' };
  await f.store.put('grants', otherConnection.grantId, otherConnection.grant);
  await assert.rejects(() => f.status(requestId, otherConnection), denied);
  await assert.rejects(() => f.status(requestId, f.context, otherSite), denied);
  const review = await f.browser('review', requestId);
  assert.equal(review.siteName, 'Fictional garden');
  assert.equal(review.calendar, 'summer');
  assert.deepEqual(review.rows.map(({ bedId, cropKey, sowMonth, areaFraction }) => ({ bedId, cropKey, sowMonth, areaFraction })), [row]);
  assert.equal(review.claimId, undefined);
  const status = await f.status(requestId);
  assert.equal(status.status, 'pending');
  assert.equal(status.rows, undefined);
  assert.equal(status.claimId, undefined);
});

test('a one-use claim can only finish under its matching owner and claim ID', async () => {
  const f = await fixture();
  const { requestId } = await f.prepare();
  const attempts = await Promise.allSettled([f.browser('claim', requestId), f.browser('claim', requestId)]);
  const accepted = attempts.filter(result => result.status === 'fulfilled');
  assert.equal(accepted.length, 1);
  assert.ok(denied(attempts.find(result => result.status === 'rejected').reason));
  const { claimId } = accepted[0].value;
  assert.ok(claimId);
  assert.equal((await f.status(requestId)).status, 'claimed');
  await assert.rejects(() => f.browser('finish', requestId, { claimId: '0'.repeat(64), status: 'saved' }), denied);
  await assert.rejects(() => f.browser('finish', requestId, { claimId, status: 'saved' }, outsider), denied);
  await f.browser('finish', requestId, { claimId, status: 'saved' });
  assert.equal((await f.status(requestId)).status, 'saved');
  assert.equal((await f.prepare()).status, 'saved');
  await assert.rejects(() => f.browser('claim', requestId), denied);
  await assert.rejects(() => f.browser('finish', requestId, { claimId, status: 'failed' }), denied);
  const failed = await f.prepare({ retryKey: 'other-synthetic-proposal' });
  const claim = await f.browser('claim', failed.requestId);
  await f.browser('finish', failed.requestId, { claimId: claim.claimId, status: 'failed' });
  assert.equal((await f.status(failed.requestId)).status, 'failed');
  assert.equal((await f.bedDesign.get()).data().designCanvasJson, JSON.stringify({ [siteId]: design }));
});

test('withdrawal, revocation, pausing and later design or country changes prevent a pending claim', async () => {
  for (const change of [{ revoked: true }, { gardenEditingPaused: true }, { scopes: ['field:read'] }, { siteIds: [otherSite] }]) {
    const f = await fixture();
    const { requestId } = await f.prepare();
    await f.saveGrant(change);
    await assert.rejects(() => f.browser('claim', requestId), denied);
  }
  const f = await fixture();
  const { requestId } = await f.prepare();
  await f.browser('review', requestId);
  await f.saveDesign({ ...design, rev: 6, items: design.items.filter(item => item.id !== row.bedId) });
  await assert.rejects(() => f.browser('claim', requestId), denied);
  await f.saveDesign(design);
  await f.savePlace('US');
  await assert.rejects(() => f.browser('claim', requestId), denied);
});

test('a dormant link expires before the active grant', async t => {
  const f = await fixture();
  const { requestId, expiresAt } = await f.prepare();
  t.mock.method(Date, 'now', () => expiresAt + 1);
  assert.ok(Date.now() < f.context.grant.expiresAt, 'test an expired proposal with a still-valid connection');
  assert.equal((await f.status(requestId)).status, 'expired');
  await assert.rejects(() => f.browser('claim', requestId), denied);
});

test('crop proposals require confirmed South African support, real beds and verified calendar rows', async () => {
  for (const code of ['US', null]) {
    const f = await fixture(code);
    await assert.rejects(() => f.prepare(), denied);
  }
  const f = await fixture();
  for (const rows of [
    [{ ...row, bedId: 'fixture-tree' }],
    [{ ...row, bedId: 'missing-bed' }],
    [{ ...row, cropKey: 'unknown-crop' }],
    [{ ...row, sowMonth: 1 }],
    [{ ...row, cropKey: 'sunn-hemp', sowMonth: 10 }],
    [row, { ...row, sowMonth: 10 }],
  ]) {
    await assert.rejects(() => f.prepare({ rows }), denied);
  }
  await assert.rejects(() => f.prepare({ calendar: 'all-year', rows: [{ ...row, cropKey: 'kale', sowMonth: 2 }] }), denied);
  const second = { ...row, bedId: 'raised-bed-b', cropKey: 'carrots', sowMonth: 2 };
  const pending = await f.prepare({ calendar: 'all-year', rows: [{ ...row, sowMonth: 1 }, second] });
  assert.equal(pending.status, 'pending');
  const review = await f.browser('review', pending.requestId);
  assert.deepEqual(review.rows.map(({ bedId, cropKey, sowMonth }) => [bedId, cropKey, sowMonth]), [
    ['raised-bed-a', 'tomatoes', 1], ['raised-bed-b', 'carrots', 2],
  ]);
});

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { z } = require('zod');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { ConnectorAuth } = require('./lib/functions/src/connector/auth.js');
const { hash } = require('./lib/functions/src/connector/policy.js');
const { registerSurvey } = require('./lib/functions/src/connector/survey.js');
const { switchGardenAccess, takeGardenChallenge } = require('./lib/functions/src/connector/garden-access.js');

const uid = 'synthetic-owner';
const clientId = 'synthetic-client';
const grantId = 'prior-connection';
const siteId = 'site:-28.12345,30.12345';
const renewal = { id: hash(grantId), expectedRevision: 3 };
const scopes = ['field:read', 'field:write', 'field:design'];
const denied = error => [403, 409, 410].includes(error.status);

async function fixture() {
  const store = new ConnectorStorage(new MemoryFirestore());
  const auth = new ConnectorAuth(store, 'https://example.test/api/assistant', 'https://example.test');
  const profile = { role: 'farmer', org_id: null };
  await store.db.doc('profiles/' + uid).set(profile);
  await store.map(uid, 'places').set({ places: [
    { id: 'one', name: 'Fictional garden', lat: -28.12345, lon: 30.12345 },
    { id: 'two', name: 'Other garden', lat: -28.54321, lon: 30.54321 },
  ] });
  await store.put('grants', grantId, {
    uid, clientId, orgId: null, revoked: false, scopes, accessMode: 'selected',
    accessRevision: 2, siteIds: [siteId], expiresAt: Date.now() + 3600000, createdAt: Date.now(),
  });
  const queued = await switchGardenAccess(store, uid, { ...renewal, expectedRevision: 2, action: 'survey' });
  assert.equal(queued.status, 'survey-approval');
  const old = await store.get('grants', grantId);
  assert.deepEqual(old.scopes, scopes);
  assert.equal(await takeGardenChallenge(store, grantId, old), 'survey');
  assert.equal(await takeGardenChallenge(store, grantId, old), false);
  async function approve(key, client = clientId) {
    await store.put('requests', key, {
      clientId: client, clientName: 'Test assistant', redirectUri: 'https://example.test/ok',
      scopes: [...scopes, 'field:survey', 'field:create', 'field:records'],
      challenge: 'fixture', expiresAt: Date.now() + 60000, used: false, state: '',
    });
    const url = await auth.consent(key, uid, [], true, undefined, undefined, renewal);
    const code = await store.get('codes', new URL(url).searchParams.get('code'));
    const grant = await store.get('grants', code.grantId);
    assert.deepEqual(code.scopes, grant.scopes);
    return { grantId: code.grantId, profile, grant, operator: false };
  }
  return { store, approve, old: { grantId, profile, grant: old, operator: false } };
}

test('Renewing selected survey access keeps other gardens private and only the new connection sees a draft', async () => {
  const { store, approve, old } = await fixture();
  await assert.rejects(approve('wrong-client', 'different-client'), denied);
  const current = await approve('agreed');
  assert.deepEqual(current.grant.scopes, [...scopes, 'field:survey']);
  assert.deepEqual(current.grant.siteIds, [siteId]);
  assert.equal(current.grant.accessMode, 'selected');
  assert.deepEqual((await store.get('grants', grantId)).scopes, scopes);
  await assert.rejects(approve('repeat'), denied);
  const tools = {};
  registerSurvey((name, description, scope, shape, write, run) => {
    tools[name] = (args, context = current) => run(z.strictObject(shape).parse(args), context);
  }, store);
  await assert.rejects(tools.get_site_survey({ siteId: 'site:-28.54321,30.54321' }), denied);
  const { revision, canEdit } = await tools.get_site_survey({ siteId });
  assert.equal(canEdit, true);
  const answers = { siteType: 'community', goals: ['education'], notes: 'Historical example only' };
  const draft = { siteId, expectedRevision: revision, retryKey: 'fixture-survey-first', answers };
  await assert.rejects(tools.save_survey_draft(draft, old), denied);
  const preview = await tools.save_survey_draft(draft);
  assert.equal(preview.saved, false);
  assert.equal((await tools.get_site_survey({ siteId })).draft, null);
  const result = await tools.save_survey_draft({ ...draft, apply: true, previewId: preview.previewId });
  assert.equal(result.saved, true);
  const read = await tools.get_site_survey({ siteId });
  assert.deepEqual(read.draft, answers);
  assert.equal(read.survey, null);
  assert.ok(read.missing.includes('landPrepMethod'));
  assert.equal((await tools.get_site_survey({ siteId }, old)).draft, null);
});

test('A cancelled renewal cannot reconnect later using the previous selection', async () => {
  const { store, approve } = await fixture();
  await switchGardenAccess(store, uid, { ...renewal, action: 'cancel' });
  await assert.rejects(approve('after-cancel'), denied);
});

const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');

module.exports = async function surveyRenewalTest({
  user, otherUser, source, otherClientId, viewer, viewerId, siteId, otherSiteId,
  request, connect, tool, ok,
}) {
  const signedIn = async (path, body, status = 200, as = user) => {
    const result = await request('/' + path, body, as.idToken);
    assert.equal(result.res.status, status, path + ' ' + JSON.stringify(result.value?.error));
    return result.value;
  };
  const connection = async () => (await signedIn('account')).connections.find(c => c.id === viewerId);
  const action = (action, expectedRevision) => ({ id: viewerId, expectedRevision, action });
  const initially = await connection();
  await signedIn('garden-access', action('survey', initially.accessRevision), 403);
  await signedIn('connection-sites', {
    id: viewerId, expectedRevision: initially.accessRevision, access: { mode: 'selected' }, siteIds: [siteId],
  });
  const selected = await connection();
  await signedIn('garden-access', action('survey', selected.accessRevision), 403, otherUser);
  const queued = await signedIn('garden-access', action('survey', selected.accessRevision));
  assert.equal(queued.status, 'survey-approval');

  const attempt = {
    jsonrpc: '2.0', id: 501, method: 'tools/call',
    params: { name: 'get_connection', arguments: {} },
  };
  const challenged = await request('/mcp', attempt, source.access_token);
  assert.equal(challenged.res.status, 403);
  const header = challenged.res.headers.get('www-authenticate');
  assert.match(header, /error="insufficient_scope"/);
  assert.match(header, /scope="field:read field:survey"/);
  assert.match(challenged.value.error.message, /survey access/i);
  const old = await tool(viewer, 'get_connection');
  assert.deepEqual(old.scopes, ['field:read']);
  assert.deepEqual(old.siteIds, [siteId]);
  const renewal = { id: viewerId, expectedRevision: selected.accessRevision + 1 };

  const authorize = async (clientId) => {
    const verifier = randomBytes(32).toString('base64url');
    const { resource, redirect_uri } = source.payload;
    const query = new URLSearchParams({
      client_id: clientId, response_type: 'code', resource, redirect_uri,
      scope: 'field:read field:survey field:create field:design field:records',
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    const response = await request('/authorize?' + query);
    assert.equal(response.res.status, 302);
    const requestId = new URL(response.res.headers.get('location')).searchParams.get('request');
    return {
      consentPath: 'consent?request=' + requestId,
      decision: { request: requestId, approved: true, siteIds: [], surveyRenewal: renewal },
      payload: { client_id: clientId, resource, redirect_uri, code_verifier: verifier, grant_type: 'authorization_code' },
    };
  };

  const changedClient = await authorize(otherClientId);
  assert.deepEqual((await signedIn(changedClient.consentPath)).surveyRenewals, []);
  await signedIn('consent', changedClient.decision, 409);

  const sameClient = await authorize(source.clientId);
  assert.deepEqual((await signedIn(sameClient.consentPath, undefined, 200, otherUser)).surveyRenewals, []);
  await signedIn('consent', sameClient.decision, 403, otherUser);
  assert.deepEqual((await signedIn(sameClient.consentPath)).surveyRenewals, [
    { ...renewal, siteIds: [siteId], scopes: ['field:read', 'field:survey'] },
  ]);
  await signedIn('consent', { ...sameClient.decision, access: { mode: 'all' } }, 400);
  await signedIn('consent', { ...sameClient.decision, optionalScopes: ['field:records'] }, 400);
  await signedIn('consent', { ...sameClient.decision, siteIds: [otherSiteId] }, 400);
  await signedIn('consent', { ...sameClient.decision, surveyRenewal: { ...renewal, expectedRevision: selected.accessRevision } }, 409);
  const approved = await signedIn('consent', sameClient.decision);
  const code = new URL(approved.redirect).searchParams.get('code');
  const token = await request('/token', { ...sameClient.payload, code });
  assert.equal(token.res.status, 200, JSON.stringify(token.value));
  assert.equal(token.value.scope, 'field:read field:survey');
  assert.equal((await connection()).upgradeUntil, 0);
  assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);

  const reconnected = await connect(token.value);
  try {
    const access = await tool(reconnected, 'get_connection');
    assert.equal(access.accessMode, 'selected');
    assert.deepEqual(access.siteIds, [siteId]);
    assert.deepEqual(access.scopes, ['field:read', 'field:survey']);
    await tool(reconnected, 'get_site_survey', { siteId: otherSiteId }, true);
    const current = await tool(reconnected, 'get_site_survey', { siteId });
    const observation = {
      siteId, expectedRevision: current.revision, answers: { goals: ['education'] }, retryKey: 'survey-renewal',
    };
    await tool(viewer, 'save_survey_draft', observation, true);
    const review = await tool(reconnected, 'save_survey_draft', observation);
    await tool(reconnected, 'save_survey_draft', { ...observation, previewId: review.previewId, apply: true });
    const saved = await tool(reconnected, 'get_site_survey', { siteId });
    assert.deepEqual(saved.draft.goals, ['education']);
    ok(true, 'fresh same-client survey consent keeps the selected garden and leaves old tokens read-only');
  } finally {
    await reconnected.close();
  }
};

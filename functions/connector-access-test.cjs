const assert = require('node:assert/strict');

module.exports = async function accessTests({
  users,
  fixture,
  request,
  oauth,
  connect,
  tool,
  ok,
  readonly,
  db,
}) {
  const user = users['connector-a'];
  const post = async (path, body, expected = 200, as = user) => {
    const { res, value } = await request('/' + path, body, as.idToken);
    assert.equal(res.status, expected, path + ' ' + JSON.stringify(value?.error));
    return value;
  };
  const gardens = ['field:create', 'field:write', 'field:design', 'field:survey'];
  const full = await oauth(user, null, [], gardens, { mode: 'all' });
  assert.ok(full.access_token);
  const c = await connect(full),
    viewer = await connect(readonly);
  try {
    const coverage = await tool(c, 'get_connection');
    assert.deepEqual(coverage.scopes, ['field:read', ...gardens]);
    ok(
      coverage.accessMode === 'all' && !coverage.scopes.includes('field:records'),
      'full access is explicit and garden-only'
    );
    const connections = (await post('account')).connections;
    const grantId = (ref) => connections.find((t) => t.id.slice(0, 8) === ref).id;
    const id = grantId(coverage.connectionRef);
    const viewerId = grantId((await tool(viewer, 'get_connection')).connectionRef);
    const brief = { name: 'Future garden', goals: 'Test connection', pin: { lat: -30.8, lon: 30.3 } };
    const preview = await tool(c, 'prepare_new_site', brief);
    ok(preview.availableAfterSave, 'the preview explains future access');
    const saved = await tool(c, 'create_site', {
      ...brief,
      previewId: preview.previewId,
      apply: true,
      retryKey: 'future-site-only',
    });
    const siteId = saved.siteId;
    const ids = async (client) => (await tool(client, 'list_sites')).sites.map((s) => s.id);
    ok(saved.connected && (await ids(c)).includes(siteId), 'a new site is available in the same MCP session');
    await tool(viewer, 'get_site', { siteId }, true);
    const creation = {
      siteId,
      expectedRevision: 'new',
      source: 'Emulated account',
      retryKey: 'new-site-drawing',
    };
    const draft = await tool(c, 'create_design', creation);
    await tool(c, 'create_design', { ...creation, previewId: draft.previewId, apply: true });
    ok((await tool(c, 'get_design', { siteId })).rev === 1, 'new garden is editable immediately');
    const doc = db.doc('user_map_data/' + user.id + '/data/places');
    const current = (await doc.get()).data();
    const direct = { ...current.places[0], id: 'app-only', lat: -29.001, lon: 30.0001, name: 'App fixture' };
    await doc.update({ places: [...current.places, direct] });
    const fromApp = 'site:-29.00100,30.00010';
    ok((await ids(c)).includes(fromApp), 'a garden saved by the app joins the same session');
    const project = await post('garden-project', {
      name: 'Test group',
      expectedRevision: 0,
      siteIds: [fixture.siteA],
    });
    const change = {
      id,
      access: { mode: 'project', projectId: project.id, projectRevision: project.revision },
      siteIds: [],
      expectedRevision: 0,
    };
    await post('connection-sites', change, 403, users['connector-ngo']);
    await post('connection-sites', { ...change, scopes: ['field:costs'] }, 400);
    await post('connection-sites', { ...change, access: { mode: 'organisation' } }, 400);
    await post('connection-sites', { ...change, siteIds: [siteId] }, 400);
    await post(
      'garden-project',
      { projectId: project.id, name: project.name, expectedRevision: 1, siteIds: [] },
      403,
      users['connector-ngo']
    );
    await post('connection-sites', change);
    assert.deepEqual(await ids(c), [fixture.siteA]);
    await post('connection-sites', change, 409);
    await tool(c, 'get_site', { siteId }, true);
    const plan = await tool(c, 'get_site_survey', { siteId: fixture.siteA });
    const partial = {
      siteId: fixture.siteA,
      answers: { goals: ['education'] },
      expectedRevision: plan.revision,
      retryKey: 'removed-garden',
    };
    const work = await tool(c, 'save_survey_draft', partial);
    const update = {
      projectId: project.id,
      name: project.name,
      expectedRevision: 1,
      siteIds: [siteId, fromApp],
    };
    await post('garden-project', { ...update, siteIds: ['site:-1.11111,1.11111'] }, 403);
    await post('garden-project', update);
    await post('garden-project', update, 409);
    await post('connection-sites', { ...change, expectedRevision: 1 }, 409);
    await tool(c, 'save_survey_draft', { ...partial, apply: true, previewId: work.previewId }, true);
    assert.deepEqual((await ids(c)).sort(), [siteId, fromApp].sort());
    ok(
      (await tool(c, 'get_tool_coverage')).selectedSites === 2,
      'project membership follows changes without new tokens'
    );
    const selected = { id, access: { mode: 'selected' }, siteIds: [fromApp], expectedRevision: 1 };
    await post('connection-sites', selected);
    assert.deepEqual(await ids(c), [fromApp]);
    await post('connection-sites', {
      id: viewerId,
      access: { mode: 'all' },
      siteIds: [],
      expectedRevision: 0,
    });
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    await tool(viewer, 'create_design', { ...creation, siteId: fromApp }, true);
    ok(
      (await ids(viewer)).includes(siteId),
      'changing garden visibility cannot turn a read token into a writer'
    );
    await post('connection-sites', { id, access: { mode: 'all' }, siteIds: [], expectedRevision: 2 });
    const narrow = (await tool(c, 'get_connection')).scopes;
    assert.deepEqual(narrow, coverage.scopes);
    await tool(
      c,
      'get_spending_summary',
      { from: '2025-01-01T00:00:00Z', through: '2025-02-01T00:00:00Z' },
      true
    );
    await tool(c, 'get_site', { siteId: 'site:-1.11111,1.11111' }, true);

    const toggle = (id, expectedRevision, action) => ({ id, expectedRevision, action });
    const pause = toggle(id, 3, 'pause');
    await post('garden-access', pause, 403, users['connector-ngo']);
    await post('garden-access', { ...pause, scopes: ['field:costs'] }, 400);
    await post('garden-access', { ...pause, action: 'admin' }, 400);
    await post('garden-access', { ...pause, expectedRevision: 1 }, 409);
    const before = await tool(c, 'get_connection');
    const proposed = { name: 'Not saved', goals: 'Switch protection', pin: { lat: -30.801, lon: 30.3 } };
    const pending = await tool(c, 'prepare_new_site', proposed);
    ok((await post('garden-access', pause)).status === 'paused', 'owner pauses all garden edits');
    await post('garden-access', pause, 409);
    const paused = await tool(c, 'get_connection');
    assert.deepEqual(paused.scopes, ['field:read']);
    assert.deepEqual(paused.siteIds, before.siteIds);
    assert.equal(paused.expiresAt, before.expiresAt);
    const stopped = await tool(
      c,
      'create_site',
      {
        ...proposed,
        previewId: pending.previewId,
        apply: true,
        retryKey: 'before-pause',
      },
      true
    );
    assert.match(stopped.message, /editing is off/);
    const snapshot = await tool(c, 'get_tool_coverage');
    for (const name of [
      'create_site',
      'create_design',
      'prepare_upload',
      'save_survey_draft',
      'update_site_notes',
    ]) {
      ok(
        snapshot.actions.find((a) => a.name === name)?.scopeGranted === false,
        name + ' blocked while paused'
      );
    }
    await tool(c, 'save_survey_draft', { ...partial, apply: true, previewId: work.previewId }, true);
    await tool(c, 'create_design', { ...creation, siteId: fromApp }, true);
    await post('connection-sites', { ...selected, expectedRevision: 4 });
    assert.deepEqual((await tool(c, 'get_connection')).scopes, ['field:read']);
    ok(
      (await post('garden-access', toggle(id, 5, 'enable'))).status === 'enabled',
      'approved owner can resume without a different token'
    );
    assert.deepEqual((await tool(c, 'get_connection')).scopes, before.scopes);
    assert.deepEqual((await ids(c)).sort(), before.siteIds.slice().sort());
    await post('garden-access', toggle(id, 6, 'pause'));
    assert.deepEqual(await ids(c), [fromApp]);
    await post('garden-access', toggle(id, 7, 'enable'));
    await tool(c, 'create_design', { ...creation, siteId: fromApp, retryKey: 'switch-restored' });
    const limited = toggle(viewerId, 1, 'enable');
    const asking = await post('garden-access', limited);
    ok(asking.status === 'approval', 'limited grant can request consent without changing its OAuth scope');
    const handshake = {
      jsonrpc: '2.0',
      id: 41,
      method: 'tools/call',
      params: { name: 'get_connection', arguments: {} },
    };
    const challenge = await request('/mcp', handshake, readonly.access_token);
    assert.equal(challenge.res.status, 403);
    const header = challenge.res.headers.get('www-authenticate');
    assert.match(header, /error="insufficient_scope"/);
    assert.deepEqual(header.match(/scope="([^"]+)"/)[1].split(' '), ['field:read', ...gardens]);
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    await tool(viewer, 'create_design', { ...creation, siteId: fromApp }, true);
    await post('garden-access', toggle(viewerId, 2, 'enable'));
    await post('garden-access', toggle(viewerId, 3, 'cancel'));
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    await post('garden-access', toggle(viewerId, 4, 'enable'));
    await db
      .collection('assistant_grants')
      .doc(viewerId)
      .update({ upgradeUntil: Date.now() - 1 });
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    ok(
      (await tool(c, 'get_connection')).accessMode === 'all',
      'cancelling or timing out never changes another grant'
    );
  } finally {
    await c.close();
    await viewer.close();
  }
  return full;
};

const assert = require('node:assert/strict');

module.exports = async function accessTests({ users, fixture, request, oauth, connect, tool, ok, readonly, db }) {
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
    const creation = { siteId, expectedRevision: 'new', source: 'Emulated account', retryKey: 'new-site-drawing' };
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
    const update = { projectId: project.id, name: project.name, expectedRevision: 1, siteIds: [siteId, fromApp] };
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
    await post('connection-sites', { id: viewerId, access: { mode: 'all' }, siteIds: [], expectedRevision: 0 });
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    await tool(viewer, 'create_design', { ...creation, siteId: fromApp }, true);
    ok((await ids(viewer)).includes(siteId), 'changing garden visibility cannot turn a read token into a writer');
    await post('connection-sites', { id, access: { mode: 'all' }, siteIds: [], expectedRevision: 2 });
    const narrow = (await tool(c, 'get_connection')).scopes;
    assert.deepEqual(narrow, coverage.scopes);
    await tool(c, 'get_spending_summary', { from: '2025-01-01T00:00:00Z', through: '2025-02-01T00:00:00Z' }, true);
    await tool(c, 'get_site', { siteId: 'site:-1.11111,1.11111' }, true);
  } finally {
    await c.close();
    await viewer.close();
  }
  return full;
};

// Every role through the real tool server, with fictional records in memory.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { connectorTools } = require('./lib/functions/src/connector/tools');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage');
const { ConnectorMedia } = require('./lib/functions/src/connector/media');
const { CUSTOMER_SCOPES, SCOPES, hash } = require('./lib/functions/src/connector/policy');

const funder = 'fictional-funder';
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const pick = (data, fields) => {
  const result = {};
  for (const field of fields) {
    const path = field.split('.');
    const value = path.reduce((node, key) => node?.[key], data);
    if (value === undefined) continue;
    path.slice(0, -1).reduce((node, key) => node[key] ??= {}, result)[path.at(-1)] = value;
  }
  return result;
};

async function start(t, role, scopes = CUSTOMER_SCOPES, grantId = 'fixture') {
  const grant = { uid: 'viewer', orgId: funder, clientId: 'host', scopes, siteIds: [], createdAt: 1, expiresAt: Date.now() + 60_000, revoked: false };
  const ctx = { grantId, grant, profile: { role, org_id: funder }, operator: false };
  const docs = new Map([['profiles/viewer', ctx.profile], ['assistant_grants/' + hash(grantId), grant]]);
  const queried = [];
  const snapshot = (path, fields) => ({ id: path.split('/').at(-1), exists: docs.has(path),
    data: () => docs.has(path) ? structuredClone(fields ? pick(docs.get(path), fields) : docs.get(path)) : undefined });
  const doc = path => ({ path, get: async () => snapshot(path), collection: name => collection(path + '/' + name) });
  function collection(path, filters = [], fields, max = Infinity) {
    return {
      doc: id => doc(path + '/' + id),
      where: (field, op, value) => { assert.equal(op, '=='); return collection(path, [...filters, [field, value]], fields, max); },
      select: (...chosen) => collection(path, filters, chosen, max),
      limit: count => collection(path, filters, fields, count),
      get: async () => {
        queried.push({ path, filters, fields });
        const found = [...docs.keys()].filter(key => key.startsWith(path + '/') && !key.slice(path.length + 1).includes('/')
          && filters.every(([field, value]) => docs.get(key)[field] === value)).slice(0, max).map(key => snapshot(key, fields));
        return { size: found.length, docs: found, empty: !found.length };
      },
    };
  }
  const store = new ConnectorStorage({ doc, collection, runTransaction: async (run, options) => {
    assert.equal(options?.readOnly, true, 'a funder tool must not open a writing transaction');
    return run({ get: ref => ref.get(), getAll: (...refs) => Promise.all(refs.filter(ref => ref.get).map(ref => ref.get())) });
  } });
  store.context = async () => structuredClone(ctx);
  const server = connectorTools(store, new ConnectorMedia(store, 'https://app.example'), structuredClone(ctx), 'https://app.example/api/assistant');
  const client = new Client({ name: 'roles', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b); await client.connect(a);
  t.after(async () => { await client.close(); await server.close(); });
  const raw = (name, args = {}) => client.callTool({ name, arguments: args });
  const call = async (name, args) => { const r = await raw(name, args); assert(!r.isError, name + ' ' + r.content?.[0]?.text); return r.structuredContent; };
  const denied = async (name, args, reason) => { const r = await raw(name, args); assert.equal(r.isError, true, name); if (reason) assert.match(r.content[0].text, reason); };
  const tools = (await client.listTools()).tools;
  return { docs, ctx, call, raw, denied, queried, tools, names: tools.map(tool => tool.name).sort() };
}

test('each role is listed its own tools, and every listed tool has a guided task', async t => {
  const counts = {};
  for (const role of ['farmer', 'student', 'mentor', 'ngo', 'funder', 'admin']) {
    const { names, tools, call } = await start(t, role);
    counts[role] = names.length;
    const guide = await call('get_tool_coverage', { workflow: 'all' });
    assert.deepEqual(guide.actions.map(action => action.name).sort(), names, role);
    assert.deepEqual([...new Set(guide.workflows.flatMap(row => row.steps.map(step => step.name)))].sort(), names, role);
    const connection = await call('get_connection');
    for (const key of connection.fieldGuide.workflows) assert.ok(guide.workflows.some(row => row.task === key), role + ' ' + key);
    if (role === 'funder') {
      assert.deepEqual(names, ['export_portfolio', 'get_assessment_summary', 'get_connection', 'get_funder_report', 'get_organization_production',
        'get_portfolio_overview', 'get_profile', 'get_shared_training_evidence', 'get_tool_coverage', 'list_funded_organisations', 'prepare_programme_report']);
      assert.ok(tools.every(tool => tool.annotations.readOnlyHint), 'nothing a funder can reach writes');
    }
    if (role === 'mentor') assert.equal(connection.roleName, 'Extension officer');
  }
  const everyone = await start(t, undefined, [], '');
  t.diagnostic(JSON.stringify({ everyTool: everyone.names.length, ...counts }));
  assert.ok(Object.values(counts).every(count => count < everyone.names.length));
  assert.equal(new Set(everyone.tools.flatMap(tool => tool._meta.securitySchemes[0].scopes)).size, Object.keys(SCOPES).length - 1);
});

test('a host holding an old tool list is refused once the role changes, without waiting for a new sign-in', async t => {
  const { ctx, docs, denied, call, names } = await start(t, 'mentor');
  assert.ok(names.includes('get_training_cohort_summary'));
  ctx.profile.role = 'farmer';
  docs.set('profiles/viewer', ctx.profile);
  await denied('get_training_cohort_summary', {}, /not part of Farmer access/);
  assert.ok(!(await call('get_tool_coverage')).actions.some(action => action.name === 'get_training_cohort_summary'));
});

// Organisations a to d, with 6, 7, 2 and 9 sharing growers. d has paused funders.
function portfolio(docs) {
  const org = (id, name, controls) => {
    docs.set(`grants/${funder}_${id}`, { funder_org_id: funder, ngo_org_id: id });
    docs.set(`organizations/${id}`, { name });
    if (controls) docs.set(`organization_controls/${id}`, controls);
  };
  org('org-a', '=Alpha'); org('org-b', 'Beta'); org('org-c', 'Gamma'); org('org-d', 'Delta', { funderAccess: false });
  docs.set('organizations/org-x', { name: 'PRIVATE unfunded' });
  docs.set('grants/alias', { funder_org_id: funder, ngo_org_id: 'org-x' });
  const today = new Date().toISOString();
  const grower = (id, org_id, scopes, consent = {}) => {
    docs.set('profiles/' + id, { role: 'farmer', org_id, full_name: 'PRIVATE ' + id, network: { lat: -28.1, lon: 31.2, joinedAt: '2020-01-01' } });
    docs.set('farmer_consents/' + id, { uid: id, org_id, revoked_at: null, scopes, ...consent });
    docs.set('production_logs/' + id, { profile_id: id, org_id, crop: 'PRIVATE', kg: 10, logged_at: today });
    docs.set('sales_logs/' + id, { profile_id: id, org_id, buyer: 'PRIVATE', kg: 4, amount: 100, sold_at: today });
    docs.set('expense_logs/' + id, { profile_id: id, org_id, item: 'PRIVATE', amount: 30, spent_at: today });
    docs.set('course_progress/' + id, { profile_id: id, org_id, module: 'soil', done: true });
  };
  const all = { production: true, sales: true, expenses: true, training: true, location: true, surveys: true };
  for (const [id, count] of [['org-a', 6], ['org-b', 7], ['org-c', 2], ['org-d', 9], ['org-x', 9]])
    for (let i = 0; i < count; i++) grower(id + '-' + i, id, all);
  // None of these agreed to share with org-b.
  grower('org-b-silent', 'org-b', {}); docs.delete('farmer_consents/org-b-silent');
  grower('org-b-withdrew', 'org-b', all, { revoked_at: today });
  grower('org-b-moved', 'org-b', all, { org_id: 'org-x' });
  // One agreed to harvests only.
  grower('org-b-harvest', 'org-b', { production: true });
  // Saved while with another organisation, so it stays out of org-b's figures.
  docs.set('production_logs/elsewhere', { profile_id: 'org-b-0', org_id: 'org-x', kg: 5000, logged_at: today });
}

test('a funder sees portfolio names, with a paused organisation named as paused and nothing else', async t => {
  const { docs, call } = await start(t, 'funder');
  portfolio(docs);
  const list = await call('list_funded_organisations');
  assert.deepEqual(list.organisations, [
    { organizationId: 'org-a', name: '=Alpha', sharing: 'open' }, { organizationId: 'org-b', name: 'Beta', sharing: 'open' },
    { organizationId: 'org-d', name: 'Delta', sharing: 'paused' }, { organizationId: 'org-c', name: 'Gamma', sharing: 'open' }]);
  const report = await call('get_funder_report');
  assert.deepEqual(report.programmes.map(row => row.name), ['=Alpha', 'Beta', 'Gamma']);
});

test('the overview counts only growers who agreed, and hides a small organisation even from subtraction', async t => {
  const { docs, call, queried } = await start(t, 'funder');
  portfolio(docs);
  const view = await call('get_portfolio_overview');
  // Harvest: 6 + 7 + 2 + the grower who shares harvests only. Sales: 15.
  assert.deepEqual(view.portfolio.totals, { harvestedKg: 160, soldKg: 60, salesZar: 1500, spendingZar: 450, completedModules: 15 });
  assert.deepEqual(view.portfolio.growersSharing.production, { lower: 15, upper: 19 });
  assert.equal(view.portfolio.monthly.length, 12);
  assert.equal(view.portfolio.monthly.at(-1).harvestedKg, 160);
  const row = name => view.organisations.find(item => item.name === name);
  assert.equal(row('Beta').totals.harvestedKg, 80);
  assert.equal(row('Gamma').totals.harvestedKg, null);
  assert.equal(row('Gamma').currentGrowers, null);
  // Showing both large organisations would reveal the two growers in the third.
  assert.equal(row('=Alpha').totals.harvestedKg, null);
  assert.deepEqual(view.paused, [{ organizationId: 'org-d', name: 'Delta' }]);
  assert.doesNotMatch(JSON.stringify(view), /PRIVATE|org-x|31\.2|-28\.1|org-[abcd]-\d/);
  // A record the grower withheld is never read at all, and location never is.
  const asked = queried.filter(read => ['sales_logs', 'expense_logs', 'course_progress'].includes(read.path)).flatMap(read => read.filters.map(([, value]) => value));
  for (const id of ['org-b-silent', 'org-b-withdrew', 'org-b-moved', 'org-b-harvest', 'org-d-0', 'org-x-0']) assert.ok(!asked.includes(id), id);
  assert.ok(!queried.some(read => read.path === 'survey_responses' || read.fields?.some(field => /lat|lon|name/.test(field))));
});

test('the spreadsheet matches the overview, says Withheld rather than leaving a blank, and cannot run a formula', async t => {
  const { docs, call } = await start(t, 'funder');
  portfolio(docs);
  const { csv, filename } = await call('export_portfolio', { months: 24 });
  assert.match(filename, /^portfolio-\d{4}-\d\d-\d\d\.csv$/);
  assert.match(csv, /"'=Alpha","org-a","5 to 9","Withheld"/);
  assert.match(csv, /"Beta","org-b","10 to 14","80","28","700","210","7"/);
  assert.match(csv, /"All organisations sharing now","","15 to 19","160"/);
  assert.match(csv, /"Delta","org-d","Sharing paused by the organisation"/);
  assert.equal(csv.match(/^"\d{4}-\d\d"/gm).length, 24);
  assert.doesNotMatch(csv, /PRIVATE|org-x/);
});

test('fewer than five sharing growers gives no portfolio figure, never a zero', async t => {
  const { docs, call } = await start(t, 'funder');
  portfolio(docs);
  for (const id of ['org-a', 'org-b']) docs.delete(`grants/${funder}_${id}`);
  const view = await call('get_portfolio_overview');
  assert.ok(Object.values(view.portfolio.totals).every(value => value === null));
  assert.ok(view.portfolio.monthly.every(month => month.harvestedKg === null && month.salesZar === null));
});

test('a funder reads published training and approved photos only', async t => {
  const { docs, call, raw, denied, queried } = await start(t, 'funder');
  portfolio(docs);
  const session = (id, date, extra = {}) => ({ id, date, project: 'Soil', title: 'Compost day', venue: 'Hall', report: 'Ten people built a heap.',
    presentCount: 10, registeredCount: 12, published: true, sharedPhotoCount: 1, facilitator: 'PRIVATE', nextSteps: 'PRIVATE',
    latitude: -28.1, attendance: [{ id: 'PRIVATE', name: 'PRIVATE', present: true }], ...extra });
  const root = 'programme_evidence/org-a/';
  docs.set(root + 'sessions/one', session('one', '2026-02-01'));
  docs.set(root + 'sessions/two', session('two', '2026-03-01', { sharedPhotoCount: undefined }));
  docs.set(root + 'sessions/draft', session('draft', '2026-03-02', { published: false, title: 'PRIVATE' }));
  docs.set(root + 'photos/one', { photos: [
    { kind: 'register', shared: true, caption: 'PRIVATE register', image: pixel }, { kind: 'group', caption: 'PRIVATE unapproved', image: pixel },
    { kind: 'activity', shared: true, caption: 'Turning the heap', image: pixel }] });
  const list = await call('get_shared_training_evidence', { organizationId: 'org-a' });
  assert.deepEqual(list.sessions.map(row => [row.id, row.sharedPhotos]), [['two', 0], ['one', 1]]);
  assert.equal(list.nextAfter, null);
  assert.ok(!queried.find(read => read.path === root + 'sessions').fields.some(field => ['attendance', 'facilitator', 'nextSteps', 'latitude'].includes(field)));
  const one = await call('get_shared_training_evidence', { organizationId: 'org-a', sessionId: 'one' });
  assert.deepEqual(one.photos, [{ photo: 1, caption: 'Turning the heap' }]);
  const seen = await raw('get_shared_training_evidence', { organizationId: 'org-a', sessionId: 'one', photo: 1 });
  assert.equal(seen.content[1].type, 'image');
  assert.equal(seen.content[1].mimeType, 'image/jpeg');
  assert.doesNotMatch(JSON.stringify([list, one, seen]), /PRIVATE|28\.1/);
  await denied('get_shared_training_evidence', { organizationId: 'org-a', sessionId: 'one', photo: 2 }, /not shared/);
  await denied('get_shared_training_evidence', { organizationId: 'org-a', sessionId: 'draft' }, /not shared/);
  await denied('get_shared_training_evidence', { organizationId: 'org-d' }, /paused/);
  await denied('get_shared_training_evidence', { organizationId: 'org-x' }, /not in your portfolio/);
});

test('every new funder tool needs its own permission, a live funder role and a live connection', async t => {
  const calls = [['list_funded_organisations', {}, 'field:org'], ['get_portfolio_overview', {}, 'field:portfolio'],
    ['export_portfolio', {}, 'field:portfolio'], ['get_shared_training_evidence', { organizationId: 'org-a' }, 'field:evidence']];
  for (const [name, args, scope] of calls) {
    const without = await start(t, 'funder', CUSTOMER_SCOPES.filter(item => item !== scope));
    portfolio(without.docs);
    await without.denied(name, args, new RegExp('grant ' + scope));
    const current = await start(t, 'funder');
    portfolio(current.docs);
    await current.call(name, args);
    // The session still says funder. The profile read with the records decides.
    current.docs.set('profiles/viewer', { role: 'ngo', org_id: funder });
    await current.denied(name, args, /current funder role/);
    current.docs.set('profiles/viewer', { role: 'funder', org_id: funder });
    current.docs.set('assistant_grants/' + hash('fixture'), { ...current.ctx.grant, revoked: true });
    await current.denied(name, args, /permission changed/);
  }
});

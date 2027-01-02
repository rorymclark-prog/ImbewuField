// The funder tools and the role bundle over real sign-in and a real Firestore
// emulator. The in-memory cases are in connector-roles-test.cjs.
const assert = require('node:assert/strict');

module.exports = async function portfolioFlow({ seed, request, oauth, connect, tool, ok, db }) {
  const sponsor = 'portfolio-funder', orgs = ['portfolio-one', 'portfolio-two'];
  const [funder, officer] = await Promise.all([seed('portfolio-funder-user', 'funder', sponsor), seed('portfolio-officer', 'mentor', orgs[0])]);
  const now = new Date().toISOString();
  const batch = db.batch();
  for (const [index, org] of orgs.entries()) {
    batch.set(db.doc(`organizations/${org}`), { name: 'Fictional ' + org, kind: 'ngo' });
    batch.set(db.doc(`grants/${sponsor}_${org}`), { funder_org_id: sponsor, ngo_org_id: org });
    for (let i = 0; i < 6 + index; i++) {
      const id = `${org}-grower-${i}`;
      batch.set(db.doc(`profiles/${id}`), { role: 'farmer', org_id: org, full_name: 'PRIVATE_NAME', network: { lat: -28.77, lon: 31.77, joinedAt: '2020-01-01' } });
      batch.set(db.doc(`farmer_consents/${id}`), { uid: id, org_id: org, revoked_at: null, updated_at: now, scopes: { production: true, sales: i > 0, training: true } });
      batch.set(db.doc(`production_logs/${id}`), { profile_id: id, org_id: org, crop: 'PRIVATE_CROP', kg: 10, logged_at: now });
      batch.set(db.doc(`sales_logs/${id}`), { profile_id: id, org_id: org, crop: 'PRIVATE_CROP', kg: 1, amount: 20, sold_at: now });
      batch.set(db.doc(`expense_logs/${id}`), { profile_id: id, org_id: org, item: 'PRIVATE_ITEM', amount: 999, spent_at: now });
      batch.set(db.doc(`course_progress/${id}`), { profile_id: id, org_id: org, module: 'soil', done: true });
    }
  }
  const session = { id: 'shared', project: 'Soil', title: 'Compost day', date: '2026-02-01', venue: 'Hall', report: 'A heap was built.',
    presentCount: 8, registeredCount: 9, published: true, sharedPhotoCount: 1, facilitator: 'PRIVATE_NAME', attendance: [{ id: 'PRIVATE_ID', present: true }] };
  const evidence = db.doc('programme_evidence/' + orgs[0]);
  const image = 'data:image/jpeg;base64,' + (await require('sharp')({ create: { width: 40, height: 30, channels: 3, background: 'green' } }).jpeg().toBuffer()).toString('base64');
  batch.set(evidence.collection('sessions').doc('shared'), session);
  batch.set(evidence.collection('sessions').doc('draft'), { ...session, id: 'draft', published: false });
  batch.set(evidence.collection('photos').doc('shared'), { photos: [{ kind: 'register', shared: true, image }, { kind: 'group', shared: true, caption: 'The heap', image }] });
  await batch.commit();

  const everything = ['field:read', 'field:write', 'field:create', 'field:design', 'field:survey', 'field:harvest', 'field:records', 'field:costs',
    'field:learning', 'field:network', 'field:org', 'field:programme', 'field:portfolio', 'field:evidence', 'field:cohort', 'field:questionnaires',
    'field:assessments', 'field:visit-write', 'field:visits'];
  const clients = [];
  const ask = async (user, extra = []) => {
    // Read the approval screen's own answer first, then approve exactly that bundle.
    const pending = await oauth({ ...user, idToken: user.idToken }, everything.join(' '), ['site:0.00000,0.00000']);
    const info = await request('/consent?request=' + new URL(pending.consentUrl).searchParams.get('request'), null, user.idToken);
    const { bundle } = info.value;
    const tokens = await oauth(user, everything.join(' '), [], [...bundle.scopes.filter(scope => scope !== 'field:read'), ...extra], bundle.gardens ? { mode: 'all' } : undefined);
    const client = await connect(tokens);
    clients.push(client);
    return { info: info.value, client, connection: await tool(client, 'get_connection') };
  };
  try {
    // A permission the role cannot use is dropped even if a page sends it.
    const sponsorView = await ask(funder, ['field:records', 'field:visit-write']);
    assert.equal(sponsorView.info.roleName, 'Funder');
    assert.equal(sponsorView.info.gardens, false);
    assert.equal(sponsorView.info.notForRole, 13);
    assert.deepEqual(sponsorView.info.scopes.map(scope => scope.id).sort(), sponsorView.info.bundle.scopes.slice().sort());
    assert.deepEqual(sponsorView.connection.scopes.slice().sort(), sponsorView.info.bundle.scopes.slice().sort());
    assert.deepEqual(sponsorView.connection.siteIds, []);
    ok(!(await sponsorView.client.listTools()).tools.some(item => !item.annotations.readOnlyHint), 'a funder connection lists no writes');

    const officerView = await ask(officer);
    assert.equal(officerView.info.bundle.name, 'Extension officer');
    assert.ok(officerView.connection.fullGardenAccess && officerView.connection.scopes.includes('field:visit-write'));
    assert.ok(!officerView.connection.scopes.some(scope => ['field:portfolio', 'field:records', 'field:costs'].includes(scope)));
    await tool(officerView.client, 'get_portfolio_overview', {}, true);

    const c = sponsorView.client;
    assert.equal((await tool(c, 'list_funded_organisations')).count, 2);
    const view = await tool(c, 'get_portfolio_overview');
    assert.deepEqual(view.portfolio.totals, { harvestedKg: 130, soldKg: 11, salesZar: 220, spendingZar: null, completedModules: 13 });
    assert.deepEqual(view.organisations.map(row => row.totals.harvestedKg), [60, 70]);
    assert.match((await tool(c, 'export_portfolio')).csv, /"Withheld"/);
    const shared = await tool(c, 'get_shared_training_evidence', { organizationId: orgs[0] });
    assert.deepEqual(shared.sessions.map(row => row.id), ['shared']);
    const photo = await c.callTool({ name: 'get_shared_training_evidence', arguments: { organizationId: orgs[0], sessionId: 'shared', photo: 1 } });
    ok(photo.content[1]?.type === 'image' && photo.structuredContent.caption === 'The heap', 'only the approved photo is numbered and shown');
    assert.doesNotMatch(JSON.stringify([view, shared, photo.structuredContent]), /PRIVATE_|999|31\.77/);

    await db.doc(`farmer_consents/${orgs[0]}-grower-0`).update({ revoked_at: now });
    await db.doc(`farmer_consents/${orgs[0]}-grower-1`).update({ revoked_at: now });
    const after = await tool(c, 'get_portfolio_overview');
    assert.equal(after.portfolio.totals.harvestedKg, 110);
    assert.ok(after.organisations.every(row => row.totals.harvestedKg === null), 'four growers cannot be worked out by subtraction');
    await db.doc(`organization_controls/${orgs[0]}`).set({ funderAccess: false });
    await tool(c, 'get_shared_training_evidence', { organizationId: orgs[0] }, true);
    assert.deepEqual((await tool(c, 'get_portfolio_overview')).paused.map(row => row.organizationId), [orgs[0]]);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

// The actions only this flow calls. The full connector run checks that nothing else was missed.
module.exports.PORTFOLIO_TOOLS = ['list_funded_organisations', 'get_portfolio_overview', 'export_portfolio', 'get_shared_training_evidence'];

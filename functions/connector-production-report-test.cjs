const assert = require('node:assert/strict');

module.exports = async function connectorProductionReportTest({ seed, oauth, connect, tool, db }) {
  const orgId = 'synthetic-production-report';
  const funderId = 'synthetic-production-funder';
  const outsideId = 'synthetic-production-other';
  const manager = await seed('production-report-manager', 'ngo', orgId);
  const funder = await seed('production-report-funder', 'funder', funderId);
  const mentor = await seed('production-report-mentor', 'mentor', orgId);
  const control = db.doc(`organization_controls/${orgId}`);
  const grant = db.doc(`grants/${funderId}_${orgId}`);
  const site = (org, id) => db.doc(`production_sites/${org}/sites/${id}`);
  const publicSite = site(orgId, 'published-site');
  const privateSite = site(orgId, 'internal-site');
  const badSite = site(orgId, 'draft-site');
  const common = { observedOn: '2026-01-05', boundaryM2: 1000, updatedAt: '2026-01-05T00:00:00.000Z',
    updatedBy: 'SYNTHETIC_EDITOR', unrelatedField: 'SYNTHETIC_ARBITRARY_VALUE' };
  await Promise.all([
    control.set({ funderAccess: true }),
    grant.set({ funder_org_id: funderId, ngo_org_id: orgId }),
    db.doc(`org_permissions/${mentor.id}`).set({ analyse: true, people: true }),
    publicSite.set({ ...common, code: 'published-site', name: 'SYNTHETIC_PUBLISHED_NAME', evidence: 'SYNTHETIC_PUBLISHED_EVIDENCE',
      vegetableM2: 12, stapleM2: 30, published: true }),
    privateSite.set({ ...common, code: 'internal-site', name: ' =SUM(1,2)', evidence: '<script> & SYNTHETIC_PRIVATE',
      vegetableM2: 4, stapleM2: 6, published: false }),
    site(outsideId, 'outside-site').set({ ...common, code: 'outside-site', name: 'SYNTHETIC_OUTSIDE_NAME',
      evidence: 'SYNTHETIC_OUTSIDE_EVIDENCE', vegetableM2: 1, stapleM2: 2, published: true }),
  ]);

  const clients = [];
  const login = async (account, scope = 'field:read field:org') => {
    const client = await connect(await oauth(account, scope));
    clients.push(client);
    return client;
  };
  const report = (client, format, expectError = false, organizationId = orgId) => tool(
    client, 'get_organization_production', { organizationId, ...(format ? { format } : {}) }, expectError,
  );
  try {
    const internal = await login(manager);
    const external = await login(funder);
    const extension = await login(mentor);
    const reader = await login(funder, 'field:read');
    const periods = {earlier:{from:'2026-01-01',through:'2026-01-05'},later:{from:'2026-01-06',through:'2026-01-07'}};
    const byPeriod = (client, options={}, denied=false) => tool(client,'get_organization_production',{organizationId:orgId,periods,...options},denied);
    assert.equal((await byPeriod(internal)).coverage.earlier.recordedArea.combinedM2,52);
    const publicCounts = (await byPeriod(external)).coverage;
    assert.equal(publicCounts.earlier.sites,1);
    assert.equal(publicCounts.later.sites,0);
    assert.equal('recordedArea' in publicCounts.earlier,false);
    await byPeriod(external,{format:'csv'},true);
    await byPeriod(internal,{periods:{...periods,later:periods.earlier}},true);
    const result = await report(internal);
    assert.equal(result.organizationId, orgId);
    assert.equal(result.canManage, true);
    assert.equal(result.summary.combinedM2, 52);
    assert.equal(result.sites.length, 2);
    assert.doesNotMatch(JSON.stringify(result), /SYNTHETIC_EDITOR|SYNTHETIC_ARBITRARY_VALUE/);

    const { html } = await report(internal, 'html');
    assert.match(html, /^<!doctype html>/i);
    assert.match(html, /INTERNAL ORGANISATION DRAFT/);
    assert.match(html, /&lt;script&gt; &amp; SYNTHETIC_PRIVATE/);
    assert.doesNotMatch(html, /<script|SYNTHETIC_EDITOR|SYNTHETIC_ARBITRARY_VALUE/i);

    const csv = await report(internal, 'csv');
    assert.equal(csv.mimeType, 'text/csv;charset=utf-8');
    assert.match(csv.csv, /"' =SUM\(1,2\)"/);
    assert.doesNotMatch(csv.csv, /SYNTHETIC_EDITOR|SYNTHETIC_ARBITRARY_VALUE/);

    const preview = await tool(internal, 'get_organization_production', { organizationId: orgId, publishedOnly: true });
    assert.equal(preview.summary.combinedM2, 42);
    assert.ok(!('sites' in preview));
    const published = await report(external, 'summary');
    assert.deepEqual(published, { organizationId: orgId, summary: { sites: 1, vegetableM2: 12,
      stapleM2: 30, combinedM2: 42, hectares: 0.0042, firstObserved: '2026-01-05', lastObserved: '2026-01-05' } });
    for (const format of ['csv', 'html']) {
      const file = await report(external, format);
      assert.equal(file.status, 'draft');
      assert.doesNotMatch(file[format], /synthetic[-_]production|synthetic_|site name|site code|measurement note|published-site|internal-site|<script/i);
      assert.match(file[format], /Published sites counted/);
    }

    await report(reader, 'csv', true);
    await report(extension, 'html', true);
    await report(external, 'csv', true, outsideId);
    await report(internal, 'html', true, outsideId);
    // A withdrawn site must not come back through a historical alias.
    await badSite.set({ ...common, code: 'internal-site', name: 'SYNTHETIC_OLD',
      evidence: 'SYNTHETIC_SUPERSEDED', updatedAt: '2026-01-03', published: true, vegetableM2: 90, stapleM2: 0 });
    assert.deepEqual(await report(external, 'summary'), published);
    assert.deepEqual((await tool(external, 'get_funder_report')).programmes[0].summary, published.summary);
    await badSite.set({ published: false });
    assert.deepEqual(await report(external, 'summary'), published);
    await report(internal, 'csv', true);
    await badSite.set({ published: true });
    await report(external, 'html', true);
    await badSite.delete();

    await control.update({ funderAccess: false });
    await report(external, 'csv', true);
    assert.equal((await report(internal)).summary.combinedM2, 52);
    await control.update({ funderAccess: true });
    await grant.delete();
    await report(external, 'html', true);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

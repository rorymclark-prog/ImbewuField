const assert = require('node:assert/strict');

module.exports = async function connectorNetworkFlow({ seed, oauth, connect, tool, db }) {
  const orgId = 'synthetic-network-ngo';
  const outsideOrg = 'synthetic-network-other';
  const funderOrg = 'synthetic-network-funder';
  const [ngo, small, funder, admin] = await Promise.all([
    seed('network-ngo', 'ngo', orgId), seed('network-small', 'ngo', outsideOrg),
    seed('network-funder', 'funder', funderOrg), seed('network-admin', 'admin', orgId),
  ]);
  const uid = index => `network-private-grower-${String(index).padStart(2, '0')}`;
  const grower = (id, org, role = 'farmer') => db.doc(`profiles/${id}`).set({
    role, org_id: org, full_name: 'PRIVATE_DISPLAY_NAME', network: { lat: 1.53, lon: 19.469, joinedAt: '2020-01-03' },
  });
  const consent = (id, config, extra = {}) => db.doc(`farmer_consents/${id}`).set({
    uid: id, org_id: orgId, scopes: config, revoked_at: null, updated_at: '2026-03-01T10:00:00Z', ...extra,
  });
  const log = (collection, name, profile_id, tenant) => db.doc(`${collection}/${name}`).set({
    profile_id, org_id: tenant, amount: 987654, note: 'PRIVATE_LEDGER_NOTE',
  });
  await Promise.all([
    db.doc(`organization_controls/${orgId}`).set({ funderAccess: false }),
    db.doc(`grants/${funderOrg}_${orgId}`).set({ funder_org_id: funderOrg, ngo_org_id: orgId }),
    grower('network-private-student', orgId, 'student'), grower('network-private-outside', outsideOrg),
    consent('network-private-outside', { production: true }, { org_id: outsideOrg }),
    ...Array.from({ length: 15 }, (_, i) => grower(uid(i), orgId)),
    ...Array.from({ length: 10 }, (_, i) => consent(uid(i), { production: true, sales: i < 5, location: true })),
    consent(uid(10), { production: true }, { revoked_at: '2026-03-02T10:00:00Z' }),
    consent(uid(11), { production: true }, { org_id: outsideOrg }),
    consent(uid(12), { production: true }, { uid: uid(99) }),
    consent(uid(13), { production: 'true' }),
    ...Array.from({ length: 5 }, (_, i) => log('production_logs', `synthetic-current-${i}`, uid(i), orgId)),
    log('production_logs', 'synthetic-other-tenant-old', uid(7), outsideOrg),
    log('production_logs', 'synthetic-old-no-tenant', uid(8), null),
    log('production_logs', 'synthetic-revoked', uid(10), orgId),
    log('production_logs', 'synthetic-foreign-consent', uid(11), orgId),
    log('production_logs', 'synthetic-unshared', uid(14), orgId),
  ]);
  const clients = [];
  const login = async (account, consented = true) => {
    const client = await connect(await oauth(account, 'field:read field:network', [], consented ? ['field:network'] : []));
    clients.push(client);
    return client;
  };
  const report = (client, denied = false, input = {}) => tool(client, 'get_network_summary', input, denied);
  const scope = (report, key) => report.coverage.find(item => item.scope === key);
  try {
    const [main, smallOrg, external, operator, noConsent] = await Promise.all([
      login(ngo), login(small), login(funder), login(admin), login(ngo, false),
    ]);
    await report(external, true);
    await report(operator, true);
    await report(noConsent, true);
    await report(main, true, { organizationId: outsideOrg });
    await report(main, true, { historyMonths: 24 });
    const initial = await report(main);
    assert.deepEqual(initial.currentGrowers, { lower: 15, upper: 19 });
    assert.deepEqual(scope(initial, 'production'), {
      scope: 'production', currentConsent: { lower: 10, upper: 14 }, hasSavedRecord: { lower: 5, upper: 9 },
    });
    assert.deepEqual(scope(initial, 'sales'), { scope: 'sales', currentConsent: { lower: 5, upper: 9 }, hasSavedRecord: null });
    assert.equal(scope(initial, 'expenses').currentConsent, null);
    assert.equal(scope(initial, 'location'), undefined);
    assert.doesNotMatch(JSON.stringify(initial), /PRIVATE_|987654|19\.469|network-private|survey_responses/);
    const suppressed = await report(smallOrg);
    assert.equal(suppressed.currentGrowers, null);
    assert.ok(suppressed.coverage.every(row => row.currentConsent === null && row.hasSavedRecord === null));

    await consent(uid(4), { production: true, sales: true }, { revoked_at: '2026-03-02T10:00:00Z' });
    const revoked = await report(main);
    assert.deepEqual(scope(revoked, 'production'), {
      scope: 'production', currentConsent: { lower: 5, upper: 9 }, hasSavedRecord: null,
    });
    assert.equal(scope(revoked, 'sales').currentConsent, null);
    await db.doc(`profiles/${ngo.id}`).update({ role: 'farmer' });
    await report(main, true);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

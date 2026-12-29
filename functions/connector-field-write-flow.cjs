const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

module.exports = async function connectorFieldWriteFlow({ seed, oauth, connect, tool, db }) {
  const orgId = 'synthetic-visit-write-org';
  const outside = 'synthetic-visit-write-outside';
  const [mentor, funder, trainee, duplicate, unassigned, foreign] = await Promise.all([
    seed('visit-write-mentor', 'mentor', orgId), seed('visit-write-funder', 'funder', orgId),
    seed('visit-write-assigned', 'farmer', orgId), seed('visit-write-duplicate', 'student', orgId),
    seed('visit-write-unassigned', 'student', orgId), seed('visit-write-foreign', 'farmer', outside),
  ]);
  const profile = id => db.doc(`profiles/${id}`);
  const team = db.doc(`field_teams/${orgId}/mentors/${mentor.id}`);
  const visits = db.collection('field_team_visits').where('orgId', '==', orgId);
  const roster = [trainee.id, foreign.id];
  const name = 'Synthetic Thandé';
  await Promise.all([
    profile(trainee.id).update({ full_name: name }), profile(duplicate.id).update({ full_name: name }),
    profile(unassigned.id).update({ full_name: 'Synthetic Unassigned' }),
    profile(foreign.id).update({ full_name: 'Synthetic Foreign' }),
    team.set({ farmerIds: roster, mentorId: mentor.id, location: 'PRIVATE_NOT_FOR_ASSISTANT', guidance: '' }),
  ]);

  const clients = [];
  const login = async (account, consent = true) => {
    const client = await connect(await oauth(account, 'field:read field:visit-write', [], consent ? ['field:visit-write'] : []));
    clients.push(client);
    return client;
  };
  const find = (client, value, denied = false) => tool(client, 'find_visit_participant', { name: value }, denied);
  const prepare = (client, input, denied = false) => tool(client, 'prepare_field_visit', input, denied);
  const save = (client, input, reviewToken, denied = false) => tool(client, 'record_field_visit', {
    ...input, reviewToken, confirmed: true,
  }, denied);
  try {
    const [main, another, external, noConsent] = await Promise.all([
      login(mentor), login(mentor), login(funder), login(mentor, false),
    ]);
    await find(main, 'Wrong name', true);
    await find(main, 'Synthetic Unassigned', true);
    await find(main, 'Synthetic Foreign', true);
    await find(external, name, true);
    await find(noConsent, name, true);
    await team.update({ farmerIds: [...roster, duplicate.id] });
    await find(main, name, true);
    await team.update({ farmerIds: roster });

    const found = await find(main, '  SYNTHETIC THANDE\u0301  ');
    assert.match(found.participantRef, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(found), /visit-write-assigned|PRIVATE_NOT_FOR_ASSISTANT/);
    const input = {
      participantRef: found.participantRef,
      retryKey: 'fixture-visit-operation-00001',
      visit: { date: '2026-02-20', notes: '  We checked the shared crop plan.  ',
        observations: 'Confirmed bulb labels in the register.', focus: ['learning'],
        agreedAction: 'Review the planting record at the next visit.', followUpDate: '2026-02-26' },
    };
    await prepare(another, input, true);
    await prepare(main, { ...input, visit: { ...input.visit, latitude: -28 } }, true);
    await prepare(main, { ...input, visit: { ...input.visit, photos: [] } }, true);
    await prepare(main, { ...input, visit: { ...input.visit, date: '2026-02-30' } }, true);
    await prepare(main, { ...input, visit: { ...input.visit, agreedAction: '' } }, true);
    const first = await prepare(main, input);
    assert.equal(first.status, 'preview');
    assert.equal(first.visit.notes, input.visit.notes.trim());
    assert.equal(first.visit.followUpDate, input.visit.followUpDate);
    assert.equal(first.visit.skillResult, 'not-assessed');
    assert.doesNotMatch(JSON.stringify(first), /visit-write-assigned|latitude|photos/);
    assert.equal((await visits.get()).size, 0);
    await save(another, input, first.reviewToken, true);
    await save(main, { ...input, visit: { ...input.visit, notes: 'Different notes' } }, first.reviewToken, true);
    await tool(main, 'record_field_visit', { ...input, reviewToken: first.reviewToken }, true);
    await team.update({ guidance: 'Changed since preview' });
    await save(main, input, first.reviewToken, true);
    const second = await prepare(main, input);
    await profile(trainee.id).update({ full_name: 'Synthetic Renamed' });
    await save(main, input, second.reviewToken, true);
    await prepare(main, input, true);
    const renamed = await find(main, 'Synthetic Renamed');
    const latestInput = { ...input, participantRef: renamed.participantRef };
    assert.notEqual(latestInput.participantRef, input.participantRef);
    const third = await prepare(main, latestInput);
    await save(main, latestInput, third.reviewToken.replace(/^\d{13}/, '1000000000000'), true);
    assert.equal((await visits.get()).size, 0);
    const copies = await Promise.all([save(main, latestInput, third.reviewToken), save(main, latestInput, third.reviewToken)]);
    assert.deepEqual(copies.map(result => result.status).sort(), ['already-recorded', 'recorded']);
    assert.equal(copies[0].visitId, copies[1].visitId);
    const snapshot = await visits.get();
    assert.equal(snapshot.size, 1);
    assert.equal(snapshot.docs[0].id, copies[0].visitId);
    assert.ok(snapshot.docs[0].id.startsWith(`${mentor.id}_`));
    assert.deepEqual(snapshot.docs[0].data(), {
      ...third.visit, orgId, mentorId: mentor.id, farmerId: trainee.id, updatedAt: copies[0].recordedAt,
      originalNotes: '', location: '', latitude: null, longitude: null, photoCount: 0,
    });
    await prepare(main, { ...latestInput, visit: { ...latestInput.visit, notes: 'Different notes' } }, true);
    const occupied = { ...latestInput, retryKey: 'fixture-visit-operation-00003' };
    const suffix = createHash('sha256').update(JSON.stringify([orgId, occupied.retryKey])).digest('hex').slice(0, 40);
    const existing = db.doc(`field_team_visits/${mentor.id}_assistant-${suffix}`);
    await existing.set({ orgId, marker: 'SYNTHETIC_EXISTING_VISIT' });
    await prepare(main, occupied, true);
    assert.deepEqual((await existing.get()).data(), { orgId, marker: 'SYNTHETIC_EXISTING_VISIT' });
    await existing.delete();
    const distinct = { ...latestInput, retryKey: 'fixture-visit-operation-00002' };
    const pending = await prepare(main, distinct);
    await team.update({ farmerIds: [] });
    await save(main, distinct, pending.reviewToken, true);
    await team.update({ farmerIds: roster });
    await profile(mentor.id).update({ role: 'farmer' });
    await find(main, 'Synthetic Renamed', true);
    await prepare(main, distinct, true);
    await save(main, distinct, pending.reviewToken, true);
    assert.equal((await visits.get()).size, 1);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

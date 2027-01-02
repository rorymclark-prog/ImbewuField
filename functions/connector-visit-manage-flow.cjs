const assert = require('node:assert/strict');

// A mentor reads and closes follow-ups without the assistant ever receiving a
// grower's name or the mentor's wording.
module.exports = async function visitManageFlow({ seed, oauth, connect, tool, db }) {
  const orgId = 'synthetic-visit-manage-org';
  const [mentor, other, manager, farmer, left, foreign] = await Promise.all([
    seed('visit-manage-mentor', 'mentor', orgId), seed('visit-manage-other', 'mentor', orgId),
    seed('visit-manage-ngo', 'ngo', orgId), seed('visit-manage-farmer', 'farmer', orgId),
    seed('visit-manage-left', 'farmer', orgId), seed('visit-manage-foreign', 'farmer', 'synthetic-visit-manage-outside'),
  ]);
  const team = db.doc(`field_teams/${orgId}/mentors/${mentor.id}`);
  const roster = [farmer.id, foreign.id];
  await Promise.all([
    team.set({ mentorId: mentor.id, farmerIds: roster, location: 'PRIVATE', guidance: 'PRIVATE' }),
    db.doc(`field_teams/${orgId}/mentors/${other.id}`).set({ mentorId: other.id, farmerIds: [farmer.id], location: 'PRIVATE', guidance: '' }),
    db.doc(`profiles/${farmer.id}`).update({ full_name: 'PRIVATE Grower' }),
  ]);
  const base = { orgId, mentorId: mentor.id, farmerId: farmer.id, date: '2026-02-01', notes: 'PRIVATE notes', originalNotes: 'PRIVATE original',
    observations: 'PRIVATE seen', supportRequested: 'PRIVATE request', agreedAction: 'PRIVATE action', responsiblePerson: 'PRIVATE person',
    practicalSkill: 'PRIVATE skill', skillResult: 'demonstrated', location: 'PRIVATE place', latitude: -28.5, longitude: 30.5,
    focus: ['water'], followUpDate: '2026-02-10', photoCount: 1, updatedAt: '2026-02-01T08:00:00.000Z' };
  const visit = name => db.doc(`field_team_visits/${mentor.id}_${name}`);
  await Promise.all([
    visit('overdue').set(base),
    visit('future').set({ ...base, date: '2026-02-02', followUpDate: '2999-01-01' }),
    visit('closed').set({ ...base, date: '2026-02-03', actionCompletedOn: '2026-02-05', actionOutcome: 'PRIVATE outcome' }),
    visit('plain').set({ ...base, date: '2026-02-04', agreedAction: '', responsiblePerson: '', followUpDate: '' }),
    visit('left').set({ ...base, farmerId: left.id }),
    visit('foreign').set({ ...base, farmerId: foreign.id }),
    visit('othermentor').set({ ...base, mentorId: other.id }),
    visit('otherorg').set({ ...base, orgId: 'synthetic-visit-manage-outside' }),
  ]);
  const clients = [];
  const login = async (account, scopes = ['field:visit-list', 'field:visit-edit']) => {
    const client = await connect(await oauth(account, `field:read ${scopes.join(' ')}`, [], scopes));
    clients.push(client);
    return client;
  };
  const list = (client, input = {}, denied = false) => tool(client, 'list_field_visits', input, denied);
  const prepare = (client, input, denied = false) => tool(client, 'prepare_visit_update', input, denied);
  const save = (client, input, reviewToken, denied = false) => tool(client, 'update_field_visit', { ...input, reviewToken, confirmed: true }, denied);
  const short = result => result.visits.map(row => row.visitId.replace(`${mentor.id}_`, ''));
  try {
    const [main, again, ngo, reader, editor, totals] = await Promise.all([
      login(mentor), login(mentor), login(manager), login(mentor, ['field:visit-list']), login(mentor, ['field:visit-edit']), login(mentor, ['field:visits']),
    ]);
    await list(ngo, {}, true);
    await list(editor, {}, true);
    await list(totals, {}, true);

    const all = await list(main);
    assert.deepEqual(short(all), ['plain', 'closed', 'future', 'overdue']);
    assert.deepEqual(all.counts, { visits: 4, openActions: 2, overdueActions: 1, completedActions: 1 });
    assert.deepEqual(all.visits.map(row => row.followUp.status), ['none', 'completed', 'open', 'overdue']);
    assert.match(all.visits[0].participantRef, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(all), /PRIVATE|visit-manage-farmer|28\.5/);
    assert.deepEqual(short(await list(main, { status: 'open' })), ['future', 'overdue']);
    assert.deepEqual(short(await list(main, { status: 'overdue' })), ['overdue']);
    assert.deepEqual(short(await list(main, { from: '2026-02-02', through: '2026-02-03' })), ['closed', 'future']);
    const first = await list(main, { limit: 3 });
    assert.deepEqual(short(await list(main, { limit: 3, after: first.nextCursor })), ['overdue']);
    await list(main, { from: '2026-03-01', through: '2026-02-01' }, true);

    const input = { visitId: visit('overdue').id, retryKey: 'fixture-visit-close-operation-1',
      changes: { actionCompletedOn: '2026-02-09', actionOutcome: '  Tap repaired  ' } };
    for (const name of ['left', 'foreign', 'othermentor', 'otherorg', 'missing'])
      await prepare(main, { ...input, visitId: visit(name).id }, true);
    await prepare(reader, input, true);
    await prepare(main, { ...input, changes: {} }, true);
    await prepare(main, { ...input, changes: { farmerId: left.id } }, true);
    await prepare(main, { ...input, changes: { actionCompletedOn: '2026-02-09' } }, true);
    await prepare(main, { ...input, changes: { ...input.changes, actionCompletedOn: '2999-01-01' } }, true);

    const preview = await prepare(main, input);
    assert.equal(preview.status, 'preview');
    assert.equal(preview.followUp.before.status, 'overdue');
    assert.equal(preview.followUp.after.status, 'completed');
    assert.doesNotMatch(JSON.stringify(preview), /PRIVATE|visit-manage-farmer/);
    assert.deepEqual((await visit('overdue').get()).data(), base);

    await save(again, input, preview.reviewToken, true);
    await save(main, { ...input, changes: { ...input.changes, actionOutcome: 'Something else' } }, preview.reviewToken, true);
    await save(main, input, preview.reviewToken.replace(/^\d{13}/, '1000000000000'), true);
    await tool(main, 'update_field_visit', { ...input, reviewToken: preview.reviewToken }, true);
    // An edit in the app after the preview must win.
    await visit('overdue').update({ notes: 'PRIVATE newer notes' });
    await save(main, input, preview.reviewToken, true);

    const fresh = await prepare(main, input);
    const results = await Promise.all([save(main, input, fresh.reviewToken), save(main, input, fresh.reviewToken)]);
    assert.deepEqual(results.map(result => result.status).sort(), ['already-updated', 'updated']);
    assert.deepEqual((await visit('overdue').get()).data(), { ...base, notes: 'PRIVATE newer notes',
      actionCompletedOn: '2026-02-09', actionOutcome: 'Tap repaired', updatedAt: results[0].updatedAt });
    assert.equal((await list(main, { status: 'overdue' })).counts.overdueActions, 0);
    await prepare(main, { ...input, changes: { actionOutcome: 'Reused key' } }, true);

    const correction = { visitId: visit('future').id, retryKey: 'fixture-visit-correct-operation-1',
      changes: { date: '2026-02-01', notes: 'Corrected wording', focus: ['soil'] } };
    const reviewed = await prepare(main, correction);
    assert.doesNotMatch(JSON.stringify(reviewed), /PRIVATE/);
    assert.deepEqual(reviewed.changes, [
      { field: 'date', from: '2026-02-02', to: '2026-02-01' }, { field: 'focus', from: ['water'], to: ['soil'] },
      { field: 'notes', to: 'Corrected wording', replacesSavedText: true },
    ]);
    await team.update({ farmerIds: [] });
    await save(main, correction, reviewed.reviewToken, true);
    assert.deepEqual(short(await list(main)), []);
    await team.update({ farmerIds: roster });
    await save(main, correction, (await prepare(main, correction)).reviewToken);
    const corrected = (await visit('future').get()).data();
    assert.equal(corrected.notes, 'Corrected wording');
    assert.equal(corrected.originalNotes, base.originalNotes);
    assert.equal(corrected.photoCount, 1);

    await db.doc(`profiles/${mentor.id}`).update({ role: 'farmer' });
    await list(main, {}, true);
    await prepare(main, correction, true);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

const assert = require('node:assert/strict');

module.exports = async function visitFlow({ seed, oauth, connect, tool, db }) {
  const orgId = 'synthetic-visits';
  const mentor = await seed('visit-mentor','mentor',orgId);
  const manager = await seed('visit-manager','ngo',orgId);
  const funder = await seed('visit-funder','funder',orgId);
  const farmer = await seed('visit-farmer','farmer',orgId);
  const team = db.doc('field_teams/' + orgId + '/mentors/' + mentor.id);
  await team.set({ mentorId: mentor.id, farmerIds: [farmer.id], location: 'PRIVATE LOCATION', guidance: 'PRIVATE GUIDANCE' });
  const visit = { orgId, mentorId: mentor.id, farmerId: farmer.id, date:'2026-01-05',
    notes: 'PRIVATE NOTES', focus: ['water','soil'], agreedAction: 'PRIVATE ACTION', followUpDate: '2026-01-06' };
  await db.doc('field_team_visits/visit-mentor_one').set(visit);
  await db.doc('field_team_visits/visit-mentor_before').set({...visit,date:'2026-01-04'});
  await db.doc('field_team_visits/other-mentor_one').set({...visit,mentorId:'other-mentor'});
  await db.doc('field_team_visits/foreign').set({...visit,orgId:'outside'});
  const clients = [];
  async function login(user, scope = 'field:visits') {
    const client = await connect(await oauth(user,'field:read '+scope,[],[scope]));
    clients.push(client);
    return client;
  }
  const range = { from:'2026-01-05', through:'2026-01-05' };
  const report = (client, options = {}, denied = false) => tool(client, 'prepare_field_visit_report', {...range,...options}, denied);
  try {
    const worker = await login(mentor);
    const supervisor = await login(manager);
    const limited = await login(manager,'field:org');
    const external = await login(funder);
    await report(limited, {}, true);
    await report(external, {}, true);
    await report(worker, { from:'2026-01-06' }, true);
    await report(worker, { mentorId:'other-mentor' }, true);
    const current = await report(worker);
    assert.equal(current.counts.visits, 1);
    assert.equal(current.counts.participantsVisited, 1);
    assert.equal(current.counts.openActions, 1);
    assert.equal((await report(supervisor)).counts.visits, 2);
    const file = await report(worker, {format:'html'});
    assert.match(file.html, /Saved visits<\/dt><dd>1<\/dd>/);
    assert.doesNotMatch(JSON.stringify([current, file]), /PRIVATE|visit-mentor|visit-farmer|other-mentor/);
    await db.doc('org_permissions/'+manager.id).set({people:false});
    await report(supervisor, {}, true);
    await team.update({farmerIds:[]});
    assert.equal((await report(worker)).counts.visits, 0);
    await team.delete();
    await report(worker, {}, true);
  } finally { await Promise.all(clients.map(client=>client.close())); }
};

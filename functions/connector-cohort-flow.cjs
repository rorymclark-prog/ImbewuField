const assert = require('node:assert/strict');

module.exports = async function connectorCohortFlow({ seed, oauth, connect, tool, db }) {
  const orgId = 'synthetic-cohort-org';
  const outsideOrg = 'synthetic-cohort-outside';
  const [mentor, manager, funder, started, invited, paused, unassigned, foreign] = await Promise.all([
    seed('cohort-mentor', 'mentor', orgId), seed('cohort-manager', 'ngo', orgId),
    seed('cohort-funder', 'funder', orgId), seed('cohort-learner-started', 'farmer', orgId),
    seed('cohort-learner-invited', 'student', orgId), seed('cohort-learner-paused', 'farmer', orgId),
    seed('cohort-learner-unassigned', 'farmer', orgId), seed('cohort-learner-outside', 'student', outsideOrg),
  ]);
  const track = 'permaculture-core';
  const moduleA = 'intro-permaculture';
  const moduleB = 'reading-landscape';
  const team = db.doc(`field_teams/${orgId}/mentors/${mentor.id}`);
  const permission = db.doc(`org_permissions/${mentor.id}`);
  const date = '2026-01-03';
  const enrol = (learner, tenant = orgId, status = 'invited') => db.doc(`course_enrollments/${learner.id}_${track}`).set({
    profile_id: learner.id, org_id: tenant, status, track, cohort: 'PRIVATE_COHORT_LABEL',
  });
  const progress = (learner, module, tenant = orgId, done = true) => db.doc(`course_progress/${learner.id}_${module}`).set({
    profile_id: learner.id, org_id: tenant, module, done,
  });
  const assign = (learner, module, due_at, tenant = orgId) => db.doc(`course_assignments/${learner.id}_${module}`).set({
    profile_id: learner.id, org_id: tenant, module, due_at, note: 'PRIVATE_ASSIGNMENT_NOTE',
  });
  const session = (id, ownerId, presentCount) => db.doc(`programme_evidence/${orgId}/sessions/${id}`).set({
    ownerId, date, presentCount, published: false, attendance: [{ id: started.id, present: true, name: 'PRIVATE_REGISTER_NAME' }],
    report: 'PRIVATE_SESSION_NOTE',
  });
  const assignedTeam = { mentorId: mentor.id, farmerIds: [started.id, invited.id, paused.id, foreign.id],
    location: 'PRIVATE_LOCATION', guidance: 'PRIVATE_GUIDANCE' };
  await Promise.all([
    permission.set({ training: false, analyse: false }),
    enrol(started), enrol(invited), enrol(paused, orgId, 'paused'), enrol(unassigned), enrol(foreign, outsideOrg),
    progress(started, moduleA), progress(invited, moduleA, outsideOrg), progress(paused, moduleA),
    progress(unassigned, moduleB), progress(foreign, moduleA, outsideOrg),
    progress(invited, 'retired-syllabus-module'), progress(invited, moduleB, orgId, false),
    assign(started, moduleA, date), assign(invited, moduleA, date), assign(paused, moduleB, null),
    assign(started, 'retired-syllabus-module', date), assign(unassigned, moduleA, date), assign(foreign, moduleA, date, outsideOrg),
    session('owned-one', mentor.id, 12), session('owned-two', mentor.id, 8), session('unowned', manager.id, 90),
  ]);

  const clients = [];
  const login = async (account, consent = true) => {
    const client = await connect(await oauth(account, 'field:read field:cohort', [], consent ? ['field:cohort'] : []));
    clients.push(client);
    return client;
  };
  const report = (client, denied = false, input = {}) => tool(client, 'get_training_cohort_summary', input, denied);
  try {
    const [connected, wrongRole, external, noConsent] = await Promise.all([
      login(mentor), login(manager), login(funder), login(mentor, false),
    ]);
    await report(connected, true);
    await team.set(assignedTeam);
    await report(wrongRole, true);
    await report(external, true);
    await report(noConsent, true);
    await report(connected, true, { organizationId: outsideOrg });
    const result = await report(connected);
    assert.equal(result.assignedLearners, 3);
    assert.deepEqual(result.enrolment, { enrolled: 2, notStarted: 1, inProgress: 1, completed: 0, paused: 1, withdrawn: 0 });
    assert.deepEqual(result.assignments, { total: 3, done: 1, overdue: 1, dueSoon: 0, open: 1 });
    assert.equal(result.attendance, null);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|cohort-learner|cohort-mentor|intro-permaculture/);

    await permission.set({ training: true, analyse: false });
    const withAttendance = await report(connected);
    assert.deepEqual(withAttendance.attendance, { scope: 'mentor-owned-sessions', sessions: 2, attendances: 20 });
    assert.doesNotMatch(JSON.stringify(withAttendance), /PRIVATE_|cohort-learner|cohort-mentor|owned-one/);

    await team.update({ farmerIds: [invited.id] });
    const reassigned = await report(connected);
    assert.equal(reassigned.assignedLearners, 1);
    assert.equal(reassigned.enrolment.inProgress, 0);
    assert.equal(reassigned.assignments.done, 0);
    assert.deepEqual(reassigned.attendance, withAttendance.attendance);
    await permission.set({ training: false, analyse: false });
    assert.equal((await report(connected)).attendance, null);
    await db.doc(`profiles/${mentor.id}`).update({ role: 'farmer' });
    await report(connected, true);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

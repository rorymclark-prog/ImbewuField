const assert = require('node:assert/strict');

module.exports = async function assessmentFlow({ seed, oauth, connect, tool, db }) {
  const orgId = 'synthetic-assessment-programme';
  const funderOrg = 'synthetic-assessment-funder';
  const outside = 'synthetic-assessment-other';
  const [ngo, mentor, funder, farmer] = await Promise.all([
    seed('assessment-ngo', 'ngo', orgId), seed('assessment-mentor', 'mentor', orgId),
    seed('assessment-funder', 'funder', funderOrg), seed('assessment-farmer', 'farmer', orgId),
  ]);
  const participantIds = Array.from({ length: 6 }, (_, index) => `PRIVATE_PARTICIPANT_${index}`);
  const before = 'synthetic-assessment-before';
  const after = 'synthetic-assessment-after';
  const privateBaseline = 'synthetic-assessment-private';
  const outsideBaseline = 'synthetic-assessment-outside';
  const assessments = db.collection('mel_assessments');
  const permissions = db.doc(`org_permissions/${mentor.id}`);
  const controls = db.doc(`organization_controls/${orgId}`);
  const grant = db.doc(`grants/${funderOrg}_${orgId}`);
  const base = {
    orgId, participantIds, title: 'Synthetic stage', project: 'Synthetic project', due: '2026-03-01',
    version: 1, state: 'closed', published: true, action: 'PRIVATE_ACTION', actionOwner: 'PRIVATE_OWNER',
  };
  const saveResponse = (assessmentId, participantId, answers, extra = {}) =>
    assessments.doc(assessmentId).collection('responses').doc(participantId).set({
      orgId, participantId, assessmentId, consent: true, submittedAt: '2026-03-01T10:00:00.000Z',
      version: 1, language: 'en', answers, ...extra,
    });
  await Promise.all([
    permissions.set({ analyse: false }), controls.set({ funderAccess: true }),
    grant.set({ funder_org_id: funderOrg, ngo_org_id: orgId }),
    assessments.doc(before).set({ ...base, stage: 'baseline' }),
    assessments.doc(after).set({ ...base, stage: 'closeout' }),
    assessments.doc(privateBaseline).set({ ...base, stage: 'baseline', published: false, title: 'PRIVATE_BASELINE' }),
    assessments.doc(outsideBaseline).set({ ...base, stage: 'baseline', orgId: outside }),
    ...participantIds.flatMap((id, index) => [
      saveResponse(before, id, { growing_m2: '10' }),
      saveResponse(after, id, { growing_m2: '20', water_reliable: index ? 'yes' : 'no', staff_help: '5', support_change: 'PRIVATE_COMMENT' }),
    ]),
    saveResponse(after, 'PRIVATE_UNASSIGNED', { growing_m2: '9999' }),
  ]);

  const clients = [];
  const login = async (account, consent = true) => {
    const client = await connect(await oauth(account, 'field:read field:assessments', [], consent ? ['field:assessments'] : []));
    clients.push(client);
    return client;
  };
  const report = (client, options = {}, denied = false) => tool(client, 'get_assessment_summary', { organizationId: orgId, ...options }, denied);
  const byMeasure = (result, key) => result.metrics.find(metric => metric.id === key);
  try {
    const [internal, extension, external, participant, unsigned] = await Promise.all([
      login(ngo), login(mentor), login(funder), login(farmer), login(ngo, false),
    ]);
    const internalList = await report(internal);
    assert.deepEqual(internalList.assessments.map(record => record.id).sort(), [after, before, privateBaseline].sort());
    assert.equal((await report(internal, { assessmentId: privateBaseline })).completed, 0);
    await report(participant, {}, true);
    await report(unsigned, {}, true);
    await report(extension, {}, true);
    await permissions.set({ analyse: true });
    const evaluated = await report(extension, { assessmentId: after });
    assert.equal(byMeasure(evaluated, 'growing_m2').mean, 20);
    assert.equal(byMeasure(evaluated, 'staff_help').n, 6);
    assert.doesNotMatch(JSON.stringify(evaluated), /PRIVATE_|participantIds|actionOwner/);
    await permissions.set({ analyse: false });
    await report(extension, {}, true);

    const publishedList = await report(external);
    assert.deepEqual(publishedList.assessments.map(record => record.id).sort(), [after, before].sort());
    await report(external, { assessmentId: privateBaseline }, true);
    await report(external, { assessmentId: after, compareId: privateBaseline }, true);
    await report(external, { organizationId: outside, assessmentId: outsideBaseline }, true);
    await report(internal, { organizationId: outside }, true);
    const timed = await report(external, { assessmentId: after, compareId: before });
    assert.equal(timed.completed, 6);
    assert.equal(byMeasure(timed, 'growing_m2').mean, 20);
    assert.equal(byMeasure(timed, 'water_reliable').suppressed, true);
    assert.equal(byMeasure(timed, 'staff_help'), undefined);
    assert.equal(byMeasure(timed.comparison, 'growing_m2').change, 10);
    assert.doesNotMatch(JSON.stringify(timed), /PRIVATE_|participantIds|actionOwner/);

    await assessments.doc(after).collection('responses').doc(participantIds[0]).delete();
    const withdrawn = await report(external, { assessmentId: after, compareId: before });
    assert.equal(withdrawn.completed, 5);
    assert.equal(byMeasure(withdrawn.comparison, 'growing_m2').suppressed, true);
    await assessments.doc(before).update({ published: false });
    await report(external, { assessmentId: after, compareId: before }, true);
    await controls.update({ funderAccess: false });
    await report(external, {}, true);
    assert.equal((await report(internal, { assessmentId: after })).completed, 5);
    await controls.update({ funderAccess: true });
    await grant.delete();
    await report(external, {}, true);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

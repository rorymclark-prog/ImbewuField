const assert = require('node:assert/strict');

module.exports = async function questionnaireFlow({ seed, oauth, connect, tool, db }) {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw Error('Use isolated Firebase emulators for questionnaire fixtures.');
  const orgId = 'synthetic-questionnaire-org';
  const otherOrg = 'synthetic-questionnaire-other';
  const funderOrg = 'synthetic-questionnaire-funder';
  const [ngo, mentor, funder, farmer, admin, unlinkedAdmin] = await Promise.all([
    seed('questionnaire-ngo', 'ngo', orgId), seed('questionnaire-mentor', 'mentor', orgId),
    seed('questionnaire-funder', 'funder', funderOrg), seed('questionnaire-farmer', 'farmer', orgId),
    seed('questionnaire-admin', 'admin', orgId), seed('questionnaire-unlinked-admin', 'admin', null),
  ]);
  const questionnaireId = 'synthetic-questionnaire-a';
  const emptyId = 'synthetic-questionnaire-b';
  const foreignId = 'synthetic-questionnaire-foreign';
  const survey = (id, fields) => db.doc(`surveys/${id}`).set(fields);
  const response = (id, data) => db.doc(`survey_responses/${id}`).set(data);
  const grant = db.doc(`grants/${funderOrg}_${orgId}`);
  const mentorPermission = db.doc(`org_permissions/${mentor.id}`);
  const ngoPermission = db.doc(`org_permissions/${ngo.id}`);
  const surveyOwner = 'PRIVATE_QUESTIONNAIRE_CREATOR';
  const answers = { question: 'PRIVATE_ANSWER' };
  const responses = { survey_id: questionnaireId, profile_id: 'PRIVATE_RESPONDENT', answers };
  await Promise.all([
    grant.set({ funder_org_id: funderOrg, ngo_org_id: orgId }), mentorPermission.delete(), ngoPermission.delete(),
    survey(questionnaireId, { org_id: orgId, title: 'Water access', title_zu: 'Ukuthola amanzi',
      created_by: surveyOwner, questions: [{ text: 'PRIVATE_QUESTION' }] }),
    survey(emptyId, { org_id: orgId, title: 'Crop priorities', title_zu: '', created_by: surveyOwner }),
    survey(foreignId, { org_id: otherOrg, title: 'PRIVATE_FOREIGN_QUESTIONNAIRE', created_by: surveyOwner }),
    response('questionnaire-response-one', { ...responses, org_id: orgId }),
    response('questionnaire-response-two', { ...responses, org_id: orgId }),
    response('questionnaire-response-unscoped', responses),
    response('questionnaire-response-other', { ...responses, org_id: otherOrg }),
    response('questionnaire-response-foreign', { ...responses, org_id: otherOrg, survey_id: foreignId }),
  ]);

  const scope = 'field:questionnaires';
  const clients = [];
  async function login(user, consent = true) {
    const client = await connect(await oauth(user, `field:read ${scope}`, [], consent ? [scope] : []));
    clients.push(client);
    return client;
  }
  const read = (client, options = {}, denied = false) => tool(client, 'get_organisation_questionnaire_summary', options, denied);
  try {
    const [internal, extension, external, participant, unsigned, platform, unlinked] = await Promise.all([
      login(ngo), login(mentor), login(funder), login(farmer), login(ngo, false), login(admin), login(unlinkedAdmin),
    ]);
    const tool = (await internal.listTools()).tools.find(row => row.name === 'get_organisation_questionnaire_summary');
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.deepEqual(tool._meta.securitySchemes, [{ type: 'oauth2', scopes: [scope] }]);

    const result = await read(internal, { limit: 1 });
    assert.deepEqual(result.questionnaires, [{ questionnaireId, title: 'Water access', titleZu: 'Ukuthola amanzi', submissionCount: 2 }]);
    assert.equal(result.nextAfter, questionnaireId);
    assert.match(result.basis, /Repeat submissions/);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|response-one|profile_id|created_by|questions|answers/);
    assert.deepEqual((await read(internal, { after: result.nextAfter })).questionnaires, [
      { questionnaireId: emptyId, title: 'Crop priorities', titleZu: null, submissionCount: 0 },
    ]);
    assert.deepEqual((await read(internal, { questionnaireId })).questionnaires, result.questionnaires);
    assert.equal((await read(platform, { questionnaireId })).questionnaires[0].submissionCount, 2);
    await read(internal, { questionnaireId, after: emptyId }, true);
    await read(internal, { questionnaireId: foreignId }, true);
    await read(platform, { questionnaireId: foreignId }, true);
    await read(unlinked, {}, true);
    await read(participant, {}, true);
    await read(unsigned, {}, true);
    await read(external, {}, true);
    await read(extension, {}, true);
    await mentorPermission.set({ analyse: true });
    assert.equal((await read(extension, { questionnaireId })).questionnaires[0].submissionCount, 2);
    await mentorPermission.set({ analyse: false });
    await read(extension, { questionnaireId }, true);
    await ngoPermission.set({ analyse: null });
    await read(internal, {}, true);
    await ngoPermission.delete();
    await db.doc('survey_responses/questionnaire-response-two').delete();
    assert.equal((await read(internal, { questionnaireId })).questionnaires[0].submissionCount, 1);
  } finally {
    await Promise.all(clients.map(client => client.close()));
  }
};

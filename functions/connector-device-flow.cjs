const assert = require('node:assert/strict');

module.exports = async function deviceFlow({ request, oauth, connect, tool, ok, db, users, fixture }) {
  const owner = users['connector-a'];
  const outsider = users['connector-b'];
  const site = { siteId: fixture.siteA };
  const absentGarden = { siteId: fixture.siteB };
  const cropInput = { kind: 'crop', ...site };
  const journalInput = { kind: 'journal', ...site };
  async function post(path, body, expected = 200, user = owner) {
    const result = await request(path, body, user.idToken);
    ok(result.res.status === expected, `${path} returned ${result.res.status} instead of ${expected}: ${JSON.stringify(result.value)}`);
    return result.value;
  }
  const device = (body, expected = 200, user = owner) => post('/device-share', body, expected, user);
  const history = (user = owner) => device({ action: 'history' }, 200, user);
  const list = (kind, user = owner) => device({ action: 'list', ...kind }, 200, user);
  const lookup = (result, connectionRef) => result.recipients.find(recipient => recipient.connectionRef === connectionRef);
  const snapshot = {
    sections: [{ title: 'Saved plantings', columns: ['Crop', 'Bed', 'Position change'], rows: [
      ['Synthetic carrots', '=2+2', -4], ['Test onions', '+2+2', null],
      ['Test cabbage', '-2+2', null], ['Test beetroot', '@SUM(2+2)', null],
    ] }],
    limits: ['Synthetic fixture data for permission and CSV tests.'],
  };
  const notes = {
    sections: [{ title: 'Recorded observations', columns: ['Date', 'Observation'], rows: [['2026-01-03', 'Synthetic observation']] }],
    limits: ['Only the entries selected for this copy are included.'],
  };
  const share = (selection, recipient, copy) => ({ action: 'share', ...selection, id: recipient.id, placeId: recipient.placeId,
    accessRevision: recipient.accessRevision, expectedRevision: recipient.revision, binding: recipient.binding, snapshot: copy });
  const withdraw = (selection, recipient) => ({ action: 'withdraw', ...selection, id: recipient.id,
    accessRevision: recipient.accessRevision, expectedRevision: recipient.revision });
  const clients = [];
  async function login(user) {
    const token = await oauth(user, 'field:read', [fixture.siteA]);
    const client = await connect(token);
    clients.push(client);
    return { client, token, connectionRef: (await tool(client, 'get_connection')).connectionRef };
  }
  try {
    const target = await login(owner);
    const sibling = await login(owner);
    const foreign = await login(outsider);
    ok(target.connectionRef !== sibling.connectionRef, 'the same owner has two independent assistant grants');
    ok((await request('/device-share', { action: 'history' })).res.status === 401, 'only a signed-in owner can inspect sharing history');
    ok((await request('/device-share', { action: 'history' }, target.token.access_token)).res.status === 401,
      'an MCP bearer token cannot act as the Firebase owner');

    for (const [kind, name] of [['forecast','get_shared_forecast'],['handover','get_shared_handover']]) {
      const choice = {kind,...site};
      const current = async()=>lookup(await list(choice), target.connectionRef);
      const initial = await current();
      const push = share(choice,initial,notes);
      await device({...push,kind:'crop'},409);
      await device(push);
      const result = await tool(target.client,name,site);
      assert.deepEqual(result.sections,notes.sections);
      assert.equal(result.kind,kind);
      assert.equal((await tool(target.client,name,{...site,format:'csv'})).revision,result.revision);
      for(const actor of [sibling,foreign]) assert.equal((await tool(actor.client,name,site)).status,'unavailable');
      await tool(target.client,name,absentGarden,true);
      await device(withdraw(choice,await current()));
      assert.equal((await tool(target.client,name,site)).status,'unavailable');
      await tool(target.client,name,{...site,revision:result.revision},true);
    }
    const options = await list(cropInput);
    assert.equal(options.uid, owner.id);
    assert.equal(options.recipients.length, 2);
    const cropRecipient = lookup(options, target.connectionRef);
    assert.equal(cropRecipient.placeId, 'fixture-a');
    assert.equal(cropRecipient.canShare, true);
    assert.equal(cropRecipient.revision, null);
    assert.equal(lookup(await list({ kind: 'crop', ...absentGarden }), target.connectionRef), undefined);
    const journalRecipient = lookup(await list(journalInput), target.connectionRef);
    const cropRequest = share(cropInput, cropRecipient, snapshot);
    const journalRequest = share(journalInput, journalRecipient, notes);
    const foreignOption = lookup(await list(cropInput, outsider), foreign.connectionRef);
    assert.equal(foreignOption.canShare, true);
    assert.equal(lookup(await list(cropInput, outsider), target.connectionRef), undefined);
    await device(cropRequest, 409, outsider);
    await device({ ...cropRequest, id: foreignOption.id }, 409);
    await device({ ...cropRequest, placeId: 'old-fixture-a' }, 409);
    await device({ ...cropRequest, siteId: fixture.siteB }, 409);
    await device({ ...cropRequest, accessRevision: cropRequest.accessRevision + 1 }, 409);
    await device({ ...cropRequest, expectedRevision: 'efb8f828-7b6e-4323-baea-85e8140b7ffd' }, 409);
    await device({ ...cropRequest, snapshot: { ...snapshot, privateNotes: ['unreviewed'] } }, 400);
    await device({ ...cropRequest, snapshot: { ...snapshot, sections: [{ ...snapshot.sections[0], rows: [['missing cells']] }] } }, 400);
    await device({ ...cropRequest, snapshot: { ...snapshot, sections: [{ ...snapshot.sections[0], rows: Array.from({ length: 251 }, () => ['extra', 'row', null]) }] } }, 400);
    await device({ ...cropRequest, snapshot: { ...snapshot, sections: [{ ...snapshot.sections[0], rows: [['x'.repeat(161), 'cell', null]] }] } }, 400);
    await device({ ...cropRequest, unrecognisedInput: true }, 400);
    assert.deepEqual((await history()).copies, []);

    const firstShare = await request('/device-share', cropRequest, owner.idToken);
    ok(firstShare.res.status === 200 && firstShare.value.status === 'shared', 'the owner shares one reviewed crop copy');
    assert.equal(firstShare.res.headers.get('cache-control'), 'private, no-store');
    assert.equal((await device(journalRequest)).status, 'shared');
    await device(cropRequest, 409);
    const crop = await tool(target.client, 'get_shared_crop_plan', site);
    const journal = await tool(target.client, 'get_shared_journal', site);
    assert.deepEqual(crop.sections, snapshot.sections);
    assert.deepEqual(crop.limits, snapshot.limits);
    assert.deepEqual(journal.sections, notes.sections);
    assert.match(crop.savedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.match(crop.source, /historical copy/i);
    assert.notEqual(crop.revision, journal.revision);
    const exact = await tool(target.client, 'get_shared_crop_plan', { ...site, revision: crop.revision });
    assert.equal(exact.revision, crop.revision);
    await tool(target.client, 'get_shared_crop_plan', absentGarden, true);
    await tool(target.client, 'get_shared_journal', { ...site, revision: crop.revision }, true);
    for (const other of [sibling, foreign]) {
      for (const name of ['get_shared_crop_plan', 'get_shared_journal']) {
        const result = await tool(other.client, name, site);
        assert.equal(result.status, 'unavailable');
        assert.equal(Object.hasOwn(result, 'sections'), false);
        await tool(other.client, name, { ...site, revision: crop.revision }, true);
      }
    }
    const csv = await tool(target.client, 'get_shared_crop_plan', { ...site, format: 'csv' });
    assert.equal(csv.revision, crop.revision);
    assert.equal(typeof csv.csv, 'string');
    for (const formula of ['=2+2', '+2+2', '-2+2', '@SUM(2+2)']) {
      assert.ok(csv.csv.includes(`'${formula}`), `escaping must neutralise ${formula}`);
      assert.ok(!csv.csv.includes(`"${formula}"`), `quoting alone cannot neutralise ${formula}`);
    }
    assert.doesNotMatch(csv.csv, /'-4/);
    assert.equal((await tool(foreign.client, 'get_shared_crop_plan', { ...site, format: 'csv' })).csv, undefined);
    const journalCsv = await tool(target.client, 'get_shared_journal', { ...site, format: 'csv' });
    assert.match(journalCsv.csv, /Synthetic observation/);
    assert.doesNotMatch(journalCsv.csv, /Synthetic carrots/);

    const receipt = lookup(await list(cropInput), target.connectionRef);
    const replacement = { ...snapshot, limits: ['Reviewed replacement.'] };
    await device(share(cropInput, receipt, replacement));
    await device(share(cropInput, receipt, snapshot), 409);
    await device(withdraw(cropInput, receipt), 409);
    await tool(target.client, 'get_shared_crop_plan', { ...site, revision: crop.revision }, true);
    const latest = lookup(await list(cropInput), target.connectionRef);
    assert.notEqual(latest.revision, crop.revision);
    assert.deepEqual((await tool(target.client, 'get_shared_crop_plan', site)).limits, replacement.limits);
    assert.equal((await history()).copies.length, 2);
    const foreignHistory = await history(outsider);
    assert.deepEqual(foreignHistory.copies, []);
    await device(withdraw(cropInput, latest), 409, outsider);
    assert.equal((await device(withdraw(cropInput, latest))).status, 'withdrawn');
    await tool(target.client, 'get_shared_crop_plan', { ...site, revision: latest.revision }, true);
    assert.equal((await tool(target.client, 'get_shared_crop_plan', site)).status, 'unavailable');
    await device(cropRequest, 409);
    const afterWithdrawal = lookup(await list(cropInput), target.connectionRef);
    assert.equal(afterWithdrawal.revision, null);
    assert.notEqual(afterWithdrawal.binding, cropRecipient.binding);
    await device(share(cropInput, afterWithdrawal, snapshot));

    const placesRef = db.doc(`user_map_data/${owner.id}/data/places`);
    const originalPlaces = (await placesRef.get()).data().places;
    await placesRef.update({ places: [{ ...originalPlaces[0], id: 'moved-new-pick' }, originalPlaces[1]] });
    assert.equal((await tool(target.client, 'get_shared_crop_plan', site)).status, 'unavailable');
    assert.equal((await history()).copies.length, 2, 'old copies remain available to withdraw after the original place is gone');
    const newPin = lookup(await list(cropInput), target.connectionRef);
    assert.equal(newPin.placeId, 'moved-new-pick');
    await device({ ...share(cropInput, newPin, snapshot), placeId: 'fixture-a' }, 409);
    await placesRef.update({ places: originalPlaces });

    const beforeRemove = lookup(await list(journalInput), target.connectionRef);
    const access = { id: beforeRemove.id, access: { mode: 'selected' }, siteIds: [fixture.siteB], expectedRevision: beforeRemove.accessRevision };
    await post('/connection-sites', access);
    await tool(target.client, 'get_shared_journal', site, true);
    const removed = lookup(await list(journalInput), target.connectionRef);
    assert.equal(removed.canShare, false);
    assert.equal(removed.revision, journal.revision);
    assert.equal((await device(withdraw(journalInput, removed))).status, 'withdrawn');
    await post('/connection-sites', { ...access, siteIds: [fixture.siteA], expectedRevision: removed.accessRevision });
    assert.equal((await tool(target.client, 'get_shared_crop_plan', site)).status, 'unavailable', 're-adding the garden cannot revive a previous copy');
    const beforeDisconnect = lookup(await list(cropInput), target.connectionRef);
    assert.equal(beforeDisconnect.canShare, true);
    assert.equal((await post('/disconnect', { id: beforeDisconnect.id })).disconnected, true);
    const revoked = await request('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, target.token.access_token);
    assert.equal(revoked.res.status, 401);
    const remaining = await history();
    assert.equal(remaining.copies.length, 1);
    assert.equal(remaining.copies[0].revision, beforeDisconnect.revision);
    assert.doesNotMatch(JSON.stringify(remaining), /snapshotJson|sections|Synthetic carrots|permission|binding/);
    const disconnectedRecipient = lookup(await list(cropInput), target.connectionRef);
    assert.equal(disconnectedRecipient.canShare, false);
    const removal = await device(withdraw(cropInput, disconnectedRecipient));
    assert.equal(removal.status, 'withdrawn');
    assert.deepEqual((await history()).copies, []);

    const project = await post('/garden-project', { name: 'Synthetic sharing project', siteIds: [fixture.siteA], expectedRevision: 0 });
    const priorSibling = lookup(await list(journalInput), sibling.connectionRef);
    await post('/connection-sites', { id: priorSibling.id, expectedRevision: priorSibling.accessRevision, siteIds: [],
      access: { mode: 'project', projectId: project.id, projectRevision: project.revision } });
    const projectRecipient = lookup(await list(journalInput), sibling.connectionRef);
    await device(share(journalInput, projectRecipient, notes));
    const projectCopy = await tool(sibling.client, 'get_shared_journal', site);
    assert.equal(projectCopy.status, 'shared');
    const removedProject = await post('/garden-project', { projectId: project.id, name: project.name, siteIds: [fixture.siteB], expectedRevision: project.revision });
    await tool(sibling.client, 'get_shared_journal', site, true);
    await post('/garden-project', { projectId: project.id, name: project.name, siteIds: [fixture.siteA], expectedRevision: removedProject.revision });
    assert.equal((await tool(sibling.client, 'get_shared_journal', site)).status, 'unavailable');
    await tool(sibling.client, 'get_shared_journal', { ...site, revision: projectCopy.revision }, true);
    assert.equal((await device(withdraw(journalInput, lookup(await list(journalInput), sibling.connectionRef)))).status, 'withdrawn');
    assert.deepEqual((await history()).copies, []);

    const account = {kind:'finance'};
    const records = async () => {
      const session=await oauth(owner,'field:read field:records',[],['field:records']);
      const client=await connect(session);
      clients.push(client);
      return {client,ref:(await tool(client,'get_connection')).connectionRef};
    };
    const ledger=await records(), second=await records();
    const available=await list(account);
    assert.equal(lookup(available,sibling.connectionRef),undefined,'a garden reader cannot receive an account snapshot');
    const to=lookup(available,ledger.ref);
    assert.ok(to.canShare && !Object.hasOwn(to,'placeId'));
    const prices={sections:[{title:'Saved price assumptions',columns:['Crop key','Retail (ZAR/kg)','Wholesale (ZAR/kg)'],
      rows:[['tomatoes',12,9]]}],limits:['Saved price overrides are planning assumptions. A pair may include an unchanged reference value. These figures are not buyer quotes.']};
    const requestCopy=share(account,to,prices);
    await device({...requestCopy,...site},400);
    await device({...requestCopy,placeId:'fixture-a'},400);
    await device({...requestCopy,snapshot:notes},400);
    await device({...requestCopy,kind:'forecast',...site,placeId:'fixture-a'},409);
    await device(requestCopy);
    const read='get_shared_finance';
    const result=await tool(ledger.client,read,{});
    assert.deepEqual(result.sections,prices.sections);
    assert.equal(result.scope,'own-account');
    assert.equal(Object.hasOwn(result,'siteId'),false);
    assert.equal((await tool(second.client,read,{})).status,'unavailable');
    await tool(ledger.client,read,site,true);
    await tool(sibling.client,read,{},true);
    assert.equal((await tool(ledger.client,read,{revision:result.revision,format:'csv'})).revision,result.revision);
    const [metadata]=(await history()).copies;
    assert.ok(metadata.kind==='finance' && !Object.hasOwn(metadata,'siteId') && !JSON.stringify(metadata).includes('tomato'));
    const connection=db.collection('assistant_grants').doc(to.id);
    await connection.update({scopes:['field:read']});
    await tool(ledger.client,read,{},true);
    const expired=lookup(await list(account),ledger.ref);
    assert.ok(!expired.canShare);
    await device(withdraw(account,expired));
    assert.deepEqual((await history()).copies,[]);
  } finally {
    await Promise.allSettled(clients.map(client => client.close()));
  }
};

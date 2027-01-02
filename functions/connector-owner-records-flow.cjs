// The farmer's own corrections and deletions, through real OAuth consent, the
// real MCP transport and real Firestore transactions. Disposable emulators only.
const assert = require('node:assert/strict');
const { getStorage } = require('firebase-admin/storage');

module.exports = async function ownerRecordsFlow({ seed, oauth, connect, tool, db, digest, fixture }) {
  const [owner, stranger] = await Promise.all([seed('owner-records-a', 'farmer', 'org-a'), seed('owner-records-b', 'farmer', 'org-a')]);
  const { siteA, siteB } = fixture;
  const map = name => db.doc(`user_map_data/${owner.id}/data/${name}`);
  const cost = (id, uid) => db.doc('expense_logs/' + id).set({ profile_id: uid, org_id: 'org-a', garden_id: null, item: 'Synthetic twine', amount: 12.5,
    category: 'other', supplier: null, spent_at: '2026-02-01T06:00:00.000Z', created_at: new Date() });
  await Promise.all([cost('synthetic-own', owner.id), cost('synthetic-theirs', stranger.id)]);
  const extra = ['field:write', 'field:design', 'field:ledger', 'field:remove'];
  const client = await connect(await oauth(owner, ['field:read', ...extra].join(' '), [siteA, siteB], extra));
  // The farmer leaves both new boxes unticked on the consent page.
  const limited = await connect(await oauth(owner, ['field:read', ...extra].join(' '), [siteA, siteB], ['field:write', 'field:design']));
  const call = (name, args, denied) => tool(client, name, args, denied);
  const approve = async (name, args) => {
    const preview = await call(name, args);
    assert.equal(preview.saved, false, name + ' previews first');
    await call(name, { ...args, apply: true }, true);
    const approved = { ...args, apply: true, previewId: preview.previewId };
    const receipt = await call(name, approved);
    assert.deepEqual(await call(name, approved), receipt, name + ' replays one receipt');
    return receipt;
  };
  const list = async kind => (await call('list_my_records', { kind })).records;
  try {
    const costs = await list('cost');
    assert.deepEqual(costs.map(row => row.recordId), ['synthetic-own']);
    const target = { kind: 'cost', recordId: 'synthetic-own', expectedRevision: costs[0].revision };
    for (const [name, args] of [['list_my_records', { kind: 'cost' }], ['delete_record', { ...target, retryKey: 'not-permitted' }],
      ['delete_site', { siteId: siteB, confirmName: 'Unselected synthetic site', retryKey: 'not-permitted' }]]) await tool(limited, name, args, true);
    await call('delete_record', { ...target, recordId: 'synthetic-theirs', retryKey: 'someone-else' }, true);
    await approve('update_record', { ...target, changes: { amountCents: 2000 }, retryKey: 'correct-cost' });
    assert.equal((await db.doc('expense_logs/synthetic-own').get()).data().amount, 20);
    await call('delete_record', { ...target, retryKey: 'stale-revision' }, true);
    const sale = { crop: 'Synthetic kale', quantity: 2, unit: 'kg', amountCents: 3000, soldAt: '2026-02-02T08:00:00+02:00' };
    // Two sends of one approval at the same moment must still be one sale.
    const quote = await call('record_sale', { ...sale, retryKey: 'one-real-sale' });
    const approvedSale = { ...sale, retryKey: 'one-real-sale', apply: true, previewId: quote.previewId };
    const both = await Promise.all([call('record_sale', approvedSale), call('record_sale', approvedSale)]);
    assert.deepEqual(both[0], both[1]);
    const sales = await list('sale');
    assert.equal(sales.length, 1);
    await approve('delete_record', { kind: 'sale', recordId: sales[0].recordId, expectedRevision: sales[0].revision, retryKey: 'delete-the-sale' });
    assert.ok((await db.doc('record_deletions/sales_logs_' + sales[0].recordId).get()).exists);
    await approve('delete_record', { ...target, expectedRevision: (await list('cost'))[0].revision, retryKey: 'delete-the-cost' });
    assert.ok((await db.doc('expense_logs/synthetic-theirs').get()).exists);

    const place = (await call('get_site', { siteId: siteA })).place;
    await approve('update_site', { siteId: siteA, name: 'Renamed synthetic site', expectedUpdatedAt: place.updatedAt, retryKey: 'rename-garden' });
    const original = (await call('get_design', { siteId: siteA })).revision;
    const removed = await approve('delete_design_features', { siteId: siteA, expectedRevision: original, source: 'Synthetic request',
      features: [{ section: 'items', featureId: 'tank-a' }], retryKey: 'delete-a-tank' });
    const { versions } = await call('list_design_versions', { siteId: siteA });
    const restored = await approve('restore_design_version', { siteId: siteA, versionId: versions[0].id, versionRevision: versions[0].revision,
      expectedRevision: removed.revision, retryKey: 'bring-it-back' });
    assert.equal((await call('get_design', { siteId: siteA, section: 'items' })).features[0].id, 'tank-a');
    assert.ok(restored.safetyCopy.versionId);

    const attach = async (bytes, retryKey) => {
      const ready = await call('prepare_upload', { siteId: siteA, retryKey, name: retryKey + '.pdf', mime: 'application/pdf', size: bytes.length, sha256: digest(bytes),
        source: { kind: 'local_file', reference: 'synthetic.pdf', authorisation: 'Synthetic emulator test' } });
      const sent = await fetch(ready.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes });
      assert.equal(sent.status, 200);
      await call('finish_upload', { uploadId: ready.uploadId });
      return { assetId: ready.assetId, sha256: digest(bytes), file: getStorage().bucket().file(`assistant/originals/${owner.id}/${ready.assetId}`) };
    };
    const first = await attach(Buffer.from('%PDF-1.4\n% synthetic one\n%%EOF'), 'first-file');
    const second = await attach(Buffer.from('%PDF-1.4\n% synthetic two\n%%EOF'), 'second-file');
    const gone = await approve('delete_attachment', { siteId: siteA, assetId: first.assetId, expectedSha256: first.sha256, retryKey: 'delete-a-file' });
    assert.equal(gone.storedFilesErased, true);
    assert.deepEqual([(await first.file.exists())[0], (await second.file.exists())[0]], [false, true]);
    await call('get_attachment', { assetId: first.assetId }, true);

    await call('delete_site', { siteId: siteA, confirmName: 'wrong', retryKey: 'wrong-name' }, true);
    const deleted = await approve('delete_site', { siteId: siteA, confirmName: 'Renamed synthetic site', retryKey: 'delete-garden' });
    assert.deepEqual([deleted.deleted, deleted.storedFilesErased, deleted.deletes.attachedFiles], [true, true, 1]);
    assert.equal((await second.file.exists())[0], false);
    assert.deepEqual((await call('list_sites')).sites.map(site => site.id), [siteB]);
    await call('get_site', { siteId: siteA }, true);
    assert.ok((await map('deleted_sites').get()).data().sites[siteA]);
    assert.equal((await map('places').get()).data().places.length, 1);
    assert.equal(JSON.parse((await map('design_canvas').get()).data().designCanvasJson)[siteA], undefined);
    assert.equal((await db.doc(`user_map_data/${stranger.id}/data/places`).get()).data().places.length, 2, 'the neighbour’s identical pin is untouched');

    // Pausing garden editing on the account page also stops deletions.
    const grants = await db.collection('assistant_grants').where('uid', '==', owner.id).get();
    await Promise.all(grants.docs.map(doc => doc.ref.update({ gardenEditingPaused: true })));
    await call('delete_site', { siteId: siteB, confirmName: 'Unselected synthetic site', retryKey: 'while-paused' }, true);
    await call('list_my_records', { kind: 'cost' });
  } finally { await Promise.all([client.close(), limited.close()]); }
};
// The actions only this flow calls. The full connector run checks that nothing else was missed.
module.exports.OWNER_TOOLS = ['list_my_records', 'record_sale', 'update_record', 'delete_record', 'update_site', 'delete_site',
  'delete_attachment', 'restore_design_version'];

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { z } = require('zod');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { ConnectorMedia } = require('./lib/functions/src/connector/media.js');
const { registerDesign } = require('./lib/functions/src/connector/design.js');
const { registerGardenChanges } = require('./lib/functions/src/connector/garden-changes.js');
const { activeScopes } = require('./lib/functions/src/connector/garden-access.js');
const { GARDEN_SCOPES } = require('./lib/functions/src/connector/policy.js');

const uid = 'synthetic-owner', origin = 'https://example.test';
const siteId = 'site:-28.12345,30.12345', otherSite = 'site:-28.54321,30.54321', bareSite = 'site:-28.60000,30.60000';
const digest = value => createHash('sha256').update(value).digest('hex');
const ring = [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3], [0.1, 0.3]];
const design = {
  siteId, rev: 5, updatedAt: '2026-01-01T00:00:00.000Z', step: 'base', baseMode: 'satellite',
  frame: { centerLng: 30.12345, centerLat: -28.12345, zoom: 18, imgW: 600, imgH: 400, mPerPx: 0.25 },
  items: [{ id: 'tree', defId: 'tree_mango', x: 0.6, y: 0.6, status: 'existing' }], lines: [],
  zones: [{ id: 'plot', zone: 3, feature: 'staple_garden', status: 'proposed', points: ring }],
};
const neighbour = { ...design, siteId: otherSite, unknownFutureField: { kept: true } };
const photo = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('synthetic')]);
const sha256 = digest(photo), assetId = digest(`${uid}:${siteId}:${sha256}`), path = `assistant/originals/${uid}/${assetId}`;
const scopes = ['field:read', 'field:write', 'field:design', 'field:remove'];

async function fixture() {
  const store = new ConnectorStorage(new MemoryFirestore());
  const files = new Map([[path, photo]]), bucket = { offline: false };
  store.bucket = () => ({ file: name => ({
    save: async bytes => { if (files.has(name)) throw Object.assign(Error('exists'), { code: 412 }); files.set(name, bytes); },
    download: async () => { if (!files.has(name)) throw Object.assign(Error('missing'), { code: 404 }); return [files.get(name)]; },
    delete: async () => { if (bucket.offline) throw Error('storage offline'); files.delete(name); },
  }) });
  const grant = { uid, clientId: 'synthetic', orgId: null, scopes, siteIds: [siteId, otherSite, bareSite], accessRevision: 2,
    createdAt: Date.now() - 1000, expiresAt: Date.now() + 3_600_000, revoked: false };
  const context = { grantId: 'grant', profile: { role: 'farmer', org_id: null }, grant, operator: false };
  store.context = async () => context;
  const data = {
    places: { places: [
      { id: 'one', name: 'Fictional garden', lat: -28.12345, lon: 30.12345, updatedAt: 100, notes: 'kept' },
      { id: 'two', name: 'Second', lat: -28.54321, lon: 30.54321, updatedAt: 200 },
      { id: 'three', name: 'Bare', lat: -28.6, lon: 30.6, updatedAt: 300, biome: 'Grassland' },
    ], deleted: { older: 1 } },
    design_canvas: { designCanvasJson: JSON.stringify({ [siteId]: design, [otherSite]: neighbour }) },
    surveys: { surveys: { one: { placeId: 'one', updatedAt: 50, notes: 'PRIVATE ANSWER' }, [otherSite]: { siteId: otherSite, updatedAt: 60 } } },
    water: { points: [{ id: 'tap' }] },
  };
  for (const [name, value] of Object.entries(data)) await store.map(uid, name).set(value);
  await store.db.doc(`profiles/${uid}`).set(context.profile);
  await store.put('grants', 'grant', grant);
  await store.put('projects', 'project', { id: 'project', uid, orgId: null, name: 'Both', revision: 4, siteIds: [otherSite, siteId] });
  await store.db.doc('assistant_assets/' + digest(assetId)).set({ id: assetId, uid, siteId, name: 'aerial.png', mime: 'image/png', size: photo.length, sha256, path, importedAt: '2026-01-01T00:00:00.000Z' });
  await store.put('registrations', 'flight', { id: 'f'.repeat(64), uid, siteId, assetId });
  await store.db.doc('expense_logs/cost').set({ profile_id: uid, amount: 5 });
  const tools = new Map(), media = new ConnectorMedia(store, origin);
  const register = (key, _d, scope, shape, write, run) => tools.set(key, { scope, write, schema: z.strictObject(shape), run });
  registerDesign(register, store, origin, media);
  registerGardenChanges(register, store, media);
  const call = async (name, args, current = context) => tools.get(name).run(tools.get(name).schema.parse({ siteId, retryKey: 'retry-key-one', ...args }), current);
  const approve = async (name, args) => {
    const preview = await call(name, args), approved = { ...args, apply: true, previewId: preview.previewId };
    return { preview, approved, receipt: await call(name, approved) };
  };
  const data_ = async name => (await store.map(uid, name).get()).data();
  const canvas = async () => JSON.parse((await data_('design_canvas')).designCanvasJson);
  const books = () => structuredClone([...store.db.documents.entries()]);
  return { store, grant, context, tools, media, files, bucket, call, approve, data: data_, canvas, books };
}
const refused = error => error.status >= 400 && error.status < 500;

test('renaming a garden keeps its pin, notes and work, and survives a retry', async () => {
  const f = await fixture();
  assert.equal(f.tools.get('update_site').scope, 'field:write');
  const args = { name: 'New name', expectedUpdatedAt: 100 };
  const { preview, approved, receipt } = await f.approve('update_site', args);
  assert.deepEqual([preview.before.name, preview.after.name, preview.siteId], ['Fictional garden', 'New name', siteId]);
  const saved = (await f.data('places')).places[0];
  assert.deepEqual(saved, { id: 'one', name: 'New name', lat: -28.12345, lon: 30.12345, updatedAt: receipt.updatedAt, notes: 'kept' });
  assert.deepEqual((await f.canvas())[siteId], design);
  const after = f.books();
  assert.deepEqual(await f.call('update_site', approved), receipt);
  assert.deepEqual(f.books(), after);
  await assert.rejects(f.call('update_site', { ...args, retryKey: 'stale-again', name: 'Third' }), { status: 409 }, 'an old reading cannot overwrite it');
});

test('a pin moves with its permissions, but never away from work filed under it', async () => {
  const f = await fixture();
  const pin = { lat: -28.7, lon: 30.7 }, moved = 'site:-28.70000,30.70000';
  const before = f.books();
  await assert.rejects(f.call('update_site', { pin, expectedUpdatedAt: 100 }), error => error.status === 409 && /a drawing, a survey, attached files/.test(error.message));
  await assert.rejects(f.call('update_site', { siteId: bareSite, pin: { lat: -28.54321, lon: 30.54321 }, expectedUpdatedAt: 300 }), { status: 409 }, 'somewhere taken');
  await assert.rejects(f.call('update_site', { siteId: bareSite, pin: { lat: 0, lon: 0 }, expectedUpdatedAt: 300 }), { status: 400 });
  assert.deepEqual(f.books(), before);
  const nudge = await f.approve('update_site', { pin: { lat: -28.123451, lon: 30.12345 }, expectedUpdatedAt: 100, retryKey: 'small-nudge' });
  assert.equal(nudge.receipt.siteId, siteId, 'a correction within the same pin leaves everything in place');
  const { approved, receipt } = await f.approve('update_site', { siteId: bareSite, pin, expectedUpdatedAt: 300 });
  assert.deepEqual([receipt.siteId, receipt.previousSiteId], [moved, bareSite]);
  assert.match(receipt.warnings[0], /old pin/);
  const grant = await f.store.get('grants', 'grant');
  assert.deepEqual([grant.siteIds, grant.accessRevision], [[siteId, otherSite, moved], 3]);
  assert.deepEqual(await f.call('update_site', approved), receipt, 'the old ID is gone, yet a lost answer can be asked for again');
});

test('deleting a garden needs its name and an approval of exactly what is there', async () => {
  const f = await fixture();
  assert.equal(f.tools.get('delete_site').scope, 'field:remove');
  assert.ok(!GARDEN_SCOPES.includes('field:remove'), 'full garden access never includes deleting gardens');
  const args = { confirmName: 'Fictional garden' };
  const before = f.books();
  const preview = await f.call('delete_site', args);
  assert.deepEqual(preview.deletes, { savedPlace: true, drawing: { items: 1, zones: 1, lines: 0 }, savedVersions: 0, survey: true,
    surveyDraft: false, attachedFiles: 1, photoRegistrations: 1, sharedReport: false });
  assert.doesNotMatch(JSON.stringify(preview), /PRIVATE/);
  await assert.rejects(f.call('delete_site', { confirmName: 'fictional' }), { status: 409 });
  await assert.rejects(f.call('delete_site', { ...args, apply: true }), { status: 409 });
  await assert.rejects(f.call('delete_site', { ...args, siteId: otherSite, confirmName: 'Second', apply: true, previewId: preview.previewId }), { status: 409 });
  assert.deepEqual(f.books(), before);
  const surveys = await f.data('surveys');
  await f.store.map(uid, 'surveys').set({ surveys: { ...surveys.surveys, one: { placeId: 'one', updatedAt: 70, notes: 'new visit' } } });
  await assert.rejects(f.call('delete_site', { ...args, apply: true, previewId: preview.previewId }), { status: 409 }, 'a survey saved since the preview is not swept away');
  assert.equal((await f.data('places')).places.length, 3);
});

test('a deleted garden takes its own work, leaves the neighbours and the books, and survives a retry', async () => {
  const f = await fixture();
  const removal = await f.approve('delete_design_features', { expectedRevision: digest(JSON.stringify(design)), source: 'Requested by the grower',
    features: [{ section: 'zones', featureId: 'plot' }], retryKey: 'make-a-version' });
  const version = removal.receipt.safetyCopy.versionId;
  assert.ok(await f.data('design_version_' + version));
  const { approved, receipt } = await f.approve('delete_site', { confirmName: 'Fictional garden' });
  assert.deepEqual([receipt.deleted, receipt.storedFilesErased, receipt.deletes.savedVersions], [true, true, 1]);
  const places = await f.data('places');
  assert.deepEqual(places.places.map(p => p.id), ['two', 'three']);
  assert.ok(places.deleted.one > 100 && places.deleted.older === 1);
  assert.deepEqual(await f.canvas(), { [otherSite]: neighbour });
  assert.deepEqual((await f.data('surveys')).surveys, { [otherSite]: { siteId: otherSite, updatedAt: 60 } });
  for (const name of ['design_version_' + version, 'design_versions_' + encodeURIComponent(siteId)]) assert.equal(await f.data(name), undefined);
  assert.equal(f.files.size, 0);
  const sites = (await f.data('deleted_sites')).sites;
  assert.deepEqual(Object.keys(sites).sort(), ['one', siteId].sort());
  assert.ok(sites[siteId] > Date.parse((design.updatedAt)));
  assert.deepEqual([(await f.data('water')).points.length, f.store.db.documents.get('expense_logs/cost').amount], [1, 5]);
  const keys = [...f.store.db.documents.keys()];
  assert.ok(!keys.some(key => /assistant_(assets|registrations)\//.test(key)));
  // A later garden on the same spot must not inherit this connection or project.
  assert.deepEqual((await f.store.get('grants', 'grant')).siteIds, [otherSite, bareSite]);
  assert.deepEqual([(await f.store.get('projects', 'project')).siteIds, (await f.store.get('projects', 'project')).revision], [[otherSite], 5]);
  const after = f.books();
  assert.deepEqual(await f.call('delete_site', approved), receipt);
  assert.deepEqual(f.books(), after);
});

test('an old phone pushing the deleted drawing back does not bring the garden back', async () => {
  const f = await fixture();
  await f.approve('delete_site', { confirmName: 'Fictional garden' });
  const canvas = f.store.map(uid, 'design_canvas');
  await canvas.set({ designCanvasJson: JSON.stringify({ [siteId]: { ...design, rev: 900 }, [otherSite]: neighbour }) });
  assert.ok(!(await f.store.sites(uid)).some(site => site.id === siteId));
  await canvas.set({ designCanvasJson: JSON.stringify({ [siteId]: { ...design, updatedAt: '2099-01-01T00:00:00.000Z' } }) });
  assert.ok((await f.store.sites(uid)).some(site => site.id === siteId), 'a drawing started afterwards is the grower’s own new work');
});

test('a paused, narrowed or unselected connection cannot delete a garden or a file', async () => {
  const f = await fixture();
  const { previewId } = await f.call('delete_site', { confirmName: 'Fictional garden' });
  const file = { assetId, expectedSha256: sha256 };
  const filePreview = (await f.call('delete_attachment', file)).previewId;
  for (const fields of [{ gardenEditingPaused: true }, { revoked: true }, { scopes: GARDEN_SCOPES }, { siteIds: [otherSite] }]) {
    await f.store.put('grants', 'grant', { ...f.grant, ...fields });
    await assert.rejects(f.call('delete_site', { confirmName: 'Fictional garden', apply: true, previewId }), refused, JSON.stringify(fields));
    await assert.rejects(f.call('delete_attachment', { ...file, apply: true, previewId: filePreview }), refused, JSON.stringify(fields));
  }
  assert.deepEqual(activeScopes({ scopes, gardenEditingPaused: true }), ['field:read']);
  assert.equal((await f.data('places')).places.length, 3);
  assert.equal(f.files.size, 1);
});

test('deleting a file removes its registrations, and its bytes even if storage was briefly down', async () => {
  const f = await fixture();
  const args = { assetId, expectedSha256: sha256 };
  await assert.rejects(f.call('delete_attachment', { ...args, siteId: otherSite }), { status: 404 });
  await assert.rejects(f.call('delete_attachment', { ...args, expectedSha256: '0'.repeat(64) }), { status: 409 });
  f.bucket.offline = true;
  const { preview, approved, receipt } = await f.approve('delete_attachment', args);
  assert.deepEqual([preview.name, preview.photoRegistrations, preview.warnings.length], ['aerial.png', 1, 1]);
  assert.deepEqual([receipt.deleted, receipt.storedFilesErased, f.files.size], [true, false, 1]);
  assert.ok(![...f.store.db.documents.keys()].some(key => /assistant_(assets|registrations)\//.test(key)));
  // While the bytes are still on their way out, the same photo cannot be half attached.
  const upload = { siteId, retryKey: 'again', name: 'aerial.png', mime: 'image/png', size: photo.length, sha256,
    source: { kind: 'local_file', reference: 'aerial.png', authorisation: 'Synthetic test' } };
  await assert.rejects(f.media.prepare(f.context, upload), { status: 409 });
  f.bucket.offline = false;
  assert.deepEqual(await f.call('delete_attachment', approved), { ...receipt, storedFilesErased: true }, 'the retry finishes the job');
  assert.equal(f.files.size, 0);
  const erasure = [...f.store.db.documents.keys()].find(key => key.startsWith('assistant_erasures/'));
  await f.store.db.doc(erasure).update({ at: Date.now() - 300_000 });
  const fresh = await f.media.prepare(f.context, upload);
  await f.media.upload(fresh.uploadId, photo);
  assert.equal((await f.media.finish(f.context, fresh.uploadId)).status, 'complete', 'attaching it again on purpose works');
});

test('the photo under the current drawing cannot be deleted', async () => {
  const f = await fixture();
  const { registeredBasePrefix } = require('./lib/lib/assistant-registration.js');
  const withPhoto = { ...design, baseMode: 'photo', useCustomBase: true, customBase: { url: registeredBasePrefix + 'f'.repeat(64), mPerPx: 0.25, uploadedAt: '2026-01-01' } };
  await f.store.map(uid, 'design_canvas').set({ designCanvasJson: JSON.stringify({ [siteId]: withPhoto }) });
  await assert.rejects(f.call('delete_attachment', { assetId, expectedSha256: sha256 }), { status: 409 });
});

test('a damaged drawing document stops a deletion instead of wiping the neighbours', async () => {
  const f = await fixture();
  await f.store.map(uid, 'design_canvas').set({ designCanvasJson: '{"broken"' });
  const before = f.books();
  await assert.rejects(f.call('delete_site', { confirmName: 'Fictional garden' }), { status: 409 });
  assert.deepEqual(f.books(), before);
});

test('the copy kept before a deletion can be restored, and the restore itself can be undone', async () => {
  const f = await fixture();
  const removal = await f.approve('delete_design_features', { expectedRevision: digest(JSON.stringify(design)), source: 'Requested by the grower',
    features: [{ section: 'zones', featureId: 'plot' }], retryKey: 'delete-a-plot' });
  const entry = (await f.data('design_versions_' + encodeURIComponent(siteId))).entries[0];
  const args = { versionId: entry.id, versionRevision: entry.revision, expectedRevision: removal.receipt.revision };
  const before = f.books();
  const preview = await f.call('restore_design_version', args);
  assert.deepEqual([preview.before.zones, preview.after.zones, preview.featuresLeaving], [0, 1, 0]);
  assert.deepEqual(f.books(), before);
  await assert.rejects(f.call('restore_design_version', { ...args, apply: true }), { status: 409 });
  const approved = { ...args, apply: true, previewId: preview.previewId };
  const receipt = await f.call('restore_design_version', approved);
  const current = (await f.canvas())[siteId];
  assert.deepEqual(current.zones, design.zones);
  assert.ok(current.rev > removal.receipt.rev, 'a phone holding the other drawing cannot win the next sync');
  assert.deepEqual((await f.canvas())[otherSite], neighbour);
  const after = f.books();
  assert.deepEqual(await f.call('restore_design_version', approved), receipt);
  assert.deepEqual(f.books(), after);
  const back = (await f.data('design_versions_' + encodeURIComponent(siteId))).entries.find(e => e.id === receipt.safetyCopy.versionId);
  const undo = await f.approve('restore_design_version', { versionId: back.id, versionRevision: back.revision, expectedRevision: receipt.revision, retryKey: 'undo-the-restore' });
  assert.deepEqual([undo.receipt.featuresLeaving, (await f.canvas())[siteId].zones], [1, []]);
  assert.ok(undo.preview.warnings.some(text => /Crop Planner/.test(text)));
});

test('a restore is refused when the drawing moved on, the version is empty or the background differs', async () => {
  const f = await fixture();
  const save = async (name, state) => {
    await f.store.map(uid, 'design_canvas').set({ designCanvasJson: JSON.stringify({ [siteId]: state }) });
    const { receipt } = await f.approve('save_design_version', { name, expectedRevision: digest(JSON.stringify(state)), retryKey: 'save-' + name });
    return { versionId: receipt.versionId, versionRevision: receipt.revision };
  };
  const empty = await save('emptyone', { ...design, items: [], zones: [] });
  const paper = await save('paperone', { ...design, baseMode: 'blank', blankMPerPx: 0.25 });
  const older = await save('olderone', { ...design, items: [] });
  await f.store.map(uid, 'design_canvas').set({ designCanvasJson: JSON.stringify({ [siteId]: design }) });
  const expectedRevision = digest(JSON.stringify(design));
  for (const version of [empty, paper]) await assert.rejects(f.call('restore_design_version', { ...version, expectedRevision }), { status: 409 });
  await assert.rejects(f.call('restore_design_version', { ...older, expectedRevision: '0'.repeat(64) }), { status: 409 });
  await assert.rejects(f.call('restore_design_version', { ...older, expectedRevision: 'new' }), { status: 409 });
  const { previewId } = await f.call('restore_design_version', { ...older, expectedRevision });
  await f.store.map(uid, 'design_canvas').set({ designCanvasJson: JSON.stringify({ [siteId]: { ...design, rev: 6 } }) });
  await assert.rejects(f.call('restore_design_version', { ...older, expectedRevision, apply: true, previewId }), { status: 409 });
  assert.equal((await f.canvas())[siteId].items.length, 1);
  await f.store.map(uid, 'design_canvas').set({ designCanvasJson: '{}' });
  const { receipt } = await f.approve('restore_design_version', { ...older, expectedRevision: 'new', retryKey: 'nothing-there' });
  assert.equal(receipt.safetyCopy, undefined);
  assert.equal((await f.canvas())[siteId].zones.length, 1);
});

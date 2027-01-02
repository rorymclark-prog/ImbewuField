import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { DELETED_SITES_DOC, readDeletedSites } from '../../../lib/deleted-sites';
import { reportShareDocument } from '../../../lib/assistant-report-record';
import { registeredBaseId } from '../../../lib/assistant-registration';
import { versionIndexKey, versionKey } from '../../../lib/design-versions';
import { boundSiteContext, placeRevision, withoutStaleSiteContext } from '../../../lib/international/place-context-merge';
import { rawJsonIsLossless } from '../../../lib/lossless-json';
import { canonicalCoordinateSiteId } from '../../../lib/site-id';
import { digest, edit, revision, selected, type Tool } from './authoring';
import type { ConnectorMedia } from './media';
import { fail, siteId as pinId } from './policy';
import type { ConnectorStorage, Context } from './storage';
import { surveyDraftRef } from './survey';

type Row = Record<string, any>;
const has = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const MAX_FILES = 200;

// A shared document holds every garden. Never re-encode one that was not read exactly.
function drawings(raw: unknown): Record<string, Row> {
  if (raw === undefined) return {};
  if (!rawJsonIsLossless(raw)) fail('Cannot safely read the saved designs. Nothing changed.', 409);
  const all = JSON.parse(raw as string);
  if (!all || typeof all !== 'object' || Array.isArray(all)) fail('Cannot safely read the saved designs. Nothing changed.', 409);
  return all;
}

/** Everything in this account that is filed under one pin. */
async function inventory(store: ConnectorStorage, tx: Transaction, uid: string, siteId: string) {
  const files = (name: string) => tx.get(store.db.collection('assistant_' + name)
    .where('uid', '==', uid).where('siteId', '==', siteId).limit(MAX_FILES + 1));
  const [placesDoc, canvasDoc, surveysDoc, legacyDoc, versionsDoc, draftDoc, assets, registrations] = await Promise.all([
    tx.get(store.map(uid, 'places')), tx.get(store.map(uid, 'design_canvas')), tx.get(store.map(uid, 'surveys')),
    tx.get(store.map(uid, 'design')), tx.get(store.map(uid, versionIndexKey(siteId))), tx.get(surveyDraftRef(store, uid, siteId)),
    files('assets'), files('registrations'),
  ]);
  const placesData = placesDoc.data();
  const places: Row[] = placesData?.places ?? [];
  if (!Array.isArray(places)) fail('Check the saved gardens in the app first.', 409);
  const here = places.filter(p => Number.isFinite(p?.lat) && Number.isFinite(p?.lon) && pinId(p as { lat: number; lon: number }) === siteId);
  if (here.length > 1 || here.length === 1 && !here[0].id)
    fail('More than one saved place shares this pin. Sort them out in the app first.', 409);
  const place = here[0] as Row | undefined;
  const canvas = drawings(canvasDoc.data()?.designCanvasJson);
  const legacy = drawings(legacyDoc.data()?.designJson);
  const surveys: Record<string, Row> = surveysDoc.data()?.surveys ?? {};
  const surveyKeys = Object.keys(surveys).filter(key => key === siteId || place && key === place.id || surveys[key]?.siteId === siteId);
  const entries: unknown = versionsDoc.data()?.entries;
  const versionIds = (Array.isArray(entries) ? entries : []).map(entry => entry?.id)
    .filter((id): id is string => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id));
  const shareName = place && reportShareDocument(place.id);
  const share = shareName ? await tx.get(store.map(uid, shareName)) : null;
  return { placesData, places, place, canvas, legacy, surveys, surveyKeys, versionsDoc, versionIds,
    draftDoc, assets: assets.docs, registrations: registrations.docs, share };
}
type Inventory = Awaited<ReturnType<typeof inventory>>;

// Saved permissions name gardens by pin. A deleted ID left behind would quietly
// cover whatever the owner later creates on that spot, and a moved garden would
// drop out of the connection that moved it. Returns the writes, because every
// read in a transaction has to come first.
async function renameInPermissions(store: ConnectorStorage, tx: Transaction, uid: string, from: string, to: string | null) {
  const swap = (ids: unknown): string[] | null => Array.isArray(ids) && ids.includes(from)
    ? [...new Set(ids.flatMap(id => id !== from ? [id] : to ? [to] : []))] : null;
  const owned = (name: string) => tx.get(store.db.collection('assistant_' + name).where('uid', '==', uid).limit(501));
  const [grants, projects] = await Promise.all([owned('grants'), owned('projects')]);
  if (grants.size > 500 || projects.size > 500) fail('This account has too many connections to check safely. Contact the platform owner.', 422);
  const writes: [DocumentReference, Row][] = [];
  for (const doc of grants.docs) {
    const grant = doc.data();
    const siteIds = swap(grant.siteIds), before = swap(grant.previousSelection?.siteIds);
    if (grant.revoked || !siteIds && !before) continue;
    writes.push([doc.ref, { ...(siteIds ? { siteIds } : {}), ...(before ? { previousSelection: { ...grant.previousSelection, siteIds: before } } : {}),
      accessRevision: (grant.accessRevision ?? 0) + 1 }]);
  }
  for (const doc of projects.docs) {
    const siteIds = swap(doc.data().siteIds);
    if (siteIds) writes.push([doc.ref, { siteIds, revision: (doc.data().revision ?? 0) + 1 }]);
  }
  return () => { for (const [ref, fields] of writes) tx.update(ref, fields); };
}

const filed = (found: Inventory, siteId: string) => [
  ...(has(found.canvas, siteId) || has(found.legacy, siteId) ? ['a drawing'] : []),
  ...(found.surveyKeys.length ? ['a survey'] : []),
  ...(found.draftDoc.exists ? ['a survey draft'] : []),
  ...(found.versionIds.length ? ['saved drawing versions'] : []),
  ...(found.assets.length ? ['attached files'] : []),
  ...(found.registrations.length ? ['photo registrations'] : []),
];

function activeBase(state: Row | undefined) {
  const photo = (state?.baseMode ?? (state?.useCustomBase ? 'photo' : 'satellite')) === 'photo';
  return photo && typeof state?.customBase?.url === 'string' ? registeredBaseId(state.customBase.url) : null;
}

export function registerGardenChanges(tool: Tool, store: ConnectorStorage, media: ConnectorMedia) {
  edit(tool, store, 'update_site',
    'Rename a saved garden or move its pin. Needs the current updatedAt from get_site (or the savedAt time in ms). A pin with a drawing, survey, files or saved versions can only be nudged within about a metre, because that work is filed under the pin. Notes, boundaries and drawings are unchanged.',
    'field:write', { ...selected, name: z.string().trim().min(1).max(150).optional(),
      pin: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict().optional()
        .describe('Location confirmed by the owner. Never a camera position or a guess.'),
      expectedUpdatedAt: z.number().nonnegative() },
    async (a, c, tx) => {
      const uid = c.grant.uid;
      const found = await inventory(store, tx, uid, a.siteId);
      const { place, places } = found;
      if (!place) fail('Save this garden as a named place in the app first.', 409);
      if (placeRevision(place as Parameters<typeof placeRevision>[0]) !== a.expectedUpdatedAt)
        fail('This garden changed. Read it again before saving.', 409);
      const renamed = a.name !== undefined && a.name !== place.name;
      const moved = a.pin !== undefined && (a.pin.lat !== place.lat || a.pin.lon !== place.lon);
      if (!renamed && !moved) fail('The garden already has this name and pin.');
      const nextId = moved ? canonicalCoordinateSiteId(pinId(a.pin)) : a.siteId;
      if (!nextId || moved && a.pin.lat === 0 && a.pin.lon === 0) fail('Confirm a valid site pin before saving.');
      let permissions = () => {};
      if (nextId !== a.siteId) {
        const work = filed(found, a.siteId);
        // The app files all of this by pin. Moving only the pin would look like it was lost.
        if (work.length) fail(`This garden has ${work.join(', ')} filed under its pin. Moving the pin would leave that behind, so nothing changed. Redraw at the right place, or create a new garden there.`, 409);
        const target = await inventory(store, tx, uid, nextId);
        if (target.place || filed(target, nextId).length) fail('Another garden or earlier work is already saved at that pin. Nothing changed.', 409);
        permissions = await renameInPermissions(store, tx, uid, a.siteId, nextId);
      }
      const updatedAt = Math.max(Date.now(), a.expectedUpdatedAt + 1);
      const next = withoutStaleSiteContext({ ...place, ...(renamed ? { name: a.name } : {}), ...(moved ? a.pin : {}), updatedAt } as never) as Row;
      const warnings = [
        ...(moved ? ['Rainfall, biome and elevation were read at the old pin. Check them in the app if the garden moved far.'] : []),
        ...(boundSiteContext(place as never) ? ['The country confirmed for this garden has to be confirmed again in the app.'] : []),
      ];
      const result = { siteId: nextId, ...(nextId !== a.siteId ? { previousSiteId: a.siteId } : {}), warnings };
      if (!a.apply) return { ...result, before: { name: place.name, lat: place.lat, lon: place.lon }, after: { name: next.name, lat: next.lat, lon: next.lon } };
      permissions();
      tx.set(store.map(uid, 'places'), { ...found.placesData, places: places.map(p => p === place ? next : p), updatedAt: FieldValue.serverTimestamp() });
      return { ...result, updatedAt };
    }, { siteMayEnd: true });

  const reviewed = new WeakMap<Transaction, Inventory>();
  edit(tool, store, 'delete_site',
    'Permanently delete one garden with its drawing, saved versions, survey and attached files. There is no undo. Read out the whole preview and have the owner type the garden’s exact name as confirmName. Never use it to tidy up or to replace a garden.',
    'field:remove', { ...selected, confirmName: z.string().max(400).describe('The garden’s exact saved name, given by the owner for this deletion.') },
    async (a, c, tx) => {
      const uid = c.grant.uid, id = a.siteId;
      const found = reviewed.get(tx)!;
      const { place, canvas, legacy, surveys, surveyKeys, versionIds, assets, registrations } = found;
      const drawing = canvas[id] as Row | undefined;
      if (!place && !drawing) fail('Site no longer exists in this account.', 404);
      const name = String(place?.name ?? drawing?.name ?? id);
      if (a.confirmName.trim() !== name.trim()) fail('The name does not match this garden. Ask the owner to type its exact saved name.', 409);
      if (assets.length > MAX_FILES || registrations.length > MAX_FILES)
        fail(`This garden has more than ${MAX_FILES} files. Delete some with delete_attachment first.`, 422);
      const summary = {
        siteId: id, permanent: true,
        deletes: {
          savedPlace: !!place, drawing: drawing ? { items: drawing.items?.length ?? 0, zones: drawing.zones?.length ?? 0, lines: drawing.lines?.length ?? 0 } : null,
          savedVersions: versionIds.length, survey: surveyKeys.length > 0, surveyDraft: found.draftDoc.exists,
          attachedFiles: assets.length, photoRegistrations: registrations.length, sharedReport: !!found.share?.exists,
        },
        keeps: ['Harvest, cost and sale records', 'Crop plans and journal notes on your devices', 'Finished map images and their history', 'Shapes, water points and marks drawn on the main map'],
      };
      if (!a.apply) return { ...summary, name, files: assets.slice(0, 20).map(doc => doc.data().name),
        next: 'Read out the name and everything that will go. Save only if the owner approves deleting this garden.' };
      const permissions = await renameInPermissions(store, tx, uid, id, null);
      const goneRef = store.map(uid, DELETED_SITES_DOC);
      const gone = readDeletedSites((await tx.get(goneRef)).data());
      // A phone clock can run ahead. Mark the deletion later than every copy it has to outrank.
      const edited = [drawing?.updatedAt, legacy[id]?.updatedAt, ...surveyKeys.map(key => surveys[key]?.updatedAt ?? surveys[key]?.savedAt)]
        .map(value => typeof value === 'number' ? value : Date.parse(value)).filter(Number.isFinite);
      const deletedAt = Math.max(Date.now(), ...[...edited, place ? placeRevision(place as never) : 0].map(time => time + 1));
      const stamp = { updatedAt: FieldValue.serverTimestamp() };
      permissions();
      if (place) tx.set(store.map(uid, 'places'), { ...found.placesData, places: found.places.filter(p => p !== place),
        deleted: { ...found.placesData?.deleted, [place.id]: deletedAt }, ...stamp });
      if (drawing) {
        const { [id]: _gone, ...others } = canvas;
        tx.set(store.map(uid, 'design_canvas'), { designCanvasJson: JSON.stringify(others), ...stamp }, { merge: true });
      }
      if (has(legacy, id)) {
        const { [id]: _gone, ...others } = legacy;
        tx.set(store.map(uid, 'design'), { designJson: JSON.stringify(others), ...stamp }, { merge: true });
      }
      // Replaced whole: a merge would leave the removed survey where it was.
      if (surveyKeys.length) tx.set(store.map(uid, 'surveys'), { surveys: Object.fromEntries(Object.entries(surveys).filter(([key]) => !surveyKeys.includes(key))), ...stamp });
      if (found.draftDoc.exists) tx.delete(found.draftDoc.ref);
      for (const version of versionIds) tx.delete(store.map(uid, versionKey(version)));
      if (found.versionsDoc.exists) tx.delete(found.versionsDoc.ref);
      if (found.share?.exists) tx.delete(found.share.ref);
      for (const doc of registrations) tx.delete(doc.ref);
      for (const doc of assets) {
        media.queueErasure(tx, doc.data() as Parameters<ConnectorMedia['queueErasure']>[1]);
        tx.delete(doc.ref);
      }
      tx.set(goneRef, { sites: { ...gone, [id]: deletedAt, ...Object.fromEntries(surveyKeys.map(key => [key, deletedAt])), ...(place ? { [place.id]: deletedAt } : {}) }, ...stamp });
      return { ...summary, deleted: true };
    }, {
      siteMayEnd: true,
      // Approval covers what the owner was shown. A survey or photo added since needs a new look.
      previewBinding: async (a, c, tx) => {
        const found = await inventory(store, tx, c.grant.uid, a.siteId);
        reviewed.set(tx, found);
        return digest([found.place ?? null, found.canvas[a.siteId] ?? null, found.legacy[a.siteId] ?? null, found.surveyKeys.map(key => found.surveys[key]),
          found.draftDoc.data() ?? null, found.versionIds, found.assets.map(doc => doc.id), found.registrations.map(doc => doc.id), !!found.share?.exists]);
      },
      afterSave: async c => ({ storedFilesErased: await media.eraseQueued(c.grant.uid) }),
    });

  edit(tool, store, 'delete_attachment',
    'Permanently delete one attached original and any photo registrations made from it. There is no undo. Use assetId and sha256 from list_attachments. Read out the file name and warnings first. A photo in use as the drawing’s background cannot be deleted.',
    'field:remove', { ...selected, assetId: revision, expectedSha256: revision },
    async (a, c, tx) => {
      const uid = c.grant.uid;
      const ref = store.ref('assets', a.assetId);
      const asset = (await tx.get(ref)).data();
      if (!asset || asset.uid !== uid || asset.siteId !== a.siteId) fail('Attachment not found.', 404);
      if (asset.sha256 !== a.expectedSha256) fail('Attachment details do not match. List the attachments again.', 409);
      const used = await tx.get(store.db.collection('assistant_registrations').where('uid', '==', uid).where('assetId', '==', a.assetId).limit(MAX_FILES + 1));
      if (used.size > MAX_FILES) fail('This photo has too many registrations to delete here.', 422);
      const state = drawings((await tx.get(store.map(uid, 'design_canvas'))).data()?.designCanvasJson)[a.siteId];
      const base = activeBase(state);
      if (base && used.docs.some(doc => doc.data().id === base))
        fail('This photo is the background of the current drawing. Switch to satellite with set_design_background first.', 409);
      const summary = { siteId: a.siteId, assetId: a.assetId, photoRegistrations: used.size, permanent: true };
      if (!a.apply) return { ...summary, name: asset.name, mime: asset.mime, size: asset.size, importedAt: asset.importedAt,
        warnings: used.size ? [`${plural(used.size, 'photo registration')} made from this file will go too. Saved drawing versions that used it lose their photo background.`] : [],
        next: 'Read out the file name. Save only if the owner approves deleting it.' };
      for (const doc of used.docs) tx.delete(doc.ref);
      tx.delete(ref);
      media.queueErasure(tx, { id: a.assetId, uid, path: asset.path });
      return { ...summary, deleted: true };
    }, { afterSave: async c => ({ storedFilesErased: await media.eraseQueued(c.grant.uid) }) });
}

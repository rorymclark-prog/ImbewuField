import { randomBytes } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { addVersion, readVersion, readVersionIndex, versionIndexKey, versionKey, type VersionEntry } from '../../../lib/design-versions';
import { revision, savedPlace } from './authoring';
import { checkGarden } from './garden-access';
import { fail, hash } from './policy';
import type { ConnectorStorage, Context } from './storage';

// A Studio link opens a preview. An assistant can still work from that snapshot
// without asking the owner to swap the drawing used by the crop planner.
export const copyAdvice = 'Keep the working drawing and crop plan unchanged. Use get_design with versionId, then preview a new named copy. Studio Restore replaces the working drawing, and so does restore_design_version. Use either only when the owner asks for that version back, never as a workaround.';

export function nextCopyEdit(versionId: string, revision: string, allowed: boolean) {
  if (!allowed) return { available: false, guidance: 'This connection cannot edit designs. Review the saved version without restoring it.' };
  return {
    available: true,
    tools: ['add_design_features', 'place_bed_grid', 'move_proposed_items', 'reshape_proposed_features', 'rename_design_features', 'delete_design_features'],
    expectedRevision: revision,
    fromVersionId: versionId,
    guidance: 'Use alternative: {name, fromVersionId} on preview, approval and retry. Each approved save creates a new version. Continue from its returned versionId and revision. Only eligible proposals can be moved or reshaped. Use rename_design_features to correct the label of an existing or proposed building, paved area, driveway, boundary, bank or line. Use delete_design_features to remove any feature from the copy. For a historical reconstruction, explain the limit and offer a review without changing the working drawing.',
  };
}

export const versionName = z.string().refine(value => !/[\u0000-\u001f\u007f-\u009f]/u.test(value), 'Use a name without control characters.')
  .trim().min(1).max(64);
export const alternative = z.object({ name: versionName, fromVersionId: revision.optional() }).strict()
  .describe('Save the approved changes as a new named version. Omit fromVersionId to fork the current drawing.').optional();
type Place = Awaited<ReturnType<typeof savedPlace>>;
type CanvasSnapshot = { rev?: number; items: unknown[]; zones: unknown[]; lines: unknown[] };

export function versionUrl(origin: string, place: Pick<Place, 'lat' | 'lon'>, versionId: string, registrationId?: string) {
  const url = new URL('/design', origin);
  url.searchParams.set('lat', String(place.lat));
  url.searchParams.set('lon', String(place.lon));
  url.searchParams.set('versionId', versionId);
  if (registrationId) url.searchParams.set('flight', registrationId);
  return url.href;
}

function checkedStorage<T>(read: () => T): T {
  try { return read(); }
  catch { return fail('Saved versions for this garden cannot be read or changed safely.', 409); }
}

async function loadIndex(store: ConnectorStorage, tx: Transaction, uid: string, siteId: string, place: Place) {
  const ref = store.map(uid, versionIndexKey(siteId));
  const raw = (await tx.get(ref)).data();
  return { ref, entries: checkedStorage(() => readVersionIndex(raw, siteId, place.id)) };
}

export async function designVersion(store: ConnectorStorage, tx: Transaction, uid: string, siteId: string, place: Place, id: string) {
  const { entries } = await loadIndex(store, tx, uid, siteId, place);
  const entry = entries.find(version => version.id === id);
  if (!entry) fail('This version is unavailable for the selected garden.', 404);
  const raw = (await tx.get(store.map(uid, versionKey(id)))).data();
  const canvasJson = checkedStorage(() => readVersion(raw, entry));
  if (hash(canvasJson) !== entry.revision) fail('The saved version could not be verified.', 409);
  return { entry, canvasJson };
}

export async function withDesignVersions<T>(store: ConnectorStorage, c: Context, siteId: string,
  read: (tx: Transaction, uid: string, place: Place) => Promise<T>): Promise<T> {
  return store.db.runTransaction(async tx => {
    await store.reportProfile(tx, c, 'field:read');
    const grant = (await tx.get(store.ref('grants', c.grantId))).data() as Context['grant'];
    await checkGarden(store, grant, siteId, tx);
    const place = await savedPlace(store, tx, c.grant.uid, siteId);
    return read(tx, c.grant.uid, place);
  });
}

export async function listDesignVersions(store: ConnectorStorage, c: Context, siteId: string, origin: string) {
  return withDesignVersions(store, c, siteId, async (tx, uid, place) => ({
    siteId,
    guidance: copyAdvice,
    versions: (await loadIndex(store, tx, uid, siteId, place)).entries.map(entry => ({
      ...entry, studioUrl: versionUrl(origin, place, entry.id),
    })),
  }));
}

export async function saveDesignVersion(store: ConnectorStorage, tx: Transaction, uid: string, place: Place, origin: string,
  input: { siteId: string; name: string; expectedRevision: string; apply: boolean }, state: CanvasSnapshot) {
  const { siteId, name, expectedRevision: sourceRevision, apply } = input;
  const { ref, entries } = await loadIndex(store, tx, uid, siteId, place);
  const canvasJson = JSON.stringify(state);
  const entry: VersionEntry = {
    id: randomBytes(32).toString('hex'), siteId, placeId: place.id, name, createdAt: new Date().toISOString(),
    revision: hash(canvasJson), rev: state.rev ?? 0, sourceRevision, author: 'assistant',
    items: state.items.length, zones: state.zones.length, lines: state.lines.length,
  };
  const { index, version } = checkedStorage(() => addVersion(entries, entry, canvasJson));
  const summary = {
    siteId, name, sourceRevision, liveDesignChanged: false, guidance: copyAdvice,
    items: entry.items, zones: entry.zones, lines: entry.lines,
  };
  if (!apply) return summary;
  tx.create(store.map(uid, versionKey(entry.id)), version);
  tx.set(ref, index);
  return { ...summary, versionId: entry.id, revision: entry.revision, rev: entry.rev,
    nextCopyEdit: nextCopyEdit(entry.id, entry.revision, true),
    studioUrl: versionUrl(origin, place, entry.id) };
}

export async function checkDesignVersionReplay(store: ConnectorStorage, siteId: string, c: Context, tx: Transaction, result: object) {
  await store.reportProfile(tx, c, 'field:design');
  const uid = c.grant.uid;
  const place = await savedPlace(store, tx, uid, siteId);
  const receipt = result as { versionId?: string; revision?: string };
  if (!receipt.versionId) fail('Check this saved version in Studio before retrying.', 409);
  const { entry } = await designVersion(store, tx, uid, siteId, place, receipt.versionId);
  if (entry.revision !== receipt.revision) fail('Check this saved version in Studio before retrying.', 409);
}

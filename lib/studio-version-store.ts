'use client';

import { doc, runTransaction } from 'firebase/firestore';
import { activeAccountUid } from './account-local-storage';
import { normaliseCanvasState, readCanvasSourceReceipt, revOf, type DesignCanvasState } from './design-canvas';
import { designSiteIdFromLocation } from './design-studio';
import {
  addVersion, readVersion, readVersionIndex, replaceVersion, versionIndexKey, versionKey, type VersionEntry,
} from './design-versions';
import { getFirebase } from './firebase/init';
import { detachJsonData, rawJsonIsLossless } from './lossless-json';
import { isSampleMode } from './sample-mode';
import { canonicalCoordinateSiteId } from './site-id';

function currentDatabase(uid: string) {
  const firebase = getFirebase();
  if (!uid || isSampleMode() || activeAccountUid() !== uid || firebase?.auth.currentUser?.uid !== uid) {
    throw new Error('Sign in with the account that owns this garden to use its saved versions.');
  }
  return firebase.db;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function placeIdFor(places: unknown, siteId: string): string {
  const matches = Array.isArray(places) ? places.filter(place => record(place)
    && typeof place.lat === 'number' && typeof place.lon === 'number'
    && designSiteIdFromLocation({ lat: place.lat, lon: place.lon }) === siteId) : [];
  const placeId = matches.length === 1 ? matches[0].id : null;
  if (typeof placeId !== 'string' || !placeId.trim()) {
    throw new Error('Choose one unambiguous saved garden in ImbewuField first.');
  }
  return placeId;
}

function checkedCanvas(value: unknown, siteId: string): DesignCanvasState {
  const canvas = normaliseCanvasState(value, siteId);
  // Studio can repair duplicate IDs or coerce zone numbers during an ordinary load.
  // A recoverable snapshot must retain every authored value. Legacy missing rev is
  // the sole exception and has always denoted revision zero.
  if (!canvas || !record(value) || JSON.stringify(canvas) !==
    JSON.stringify(value.rev === undefined ? { ...value, rev: 0 } : value)) {
    throw new Error('This saved design is damaged. Review it in Design Studio before using versions.');
  }
  return canvas;
}

function comparableCanvas(state: DesignCanvasState): string {
  // The current wizard step is device navigation, not an edit to the drawing.
  return JSON.stringify({ ...state, step: undefined });
}

function assertSavedOnDevice(uid: string, siteId: string, expected: string) {
  currentDatabase(uid);
  const local = readCanvasSourceReceipt(siteId, { requireLosslessJson: true });
  if (local.status !== 'ready' || local.sample || local.ownerUid !== uid
    || comparableCanvas(checkedCanvas(local.raw, siteId)) !== expected) {
    throw new Error('The saved design changed or is still syncing. Reopen it before saving a version.');
  }
}

function bytesToHex(data: Uint8Array): string {
  return Array.from(data, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function revisionOf(canvasJson: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canvasJson));
  return bytesToHex(new Uint8Array(digest));
}

function versionRefs(uid: string, siteId: string) {
  const db = currentDatabase(uid);
  if (!canonicalCoordinateSiteId(siteId)) throw new Error('Choose a saved garden first.');
  const ref = (key: string) => doc(db, 'user_map_data', uid, 'data', key);
  return { db, ref, places: ref('places'), index: ref(versionIndexKey(siteId)) };
}

export async function listStudioVersions(uid: string, siteId: string): Promise<VersionEntry[]> {
  const { db, places, index } = versionRefs(uid, siteId);
  const versions = await runTransaction(db, async tx => {
    const [savedPlaces, savedIndex] = await Promise.all([tx.get(places), tx.get(index)]);
    return readVersionIndex(savedIndex.data(), siteId, placeIdFor(savedPlaces.data()?.places, siteId));
  });
  currentDatabase(uid);
  return versions;
}

export async function saveStudioVersion(uid: string, state: DesignCanvasState, name: string): Promise<VersionEntry> {
  const label = name.trim();
  if (!label || label.length > 64 || /[\u0000-\u001f\u007f-\u009f]/u.test(name)) {
    throw new Error('Enter a version name with 1 to 64 characters.');
  }
  const { siteId } = state;
  const { db, ref, places, index } = versionRefs(uid, siteId);
  const canvas = checkedCanvas(detachJsonData(state, { allowUndefinedObjectFields: true }), siteId);
  const expected = comparableCanvas(canvas);
  assertSavedOnDevice(uid, siteId, expected);

  const id = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const createdAt = new Date().toISOString();
  const version = ref(versionKey(id));
  const canonical = ref('design_canvas');
  const saved = await runTransaction(db, async tx => {
    const [savedPlaces, savedIndex, savedCanvas, existing] = await Promise.all([
      tx.get(places), tx.get(index), tx.get(canonical), tx.get(version),
    ]);
    const placeId = placeIdFor(savedPlaces.data()?.places, siteId);
    const entries = readVersionIndex(savedIndex.data(), siteId, placeId);
    const raw = savedCanvas.data()?.designCanvasJson;
    if (!rawJsonIsLossless(raw)) throw new Error('Synchronise the saved design in Studio before saving a version.');
    const designs: unknown = JSON.parse(raw);
    if (!record(designs) || !Object.hasOwn(designs, siteId)) {
      throw new Error('Synchronise the saved design in Studio before saving a version.');
    }
    const source = designs[siteId];
    const current = checkedCanvas(source, siteId);
    if (comparableCanvas(current) !== expected) {
      throw new Error('The design changed or is still syncing. Reopen it before saving a version.');
    }
    const canvasJson = JSON.stringify(source);
    const revision = await revisionOf(canvasJson);
    const entry: VersionEntry = {
      id, siteId, placeId, name: label, createdAt, revision, rev: revOf(current), sourceRevision: revision,
      author: 'studio', items: current.items.length, zones: current.zones.length, lines: current.lines.length,
    };
    if (existing.exists()) throw new Error('This version already exists. Try saving again.');
    const append = addVersion(entries, entry, canvasJson);
    // Never stamp the active design to make a snapshot match. Firestore verifies
    // every read as this version and its index are written together.
    assertSavedOnDevice(uid, siteId, expected);
    tx.set(version, append.version);
    tx.set(index, append.index);
    return entry;
  });
  currentDatabase(uid);
  return saved;
}

export async function openStudioVersion(uid: string, entry: VersionEntry): Promise<DesignCanvasState> {
  const { db, ref, places, index } = versionRefs(uid, entry.siteId);
  if (!/^[a-f0-9]{64}$/.test(entry.id)) throw new Error('This saved version is unavailable.');
  const version = ref(versionKey(entry.id));
  const canvas = await runTransaction(db, async tx => {
    const [savedPlaces, savedIndex, savedVersion] = await Promise.all([
      tx.get(places), tx.get(index), tx.get(version),
    ]);
    const placeId = placeIdFor(savedPlaces.data()?.places, entry.siteId);
    const listed = readVersionIndex(savedIndex.data(), entry.siteId, placeId).find(row => row.id === entry.id);
    if (placeId !== entry.placeId || !listed || listed.revision !== entry.revision) {
      throw new Error('This saved version is unavailable for this garden.');
    }
    const raw = readVersion(savedVersion.data(), listed);
    if (!rawJsonIsLossless(raw) || await revisionOf(raw) !== listed.revision) {
      throw new Error('This saved version is damaged.');
    }
    return checkedCanvas(JSON.parse(raw), listed.siteId);
  });
  currentDatabase(uid);
  return canvas;
}

/** Saves an edit back into one saved version. The working drawing is never read
 * or written. `entry` is the copy the editor holds: a newer one stops the save. */
export async function updateStudioVersion(uid: string, entry: VersionEntry, state: DesignCanvasState): Promise<VersionEntry> {
  const { db, ref, places, index } = versionRefs(uid, entry.siteId);
  if (state.siteId !== entry.siteId) throw new Error('This drawing belongs to a different garden.');
  const canvas = checkedCanvas(detachJsonData(state, { allowUndefinedObjectFields: true }), entry.siteId);
  const canvasJson = JSON.stringify(canvas);
  const revision = await revisionOf(canvasJson);
  const version = ref(versionKey(entry.id));
  const saved = await runTransaction(db, async tx => {
    const [savedPlaces, savedIndex] = await Promise.all([tx.get(places), tx.get(index)]);
    const placeId = placeIdFor(savedPlaces.data()?.places, entry.siteId);
    const entries = readVersionIndex(savedIndex.data(), entry.siteId, placeId);
    const listed = entries.find(row => row.id === entry.id);
    if (placeId !== entry.placeId || !listed || listed.revision !== entry.revision) {
      throw new Error('This saved version changed somewhere else. Reload to see the latest copy.');
    }
    const next: VersionEntry = { ...listed, revision, rev: revOf(canvas),
      items: canvas.items.length, zones: canvas.zones.length, lines: canvas.lines.length };
    const replaced = replaceVersion(entries, next, canvasJson);
    tx.set(version, replaced.version);
    tx.set(index, replaced.index);
    return next;
  });
  currentDatabase(uid);
  return saved;
}

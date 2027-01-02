'use client';

import { doc, getDoc, setDoc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { getFirebase } from './firebase/init';
import { isSampleMode } from './sample-mode';
import { readTombstones, LOCAL_TOMBSTONE_TTL_MS } from './local-tombstones';
import { DELETED_SITES_DOC, deletedAfterEdit, readDeletedSites, withoutDeletedSites, type DeletedSites } from './deleted-sites';
import {
  accountLocalStorageKey,
  accountLocalStorageKeyMatchesPrefix,
  activeAccountUid,
} from './account-local-storage';
import type { SavedPlace } from './saved-places';
import type { WaterPoint } from './water-points';
import { coordinateSiteIdForPlace, normaliseSiteCountryContext, type SiteCountryContext } from './international/site-context';
import {
  boundSiteContext, mergePlaceContexts, placeRevision, pickSiteContext, sameSiteContext,
} from './international/place-context-merge';
// Type-only: no runtime import cycle. The shape-sync v2 domain logic lives in lib/shape-sync/*;
// every Firestore call for it stays in THIS file (single sync authority).
import type { IslandRead, ShapeTransport, TransactStep } from './shape-sync/controller';

const FARM_KEY      = 'imbewu_farm_shapes';
const PLACES_KEY    = 'permamap_saved_places';
const WATER_KEY     = 'imbewu_water_points';
// Local deletion tombstones (see lib/local-tombstones.ts) — MUST match the DELETED_KEY constants
// in lib/saved-places.ts / lib/water-points.ts so deletePlace()/deleteWaterPoint() and the merge
// call sites below read/write the same localStorage key.
const PLACES_DELETED_KEY = `${PLACES_KEY}_deleted`;
const WATER_DELETED_KEY  = `${WATER_KEY}_deleted`;
const SURVEY_PREFIX = 'imbewu_site_survey_'; // one localStorage key per site: imbewu_site_survey_<siteId> (legacy blobs are keyed by placeId instead)
const COLL          = 'user_map_data';
// Shape sync v2 document (lib/shape-sync/protocol.ts RemoteShapeDoc). The v1 'shapes' document
// becomes a READ-ONLY legacy island for v2 clients: v2 never writes it (see shapeSync below).
const SHAPES_V2_DOC = 'shapes_v2';
// Single authority for the tombstone TTL: imported from lib/local-tombstones.ts, not an
// independently hardcoded 90-day literal — this repo's recurring drift pattern is exactly two
// constants like this quietly diverging. Exported so tests can assert equality directly (and so
// a future re-introduction of a separate hardcoded value here is caught, not just "same value by
// coincidence"). The 90-day value itself is unchanged — see local-tombstones.ts for why.
export const TOMB_TTL_MS = LOCAL_TOMBSTONE_TTL_MS;

// SAMPLE-MODE GATE (safety layer 2 — see lib/sample-mode.ts): every function in this
// module begins with `const d = db(); if (!d) …no-op`, so returning null here while the
// sample farm is active makes the ENTIRE remote sync surface (reconcile, live listeners,
// every upsert/remove/push) structurally unreachable in one auditable place — sandbox
// data can never be pushed into a signed-in user's cloud copy, and their real cloud data
// can never be pulled into the sample.
function db() { return isSampleMode() ? null : (getFirebase()?.db ?? null); }

type ShapeFC = { type: string; features: { id?: string | number }[] };
type Tombstones = Record<string, number>; // id → deletedAt (ms)
type SurveyLike = { siteId?: string; placeId: string; updatedAt?: number; savedAt?: string };
type SurveyMap = Record<string, SurveyLike>;

function timestampOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

const surveyTs = (s: SurveyLike) =>
  timestampOrZero(s.updatedAt ?? (s.savedAt ? Date.parse(s.savedAt) : 0));

// Read every per-site survey out of localStorage into a {siteId: survey} map. Legacy blobs
// saved before the siteId field existed are keyed by placeId instead — fall back to that so
// they still round-trip until they get migrated (see lib/site-survey.ts migrateLegacySurvey).
function readLocalSurveys(uid: string): SurveyMap {
  const out: SurveyMap = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && accountLocalStorageKeyMatchesPrefix(k, SURVEY_PREFIX, uid)) {
        try {
          const s = JSON.parse(localStorage.getItem(k) ?? 'null');
          const id = s?.siteId ?? s?.placeId;
          if (id) out[id] = s;
        } catch {}
      }
    }
  } catch {}
  return out;
}

function writeLocalSurveys(surveys: SurveyMap, uid: string): void {
  for (const [pid, s] of Object.entries(surveys)) {
    try {
      localStorage.setItem(accountLocalStorageKey(SURVEY_PREFIX + pid, uid), JSON.stringify(s));
    } catch {}
  }
}

// Drop this device's copies for gardens deleted after their last edit, so the
// union below cannot push them back. Other accounts' keys are never matched.
function removeDeletedLocalSurveys(deleted: DeletedSites, uid: string): void {
  if (!Object.keys(deleted).length) return;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !accountLocalStorageKeyMatchesPrefix(k, SURVEY_PREFIX, uid)) continue;
      try {
        const s = JSON.parse(localStorage.getItem(k) ?? 'null');
        if (s && deletedAfterEdit(deleted, s.siteId ?? s.placeId, surveyTs(s))) localStorage.removeItem(k);
      } catch {}
    }
  } catch {}
}

// Union by placeId, newest survey wins.
function mergeSurveys(remote: SurveyMap, local: SurveyMap): SurveyMap {
  const out: SurveyMap = { ...remote };
  for (const [pid, s] of Object.entries(local)) {
    if (!out[pid] || surveyTs(s) >= surveyTs(out[pid])) out[pid] = s;
  }
  return out;
}

function notifySurveys() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('imbewu-surveys-changed'));
}

// ── Design-studio sync (geometry-first studio state) ──────────────────────────
// The studio stores one blob under DESIGN_STUDIO_KEY: { [siteId]: DesignStudioState }.
// DesignStudioState carries geometry (nested coordinate arrays Firestore can't store), so we
// persist the blob as a JSON STRING and merge per-siteId by updatedAt (newest wins).
const DESIGN_STUDIO_KEY = 'imbewu_design_studio_v1';
type DesignStateLike = { siteId: string; updatedAt?: string };
type DesignStore = Record<string, DesignStateLike>;
const designTs = (s: DesignStateLike) =>
  timestampOrZero(s.updatedAt ? Date.parse(s.updatedAt) : 0);

function readLocalDesign(storageKey: string): DesignStore {
  try { const v = JSON.parse(localStorage.getItem(storageKey) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  catch { return {}; }
}
function writeLocalDesign(storageKey: string, store: DesignStore) {
  try { localStorage.setItem(storageKey, JSON.stringify(store)); } catch {}
}
function parseDesign(json: unknown): DesignStore {
  if (typeof json !== 'string') return {};
  try { const v = JSON.parse(json); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  catch { return {}; }
}
function mergeDesign(remote: DesignStore, local: DesignStore): DesignStore {
  const out: DesignStore = { ...remote };
  for (const [sid, s] of Object.entries(local)) {
    if (!out[sid] || designTs(s) >= designTs(out[sid])) out[sid] = s;
  }
  return out;
}
function notifyDesign() {
  // The studio listens on MAP_STATE_EVENT to reload from localStorage.
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('imbewu-map-state-changed'));
}

function readLocal<T>(key: string): T[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v : []; }
  catch { return []; }
}

// Shapes are stored in Firestore as a JSON string (GeoJSON has nested coordinate arrays
// that Firestore can't store natively). Parse defensively.
function parseShapes(shapesJson: unknown): ShapeFC | null {
  if (typeof shapesJson !== 'string') return null;
  try { const fc = JSON.parse(shapesJson); return fc?.features ? fc : null; }
  catch { return null; }
}

function pruneTombstones(t: Tombstones, now: number): Tombstones {
  const out: Tombstones = {};
  const referenceNow = timestampOrZero(now);
  for (const [id, ts] of Object.entries(t)) {
    if (Number.isFinite(ts) && ts >= 0 && referenceNow - ts < TOMB_TTL_MS) out[id] = ts;
  }
  return out;
}

function mergeTombstones(a: Tombstones, b: Tombstones): Tombstones {
  const out: Tombstones = {};
  for (const source of [a, b]) {
    for (const [id, ts] of Object.entries(source)) {
      if (!Number.isFinite(ts) || ts < 0) continue;
      out[id] = Math.max(out[id] ?? 0, ts);
    }
  }
  return out;
}

// Generic CRDT-ish merge: union by id, newest updatedAt wins, drop ids whose deletion
// tombstone is newer than the surviving item's last update. Returns merged items + tombstones.
//
// `localDel` should be this device's local tombstone map (lib/local-tombstones.ts's
// readTombstones()) rather than {} — a local delete removes the item from localStorage
// synchronously but its remote tombstone transaction (removePlace/removeWaterPoint) commits
// async, so without a local tombstone a remote snapshot landing in that gap can resurrect the
// item. Exported (not just extract-testable) so tests can exercise the merge/tombstone logic
// directly without spinning up Firestore.
//
// Semantics check: the filter below is `!(tomb && tomb > getTs(it))` — a tombstone only beats
// an item whose last edit predates the deletion. So a farmer who deletes a place and then
// deliberately re-adds it (a fresh save stamps a NEW updatedAt, newer than the tombstone) gets
// an item that survives this filter: re-adding after deleting is not blocked.
export function mergeItems<T>(
  remote: T[], local: T[],
  remoteDel: Tombstones, localDel: Tombstones,
  getId: (x: T) => string, getTs: (x: T) => number,
  now: number,
): { items: T[]; deleted: Tombstones } {
  const deleted = pruneTombstones(mergeTombstones(remoteDel, localDel), now);
  const byId = new Map<string, T>();
  for (const it of [...remote, ...local]) {
    const id = getId(it);
    const cur = byId.get(id);
    if (!cur || timestampOrZero(getTs(it)) >= timestampOrZero(getTs(cur))) byId.set(id, it);
  }
  const items = [...byId.values()].filter((it) => {
    const tomb = deleted[getId(it)];
    return !(tomb !== undefined && tomb > timestampOrZero(getTs(it))); // deleted after its last edit → stays deleted
  });
  return { items, deleted };
}

const placeId = (p: SavedPlace) => p.id;
const placeTs = (p: SavedPlace) => timestampOrZero(p.updatedAt);
const waterId = (p: WaterPoint) => p.id;
const waterTs = (p: WaterPoint) =>
  timestampOrZero(p.updatedAt ?? (p.createdAt ? Date.parse(p.createdAt) : 0));

// Delete-side newest-wins guard — mirrors the `tomb > ts` check upsertPlace/upsertWaterPoint/
// upsertSiteElement already do from the UPSERT side ("a newer deletion outranks this edit, drop
// the upsert"). This is the same rule from the DELETE side: a remote item edited (from another
// device) AFTER this device's farmer tapped delete is newer information than the delete, so the
// delete must no-op instead of destroying it.
//
// Why this has to be a separate, explicitly-passed `deletedAtMs` rather than `Date.now()` sampled
// inside the transaction: remove*() transactions are fire-and-forget and can retry/land minutes
// later on a slow connection. Stamping the tombstone with the commit-time `Date.now()` (the old
// behaviour) means a delayed delete judges staleness against a clock that has drifted forward
// from the farmer's actual delete tap — long enough for a legitimate newer edit from another
// device to land in between and get wrongly killed. `deletedAtMs` must be the timestamp recorded
// synchronously at the moment of the local delete (the same value threaded into
// lib/local-tombstones.ts's addTombstone() call at each delete*() call site), so the staleness
// judgment reflects when the farmer actually deleted it, not when the network got around to it.
//
// Pure + exported (like mergeItems above) so it's directly table-testable without Firestore.
export function isDeleteStale(remoteItemTs: number | undefined, deletedAtMs: number): boolean {
  if (remoteItemTs === undefined) return false;
  if (!Number.isFinite(deletedAtMs) || deletedAtMs < 0) return true;
  return timestampOrZero(remoteItemTs) > deletedAtMs;
}

// THE places merge — every path that reconciles saved places (initial reconcile, live listener,
// the shared-site import in lib/saved-places.ts) goes through this one function. Base rows and
// tombstones are decided by the existing revision authority first; a grower's country context is
// then re-attached only to a surviving row of the SAME revision (lib/international/place-context-merge.ts),
// so a context can never revive a deleted site or outrank a newer move/notes edit.
// ONE revision authority for places: placeRevision (edit time, else the legacy save time). It was
// previously split — row selection read updatedAt only, so two legacy rows without updatedAt both
// compared as 0 and the OLDER one could survive a tie and keep its own country. A legacy row that
// pre-dates its tombstone is still deleted (tomb > savedAt); only a row saved AFTER the deletion now
// survives, which is the deliberate re-add rule applied to rows that never had an updatedAt.
// `getTs` stays injectable for tests. Contexts are additionally bound to (id, revision, savedAt),
// so even a tie cannot attach one row's confirmation to another.
export function mergePlaces(
  remote: SavedPlace[], local: SavedPlace[],
  remoteDel: Tombstones, localDel: Tombstones,
  now: number, getTs: (p: SavedPlace) => number = placeRevision,
): { items: SavedPlace[]; deleted: Tombstones } {
  const merged = mergeItems(remote, local, remoteDel, localDel, placeId, getTs, now);
  return { items: mergePlaceContexts(merged.items, [remote, local]), deleted: merged.deleted };
}

type SyncDb = NonNullable<ReturnType<typeof db>>;

// Places reconcile + live listener are shared by the whole-map subscription and the places-only
// one below, so the two can never grow different merge rules.
async function reconcilePlacesDoc(d: SyncDb, uid: string, isCurrent: () => boolean, now: number): Promise<void> {
  const placesKey = accountLocalStorageKey(PLACES_KEY, uid);
  const placesDeletedKey = accountLocalStorageKey(PLACES_DELETED_KEY, uid);
  const placesRef = doc(d, COLL, uid, 'data', 'places');
  await runTransaction(d, async (tx) => {
    const snap = await tx.get(placesRef);
    if (!isCurrent()) return;
    const data = snap.exists() ? snap.data() : {};
    const remote: SavedPlace[] = data.places ?? [];
    const remoteDel: Tombstones = data.deleted ?? {};
    const { items, deleted } = mergePlaces(remote, readLocal<SavedPlace>(placesKey), remoteDel, readTombstones(placesDeletedKey), now);
    localStorage.setItem(placesKey, JSON.stringify(items));
    tx.set(placesRef, { places: items, deleted, updatedAt: serverTimestamp() });
  });
}

function listenPlacesDoc(
  d: SyncDb, uid: string, isCurrent: () => boolean, onChange: () => void, onError: (e: unknown) => void,
): () => void {
  const placesKey = accountLocalStorageKey(PLACES_KEY, uid);
  const placesDeletedKey = accountLocalStorageKey(PLACES_DELETED_KEY, uid);
  return onSnapshot(doc(d, COLL, uid, 'data', 'places'), (snap) => {
    if (!isCurrent()) return;
    if (snap.metadata.hasPendingWrites || !snap.exists()) return;
    const { items } = mergePlaces(snap.data().places ?? [], readLocal<SavedPlace>(placesKey), snap.data().deleted ?? {}, readTombstones(placesDeletedKey), Date.now());
    localStorage.setItem(placesKey, JSON.stringify(items));
    onChange();
  }, onError);
}

// Truthful delivery state for the places-only subscription. 'live' means the realtime listener is
// attached, NOT that a particular edit has been acknowledged by the cloud.
export type PlacesSyncState = 'syncing' | 'live' | 'offline' | 'unavailable';

export interface PlacesSyncHandlers {
  onPlaces?: () => void;
  onState?: (state: PlacesSyncState) => void;
}

// Places-only live sync for a route (the crop planner) that must see cross-device saved-place
// changes without starting whole-map shape/water/design reconciliation. Same lifecycle contract as
// subscribeUserMapData: bound to `uid`, every step re-checks that this subscription is still the
// current signed-in account, and the returned function disposes it (A→B switching = dispose, then
// subscribe for B). 'unavailable' = no cloud transport (sample mode or no backend): local data only.
// 'offline' = reconcile or the listener failed: local data kept, no live delivery until resubscribed.
export function subscribeUserPlaces(uid: string, handlers: PlacesSyncHandlers): () => void {
  const d = db();
  if (!d) { handlers.onState?.('unavailable'); return () => {}; }

  let disposed = false;
  let unsubscribe: (() => void) | null = null;
  const isCurrent = () => !disposed && getFirebase()?.auth?.currentUser?.uid === uid;
  const emit = (state: PlacesSyncState) => { if (isCurrent()) handlers.onState?.(state); };

  emit('syncing');
  (async () => {
    try {
      await reconcilePlacesDoc(d, uid, isCurrent, Date.now());
    } catch (e) {
      console.error('[sync] places reconcile error (likely offline) — keeping local data', e);
      emit('offline');
      return;
    }
    if (!isCurrent()) return;
    handlers.onPlaces?.();
    if (!isCurrent()) return;
    const stop = listenPlacesDoc(d, uid, isCurrent, () => handlers.onPlaces?.(), (e) => {
      console.error('[sync] places listener', e);
      emit('offline');
    });
    if (!isCurrent()) { stop(); return; }
    unsubscribe = stop;
    emit('live');
  })();

  return () => { disposed = true; unsubscribe?.(); unsubscribe = null; };
}

export interface SyncHandlers {
  onPlaces?: () => void;
  onWater?: () => void;
  onShapes?: () => void;
  onMergeDone?: () => void; // fired once after the initial local↔remote reconciliation
  /** Shape sync v2. When present, the v1 whole-collection shape reconcile, bootstrap setDoc and
   *  overwrite-on-listen below are NOT run at all; shapes flow only through these callbacks and
   *  createShapeSyncTransport(). onShapes is then never called. */
  shapeSync?: ShapeSyncHandlers;
}

/** The v1 `data/shapes` document as v2 sees it: read-only, with the server commit time old clients
 *  stamp via serverTimestamp() — the island's own linear write order (0 when absent/unresolved). */
export interface LegacyShapeIsland { shapesJson: unknown; version: number }

export interface ShapeSyncHandlers {
  /** shapes_v2 document data, or null when the document does not exist. */
  onRemoteState(raw: unknown): void;
  onLegacyIsland(island: LegacyShapeIsland): void;
  /** Initial reconcile finished — flush the pending queue. */
  onReady?(): void;
}

function timestampMillis(value: unknown): number {
  const v = value as { toMillis?: () => unknown } | null | undefined;
  if (v && typeof v.toMillis === 'function') {
    const ms = v.toMillis();
    if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) return Math.floor(ms);
  }
  return 0;
}

function legacyIsland(data: Record<string, unknown> | undefined): LegacyShapeIsland {
  return { shapesJson: data?.shapesJson, version: timestampMillis(data?.updatedAt) };
}

// Subscribe to live cross-device sync for the signed-in user.
//
//   Phase 1 — RECONCILE (one transaction per doc): atomically read remote, merge with
//     localStorage (newest-wins + deletion tombstones), write the union back. Atomic so a
//     concurrent local save/draw can't be clobbered, and tombstone-aware so deletions stay
//     deleted instead of being resurrected by a stale device.
//   Phase 2 — LIVE (onSnapshot): a write in ANY browser pushes here in realtime → we update
//     localStorage + notify handlers (no reload). Local-write echoes are skipped.
//
// Returns an unsubscribe function.
export function subscribeUserMapData(uid: string, handlers: SyncHandlers): () => void {
  const d = db();
  if (!d) { handlers.onMergeDone?.(); return () => {}; }

  // Bind every browser cache access to the uid passed into this subscription. Reading the
  // mutable auth.currentUser inside async reconciliation would let an old account's work switch
  // namespaces halfway through an A→B transition. Bare legacy rows have no trustworthy owner,
  // so a signed-in account must never read or silently claim them.
  const farmKey          = accountLocalStorageKey(FARM_KEY, uid);
  const waterKey         = accountLocalStorageKey(WATER_KEY, uid);
  const waterDeletedKey  = accountLocalStorageKey(WATER_DELETED_KEY, uid);
  const designKey        = accountLocalStorageKey(DESIGN_STUDIO_KEY, uid);

  const shapesRef  = doc(d, COLL, uid, 'data', 'shapes');
  const shapesV2Ref = doc(d, COLL, uid, 'data', SHAPES_V2_DOC);
  const waterRef   = doc(d, COLL, uid, 'data', 'water');
  const surveysRef = doc(d, COLL, uid, 'data', 'surveys');
  const designRef  = doc(d, COLL, uid, 'data', 'design');
  const deletedSitesRef = doc(d, COLL, uid, 'data', DELETED_SITES_DOC);

  const unsubs: Array<() => void> = [];
  let disposed = false;
  const isCurrentSubscription = () =>
    !disposed && getFirebase()?.auth?.currentUser?.uid === uid;

  (async () => {
    const now = Date.now();
    // ── Phase 1: atomic reconcile ──
    try {
      // Places
      await reconcilePlacesDoc(d, uid, isCurrentSubscription, now);
      if (!isCurrentSubscription()) return;
      handlers.onPlaces?.();

      // Water
      await runTransaction(d, async (tx) => {
        const snap = await tx.get(waterRef);
        if (!isCurrentSubscription()) return;
        const data = snap.exists() ? snap.data() : {};
        const remote: WaterPoint[] = data.points ?? [];
        const remoteDel: Tombstones = data.deleted ?? {};
        const { items, deleted } = mergeItems(remote, readLocal<WaterPoint>(waterKey), remoteDel, readTombstones(waterDeletedKey), waterId, waterTs, now);
        localStorage.setItem(waterKey, JSON.stringify(items));
        tx.set(waterRef, { points: items, deleted, updatedAt: serverTimestamp() });
      });
      if (!isCurrentSubscription()) return;
      handlers.onWater?.();

      // Shapes: the drawn collection is edited as a whole (and the reticle editor
      // delete+re-adds features with fresh ids), so per-feature union would duplicate.
      // Stored as a JSON STRING because GeoJSON coordinates are nested arrays, which
      // Firestore can't store natively.
      // Rule: if the remote doc EXISTS (even with zero features — a deliberate delete-all),
      // remote is authoritative so the deletion stays deleted. Only bootstrap from local when
      // no remote doc has ever been written, which recovers a device's pre-sync drawing.
      if (handlers.shapeSync) {
        // v2: READ both documents, write neither here. The controller turns the island into
        // never-deleting 'legacy' ops and commits through createShapeSyncTransport().
        const v2Snap = await getDoc(shapesV2Ref);
        if (!isCurrentSubscription()) return;
        handlers.shapeSync.onRemoteState(v2Snap.exists() ? v2Snap.data() : null);
        const islandSnap = await getDoc(shapesRef);
        if (!isCurrentSubscription()) return;
        if (islandSnap.exists()) handlers.shapeSync.onLegacyIsland(legacyIsland(islandSnap.data()));
      } else {
        const sSnap = await getDoc(shapesRef);
        if (!isCurrentSubscription()) return;
        const hasRemoteDoc = sSnap.exists() && sSnap.data().shapesJson !== undefined;
        if (hasRemoteDoc) {
          const remoteFC = parseShapes(sSnap.data().shapesJson) ?? { type: 'FeatureCollection', features: [] };
          localStorage.setItem(farmKey, JSON.stringify(remoteFC));
          handlers.onShapes?.();
        } else {
          let localFC: ShapeFC | null = null;
          try { const raw = localStorage.getItem(farmKey); localFC = raw ? JSON.parse(raw) : null; } catch {}
          if (localFC?.features?.length) {
            await setDoc(shapesRef, { shapesJson: JSON.stringify(localFC), updatedAt: serverTimestamp() });
            if (!isCurrentSubscription()) return;
          }
          handlers.onShapes?.();
        }
      }

      // Site surveys: per-site survey objects collected in one doc keyed by siteId.
      await runTransaction(d, async (tx) => {
        const snap = await tx.get(surveysRef);
        const gone = await tx.get(deletedSitesRef);
        if (!isCurrentSubscription()) return;
        const deleted = readDeletedSites(gone.exists() ? gone.data() : null);
        removeDeletedLocalSurveys(deleted, uid);
        const remote: SurveyMap = withoutDeletedSites<SurveyLike>((snap.exists() ? snap.data().surveys : {}) ?? {}, deleted, surveyTs);
        const merged = mergeSurveys(remote, readLocalSurveys(uid));
        writeLocalSurveys(merged, uid);
        tx.set(surveysRef, { surveys: merged, updatedAt: serverTimestamp() });
      });
      if (!isCurrentSubscription()) return;
      notifySurveys();

      // Design studio: one blob (per-site states) stored as a JSON string (nested geometry).
      await runTransaction(d, async (tx) => {
        const snap = await tx.get(designRef);
        const gone = await tx.get(deletedSitesRef);
        if (!isCurrentSubscription()) return;
        const deleted = readDeletedSites(gone.exists() ? gone.data() : null);
        const remote = parseDesign(snap.exists() ? snap.data().designJson : '{}');
        const merged = withoutDeletedSites(mergeDesign(remote, readLocalDesign(designKey)), deleted, designTs);
        writeLocalDesign(designKey, merged);
        tx.set(designRef, { designJson: JSON.stringify(merged), updatedAt: serverTimestamp() });
      });
      if (!isCurrentSubscription()) return;
      notifyDesign();

    } catch (e) {
      console.error('[sync] reconcile error (likely offline) — keeping local data', e);
      return;
    }

    if (!isCurrentSubscription()) return;
    handlers.onMergeDone?.();
    // A merge-done handler can synchronously tear this subscription down (for example because
    // auth switched while React was committing). Never attach live listeners after that.
    if (!isCurrentSubscription()) return;
    handlers.shapeSync?.onReady?.();
    if (!isCurrentSubscription()) return;

    // ── Phase 2: realtime listeners ──
    // MERGE remote into local (newest-wins + remote deletion tombstones) rather than blindly
    // overwriting, so a local create/edit that hasn't round-tripped yet isn't clobbered by an
    // unrelated remote change. Remote tombstones still propagate deletions.
    const addLiveListener = (start: () => () => void): boolean => {
      if (!isCurrentSubscription()) return false;
      const unsubscribe = start();
      if (!isCurrentSubscription()) {
        unsubscribe();
        return false;
      }
      unsubs.push(unsubscribe);
      return true;
    };

    if (!addLiveListener(() => listenPlacesDoc(d, uid, isCurrentSubscription, () => handlers.onPlaces?.(),
      (e) => console.error('[sync] places listener', e)))) return;

    if (!addLiveListener(() => onSnapshot(waterRef, (snap) => {
      if (!isCurrentSubscription()) return;
      if (snap.metadata.hasPendingWrites || !snap.exists()) return;
      const { items } = mergeItems(snap.data().points ?? [], readLocal<WaterPoint>(waterKey), snap.data().deleted ?? {}, readTombstones(waterDeletedKey), waterId, waterTs, Date.now());
      localStorage.setItem(waterKey, JSON.stringify(items));
      handlers.onWater?.();
    }, (e) => console.error('[sync] water listener', e)))) return;

    if (handlers.shapeSync) {
      const shapeSync = handlers.shapeSync;
      if (!addLiveListener(() => onSnapshot(shapesV2Ref, (snap) => {
        if (!isCurrentSubscription()) return;
        if (snap.metadata.hasPendingWrites) return;
        shapeSync.onRemoteState(snap.exists() ? snap.data() : null);
      }, (e) => console.error('[sync] shapes_v2 listener', e)))) return;
      // Read-only tap on the v1 island so edits from not-yet-updated clients still arrive.
      if (!addLiveListener(() => onSnapshot(shapesRef, (snap) => {
        if (!isCurrentSubscription()) return;
        if (snap.metadata.hasPendingWrites || !snap.exists()) return;
        shapeSync.onLegacyIsland(legacyIsland(snap.data()));
      }, (e) => console.error('[sync] legacy shapes listener', e)))) return;
    } else if (!addLiveListener(() => onSnapshot(shapesRef, (snap) => {
      if (!isCurrentSubscription()) return;
      if (snap.metadata.hasPendingWrites || !snap.exists()) return;
      const fc = parseShapes(snap.data().shapesJson);
      if (!fc) return;
      localStorage.setItem(farmKey, JSON.stringify(fc));
      handlers.onShapes?.();
    }, (e) => console.error('[sync] shapes listener', e)))) return;

    if (!addLiveListener(() => onSnapshot(surveysRef, (snap) => {
      if (!isCurrentSubscription()) return;
      if (snap.metadata.hasPendingWrites || !snap.exists()) return;
      const merged = mergeSurveys(snap.data().surveys ?? {}, readLocalSurveys(uid));
      writeLocalSurveys(merged, uid);
      notifySurveys();
    }, (e) => console.error('[sync] surveys listener', e)))) return;

    addLiveListener(() => onSnapshot(designRef, (snap) => {
      if (!isCurrentSubscription()) return;
      if (snap.metadata.hasPendingWrites || !snap.exists()) return;
      const merged = mergeDesign(parseDesign(snap.data().designJson), readLocalDesign(designKey));
      writeLocalDesign(designKey, merged);
      notifyDesign();
    }, (e) => console.error('[sync] design listener', e)));
  })();

  return () => { disposed = true; unsubs.forEach((u) => u()); };
}

// ── Per-item transactional writes (used by saved-places & water-points) ──
// Each upsert/remove reads the remote doc inside a transaction and applies ONLY its own
// delta, so concurrent writers never clobber each other's full array. Offline → the
// transaction throws and is caught; the change still lives in localStorage and is merged
// up by the next reconcile. Removes write a tombstone so the deletion is durable.

export async function upsertPlace(uid: string, place: SavedPlace): Promise<void> {
  const d = db(); if (!d) return;
  const ref = doc(d, COLL, uid, 'data', 'places');
  try {
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? snap.data() : {};
      const remote: SavedPlace[] = data.places ?? [];
      const deleted: Tombstones = { ...(data.deleted ?? {}) };
      const tomb = timestampOrZero(deleted[place.id]);
      const ts = placeTs(place);
      if (tomb > ts) {
        // A newer deletion outranks this edit — keep the item deleted, drop the upsert.
        tx.set(ref, { places: remote.filter((p) => p.id !== place.id), deleted, updatedAt: serverTimestamp() });
      } else {
        delete deleted[place.id]; // edit is newer (or no tombstone) → re-create, clear tombstone
        tx.set(ref, { places: [place, ...remote.filter((p) => p.id !== place.id)], deleted, updatedAt: serverTimestamp() });
      }
    });
  } catch (e) { console.error('[sync] upsertPlace', e); }
}

// What happened to a context-only cloud update. Only 'applied' and 'unchanged' mean the cloud copy
// carries this context. Every other outcome leaves the cloud untouched; they split into
//   DEFINITIVE rejections — the cloud row is a different place from the one the grower confirmed,
//   so the still-current local confirmation must be rolled back (lib/saved-places.ts does that):
//     missing-remote is NOT one of these (see below);  deleted — a deletion outranks the base;
//     base-changed — the cloud row was moved/edited/re-added since (its revision or savedAt differs);
//     site-mismatch — the cloud row sits at another canonical site than the context describes;
//     unbound — the context carries no base binding, so it can approve nothing;
//   PENDING outcomes — nothing is wrong with the confirmation, the cloud just cannot take it yet:
//     missing-remote — the base place is not in the cloud (a country edit must not create it; a
//       place made offline reaches the cloud through ordinary reconcile, context riding along);
//     remote-behind — the cloud row is OLDER than the confirmed base: this device is ahead;
//     superseded — the cloud holds a later confirmation for the same base (reconcile converges);
//     unavailable — no transport, offline or quota error: nothing was acknowledged;
//   and account-changed — the mounted owner or the Firebase user no longer equals the account this
//     operation started for: it was abandoned without touching the cloud and must not report into
//     the new account's UI.
export type PlaceContextOutcome =
  | 'applied' | 'unchanged' | 'missing-remote' | 'deleted' | 'base-changed' | 'remote-behind'
  | 'site-mismatch' | 'unbound' | 'superseded' | 'unavailable' | 'account-changed';

export const DEFINITIVE_CONTEXT_REJECTIONS: readonly PlaceContextOutcome[] =
  ['deleted', 'base-changed', 'site-mismatch', 'unbound'];

// Context-only transaction: updates ONLY `siteCountryContext` on the EXISTING remote row, never
// replacing geometry/notes with the editor's possibly stale copy, never advancing the place
// revision, never creating a row and never touching a tombstone. A rejected update is deliberately
// NOT retried as a whole-place upsertPlace(): that would turn a metadata edit into a re-add.
// `context.base` names the exact place identity it was confirmed against. The captured `uid` must
// match BOTH the mounted local owner and the Firebase user at start, after the read (every retry)
// and before the write, so a late callback after an A→B switch — or a transition where only one of
// the two has moved — writes nothing. The local namespace stays on the mounted owner (that is
// updateSiteCountryContext's rule); cloud access needs the credentialed user too.
export interface PlaceContextResult {
  outcome: PlaceContextOutcome;
  /** For 'superseded': the later confirmation the cloud already holds for this exact base, so the
   *  caller can adopt it locally instead of leaving a losing confirmation approved. */
  authoritative?: SiteCountryContext;
}

export async function upsertPlaceContext(uid: string, context: SiteCountryContext): Promise<PlaceContextOutcome> {
  return (await upsertPlaceContextResult(uid, context)).outcome;
}

export async function upsertPlaceContextResult(
  uid: string, context: SiteCountryContext,
): Promise<PlaceContextResult> {
  const isCurrent = () => activeAccountUid() === uid && getFirebase()?.auth?.currentUser?.uid === uid;
  if (!isCurrent()) return { outcome: 'account-changed' };
  const d = db(); if (!d) return { outcome: 'unavailable' };
  const safe = normaliseSiteCountryContext(context);
  const base = safe?.base;
  if (!safe || !base) return { outcome: 'unbound' };
  const ref = doc(d, COLL, uid, 'data', 'places');
  let outcome: PlaceContextOutcome = 'unavailable';
  let authoritative: SiteCountryContext | undefined;
  try {
    await runTransaction(d, async (tx) => {
      authoritative = undefined;
      const snap = await tx.get(ref);
      if (!isCurrent()) { outcome = 'account-changed'; return; }
      const data = snap.exists() ? snap.data() : {};
      const remote: SavedPlace[] = Array.isArray(data.places) ? data.places : [];
      const deleted: Tombstones = data.deleted && typeof data.deleted === 'object' ? data.deleted : {};
      const id = base.placeId;
      const row = remote.find((p) => p?.id === id);
      const tomb = timestampOrZero(deleted[id]);
      if (!row) { outcome = tomb ? 'deleted' : 'missing-remote'; return; }
      if (tomb > placeRevision(row)) { outcome = 'deleted'; return; }
      const remoteRevision = placeRevision(row);
      if (remoteRevision < base.revision) { outcome = 'remote-behind'; return; }
      if (remoteRevision > base.revision || row.savedAt !== base.savedAt) { outcome = 'base-changed'; return; }
      if (coordinateSiteIdForPlace(row) !== safe.siteId) { outcome = 'site-mismatch'; return; }
      const existing = boundSiteContext(row);
      const winner = pickSiteContext(existing, safe);
      if (existing && winner && sameSiteContext(existing, safe)) { outcome = 'unchanged'; return; }
      if (winner !== safe) { outcome = 'superseded'; authoritative = existing ?? undefined; return; }
      outcome = 'applied';
      tx.set(ref, {
        places: remote.map((p) => (p?.id === id ? { ...p, siteCountryContext: safe } : p)),
        deleted, updatedAt: serverTimestamp(),
      });
    });
    return { outcome, authoritative };
  } catch (e) {
    console.error('[sync] upsertPlaceContext', e);
    return { outcome: 'unavailable' };
  }
}

// `deletedAtMs` is the ORIGINAL local delete timestamp (from lib/saved-places.ts's deletePlace(),
// the same instant it synchronously recorded via addTombstone()) — not sampled fresh here. See
// isDeleteStale()'s comment above for why: this transaction can retry/land long after the tap.
export async function removePlace(uid: string, id: string, deletedAtMs: number = Date.now()): Promise<void> {
  const d = db(); if (!d) return;
  const ref = doc(d, COLL, uid, 'data', 'places');
  try {
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? snap.data() : {};
      const remote: SavedPlace[] = data.places ?? [];
      const remoteItem = remote.find((p) => p.id === id);
      if (isDeleteStale(remoteItem ? placeTs(remoteItem) : undefined, deletedAtMs)) {
        return; // remote item was edited (elsewhere) after this device's delete — newest-wins, no-op
      }
      const deleted: Tombstones = pruneTombstones({ ...(data.deleted ?? {}), [id]: deletedAtMs }, Date.now());
      tx.set(ref, { places: remote.filter((p) => p.id !== id), deleted, updatedAt: serverTimestamp() });
    });
  } catch (e) { console.error('[sync] removePlace', e); }
}

export async function upsertSurvey(uid: string, survey: SurveyLike): Promise<void> {
  const d = db(); if (!d) return;
  const ref = doc(d, COLL, uid, 'data', 'surveys');
  try {
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(ref);
      const surveys: SurveyMap = (snap.exists() ? snap.data().surveys : {}) ?? {};
      surveys[survey.siteId ?? survey.placeId] = survey;
      tx.set(ref, { surveys, updatedAt: serverTimestamp() });
    });
  } catch (e) { console.error('[sync] upsertSurvey', e); }
}

// Push the whole design-studio blob (a JSON string of {siteId: state}) and merge per-site
// with whatever is in the cloud. Resolves uid itself so the map-sync shim can call it plainly.
export async function upsertDesignStudio(rawJson: string): Promise<void> {
  const d = db(); if (!d) return;
  const uid = getFirebase()?.auth?.currentUser?.uid;
  if (!uid) return;
  const ref = doc(d, COLL, uid, 'data', 'design');
  try {
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(ref);
      const remote = parseDesign(snap.exists() ? snap.data().designJson : '{}');
      const merged = mergeDesign(remote, parseDesign(rawJson));
      tx.set(ref, { designJson: JSON.stringify(merged), updatedAt: serverTimestamp() });
    });
  } catch (e) { console.error('[sync] upsertDesignStudio', e); }
}

export async function upsertWaterPoint(uid: string, pt: WaterPoint): Promise<void> {
  const d = db(); if (!d) return;
  const ref = doc(d, COLL, uid, 'data', 'water');
  try {
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? snap.data() : {};
      const remote: WaterPoint[] = data.points ?? [];
      const deleted: Tombstones = { ...(data.deleted ?? {}) };
      const tomb = timestampOrZero(deleted[pt.id]);
      const ts = waterTs(pt);
      if (tomb > ts) {
        // A newer deletion outranks this edit — keep the item deleted, drop the upsert.
        tx.set(ref, { points: remote.filter((p) => p.id !== pt.id), deleted, updatedAt: serverTimestamp() });
      } else {
        delete deleted[pt.id]; // edit is newer (or no tombstone) → re-create, clear tombstone
        tx.set(ref, { points: [pt, ...remote.filter((p) => p.id !== pt.id)], deleted, updatedAt: serverTimestamp() });
      }
    });
  } catch (e) { console.error('[sync] upsertWaterPoint', e); }
}

// `deletedAtMs` is the ORIGINAL local delete timestamp (from lib/water-points.ts's
// deleteWaterPoint()) — see removePlace()/isDeleteStale()'s comments above for why.
export async function removeWaterPoint(uid: string, id: string, deletedAtMs: number = Date.now()): Promise<void> {
  const d = db(); if (!d) return;
  const ref = doc(d, COLL, uid, 'data', 'water');
  try {
    await runTransaction(d, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists() ? snap.data() : {};
      const remote: WaterPoint[] = data.points ?? [];
      const remoteItem = remote.find((p) => p.id === id);
      if (isDeleteStale(remoteItem ? waterTs(remoteItem) : undefined, deletedAtMs)) {
        return; // remote item was edited (elsewhere) after this device's delete — newest-wins, no-op
      }
      const deleted: Tombstones = pruneTombstones({ ...(data.deleted ?? {}), [id]: deletedAtMs }, Date.now());
      tx.set(ref, { points: remote.filter((p) => p.id !== id), deleted, updatedAt: serverTimestamp() });
    });
  } catch (e) { console.error('[sync] removeWaterPoint', e); }
}

// ── Shape sync v2 transport ──────────────────────────────────────────────────────────────
// One optimistic transaction per flush against user_map_data/{uid}/data/shapes_v2. `step` is the
// pure controller step (read latest state → applyOps → serialize); runTransaction may call it again
// on contention, which re-applies the queued OPS to the newer state — never a stale snapshot.
// No write is attempted in sample mode (db() is null) or after the Firebase user changed.
// Pass 2: with opts.island the v1 island is read in the SAME transaction, and deleted in it only
// when the pure step decided so (protocol decideIslandDrain) — never by a separate write.
export function createShapeSyncTransport(uid: string): ShapeTransport {
  return {
    async transact<R>(step: (current: unknown, island?: IslandRead) => TransactStep<R>, opts?: { island?: boolean }): Promise<R> {
      const d = db();
      if (!d) throw new Error('shape sync unavailable');
      if (getFirebase()?.auth?.currentUser?.uid !== uid) throw new Error('shape sync account changed');
      const ref = doc(d, COLL, uid, 'data', SHAPES_V2_DOC);
      const islandRef = doc(d, COLL, uid, 'data', 'shapes');
      let produced = false;
      let result: R | undefined;
      await runTransaction(d, async (tx) => {
        produced = false;
        result = undefined;
        const snap = await tx.get(ref);
        let island: IslandRead | undefined;
        if (opts?.island) {
          const islandSnap = await tx.get(islandRef);
          const data = islandSnap.exists() ? islandSnap.data() : undefined;
          island = { exists: islandSnap.exists(), shapesJson: data?.shapesJson, version: timestampMillis(data?.updatedAt) };
        }
        const out = step(snap.exists() ? snap.data() : null, island);
        result = out.result;
        produced = true;
        if (out.write) tx.set(ref, { ...out.write, updatedAt: serverTimestamp() });
        if (out.deleteIsland && island?.exists) tx.delete(islandRef);
      });
      if (!produced) throw new Error('shape sync transaction produced no result');
      return result as R;
    },
  };
}

/**
 * @deprecated UNSAFE — v1 whole-collection blind write; the confirmed data-loss defect
 * (docs/SHAPE-SYNC-ANALYSIS-2026-08-10.md). Map.tsx no longer calls it under shape sync v2.
 * Body intentionally unchanged: tests/shape-sync-loss.test.ts exercises it as the OLD-SOURCE red
 * control. Delete only after `git grep pushShapes` shows no caller and the coordinator re-points
 * that TODO test (see docs/shape-sync-v2/GATES.md, gate G7).
 */
// Shapes: this browser's draw collection is the source of truth. Plain full-collection
// write (offline-friendly, fire-and-forget). Stored as a JSON string — GeoJSON coordinates
// are nested arrays, which Firestore rejects as a native value. The realtime listener keeps
// every open browser's localStorage current, so a push here already includes other devices'.
export async function pushShapes(uid: string, fc: ShapeFC): Promise<void> {
  const d = db(); if (!d) return;
  const ref = doc(d, COLL, uid, 'data', 'shapes');
  try {
    await setDoc(ref, { shapesJson: JSON.stringify(fc), updatedAt: serverTimestamp() });
  } catch (e) { console.error('[sync] pushShapes', e); }
}

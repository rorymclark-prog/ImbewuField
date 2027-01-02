import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

// The real sync code against an in-memory Firestore: one phone that was switched off while a garden
// was deleted from an assistant, and what it does to the cloud when it comes back.
type Stored = Record<string, unknown>;
const uid = 'farmer';
const cloud = { docs: new Map<string, Stored>(), listeners: new Map<string, (snap: unknown) => void>() };
Object.assign(globalThis, { __deletedSitesCloud: cloud });
const moduleUrl = (source: string) => `data:text/javascript,${encodeURIComponent(source)}`;
const firestore = moduleUrl(`
const state = globalThis.__deletedSitesCloud;
export const doc = (_db, ...parts) => parts.join('/');
const snapshot = ref => ({ exists: () => state.docs.has(ref), data: () => structuredClone(state.docs.get(ref)), metadata: { hasPendingWrites: false } });
export const getDoc = async ref => snapshot(ref);
export const setDoc = async (ref, data) => { state.docs.set(ref, structuredClone(data)); };
export const runTransaction = async (_db, update) => update({ get: async ref => snapshot(ref), set: (ref, data) => { state.docs.set(ref, structuredClone(data)); } });
export const onSnapshot = (ref, next) => { state.listeners.set(ref, () => next(snapshot(ref))); return () => state.listeners.delete(ref); };
export const serverTimestamp = () => 'SERVER_TIMESTAMP';
`);
const firebase = moduleUrl(`
export const isBackendConfigured = true;
export const getFirebase = () => ({ db: {}, auth: { currentUser: { uid: '${uid}' } } });
`);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'firebase/firestore') return { url: firestore, shortCircuit: true };
    if (/(^|\/)firebase\/init$/.test(specifier)) return { url: firebase, shortCircuit: true };
    return next(specifier, context);
  },
});
class MemoryStorage {
  rows = new Map<string, string>();
  get length() { return this.rows.size; }
  key(index: number) { return [...this.rows.keys()][index] ?? null; }
  getItem(key: string) { return this.rows.get(key) ?? null; }
  setItem(key: string, value: string) { this.rows.set(key, String(value)); }
  removeItem(key: string) { this.rows.delete(key); }
  clear() { this.rows.clear(); }
}
const localStorage = new MemoryStorage(), sessionStorage = new MemoryStorage();
const events: unknown[] = [];
for (const [name, value] of Object.entries({ localStorage, sessionStorage,
  window: { localStorage, sessionStorage, dispatchEvent: (event: unknown) => { events.push(event); return true; } } }))
  Object.defineProperty(globalThis, name, { configurable: true, value });
if (typeof globalThis.CustomEvent === 'undefined') Object.defineProperty(globalThis, 'CustomEvent', { configurable: true,
  value: class extends Event { detail: unknown; constructor(type: string, init?: { detail?: unknown }) { super(type); this.detail = init?.detail; } } });

const { subscribeUserMapData } = await import('../lib/user-sync.ts');
const { reconcileDesignCanvas, pushDesignCanvas, subscribeDesignCanvasLive } = await import('../lib/design-canvas-sync.ts');
const { applyRemoteCanvasState, loadCanvasState } = await import('../lib/design-canvas.ts');
const { accountLocalStorageKey, bindMountedAccountLocalStorageUid } = await import('../lib/account-local-storage.ts');
const { readDeletedSites } = await import('../lib/deleted-sites.ts');
hooks.deregister();

const siteId = 'site:-28.12345,30.12345', otherSite = 'site:-28.54321,30.54321';
const deletedAt = Date.parse('2026-03-01T00:00:00.000Z');
const at = (name: string) => `user_map_data/${uid}/data/${name}`;
const drawing = (id: string, updatedAt: string, rev = 900) => ({
  siteId: id, rev, updatedAt, step: 'base' as const, zones: [], lines: [],
  frame: { centerLng: 30, centerLat: -28, zoom: 18, imgW: 960, imgH: 640, mPerPx: 0.4 },
  items: [{ id: 'tank', defId: 'jojo_2500', x: 0.2, y: 0.3 }],
});
const old = '2026-02-01T00:00:00.000Z', later = '2026-04-01T00:00:00.000Z';
const canvas = () => JSON.parse(String(cloud.docs.get(at('design_canvas'))?.designCanvasJson ?? '{}'));
const survey = (key: string) => accountLocalStorageKey('imbewu_site_survey_' + key, uid);

beforeEach(() => {
  localStorage.clear(); events.length = 0; cloud.docs.clear(); cloud.listeners.clear();
  bindMountedAccountLocalStorageUid(uid);
  cloud.docs.set(at('deleted_sites'), { sites: { [siteId]: deletedAt, 'old-place': deletedAt } });
  cloud.docs.set(at('design_canvas'), { designCanvasJson: JSON.stringify({ [otherSite]: drawing(otherSite, old) }) });
});

test('opening Studio on an old phone forgets the deleted drawing instead of uploading it', async () => {
  applyRemoteCanvasState(drawing(siteId, old), uid);
  assert.ok(loadCanvasState(siteId, uid));
  events.length = 0;
  assert.equal(await reconcileDesignCanvas(siteId), null);
  assert.equal(loadCanvasState(siteId, uid), null);
  assert.deepEqual(Object.keys(canvas()), [otherSite]);
  assert.deepEqual((events.at(-1) as CustomEvent).detail, { removedSiteId: siteId }, 'an open Studio is told to drop it too');
});

test('a late save from before the deletion is not accepted, and an old upload is cleaned out', async () => {
  await pushDesignCanvas(drawing(siteId, old));
  assert.deepEqual(Object.keys(canvas()), [otherSite]);
  cloud.docs.set(at('design_canvas'), { designCanvasJson: JSON.stringify({ [siteId]: drawing(siteId, old), [otherSite]: drawing(otherSite, old) }) });
  assert.equal(await reconcileDesignCanvas(siteId), null);
  assert.deepEqual(canvas(), { [otherSite]: drawing(otherSite, old) });
});

test('a new drawing started at the same pin after the deletion is kept', async () => {
  await pushDesignCanvas(drawing(siteId, later, 1));
  assert.equal(canvas()[siteId].updatedAt, later);
  assert.equal((await reconcileDesignCanvas(siteId))?.updatedAt, later);
});

test('an open Studio hears about the deletion', () => {
  cloud.docs.delete(at('deleted_sites'));
  applyRemoteCanvasState(drawing(siteId, old), uid);
  const stop = subscribeDesignCanvasLive(siteId);
  cloud.docs.set(at('deleted_sites'), { sites: { [siteId]: deletedAt } });
  cloud.listeners.get(at('deleted_sites'))?.({});
  assert.equal(loadCanvasState(siteId, uid), null);
  stop();
  assert.equal(cloud.listeners.size, 0);
});

test('surveys and older drawings for a deleted garden do not come back, and the rest still sync', async () => {
  const answers = {
    [siteId]: { siteId, placeId: 'new-key', updatedAt: Date.parse(old) },
    'old-place': { placeId: 'old-place', savedAt: old },
    [otherSite]: { siteId: otherSite, placeId: 'two', updatedAt: Date.parse(old) },
  };
  for (const [key, value] of Object.entries(answers)) localStorage.setItem(survey(key), JSON.stringify(value));
  cloud.docs.set(at('surveys'), { surveys: { [siteId]: answers[siteId] } });
  cloud.docs.set(at('design'), { designJson: JSON.stringify({ [siteId]: { siteId, updatedAt: old }, [otherSite]: { siteId: otherSite, updatedAt: old } }) });
  let stop = () => {};
  await new Promise<void>(done => { stop = subscribeUserMapData(uid, { onMergeDone: () => done() } as Parameters<typeof subscribeUserMapData>[1]); });
  stop();
  assert.deepEqual(cloud.docs.get(at('surveys'))?.surveys, { [otherSite]: answers[otherSite] });
  assert.deepEqual([siteId, 'old-place', otherSite].map(key => localStorage.getItem(survey(key)) !== null), [false, false, true]);
  assert.deepEqual(Object.keys(JSON.parse(String(cloud.docs.get(at('design'))?.designJson))), [otherSite]);
});

test('a damaged deletion list deletes nothing', () => {
  for (const value of [null, undefined, [], { sites: null }, { sites: [1] }, { sites: { a: 'x', b: NaN, c: -1 } }])
    assert.deepEqual(readDeletedSites(value), {});
});

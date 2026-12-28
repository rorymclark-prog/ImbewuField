import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { initialiseCropPlanFixture, releaseCropPlanFixture, replaceCanonicalCropPlanFixtureRaw } from './crop-plan-storage-fixture.ts';

const auth = { currentUser: null as { uid: string } | null };
Object.assign(globalThis, { __cropShareAuth: auth });
const fakeFirebase = `data:text/javascript,${encodeURIComponent(`
  export const getFirebase = () => ({ auth: globalThis.__cropShareAuth });
  export const isBackendConfigured = () => true;
`)}`;
const firebaseUrl = new URL('../lib/firebase/init.ts', import.meta.url).href;
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  const resolved = nextResolve(specifier, context);
  return resolved.url === firebaseUrl ? { url: fakeFirebase, shortCircuit: true } : resolved;
} });
const { buildAssistantCropSnapshot, captureAssistantCropSnapshot } = await import('../lib/assistant-crop-snapshot.ts');
const { activeAccountLocalStorageKey, accountLocalStorageKey, bindMountedAccountLocalStorageUid } = await import('../lib/account-local-storage.ts');
const { bedsFromDesignCanvas } = await import('../lib/design-beds-bridge.ts');
const { normaliseCanvasState } = await import('../lib/design-canvas.ts');
const { cropPlanWriteToken, buildFoodAvailability } = await import('../lib/crop-plan.ts');
const { resolvePlanningSupport } = await import('../lib/international/planning-policy.ts');
const { buildBuyingSchedule } = await import('../lib/crop-export-schedule.ts');
import type { PlanBed, Planting } from '../lib/crop-plan.ts';

const beds: PlanBed[] = [{ id: 'secret-bed-id', label: 'East bed', areaM2: 8 }];
const selected: Planting = { id: 'secret-planting-id', bedId: beds[0].id, cropKey: 'carrots', sowMonth: 1 };
const foreign: Planting = { id: 'foreign-planting-id', bedId: 'private-other-farm', cropKey: 'beetroot', sowMonth: 10 };
const now = new Date(2026, 11, 5);
const base = { plantings: [selected, foreign], beds, otherBedIds: new Set<string>(), now,
  calendar: 'Grower-chosen calendar', allowSchedule: true };

function table(snapshot: ReturnType<typeof buildAssistantCropSnapshot>, title: string) {
  return snapshot?.sections.find(s => s.title === title)?.rows;
}

test('crop copies contain one garden with dated tasks, shopping units and food from the existing planner', () => {
  const before = JSON.stringify(base);
  const copy = buildAssistantCropSnapshot(base);
  assert.ok(copy);
  assert.deepEqual(table(copy, 'Plan context'), [['Snapshot date', '2026-12-05'], ['Sowing calendar', 'Grower-chosen calendar']]);
  assert.deepEqual(table(copy, 'Beds and plots'), [['East bed', 'Bed', 8]]);
  assert.deepEqual(table(copy, 'Saved plantings'), [['East bed', 'Carrots', 'January', 100, 'Planned recurring crop']]);
  assert.ok(table(copy, 'Planned work')?.some(([month, , crop]) => month === 'January 2027' && crop === 'Carrots'));
  const buying = buildBuyingSchedule([selected], beds, 12)[0].items[0];
  assert.deepEqual(table(copy, 'Seed and planting materials'), [
    ['January 2027', buying.cropName, 'East bed', buying.unit, null, null, 'Check packet sowing rate'],
  ]);
  const planned = buildFoodAvailability([selected], beds, 12, 12);
  assert.equal(table(copy, 'Bed crop availability')?.filter(([, , crop]) => crop === 'Carrots').length,
    planned.filter(month => month.some(item => item.name === 'Carrots')).length);
  assert.doesNotMatch(JSON.stringify(copy), /secret-|foreign-|private-other|beetroot/i);
  assert.equal(JSON.stringify(base), before);
});

test('own-basis markers remain held without sending their source, and unsupported plans stay recorded-only', () => {
  const marked = { ...selected, growerCycle: { privateNotes: 'do not share', harvest: 4999 } };
  const copy = buildAssistantCropSnapshot({ ...base, plantings: [marked] });
  assert.deepEqual(table(copy, 'Saved plantings'), [['East bed', null, null, null, 'Grower cycle needs review in Crop Planner']]);
  assert.equal(table(copy, 'Planned work'), undefined);
  assert.equal(table(copy, 'Bed crop availability'), undefined);
  assert.doesNotMatch(JSON.stringify(copy), /privateNotes|do not share|4999/);
  const unsupported = buildAssistantCropSnapshot({ ...base, calendar: null, allowSchedule: false });
  assert.equal(table(unsupported, 'Seed and planting materials'), undefined);
  assert.equal(table(unsupported, 'Saved plantings')?.length, 1);
});

test('an unconfirmed one-time sowing stays visible without generating work or food', () => {
  const copy = buildAssistantCropSnapshot({ ...base, plantings: [{ ...selected, once: '2026-01', awaitingSowingConfirmation: true }] });
  assert.deepEqual(table(copy, 'Saved plantings'), [['East bed', 'Carrots', '2026-01', 100, 'Awaiting sowing confirmation']]);
  assert.deepEqual(table(copy, 'Planned work'), []);
  assert.equal(table(copy, 'Bed crop availability')?.filter(([, , crop]) => crop !== null).length, 0);
});

test('ambiguous and oversized copies are refused instead of choosing one row or silently truncating', () => {
  assert.equal(buildAssistantCropSnapshot({ ...base, otherBedIds: new Set([beds[0].id]) }), null);
  assert.equal(buildAssistantCropSnapshot({ ...base, beds: [...beds, ...beds] }), null);
  assert.equal(buildAssistantCropSnapshot({ ...base, plantings: [selected, { ...foreign, id: selected.id }] }), null);
  assert.equal(buildAssistantCropSnapshot({ ...base, beds: [{ ...beds[0], label: 'x'.repeat(161) }] }), null);
  assert.equal(buildAssistantCropSnapshot({ ...base, beds: Array.from({ length: 250 }, (_, i) => ({ id: `m${i}`, label: `Bed ${i}`, areaM2: 2 })) }), null);
});

class StorageFixture {
  getItem(key: string) { return (this as unknown as Record<string, string>)[key] ?? null; }
  setItem(key: string, value: string) { Object.defineProperty(this, key, { configurable: true, enumerable: true, value, writable: true }); }
  removeItem(key: string) { Reflect.deleteProperty(this, key); }
}

test('capture rechecks the signed-in owner, admitted browser copy, exact place and foreign Studio designs', async () => {
  const siteId = 'site:-29.80000,30.95000';
  const owner = 'synthetic-owner';
  const localStorage = new StorageFixture(), sessionStorage = new StorageFixture();
  const window = Object.assign(new EventTarget(), { localStorage, sessionStorage });
  Object.assign(globalThis, { window, localStorage, sessionStorage });
  auth.currentUser = { uid: owner };
  bindMountedAccountLocalStorageUid(owner);
  try {
    await initialiseCropPlanFixture();
    const place = { id: 'fictional-place', name: 'Fictional garden', lat: -29.8, lon: 30.95, biome: '', elevation: null,
      savedAt: '2026-01-02T03:04:05.000Z' };
    const placeKey = activeAccountLocalStorageKey('permamap_saved_places');
    localStorage.setItem(placeKey, JSON.stringify([place]));
    const design = { siteId, step: 'base', updatedAt: place.savedAt,
      frame: { centerLat: -29.8, centerLng: 30.95, zoom: 18, imgW: 960, imgH: 640, mPerPx: 0.1 },
      items: [{ id: selected.bedId, defId: 'veg_bed', x: 0.2, y: 0.3, label: 'East bed', wM: 2, hM: 4 }], lines: [], zones: [] };
    const key = activeAccountLocalStorageKey(`imbewu_design_canvas_${siteId}`);
    localStorage.setItem(key, JSON.stringify(design));
    replaceCanonicalCropPlanFixtureRaw(JSON.stringify({ version: 1, updatedAt: Date.now(), plantings: [selected, foreign] }));
    const token = cropPlanWriteToken();
    assert.ok(token);
    const date = new Date();
    const capture = { owner, siteId, placeId: place.id, siteName: place.name, planToken: token,
      renderedBeds: bedsFromDesignCanvas(normaliseCanvasState(design, siteId)), otherDesignBedIds: [],
      startMonth: date.getMonth() + 1, startYear: date.getFullYear(), calendar: null, allowSchedule: true,
      planningFingerprint: resolvePlanningSupport({ places: [place], siteId }).fingerprint, isCurrent: () => true };
    const initial = JSON.stringify(Object.entries(localStorage));
    const result = captureAssistantCropSnapshot(capture);
    assert.equal(table(result, 'Saved plantings')?.length, 1);
    assert.equal(table(result, 'Planned work'), undefined);
    assert.equal(JSON.stringify(Object.entries(localStorage)), initial, 'a capture must read without saving');
    assert.equal(captureAssistantCropSnapshot({ ...capture, isCurrent: () => false }), null);
    assert.equal(captureAssistantCropSnapshot({ ...capture, placeId: 'old-place' }), null);
    assert.equal(captureAssistantCropSnapshot({ ...capture, planToken: 'stale-receipt' }), null);
    assert.equal(captureAssistantCropSnapshot({ ...capture, renderedBeds: [] }), null);
    auth.currentUser = { uid: 'another-account' };
    assert.equal(captureAssistantCropSnapshot(capture), null);
    auth.currentUser = { uid: owner };
    sessionStorage.setItem('imbewu_sample_mode', '1');
    assert.equal(captureAssistantCropSnapshot(capture), null);
    sessionStorage.removeItem('imbewu_sample_mode');
    localStorage.setItem(placeKey, JSON.stringify([place, { ...place, id: 'duplicate-pin' }]));
    assert.equal(captureAssistantCropSnapshot(capture), null);
    localStorage.setItem(placeKey, JSON.stringify([place]));
    const foreignSite = 'site:-30.00000,31.00000';
    const foreignKey = `imbewu_design_canvas_${foreignSite}`;
    const copiedDesign = JSON.stringify({ ...design, siteId: foreignSite });
    localStorage.setItem(accountLocalStorageKey(foreignKey, 'another-account'), copiedDesign);
    assert.ok(captureAssistantCropSnapshot(capture), 'another account’s canvas is outside the search');
    localStorage.setItem(accountLocalStorageKey(foreignKey, owner), copiedDesign);
    assert.equal(captureAssistantCropSnapshot(capture), null, 'a second owned canvas with that bed ID is ambiguous');
    localStorage.removeItem(accountLocalStorageKey(foreignKey, owner));
    localStorage.setItem(key, JSON.stringify({ ...design, items: [...design.items, ...design.items] }));
    assert.equal(captureAssistantCropSnapshot(capture), null, 'display deduplication cannot admit a duplicate raw ID');
  } finally {
    bindMountedAccountLocalStorageUid(null);
    auth.currentUser = null;
    releaseCropPlanFixture();
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'localStorage');
    Reflect.deleteProperty(globalThis, 'sessionStorage');
    hooks.deregister();
  }
});

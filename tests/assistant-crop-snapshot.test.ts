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
const { buildBuyingSchedule, buildNurseryForecast } = await import('../lib/crop-export-schedule.ts');
const { buildProductionProjection } = await import('../lib/production-projection.ts');
const { buildAssistantHandoverSnapshot, captureAssistantHandoverSnapshot } = await import('../lib/assistant-handover-snapshot.ts');
import type { HarvestTarget, PlanBed, Planting } from '../lib/crop-plan.ts';
import type { CheckedFulfilmentSource } from '../lib/international/buyer-fulfilment.ts';
import type { DailyGardenPlan } from '../lib/international/daily-garden-handover.ts';
import type { GardenHarvestDay, GardenReportRead } from '../lib/international/projects/garden-report-source.ts';
import type { NurserySettings } from '../lib/nursery-settings.ts';
import type { DatedProductionRecord, PreservedFoodRecord } from '../lib/production-records.ts';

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

const garden = 'site:-30.00000,31.00000';
const differentGarden = 'site:-30.50000,31.00000';
const savedProduce: DatedProductionRecord = {
  id: 'secret-produce-id', siteId: garden, sourceIconKey: 'crop:carrots', label: 'Private contact in produce label',
  date: { year: 2026, month: 11 }, quantity: 0, unit: 'kg', status: 'actual', provenance: 'farm-record',
  pricePerUnit: 999, note: 'Private produce notes and contact details',
};
const savedStock: PreservedFoodRecord = {
  id: 'secret-stock-id', siteId: garden, sourceIconKey: 'crop:carrots', label: 'Private contact in stock label',
  method: 'frozen', dates: [{ year: 2026, month: 11 }, { year: 2026, month: 12 }], provenance: 'farm-record',
  note: 'Private stock note', quantities: [{ year: 2026, month: 11, kg: 0 }],
};
const nursery: NurserySettings = {
  version: 1,
  spaces: [{ id: 'secret-bench-id', siteId: garden, name: 'Private bench label', usableM2: 8 }],
  containers: [{ id: 'secret-tray-id', siteId: garden, name: 'Private tray label', cells: 100, owned: 4, widthCm: 21, lengthCm: 21 }],
  profiles: [{ id: 'secret-recipe-id', siteId: garden, cropKey: 'cabbage', model: 'seed-cell', containerId: 'secret-tray-id',
    spaceId: 'secret-bench-id', germinationPercent: 80, nurserySurvivalPercent: 90 }],
};
const extraBook = {
  nursery,
  productionRecords: [savedProduce,
    { ...savedProduce, id: 'unassigned', siteId: undefined, quantity: 771 },
    { ...savedProduce, id: 'other', siteId: differentGarden, quantity: 772 },
    { ...savedProduce, id: 'padded-site', siteId: ` ${garden}`, quantity: 773 },
    { ...savedProduce, id: 'demo', date: { year: 2026, month: 9 }, provenance: 'fictional-example' as const, quantity: 774 },
    { ...savedProduce, id: 'unknown-product', date: { year: 2026, month: 10 }, sourceIconKey: 'crop:unknown-key', quantity: 775 },
    { ...savedProduce, id: 'estimate', status: 'expected' as const, quantity: 7 },
  ],
  preservedProducts: [savedStock,
    { ...savedStock, id: 'unassigned-stock', siteId: undefined, method: 'dried' as const },
    { ...savedStock, id: 'foreign-stock', siteId: differentGarden, method: 'fermented' as const },
    { ...savedStock, id: 'sample-stock', provenance: 'fictional-example' as const, method: 'processed' as const },
  ],
};
const extraBasis = { includeTrees: false, trees: [], choices: {} };
const buyerTarget: HarvestTarget = {
  id: 'secret-buyer-target', siteId: garden, cropKey: 'carrots', outlet: 'Private buyer and contact',
  timing: 'date-window', window: { start: '2026-12-07', endExclusive: '2026-12-17' },
  weeklyQuantity: 4, unit: 'crates',
  weeklyPlan: [
    { start: '2026-12-07', endExclusive: '2026-12-14', unit: 'crates', quantity: 0 },
    { start: '2026-12-14', endExclusive: '2026-12-17', unit: 'crates', quantity: 2 },
  ],
  fulfilment: [{ kind: 'delivery', sourceId: 'secret-delivery-id', sourceFingerprint: 'a'.repeat(64),
    start: '2026-12-07', endExclusive: '2026-12-14', on: '2026-12-09', unit: 'crates', quantity: 999 }],
};

test('one opt-in copy can include all four extra tables using the app nursery and production engines', () => {
  const cabbage = { ...selected, cropKey: 'cabbage' };
  const snapshots = { ...base, plantings: [cabbage, foreign] };
  const copy = buildAssistantCropSnapshot({ ...snapshots, extras: { siteId: garden,
    selected: ['nursery', 'produce', 'stock', 'projection'], book: extraBook, projection: extraBasis } });
  assert.ok(copy);
  assert.equal(copy.sections.length, 10);
  const batch = buildNurseryForecast([cabbage], beds, garden, nursery, { year: 2026, month: 12 }).cohorts[0];
  assert.ok(batch.seeds && batch.trays);
  assert.deepEqual(table(copy, 'Nursery batch forecast')?.[0].slice(0, 8), [
    batch.cropName, batch.sowMonth, batch.fieldMonth, 'Planned sowing', ...batch.seeds, ...batch.trays,
  ]);
  const predicted = buildProductionProjection({ plantings: [cabbage], beds, trees: [], choices: {}, now }).years;
  assert.deepEqual(table(copy, 'Production projection')?.map(row => row.slice(0, 2)), predicted.map(year => [year.label, year.vegetableKg]));
  assert.deepEqual(table(copy, 'Monthly produce records'), [
    ['November 2026', 'Carrots', 0, 'kg', 'Recorded actual'], ['November 2026', 'Carrots', 7, 'kg', 'Grower estimate'],
  ]);
  assert.deepEqual(table(copy, 'Preserved food stock'), [
    ['November 2026', 'Carrots', 'frozen', 0], ['December 2026', 'Carrots', 'frozen', null],
  ]);
  assert.doesNotMatch(JSON.stringify(copy), /Private|secret-|unknown-key|999|77[1-5]|beetroot|site:-30/i);
  const unselected = buildAssistantCropSnapshot({ ...snapshots, extras: { siteId: garden, selected: [], book: extraBook } });
  assert.deepEqual(unselected, buildAssistantCropSnapshot(snapshots));
});

test('assigned records can be shared without beds or catalogue support and cannot approve a forecast', () => {
  const held = { ...base, beds: [], allowSchedule: false, calendar: null };
  const records = buildAssistantCropSnapshot({ ...held,
    extras: { siteId: garden, selected: ['produce', 'stock'], book: extraBook } });
  assert.equal(table(records, 'Monthly produce records')?.length, 2);
  assert.equal(table(records, 'Preserved food stock')?.length, 2);
  assert.equal(table(records, 'Planned work'), undefined);
  assert.equal(buildAssistantCropSnapshot({ ...held,
    extras: { siteId: garden, selected: ['nursery'], book: extraBook } }), null);
  assert.equal(buildAssistantCropSnapshot({ ...held,
    extras: { siteId: garden, selected: ['projection'], book: extraBook, projection: extraBasis } }), null);
  assert.equal(buildAssistantCropSnapshot({ ...base,
    extras: { siteId: garden, selected: ['stock', 'stock'], book: extraBook } }), null);
  const excessive = Array.from({ length: 250 }, (_, index) => ({ ...savedStock, id: `row-${index}` }));
  assert.equal(buildAssistantCropSnapshot({ ...base, extras: {
    siteId: garden, selected: ['stock'], book: { preservedProducts: excessive },
  } }), null);
});

test('opt-in buyer planning preserves requests, units, known zero and shorter weeks without disclosing fulfilment or another garden', () => {
  const harvestTargets: HarvestTarget[] = [buyerTarget,
    { ...buyerTarget, id: 'secret-foreign-target', siteId: differentGarden, weeklyQuantity: 778 },
    { ...buyerTarget, id: 'secret-padded-target', siteId: ` ${garden}`, weeklyQuantity: 779 },
  ];
  const snapshots = { ...base, plantings: [{ ...selected, cropKey: 'cabbage' }, foreign] };
  const copy = buildAssistantCropSnapshot({ ...snapshots, extras: { siteId: garden,
    selected: ['nursery', 'produce', 'stock', 'projection', 'buyer'], book: { ...extraBook, harvestTargets }, projection: extraBasis } });
  assert.ok(copy);
  assert.equal(copy.sections.length, 11);
  assert.equal(copy.limits.length, 8);
  assert.ok(copy.limits.every(limit => limit.length <= 240));
  assert.deepEqual(table(copy, 'Buyer demand and plans'), [
    ['Carrots', '2026-12-07', '2026-12-14', 'crates', 4, 0, 4],
    ['Carrots', '2026-12-14', '2026-12-17', 'crates', null, 2, null],
  ]);
  assert.doesNotMatch(JSON.stringify(copy), /Private buyer|secret-|778|779|999|2026-12-09|a{64}/i);
  assert.equal(table(buildAssistantCropSnapshot({ ...base,
    extras: { siteId: garden, selected: [], book: { harvestTargets } } }), 'Buyer demand and plans'), undefined);
  assert.equal(buildAssistantCropSnapshot({ ...base,
    extras: { siteId: garden, selected: ['buyer'], book: { harvestTargets: [buyerTarget, { ...buyerTarget, siteId: differentGarden }] } } }), null);
  const wrongUnit = { ...buyerTarget, weeklyPlan: [{ start: '2026-12-07', endExclusive: '2026-12-14', unit: 'kg' as const, quantity: 3 }] };
  assert.equal(buildAssistantCropSnapshot({ ...base,
    extras: { siteId: garden, selected: ['buyer'], book: { harvestTargets: [wrongUnit] } } }), null);
});

const handoverDay = '2026-12-09';
const handoverPlan: DailyGardenPlan = { siteId: garden, beds: [{ ...beds[0], label: 'Private bed name' }],
  practice: false, incomplete: false, cycles: [{ siteId: garden, plantingId: 'secret-cycle', targetId: buyerTarget.id,
    bedId: beds[0].id, cropKey: 'carrots', basis: 'accepted', wholeCycleKg: 99,
    schedule: { fieldEntryDate: '2026-10-01', nurseryStartDate: null, firstHarvestDate: handoverDay,
      harvestEndExclusiveDate: '2026-12-16', fieldClearDate: '2026-12-20', nextFieldEntryDate: '2027-01-01' } }] };
const handoverHarvest: GardenHarvestDay = { incomplete: false, rows: [{ cropKey: 'carrots',
  record: { recordId: 'secret-linked-harvest', observedOn: handoverDay, recordedOn: '2026-12-10', quantity: 0, unit: 'crates' },
  link: { version: 1, scope: { kind: 'mapped-site', siteId: garden }, plantingId: 'secret-cycle',
    bedId: beds[0].id, eventKind: 'first-pick', plannedDate: handoverDay } }] };
const handoverSource: CheckedFulfilmentSource = { kind: 'harvest', id: 'secret-linked-harvest', canonicalId: 'secret-linked-harvest',
  fingerprint: 'b'.repeat(64), siteId: garden, cropKey: 'carrots', sourceOn: handoverDay, unit: 'crates', quantity: 0 };
const handoverBuyers = { targetSiteId: garden, allocationsComplete: true, targets: [{ ...buyerTarget,
  fulfilment: [...buyerTarget.fulfilment!, { kind: 'harvest-allocation', sourceId: handoverSource.id,
    sourceFingerprint: handoverSource.fingerprint, start: '2026-12-07', endExclusive: '2026-12-14',
    on: handoverDay, unit: 'crates', quantity: 0 }] },
  { ...buyerTarget, id: 'secret-other-order', siteId: differentGarden, weeklyQuantity: 19, fulfilment: [] }] };
const handoverEvidence = { plan: handoverPlan, day: handoverDay, checkedOn: '2026-12-11',
  harvest: handoverHarvest, buyers: handoverBuyers, harvestSources: [handoverSource] };

test('the actual daily projections produce one anonymous, checked garden copy and keep zeros distinct from unavailable records', () => {
  const copy = buildAssistantHandoverSnapshot(handoverEvidence);
  assert.ok(copy);
  assert.deepEqual(table(copy, 'Picking plan'), [['Carrots', 'Planned first pick']]);
  assert.deepEqual(table(copy, 'Linked harvest'), [['Carrots', 0, 'crates']]);
  assert.deepEqual(table(copy, 'Buyer request windows'), [[1, 'Carrots', '2026-12-07', '2026-12-14', 4, 'crates']]);
  assert.deepEqual(table(copy, 'Harvest allocations for this day'), [[1, 0, 'crates', 'Checked allocation']]);
  assert.doesNotMatch(JSON.stringify(copy), /Private|secret-|999|99|2026-12-10|site:-30|b{64}/i);
  const held = buildAssistantHandoverSnapshot({ ...handoverEvidence, harvest: null, harvestSources: null });
  assert.deepEqual(table(held, 'Linked harvest'), []);
  assert.deepEqual(table(held, 'Harvest allocations for this day'), [[1, null, 'crates', 'Needs review']]);
  assert.ok(table(held, 'Daily handover context')?.some(([field, value]) => field === 'Linked harvest' && value === 'Unavailable'));
  const partial = buildAssistantHandoverSnapshot({ ...handoverEvidence, harvest: { ...handoverHarvest, incomplete: true } });
  assert.ok(table(partial, 'Daily handover context')?.some(([field, value]) => field === 'Linked harvest' && value === 'Partial evidence'));
  assert.equal(buildAssistantHandoverSnapshot({ ...handoverEvidence, plan: { ...handoverPlan, practice: true } }), null);
  assert.equal(buildAssistantHandoverSnapshot({ ...handoverEvidence, day: '2026-12-10' }), null);
  assert.equal(buildAssistantHandoverSnapshot({ ...handoverEvidence, harvestSources: [{ ...handoverSource, siteId: differentGarden }] }), null);
  assert.equal(buildAssistantHandoverSnapshot({ ...handoverEvidence, buyers: { ...handoverBuyers, targetSiteId: differentGarden } }), null);
  assert.equal(buildAssistantHandoverSnapshot({ ...handoverEvidence,
    harvest: { ...handoverHarvest, rows: [handoverHarvest.rows[0], handoverHarvest.rows[0]] } }), null);
  const [ours, foreignOrder] = handoverBuyers.targets;
  const conflict = buildAssistantHandoverSnapshot({ ...handoverEvidence, buyers: { ...handoverBuyers,
    targets: [ours, { ...foreignOrder, fulfilment: ours.fulfilment }] } });
  assert.deepEqual(table(conflict, 'Harvest allocations for this day'), [[1, null, 'crates', 'Needs review']],
    'a second request outside this garden cannot quietly consume the same linked harvest');
});

test('sharing rereads the exact day and retires a capture on receipt drift or a changed view during an await', async () => {
  let live = true;
  let sourceReads = 0;
  let dayReads = 0;
  let latest: GardenHarvestDay | null = handoverHarvest;
  let changeViewOnSourceRead = false;
  const admitted: GardenReportRead = {
    records: { siteId: garden, siteLabel: 'Private place', sample: false, harvest: [], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => true, release: () => undefined,
    readLinkedHarvestDetail: async () => { throw Error('Sharing must not read individual details'); },
    readLinkedHarvestDay: async day => { assert.equal(day, handoverDay); dayReads++; return latest; },
    readLinkedHarvestSources: async () => {
      sourceReads++;
      if (changeViewOnSourceRead) live = false;
      return [handoverSource];
    },
  };
  const request = { ...handoverEvidence, report: admitted, isCurrent: () => live, checkPlan: async () => true };
  assert.ok(await captureAssistantHandoverSnapshot(request));
  latest = { ...handoverHarvest, incomplete: true };
  assert.equal(await captureAssistantHandoverSnapshot(request), null);
  latest = handoverHarvest;
  changeViewOnSourceRead = true;
  assert.equal(await captureAssistantHandoverSnapshot(request), null);
  assert.equal(sourceReads, 3);
  assert.equal(dayReads, 2);
  live = true;
  const otherReport = { ...admitted, records: { ...admitted.records, siteId: differentGarden } };
  assert.equal(await captureAssistantHandoverSnapshot({ ...request, report: otherReport }), null);
  assert.equal(await captureAssistantHandoverSnapshot({ ...request, checkPlan: async () => false }), null);
  assert.equal(sourceReads, 3);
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
    replaceCanonicalCropPlanFixtureRaw(JSON.stringify({ version: 1, updatedAt: Date.now(), plantings: [selected, foreign],
      productionRecords: [{ ...savedProduce, siteId }], harvestTargets: [{ ...buyerTarget, siteId }] }));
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
    assert.equal(table(result, 'Monthly produce records'), undefined);
    assert.equal(table(result, 'Buyer demand and plans'), undefined);
    assert.deepEqual(table(captureAssistantCropSnapshot({ ...capture, additionalSections: ['produce'] }), 'Monthly produce records'), [
      ['November 2026', 'Carrots', 0, 'kg', 'Recorded actual'],
    ]);
    assert.equal(table(captureAssistantCropSnapshot({ ...capture, additionalSections: ['buyer'] }), 'Buyer demand and plans')?.length, 2);
    assert.equal(captureAssistantCropSnapshot({ ...capture, planToken: 'stale-receipt', additionalSections: ['buyer'] }), null);
    assert.equal(captureAssistantCropSnapshot({ ...capture, additionalSections: ['projection'], projectionBasis: extraBasis }), null);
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

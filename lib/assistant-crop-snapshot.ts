import { accountLocalStorageKey, activeAccountUid } from './account-local-storage';
import { ANIMAL_ENTERPRISES, isFoodProduct, PRODUCT_LABEL } from './animal-enterprises';
import type { DeviceSnapshot } from './assistant-device-share';
import { cropByKey } from './crop-catalog';
import { buildBuyingSchedule, buildNurseryForecast, buildTaskMonths, groupTasksByAction, MONTH_NAMES, resolveMonthYear } from './crop-export-schedule';
import {
  buildFoodAvailability, cropPlanWriteAdmissionMatches, cropPlanWriteToken, loadCropPlanWithWriteAdmission, tasksForPlan,
  type CropPlanState, type PlanBed, type Planting,
} from './crop-plan';
import { bedsFromDesignCanvas, canvasSiteIdForPlace } from './design-beds-bridge';
import { normaliseCanvasState, readCanvasSourceReceipt } from './design-canvas';
import { readFacilitatorSourceReceipt } from './facilitator-design';
import { getFirebase } from './firebase/init';
import { readCompleteBuyerTargets } from './international/daily-garden-handover';
import { hasGrowerCycleMarker } from './international/grower-cycle';
import { weeklyProductionOrders } from './international/grower-weekly-production';
import { resolvePlanningSupport } from './international/planning-policy';
import { monthAxisSlots } from './month-axis';
import { sanitiseNurserySettings } from './nursery-settings';
import { isHouseholdFoodHarvest, loadTreeSeasonChoices, perennialHarvestFor, placedTreeGroups, type PlacedTreeGroup, type TreeSeasonChoices } from './perennial-harvest';
import { buildProductionProjection } from './production-projection';
import { preservedFoodRecordsForSite, productionRecordsForSite } from './production-records';
import { isSampleMode } from './sample-mode';
import { readPlacesForPhaseObservation } from './saved-places';
import { canonicalCoordinateSiteId } from './site-id';

type Section = DeviceSnapshot['sections'][number];
const MAX_ROWS = 250;
const MAX_SECTIONS = 12;
const MAX_SNAPSHOT_BYTES = 160 * 1024;
const MAX_CELL_LENGTH = 160;
const MONTHS_OF_FOOD = 12;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function boundedCell(value: Section['rows'][number][number]) {
  return value === null || (typeof value === 'string'
    ? value.length <= MAX_CELL_LENGTH && !CONTROL_CHARACTERS.test(value)
    : Number.isFinite(value));
}

function groupLabels(labels: readonly string[]) {
  const lines: string[] = [];
  for (const label of labels) {
    const last = lines.length - 1;
    const joined = last >= 0 ? `${lines[last]}, ${label}` : label;
    if (last >= 0 && joined.length <= MAX_CELL_LENGTH) lines[last] = joined;
    else lines.push(label);
  }
  return lines;
}

function datedMonth(month: number, year: number) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

function planningRows(plantings: Planting[], beds: PlanBed[], now: Date): Section[] {
  const month = now.getMonth() + 1, year = now.getFullYear();
  const tasks = buildTaskMonths(tasksForPlan(plantings, beds, month), month);
  const taskRows = tasks.flatMap(slot => {
    const date = datedMonth(slot.month, year + Math.floor((month - 1 + slot.monthsAway) / 12));
    return groupTasksByAction(slot.tasks).flatMap(group => group.crops.flatMap(crop =>
      groupLabels(crop.bedLabels).map(ground => [date, group.label, crop.cropName, ground])));
  });
  const purchases = buildBuyingSchedule(plantings, beds, month).flatMap(slot => slot.items.flatMap(item => {
    const limits = {
      'counted-pieces': 'Estimated pieces', 'counted-piece-range': 'Estimated piece range',
      'packet-rate-required': 'Check packet sowing rate', 'spacing-confirmation-required': 'Confirm the local spacing',
      'sourced-weight-range': 'Published field-rate estimate',
    };
    const range = item.countRange;
    const date = datedMonth(slot.month, resolveMonthYear(slot.month, now));
    return groupLabels(item.bedLabels).map(ground => [date, item.cropName, ground, item.unit,
      range?.[0] ?? item.count, range?.[1] ?? item.count, limits[item.quantityStatus]]);
  }));
  const food = buildFoodAvailability(plantings, beds, month, MONTHS_OF_FOOD);
  const availability = monthAxisSlots(month, year, MONTHS_OF_FOOD).flatMap((slot, index) => {
    const date = datedMonth(slot.month, slot.year);
    if (food[index].length === 0) return [[date, 'No availability modelled', null]];
    return (['fresh', 'stored'] as const).flatMap(status =>
      groupLabels(food[index].filter(item => item.status === status).map(item => item.name))
        .map(names => [date, status === 'fresh' ? 'Potential fresh harvest' : 'Potential stored food', names]));
  });
  return [
    { title: 'Planned work', columns: ['Month', 'Work', 'Crop', 'Bed or plot'], rows: taskRows },
    { title: 'Seed and planting materials', columns: ['Month', 'Crop', 'Bed or plot', 'Unit', 'Low', 'High', 'Quantity basis'], rows: purchases },
    { title: 'Bed crop availability', columns: ['Month', 'Basis', 'Crop'], rows: availability },
  ];
}

export const ASSISTANT_CROP_EXTRAS = ['nursery', 'produce', 'stock', 'projection', 'buyer'] as const;
export type AssistantCropExtra = typeof ASSISTANT_CROP_EXTRAS[number];
type ProjectionBasis = { includeTrees: boolean; trees: readonly PlacedTreeGroup[]; choices: TreeSeasonChoices };
type ExtraSources = {
  siteId: string;
  selected: readonly AssistantCropExtra[];
  book: Pick<CropPlanState, 'nursery' | 'productionRecords' | 'preservedProducts' | 'harvestTargets'>;
  projection?: ProjectionBasis;
};

function productName(source: string): string | null {
  const [kind, key] = source.split(':');
  if (kind === 'crop') {
    const crop = cropByKey(key);
    return crop && crop.yieldKgPerM2 !== 0 ? crop.name : null;
  }
  if (kind === 'tree') {
    const tree = perennialHarvestFor(key);
    return tree && isHouseholdFoodHarvest(tree) ? tree.name : null;
  }
  const animal = kind === 'animal' && Object.hasOwn(ANIMAL_ENTERPRISES, key) ? ANIMAL_ENTERPRISES[key] : null;
  return animal && isFoodProduct(animal.product) ? `${animal.name} · ${PRODUCT_LABEL[animal.product]}` : null;
}

function exactSiteRows<T extends { siteId?: string }>(rows: readonly T[] | undefined, siteId: string): T[] {
  // The app also accepts trimmed legacy site labels. A share requires the
  // unmodified saved garden key, never data attributed by a repaired string.
  return Array.isArray(rows) ? rows.filter(row => row?.siteId === siteId) : [];
}

function optionalSections(sources: ExtraSources, plantings: Planting[], beds: PlanBed[], now: Date, scheduleAllowed: boolean) {
  const { book, selected, siteId, projection } = sources;
  const sections: Section[] = [];
  const limits: string[] = [];
  if (selected.includes('nursery')) {
    if (!scheduleAllowed || !beds.length) return null;
    const forecast = buildNurseryForecast(plantings, beds, siteId, sanitiseNurserySettings(book.nursery), {
      year: now.getFullYear(), month: now.getMonth() + 1,
    });
    const phaseLabels = { planned: 'Planned sowing', 'in-nursery': 'Recorded in nursery', 'confirmed-sowing': 'Confirmed sowing' };
    sections.push({ title: 'Nursery batch forecast', columns: ['Crop', 'Sowing month', 'Field month', 'Stage',
      'Seeds low', 'Seeds high', 'Trays low', 'Trays high', 'Forecast basis'], rows: forecast.cohorts.map(row => [
      row.cropName, row.sowMonth, row.fieldMonth, phaseLabels[row.phase],
      row.seeds?.[0] ?? null, row.seeds?.[1] ?? null, row.trays?.[0] ?? null, row.trays?.[1] ?? null,
      row.readinessConflict ? 'Check readiness and planned field month' : row.incomplete ? 'Incomplete' : 'Calculated estimate',
    ]) });
    limits.push('Nursery ranges are estimates. Confirmed and in-nursery rows give reference requirements, not new orders. Unknown quantities do not establish stock or spare capacity.');
  }
  if (selected.includes('produce')) {
    sections.push({ title: 'Monthly produce records', columns: ['Month', 'Product', 'Quantity', 'Unit', 'Basis'],
      rows: productionRecordsForSite(exactSiteRows(book.productionRecords, siteId), siteId).flatMap(record => {
        const name = productName(record.sourceIconKey);
        return name && record.provenance === 'farm-record' ? [[datedMonth(record.date.month, record.date.year), name,
          record.quantity, record.unit, record.status === 'actual' ? 'Recorded actual' : 'Grower estimate']] : [];
      }) });
    limits.push('Monthly produce includes the selected garden’s assigned farm records with catalogue product names. Keep actual and expected quantities separate, and keep their original units.');
  }
  if (selected.includes('stock')) {
    sections.push({ title: 'Preserved food stock', columns: ['Month', 'Product', 'Preservation method', 'Recorded stock (kg)'],
      rows: preservedFoodRecordsForSite(exactSiteRows(book.preservedProducts, siteId), siteId).flatMap(record => {
        const name = productName(record.sourceIconKey);
        return name && record.provenance === 'farm-record' ? record.dates.map(date => [datedMonth(date.month, date.year), name,
          record.method, record.quantities?.find(quantity => quantity.year === date.year && quantity.month === date.month)?.kg ?? null]) : [];
      }) });
    limits.push('Preserved food is recorded stock in the stated month. A blank amount remains unknown. These rows do not add another harvest or imply a shelf life.');
  }
  if (selected.includes('projection')) {
    if (!scheduleAllowed || !projection || (!beds.length && (!projection.includeTrees || !projection.trees.length))) return null;
    const { includeTrees, trees, choices } = projection;
    const model = buildProductionProjection({ plantings, beds, trees: includeTrees ? trees : [], choices, now });
    sections.push({ title: 'Production projection', columns: ['Period', 'Beds and plots (kg)', 'Known tree kg low',
      'Known tree kg high', 'Known combined kg low', 'Known combined kg high', 'Coverage'], rows: model.years.map(year => {
      const overflow = year.trees.some(tree => tree.numericOverflow);
      const treeKg = year.trees.length && !overflow ? year.treeKg : null;
      const combined = overflow ? null : year.combinedKg;
      return [year.label, beds.length ? year.vegetableKg : null, treeKg?.[0] ?? null, treeKg?.[1] ?? null,
        combined?.[0] ?? null, combined?.[1] ?? null,
        overflow ? 'Check quantities' : !combined ? 'Check bed conflicts' : year.partial ? 'Partial projection' : 'Projection'];
    }) });
    limits.push('Projection uses saved sowings and known tree-yield assumptions with unchanged growing area. Crop-cycle kg count in the year picking begins. Missing yields stay outside known subtotals.');
  }
  if (selected.includes('buyer')) {
    const targets = readCompleteBuyerTargets(book.harvestTargets);
    if (!targets) return null;
    const rows: Section['rows'] = [];
    for (const target of targets) {
      if (target.siteId !== siteId) continue;
      const crop = cropByKey(target.cropKey);
      // These columns use the saved demand and plan only. The stock and harvest
      // behind a picking or delivery claim need a live source check in the app.
      const weeks = weeklyProductionOrders(target, []);
      if (!crop || !weeks.length || rows.length + weeks.length > MAX_ROWS) return null;
      for (const week of weeks) rows.push([crop.name, week.start, week.endExclusive, week.unit,
        week.requested, week.planned, week.planningGap]);
    }
    sections.push({ title: 'Buyer demand and plans', columns: ['Crop', 'Start (UTC)', 'End excluded (UTC)', 'Unit',
      'Requested', 'Planned', 'Planning gap'], rows });
    limits.push('Buyer rows show saved requests and plans in their original units. Separate requests can share a crop and week. Partial-week demand remains unknown. No picking, allocations or deliveries are included.');
  }
  return { sections, limits };
}

export function buildAssistantCropSnapshot(input: {
  plantings: readonly Planting[];
  beds: readonly PlanBed[];
  otherBedIds: ReadonlySet<string>;
  now: Date;
  calendar: string | null;
  allowSchedule: boolean;
  extras?: ExtraSources;
}): DeviceSnapshot | null {
  const { beds, otherBedIds, now, calendar, allowSchedule, extras } = input;
  if (!Number.isFinite(now.getTime()) || (!beds.length && !extras?.selected.length) || beds.length > MAX_ROWS) return null;
  if (extras && (!canonicalCoordinateSiteId(extras.siteId) || new Set(extras.selected).size !== extras.selected.length
    || extras.selected.some(option => !ASSISTANT_CROP_EXTRAS.includes(option)))) return null;
  const ids = new Set(beds.map(bed => bed.id));
  if (ids.size !== beds.length || beds.some(bed => !bed.id || !bed.label.trim()
    || !Number.isFinite(bed.areaM2) || bed.areaM2 <= 0 || otherBedIds.has(bed.id))) return null;
  const selected = input.plantings.filter(row => ids.has(row?.bedId));
  if (selected.length > MAX_ROWS) return null;
  const selectedIds = new Set(selected.map(row => row.id));
  if (selectedIds.size !== selected.length || input.plantings.filter(row => selectedIds.has(row?.id)).length !== selected.length) return null;

  // Bed names may repeat on one map. Give the preview unambiguous readable labels
  // without publishing saved identifiers. A grower can still recognise their own name.
  const repeatedNames = new Set(beds.filter((bed, i) => beds.some((other, j) => i !== j && bed.label === other.label)).map(bed => bed.label));
  const ground = beds.map((bed, index) => ({ ...bed,
    label: repeatedNames.has(bed.label) ? `${bed.label} (map position ${index + 1})` : bed.label }));
  if (new Set(ground.map(bed => bed.label)).size !== ground.length) return null;
  const bedNames = new Map(ground.map(bed => [bed.id, bed.label]));
  const ownedCyclesHeld = selected.some(hasGrowerCycleMarker);
  const catalogue = selected.filter(row => !hasGrowerCycleMarker(row));
  if (catalogue.some(row => !row.id || !Number.isInteger(row.sowMonth) || row.sowMonth < 1 || row.sowMonth > 12
    || (row.areaFraction !== undefined && (!Number.isFinite(row.areaFraction) || row.areaFraction <= 0 || row.areaFraction > 1))
    || [row.once, row.confirmedOnceSowing].some(date => date !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(date)))) return null;
  const scheduleAllowed = allowSchedule && !ownedCyclesHeld && catalogue.every(row => cropByKey(row.cropKey));
  const extra = extras ? optionalSections(extras, catalogue, ground, now, scheduleAllowed) : null;
  if (extras && !extra) return null;
  const localDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const sections: Section[] = [
    { title: 'Plan context', columns: ['Field', 'Value'], rows: [['Snapshot date', localDay], ['Sowing calendar', calendar]] },
    { title: 'Beds and plots', columns: ['Bed or plot', 'Kind', 'Plan area (m²)'], rows: ground.map(bed => [
      bed.label, bed.kind === 'plot' ? 'Plot' : 'Bed', bed.areaM2,
    ]) },
    { title: 'Saved plantings', columns: ['Bed or plot', 'Crop', 'Saved sowing', 'Bed share (%)', 'Recorded status'], rows: selected.map(row => {
      const bed = bedNames.get(row.bedId)!;
      if (hasGrowerCycleMarker(row)) return [bed, null, null, null, 'Grower cycle needs review in Crop Planner'];
      const status = row.awaitingSowingConfirmation ? 'Awaiting sowing confirmation' : row.finishedOnceSowing ? 'Finished one-time crop'
        : row.existing ? 'Recorded as already growing' : row.once ? 'Planned one-time sowing' : 'Planned recurring crop';
      return [bed, cropByKey(row.cropKey)?.name ?? null, row.confirmedOnceSowing ?? row.once ?? MONTH_NAMES[row.sowMonth - 1],
        (row.areaFraction ?? 1) * 100, status];
    }) },
    ...(scheduleAllowed && beds.length ? planningRows(catalogue, ground, now) : []),
    ...(extra?.sections ?? []),
  ];
  const limits = [
    'This copy describes the saved plan for the selected garden at the snapshot date. Map areas are planning areas.',
    'Work, seed quantities and food windows describe planning estimates. Check actual sowing, stock and harvest in the field.',
    ...(scheduleAllowed && beds.length ? ['Bed crop availability covers twelve months. Stored food assumes suitable storage and excludes trees, livestock and recorded stocks.']
      : ['Open Crop Planner to review the basis for derived work, purchases and food windows. Those bed forecasts are not included.']),
    ...(extra?.limits ?? []),
  ];
  if (sections.length > MAX_SECTIONS || sections.reduce((total, section) => total + section.rows.length, 0) > MAX_ROWS
    || !sections.every(section => section.rows.every(row => row.every(boundedCell)))) return null;
  const copy = { sections, limits };
  return new TextEncoder().encode(JSON.stringify(copy)).length <= MAX_SNAPSHOT_BYTES ? copy : null;
}

function identifiers(raw: unknown, collections: readonly string[]) {
  if (!raw || typeof raw !== 'object') return null;
  const design = raw as Record<string, unknown>;
  const ids: string[] = [];
  for (const name of collections) {
    const rows = design[name];
    if (!Array.isArray(rows)) return null;
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || !row.id) return null;
      ids.push(row.id);
    }
  }
  return ids;
}

const STUDIO_KEY_PREFIX = 'imbewu_design_canvas_';
export function captureAssistantCropSnapshot(input: {
  owner: string;
  siteId: string;
  placeId: string;
  siteName: string;
  planToken: string;
  renderedBeds: readonly PlanBed[];
  otherDesignBedIds: readonly string[];
  startMonth: number;
  startYear: number;
  calendar: string | null;
  planningFingerprint: string;
  allowSchedule: boolean;
  additionalSections?: readonly AssistantCropExtra[];
  projectionBasis?: ProjectionBasis;
  isCurrent: () => boolean;
}): DeviceSnapshot | null {
  const { owner, siteId } = input;
  const current = () => !!owner && input.isCurrent() && !isSampleMode() && activeAccountUid() === owner
    && getFirebase()?.auth.currentUser?.uid === owner;
  try {
    if (!canonicalCoordinateSiteId(siteId) || !current()) return null;
    const now = new Date();
    if (now.getMonth() + 1 !== input.startMonth || now.getFullYear() !== input.startYear) return null;
    const places = readPlacesForPhaseObservation();
    const place = places.find(saved => saved.id === input.placeId && canvasSiteIdForPlace(saved) === siteId);
    if (!place || place.name !== input.siteName) return null;
    const receipt = loadCropPlanWithWriteAdmission();
    const planKey = JSON.stringify(receipt.book);
    if (receipt.admission.status !== 'ready' || receipt.admission.source !== 'present' || receipt.token !== input.planToken
      || !cropPlanWriteAdmissionMatches(receipt.admission, planKey, receipt.token)) return null;
    const support = resolvePlanningSupport({ places, siteId });
    if (support.fingerprint !== input.planningFingerprint) return null;

    const canvas = readCanvasSourceReceipt(siteId, { requireLosslessJson: true });
    if (canvas.status !== 'ready' || canvas.ownerUid !== owner || canvas.sample) return null;
    const canvasIds = identifiers(canvas.raw, ['items', 'zones', 'lines']);
    // The usual display loader repairs duplicate IDs. A sharing decision cannot
    // claim a planting belongs to the one surviving copy of an ambiguous source.
    if (!canvasIds || new Set(canvasIds).size !== canvasIds.length) return null;
    const state = normaliseCanvasState(canvas.raw, siteId);
    if (!state) return null;
    const beds = bedsFromDesignCanvas(state);
    if (JSON.stringify(beds) !== JSON.stringify(input.renderedBeds)) return null;

    const otherBedIds = new Set(input.otherDesignBedIds);
    const facilitator = readFacilitatorSourceReceipt();
    if (facilitator.status === 'ready') {
      const ids = identifiers(facilitator.raw, ['items']);
      if (facilitator.ownerUid !== owner || facilitator.sample || !ids) return null;
      for (const id of ids) otherBedIds.add(id);
    } else if (facilitator.reasons.some(reason => reason !== 'missing-source')) return null;

    // Plantings are keyed by bed ID across the local book. Check other owned
    // canvases, including ones whose saved pin was removed. Only collect IDs.
    const suffix = accountLocalStorageKey('', owner);
    for (const key of Object.keys(window.localStorage)) {
      if (!key.startsWith(STUDIO_KEY_PREFIX) || !key.endsWith(suffix)) continue;
      const other = canonicalCoordinateSiteId(key.slice(STUDIO_KEY_PREFIX.length, -suffix.length));
      if (!other || other === siteId) continue;
      const source = readCanvasSourceReceipt(other, { requireLosslessJson: true });
      if (source.status !== 'ready' || source.ownerUid !== owner || source.sample) return null;
      const ids = identifiers(source.raw, ['items', 'zones']);
      if (!ids) return null;
      for (const id of ids) otherBedIds.add(id);
    }
    const additional = input.additionalSections ?? [];
    let projection: ProjectionBasis | undefined;
    if (additional.includes('projection')) {
      const expected = input.projectionBasis;
      if (!expected) return null;
      const trees = expected.includeTrees ? placedTreeGroups(state.items) : [];
      const choices = expected.includeTrees ? loadTreeSeasonChoices(siteId) : {};
      if (JSON.stringify(trees) !== JSON.stringify(expected.trees) || JSON.stringify(choices) !== JSON.stringify(expected.choices)) return null;
      projection = { includeTrees: expected.includeTrees, trees, choices };
    }
    const snapshot = buildAssistantCropSnapshot({ plantings: receipt.book.plantings, beds, otherBedIds, now,
      calendar: support.allowCataloguePlanning ? input.calendar : null,
      allowSchedule: input.allowSchedule && support.allowCataloguePlanning,
      ...(additional.length ? { extras: { siteId, selected: additional, book: receipt.book, projection } } : {}) });
    if (projection) {
      const latest = readCanvasSourceReceipt(siteId, { requireLosslessJson: true });
      if (latest.status !== 'ready' || latest.revision !== canvas.revision || latest.ownerUid !== owner || latest.sample
        || (projection.includeTrees && JSON.stringify(loadTreeSeasonChoices(siteId)) !== JSON.stringify(projection.choices))) return null;
    }
    return current() && cropPlanWriteToken() === receipt.token ? snapshot : null;
  } catch { return null; }
}

import { accountLocalStorageKey, activeAccountUid } from './account-local-storage';
import type { DeviceSnapshot } from './assistant-device-share';
import { cropByKey } from './crop-catalog';
import { buildBuyingSchedule, buildTaskMonths, groupTasksByAction, MONTH_NAMES, resolveMonthYear } from './crop-export-schedule';
import {
  buildFoodAvailability, cropPlanWriteAdmissionMatches, cropPlanWriteToken, loadCropPlanWithWriteAdmission, tasksForPlan,
  type PlanBed, type Planting,
} from './crop-plan';
import { bedsFromDesignCanvas, canvasSiteIdForPlace } from './design-beds-bridge';
import { normaliseCanvasState, readCanvasSourceReceipt } from './design-canvas';
import { readFacilitatorSourceReceipt } from './facilitator-design';
import { getFirebase } from './firebase/init';
import { hasGrowerCycleMarker } from './international/grower-cycle';
import { resolvePlanningSupport } from './international/planning-policy';
import { monthAxisSlots } from './month-axis';
import { isSampleMode } from './sample-mode';
import { readPlacesForPhaseObservation } from './saved-places';
import { canonicalCoordinateSiteId } from './site-id';

type Section = DeviceSnapshot['sections'][number];
const MAX_ROWS = 250;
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

export function buildAssistantCropSnapshot(input: {
  plantings: readonly Planting[];
  beds: readonly PlanBed[];
  otherBedIds: ReadonlySet<string>;
  now: Date;
  calendar: string | null;
  allowSchedule: boolean;
}): DeviceSnapshot | null {
  const { beds, otherBedIds, now, calendar, allowSchedule } = input;
  if (!Number.isFinite(now.getTime()) || !beds.length || beds.length > MAX_ROWS) return null;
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
    ...(scheduleAllowed ? planningRows(catalogue, ground, now) : []),
  ];
  const limits = [
    'This copy describes the saved plan for the selected garden at the snapshot date. Map areas are planning areas.',
    'Work, seed quantities and food windows describe planning estimates. Check actual sowing, stock and harvest in the field.',
    ...(scheduleAllowed ? ['Bed crop availability covers twelve months. Stored food assumes suitable storage and excludes trees, livestock and recorded stocks.']
      : ['Open Crop Planner to review the basis for derived work, purchases and food windows. This copy contains the recorded plan only.']),
  ];
  if (sections.reduce((total, section) => total + section.rows.length, 0) > MAX_ROWS
    || !sections.every(section => section.rows.every(row => row.every(boundedCell)))) return null;
  return { sections, limits };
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
    const snapshot = buildAssistantCropSnapshot({ plantings: receipt.book.plantings, beds, otherBedIds, now,
      calendar: support.allowCataloguePlanning ? input.calendar : null,
      allowSchedule: input.allowSchedule && support.allowCataloguePlanning });
    return current() && cropPlanWriteToken() === receipt.token ? snapshot : null;
  } catch { return null; }
}

import type { CropDef, RainPattern } from './crop-catalog';
import { cropByKey, CROPS, hasPlanningYield, MONTHS_SHORT, plantsPerM2, plantsPerM2Range } from './crop-catalog';
import { normaliseRecordUnit, validRecordQuantity, type RecordUnit } from './farm-records';
import { normaliseBuyerFulfilment, type BuyerFulfilmentEntry } from './international/buyer-fulfilment';
import { sanitiseNurserySettings, type NurserySettings } from './nursery-settings';
import { detachJsonData } from './lossless-json';
import { sanitiseWorkspacePlanningReferences, type WorkspacePlanningReference } from './international/workspace-context';
import {
  addGrowerUtcDays, isGrowerUtcDate, normaliseGrowerPlanningProfile,
  normaliseGrowerPlanningProfiles, type GrowerPlanningProfile,
} from './international/grower-planning';
import { hasGrowerCycleMarker, preserveGrowerCycleMarker } from './international/grower-cycle';
import { foodGroupOf, nutritionGroupOf } from './crop-groups';
import {
  isSampleMode,
  SAMPLE_MODE_EVENT,
  getSandboxCropPlan, setSandboxCropPlan,
  getSandboxFavouriteCropKeys, setSandboxFavouriteCropKeys,
  getSandboxAllowBedSharing, setSandboxAllowBedSharing,
  getSandboxCashflowSettings, setSandboxCashflowSettings,
} from './sample-mode';
import { activeAccountLocalStorageKey, activeAccountUid } from './account-local-storage';
import { readCropPlanStorage, writeCropPlanStorageRaw, captureCropPlanStorageLease, cropPlanStorageLeaseMatches, makeBrowserCropPlanStorageContext } from './crop-plan-storage';
export { initialiseCropPlanStorage, readCropPlanStorageStatus, releaseAllDocumentCropPlanLeases } from './crop-plan-storage';
import { sanitiseProductionRecords, sanitisePreservedFoodRecords, type DatedProductionRecord, type PreservedFoodRecord } from './production-records';
// TYPE ONLY, and it has to stay that way: crop-autosuggest imports THIS module
// at runtime, so a value import here would close the cycle. `import type` is
// erased at compile time, so no runtime edge exists.
import type { PlanNote, PlanNoteKind } from './crop-autosuggest';

export interface PlanBed {
  id: string;
  label: string;
  areaM2: number;
  /** Narrower of the bed's two real-world dimensions, when known (design-canvas
   *  beds have it; the virtual/legacy fallback bed doesn't). A large area can
   *  still be a too-narrow strip for a sprawling vine — area alone can't tell
   *  the difference, this can. */
  minDimM?: number;
  /** 'bed' (the default — absent reads as 'bed', so every plan built before this field
   *  existed keeps behaving exactly as before) is a small worked bed. 'plot' is a
   *  field-scale rotation unit — a traced staple garden (maize/beans/pumpkin block) that
   *  takes ONE crop across its WHOLE area at a time, the way a farmer rotates a quarter-
   *  hectare field, not several plantings sharing a bed. */
  kind?: 'bed' | 'plot';
}

export interface Planting {
  /** Presence is significant even when malformed: never strip a held own-basis
   * row into catalogue planning. Live own arithmetic needs current context. */
  growerCycle?: unknown;
  /** Optional reference for one saved planned nursery batch. Presence remains
   * significant when malformed; it is not observed seed or seedling stock. */
  nurseryBatchReference?: unknown;
  /** A dated crop-cycle capacity allocation, never a weekly delivery promise. */
  harvestTargetId?: string;
  id: string;
  bedId: string;
  cropKey: string;
  sowMonth: number;
  /** Farmer-entered cultivar; catalogue advice never chooses this on their behalf. */
  variety?: string;
  /** Fraction of the bed's area this planting occupies (0 < f <= 1). Absent =
   *  1 (the whole bed) — every planting saved before this field existed reads
   *  as a full bed, so old plans keep behaving exactly as before. Lets a bed
   *  be split ("half a bed") or intercropped (several partial plantings). */
  areaFraction?: number;
  /** True = this crop is already growing (the farmer planted it before using
   *  the app) — its sow/transplant tasks are already done, only harvest or
   *  cover-crop termination remains, and it doesn't read as "new" in the
   *  estimated-harvest split. */
  existing?: boolean;
  /** 'YYYY-MM' = a ONE-TIME sowing intended for that specific month — a
   *  first-season starter that bridges ground the repeating annual plan
   *  leaves bare in its first year (the cycle's wrap-around crops were never
   *  sown last season, so year one has holes steady state does not). Unlike a
   *  planned row it never recurs annually; unlike an existing row its sowing
   *  is still ahead. When the month passes, loadCropPlan asks for confirmation:
   *  time passing does not prove a crop was planted. Only confirmOnceSowing
   *  turns it into an observed existing cohort. Absent on every row
   *  saved before this field existed. */
  once?: string;
  /** The dated sowing month passed without a farmer confirmation. Keep the
   * row for their decision, but it supplies no food, tasks or buying orders. */
  awaitingSowingConfirmation?: true;
  /** Retain the actual dated one-off when confirmed, so reopening next year
   * cannot anchor the same old crop to the most recent named month again. */
  confirmedOnceSowing?: string;
  /** Its sourced picking/storage window has passed; keep the observation
   * in the saved plan without forecasting food or recurring work from it. */
  finishedOnceSowing?: true;
  /**
   * 'YYYY-MM' — the TRAY-SOW month a settled one-time starter came from, kept
   * only while its field entry is still ahead. Set alongside `existing: true`,
   * only by confirmOnceSowing, only on a transplant crop.
   *
   * `existing` answered two questions at once: "is this ONE dated cohort,
   * anchored backward?" (existingSowOffset, plantingBedEntryOffsets, Occupancy,
   * BedRotation, ~10 sites) and "is every establishment job behind the farmer?"
   * (two sites: the prep/sow/transplant gate in tasksForPlan and the skip in
   * seedBoqBatchesForPlan). For a direct-sown crop both flip in the same month,
   * so one flag covered both. For a tray crop they are a month apart: the tray
   * sowing is history the month after it happens, while the transplant job and
   * the ready-grown-seedling purchase are still ahead. This field carries ONLY
   * the second answer, so the anchoring one keeps its single meaning and every
   * occupancy/rotation consumer stays untouched.
   *
   * It is a STAMP, not a boolean, because it is persisted. A year-free flag is
   * live again whenever existingSowOffset + 1 >= 0, so a plan reopened twelve
   * months later would resurrect this cohort's transplant job and its seedling
   * purchase — the phantom-recurrence lie `once` exists to prevent. An absolute
   * stamp can be live for at most two absolute months, ever.
   */
  inNursery?: string;
}

export interface CropPlanState {
  version: 1;
  plantings: Planting[];
  /** An explicit reference basis for an unmapped workspace, never a country declaration. */
  workspaceReferences?: WorkspacePlanningReference[];
  /** Grower-supplied assumptions stay with this account's existing plan book.
   * They never approve a country or supply missing catalogue recommendations. */
  growerPlanningProfiles?: GrowerPlanningProfile[];
  /** Buyer demand belongs to a site, even when two farms use the same crop. */
  harvestTargets?: HarvestTarget[];
  /** Grower-owned nursery equipment and estimates, scoped to their sites. */
  nursery?: NurserySettings;
  /** Climate window used when the plan was generated. Optional so every plan
   * saved before this field existed remains readable. */
  rainPattern?: RainPattern;
  /** The sowing calendar a grower has chosen for a site themselves, overriding
   * the one read from climate records. Absent for every site left on automatic. */
  sowingCalendarChoices?: SowingCalendarChoice[];
  /** Exact dated quantities travel with the plan; a housing icon cannot supply them. */
  productionRecords?: DatedProductionRecord[];
  /** Recorded stock months and weights, without inferred preservation or shelf life. */
  preservedProducts?: PreservedFoodRecord[];
  /**
   * The explanatory notes from the suggested plan the farmer ACCEPTED.
   *
   * They used to live only in the one-shot review modal: the farmer read the
   * warnings, the choices the planner made and the beds it left bare exactly
   * once, tapped "Add ... to my plan", and every one of them was thrown away.
   * Re-running the suggester against the now-populated plan produces different
   * notes, so the originals were not recoverable by any route.
   *
   * Optional, so every plan saved before this field existed still loads.
   */
  planNotes?: PlanNote[];
  /**
   * When the accepted suggestion was generated (epoch ms). Stored so the
   * on-screen panel can be HONEST about age — the farmer may have edited the
   * plan by hand since, and a note from five months ago must not read as if it
   * describes the plan on screen today. A full timestamp rather than a bare
   * month because a crop plan is a year-long object: "suggested in Sep" read
   * thirteen months later points at the WRONG September, and updatedAt is
   * stomped by every edit so the year is unrecoverable from anywhere else.
   * Absent whenever planNotes is absent.
   */
  planNotesAt?: number;
  updatedAt: number;
}

export interface MonthlyHarvestTiming {
  /** Inclusive calendar months; demand uses their actual day counts. */
  startMonth: string;
  endMonth: string;
  timing?: never;
  window?: never;
}

export interface DatedHarvestTiming {
  timing: 'date-window';
  window: {
    readonly start: string;
    readonly endExclusive: string;
  };
  startMonth?: never;
  endMonth?: never;
}

export type HarvestTargetTiming = MonthlyHarvestTiming | DatedHarvestTiming;

interface HarvestTargetShared {
  id: string;
  siteId: string;
  cropKey: string;
  /** A private planning label, not a permission to share a customer's details. */
  outlet?: string;
  /** Grower's own expected saleable fraction; absence applies no allowance. */
  marketablePercent?: number;
  /** Explicit planned quantity in the target unit for this exact period. */
  weeklyPlan?: readonly HarvestTargetWeekQuantity[];
  fulfilment?: readonly BuyerFulfilmentEntry[];
}

export const HARVEST_TARGET_UNITS = ['kg', 'bunches', 'bags', 'crates', 'trays', 'each'] as const satisfies readonly RecordUnit[];
export type HarvestTargetUnit = typeof HARVEST_TARGET_UNITS[number];
export type HarvestPackUnit = Exclude<typeof HARVEST_TARGET_UNITS[number], 'kg'>;

export interface HarvestTargetWeekQuantity {
  readonly start: string;
  readonly endExclusive: string;
  readonly unit: HarvestTargetUnit;
  readonly quantity: number;
}

interface KgHarvestDemand {
  weeklyKg: number;
  weeklyQuantity?: never;
  unit?: never;
  kgPerUnit?: never;
}

interface PackHarvestDemand {
  weeklyQuantity: number;
  unit: HarvestPackUnit;
  /** Harvest weight represented by one produce pack, supplied by the grower. */
  kgPerUnit?: number;
  weeklyKg?: never;
}

export type KgHarvestTarget = HarvestTargetShared & KgHarvestDemand & HarvestTargetTiming;
export type PackHarvestTarget = HarvestTargetShared & PackHarvestDemand & HarvestTargetTiming;

export type MonthlyKgHarvestTarget = HarvestTargetShared & KgHarvestDemand & MonthlyHarvestTiming;
export type MonthlyPackHarvestTarget = HarvestTargetShared & PackHarvestDemand & MonthlyHarvestTiming;
export type MonthlyHarvestTarget = MonthlyKgHarvestTarget | MonthlyPackHarvestTarget;

export type DatedKgHarvestTarget = HarvestTargetShared & KgHarvestDemand & DatedHarvestTiming;
export type DatedPackHarvestTarget = HarvestTargetShared & PackHarvestDemand & DatedHarvestTiming;
export type DatedHarvestTarget = DatedKgHarvestTarget | DatedPackHarvestTarget;

export type HarvestTarget = MonthlyHarvestTarget | DatedHarvestTarget;

/** A bunch, head or tray has no universal weight. Keep an unknown conversion
 * unknown, and never borrow a weight from another crop, customer or farm. */
export function harvestTargetWeeklyKg(target: HarvestTarget): number | null {
  if (target.weeklyKg !== undefined) return target.weeklyKg;
  if (target.kgPerUnit === undefined) return null;
  const kg = target.weeklyQuantity * target.kgPerUnit;
  return Number.isFinite(kg) && kg > 0 ? kg : null;
}

export function harvestTargetYieldFactor(target: HarvestTarget): number {
  return target.marketablePercent === undefined ? 1 : target.marketablePercent / 100;
}

export function harvestTargetMonthIndex(stamp: unknown): number | null {
  const index = stampIndexOf(stamp);
  return index !== null && index >= 2020 * 12 && index < 2100 * 12 ? index : null;
}

export interface HarvestTargetDateWindow {
  readonly timing: 'monthly' | 'date-window';
  readonly start: string;
  readonly endExclusive: string;
  readonly days: number;
}

/** Canonical harvest target demand interval resolver. Resolves legacy inclusive
 * calendar months or explicit UTC date windows into half-open date bounds. */
export function resolveHarvestTargetDateWindow(value: unknown): HarvestTargetDateWindow | null {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;

    const descTiming = Object.getOwnPropertyDescriptor(value, 'timing');
    const descWindow = Object.getOwnPropertyDescriptor(value, 'window');
    const descStartMonth = Object.getOwnPropertyDescriptor(value, 'startMonth');
    const descEndMonth = Object.getOwnPropertyDescriptor(value, 'endMonth');

    if (descTiming && (!descTiming.enumerable || !Object.hasOwn(descTiming, 'value'))) return null;
    if (descWindow && (!descWindow.enumerable || !Object.hasOwn(descWindow, 'value'))) return null;
    if (descStartMonth && (!descStartMonth.enumerable || !Object.hasOwn(descStartMonth, 'value'))) return null;
    if (descEndMonth && (!descEndMonth.enumerable || !Object.hasOwn(descEndMonth, 'value'))) return null;

    const hasTiming = descTiming !== undefined;
    const hasWindow = descWindow !== undefined;

    if (hasTiming || hasWindow) {
      if (descStartMonth !== undefined || descEndMonth !== undefined) return null;
      if (!descTiming || descTiming.value !== 'date-window') return null;
      if (!descWindow || !descWindow.value || typeof descWindow.value !== 'object') return null;

      let detachedWindow: unknown;
      try {
        detachedWindow = detachJsonData(descWindow.value);
      } catch {
        return null;
      }
      if (!detachedWindow || typeof detachedWindow !== 'object' || Array.isArray(detachedWindow)) return null;

      const windowKeys = Reflect.ownKeys(detachedWindow);
      if (windowKeys.length !== 2) return null;
      if (!Object.hasOwn(detachedWindow, 'start') || !Object.hasOwn(detachedWindow, 'endExclusive')) return null;

      const start = (detachedWindow as Record<string, unknown>).start;
      const endExclusive = (detachedWindow as Record<string, unknown>).endExclusive;
      if (typeof start !== 'string' || typeof endExclusive !== 'string') return null;
      if (!isGrowerUtcDate(start) || !isGrowerUtcDate(endExclusive) || start >= endExclusive) return null;
      if (start < '2020-01-01' || endExclusive > '2100-01-01') return null;

      const days = (Date.parse(`${endExclusive}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / 86_400_000;
      if (!Number.isSafeInteger(days) || days <= 0 || days > 366) return null;
      if (addGrowerUtcDays(start, days) !== endExclusive) return null;

      return Object.freeze({
        timing: 'date-window',
        start,
        endExclusive,
        days,
      });
    }

    if (!descStartMonth || !Object.hasOwn(descStartMonth, 'value') || !descStartMonth.enumerable
      || !descEndMonth || !Object.hasOwn(descEndMonth, 'value') || !descEndMonth.enumerable) {
      return null;
    }

    const startMonth = descStartMonth.value;
    const endMonth = descEndMonth.value;
    const startIdx = harvestTargetMonthIndex(startMonth);
    const endIdx = harvestTargetMonthIndex(endMonth);
    if (startIdx === null || endIdx === null || endIdx < startIdx || endIdx - startIdx >= 12) {
      return null;
    }

    const startDate = `${startMonth}-01`;
    const endYear = Math.floor((endIdx + 1) / 12);
    const endMonthNum = (endIdx + 1) % 12 + 1;
    const endExclusiveDate = `${endYear}-${String(endMonthNum).padStart(2, '0')}-01`;
    const days = (Date.UTC(endYear, endMonthNum - 1, 1) - Date.UTC(Math.floor(startIdx / 12), startIdx % 12, 1)) / 86_400_000;
    if (!Number.isSafeInteger(days) || days <= 0) return null;
    if (addGrowerUtcDays(startDate, days) !== endExclusiveDate) return null;

    return Object.freeze({
      timing: 'monthly',
      start: startDate,
      endExclusive: endExclusiveDate,
      days,
    });
  } catch {
    return null;
  }
}

/** Check whether a harvest target uses legacy monthly calendar bounds. */
export function isMonthlyHarvestTarget(value: HarvestTarget): value is MonthlyHarvestTarget {
  const window = resolveHarvestTargetDateWindow(value);
  return window !== null && window.timing === 'monthly';
}

export const HARVEST_TARGET_WEEK_DAYS = 7;

export function harvestTargetWeekWindows(target: unknown): { start: string; endExclusive: string; fullWeek: boolean }[] {
  const window = resolveHarvestTargetDateWindow(target);
  if (!window) return [];
  const periods = [];
  for (let start = window.start; start < window.endExclusive;) {
    const nextWeek = addGrowerUtcDays(start, HARVEST_TARGET_WEEK_DAYS);
    if (!nextWeek) return [];
    const fullWeek = nextWeek <= window.endExclusive;
    const endExclusive = fullWeek ? nextWeek : window.endExclusive;
    periods.push({ start, endExclusive, fullWeek });
    start = endExclusive;
  }
  return periods;
}

export function harvestTargetUnit(target: HarvestTarget): HarvestTargetUnit {
  return target.unit ?? 'kg';
}

export function validHarvestTargetWeekQuantity(quantity: unknown, unit: HarvestTargetUnit): quantity is number {
  return quantity === 0 || validRecordQuantity(quantity, unit);
}

function normaliseHarvestTargetWeeklyPlan(target: HarvestTarget, value: unknown): HarvestTargetWeekQuantity[] | null {
  const windows = new Map(harvestTargetWeekWindows(target).map(week => [week.start, week.endExclusive]));
  const unit = harvestTargetUnit(target);
  if (!Array.isArray(value) || value.length > windows.size) return null;
  const seen = new Set<string>();
  const rows: HarvestTargetWeekQuantity[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object' || row.unit !== unit || typeof row.start !== 'string'
      || typeof row.endExclusive !== 'string' || windows.get(row.start) !== row.endExclusive
      || seen.has(row.start) || !validHarvestTargetWeekQuantity(row.quantity, unit)) return null;
    seen.add(row.start);
    rows.push({ start: row.start, endExclusive: row.endExclusive, unit, quantity: row.quantity });
  }
  return rows;
}

export function sanitiseHarvestTargets(value: unknown): HarvestTarget[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((raw): HarvestTarget[] => {
    if (!raw || typeof raw !== 'object') return [];
    const timing = resolveHarvestTargetDateWindow(raw);
    if (!timing) return [];

    const t = raw as Partial<HarvestTarget>;
    if (typeof t.id !== 'string' || !t.id.trim() || seen.has(t.id)
      || typeof t.siteId !== 'string' || !t.siteId.trim()
      || typeof t.cropKey !== 'string' || !cropByKey(t.cropKey)
      || (t.outlet !== undefined && (typeof t.outlet !== 'string' || t.outlet.trim().length > 120))
      || (t.marketablePercent !== undefined && (typeof t.marketablePercent !== 'number'
        || !Number.isFinite(t.marketablePercent) || t.marketablePercent < 0 || t.marketablePercent > 100))) return [];

    let timingFields: MonthlyHarvestTiming | DatedHarvestTiming;
    if (timing.timing === 'monthly') {
      const startMonth = timing.start.slice(0, 7);
      const lastDay = addGrowerUtcDays(timing.endExclusive, -1);
      if (!lastDay) return [];
      const endMonth = lastDay.slice(0, 7);
      timingFields = { startMonth, endMonth };
    } else {
      timingFields = { timing: 'date-window', window: { start: timing.start, endExclusive: timing.endExclusive } };
    }

    const base = {
      id: t.id,
      siteId: t.siteId,
      cropKey: t.cropKey,
      ...timingFields,
      ...(t.outlet?.trim() ? { outlet: t.outlet.trim() } : {}),
      ...(t.marketablePercent !== undefined ? { marketablePercent: t.marketablePercent } : {}),
    };

    let target: HarvestTarget;
    if (t.weeklyQuantity !== undefined) {
      const unit = normaliseRecordUnit(t.unit);
      if (t.weeklyKg !== undefined || !unit || unit === 'kg'
        || !(HARVEST_TARGET_UNITS as readonly string[]).includes(unit)
        || !validRecordQuantity(t.weeklyQuantity, unit)
        || !Number.isFinite(t.weeklyQuantity * 366 / 7)
        || (t.kgPerUnit !== undefined && (typeof t.kgPerUnit !== 'number'
          || !Number.isFinite(t.kgPerUnit) || t.kgPerUnit <= 0
          || !Number.isFinite(t.weeklyQuantity * t.kgPerUnit * 366 / 7)))) return [];
      target = { ...base, weeklyQuantity: t.weeklyQuantity, unit: unit as HarvestPackUnit,
        ...(t.kgPerUnit !== undefined ? { kgPerUnit: t.kgPerUnit } : {}) };
    } else {
      if (t.unit !== undefined || t.kgPerUnit !== undefined || typeof t.weeklyKg !== 'number'
        || !Number.isFinite(t.weeklyKg) || t.weeklyKg <= 0 || !Number.isFinite(t.weeklyKg * 366 / 7)) return [];
      target = { ...base, weeklyKg: t.weeklyKg };
    }
    if (Object.hasOwn(raw, 'weeklyPlan')) {
      const weeklyPlan = normaliseHarvestTargetWeeklyPlan(target, t.weeklyPlan);
      if (weeklyPlan === null) return [];
      target = { ...target, weeklyPlan };
    }
    if (Object.hasOwn(raw, 'fulfilment')) {
      const fulfilment = normaliseBuyerFulfilment(t.fulfilment, harvestTargetUnit(target), harvestTargetWeekWindows(target));
      if (fulfilment === null) return [];
      target = { ...target, fulfilment };
    }
    seen.add(t.id);
    return [target];
  });
}

export const CROP_PLAN_CHANGED_EVENT = 'imbewu-crop-plan-changed';

function emptyPlan(): CropPlanState {
  return { version: 1, plantings: [], updatedAt: Date.now() };
}

function stampIndexOf(stamp: unknown): number | null {
  if (typeof stamp !== 'string') return null;
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(stamp);
  return match ? Number(match[1]) * 12 + (Number(match[2]) - 1) : null;
}

/** A dated projection must use the saved year, not the next month with that name.
 * Keeping the resolver here makes bed occupation and projected picking agree. */
export function datedPlantingSowIndex(planting: Planting, originIndex: number): number | null {
  if (hasGrowerCycleMarker(planting)) return null;
  if (!Number.isInteger(planting.sowMonth) || planting.sowMonth < 1 || planting.sowMonth > 12) return null;
  const stamp = planting.confirmedOnceSowing ?? planting.once;
  if (stamp !== undefined) {
    const index = stampIndexOf(stamp);
    return index !== null && index % 12 + 1 === planting.sowMonth ? index : null;
  }
  const originMonth = originIndex % 12 + 1;
  return originIndex + (planting.existing
    ? existingSowOffset(planting.sowMonth, originMonth)
    : ((planting.sowMonth - originMonth + 12) % 12));
}

/**
 * Whether a `once` row's stamp names a month that has already passed,
 * relative to nowYear/nowMonth. Mirrors settleOnceRows' own past/current test
 * exactly (nowIndex <= stampIndex means "still ahead/current" there), so any
 * other caller checking staleness agrees with what actually happens at load.
 * An unparseable stamp counts as past: a one-off row must never fall back to
 * being read as still ahead just because its stamp is corrupt.
 */
export function onceStampIsPast(stamp: string, nowYear: number, nowMonth: number): boolean {
  const nowIndex = nowYear * 12 + (nowMonth - 1);
  const stampIndex = stampIndexOf(stamp);
  return stampIndex === null || nowIndex > stampIndex;
}

/** TRANSPLANT_ENTRY_EARLIEST_MONTHS, not PLANNED: that is the offset this
 *  cohort's transplant task and seedling line are already stamped with, and a
 *  task one month past its own month reports taskMonthsFromNow = -1, which
 *  task-board.ts, crop-export-schedule.ts's buildTaskMonths,
 *  crop-export-benchmark.ts's workload chart and the crops page's ===0..11
 *  filters all drop. A later boundary buys a month no farmer can see. */
function nurseryStampIsLive(planting: Planting, nowIndex: number): boolean {
  if (planting.existing !== true) return false;
  const stampIndex = stampIndexOf(planting.inNursery);
  if (stampIndex === null) return false;
  if (stampIndex % 12 + 1 !== planting.sowMonth) return false;
  if (cropByKey(planting.cropKey)?.transplant !== true) return false;
  return nowIndex <= stampIndex + TRANSPLANT_ENTRY_EARLIEST_MONTHS;
}

/**
 * A missed calendar month is not evidence of a sowing. The previous settlement
 * claimed unplanted September starters as already growing in October and then
 * promised November food. Preserve the dated row for a farmer decision instead.
 * Existing nursery stamps still expire against their absolute date.
 */
export function settleOnceRows(
  plantings: Planting[],
  nowYear: number,
  nowMonth: number,
): Planting[] {
  const nowIndex = nowYear * 12 + (nowMonth - 1);
  return plantings.map((planting) => {
    if (hasGrowerCycleMarker(planting)) return planting;
    let row = planting;
    if (confirmedOnceHasFinished(row, nowIndex)) row = { ...row, finishedOnceSowing: true };
    if (row.inNursery !== undefined && !nurseryStampIsLive(row, nowIndex)) {
      const { inNursery: _grown, ...grown } = row;
      row = grown;
    }
    if (typeof row.once !== 'string') return row;
    if (row.existing === true) return confirmOnceSowing(row, nowYear, nowMonth);
    const stampIndex = stampIndexOf(row.once);
    if (stampIndex !== null && nowIndex <= stampIndex) {
      if (!row.awaitingSowingConfirmation) return row;
      const { awaitingSowingConfirmation: _pending, ...scheduled } = row;
      return scheduled;
    }
    return { ...row, awaitingSowingConfirmation: true };
  });
}

/** Called only after the farmer confirms that this dated sowing happened. */
export function confirmOnceSowing(planting: Planting, nowYear: number, nowMonth: number): Planting {
  if (hasGrowerCycleMarker(planting)) return planting;
  const stamp = planting.once;
  const stampIndex = stampIndexOf(stamp);
  const nowIndex = nowYear * 12 + nowMonth - 1;
  const { once: _once, awaitingSowingConfirmation: _pending, inNursery: _nursery, ...rest } = planting;
  const stillInTheNursery = stampIndex !== null
    && cropByKey(rest.cropKey)?.transplant === true
    && stampIndex % 12 + 1 === rest.sowMonth
    && nowIndex === stampIndex + TRANSPLANT_ENTRY_EARLIEST_MONTHS;
  const confirmed: Planting = { ...rest, existing: true,
    ...(stampIndex !== null ? { confirmedOnceSowing: stamp } : {}),
    ...(stillInTheNursery ? { inNursery: stamp } : {}),
  };
  return confirmedOnceHasFinished(confirmed, nowIndex) ? { ...confirmed, finishedOnceSowing: true } : confirmed;
}

function confirmedOnceHasFinished(planting: Planting, nowIndex: number): boolean {
  if (hasGrowerCycleMarker(planting)) return false;
  const sowIndex = stampIndexOf(planting.confirmedOnceSowing);
  const crop = cropByKey(planting.cropKey);
  if (sowIndex === null || !crop || crop.timingVerified === false) return false;
  const lastForecastMonth = sowIndex + planningMaturityMonths(crop.daysToHarvest)
    + (crop.transplant ? TRANSPLANT_ENTRY_PLANNED_MONTHS : 0)
    + (crop.harvestWindowMonths ?? 0) + (crop.storageMonths ?? 0);
  return nowIndex > lastForecastMonth;
}

/**
 * Re-derive a one-time starter's stamp after the farmer edits it by hand.
 *
 * The stamp names the absolute month of the single intended sowing, so it goes
 * stale the moment an edit moves the sow month — and a stale stamp is not a
 * cosmetic problem: settleOnceRows reads ONLY the stamp, so it would settle the
 * row against the month the farmer just moved away from. Left alone, a starter
 * pushed from September to November settles in October and the app then reads a
 * not-yet-sown crop as an eleven-month-old finished cohort, dropping it from
 * tasks, the seed list and the timeline.
 *
 * Restamping (rather than clearing `once`) is what keeps the edit honest: a
 * moved starter is still a ONE-TIME sowing. Clearing the field would promote it
 * to an ordinary planned row — the repeating annual template — which is exactly
 * the phantom-recurrence lie `once` exists to prevent. The new stamp is the next
 * occurrence of the edited sow month, matching the field's "its sowing is still
 * ahead" contract; an edit landing on the current month stays current, since
 * settleOnceRows treats the stamped month itself as still live.
 *
 * Marking the row as already growing is the one edit that legitimately ends its
 * one-time life: `existing` is the farmer-confirmed state
 * of a starter, and a row carrying both flags has no agreed meaning — rotation reads
 * `once` first and anchors forward while every occupancy consumer reads
 * `existing` first and anchors backward, putting the same row twelve months
 * apart depending on who asks.
 */
export function restampEditedOnce(
  planting: Planting,
  nowYear: number,
  nowMonth: number,
): Planting {
  if (hasGrowerCycleMarker(planting)) return planting;
  if (!Number.isInteger(planting.sowMonth) || planting.sowMonth < 1 || planting.sowMonth > 12
    || !Number.isInteger(nowYear) || !Number.isInteger(nowMonth) || nowMonth < 1 || nowMonth > 12) return planting;
  if (typeof planting.once !== 'string') {
    if (typeof planting.confirmedOnceSowing !== 'string') return planting;
    if (!planting.existing) {
      // A deliberate change back to a repeating plan must not retain a dated
      // observation's finished flag and silently hide the replanned crop.
      const { confirmedOnceSowing: _confirmed, finishedOnceSowing: _finished, inNursery: _nursery, ...planned } = planting;
      return planned;
    }
    const confirmedIndex = stampIndexOf(planting.confirmedOnceSowing);
    if (confirmedIndex === null || confirmedIndex % 12 + 1 === planting.sowMonth) return planting;
    // Correcting an observed sow month changes its date to the most recent
    // occurrence, as ordinary already-growing rows do throughout the model.
    const absolute = nowYear * 12 + nowMonth - 1 + existingSowOffset(planting.sowMonth, nowMonth);
    const { finishedOnceSowing: _finished, ...dated } = planting;
    return { ...dated, confirmedOnceSowing: `${Math.floor(absolute / 12)}-${String(absolute % 12 + 1).padStart(2, '0')}` };
  }
  if (planting.existing) {
    return confirmOnceSowing(planting, nowYear, nowMonth);
  }
  const originalIndex = stampIndexOf(planting.once);
  if (originalIndex !== null && originalIndex % 12 + 1 === planting.sowMonth) return planting;
  const monthsAhead = ((planting.sowMonth - nowMonth) % 12 + 12) % 12;
  const absolute = nowYear * 12 + (nowMonth - 1) + monthsAhead;
  const { awaitingSowingConfirmation: _pending, ...scheduled } = planting;
  return {
    ...scheduled,
    once: `${Math.floor(absolute / 12)}-${String((absolute % 12) + 1).padStart(2, '0')}`,
  };
}

function assertNurseryReferencePresence(planting: unknown): void {
  if (!planting || typeof planting !== 'object') return;
  const field = Object.getOwnPropertyDescriptor(planting, 'nurseryBatchReference');
  // Ordinary optional sample fields may be undefined. This presence-sensitive
  // attachment cannot: JSON omission would turn held evidence into no label.
  if (field && (!Object.hasOwn(field, 'value') || field.value === undefined)) throw Error('Unreadable planned nursery reference');
  // Nested attachment properties are presence-sensitive too; accepting their
  // undefined values here would silently omit held evidence from the token.
  if (field) copyCropPlanAuthoredData(field.value);
}
function preservePlantingMarker(planting: Planting): Planting {
  assertNurseryReferencePresence(planting);
  return hasGrowerCycleMarker(planting) ? { ...planting, ...preserveGrowerCycleMarker(planting) } : planting;
}

function projectLoadedCropPlan(parsed: Partial<CropPlanState> | null | undefined, settleNow: Date, sample = false): CropPlanState {
  const settle = (plantings: Planting[]): Planting[] =>
    settleOnceRows(plantings.map(preservePlantingMarker), settleNow.getFullYear(), settleNow.getMonth() + 1);
  if (sample) {
    const sandbox = parsed as CropPlanState;
    return { ...sandbox, plantings: settle(sandbox.plantings),
      ...(sandbox.growerPlanningProfiles !== undefined
        ? { growerPlanningProfiles: normaliseGrowerPlanningProfiles(sandbox.growerPlanningProfiles) } : {}),
      ...(sandbox.workspaceReferences !== undefined
        ? { workspaceReferences: sanitiseWorkspacePlanningReferences(sandbox.workspaceReferences) } : {}),
      ...(sandbox.sowingCalendarChoices !== undefined
        ? { sowingCalendarChoices: sanitiseSowingCalendarChoices(sandbox.sowingCalendarChoices) } : {}) };
  }
  if (!parsed || !Array.isArray(parsed.plantings)) return emptyPlan();
  const planNotes = sanitisePlanNotes(parsed.planNotes);
  return {
    version: 1,
    plantings: settle(parsed.plantings),
    ...(parsed.growerPlanningProfiles !== undefined
      ? { growerPlanningProfiles: normaliseGrowerPlanningProfiles(parsed.growerPlanningProfiles) } : {}),
    ...(parsed.workspaceReferences !== undefined
      ? { workspaceReferences: sanitiseWorkspacePlanningReferences(parsed.workspaceReferences) } : {}),
    ...(Array.isArray(parsed.harvestTargets) ? { harvestTargets: sanitiseHarvestTargets(parsed.harvestTargets) } : {}),
    ...(parsed.nursery !== undefined ? { nursery: sanitiseNurserySettings(parsed.nursery) } : {}),
    ...(isRainPattern(parsed.rainPattern) ? { rainPattern: parsed.rainPattern } : {}),
    ...(sanitiseSowingCalendarChoices(parsed.sowingCalendarChoices).length
      ? { sowingCalendarChoices: sanitiseSowingCalendarChoices(parsed.sowingCalendarChoices) } : {}),
    ...(Array.isArray(parsed.productionRecords) ? { productionRecords: sanitiseProductionRecords(parsed.productionRecords) } : {}),
    ...(Array.isArray(parsed.preservedProducts) ? { preservedProducts: sanitisePreservedFoodRecords(parsed.preservedProducts) } : {}),
    // The timestamp travels ONLY with notes. A stored date on its own labels
    // nothing, and notes without a date would have to be shown undated —
    // which is the dishonesty this pair exists to prevent.
    ...(planNotes.length && isPlanNotesAt(parsed.planNotesAt)
      ? { planNotes, planNotesAt: parsed.planNotesAt }
      : {}),
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
  };
}

export function loadCropPlan(): CropPlanState {
  const settleNow = new Date();
  if (isSampleMode()) return projectLoadedCropPlan(getSandboxCropPlan(), settleNow, true);
  if (typeof window === 'undefined' || !window.localStorage) return emptyPlan();
  try {
    const stored = readCropPlanStorage();
    return stored.bookRaw === null ? emptyPlan() : projectLoadedCropPlan(JSON.parse(stored.bookRaw), settleNow);
  } catch { return emptyPlan(); }
}

const PLAN_NOTE_KINDS: readonly PlanNoteKind[] = ['warning', 'choice', 'gap', 'basis'];

/** Epoch ms bounded to 2020–2100: outside that, the value is corruption (a
 *  seconds timestamp, a month number from a hand-edited blob) and a label
 *  derived from it would date the notes to a nonsense year. */
function isPlanNotesAt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= Date.UTC(2020, 0, 1) && value < Date.UTC(2100, 0, 1);
}

/** "September 2026" — the one label both the on-screen notes panel and the
 *  printed plan derive from planNotesAt, so the two can never disagree about
 *  when the plan was suggested. en-ZA month names are the app's English names. */
export function planNotesDateLabel(planNotesAt: number): string {
  return new Date(planNotesAt).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' });
}

/**
 * Notes come back out of localStorage, which anything on the device can write.
 * A note with an unrecognised kind would fall through every grouped-render
 * branch and vanish silently, and a non-string text would render as "[object
 * Object]" in a panel whose entire job is plain sentences — so both are
 * dropped here rather than trusted downstream.
 */
function sanitisePlanNotes(value: unknown): PlanNote[] {
  if (!Array.isArray(value)) return [];
  const out: PlanNote[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const note = raw as Partial<PlanNote>;
    if (typeof note.text !== 'string' || !note.text.trim()) continue;
    if (!PLAN_NOTE_KINDS.includes(note.kind as PlanNoteKind)) continue;
    const bedIds = Array.isArray(note.bedIds)
      ? note.bedIds.filter((id): id is string => typeof id === 'string')
      : undefined;
    // Auto-suggest stores the crops behind each "didn't fit" warning.
    // Dropping their keys makes the next load look like a lossy edit.
    const unplacedCropKeys = Array.isArray(note.unplacedCropKeys)
      && note.unplacedCropKeys.every(key => typeof key === 'string' && key.trim())
      ? [...note.unplacedCropKeys] : undefined;
    out.push({
      ...(unplacedCropKeys ? { unplacedCropKeys } : {}),
      kind: note.kind as PlanNoteKind,
      text: note.text,
      ...(bedIds && bedIds.length ? { bedIds } : {}),
    });
  }
  return out;
}

function isRainPattern(value: unknown): value is RainPattern {
  return value === 'summer'
    || value === 'winter'
    || value === 'all-year'
    || value === 'mild-frost';
}

/**
 * A grower's own choice of sowing calendar for one planning scope.
 *
 * WHY IT EXISTS (10 November 2026, Rory: "go ahead with decisions 2 and 3"). The
 * calendar is read from gridded climate records for a cell tens of kilometres wide.
 * The accuracy audit showed what that costs at the edges: Mbombela reads 0.1 °C short
 * of the hot-area line, Tzaneen's cell includes the escarpment above the town, and
 * Worcester shares a cell with the Ceres mountains. A grower knows whether frost
 * reaches their beds; the grid does not. Until now their only lever was the frost
 * answer in the site survey, which could move a close call one step.
 *
 * `scopeId` is the mapped site's id, or the workspace id of an unmapped plan
 * ('virtual-bed', a design id): the same ids the rest of this plan book is scoped by,
 * because one account can hold several farms and a choice for one must never leak
 * onto another. It is a planner setting, not a climate observation: nothing here
 * says the site IS frost-free, only which calendar the grower asked to plan with.
 */
export interface SowingCalendarChoice {
  scopeId: string;
  calendar: RainPattern;
  /** When the grower chose it (epoch ms) — shown so a stale choice is not anonymous. */
  chosenAt: number;
}

const SOWING_CALENDAR_CHOICE_LIMIT = 100;

/** Keep only well-formed choices, one per scope (the newest wins). Never throws. */
export function sanitiseSowingCalendarChoices(value: unknown): SowingCalendarChoice[] {
  if (!Array.isArray(value)) return [];
  const byScope = new Map<string, SowingCalendarChoice>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const row = raw as Partial<SowingCalendarChoice>;
    if (typeof row.scopeId !== 'string' || !row.scopeId.trim() || row.scopeId.length > 200) continue;
    if (!isRainPattern(row.calendar)) continue;
    if (typeof row.chosenAt !== 'number' || !Number.isFinite(row.chosenAt) || row.chosenAt <= 0) continue;
    const previous = byScope.get(row.scopeId);
    if (!previous || row.chosenAt >= previous.chosenAt) {
      byScope.set(row.scopeId, { scopeId: row.scopeId, calendar: row.calendar, chosenAt: row.chosenAt });
    }
  }
  return [...byScope.values()].slice(0, SOWING_CALENDAR_CHOICE_LIMIT);
}

/** The calendar the grower chose for this scope, or null when it is on automatic. */
export function sowingCalendarChoiceFor(
  state: Pick<CropPlanState, 'sowingCalendarChoices'> | null | undefined, scopeId: string | null | undefined,
): RainPattern | null {
  if (!state || !scopeId) return null;
  return sanitiseSowingCalendarChoices(state.sowingCalendarChoices).find((row) => row.scopeId === scopeId)?.calendar ?? null;
}

/**
 * The plan book with this scope's calendar choice set, or cleared when `calendar` is
 * null ("let the app decide"). Other scopes' choices are carried through untouched,
 * and a book with no choices left drops the field so it reads as it did before.
 */
export function withSowingCalendarChoice<T extends Pick<CropPlanState, 'sowingCalendarChoices'>>(
  state: T, scopeId: string, calendar: RainPattern | null, chosenAt: number = Date.now(),
): T {
  const others = sanitiseSowingCalendarChoices(state.sowingCalendarChoices).filter((row) => row.scopeId !== scopeId);
  const next = calendar && scopeId.trim() && isRainPattern(calendar)
    ? sanitiseSowingCalendarChoices([...others, { scopeId, calendar, chosenAt }])
    : others;
  const { sowingCalendarChoices: _dropped, ...rest } = state;
  return (next.length ? { ...rest, sowingCalendarChoices: next } : rest) as T;
}

/** Opaque, account-bound device revision for delayed writers. Keep this token
 * inside the current page: it contains private plan data, not analytics. Missing
 * storage is stable; corrupt/unreadable storage has no write authority. */
export type RawCropPlanReceipt =
  | { readonly status: 'ready'; readonly raw: unknown; readonly token: string }
  | { readonly status: 'held'; readonly reasons: readonly string[] };

/** Operational projection must see the whole authored row list, including bad
 * markers and duplicate identities that the projector holds. Never settle or
 * repair that evidence while reading it. The token stays inside the caller. */
function copyCropPlanAuthoredData(value: unknown, parents = new Set<object>(), allowUndefined = false): unknown {
  if (value === undefined && allowUndefined) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean'
    || typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value || typeof value !== 'object' || parents.has(value)) throw Error('Unreadable book');
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw Error('Unreadable book');
  parents.add(value);
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Array.isArray(value)) {
      if (Reflect.ownKeys(descriptors).some(key => key !== 'length' && (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key)))
        || Object.keys(descriptors).filter(key => key !== 'length').length !== value.length) throw Error('Unreadable book');
      return Array.from({ length: value.length }, (_, index) => {
        const property = descriptors[index]; if (!property || !('value' in property)) throw Error('Unreadable book');
        if (property.value === undefined) throw Error('Unreadable array entry');
        return copyCropPlanAuthoredData(property.value, parents, allowUndefined);
      });
    }
    const result: Record<string, unknown> = {};
    for (const key of Reflect.ownKeys(descriptors)) {
      const property = typeof key === 'string' ? descriptors[key] : null;
      if (typeof key !== 'string' || !property || !('value' in property)) throw Error('Unreadable book');
      if (allowUndefined && !property.enumerable) throw Error('Non-JSON candidate property');
      Object.defineProperty(result, key, { value: copyCropPlanAuthoredData(property.value, parents, allowUndefined), enumerable: true, configurable: true, writable: true });
    }
    return result;
  } finally { parents.delete(value); }
}
// Every sample token reads the same descriptor-safe snapshot. A safe initial
// load cannot authorize a later getter whose JSON result merely looks unchanged.
function sampleCropPlanSnapshot(value: unknown = getSandboxCropPlan()): { raw: unknown; token: string } {
  const copied = copyCropPlanAuthoredData(value, new Set(), true);
  const rows = copied && typeof copied === 'object' && !Array.isArray(copied) ? (copied as Partial<CropPlanState>).plantings : null;
  if (Array.isArray(rows)) {
    rows.forEach(assertNurseryReferencePresence);
    // Optional sample fields may follow JSON omission, but a present malformed
    // cycle origin must remain held rather than turn into an unknown origin.
    (copied as Partial<CropPlanState>).plantings = rows.map(row => hasGrowerCycleMarker(row) ? preservePlantingMarker(row) : row);
  }
  const raw: unknown = JSON.parse(JSON.stringify(copied));
  return { raw, token: JSON.stringify(['sample', raw]) };
}
export function readRawCropPlanReceipt(): RawCropPlanReceipt {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { status: 'held', reasons: ['book-unavailable'] };
    const owner = activeAccountUid(), sample = isSampleMode();

    let raw: unknown, token: string;
    if (sample) {
      // Optional undefined object fields follow the actual sample token's JSON
      // semantics; malformed/duplicate entries remain intact and unsafe data holds.
      ({ raw, token } = sampleCropPlanSnapshot());
    } else {
      const stored = readCropPlanStorage();
      if (!stored.writable || stored.bookRaw === null || stored.token === null) return { status: 'held', reasons: [stored.reason ?? 'book-unavailable'] };
      raw = copyCropPlanAuthoredData(JSON.parse(stored.bookRaw)); token = stored.token;
    }
    if (activeAccountUid() !== owner || isSampleMode() !== sample || cropPlanWriteToken() !== token) return { status: 'held', reasons: ['book-changed'] };
    return { status: 'ready', raw, token };
  } catch { return { status: 'held', reasons: ['book-unreadable'] }; }
}

export type CropPlanWriteAdmission =
  | { readonly status: 'ready'; readonly source: 'present' | 'absent' }
  | { readonly status: 'held'; readonly reasons: readonly string[] };
export interface CropPlanWriteLoad {
  readonly book: CropPlanState;
  readonly token: string | null;
  readonly admission: CropPlanWriteAdmission;
}
const cropPlanAdmissions = new WeakMap<object, { owner: string | null; sample: boolean; token: string; loadedKey: string; lease: object | null }>();
export type GrowerProfileChangeRequest =
  | { readonly kind: 'edit'; readonly profileId: string; readonly expectedProfile: GrowerPlanningProfile | null }
  | { readonly kind: 'remove'; readonly profileId: string; readonly expectedProfile: GrowerPlanningProfile };
export interface GrowerProfileChangePermit { readonly kind: 'grower-profile-change-permit' }
interface GrowerProfileChangeProof {
  readonly admission: CropPlanWriteAdmission;
  readonly token: string;
  readonly loadedKey: string;
  readonly candidateKey: string;
  readonly win: Window;
  revoked: boolean;
  stop: () => void;
}
// This is one attempted profile action under an existing load admission, not a
// stored permission or another book. Ordinary autosave never obtains a permit.
const growerProfileChangePermits = new WeakMap<object, GrowerProfileChangeProof>();
// Parent mint/save is synchronous. Even an abandoned action may retain only one
// listener per window; a new action, explicit cancel or sample transition ends it.
const pendingGrowerProfileChanges = new WeakMap<Window, { permit: GrowerProfileChangePermit; proof: GrowerProfileChangeProof }>();
function releaseGrowerProfileChangePermit(permit: GrowerProfileChangePermit, proof: GrowerProfileChangeProof): void {
  try { proof.stop(); } catch { /* Optional observer cleanup cannot undo a stored receipt. */ }
  growerProfileChangePermits.delete(permit);
  if (pendingGrowerProfileChanges.get(proof.win)?.permit === permit) pendingGrowerProfileChanges.delete(proof.win);
}
/** Explicitly cancel an unused action; this never restores a consumed action. */
export function revokeGrowerProfileChangePermit(permit: GrowerProfileChangePermit): void {
  const proof = growerProfileChangePermits.get(permit);
  if (!proof) return;
  proof.revoked = true;
  releaseGrowerProfileChangePermit(permit, proof);
}
function cropPlanDataKey(value: unknown): string {
  const detached = copyCropPlanAuthoredData(value, new Set(), true);
  const ordered = (_key: string, node: unknown) => node && typeof node === 'object' && !Array.isArray(node)
    ? Object.fromEntries(Object.keys(node).sort().map(key => [key, (node as Record<string, unknown>)[key]])) : node;
  return JSON.stringify(detached, ordered);
}

/** The raw receipt and the displayed book come from one captured load. A fresh
 * token cannot retrospectively grant a lossy or dirty display write authority. */
export function loadCropPlanWithWriteAdmission(): CropPlanWriteLoad {
  const held = (book: CropPlanState, token: string | null, reason: string): CropPlanWriteLoad => ({ book, token,
    admission: Object.freeze({ status: 'held', reasons: Object.freeze([reason]) }) });
  let book = emptyPlan(), token: string | null = null;
  try {
    const owner = activeAccountUid(), sample = isSampleMode(), now = new Date();
    const persistentContext = sample ? null : makeBrowserCropPlanStorageContext();
    const actorCurrent = () => activeAccountUid() === owner && isSampleMode() === sample
      && (sample || !!persistentContext?.isCurrent());
    if (!actorCurrent()) return held(emptyPlan(), null, 'book-changed');
    const lease = sample ? null : captureCropPlanStorageLease(persistentContext);
    // A sample is an in-memory object, so only its descriptor-safe raw reader
    // may establish the first token; JSON must never invoke a sample getter.
    if (!sample) token = cropPlanWriteToken();
    const receipt = readRawCropPlanReceipt();
    if (!actorCurrent()) return held(emptyPlan(), null, 'book-changed');
    if (sample && receipt.status === 'ready') token = receipt.token;
    const unchanged = () => actorCurrent()
      && (sample || cropPlanStorageLeaseMatches(lease, persistentContext)) && cropPlanWriteToken() === token;
    let source: 'present' | 'absent';
    if (receipt.status === 'ready') {
      if (receipt.token !== token || !unchanged()) return held(book, token, 'book-changed');
      const raw = receipt.raw as Partial<CropPlanState> | null;
      try { book = projectLoadedCropPlan(raw, now, sample); } catch { book = emptyPlan(); }
      if (!actorCurrent()) return held(emptyPlan(), null, 'book-changed');
      if (!raw || raw.version !== 1 || !Array.isArray(raw.plantings)) return held(book, token, 'book-envelope-unreviewed');
      let expected: unknown;
      try { expected = { ...raw, plantings: settleOnceRows(raw.plantings.map(preservePlantingMarker), now.getFullYear(), now.getMonth() + 1) }; }
      catch { return held(book, token, 'raw-book-lossy-display'); }
      if (cropPlanDataKey(expected) !== cropPlanDataKey(book)) return held(book, token, 'raw-book-lossy-display');
      source = 'present';
    } else {
      // A second tab lacks write authority, not a saved book. Read only the
      // context captured before this load; a later account cannot lend its
      // records to the earlier caller. Sample objects have no such fallback.
      if (!sample && persistentContext && actorCurrent()) {
        const display = readCropPlanStorage(persistentContext);
        if (!actorCurrent()) return held(emptyPlan(), null, 'book-changed');
        if (display.bookRaw !== null) {
          try { book = projectLoadedCropPlan(JSON.parse(display.bookRaw), now); } catch { book = emptyPlan(); }
          if (!actorCurrent()) return held(emptyPlan(), null, 'book-changed');
          return held(book, null, display.reason ?? 'book-unavailable');
        }
      }
      if (sample || receipt.reasons.length !== 1 || receipt.reasons[0] !== 'missing-book' || token === null || !unchanged()) {
        return held(book, token, 'book-unreadable');
      }
      source = 'absent';
    }
    if (!actorCurrent()) return held(emptyPlan(), null, 'book-changed');
    if (token === null || !unchanged()) return held(book, token, 'book-changed');
    const admission = Object.freeze({ status: 'ready' as const, source });
    cropPlanAdmissions.set(admission, { owner, sample, token, loadedKey: cropPlanDataKey(book), lease });
    return { book, token, admission };
  } catch { return held(book, token, 'book-unreadable'); }
}

/** Private load provenance only; the caller must also check its actual actor,
 * sample context, live raw token and loaded-base identity before the writer. */
export function cropPlanWriteAdmissionMatches(admission: CropPlanWriteAdmission | undefined, loadedBaseKey: string, token: string | null): boolean {
  try {
    const proof = admission && cropPlanAdmissions.get(admission);
    return !!proof && token === proof.token && activeAccountUid() === proof.owner && isSampleMode() === proof.sample
      && (proof.sample || cropPlanStorageLeaseMatches(proof.lease))
      && cropPlanDataKey(JSON.parse(loadedBaseKey)) === proof.loadedKey;
  } catch { return false; }
}

/** Compare the candidate with both any caller preparation and the actual global
 * writer projection. Standard optional undefined JSON fields and the existing
 * durable invalid-marker representation keep their established meaning. */
export function cropPlanWriteCandidateIsLossless(candidate: CropPlanState, prepared: CropPlanState = candidate): boolean {
  try {
    copyCropPlanAuthoredData(candidate, new Set(), true); copyCropPlanAuthoredData(prepared, new Set(), true);
    const meaningful = { ...candidate, plantings: candidate.plantings.map(preservePlantingMarker) };
    return cropPlanDataKey(meaningful) === cropPlanDataKey(cropPlanStorageValue(prepared));
  } catch { return false; }
}

function existingCountOriginsPreserved(previous: CropPlanState, candidate: CropPlanState): boolean {
  const next = candidate.growerPlanningProfiles ?? [];
  return (previous.growerPlanningProfiles ?? []).every(profile => {
    if (!profile.exactDensitySources && !profile.plantCountOrigin && !profile.provisionalOrigin) return true;
    const retained = next.find(row => row.profileId === profile.profileId);
    return !!retained && cropPlanDataKey(retained.exactDensitySources ?? null) === cropPlanDataKey(profile.exactDensitySources ?? null)
      && cropPlanDataKey(retained.plantCountOrigin ?? null) === cropPlanDataKey(profile.plantCountOrigin ?? null)
      && cropPlanDataKey(retained.provisionalOrigin ?? null) === cropPlanDataKey(profile.provisionalOrigin ?? null);
  });
}

function growerProfileChangeIsExplicit(previous: CropPlanState, candidate: CropPlanState, request: GrowerProfileChangeRequest): boolean {
  const before = previous.growerPlanningProfiles ?? [], after = candidate.growerPlanningProfiles ?? [];
  const prior = before.find(row => row.profileId === request.profileId), next = after.find(row => row.profileId === request.profileId);
  const unaffected = (rows: readonly GrowerPlanningProfile[]) => rows.filter(row => row.profileId !== request.profileId)
    .map(row => [row.profileId, cropPlanDataKey(row)] as const).sort(([a], [b]) => a.localeCompare(b));
  const otherBookData = (book: CropPlanState) => {
    const { growerPlanningProfiles: _profiles, updatedAt: _updatedAt, ...rest } = book;
    return rest;
  };
  if (cropPlanDataKey(unaffected(before)) !== cropPlanDataKey(unaffected(after))
    || cropPlanDataKey(otherBookData(previous)) !== cropPlanDataKey(otherBookData(candidate))) return false;
  if (request.expectedProfile === null) return request.kind === 'edit' && !prior && !!next;
  const expected = normaliseGrowerPlanningProfile(request.expectedProfile);
  if (!expected || !prior || expected.profileId !== request.profileId
    || cropPlanDataKey(request.expectedProfile) !== cropPlanDataKey(expected)
    || cropPlanDataKey(expected) !== cropPlanDataKey(prior)) return false;
  if (request.kind === 'remove') return !next;
  if (!next) return false;
  // The existing editor has no spacing-basis switch. Even an otherwise valid
  // edit permit cannot discard or rewrite the original denominator/area choice.
  if (prior.plantCountOrigin && cropPlanDataKey(prior.plantCountOrigin) !== cropPlanDataKey(next.plantCountOrigin ?? null)) return false;
  if (prior.provisionalOrigin && cropPlanDataKey(prior.provisionalOrigin) !== cropPlanDataKey(next.provisionalOrigin ?? null)) return false;
  // An intentional edit may replace origin with newly validated source, or
  // explicitly clear the density. A still-provided Number cannot justify
  // silently falling back from its original source digits to legacy arithmetic.
  for (const field of ['plantsPerM2', 'yieldKgPerM2'] as const) {
    if (prior.exactDensitySources?.[field] && next.inputs[field].state === 'provided' && !next.exactDensitySources?.[field]) return false;
  }
  return true;
}

/** The real confirmed profile edit/remove action calls this after its existing
 * source/scope checks. Array absence by itself is never deletion intent. The
 * permission covers one exact candidate under this load, not another actor,
 * scope, stale copy, unrelated edit or a later retry. */
export function createGrowerProfileChangePermit(
  admission: CropPlanWriteAdmission, loadedBase: CropPlanState, candidate: CropPlanState, request: GrowerProfileChangeRequest,
): GrowerProfileChangePermit | null {
  let issued: { permit: GrowerProfileChangePermit; proof: GrowerProfileChangeProof } | null = null;
  try {
    const proof = cropPlanAdmissions.get(admission);
    if (!proof || typeof window === 'undefined') return null;
    const win = window;
    const base = copyCropPlanAuthoredData(loadedBase, new Set(), true) as CropPlanState;
    if (!cropPlanWriteAdmissionMatches(admission, JSON.stringify(base), proof.token) || cropPlanWriteToken() !== proof.token) return null;
    const action = copyCropPlanAuthoredData(request, new Set(), true) as GrowerProfileChangeRequest;
    if (!action || typeof action !== 'object' || Array.isArray(action)
      || Object.keys(action).length !== 3 || !['kind', 'profileId', 'expectedProfile'].every(key => Object.hasOwn(action, key))
      || !['edit', 'remove'].includes(action.kind) || typeof action.profileId !== 'string' || !action.profileId.trim()
      || !cropPlanWriteCandidateIsLossless(candidate)) return null;
    const saved = cropPlanStorageValue(copyCropPlanAuthoredData(candidate, new Set(), true) as CropPlanState);
    if (!growerProfileChangeIsExplicit(base, saved, action)
      || window !== win || !cropPlanWriteAdmissionMatches(admission, JSON.stringify(base), proof.token) || cropPlanWriteToken() !== proof.token) return null;
    const permit = Object.freeze({ kind: 'grower-profile-change-permit' as const });
    const operation: GrowerProfileChangeProof = { admission, token: proof.token, win, revoked: false, stop: () => {},
      loadedKey: cropPlanDataKey(base), candidateKey: cropPlanDataKey(saved) };
    issued = { permit, proof: operation };
    const previous = pendingGrowerProfileChanges.get(win);
    if (previous) {
      previous.proof.revoked = true;
      releaseGrowerProfileChangePermit(previous.permit, previous.proof);
    }
    const sampleChanged = () => {
      operation.revoked = true;
      releaseGrowerProfileChangePermit(permit, operation);
    };
    operation.stop = () => win.removeEventListener(SAMPLE_MODE_EVENT, sampleChanged);
    win.addEventListener(SAMPLE_MODE_EVENT, sampleChanged);
    if (operation.revoked || window !== win || !cropPlanWriteAdmissionMatches(admission, JSON.stringify(base), proof.token)
      || cropPlanWriteToken() !== proof.token) {
      operation.revoked = true; releaseGrowerProfileChangePermit(permit, operation); return null;
    }
    growerProfileChangePermits.set(permit, operation);
    pendingGrowerProfileChanges.set(win, issued);
    return permit;
  } catch {
    if (issued) { issued.proof.revoked = true; releaseGrowerProfileChangePermit(issued.permit, issued.proof); }
    return null;
  }
}

export function cropPlanWriteToken(): string | null {
  try {
    if (isSampleMode()) return sampleCropPlanSnapshot().token;
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const stored = readCropPlanStorage();
    return stored.writable ? stored.token : null;
  } catch { return null; }
}

export type CropPlanWriteReceipt = { saved: true; token: string } | { saved: false; token: null };

function cropPlanStorageValue(s: CropPlanState): CropPlanState {
  let saved = { ...s, plantings: s.plantings.map(preservePlantingMarker) };
  if (s.workspaceReferences !== undefined) saved = { ...saved, workspaceReferences: sanitiseWorkspacePlanningReferences(s.workspaceReferences) };
  if (s.growerPlanningProfiles !== undefined) {
    saved = { ...saved, growerPlanningProfiles: normaliseGrowerPlanningProfiles(s.growerPlanningProfiles) };
  }
  if (s.sowingCalendarChoices !== undefined) saved = { ...saved, sowingCalendarChoices: sanitiseSowingCalendarChoices(s.sowingCalendarChoices) };
  return saved;
}
/** Return the exact bytes this writer stored, rather than blessing whatever
 * another tab may have written before a later read. Tokens stay device-private. */

export function saveCropPlanWithReceipt(s: CropPlanState, options?: { readonly growerProfileChange?: GrowerProfileChangePermit; readonly writeIsCurrent?: () => boolean }): CropPlanWriteReceipt {
  let profileChange: GrowerProfileChangeProof | undefined, profileChangePermit: GrowerProfileChangePermit | undefined;
  let writeIsCurrent: (() => boolean) | undefined;
  try {
    if (options !== undefined) {
      if (!options || typeof options !== 'object') return { saved: false, token: null };
      const guard = Object.getOwnPropertyDescriptor(options, 'writeIsCurrent');
      if (guard && (!('value' in guard) || typeof guard.value !== 'function')) return { saved: false, token: null };
      writeIsCurrent = guard?.value;
      const supplied = Object.getOwnPropertyDescriptor(options, 'growerProfileChange');
      if (supplied && !('value' in supplied)) return { saved: false, token: null };
      if (supplied?.value !== undefined) {
        profileChange = growerProfileChangePermits.get(supplied.value);
        // Consume before validation/commit: a failed attempt requires a fresh
        // explicit action to mint another permit, never replay of this object.
        if (!profileChange) return { saved: false, token: null };
        profileChangePermit = supplied.value;
        growerProfileChangePermits.delete(supplied.value);
        if (profileChange.revoked || typeof window === 'undefined' || window !== profileChange.win) return { saved: false, token: null };
      }
    }
    if (writeIsCurrent && writeIsCurrent() !== true) return { saved: false, token: null };
    // Reject accessor-bearing candidates before spread/normalisation can execute them.
    const detached = copyCropPlanAuthoredData(s, new Set(), true) as CropPlanState;
    const saved = cropPlanStorageValue(detached);
    const owner = activeAccountUid(), sample = isSampleMode(), loaded = loadCropPlanWithWriteAdmission();
    // Every current caller shares this gate. A calendar or finance edit must
    // not erase evidence its display load could not represent losslessly.
    if (loaded.admission.status !== 'ready' || !cropPlanWriteCandidateIsLossless(detached, saved)
      || activeAccountUid() !== owner || isSampleMode() !== sample || cropPlanWriteToken() !== loaded.token) return { saved: false, token: null };
    if (profileChange) {
      if (profileChange.revoked || typeof window === 'undefined' || window !== profileChange.win
        || loaded.token !== profileChange.token || cropPlanDataKey(loaded.book) !== profileChange.loadedKey
        || cropPlanDataKey(saved) !== profileChange.candidateKey
        || !cropPlanWriteAdmissionMatches(profileChange.admission, JSON.stringify(loaded.book), profileChange.token)) return { saved: false, token: null };
    } else if (!existingCountOriginsPreserved(loaded.book, saved)) return { saved: false, token: null };
    if (sample) {
      const { token } = sampleCropPlanSnapshot(saved);
      if (profileChange && (profileChange.revoked || typeof window === 'undefined' || window !== profileChange.win)) return { saved: false, token: null };
      if (writeIsCurrent && writeIsCurrent() !== true) return { saved: false, token: null };
      setSandboxCropPlan(saved);
      try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CROP_PLAN_CHANGED_EVENT)); } catch { /* An optional refresh event cannot undo an actual saved receipt. */ }
      return { saved: true, token };
    }
    if (typeof window === 'undefined' || !window.localStorage) return { saved: false, token: null };
    let receipt: CropPlanWriteReceipt;
    if (profileChange || writeIsCurrent) {
      const operation = profileChange, context = makeBrowserCropPlanStorageContext();
      if (!context) return { saved: false, token: null };
      const operationIsCurrent = () => (!operation || !operation.revoked && typeof window !== 'undefined' && window === operation.win)
        && (!writeIsCurrent || writeIsCurrent() === true);
      // A storage read inside the underlying context check or raw writer can
      // dispatch sample enter/exit and return to the same owner/mode/token.
      // A nursery source can also be withdrawn during those reads. Carry its
      // original revocation callback, which grants no new write authority.
      // Carry the latched operation boundary into that writer's existing checks,
      // before and after the underlying check, rather than checking only once.
      const guarded = { ...context, isCurrent: () => operationIsCurrent() && context.isCurrent() && operationIsCurrent() };
      receipt = writeCropPlanStorageRaw(JSON.stringify(saved), guarded);
    } else receipt = writeCropPlanStorageRaw(JSON.stringify(saved));
    try { if (receipt.saved) window.dispatchEvent(new CustomEvent(CROP_PLAN_CHANGED_EVENT)); } catch { /* The stored-byte receipt remains authoritative. */ }
    return receipt;
  } catch { return { saved: false, token: null }; }
  finally { if (profileChange && profileChangePermit) releaseGrowerProfileChangePermit(profileChangePermit, profileChange); }
}

/**
 * Persist the crop plan. Returns whether it actually reached storage.
 *
 * IT USED TO RETURN void AND SWALLOW THE FAILURE — "fail silently, plan just won't persist". The
 * planner AUTOSAVES through this on a 400 ms debounce, so a farmer never taps a button and so
 * never gets a confirmation to disbelieve: on a full phone they simply keep working, reload, and
 * every planting, removal and timing change since the last successful write is gone. Silence is
 * the worst available answer here precisely because nothing ever claimed success.
 *
 * SSR and a missing localStorage return false as well. Those are not failures a farmer can act on,
 * but they are equally not a save, and a function that answers "did this persist" must not say yes
 * about a write it never attempted.
 */

export function saveCropPlan(s: CropPlanState): boolean {
  return saveCropPlanWithReceipt(s).saved;
}

// A personal shortlist of crop keys — purely a UI convenience (quick access
// + sorted to the top of the picker), never consulted by auto-suggest or
// any planning logic. Same idea as Tend's "Crop Library", simpler: no
// per-farmer custom crop data, just which of the catalog's crops to surface
// first.
const FAVOURITES_KEY = 'imbewu_favourite_crops_v1';

export function loadFavouriteCropKeys(): Set<string> {
  if (isSampleMode()) return getSandboxFavouriteCropKeys();
  if (typeof window === 'undefined' || !window.localStorage) return new Set();
  try {
    const raw = window.localStorage.getItem(activeAccountLocalStorageKey(FAVOURITES_KEY));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((k) => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveFavouriteCropKeys(keys: Set<string>): void {
  if (isSampleMode()) { setSandboxFavouriteCropKeys(keys); return; }
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      activeAccountLocalStorageKey(FAVOURITES_KEY),
      JSON.stringify([...keys]),
    );
  } catch {
    // Quota exceeded or storage unavailable — fail silently, same as saveCropPlan.
  }
}

function wrapMonth(m: number): number {
  return ((m - 1) % 12 + 12) % 12 + 1;
}

export function harvestMonth(sowMonth: number, days: number): number {
  const offset = planningMaturityMonths(days);
  return wrapMonth(sowMonth + offset);
}

/** Coarse calendar occupancy rounds UP. Rounding 70 days to two months freed
 * a bed before the upper supported duration had elapsed and could place a
 * successor on productive ground. */
export function planningMaturityMonths(days: number): number {
  if (!Number.isFinite(days) || days <= 0) return 1;
  return Math.max(1, Math.ceil(days / 30));
}

/** KZN DARD says most vegetable transplants are ready in 4–6 weeks in warm
 * conditions and the period may double in cold conditions (8–12 weeks). A
 * month-sized plan therefore has an earliest one-month and conservative latest
 * three-month field-entry marker. Readiness, not the calendar edge, decides
 * the actual day. */
export const TRANSPLANT_ENTRY_EARLIEST_MONTHS = 1;
export const TRANSPLANT_ENTRY_LATEST_MONTHS = 3;
/**
 * The month used by the actual bed plan for a tray-grown crop.
 *
 * The 1-3 month range above is a readiness CHECK window, not three months of
 * bed occupancy. Painting from its earliest edge and harvesting from its
 * latest edge made an 80-day lettuce crop look as though it occupied a bed
 * for six months. A crop plan needs one committed working date; two months is
 * the conservative end of the published usual 4-6 week warm-condition range.
 * If cold nursery conditions delay a real tray beyond that date, the farmer
 * moves the planting rather than the planner silently blocking empty ground.
 */
export const TRANSPLANT_ENTRY_PLANNED_MONTHS = 2;

/**
 * WHICH EDGE RESERVES THE BED (decided 2026-08-19, closing a 2,003-violation
 * stress finding). The farmer-facing surfaces print the EARLIEST edge as the
 * moment field entry may happen: tasksForPlan emits the "check seedlings;
 * transplant when ready" job in the sow+1 month, the bed-plan and detail
 * views print "check/transplant when ready <sow+1>–<sow+3>", the buying
 * schedule stages seedlings for the sow+1 month, and the land-occupancy bar
 * already painted from sow+1. The bed must be free when the farmer is told
 * they may plant — so every occupancy ledger reserves the bed from
 * TRANSPLANT_ENTRY_EARLIEST_MONTHS while harvest timing and bed RELEASE stay
 * anchored to the PLANNED working transplant month (the conservative end of
 * the published 4–6 week warm range). One month of the reservation therefore
 * covers nursery-readiness uncertainty rather than guaranteed plant growth;
 * that is the price of never double-booking ground the printed calendar has
 * already offered to a tray of seedlings.
 */
export const TRANSPLANT_BED_RESERVED_FROM_MONTHS = TRANSPLANT_ENTRY_EARLIEST_MONTHS;

/** Earliest month a tray crop may occupy the bed. Reserving from this edge
 * prevents another crop being placed on ground seedlings may already need. */
export function bedEntryMonth(sowMonth: number, crop: Pick<CropDef, 'transplant'>): number {
  return wrapMonth(sowMonth + (crop.transplant ? TRANSPLANT_ENTRY_EARLIEST_MONTHS : 0));
}

/** Conservative latest field-entry month for a tray crop. This is the upper
 * nursery-duration boundary used for harvest and bed-release planning, not an
 * instruction to hold ready seedlings back. */
export function latestBedEntryMonth(sowMonth: number, crop: Pick<CropDef, 'transplant'>): number {
  return wrapMonth(sowMonth + (crop.transplant ? TRANSPLANT_ENTRY_LATEST_MONTHS : 0));
}

/** The single field-entry month used for occupancy, harvests and bars. */
export function plannedBedEntryMonth(sowMonth: number, crop: Pick<CropDef, 'transplant'>): number {
  return wrapMonth(sowMonth + (crop.transplant ? TRANSPLANT_ENTRY_PLANNED_MONTHS : 0));
}

/** Harvest timing on the same sow-month timeline shown to the farmer. South
 * African production guides state the growing period for transplanted crops
 * from transplanting, so their nursery month must be added once. */
export function harvestMonthForCrop(
  sowMonth: number,
  crop: Pick<CropDef, 'daysToHarvest' | 'transplant'>,
): number {
  return wrapMonth(
    harvestMonth(sowMonth, crop.daysToHarvest)
    + (crop.transplant ? TRANSPLANT_ENTRY_PLANNED_MONTHS : 0),
  );
}

export function harvestEndMonthForCrop(
  sowMonth: number,
  crop: Pick<CropDef, 'daysToHarvest' | 'transplant' | 'harvestWindowMonths'>,
): number {
  return wrapMonth(harvestMonthForCrop(sowMonth, crop) + (crop.harvestWindowMonths ?? 0));
}

/** Resolve a farmer-confirmed already-growing crop to the most recent
 * occurrence of its recorded sow month. "Existing" can never mean a future
 * sowing; choosing the nearest month broke crops whose field life exceeds six
 * months (for example amadumbe). */
export function existingSowOffset(sowMonth: number, nowMonth: number): number {
  const forward = ((sowMonth - nowMonth) % 12 + 12) % 12;
  return forward === 0 ? 0 : forward - 12;
}

/**
 * Every calendar month a known planting occupies its bed: sowing through the
 * end of the fresh-harvest window. A missing crop key or invalid sow month has
 * no defensible occupancy, so returns no months rather than inventing one.
 * Grower cycles need current scope/geometry and are excluded here. An empty
 * legacy result does not prove their bed is free: callers must surface
 * bedHasUnverifiedTiming or use the context-aware grower projection.
 */
export function occupiedMonthsForPlanting(
  planting: Pick<Planting, 'cropKey' | 'sowMonth' | 'awaitingSowingConfirmation' | 'finishedOnceSowing' | 'growerCycle'>,
): number[] {
  if (hasGrowerCycleMarker(planting)) return [];
  if (planting.awaitingSowingConfirmation || planting.finishedOnceSowing) return [];
  const crop = cropByKey(planting.cropKey);
  if (!crop || crop.timingVerified === false || !Number.isInteger(planting.sowMonth) || planting.sowMonth < 1 || planting.sowMonth > 12) {
    return [];
  }
  const maturityOffset = planningMaturityMonths(crop.daysToHarvest);
  // Reserved from the printed earliest field-entry month; released after the
  // harvest window computed from the PLANNED transplant month — see
  // TRANSPLANT_BED_RESERVED_FROM_MONTHS for why the edges differ.
  const reservedEarly = crop.transplant
    ? TRANSPLANT_ENTRY_PLANNED_MONTHS - TRANSPLANT_BED_RESERVED_FROM_MONTHS
    : 0;
  const span = maturityOffset + (crop.harvestWindowMonths ?? 0) + 1 + reservedEarly;
  const starts = bedEntryMonth(planting.sowMonth, crop);
  return Array.from({ length: span }, (_, offset) => wrapMonth(starts + offset));
}

/** Absolute bed-entry offsets for the rolling timeline. Planned rows are an
 * annual template and may repeat; `existing` rows are observed one-off
 * cohorts and therefore have exactly one occurrence, even when it is already
 * finished. Anchoring at the recorded sow occurrence before adding the nursery
 * offset is essential across Dec/Jan (and at the far edge of the rolling
 * window): resolving the entry month independently can move it back a year. */
export function plantingBedEntryOffsets(
  planting: Pick<Planting, 'cropKey' | 'sowMonth' | 'existing' | 'once' | 'awaitingSowingConfirmation' | 'finishedOnceSowing' | 'growerCycle'>,
  nowMonth: number,
  horizonMonths = 24,
): number[] {
  if (hasGrowerCycleMarker(planting)) return [];
  if (planting.awaitingSowingConfirmation || planting.finishedOnceSowing) return [];
  const crop = cropByKey(planting.cropKey);
  if (!crop || horizonMonths <= 0) return [];
  // The reservation edge, not the working transplant month: these offsets
  // start occupancy bars and the occupancy calendar, which must begin where
  // occupiedMonthsForPlanting begins or a bar painted one month late runs one
  // month past the true bed release.
  const nurseryOffset = crop.transplant ? TRANSPLANT_BED_RESERVED_FROM_MONTHS : 0;
  const first = planting.existing
    ? existingSowOffset(planting.sowMonth, nowMonth) + nurseryOffset
    : ((planting.sowMonth - nowMonth) % 12 + 12) % 12 + nurseryOffset;
  // A one-time starter (`once`) has exactly one occurrence like an existing
  // row, but anchored FORWARD: its sowing has not happened yet. Repeating it
  // annually would paint next year's calendar with a crop no one will plant.
  if (planting.existing || typeof planting.once === 'string') return [first];
  const offsets: number[] = [];
  for (let offset = first; offset < horizonMonths; offset += 12) offsets.push(offset);
  return offsets;
}

/** Whether a saved catalogue row belongs in a forward-looking benchmark. Own
 * cycles require their separate current-context projection. A planned legacy row
 * always does. An existing row only does while its single observed cohort can
 * still hold the bed; a stale, finished crop must not reappear next year as
 * either yield or conflict. Unknown timing stays visible because the app
 * cannot prove that ground is free. */
export function plantingIsActiveOrPlanned(
  planting: Pick<Planting, 'cropKey' | 'sowMonth' | 'existing' | 'awaitingSowingConfirmation' | 'finishedOnceSowing' | 'growerCycle'>,
  nowMonth: number,
): boolean {
  if (hasGrowerCycleMarker(planting)) return false;
  if (planting.awaitingSowingConfirmation || planting.finishedOnceSowing) return false;
  if (!planting.existing) return true;
  const crop = cropByKey(planting.cropKey);
  if (!crop || crop.timingVerified === false) return true;
  const span = occupiedMonthsForPlanting(planting).length;
  const [start] = plantingBedEntryOffsets(planting, nowMonth, 1);
  return span > 0 && start + span - 1 >= 0;
}

/** Rows that can honestly recur in an established annual view. Existing crops
 * are observations, not instructions to plant the same crop every year, and a
 * one-time starter (`once`) is a single first-season bridge by definition. */
export function recurringPlanPlantings(plantings: Planting[]): Planting[] {
  return plantings.filter((planting) =>
    !hasGrowerCycleMarker(planting) && planting.existing !== true && !planting.awaitingSowingConfirmation && !planting.finishedOnceSowing && typeof planting.once !== 'string');
}

/** One overbooked bed, and the plantings actually implicated in its conflict.
 * Internal: the single authority both benchmarkAreaConflictBedLabels and
 * benchmarkAreaConflictDetails read, so the bed the headline names and the
 * crops the list under it names come from one pass over one definition of
 * "this ground does not add up". */
interface BedConflictRecord {
  bedId: string;
  bedLabel: string;
  /** Every planting that takes part in this bed's conflict. */
  plantingIds: Set<string>;
  /** Shares that are not a usable fraction of a bed. */
  invalidShareIds: Set<string>;
  /** Crops whose finish timing is unverified, so their months cannot be tested. */
  unverifiedTimingIds: Set<string>;
}

// Shares are decimal fractions of measured area. A minute rounding difference
// should give the picker and the saved benchmark the same capacity decision.
const BED_SHARE_LIMIT = 1.0001;

/** Beds whose saved planting shares cannot support a defensible yield or value
 * total. A manual plan may deliberately preserve an overbooked draft, but two
 * whole-bed crops standing in the same month cannot both receive a whole-bed
 * benchmark. The app must ask the farmer to resolve the layout rather than
 * guessing which crop loses area or yield. Invalid fractions are conflicts too:
 * they must not enter arithmetic as NaN, zero or negative land.
 *
 * A planting only joins a bed's record if it is part of WHY that bed is
 * flagged: a crop occupying a month where the shares exceed the bed, a crop
 * whose own share is unusable, or an unverified-timing crop whose unknown
 * months could push a verified month over. A crop that stands alone in its own
 * season on a flagged bed is not in the conflict and must not be listed as if
 * it were. */
function benchmarkAreaConflictBeds(
  plantings: Planting[],
  beds: PlanBed[],
  nowMonth?: number,
  period?: { startIndex: number; endIndex: number; originIndex: number },
): BedConflictRecord[] {
  const bedById = new Map(beds.map((bed) => [bed.id, bed]));
  const records = new Map<string, BedConflictRecord>();
  const recordFor = (bedId: string): BedConflictRecord => {
    const existingRecord = records.get(bedId);
    if (existingRecord) return existingRecord;
    const created: BedConflictRecord = {
      bedId,
      bedLabel: bedById.get(bedId)?.label ?? bedId,
      plantingIds: new Set<string>(),
      invalidShareIds: new Set<string>(),
      unverifiedTimingIds: new Set<string>(),
    };
    records.set(bedId, created);
    return created;
  };

  // Rolling-horizon occupancy (offsets from nowMonth, repeating annual plan)
  // when a month is known; year-free calendar months when it is not. Both walks
  // carry the contributing planting ids alongside the share total. An absolute
  // period uses the same walk, but respects saved years and checks only that
  // period; year-free callers keep their existing calendar behavior.
  type OccupiedRow = { id: string; bedId: string; start: number; span: number; fraction: number; existing: boolean; once: boolean };
  const rows: OccupiedRow[] = [];
  const calendarMonths = new Map<string, number[]>();
  const uncertain = new Map<string, { share: number; ids: string[] }>();

  for (const planting of plantings) {
    if (hasGrowerCycleMarker(planting)) continue;
    if (planting.awaitingSowingConfirmation || planting.finishedOnceSowing) continue;
    const bed = bedById.get(planting.bedId);
    if (!bed) continue;
    const datedSow = period ? datedPlantingSowIndex(planting, period.originIndex) : null;
    const datedSpan = period ? occupiedMonthsForPlanting(planting).length : 0;
    const crop = cropByKey(planting.cropKey);
    const datedStart = datedSow === null || !period ? null
      : datedSow + (crop?.transplant ? TRANSPLANT_BED_RESERVED_FROM_MONTHS : 0) - period.startIndex;
    const oneTime = planting.existing === true || planting.once !== undefined || planting.confirmedOnceSowing !== undefined;
    if (period && (datedStart === null || datedStart > period.endIndex - period.startIndex
      || (oneTime && datedSpan > 0 && datedStart + datedSpan - 1 < 0))) continue;
    const fraction = planting.areaFraction ?? 1;
    // A share above a whole bed is flagged as invalid where the rolling walk
    // runs. The year-free walk has always let a RECURRING oversized row through
    // into the month totals instead, which flag it there; that rule is kept.
    // A ONE-TIME row never reaches those totals (it is skipped below), so on the
    // year-free path nothing checked its share at all: a saved `once` row with a
    // share of 2.5 produced no conflict and a kilogram benchmark scaled to two
    // and a half beds, while the rolling path withheld the same plan
    // (independent review of 11 November 2026, Argon F-09 reproduced by Codex).
    // Its own share is therefore checked here.
    const oversized = fraction > BED_SHARE_LIMIT;
    const skippedByYearFreeWalk = typeof planting.once === 'string';
    const invalidShare = !Number.isFinite(fraction) || fraction <= 0
      || (oversized && (nowMonth !== undefined || !!period || skippedByYearFreeWalk));
    if (invalidShare) {
      const record = recordFor(bed.id);
      record.plantingIds.add(planting.id);
      record.invalidShareIds.add(planting.id);
      continue;
    }
    if (crop?.timingVerified === false && hasPlanningYield(crop)) {
      const bucket = uncertain.get(bed.id) ?? { share: 0, ids: [] };
      bucket.share += fraction;
      bucket.ids.push(planting.id);
      uncertain.set(bed.id, bucket);
      continue;
    }
    if (nowMonth !== undefined || period) {
      const span = occupiedMonthsForPlanting(planting).length;
      // Planned cohorts can start up to twelve months ahead (plus nursery
      // lead time). A one-month horizon silently dropped every future crop,
      // so an unknown-timing whole-bed crop appeared not to overlap anything.
      const start = period ? datedStart! : plantingBedEntryOffsets(planting, nowMonth!, 24)[0];
      if (!span || start === undefined) continue;
      const end = start + span - 1;
      if (planting.existing && end < 0) continue;
      rows.push({ id: planting.id, bedId: bed.id, start, span, fraction, existing: planting.existing === true, once: period ? oneTime : typeof planting.once === 'string' });
    } else {
      // A one-time starter is a single dated cohort; folding it into the
      // year-free ANNUAL month totals would report a conflict with ground it
      // only holds once. The rolling walk above handles it honestly.
      if (typeof planting.once === 'string') continue;
      const months = occupiedMonthsForPlanting(planting);
      if (!months.length) continue;
      rows.push({ id: planting.id, bedId: bed.id, start: 0, span: 0, fraction, existing: false, once: false });
      // The year-free walk indexes by calendar month; keep the months on the
      // row rather than recomputing them below.
      calendarMonths.set(planting.id, months);
    }
  }

  const occupancy = new Map<string, number[]>();
  const contributors = new Map<string, Set<string>[]>();

  if (nowMonth !== undefined || period) {
    const maxExistingEnd = rows
      .filter((row) => row.existing)
      .reduce((maximum, row) => Math.max(maximum, row.start + row.span - 1), 0);
    const horizon = period ? period.endIndex - period.startIndex : Math.max(
      24,
      maxExistingEnd,
      ...rows.filter((row) => !row.existing).map((row) => row.start + row.span + 11),
    );
    for (const row of rows) {
      const starts = row.existing || row.once
        ? [row.start]
        : Array.from(
          { length: Math.max(0, Math.floor((horizon - row.start) / 12) + 1) },
          (_, index) => row.start + index * 12,
        );
      const totals = occupancy.get(row.bedId) ?? Array<number>(horizon + 1).fill(0);
      const who = contributors.get(row.bedId) ?? Array.from({ length: horizon + 1 }, () => new Set<string>());
      for (const start of starts) {
        for (let offset = Math.max(0, start); offset <= Math.min(horizon, start + row.span - 1); offset++) {
          totals[offset] += row.fraction;
          who[offset].add(row.id);
        }
      }
      occupancy.set(row.bedId, totals);
      contributors.set(row.bedId, who);
    }
  } else {
    for (const row of rows) {
      const totals = occupancy.get(row.bedId) ?? Array<number>(13).fill(0);
      const who = contributors.get(row.bedId) ?? Array.from({ length: 13 }, () => new Set<string>());
      for (const month of calendarMonths.get(row.id) ?? []) {
        totals[month] += row.fraction;
        who[month].add(row.id);
      }
      occupancy.set(row.bedId, totals);
      contributors.set(row.bedId, who);
    }
  }

  for (const [bedId, totals] of occupancy) {
    const who = contributors.get(bedId) ?? [];
    totals.forEach((share, index) => {
      if (share <= BED_SHARE_LIMIT) return;
      const record = recordFor(bedId);
      for (const id of who[index] ?? []) record.plantingIds.add(id);
    });
  }

  for (const [bedId, bucket] of uncertain) {
    if (!bedById.has(bedId)) continue;
    const totals = occupancy.get(bedId) ?? [];
    const who = contributors.get(bedId) ?? [];
    const crowdedIndexes = totals
      .map((share, index) => (share + bucket.share > BED_SHARE_LIMIT ? index : -1))
      .filter((index) => index >= 0 && (nowMonth !== undefined || period || index > 0));
    if (bucket.share <= BED_SHARE_LIMIT && crowdedIndexes.length === 0) continue;
    const record = recordFor(bedId);
    for (const id of bucket.ids) {
      record.plantingIds.add(id);
      record.unverifiedTimingIds.add(id);
    }
    for (const index of crowdedIndexes) {
      for (const id of who[index] ?? []) record.plantingIds.add(id);
    }
  }

  return [...records.values()].sort((a, b) => a.bedLabel.localeCompare(b.bedLabel) || a.bedId.localeCompare(b.bedId));
}

export function benchmarkAreaConflictBedLabels(
  plantings: Planting[],
  beds: PlanBed[],
  nowMonth?: number,
): string[] {
  return [...new Set(benchmarkAreaConflictBeds(plantings, beds, nowMonth).map((record) => record.bedLabel))]
    .sort((a, b) => a.localeCompare(b));
}

/** The same conflict check, restricted to real dated occupation in one projection period.
 * A one-off conflict today must not erase nine later years of otherwise usable ground. */
export function benchmarkDatedAreaConflictBedLabels(
  plantings: Planting[],
  beds: PlanBed[],
  period: { startIndex: number; endIndex: number; originIndex: number; plantingId?: string },
): string[] {
  const records = benchmarkAreaConflictBeds(plantings, beds, undefined, period)
    .filter(record => !period.plantingId || record.plantingIds.has(period.plantingId));
  return [...new Set(records.map(record => record.bedLabel))]
    .sort((a, b) => a.localeCompare(b));
}

/** Target allocations need the implicated rows, so an unrelated conflict on
 * the same bed cannot erase an otherwise valid dated crop's capacity. */
export function benchmarkDatedAreaConflictPlantingIds(
  plantings: Planting[], beds: PlanBed[],
  period: { startIndex: number; endIndex: number; originIndex: number },
): Set<string> {
  return new Set(benchmarkAreaConflictBeds(plantings, beds, undefined, period)
    .flatMap((record) => [...record.plantingIds]));
}

/**
 * Is the offset-th month of this planting's life ALREADY OVER for an existing crop?
 *
 * The month aggregations below are keyed by year-free calendar month, restated modulo 12 —
 * which is correct for the repeating annual PLAN, but wrong for `existing` (farmer-confirmed,
 * already-growing) crops: an existing crop sown last March that finished harvesting in May
 * kept stamping calendar Mar-May as occupied FOREVER, so the utilization chart said 100% for
 * months in which the Gantt (which resolves existing crops to their real, possibly-past
 * offset and hides finished spans) correctly showed the beds empty. Same phantom put an
 * already-eaten harvest's kilograms into the forward-looking value chart.
 *
 * An existing crop's sow month means its most recent occurrence, never a future
 * sowing; every life-month whose resolved offset lands before today is history.
 * Planned/suggested plantings are never past — they haven't happened yet — and callers that
 * don't pass `nowMonth` keep the pure-cycle behaviour unchanged.
 */
function slotIsPast(
  planting: Pick<Planting, 'sowMonth' | 'existing'>,
  nowMonth: number | undefined,
  offsetFromSow: number,
): boolean {
  if (!nowMonth || planting.existing !== true) return false;
  return existingSowOffset(planting.sowMonth, nowMonth) + offsetFromSow < 0;
}

export interface CropTask {
  /** `${planting.id}:${action}` for one-off work; later harvest-window tasks
   * append `:${offset}`. Stable across recomputation for completion tracking
   * and calendar-event UIDs. */
  id: string;
  /** The owning planting without reverse-parsing `id`. Harvest-window ids end
   * in `:harvest:1`, so stripping `:${action}` from the end does not recover
   * the planting id. */
  plantingId: string;
  /** The planting cohort's recorded sow month. Together with
   * `cohortMonthOffset`, this keeps work on one chronological crop cycle when
   * its harvest crosses December or falls more than a year from today. Older
   * hand-built task objects may omit both and retain month-only behaviour. */
  cohortSowMonth?: number;
  /** Signed month offset from cohort sowing: direct-bed prep is -1, sowing is
   * 0, and later field/harvest work is positive. This is deliberately month
   * precision; it does not invent a day. */
  cohortMonthOffset?: number;
  /** Existing crops anchor to the most recent occurrence of their sow month;
   * planned crops anchor to the next occurrence. */
  cohortExisting?: boolean;
  /** Calendar month marker. Generated now-aware lists keep months in the
   * first twelve months as 1–12, and add 12 for a later occurrence so old
   * screen filters cannot mistake next year's same-named month for this one.
   * Use wrapMonth/taskMonthsFromNow for date arithmetic. */
  month: number;
  bedLabel: string;
  cropName: string;
  /** Lets task-string builders (app/facilitator/crops/page.tsx's taskSentence)
   *  look the crop back up via cropByKey — e.g. to append sowingInstruction's
   *  row/in-row spacing to a sow task — without re-deriving it from cropName. */
  cropKey: string;
  icon: string;
  action: 'prep' | 'sow' | 'transplant' | 'mulch' | 'harvest' | 'terminate-cover' | 'weed-early' | 'weed-mid';
  /** Only set on 'prep' tasks — the ground-prep instruction, which differs by the bed's
   *  kind (PlanBed.kind above): a worked BED gets the compost-and-rest wording, a
   *  field-scale staple PLOT gets the plough/manure wording, because a quarter-hectare
   *  of maize isn't prepped the way a 1.2x3m bed is. Undefined bed kind (i.e. a plain
   *  'bed', including every plan built before PlanBed.kind existed) reads as the bed
   *  wording. */
  prepText?: string;
}

function forwardMonthOffset(month: number, originMonth: number): number {
  return ((wrapMonth(month) - wrapMonth(originMonth)) % 12 + 12) % 12;
}

/** Concrete distance from the current month for one task in its own planting
 * cohort. Independent month resolution can put a next-September sowing's
 * next-November harvest in the *current* November; this cohort anchor makes
 * that harvest 12 months away instead. Planned prep whose ideal prior month
 * has already passed is due now rather than silently rolled eleven months
 * forward. A negative result is only possible for genuinely past work on an
 * already-growing crop. */
export function taskMonthsFromNow(task: CropTask, nowMonth: number): number {
  const hasCohort = Number.isInteger(task.cohortSowMonth)
    && Number.isInteger(task.cohortMonthOffset);
  if (!hasCohort) return forwardMonthOffset(task.month, nowMonth);
  return cohortMonthsFromNow({
    cohortSowMonth: task.cohortSowMonth!,
    cohortMonthOffset: task.cohortMonthOffset!,
    cohortExisting: task.cohortExisting,
  }, nowMonth);
}

function cohortMonthsFromNow(
  cohort: Required<Pick<CropTask, 'cohortSowMonth' | 'cohortMonthOffset'>>
    & Pick<CropTask, 'cohortExisting'>,
  nowMonth: number,
): number {
  const sowOffset = cohort.cohortExisting
    ? existingSowOffset(cohort.cohortSowMonth, nowMonth)
    : forwardMonthOffset(cohort.cohortSowMonth, nowMonth);
  const offset = sowOffset + cohort.cohortMonthOffset;
  return !cohort.cohortExisting && offset < 0 ? 0 : offset;
}

/** Keep the first twelve months as ordinary 1-12 month numbers for existing
 * screen consumers, but do not alias a later occurrence back onto "this
 * month". Values above 12 are timeline markers; wrapMonth recovers the named
 * calendar month for exports. */
function taskMonthMarker(
  calendarMonth: number,
  cohort: Pick<CropTask, 'cohortSowMonth' | 'cohortMonthOffset' | 'cohortExisting'>,
  nowMonth: number | undefined,
): number {
  if (nowMonth === undefined) return wrapMonth(calendarMonth);
  const monthsAway = cohortMonthsFromNow({
    cohortSowMonth: cohort.cohortSowMonth!,
    cohortMonthOffset: cohort.cohortMonthOffset!,
    cohortExisting: cohort.cohortExisting,
  }, nowMonth);
  const namedMonth = wrapMonth(nowMonth + Math.max(0, monthsAway));
  return monthsAway >= 12 ? namedMonth + 12 * Math.floor(monthsAway / 12) : namedMonth;
}

/** Build operational work for a plan. Pass nowMonth for a forward-looking task
 * list: existing plantings are one real crop cycle, so completed harvest or
 * termination months are removed. Omit it only for an undated annual-cycle
 * analysis where all month positions intentionally remain present. */
export function tasksForPlan(plantings: Planting[], beds: PlanBed[], nowMonth?: number): CropTask[] {
  const bedLabel = (bedId: string): string =>
    beds.find((b) => b.id === bedId)?.label ?? 'Unknown bed';
  const bedKind = (bedId: string): PlanBed['kind'] =>
    beds.find((b) => b.id === bedId)?.kind;

  const tasks: CropTask[] = [];

  for (const p of plantings) {
    if (hasGrowerCycleMarker(p)) continue;
    if (p.awaitingSowingConfirmation || p.finishedOnceSowing) continue;
    const crop = cropByKey(p.cropKey);
    if (!crop) continue;
    // Preserve legacy crop records, but never turn an unverified duration into
    // exact prep/weed/termination dates. A verified zero-food cover is allowed:
    // it receives a termination task instead of a fabricated food harvest.
    if (crop.timingVerified === false) continue;
    const label = bedLabel(p.bedId);
    const cohortBase = {
      cohortSowMonth: p.sowMonth,
      cohortExisting: p.existing === true,
    } as const;
    const monthFor = (calendarMonth: number, cohortMonthOffset: number): number =>
      taskMonthMarker(calendarMonth, { ...cohortBase, cohortMonthOffset }, nowMonth);

    // Already-growing crops were sown before the farmer started using the
    // app — bed prep, sowing and the first mulch are already done. Only a
    // genuinely still-ahead field-entry job, harvest or cover termination
    // belongs on the task list; the nowMonth-aware checks below remove work
    // already completed by time itself.
    if (!p.existing) {
      // Preparation is deliberately an assessment, not a universal input
      // prescription. Soil condition, drainage, prior fertility and the crop
      // determine whether cultivation or amendments are needed; telling every
      // farmer to plough and add manure can damage structure or over-fertilise.
      tasks.push({
        id: `${p.id}:prep`,
        plantingId: p.id,
        ...cohortBase,
        cohortMonthOffset: crop.transplant ? 0 : -1,
        month: monthFor(
          crop.transplant ? p.sowMonth : p.sowMonth - 1,
          crop.transplant ? 0 : -1,
        ),
        bedLabel: label,
        cropName: crop.name,
        cropKey: crop.key,
        icon: crop.icon,
        action: 'prep',
        prepText: bedKind(p.bedId) === 'plot'
          ? 'assess soil and drainage; use a soil test or local advice before cultivating or adding amendments'
          : 'assess soil and drainage; use a soil test or local advice before adding amendments',
      });

      tasks.push({
        id: `${p.id}:sow`,
        plantingId: p.id,
        ...cohortBase,
        cohortMonthOffset: 0,
        month: monthFor(p.sowMonth, 0),
        bedLabel: label,
        cropName: crop.name,
        cropKey: crop.key,
        icon: crop.icon,
        action: 'sow',
      });

      // Mulching and weeding remain field observations, not dated generic
      // tasks. Soil cover, weed pressure, crop stage and local practice decide
      // whether and when they are appropriate; the catalog has no authority
      // for a blanket schedule.
    }

    // `existing` settles the SOWING, and with it prep (offset -1 or 0) and the
    // sowing itself (offset 0). It does NOT settle the transplant: that job is
    // stamped a month LATER, at TRANSPLANT_ENTRY_EARLIEST_MONTHS. A settled
    // one-time starter still holding its nursery stamp (see settleOnceRows) has
    // its trays sown and its field entry ahead — gated on `existing` alone,
    // this job vanished on the morning it was to be done. A row the FARMER
    // declared already growing carries no stamp and is untouched: that
    // declaration says the transplant is done, and it is not ours to contradict.
    if (crop.transplant && (p.existing !== true || p.inNursery !== undefined)) {
      tasks.push({
        id: `${p.id}:transplant`,
        plantingId: p.id,
        ...cohortBase,
        cohortMonthOffset: TRANSPLANT_ENTRY_EARLIEST_MONTHS,
        month: monthFor(
          bedEntryMonth(p.sowMonth, crop),
          TRANSPLANT_ENTRY_EARLIEST_MONTHS,
        ),
        bedLabel: label,
        cropName: crop.name,
        cropKey: crop.key,
        icon: crop.icon,
        action: 'transplant',
      });
    }

    const firstHarvest = harvestMonthForCrop(p.sowMonth, crop);
    const maturityOffset = planningMaturityMonths(crop.daysToHarvest)
      + (crop.transplant ? TRANSPLANT_ENTRY_PLANNED_MONTHS : 0);

    // A zero-food cover reaches flowering so it can be cut or rolled down; it
    // is not carried to the kitchen. Calling this a harvest made the field
    // sheet tell a farmer to record kilograms for material that stays in the
    // field as green manure. The catalog invariant permits zero food yield only
    // for declared cover crops, so this branch owns that semantic distinction.
    if (crop.yieldKgPerM2 === 0) {
      if (!slotIsPast(p, nowMonth, maturityOffset)) {
        tasks.push({
          id: `${p.id}:terminate-cover`,
          plantingId: p.id,
          ...cohortBase,
          cohortMonthOffset: maturityOffset,
          month: monthFor(firstHarvest, maturityOffset),
          bedLabel: label,
          cropName: crop.name,
          cropKey: crop.key,
          icon: crop.icon,
          action: 'terminate-cover',
        });
      }
      continue;
    }

    for (let offset = 0; offset <= (crop.harvestWindowMonths ?? 0); offset++) {
      // Existing means the farmer confirmed this crop was sown on the most
      // recent occurrence of its month. Once one of its picking months is over,
      // it is history — do not roll the bare month number forward and tell them
      // to harvest the same planting again next year. Omitting nowMonth retains
      // the pure repeating-cycle view used by plan-level analysis.
      if (slotIsPast(p, nowMonth, maturityOffset + offset)) continue;
      tasks.push({
        id: offset === 0 ? `${p.id}:harvest` : `${p.id}:harvest:${offset}`,
        plantingId: p.id,
        ...cohortBase,
        cohortMonthOffset: maturityOffset + offset,
        month: monthFor(firstHarvest + offset, maturityOffset + offset),
        bedLabel: label,
        cropName: crop.name,
        cropKey: crop.key,
        icon: crop.icon,
        action: 'harvest',
      });
    }
  }

  return tasks.sort((a, b) => {
    if (nowMonth !== undefined) {
      const byTimeline = taskMonthsFromNow(a, nowMonth) - taskMonthsFromNow(b, nowMonth);
      if (byTimeline) return byTimeline;
    }
    return a.month - b.month || a.bedLabel.localeCompare(b.bedLabel);
  });
}

export function estimatedYieldKg(p: Planting, bedAreaM2: number): number {
  // This numeric legacy API reports excluded rows as zero contribution, not
  // a forecast of the grower's harvest. The benchmark separately holds totals.
  if (hasGrowerCycleMarker(p)) return 0;
  if (p.awaitingSowingConfirmation || p.finishedOnceSowing) return 0;
  const crop = cropByKey(p.cropKey);
  if (!crop) return 0;
  return (crop.yieldKgPerM2 ?? 0) * bedAreaM2 * (p.areaFraction ?? 1);
}

/**
 * True only for GENUINE intercropping — a fractional planting whose
 * sow→harvest window actually overlaps, in time, with a DIFFERENT crop on
 * the same bed. A fractional slice that doesn't overlap anything (e.g. one
 * batch of a staggered same-crop succession, sown in its own month with no
 * other crop sharing that window) is bed-SPLITTING over time, not
 * intercropping, and calling it "intercropped" would be a mislabel — the
 * same wrap-safe overlap test as bedOverlapFraction, but keyed to a specific
 * OTHER planting rather than summed across all of them, and explicitly
 * excluding same-cropKey matches (a succession batch isn't "intercropped
 * with itself").
 */
export function isGenuinelyIntercropped(p: Planting, allPlantings: Planting[]): boolean {
  if (hasGrowerCycleMarker(p)) return false;
  if ((p.areaFraction ?? 1) >= 1) return false;
  const crop = cropByKey(p.cropKey);
  if (!crop) return false;
  const pMonths = new Set(occupiedMonthsForPlanting(p));
  return allPlantings.some((other) => {
    if (other.id === p.id || other.bedId !== p.bedId || other.cropKey === p.cropKey) return false;
    return occupiedMonthsForPlanting(other).some((month) => pMonths.has(month));
  });
}

/**
 * Yield is already scaled to each crop's allocated share. No universal
 * intercropping multiplier is applied: without pair, layout and management
 * evidence, any fixed bonus or penalty would be invented precision.
 */
export function estimatedYieldKgAdjusted(p: Planting, bedAreaM2: number, allPlantings: Planting[]): number {
  void allPlantings;
  return estimatedYieldKg(p, bedAreaM2);
}

/**
 * Per-crop breakdown of estimatedYieldKgAdjusted, aggregated across every
 * planting on every bed — same source set as a per-bed breakdown built with
 * `plantings.filter(p => p.bedId === b.id)` over all beds, just grouped by
 * cropKey instead of bedId. Deliberately does NOT exclude `existing`
 * plantings (per-bed totals don't either) so the two are two views of the
 * SAME annual total, not different subsets. Sorted biggest-first: that's
 * the useful reading order for "what am I actually growing most of".
 */
export function yieldByCrop(plantings: Planting[], beds: PlanBed[]): { cropKey: string; name: string; icon: string; kg: number }[] {
  const bedArea = new Map(beds.map((b) => [b.id, b.areaM2]));
  const totals = new Map<string, number>();
  for (const p of plantings) {
    if (hasGrowerCycleMarker(p)) continue;
    const area = bedArea.get(p.bedId);
    if (area === undefined) continue;
    const kg = estimatedYieldKgAdjusted(p, area, plantings);
    totals.set(p.cropKey, (totals.get(p.cropKey) ?? 0) + kg);
  }
  return Array.from(totals.entries())
    .map(([cropKey, kg]) => {
      const crop = cropByKey(cropKey);
      return { cropKey, name: crop?.name ?? cropKey, icon: crop?.icon ?? '🌱', kg };
    })
    .filter((row) => row.kg > 0)
    .sort((a, b) => b.kg - a.kg);
}

/**
 * Crop names that cannot honestly participate in a kg comparison. Keep this
 * question in one place so the screen narrative, dashboard and PDF cannot
 * silently disagree about which crops a displayed total leaves out.
 *
 * A catalog value of zero is different: it marks a non-food cover crop. Only
 * `null` means the food crop has no verified kg/m² benchmark yet.
 */
export function unverifiedYieldCropNames(plantings: Planting[]): string[] {
  const names = new Set<string>();
  for (const planting of plantings) {
    if (hasGrowerCycleMarker(planting)) continue;
    const crop = cropByKey(planting.cropKey);
    if (crop?.yieldKgPerM2 === null) names.add(crop.name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** Crops intentionally recorded as zero FOOD yield because their role is soil
 * cover. This is not the same state as a food crop whose benchmark is null. */
export function nonFoodCropNames(plantings: Planting[]): string[] {
  const names = new Set<string>();
  for (const planting of plantings) {
    if (hasGrowerCycleMarker(planting)) continue;
    const crop = cropByKey(planting.cropKey);
    if (crop?.yieldKgPerM2 === 0) names.add(crop.name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** Sum of every bed and plot's area, in m². The one place this is added up —
 * every other spot that wants "how big is this farm" should call this rather
 * than repeat the `.reduce()`, so a definition change (e.g. excluding a bed
 * kind) only has one call site to fix. */
export function totalGrowingAreaM2(beds: PlanBed[]): number {
  return beds.reduce((sum, bed) => sum + bed.areaM2, 0);
}

export interface PlanYieldBenchmark {
  /** Sum of the conservative crop-cycle benchmarks for mapped plantings whose
   * catalog entries have a verified positive kg/m² value. This is deliberately
   * not assigned to calendar months: the source gives a crop-cycle yield, not
   * a within-window picking curve. */
  /** Null when saved shares overlap/are invalid or mapped own-basis rows need
   * current context. A partial catalogue subtotal must not look like the book. */
  knownKg: number | null;
  byCrop: ReturnType<typeof yieldByCrop>;
  /** Food crops omitted from `knownKg`; absence of a benchmark is not 0 kg. */
  unknownYieldCrops: string[];
  /** Soil covers that correctly contribute 0 food kg. */
  nonFoodCrops: string[];
  /** Resolve these bed layouts before any kg or Rand subtotal is shown. */
  areaConflictBedLabels: string[];
  /** Current own-basis context is absent from this catalogue-only comparison. */
  heldGrowerPlantingIds?: string[];
  /** Every bed and plot's area, m² — the same total `knownKg` is divided by
   * to make `kgPerM2`, so a screen showing both can never show a kg/m² that
   * doesn't match its own kg and its own m² figures. */
  growingAreaM2: number;
  /** `knownKg / growingAreaM2` — a production-density figure, not a separate
   * estimate: it is derived from the same verified benchmark total above, so
   * it inherits every caveat that total already carries (crop-cycle, not
   * annual; excludes unverified and cover crops). Null whenever `knownKg` is
   * null, or the plan has no growing area to divide by. */
  kgPerM2: number | null;
  /** The same `byCrop` rows, partitioned by the KIND of ground each planting
   * sits on: small worked beds (PlanBed.kind absent or 'bed') vs field-scale
   * staple plots (kind 'plot'). Same filtered planting set, same conflict
   * veto, just split — so `byCropBeds` + `byCropPlots` always sum to `byCrop`
   * kg-for-kg, and a screen showing a per-kind density can never disagree
   * with the blended one it sits under. Added 2026-08-22 because a single
   * blended R/m² hides that veg beds and staple plots are DIFFERENT economic
   * animals: maize/dry-bean ground reads at field-crop value per m² by
   * nature, and averaging it into the veg beds makes both numbers
   * meaningless for comparison. */
  byCropBeds: ReturnType<typeof yieldByCrop>;
  byCropPlots: ReturnType<typeof yieldByCrop>;
  /** Partition of `growingAreaM2` by the same kind rule; the two always sum
   * to it. Facts about the beds, so — like growingAreaM2 — unaffected by an
   * area conflict. */
  bedAreaM2: number;
  plotAreaM2: number;
}

/**
 * The one numeric yield summary production views may use. KZN DARD publishes
 * crop-cycle benchmark yields and fresh-picking windows independently; it does
 * not say that a crop's yield arrives evenly across that window. Keeping the
 * total here, with no monthly buckets, prevents a crop-cycle figure from being
 * turned into invented monthly kg or Rand.
 */
export function buildPlanYieldBenchmark(plantings: Planting[], beds: PlanBed[], nowMonth?: number): PlanYieldBenchmark {
  const bedIds = new Set(beds.map((bed) => bed.id));
  const heldGrowerPlantings = plantings.filter(planting => bedIds.has(planting.bedId) && hasGrowerCycleMarker(planting));
  const heldGrowerPlantingIds = heldGrowerPlantings.map(planting => planting.id);
  const mapped = plantings.filter((planting) =>
    !hasGrowerCycleMarker(planting) && bedIds.has(planting.bedId) && !planting.awaitingSowingConfirmation && !planting.finishedOnceSowing
      && (nowMonth === undefined || plantingIsActiveOrPlanned(planting, nowMonth)));
  const areaConflictBedLabels = benchmarkAreaConflictBedLabels(mapped, beds, nowMonth);
  const byCrop = yieldByCrop(mapped, beds);
  const held = areaConflictBedLabels.length > 0 || heldGrowerPlantingIds.length > 0;
  const knownKg = held
    ? null
    : byCrop.reduce((sum, crop) => sum + crop.kg, 0);
  const growingAreaM2 = totalGrowingAreaM2(beds);
  // Partition by the ground's kind. Each planting sits on exactly one bed, so
  // the two subsets are a true partition of `mapped` — never an overlap, never
  // a gap — and their kg totals sum to byCrop's by construction.
  const plotIds = new Set(beds.filter((bed) => bed.kind === 'plot').map((bed) => bed.id));
  const byCropBeds = yieldByCrop(mapped.filter((p) => !plotIds.has(p.bedId)), beds);
  const byCropPlots = yieldByCrop(mapped.filter((p) => plotIds.has(p.bedId)), beds);
  return {
    knownKg,
    // Keep the conflict structurally unable to leak into a value subtotal.
    byCrop: held ? [] : byCrop,
    byCropBeds: held ? [] : byCropBeds,
    byCropPlots: held ? [] : byCropPlots,
    unknownYieldCrops: unverifiedYieldCropNames(mapped),
    nonFoodCrops: nonFoodCropNames(mapped),
    areaConflictBedLabels,
    ...(heldGrowerPlantingIds.length ? { heldGrowerPlantingIds } : {}),
    growingAreaM2,
    bedAreaM2: totalGrowingAreaM2(beds.filter((bed) => bed.kind !== 'plot')),
    plotAreaM2: totalGrowingAreaM2(beds.filter((bed) => bed.kind === 'plot')),
    kgPerM2: knownKg !== null && growingAreaM2 > 0 ? knownKg / growingAreaM2 : null,
  };
}

/** Why one planting is part of a bed's conflict. The screen must be able to
 * say the true thing about each row: a crop sharing months with another is a
 * different problem from a crop whose recorded share is unreadable, or one
 * whose finish timing the app refuses to reason about. */
export type BedAreaConflictReason = 'overlap' | 'invalid-share' | 'unverified-timing';

/** One overbooked bed, with the plantings the farmer has to choose between. */
export interface BedAreaConflict {
  bedId: string;
  bedLabel: string;
  plantings: {
    plantingId: string;
    cropKey: string;
    cropName: string;
    /** Months this planting holds the bed (1-12), entry month first. */
    months: number[];
    areaFraction: number;
    reason: BedAreaConflictReason;
  }[];
}

/**
 * The plantings behind each label benchmarkAreaConflictBedLabels returns, so a
 * screen can say WHICH crops are standing on the same ground instead of only
 * naming the bed. Both read the same benchmarkAreaConflictBeds pass over the
 * same filtered planting set buildPlanYieldBenchmark uses, so the headline
 * warning and the list under it can never disagree — and, since that pass
 * records only the plantings that actually take part in each bed's conflict, a
 * crop growing alone in its own season on a flagged bed is NOT listed as
 * though it were double-booked.
 *
 * Beds are matched by id, never by label: two beds may carry the same label,
 * and only the one that is actually overbooked belongs in this list.
 */
export function benchmarkAreaConflictDetails(
  plantings: Planting[], beds: PlanBed[], nowMonth?: number,
): BedAreaConflict[] {
  const bedIds = new Set(beds.map((bed) => bed.id));
  const mapped = plantings.filter((planting) =>
    !hasGrowerCycleMarker(planting) && bedIds.has(planting.bedId) && !planting.awaitingSowingConfirmation && !planting.finishedOnceSowing
      && (nowMonth === undefined || plantingIsActiveOrPlanned(planting, nowMonth)));
  const byId = new Map(mapped.map((planting) => [planting.id, planting]));
  return benchmarkAreaConflictBeds(mapped, beds, nowMonth)
    .map((record) => ({
      bedId: record.bedId,
      bedLabel: record.bedLabel,
      plantings: [...record.plantingIds]
        .map((id) => byId.get(id))
        .filter((planting): planting is Planting => planting !== undefined)
        .map((planting) => ({
          plantingId: planting.id,
          cropKey: planting.cropKey,
          cropName: cropByKey(planting.cropKey)?.name ?? planting.cropKey,
          months: occupiedMonthsForPlanting(planting),
          areaFraction: planting.areaFraction ?? 1,
          reason: record.invalidShareIds.has(planting.id)
            ? 'invalid-share' as const
            : record.unverifiedTimingIds.has(planting.id)
              ? 'unverified-timing' as const
              : 'overlap' as const,
        }))
        .sort((a, b) => (a.months[0] ?? 0) - (b.months[0] ?? 0) || a.cropName.localeCompare(b.cropName)),
    }))
    .filter((conflict) => conflict.plantings.length > 0);
}

// Whether the crop picker offers bed-SHARING (splitting a bed by fraction —
// intercropping or a manual split) at all. Off by default: sharing a bed
// well needs some gardening judgement (companion compatibility, genuine
// space), so — same reasoning as space-hungry vines defaulting to "grow
// elsewhere" — this is an opt-in the farmer turns on once they want it,
// not a choice offered unprompted on every single crop added. Note this is
// SEPARATE from staggered succession (lib/crop-autosuggest.ts's own
// same-crop bed-thirds staggering, and the manual "half/third/quarter"
// picker use for a NEW succession slot of the SAME crop) — those aren't
// gated by this, only genuinely DIFFERENT crops sharing space are the
// concern this toggle exists for. In practice the picker gates the whole
// fraction-choice UI behind it for simplicity, since re-deriving "is this
// specific pick going to be same-crop-succession or genuine intercropping"
// before the crop is even chosen isn't reliably knowable up front.
const ALLOW_BED_SHARING_KEY = 'imbewu_allow_bed_sharing_v1';

export function loadAllowBedSharing(): boolean {
  if (isSampleMode()) return getSandboxAllowBedSharing();
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(
      activeAccountLocalStorageKey(ALLOW_BED_SHARING_KEY),
    ) === '1';
  } catch {
    return false;
  }
}

export function saveAllowBedSharing(allow: boolean): void {
  if (isSampleMode()) { setSandboxAllowBedSharing(allow); return; }
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      activeAccountLocalStorageKey(ALLOW_BED_SHARING_KEY),
      allow ? '1' : '0',
    );
  } catch {
    // Quota exceeded or storage unavailable — fail silently, same as saveCropPlan.
  }
}

/**
 * Space-hungry crops (vigorous vines, block-planted grains) don't share a
 * bed well — recommend a dedicated area instead of splitting/intercropping.
 * This is an explicit growth-habit list, not a numeric spacing threshold: row
 * spacing does not by itself prove how far a vine will roam beyond the bed.
 */
const SPRAWLING_VINE_KEYS = new Set(['butternut', 'pumpkin', 'watermelon']);

export function isSpaceHungry(crop: CropDef): boolean {
  return SPRAWLING_VINE_KEYS.has(crop.key);
}

interface BedOverlapContext {
  now: { year: number; month: number };
  candidate: Planting;
}

function datedBedReservation(planting: Planting, months: number[], originIndex: number) {
  if (!months.length) return null;
  const sow = datedPlantingSowIndex(planting, originIndex);
  if (sow === null) return null;
  // A missed starter still needs a sowing confirmation if this plan has not
  // yet been reopened and settled for the new month.
  if (planting.once !== undefined && !planting.existing && sow < originIndex) return null;
  // The first occupied month already accounts for the earliest field entry,
  // including November/December tray starts whose reservation crosses years.
  const start = sow + (months[0] - planting.sowMonth + 12) % 12;
  const recurring = !planting.existing && planting.once === undefined && planting.confirmedOnceSowing === undefined;
  return { start, recurring };
}

function bedReservationsInWindow(
  bedId: string, entryMonth: number, harvestEndMonth: number, plantings: Planting[], excludeId?: string,
  context?: BedOverlapContext,
) {
  const originIndex = context ? context.now.year * 12 + context.now.month - 1 : null;
  let indices: number[];
  if (context && originIndex !== null) {
    const months = occupiedMonthsForPlanting(context.candidate);
    const range = datedBedReservation(context.candidate, months, originIndex);
    if (!range) return [];
    // The following occurrence is needed when another recurring crop's first
    // sowing lands after the candidate's first passage through a shared month.
    const starts = range.recurring ? [range.start, range.start + 12] : [range.start];
    indices = starts.flatMap(start => months.map((_, offset) => start + offset))
      .filter(index => index >= originIndex);
  } else {
    const span = (harvestEndMonth - entryMonth + 12) % 12 + 1;
    indices = Array.from({ length: span }, (_, offset) => entryMonth - 1 + offset);
  }

  const slots = indices.map(index => ({ index, month: index % 12 + 1, share: 0, crops: new Set<string>() }));
  for (const planting of plantings) {
    if (planting.bedId !== bedId || planting.id === excludeId) continue;
    const crop = cropByKey(planting.cropKey);
    const months = occupiedMonthsForPlanting(planting);
    const share = planting.areaFraction ?? 1;
    if (!crop || !months.length || !Number.isFinite(share) || share <= 0) continue;
    const range = originIndex === null ? null : datedBedReservation(planting, months, originIndex);
    for (const slot of slots) {
      let held = false;
      if (originIndex === null) {
        held = months.includes(slot.month);
      } else if (range && slot.index >= range.start) {
        const offset = slot.index - range.start;
        held = (range.recurring ? offset % 12 : offset) < months.length;
      }
      if (!held) continue;
      slot.share += share;
      slot.crops.add(crop.name);
    }
  }
  return slots;
}

/** Highest share already committed in any one month of the proposed window.
 * Shares occupied by different successions in different months cannot be added. */
export function bedOverlapFraction(
  bedId: string, entryMonth: number, harvestEndMonth: number, plantings: Planting[], excludeId?: string,
): number {
  const slots = bedReservationsInWindow(bedId, entryMonth, harvestEndMonth, plantings, excludeId);
  return Math.max(0, ...slots.map(slot => slot.share));
}

/** What to tell the farmer before a planting is added onto ground another crop
 * is already holding. */
export interface BedOverlapWarning {
  /** Highest share of the bed the other crops hold at the same time. */
  committedFraction: number;
  /** Peak share once the new planting is added. */
  totalFraction: number;
  /** The crops already in the way, named, alphabetical for a stable sentence. */
  cropNames: string[];
  /**
   * One entry per crop already in the way, with the months THAT crop shares
   * with the new one — never a union across crops. A union reads as a single
   * span and can be wider than any real clash ("Cabbage and Dry beans in
   * Nov–Feb" when cabbage only clashes in Nov and beans only in Feb), which is
   * a sentence the farmer cannot check against the chart above it.
   */
  clashes: { cropName: string; months: number[] }[];
}

/**
 * The overlap warning for a planting about to be added or edited — for ANY
 * share of the bed, whole or fractional. `addedFraction` is what the farmer is
 * about to commit (1 for a whole bed). Returns null when the bed can carry it.
 *
 * This is a warning, never a block: a farmer may know something the mapped
 * areas do not, and the app has always let them record it.
 */
export function bedOverlapWarning(
  bedId: string,
  entryMonth: number,
  harvestEndMonth: number,
  addedFraction: number,
  plantings: Planting[],
  excludeId?: string,
  context?: BedOverlapContext,
): BedOverlapWarning | null {
  const slots = bedReservationsInWindow(bedId, entryMonth, harvestEndMonth, plantings, excludeId, context);
  const committedFraction = Math.max(0, ...slots.map(slot => slot.share));
  const totalFraction = committedFraction + addedFraction;
  if (!(totalFraction > BED_SHARE_LIMIT) || committedFraction === 0) return null;

  const monthsByCrop = new Map<string, Set<number>>();
  for (const slot of slots) {
    // Sharing ground is only a clash in the months its actual commitments exceed capacity.
    if (slot.share + addedFraction <= BED_SHARE_LIMIT) continue;
    for (const name of slot.crops) {
      const months = monthsByCrop.get(name) ?? new Set<number>();
      months.add(slot.month);
      monthsByCrop.set(name, months);
    }
  }
  const cropNames = [...monthsByCrop.keys()].sort((a, b) => a.localeCompare(b));
  return {
    committedFraction,
    totalFraction,
    cropNames,
    clashes: cropNames.map((cropName) => ({
      cropName,
      months: [...monthsByCrop.get(cropName)!],
    })),
  };
}

/** Whether numeric overlap excludes unknown timing or a grower cycle needing
 * its own current context. Callers must surface this instead of presenting the
 * returned fraction as a complete occupancy answer. */
export function bedHasUnverifiedTiming(
  bedId: string,
  plantings: Planting[],
  excludeId?: string,
): boolean {
  return plantings.some((planting) =>
    planting.bedId === bedId
    && planting.id !== excludeId
    && (hasGrowerCycleMarker(planting) || cropByKey(planting.cropKey)?.timingVerified === false));
}

/**
 * If a farmer can't get hold of a crop (no seed, wrong season locally, etc)
 * and wants to remove it, suggest the best same-food-group replacement
 * instead of leaving them to search the whole catalog themselves. Prefers a
 * crop not already growing elsewhere in the plan (keeps variety rather than
 * doubling down on something already covered), falling back to any
 * same-group crop if every option is already in use. Ranked by yieldKgPerM2
 * as a simple "generally worthwhile" proxy — the farmer still picks via Edit
 * if they want something else.
 */
export function suggestSubstituteCrop(planting: Planting, allPlantings: Planting[]): CropDef | null {
  if (hasGrowerCycleMarker(planting)) return null;
  const current = cropByKey(planting.cropKey);
  if (!current) return null;
  const group = nutritionGroupOf(current);
  const usedKeys = new Set(allPlantings.filter((p) => p.id !== planting.id).map((p) => p.cropKey));
  const candidates = CROPS.filter((c) => c.key !== current.key && hasPlanningYield(c) && nutritionGroupOf(c) === group);
  if (!candidates.length) return null;
  const fresh = candidates.filter((c) => !usedKeys.has(c.key));
  const pool = fresh.length ? fresh : candidates;
  return [...pool].sort((a, b) => {
    const aYield = hasPlanningYield(a) ? a.yieldKgPerM2 : -1;
    const bYield = hasPlanningYield(b) ? b.yieldKgPerM2 : -1;
    // A less common crop (mung bean, soybean…) is offered only when no familiar one fits.
    const aRare = Number(foodGroupOf(a) === 'less_common');
    const bRare = Number(foodGroupOf(b) === 'less_common');
    return aRare - bRare || bYield - aYield;
  })[0];
}

export function nextValidSowMonth(crop: CropDef, pattern: RainPattern, fromMonth: number): number {
  const months = crop.sowMonths[pattern];
  if (!months || months.length === 0) return wrapMonth(fromMonth);
  const sorted = [...months].sort((a, b) => a - b);
  const found = sorted.find((m) => m >= fromMonth);
  return found !== undefined ? found : sorted[0];
}

/**
 * Planting-material bill of quantities. Field spacing can support an
 * approximate FINAL stand count, and living material bought by the piece can
 * use that count. It cannot, by itself, support an exact botanical-seed buying
 * quantity: direct-seeding rates vary by crop, seed lot, germination, sowing
 * method and the amount later thinned out.
 *
 * KZN DARD's 10-15% statement is in the OPEN SEEDBED section of Plant
 * Establishment, immediately after seedbed rates. It does not establish a
 * universal direct-field allowance, and Table 5 instead publishes
 * crop-specific direct-seeding rates. Applying 15% to every final stand
 * materially under-bought crops such as lettuce and Swiss chard. Botanical
 * seed therefore carries `count: null` until a crop-specific, primary-source
 * seeding-rate model is added. Living material also carries `count: null`
 * where both spacing axes are not verified; internal layout estimates must
 * not become a farmer-facing order.
 * Source: https://www.kzndard.gov.za/images/Documents/Horticulture/Veg_prod/plant_establishment.pdf
 */
export interface SeedBoqRow {
  cropKey: string;
  cropName: string;
  icon: string;
  unit: string;
  /** Pieces to buy only when the material and both spacing axes are verified.
   * Sourced field-weight rows use countRange in kilograms, never a piece count. */
  count: number | null;
  /** Sourced-spacing piece range, or kilograms for sourced-weight-range.
   * Null for packet seed without a sourced rate and unverified layouts. */
  countRange: readonly [number, number] | null;
  /** Why count is numeric or deliberately withheld. */
  quantityStatus: 'counted-pieces' | 'counted-piece-range' | 'packet-rate-required' | 'spacing-confirmation-required' | 'sourced-weight-range';
  /** Representative midpoint estimate retained for sorting/backwards-compatible
   * arithmetic; farmer-facing copy must prefer finalPlantPositionsRange. */
  finalPlantPositions: number;
  /** Approximate mature-position range from mapped area and published spacing bounds. */
  finalPlantPositionsRange: readonly [number, number];
}

export interface SeedBoqBatch extends SeedBoqRow {
  /** One independently timed purchase/sowing cohort. */
  sowMonth: number;
  bedIds: string[];
  /** This cohort's trays are already sown — only the ready-grown-seedling route
   *  is left. NEVER merged with a planned cohort of the same crop and month:
   *  that one is a whole year away. */
  inNursery: boolean;
}

// A few catalog crops aren't grown from botanical seed at all — their own
// catalog `note` says so (sweet potato: "rooted slips, not seed"; potato:
// "certified seed potatoes"). Calling the BOQ row "seeds" for these is a
// real, farmer-facing wrong-material mistake; unlike botanical direct seed,
// these pieces can be counted against final planting positions.
const PROPAGATION_UNIT: Record<string, string> = {
  'sweet-potato': 'slips',
  potato: 'seed potatoes',
  garlic: 'cloves',
  // KZN DARD Plant Establishment names Madumbe (corms); DAFF's Amadumbe
  // brochure says propagation is from whole tubers or corm cuttings.
  amadumbe: 'corms',
};

/**
 * Pure helper to read known non-botanical planting-material units from the existing
 * dictionary. Direct-field seed planning must share these existing material distinctions
 * without duplicating the mapping or treating nursery absence as proof of seed material.
 * Returns null if the crop key is not an existing mapped vegetative exception.
 */
export function knownVegetativePropagationUnit(cropKey: unknown): string | null {
  if (typeof cropKey === 'string' && Object.hasOwn(PROPAGATION_UNIT, cropKey)) {
    return PROPAGATION_UNIT[cropKey];
  }
  return null;
}

/**
 * Canonical cohort-level calculation shared by the screen total and buying
 * schedule. Splits of the same crop sown in the same month aggregate before
 * rounding; genuinely separate succession months remain separate purchases.
 */
export function seedBoqBatchesForPlan(plantings: Planting[], beds: PlanBed[]): SeedBoqBatch[] {
  const rawByBatch = new Map<string, {
    cropKey: string;
    sowMonth: number;
    inNursery: boolean;
    rawCount: number;
    rawMinimum: number;
    rawMaximum: number;
    areaM2: number;
    bedIds: Set<string>;
  }>();
  for (const p of plantings) {
    if (hasGrowerCycleMarker(p)) continue;
    // An established cohort has nothing left to buy. A cohort still in the
    // nursery does — the farmer buying ready-grown seedlings has not bought
    // them yet, and this is the month the plan stages them for. No nowMonth
    // here: settleOnceRows at load is the single time authority for that stamp.
    if (p.awaitingSowingConfirmation || p.finishedOnceSowing || (p.existing && p.inNursery === undefined)) continue;
    const crop = cropByKey(p.cropKey);
    const bed = beds.find((b) => b.id === p.bedId);
    if (!crop || !bed) continue;
    // A planting-material list is a new purchase instruction. Do not turn a
    // legacy crop with unverified timing into a fresh order.
    if (crop.timingVerified === false) continue;
    // A published field rate buys seed by weight. A transplant nursery is not
    // the field area, so a field rate must never be applied to its tray order.
    if (crop.transplant && crop.seedRateKgPerHaRange !== undefined) continue;
    const fraction = p.areaFraction ?? 1;
    const areaM2 = bed.areaM2 * fraction;
    if (!Number.isFinite(areaM2) || areaM2 <= 0 || fraction > 1) continue;
    // plantsPerM2 is the ONLY place a final-stand density is decided — the same
    // helper sowingInstruction prints from, so the position estimate and the
    // spacing on the page can never disagree again (see crop-catalog.ts).
    const rawCount = areaM2 * plantsPerM2(crop);
    const [minimumDensity, maximumDensity] = plantsPerM2Range(crop);
    const sowMonth = wrapMonth(p.sowMonth);
    const inNursery = p.inNursery !== undefined;
    // A nursery cohort and a planned cohort sharing a crop and a month number
    // are a YEAR apart, not one purchase — see SeedBoqBatch.inNursery.
    const key = `${crop.key}::${sowMonth}::${inNursery ? 'nursery' : 'ahead'}`;
    const batch = rawByBatch.get(key) ?? {
      cropKey: crop.key,
      sowMonth,
      inNursery,
      rawCount: 0,
      rawMinimum: 0,
      rawMaximum: 0,
      areaM2: 0,
      bedIds: new Set<string>(),
    };
    batch.areaM2 += areaM2;
    batch.rawCount += rawCount;
    batch.rawMinimum += areaM2 * minimumDensity;
    batch.rawMaximum += areaM2 * maximumDensity;
    batch.bedIds.add(bed.id);
    rawByBatch.set(key, batch);
  }
  return [...rawByBatch.values()]
    .map(({ cropKey, sowMonth, inNursery, rawCount, rawMinimum, rawMaximum, areaM2, bedIds }) => {
      const crop = cropByKey(cropKey)!;
      if (crop.seedRateKgPerHaRange !== undefined) {
        const [minimumRate, maximumRate] = crop.seedRateKgPerHaRange;
        return {
          cropKey, cropName: crop.name, icon: crop.icon, unit: 'kg seed',
          count: null,
          countRange: [areaM2 * minimumRate / 10_000, areaM2 * maximumRate / 10_000] as const,
          quantityStatus: 'sourced-weight-range' as const,
          finalPlantPositions: 0, finalPlantPositionsRange: [0, 0] as const,
          sowMonth, bedIds: [...bedIds], inNursery,
        };
      }
      const unit = knownVegetativePropagationUnit(cropKey) ?? (crop.transplant ? 'seedlings' : 'seeds');
      const finalPlantPositions = Math.max(1, Math.round(rawCount));
      const minimumPositions = Math.max(1, Math.floor(rawMinimum));
      const maximumPositions = Math.max(minimumPositions, Math.ceil(rawMaximum));
      const finalPlantPositionsRange = [minimumPositions, maximumPositions] as const;
      const spacingIsRange = minimumPositions !== maximumPositions;
      const quantityStatus: SeedBoqRow['quantityStatus'] = crop.fieldSpacingVerified === false
        ? 'spacing-confirmation-required'
        : unit === 'seeds'
          ? 'packet-rate-required'
          : spacingIsRange
            ? 'counted-piece-range'
            : 'counted-pieces';
      return {
        cropKey,
        cropName: crop.name,
        icon: crop.icon,
        unit,
        count: quantityStatus === 'counted-pieces' ? finalPlantPositions : null,
        countRange: quantityStatus === 'counted-piece-range' ? finalPlantPositionsRange : null,
        quantityStatus,
        finalPlantPositions,
        finalPlantPositionsRange,
        sowMonth,
        bedIds: [...bedIds],
        inNursery,
      };
    })
    .sort((a, b) => a.sowMonth - b.sowMonth || a.cropName.localeCompare(b.cropName));
}

export function seedBoqForPlan(plantings: Planting[], beds: PlanBed[]): SeedBoqRow[] {
  const byCrop = new Map<string, SeedBoqRow>();
  for (const batch of seedBoqBatchesForPlan(plantings, beds)) {
    const existing = byCrop.get(batch.cropKey);
    if (existing) {
      existing.finalPlantPositions += batch.finalPlantPositions;
      existing.finalPlantPositionsRange = [
        existing.finalPlantPositionsRange[0] + batch.finalPlantPositionsRange[0],
        existing.finalPlantPositionsRange[1] + batch.finalPlantPositionsRange[1],
      ];
      // An exact batch is a degenerate range. A later or earlier batch of the
      // same planting material may need a range after per-month rounding.
      if (existing.quantityStatus === 'counted-piece-range' || batch.quantityStatus === 'counted-piece-range') {
        existing.quantityStatus = 'counted-piece-range';
        existing.count = null;
        existing.countRange = existing.finalPlantPositionsRange;
        continue;
      }
      if (existing.count !== null && batch.count !== null) existing.count += batch.count;
      else existing.count = null;
      if (existing.countRange !== null && batch.countRange !== null) {
        existing.countRange = [
          existing.countRange[0] + batch.countRange[0],
          existing.countRange[1] + batch.countRange[1],
        ];
      } else {
        existing.countRange = null;
      }
      continue;
    }
    byCrop.set(batch.cropKey, {
      cropKey: batch.cropKey,
      cropName: batch.cropName,
      icon: batch.icon,
      unit: batch.unit,
      count: batch.count,
      countRange: batch.countRange,
      quantityStatus: batch.quantityStatus,
      finalPlantPositions: batch.finalPlantPositions,
      finalPlantPositionsRange: batch.finalPlantPositionsRange,
    });
  }
  return [...byCrop.values()].sort((a, b) =>
    b.finalPlantPositions - a.finalPlantPositions || a.cropName.localeCompare(b.cropName));
}

/** "butternut", "butternut and maize", "butternut, maize and dry beans". Names
 * come from the catalog, which capitalises them; a mid-sentence list must not.
 * Safe for every name that currently reaches it — if a crop whose name carries a
 * proper noun ("Swiss chard") ever gains a sourced shelf life, it needs a
 * capital-preserving branch here rather than this blanket lowercase. */
function namesSentence(names: readonly string[]): string {
  const lower = names.map((name) => name.charAt(0).toLowerCase() + name.slice(1));
  if (lower.length <= 1) return lower[0] ?? '';
  return `${lower.slice(0, -1).join(', ')} and ${lower[lower.length - 1]}`;
}

/** The same list at the START of a sentence, so the first name keeps its capital. */
function namesSentenceCapitalised(names: readonly string[]): string {
  const sentence = namesSentence(names);
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/**
 * "Apr-Jun", "Apr, Jul", "Apr-May, Aug". Contiguous months collapse into a
 * range; the gaps between them stay visible, because a farmer told "Apr-Aug"
 * about a set that skips June has been told the wrong thing about June.
 * Input must be ascending months of a single stretch (a run read left to right).
 */
function monthRunsLabel(monthsAscending: readonly number[]): string {
  const runs: number[][] = [];
  for (const month of monthsAscending) {
    const last = runs[runs.length - 1];
    if (last && (last[last.length - 1] % 12) + 1 === month) last.push(month);
    else runs.push([month]);
  }
  return runs
    .map((run) => (run.length === 1
      ? MONTHS_SHORT[run[0] - 1]
      : `${MONTHS_SHORT[run[0] - 1]}-${MONTHS_SHORT[run[run.length - 1] - 1]}`))
    .join(', ');
}

/**
 * A short, deterministic (no LLM — same rules-engine philosophy as
 * lib/crop-autosuggest.ts: instant, offline, and every line is directly
 * traceable to the plan's own numbers) year-ahead narrative: known benchmark
 * crop-cycle comparison, fresh-availability gaps, and the biggest benchmarked
 * crop. It never allocates a crop-cycle yield to months: a picking window says
 * when a crop may be fresh, not how many kilograms arrive in each month.
 * Works for ANY plan (auto-suggested or hand-built) since it only reads the
 * plantings themselves, not the auto-suggest questionnaire answers.
 */
export interface YearReportOptions {
  /** A dated calendar already answers when food is available; an annual comparison must not contradict it. */
  includeCalendarNarrative?: boolean;
}

export function buildYearReport(plantings: Planting[], beds: PlanBed[], options: YearReportOptions = {}): string[] {
  const bedIds = new Set(beds.map((bed) => bed.id));
  if (plantings.some(planting => bedIds.has(planting.bedId) && hasGrowerCycleMarker(planting))) {
    return ['Some saved cycles use your own dated estimates. This catalogue comparison is unavailable until their current site and measured growing space are checked.'];
  }
  const toPlant = plantings.filter((p) => !p.existing && !p.awaitingSowingConfirmation && !p.finishedOnceSowing && bedIds.has(p.bedId) && cropByKey(p.cropKey));
  if (!toPlant.length) return [];
  const unknownYieldCrops = unverifiedYieldCropNames(toPlant);
  const nonFoodCrops = nonFoodCropNames(toPlant);

  const benchmark = buildPlanYieldBenchmark(toPlant, beds);
  const totalKg = benchmark.knownKg;
  if (totalKg === null) {
    return [
      `No kilogram or value total is shown because ${benchmark.areaConflictBedLabels.join(', ')} ${benchmark.areaConflictBedLabels.length === 1 ? 'has' : 'have'} overlapping or invalid planting shares. Resolve the bed layout instead of guessing which crop loses space.`,
    ];
  }
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const freshAvailability = buildFoodAvailability(toPlant, beds);
  const freshMonths = months.filter((month) =>
    freshAvailability[month].some((item) => item.status === 'fresh'));
  if (totalKg <= 0) {
    const reasons: string[] = [];
    if (unknownYieldCrops.length) {
      reasons.push(`${unknownYieldCrops.join(', ')} ${unknownYieldCrops.length === 1 ? 'has' : 'have'} no verified kg/m² benchmark, so treating ${unknownYieldCrops.length === 1 ? 'it' : 'them'} as 0kg would be false`);
    }
    if (nonFoodCrops.length) {
      reasons.push(`${nonFoodCrops.join(', ')} ${nonFoodCrops.length === 1 ? 'is a soil-cover crop' : 'are soil-cover crops'} recorded as 0 food kg, not as a failed harvest`);
    }
    return reasons.length
      ? [`No kilogram food-yield total is shown for this plan. ${reasons.join('; ')}.`]
      : [];
  }
  const quietMonths = months.filter((month) => !freshMonths.includes(month));

  const paragraphs: string[] = [];
  paragraphs.push(
    `For crops with a verified kg/m² benchmark, the new bed crop cycles in this comparison total about ${totalKg.toFixed(0)}kg in the conservative commercial comparison. `
    + 'No monthly kilogram split is shown because the benchmark source does not say how yield is distributed within each fresh-picking window. This is not a household or farm-yield guarantee.',
  );

  if (unknownYieldCrops.length) {
    paragraphs.push(`${unknownYieldCrops.join(', ')} ${unknownYieldCrops.length === 1 ? 'has' : 'have'} no verified kg/m² benchmark and ${unknownYieldCrops.length === 1 ? 'is' : 'are'} excluded from every kilogram total; ${unknownYieldCrops.length === 1 ? 'it is' : 'they are'} not being counted as 0kg.`);
  }

  if (nonFoodCrops.length) {
    paragraphs.push(`${nonFoodCrops.join(', ')} ${nonFoodCrops.length === 1 ? 'is a soil-cover crop' : 'are soil-cover crops'} and ${nonFoodCrops.length === 1 ? 'is' : 'are'} excluded from the food-yield total as 0 food kg, not counted as a failed harvest.`);
  }

  if (options.includeCalendarNarrative !== false && quietMonths.length) {
    // Group into contiguous runs (wrap-safe) so "Jun, Jul, Aug" reads as one
    // stretch rather than three separate mentions.
    const runs: number[][] = [];
    for (const m of quietMonths) {
      const last = runs[runs.length - 1];
      if (last && (last[last.length - 1] % 12) + 1 === m) last.push(m);
      else runs.push([m]);
    }
    if (runs.length > 1 && runs[0][0] === 1 && runs[runs.length - 1].at(-1) === 12) {
      const first = runs.shift()!;
      runs[runs.length - 1].push(...first);
    }
    const longestRun = runs.reduce((best, r) => (r.length > best.length ? r : best), runs[0]);
    const label = longestRun.length === 1
      ? MONTHS_SHORT[longestRun[0] - 1]
      : `${MONTHS_SHORT[longestRun[0] - 1]}-${MONTHS_SHORT[longestRun.at(-1)! - 1]}`;
    // THE CONTRADICTION THIS FIXES: this paragraph read only the 'fresh' half of
    // buildFoodAvailability, so it announced a hungry stretch across months in
    // which the SAME plan's own storage tail was still running — measured at
    // 47.7% of generated plans on 2026-08-20. The stored half is not a second
    // opinion; it is the same function's other status, and a farmer told
    // "nothing is due for picking Apr-Jul" while the plan's butternut is sitting
    // cured in the shed has been told something false about their own year.
    const coveredMonths = longestRun.filter((month) =>
      freshAvailability[month].some((item) => item.status === 'stored'));
    const storedNames = [...new Set(
      coveredMonths.flatMap((month) => freshAvailability[month]
        .filter((item) => item.status === 'stored')
        .map((item) => item.name)),
    )].sort((a, b) => a.localeCompare(b));
    paragraphs.push(
      `No verified fresh-picking window is scheduled around ${label}. This describes the repeating new bed crop cycles only; crops already growing, trees and animal food are outside this comparison. Check the dated calendar for actual picking months.`
      + (coveredMonths.length
        ? ` Stored ${namesSentence(storedNames)} should still be usable in ${monthRunsLabel(coveredMonths)} if ${storedNames.length === 1 ? 'it was' : 'they were'} kept under the storage conditions ${storedNames.length === 1 ? 'its shelf life assumes' : 'their shelf lives assume'}.`
        : '')
      + (unknownYieldCrops.length ? ' Crops with unavailable yield benchmarks may still be harvested in that period.' : ''),
    );
  }

  // A plan that stores food should say so whether or not it has a quiet stretch:
  // the shelf life and the conditions it depends on are the whole point, and
  // until now they reached the farmer as a gold bar on one chart and nothing
  // else. Deliberately makes no claim about HOW LONG or about covering any
  // particular month: this paragraph also prints on paper, where the per-crop
  // shelf life and conditions are not one tap away, so it must not point at a
  // screen the reader may not be looking at.
  const storedCropNames = [...new Set(
    months.flatMap((month) => freshAvailability[month]
      .filter((item) => item.status === 'stored')
      .map((item) => item.name)),
  )].sort((a, b) => a.localeCompare(b));
  if (options.includeCalendarNarrative !== false && storedCropNames.length) {
    const conditionsClause = storedCropNames.length === 1
      ? 'The shelf life this plan uses assumes particular storage conditions, and does not hold if they are not met.'
      : 'The shelf life this plan uses assumes particular storage conditions for each of those crops, and does not hold if they are not met.';
    paragraphs.push(
      `${namesSentenceCapitalised(storedCropNames)} can be kept after harvest instead of being eaten straight away. ${conditionsClause}`,
    );
  }

  const topCrop = benchmark.byCrop[0];
  if (topCrop && topCrop.kg > 0) {
    paragraphs.push(`Within the benchmark comparison, ${topCrop.name} is the biggest crop-cycle total at ~${topCrop.kg.toFixed(0)}kg. Confirm the actual harvest and household demand before treating any amount as surplus to sell or preserve.`);
  }

  // Multiple DISTINCT sow months on one bed are worth surfacing, but month-
  // resolution cannot prove that cohorts are only a few weeks apart or that
  // harvest will be continuous. Duplicate rows in one month are not a
  // succession at all.
  const cohortMonths = new Map<string, { bedId: string; cropKey: string; months: Set<number> }>();
  for (const p of toPlant) {
    const key = `${p.bedId}\u0000${p.cropKey}`;
    const entry = cohortMonths.get(key) ?? {
      bedId: p.bedId,
      cropKey: p.cropKey,
      months: new Set<number>(),
    };
    entry.months.add(p.sowMonth);
    cohortMonths.set(key, entry);
  }
  const multiMonthCohorts = [...cohortMonths.values()].filter((entry) => entry.months.size >= 2);
  const staggeredExample = multiMonthCohorts[0];
  // Count BEDS, not bed+crop pairings. One bed with several multi-month crop
  // patterns is still one bed.
  const staggeredBeds = new Set(multiMonthCohorts.map((entry) => entry.bedId));
  if (staggeredExample) {
    const crop = cropByKey(staggeredExample.cropKey);
    if (crop) {
      const otherBeds = [...staggeredBeds].filter((bedId) => bedId !== staggeredExample.bedId).length;
      const others = otherBeds > 0
        ? `; ${otherBeds} other bed${otherBeds > 1 ? 's also have' : ' also has'} crops in multiple sowing months`
        : '';
      const bedLabel = beds.find((bed) => bed.id === staggeredExample.bedId)?.label ?? 'One bed';
      // Bed-first, so a plural crop name ("Peppers") never needs a singular verb.
      paragraphs.push(`${bedLabel} has ${crop.name.charAt(0).toLowerCase() + crop.name.slice(1)} sown in ${staggeredExample.months.size} different months${others}. This is a month-level timing pattern, not a guarantee of uninterrupted harvest.`);
    }
  }

  return paragraphs;
}

export type FoodAvailabilityStatus = 'fresh' | 'stored';

export interface FoodAvailabilityItem {
  cropKey: string;
  name: string;
  icon: string;
  status: FoodAvailabilityStatus;
}

/**
 * What is freshly harvestable in each month, plus storage only where the
 * catalog has a sourced duration and named conditions. A bare shelf-life
 * constant is not enough: cultivar, curing, moisture, pests and container
 * change whether food remains usable.
 *
 * Includes existing (already-growing) plantings, not just new ones — this
 * This is an availability guide, not a food-security or sufficiency claim.
 * By default, 1-indexed ([0] unused, months are 1-12). With horizonMonths,
 * returns that many zero-based slots starting at the required nowMonth.
 */
export function buildFoodAvailability(plantings: Planting[], beds: PlanBed[], nowMonth?: number, horizonMonths?: number): FoodAvailabilityItem[][] {
  const byMonth: Map<string, FoodAvailabilityStatus>[] = Array.from({ length: horizonMonths ?? 13 }, () => new Map());
  for (const p of plantings) {
    if (hasGrowerCycleMarker(p)) continue;
    if (p.awaitingSowingConfirmation || p.finishedOnceSowing) continue;
    const crop = cropByKey(p.cropKey);
    const bed = beds.find((b) => b.id === p.bedId);
    // Soil covers are not food, and an unverified duration cannot support a
    // fresh-availability month. Both used to make legacy oats appear as food
    // exactly 100 days after sowing.
    if (!crop || !bed || crop.timingVerified === false || crop.yieldKgPerM2 === 0) continue;
    const maturityOffset = planningMaturityMonths(crop.daysToHarvest)
      + (crop.transplant ? TRANSPLANT_ENTRY_PLANNED_MONTHS : 0);
    const freshSpan = crop.harvestWindowMonths ?? 0;
    for (let off = 0; off <= freshSpan; off++) {
      // Fresh months an existing crop already delivered are over. A storage
      // tail is added below only when the catalog carries sourced conditions.
      for (const slot of chartSlotsForPlanting(p, maturityOffset + off, nowMonth, horizonMonths)) {
        byMonth[slot].set(crop.key, 'fresh');
      }
    }
    const storageSpan = crop.storageMonths ?? 0;
    for (let off = 1; off <= storageSpan; off++) {
      for (const slot of chartSlotsForPlanting(p, maturityOffset + freshSpan + off, nowMonth, horizonMonths)) {
        if (byMonth[slot].get(crop.key) !== 'fresh') byMonth[slot].set(crop.key, 'stored');
      }
    }
  }
  return byMonth.map((map) =>
    [...map.entries()]
      .map(([cropKey, status]) => {
        const crop = cropByKey(cropKey)!;
        return { cropKey, name: crop.name, icon: crop.icon, status };
      })
      .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'fresh' ? -1 : 1)),
  );
}

/** Calendar readers use 1–12. The rolling charts instead request a horizon
 * and receive zero-based offsets from nowMonth, just like the planting bars.
 * Repeating a 13-slot calendar array across two years resurrects one-off crops
 * and puts a future planting's harvest before its sowing. Keep the existing
 * timing calculations, but place their results at the same occurrences as
 * the bed timeline. With a horizon, nowMonth is required. */
function chartSlotsForPlanting(planting: Planting, offsetFromSow: number, nowMonth?: number, horizonMonths?: number): number[] {
  if (hasGrowerCycleMarker(planting)) return [];
  if (horizonMonths === undefined) {
    return slotIsPast(planting, nowMonth, offsetFromSow)
      ? [] : [wrapMonth(planting.sowMonth + offsetFromSow)];
  }
  if (nowMonth === undefined) throw new Error('A rolling crop chart needs its starting month');
  const crop = cropByKey(planting.cropKey);
  if (!crop || !Number.isInteger(planting.sowMonth) || planting.sowMonth < 1 || planting.sowMonth > 12) return [];
  const nurseryOffset = crop.transplant ? TRANSPLANT_BED_RESERVED_FROM_MONTHS : 0;
  return plantingBedEntryOffsets(planting, nowMonth, horizonMonths)
    .map((entry) => entry - nurseryOffset + offsetFromSow)
    .filter((slot) => slot >= 0 && slot < horizonMonths);
}

/**
 * What fraction of the total bed area is actually working for you each
 * month — a bed is "occupied" from sow month through the end of its
 * fresh-harvest window (harvestWindowMonths), same span PlantingBar draws:
 * a cut-and-come-again crop still physically holds the bed while it keeps
 * producing, but a storageMonths crop's shelf life happens OFF the bed (in
 * a shed/pantry), so that doesn't extend occupancy. 1-indexed 13-slot like
 * the other month aggregations here ([0] unused). With horizonMonths,
 * returns zero-based slots from the required nowMonth. Each physical bed is
 * capped at its own area before the site total is calculated: overlapping
 * successions cannot make one bed more than 100% occupied.
 */
export function buildFieldUtilizationByMonth(plantings: Planting[], beds: PlanBed[], nowMonth?: number, horizonMonths?: number): number[] {
  const slotCount = horizonMonths ?? 13;
  const totalArea = beds.reduce((s, b) => s + b.areaM2, 0);
  if (totalArea <= 0) return Array<number>(slotCount).fill(0);
  // Occupancy is accumulated PER BED per month, then each bed is clamped to its
  // own area before summing — a single physical bed can never be more than 100%
  // occupied. Without the clamp, a cut-and-come-again crop's harvest-window tail
  // (which this metric deliberately counts, unlike the planner's occupancy model
  // which frees the bed at maturity to allow replanting) gets summed on top of
  // the successor already sown in that same bed-third, pushing a bed past 100%
  // and the whole chart over 100% — physically impossible and confusing.
  const perBed = new Map<string, number[]>();
  for (const p of plantings) {
    if (hasGrowerCycleMarker(p)) continue;
    if (p.awaitingSowingConfirmation || p.finishedOnceSowing) continue;
    const crop = cropByKey(p.cropKey);
    const bed = beds.find((b) => b.id === p.bedId);
    if (!crop || !bed) continue;
    const areaHere = bed.areaM2 * (p.areaFraction ?? 1);
    let arr = perBed.get(bed.id);
    if (!arr) { arr = Array<number>(slotCount).fill(0); perBed.set(bed.id, arr); }
    occupiedMonthsForPlanting(p).forEach((_, offsetFromBedEntry) => {
      const offsetFromSow = offsetFromBedEntry
        + (crop.transplant ? TRANSPLANT_BED_RESERVED_FROM_MONTHS : 0);
      for (const slot of chartSlotsForPlanting(p, offsetFromSow, nowMonth, horizonMonths)) {
        arr[slot] += areaHere;
      }
    });
  }
  const occupiedArea = Array<number>(slotCount).fill(0);
  for (const bed of beds) {
    const arr = perBed.get(bed.id);
    if (!arr) continue;
    for (let m = 0; m < slotCount; m++) occupiedArea[m] += Math.min(arr[m], bed.areaM2);
  }
  return occupiedArea.map((a) => a / totalArea);
}

export interface CashflowSettings {
  /** % of the harvestable value actually SOLD (the rest is assumed home-consumed). */
  sellPercent: number;
  /** % of yield assumed LOST to disease, failure or underperformance before it ever reaches "harvestable". */
  lossPercent: number;
  /** True only after the farmer has reviewed both percentages. Persisted
   * defaults are placeholders and must not produce a Rand headline. */
  confirmed?: boolean;
}

const CASHFLOW_SETTINGS_KEY = 'imbewu_cashflow_settings_v1';

/**
 * Fresh-start defaults for an account that has never saved cashflow settings.
 *
 * lossPercent opens at 25 because a 0% starting position understates real SA
 * smallholder losses. Sources (triangulation — these share some data ancestry,
 * they are not three independent lines):
 * - CSIR (2021) SA food-loss study: 9% production + 18.3% post-harvest
 *   ≈ 25.6% cumulative for fruit & vegetables.
 * - FAO Food Loss Index, fruit & vegetables: 25.4%.
 * - Molelekoa et al. (2025): 25.15% measured on 3,115 tomatoes across
 *   8 SA smallholder farms.
 * The default stays behind confirmed:false — no Rand figure is shown until the
 * farmer reviews both sliders — and it is applied ONLY when nothing is stored:
 * loadCashflowSettings never migrates a persisted value onto this default.
 */
export const DEFAULT_CASHFLOW_SETTINGS: CashflowSettings = { sellPercent: 100, lossPercent: 25, confirmed: false };

/**
 * Field fallbacks for a PERSISTED blob that is missing a field (a save that
 * predates the field, or a hand-edited store). These stay at the values the
 * old code would have shown, so a farm that has already saved settings never
 * silently changes when a fresh default moves. Do not point these at
 * DEFAULT_CASHFLOW_SETTINGS.
 */
const STORED_FIELD_FALLBACKS = { sellPercent: 100, lossPercent: 0 } as const;

export function loadCashflowSettings(): CashflowSettings {
  if (isSampleMode()) return getSandboxCashflowSettings();
  if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_CASHFLOW_SETTINGS;
  try {
    const raw = window.localStorage.getItem(activeAccountLocalStorageKey(CASHFLOW_SETTINGS_KEY));
    if (!raw) return DEFAULT_CASHFLOW_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      sellPercent: typeof parsed.sellPercent === 'number' ? parsed.sellPercent : STORED_FIELD_FALLBACKS.sellPercent,
      lossPercent: typeof parsed.lossPercent === 'number' ? parsed.lossPercent : STORED_FIELD_FALLBACKS.lossPercent,
      confirmed: parsed.confirmed === true,
    };
  } catch {
    return DEFAULT_CASHFLOW_SETTINGS;
  }
}

export function saveCashflowSettings(settings: CashflowSettings): void {
  if (isSampleMode()) { setSandboxCashflowSettings(settings); return; }
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      activeAccountLocalStorageKey(CASHFLOW_SETTINGS_KEY),
      JSON.stringify(settings),
    );
  } catch {
    // Quota exceeded or storage unavailable — fail silently, same as saveCropPlan.
  }
}

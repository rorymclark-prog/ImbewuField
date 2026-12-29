import { cropByKey, FROST_FREE_CALENDAR_CITED, hasVerifiedSchedule, type RainPattern } from './crop-catalog';
import { sowMarksForPattern } from './crop-calendar';
import { bedEntryMonth, bedOverlapWarning, harvestEndMonthForCrop, type CropPlanState, type PlanBed, type Planting } from './crop-plan';
import { bedsFromDesignCanvas } from './design-beds-bridge';
import { normaliseCanvasState, readCanvasSourceReceipt, type DesignCanvasState } from './design-canvas';
import { readFacilitatorSourceReceipt } from './facilitator-design';
import { accountLocalStorageKey } from './account-local-storage';
import { hasGrowerCycleMarker } from './international/grower-cycle';
import { canonicalJson } from './shape-sync/protocol';
import { canonicalCoordinateSiteId } from './site-id';

export interface CropProposalRow {
  bedId: string;
  cropKey: string;
  sowMonth: number;
  areaFraction: number;
}

export interface AssistantCropProposal {
  requestId: string;
  siteId: string;
  siteName: string;
  geometryHash: string;
  calendar: RainPattern;
  rows: CropProposalRow[];
  expiresAt: number;
}

const hexReceipt = /^[0-9a-f]{64}$/;
const calendars = new Set<unknown>(['summer', 'mild-frost', 'all-year', 'winter']);
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const identifier = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 160;
const monthInYear = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 12;
const validShare = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1;

export function cropProposalRequestFromHash(hash: string): string | null {
  return /^#cropProposal=([0-9a-f]{64})$/.exec(hash)?.[1] ?? null;
}

export function cropProposalClaimId(value: unknown): string | null {
  return record(value) && typeof value.claimId === 'string' && hexReceipt.test(value.claimId) ? value.claimId : null;
}

export function cropProposalFinishConfirmed(value: unknown, proposal: AssistantCropProposal, saved: boolean): boolean {
  return record(value) && value.requestId === proposal.requestId && value.siteId === proposal.siteId
    && value.source === 'device-reported' && value.status === (saved ? 'saved' : 'failed')
    && value.savedRows === (saved ? proposal.rows.length : 0);
}

export function readAssistantCropProposal(value: unknown, siteId: string, requestId: string): AssistantCropProposal | null {
  if (!canonicalCoordinateSiteId(siteId) || !hexReceipt.test(requestId) || !record(value)
    || value.siteId !== siteId || value.requestId !== requestId
    || typeof value.siteName !== 'string' || !value.siteName.trim()
    || typeof value.geometryHash !== 'string' || !hexReceipt.test(value.geometryHash)
    || !calendars.has(value.calendar) || typeof value.expiresAt !== 'number' || !Number.isSafeInteger(value.expiresAt)
    || !Array.isArray(value.rows) || value.rows.length < 1 || value.rows.length > 50) return null;
  const rows: CropProposalRow[] = [];
  const seenBeds = new Set<string>();
  for (const row of value.rows) {
    if (!record(row) || !identifier(row.bedId) || !identifier(row.cropKey)
      || !monthInYear(row.sowMonth) || !validShare(row.areaFraction) || seenBeds.has(row.bedId)) return null;
    seenBeds.add(row.bedId);
    rows.push({ bedId: row.bedId, cropKey: row.cropKey, sowMonth: row.sowMonth, areaFraction: row.areaFraction });
  }
  return { requestId, siteId, siteName: value.siteName, geometryHash: value.geometryHash,
    calendar: value.calendar as RainPattern, rows, expiresAt: value.expiresAt };
}

function featureIds(raw: unknown, ...sections: string[]): string[] | null {
  if (!record(raw)) return null;
  const ids: string[] = [];
  for (const section of sections) {
    const features = raw[section];
    if (!Array.isArray(features)) return null;
    for (const feature of features) {
      if (!record(feature) || typeof feature.id !== 'string' || !feature.id) return null;
      ids.push(feature.id);
    }
  }
  return ids;
}

function drawingGeometry(state: DesignCanvasState): string {
  return canonicalJson([state.frame, state.items, state.lines, state.zones, {
    baseMode: state.baseMode, customBase: state.customBase, useCustomBase: state.useCustomBase,
    scaleFactor: state.scaleFactor, blankMPerPx: state.blankMPerPx,
  }]);
}

export async function cropProposalGeometryHash(geometry: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(geometry));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** The plan book addresses beds by ID even across gardens. A proposal must be
 * tied to one saved drawing and must not allocate an ID shared by another one. */
export function readCropProposalDrawing(siteId: string, owner: string, proposedBeds: ReadonlySet<string>) {
  try {
    const canvas = readCanvasSourceReceipt(siteId, { requireLosslessJson: true });
    if (canvas.status !== 'ready' || canvas.ownerUid !== owner || canvas.sample) return null;
    const ids = featureIds(canvas.raw, 'items', 'zones', 'lines');
    const state = normaliseCanvasState(canvas.raw, siteId);
    if (!ids || ids.length !== new Set(ids).size || !state) return null;

    const legacy = readFacilitatorSourceReceipt();
    if (legacy.status === 'ready') {
      const legacyIds = featureIds(legacy.raw, 'items');
      if (legacy.ownerUid !== owner || legacy.sample || !legacyIds || legacyIds.some(id => proposedBeds.has(id))) return null;
    } else if (legacy.reasons.some(reason => reason !== 'missing-source')) return null;

    const prefix = 'imbewu_design_canvas_';
    const suffix = accountLocalStorageKey('', owner);
    for (const key of Object.keys(window.localStorage)) {
      if (!key.startsWith(prefix) || !key.endsWith(suffix)) continue;
      const otherId = canonicalCoordinateSiteId(key.slice(prefix.length, -suffix.length));
      if (!otherId || otherId === siteId) continue;
      const other = readCanvasSourceReceipt(otherId, { requireLosslessJson: true });
      if (other.status !== 'ready' || other.ownerUid !== owner || other.sample) return null;
      const otherIds = featureIds(other.raw, 'items', 'zones');
      if (!otherIds || otherIds.some(id => proposedBeds.has(id))) return null;
    }

    return { beds: bedsFromDesignCanvas(state), revision: canvas.revision, geometry: drawingGeometry(state) };
  } catch {
    return null;
  }
}

export type CropProposalPreparation = { status: 'ready'; book: CropPlanState }
  | { status: 'held'; reason: 'bed' | 'calendar' | 'overlap' | 'duplicate' | 'unverified' };

/** Test the planting in the same dated occupancy engine as the manual picker.
 * The assistant path requires an unambiguous fit before committing a batch. */
export function prepareAssistantCropProposal(proposal: AssistantCropProposal, book: CropPlanState,
  beds: readonly PlanBed[], now: Date): CropProposalPreparation {
  const added: Planting[] = [];
  const currentMonth = { year: now.getFullYear(), month: now.getMonth() + 1 };
  for (const [index, row] of proposal.rows.entries()) {
    const matchingBeds = beds.filter(bed => bed.id === row.bedId);
    const bed = matchingBeds[0];
    if (matchingBeds.length !== 1 || !Number.isFinite(bed.areaM2) || bed.areaM2 <= 0
      || (bed.kind === 'plot' && row.areaFraction !== 1)) return { status: 'held', reason: 'bed' };
    const crop = cropByKey(row.cropKey);
    if (!crop || crop.key !== row.cropKey || !hasVerifiedSchedule(crop)) return { status: 'held', reason: 'unverified' };
    if (sowMarksForPattern(crop.key, proposal.calendar)[row.sowMonth - 1] !== 'B'
      || (proposal.calendar === 'all-year' && !FROST_FREE_CALENDAR_CITED.has(crop.key))) {
      return { status: 'held', reason: 'calendar' };
    }
    const candidate: Planting = { id: `assistant-${proposal.requestId}-${index}`, bedId: row.bedId,
      cropKey: row.cropKey, sowMonth: row.sowMonth, ...(row.areaFraction < 1 ? { areaFraction: row.areaFraction } : {}) };
    const occupying = book.plantings.filter(saved => saved.bedId === bed.id && !saved.finishedOnceSowing);
    if (book.plantings.some(saved => saved.id === candidate.id)
      || occupying.some(saved => !saved.existing && !saved.once && saved.cropKey === candidate.cropKey && saved.sowMonth === candidate.sowMonth)) {
      return { status: 'held', reason: 'duplicate' };
    }
    if (occupying.some(saved => {
      const savedCrop = cropByKey(saved.cropKey);
      return hasGrowerCycleMarker(saved) || !savedCrop || savedCrop.timingVerified === false || !monthInYear(saved.sowMonth)
        || !validShare(saved.areaFraction ?? 1) || saved.awaitingSowingConfirmation;
    })) return { status: 'held', reason: 'unverified' };
    if (bedOverlapWarning(bed.id, bedEntryMonth(row.sowMonth, crop), harvestEndMonthForCrop(row.sowMonth, crop),
      row.areaFraction, occupying, undefined, { now: currentMonth, candidate })) {
      return { status: 'held', reason: 'overlap' };
    }
    added.push(candidate);
  }
  return { status: 'ready', book: { ...book, plantings: [...book.plantings, ...added], updatedAt: now.getTime() } };
}

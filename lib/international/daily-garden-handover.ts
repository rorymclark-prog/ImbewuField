import { sanitiseHarvestTargets, type HarvestTarget, type PlanBed } from '../crop-plan';
import type { FulfilmentLine } from './buyer-fulfilment';
import { buyerPackingWeeks, projectBuyerOrderReview } from './buyer-packing-week';
import { isGrowerUtcDate } from './grower-planning';
import type { WeeklyProductionCycle } from './grower-weekly-production';

export interface DailyGardenPlan {
  siteId: string;
  beds: readonly PlanBed[];
  cycles: readonly WeeklyProductionCycle[];
  practice: boolean;
  incomplete: boolean;
}

export interface DailyBuyerEvidence {
  targetSiteId: string;
  targets: readonly HarvestTarget[];
  /** Reconcile the complete book against current sources before scoping this view. */
  lines: readonly FulfilmentLine[];
  salesComplete: boolean;
  allocationsComplete: boolean;
}

export function readCompleteBuyerTargets(raw: unknown) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const targets = sanitiseHarvestTargets(raw);
  return targets.length === raw.length ? targets : null;
}

function mappedPickingCycles({ siteId, beds, cycles, practice }: DailyGardenPlan) {
  const mappedBeds = new Map(beds.map(bed => [bed.id, bed]));
  return cycles.flatMap(cycle => {
    const bed = mappedBeds.get(cycle.bedId);
    const { firstHarvestDate, harvestEndExclusiveDate } = cycle.schedule;
    return bed && cycle.siteId === siteId && (cycle.basis === 'accepted' || practice)
      && isGrowerUtcDate(firstHarvestDate) && isGrowerUtcDate(harvestEndExclusiveDate)
      && firstHarvestDate < harvestEndExclusiveDate ? [{ cycle, bed }] : [];
  });
}

export function firstPracticePickingDay(plan: DailyGardenPlan) {
  return plan.practice ? mappedPickingCycles(plan).map(({ cycle }) => cycle.schedule.firstHarvestDate).sort()[0] : undefined;
}

export function dailyPicking(plan: DailyGardenPlan, day: string) {
  if (!isGrowerUtcDate(day)) return [];
  return mappedPickingCycles(plan).filter(({ cycle }) =>
    cycle.schedule.firstHarvestDate <= day && day < cycle.schedule.harvestEndExclusiveDate,
  ).sort((a, b) => a.bed.label.localeCompare(b.bed.label) || a.cycle.cropKey.localeCompare(b.cycle.cropKey));
}

export function dailyBuyerWindows(evidence: DailyBuyerEvidence, day: string) {
  if (!isGrowerUtcDate(day)) return [];
  const { targetSiteId, targets, lines, salesComplete } = evidence;
  return buyerPackingWeeks(targetSiteId, targets).filter(window => window.start <= day && day < window.endExclusive)
    .map(window => {
      const { orders } = projectBuyerOrderReview(targetSiteId, window, targets, lines, salesComplete);
      return {
        ...window,
        orders: orders.map(order => ({
          ...order,
          handovers: order.deliveries.filter(line => line.entry.on === day),
          allocations: lines.filter(line => line.targetId === order.targetId
            && line.entry.start === window.start && line.entry.endExclusive === window.endExclusive
            && line.entry.kind === 'harvest-allocation' && line.entry.on === day),
        })),
      };
    }).filter(window => window.orders.length > 0);
}

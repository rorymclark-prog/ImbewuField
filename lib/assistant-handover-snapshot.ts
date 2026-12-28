import type { DeviceSnapshot } from './assistant-device-share';
import { cropByKey } from './crop-catalog';
import { normaliseRecordUnit, validRecordQuantity } from './farm-records';
import { projectBuyerFulfilment, type CheckedFulfilmentSource } from './international/buyer-fulfilment';
import { dailyBuyerWindows, dailyPicking, readCompleteBuyerTargets, type DailyGardenPlan } from './international/daily-garden-handover';
import { isGrowerUtcDate } from './international/grower-planning';
import type { GardenHarvestDay, GardenReportRead } from './international/projects/garden-report-source';
import { canonicalCoordinateSiteId } from './site-id';

const MAX_ROWS = 250;
const MAX_BYTES = 160 * 1024;
type Section = DeviceSnapshot['sections'][number];
type HandoverEvidence = {
  plan: DailyGardenPlan;
  day: string;
  checkedOn: string;
  harvest: GardenHarvestDay | null;
  buyers: { targetSiteId: string; targets: unknown; allocationsComplete: boolean } | null;
  harvestSources: readonly CheckedFulfilmentSource[] | null;
};

function observedQuantity(quantity: number, unit: string): boolean {
  return normaliseRecordUnit(unit) === unit && (quantity === 0 || validRecordQuantity(quantity, unit));
}

/** Project an already checked day into a new table. The app supplies current
 * evidence; neither the printable HTML nor a private record is shared. */
export function buildAssistantHandoverSnapshot(input: HandoverEvidence): DeviceSnapshot | null {
  const { plan, day, checkedOn, harvest, buyers, harvestSources } = input;
  if (plan.practice || !canonicalCoordinateSiteId(plan.siteId) || !isGrowerUtcDate(day) || !isGrowerUtcDate(checkedOn)
    || (buyers && buyers.targetSiteId !== plan.siteId)) return null;
  const beds = new Set(plan.beds.map(bed => bed.id));
  if (beds.size !== plan.beds.length) return null;
  if (harvest?.rows.some(({ record, cropKey, link }) => record.observedOn !== day || day > checkedOn
    || link.scope.kind !== 'mapped-site' || link.scope.siteId !== plan.siteId || link.eventKind !== 'first-pick'
    || !beds.has(link.bedId) || !cropByKey(cropKey) || !observedQuantity(record.quantity, record.unit))
    || (harvest && new Set(harvest.rows.map(({ record }) => record.recordId)).size !== harvest.rows.length)) return null;
  if (harvestSources && (!harvest || harvestSources.some(source => source.kind !== 'harvest' || source.siteId !== plan.siteId))) return null;

  const picking = dailyPicking(plan, day);
  const pickingRows: Section['rows'] = picking.map(({ cycle }) => [cropByKey(cycle.cropKey)?.name ?? 'Recorded crop',
    cycle.schedule.firstHarvestDate === day ? 'Planned first pick' : 'Within planned picking window']);
  const harvestRows: Section['rows'] = (harvest?.rows ?? []).map(({ record, cropKey }) => [
    cropByKey(cropKey)!.name, record.quantity, record.unit,
  ]);
  const targets = buyers ? readCompleteBuyerTargets(buyers.targets) : [];
  if (!targets) return null;
  // Reconcile allocations over the complete saved order book so another
  // request cannot spend the same harvest again. Sales do not prove a site.
  const allocationTargets = targets.map(target => ({ ...target,
    fulfilment: target.fulfilment?.filter(entry => entry.kind === 'harvest-allocation'),
  }));
  const allocations = projectBuyerFulfilment(allocationTargets, harvestSources ?? [], checkedOn);
  const allocationsComplete = !!(buyers?.allocationsComplete && harvestSources && harvest && !harvest.incomplete);
  const windows = dailyBuyerWindows({ targetSiteId: plan.siteId, targets, lines: allocations,
    allocationsComplete, salesComplete: false }, day);
  const requestRows: Section['rows'] = [];
  const allocationRows: Section['rows'] = [];
  for (const window of windows) {
    for (const order of window.orders) {
      const position = requestRows.length + 1;
      requestRows.push([position, order.crop, window.start, window.endExclusive, order.requested, order.unit]);
      for (const line of order.allocations) {
        allocationRows.push([position, line.status === 'checked' ? line.entry.quantity : null,
          line.entry.unit, line.status === 'checked' ? 'Checked allocation' : 'Needs review']);
      }
    }
  }
  const sections: Section[] = [{ title: 'Daily handover context', columns: ['Field', 'Value'], rows: [
    ['Day (UTC)', day],
    ['Picking plan', plan.incomplete ? 'Some picking dates could not be checked' : pickingRows.length ? 'Checked plan' : 'No dated picking in the checked plan'],
    ['Linked harvest', !harvest ? 'Unavailable' : harvest.incomplete ? 'Partial evidence' : harvestRows.length ? 'Checked records' : 'No linked harvest records'],
    ['Buyer request windows', !buyers ? 'Unavailable' : requestRows.length ? 'Saved requests' : 'No saved request windows on this day'],
    ['Harvest allocations', !allocationsComplete ? 'Evidence incomplete or unavailable'
      : allocationRows.some(row => row[3] === 'Needs review') ? 'Some allocations need review'
        : allocationRows.length ? 'Checked allocations' : 'No recorded allocations on this day'],
  ] },
  { title: 'Picking plan', columns: ['Crop', 'Planned picking'], rows: pickingRows },
  { title: 'Linked harvest', columns: ['Crop', 'Recorded quantity', 'Unit'], rows: harvestRows },
  { title: 'Buyer request windows', columns: ['Request in this copy', 'Crop', 'Start (UTC)', 'End excluded (UTC)', 'Requested', 'Unit'], rows: requestRows },
  { title: 'Harvest allocations for this day', columns: ['Request in this copy', 'Allocated quantity', 'Unit', 'Evidence'], rows: allocationRows }];
  const limits = [
    'Historical copy for the selected garden and UTC day. Planned picking does not establish harvest. The linked harvest table includes only checked records, with the original units.',
    'Buyer requests cover their stated windows. Harvest allocations on this day are not additional harvests or confirmed deliveries. Sale-backed delivery records are outside this garden copy.',
  ];
  if (sections.reduce((count, section) => count + section.rows.length, 0) > MAX_ROWS
    || sections.some(section => section.rows.some(row => row.some(cell => typeof cell === 'string'
      ? cell.length > 160 || /[\u0000-\u001f\u007f]/.test(cell) : typeof cell === 'number' && !Number.isFinite(cell))))) return null;
  const snapshot = { sections, limits };
  return new TextEncoder().encode(JSON.stringify(snapshot)).length <= MAX_BYTES ? snapshot : null;
}

export async function captureAssistantHandoverSnapshot(input: Omit<HandoverEvidence, 'harvestSources'> & {
  report: GardenReportRead | null;
  isCurrent: () => boolean;
  checkPlan: () => Promise<boolean>;
}): Promise<DeviceSnapshot | null> {
  const { plan, day, checkedOn, harvest, buyers, report, isCurrent, checkPlan } = input;
  const current = () => isCurrent() && !plan.practice && (!report
    || (report.records.siteId === plan.siteId && !report.records.sample && report.isCurrent()));
  try {
    if (!current() || !isGrowerUtcDate(day) || !await checkPlan() || !current()) return null;
    // Fingerprints come from this report's checked harvests, without a sales
    // read. Re-read the day last: it rechecks the entire linked receipt.
    const sources = report && harvest && buyers ? await report.readLinkedHarvestSources() : null;
    if (!current()) return null;
    const fresh = report ? await report.readLinkedHarvestDay(day) : null;
    if (!current() || (report && !fresh) || JSON.stringify(fresh) !== JSON.stringify(harvest)) return null;
    const snapshot = buildAssistantHandoverSnapshot({ plan, day, checkedOn, harvest: fresh, buyers, harvestSources: sources });
    return current() ? snapshot : null;
  } catch { return null; }
}

import { sanitiseHarvestTargets } from '@/lib/crop-plan';
import { projectBuyerFulfilment, type BuyerFulfilmentEntry, type CheckedFulfilmentSource } from './buyer-fulfilment';
import type { GardenLinkedHarvest } from './projects/garden-report-source';

export type HarvestAllocations =
  | { status: 'ready'; rows: readonly { orderId: string; buyer: string; entry: BuyerFulfilmentEntry }[] }
  | { status: 'held'; reason: 'orders-unavailable' | 'source-unavailable' | 'needs-review' | 'outside-quantity' };

export function projectHarvestAllocations(
  harvest: GardenLinkedHarvest,
  sources: readonly CheckedFulfilmentSource[] | null,
  rawTargets: unknown,
  targetSiteId: string,
  checkedOn: string,
): HarvestAllocations {
  const { record, link, cropKey } = harvest;
  if (link.scope.kind !== 'mapped-site') return { status: 'held', reason: 'source-unavailable' };
  const { siteId } = link.scope;
  const matches = sources?.filter(source => source.kind === 'harvest'
    && (source.id === record.recordId || source.canonicalId === record.recordId));
  const source = matches?.[0];
  if (!sources || matches?.length !== 1 || !source || source.id !== record.recordId || source.canonicalId !== record.recordId
    || source.siteId !== siteId || source.cropKey !== cropKey || source.sourceOn !== record.observedOn
    || source.unit !== record.unit || source.quantity !== record.quantity) {
    return { status: 'held', reason: 'source-unavailable' };
  }

  const allTargets = sanitiseHarvestTargets(rawTargets ?? []);
  // An inadmissible order can still lay a claim to this source. Withhold the
  // result unless the entire order book survived validation.
  if (rawTargets !== undefined && (!Array.isArray(rawTargets) || allTargets.length !== rawTargets.length)) {
    return { status: 'held', reason: 'orders-unavailable' };
  }
  const targets = allTargets.map(order => order.siteId === targetSiteId ? { ...order, mappedSiteId: siteId } : order);
  const allocations = projectBuyerFulfilment(targets, sources, checkedOn)
    .filter(({ entry }) => entry.kind === 'harvest-allocation' && entry.sourceId === source.id);
  if (allocations.some(line => line.status === 'held' && line.reason === 'outside-quantity')) {
    return { status: 'held', reason: 'outside-quantity' };
  }
  if (allocations.some(line => line.status === 'held')) return { status: 'held', reason: 'needs-review' };

  const buyers = new Map(targets.filter(order => order.siteId === targetSiteId || order.siteId === siteId)
    .map(order => [order.id, order.outlet ?? 'Unnamed buyer order']));
  return { status: 'ready', rows: allocations.flatMap(({ targetId, entry }) => {
    const buyer = buyers.get(targetId);
    return buyer ? [{ orderId: targetId, buyer, entry }] : [];
  }) };
}

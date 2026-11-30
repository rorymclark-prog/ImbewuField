import { cropByKey } from '../crop-catalog';
import { harvestTargetWeekWindows, type HarvestTarget } from '../crop-plan';
import { addDecimalQuantity, decimalQuantityNumber, type DecimalQuantity, type RecordUnit } from '../farm-records';
import { formatExactUnitDecimal } from '../length-units';
import type { BuyerFulfilmentEntry, FulfilmentLine } from './buyer-fulfilment';
import { weeklyProductionOrders, type WeeklyProductionWindow } from './grower-weekly-production';

export interface PackingQuantity {
  readonly checked: number | null;
  readonly held: number;
}

export interface PackingOrder {
  readonly targetId: string;
  readonly buyer: string;
  readonly crop: string;
  readonly unit: RecordUnit;
  readonly requested: number | null;
  readonly allocated: PackingQuantity;
  readonly delivered: PackingQuantity;
}

export interface PackingWeek {
  readonly orders: readonly PackingOrder[];
  readonly overlappingOrders: number;
}

export function packingQuantityText(quantity: number | null, unit: RecordUnit): string {
  return quantity === null ? 'Unknown' : `${formatExactUnitDecimal(quantity)} ${unit === 'each' ? 'items' : unit}`;
}

export const packingWeekKey = ({ start, endExclusive }: WeeklyProductionWindow): string =>
  JSON.stringify([start, endExclusive]);

export function buyerPackingWeeks(
  siteId: string, targets: readonly HarvestTarget[],
): WeeklyProductionWindow[] {
  const windows = new Map<string, WeeklyProductionWindow>();
  for (const target of targets) {
    if (target.siteId !== siteId) continue;
    for (const { start, endExclusive } of harvestTargetWeekWindows(target)) {
      const window = { start, endExclusive };
      windows.set(packingWeekKey(window), window);
    }
  }
  return [...windows.values()].sort((a, b) =>
    a.start.localeCompare(b.start) || a.endExclusive.localeCompare(b.endExclusive));
}

function quantity(lines: readonly FulfilmentLine[], kind: BuyerFulfilmentEntry['kind']): PackingQuantity {
  let total: DecimalQuantity | undefined;
  let held = 0;
  for (const line of lines) {
    if (line.entry.kind !== kind) continue;
    if (line.status === 'checked') total = addDecimalQuantity(total, line.entry.quantity);
    else held++;
  }
  return { checked: total ? decimalQuantityNumber(total) : null, held };
}

/** Consume the reconciliation of all known buyer orders. Scoping the checked
 * lines after reconciliation preserves shared harvest and delivery ceilings. */
export function projectBuyerPackingWeek(
  siteId: string,
  period: WeeklyProductionWindow,
  targets: readonly HarvestTarget[],
  lines: readonly FulfilmentLine[],
): PackingWeek {
  const byTarget = new Map<string, FulfilmentLine[]>();
  for (const line of lines) {
    if (line.entry.start !== period.start || line.entry.endExclusive !== period.endExclusive) continue;
    const existing = byTarget.get(line.targetId) ?? [];
    existing.push(line);
    byTarget.set(line.targetId, existing);
  }
  const orders: PackingOrder[] = [];
  let overlappingOrders = 0;
  for (const target of targets) {
    if (target.siteId !== siteId) continue;
    const weeks = weeklyProductionOrders(target, []);
    const exact = weeks.find(week => week.start === period.start && week.endExclusive === period.endExclusive);
    if (!exact) {
      if (weeks.some(week => week.start < period.endExclusive && period.start < week.endExclusive)) overlappingOrders++;
      continue;
    }
    const matching = byTarget.get(target.id) ?? [];
    orders.push({
      targetId: target.id, buyer: target.outlet ?? 'Buyer name unrecorded',
      crop: cropByKey(target.cropKey)?.name ?? target.cropKey,
      unit: exact.unit, requested: exact.requested,
      allocated: quantity(matching, 'harvest-allocation'),
      delivered: quantity(matching, 'delivery'),
    });
  }
  orders.sort((a, b) => a.buyer.localeCompare(b.buyer) || a.crop.localeCompare(b.crop) || a.targetId.localeCompare(b.targetId));
  return { orders, overlappingOrders };
}

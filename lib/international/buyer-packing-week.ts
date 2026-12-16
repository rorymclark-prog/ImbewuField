import { cropByKey } from '../crop-catalog';
import { harvestTargetWeekWindows, type HarvestTarget } from '../crop-plan';
import { addDecimalQuantity, compareDecimalQuantities, type DecimalQuantity, type RecordUnit } from '../farm-records';
import { formatExactUnitDecimal } from '../length-units';
import type { BuyerFulfilmentEntry, FulfilmentLine } from './buyer-fulfilment';
import { weeklyProductionOrders, type WeeklyProductionWindow } from './grower-weekly-production';

export interface PackingQuantity {
  readonly checked: string | null;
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

export function packingQuantityText(quantity: number | string | null, unit: RecordUnit): string {
  if (quantity === null) return 'Unknown';
  const amount = typeof quantity === 'number' ? formatExactUnitDecimal(quantity) : quantity;
  return `${amount} ${unit === 'each' ? 'items' : unit}`;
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
  return { checked: formatExactBuyerTotal(total), held };
}

function matchBuyerWeek(
  siteId: string,
  period: WeeklyProductionWindow,
  targets: readonly HarvestTarget[],
  lines: readonly FulfilmentLine[],
) {
  const byTarget = new Map<string, FulfilmentLine[]>();
  for (const line of lines) {
    if (line.entry.start !== period.start || line.entry.endExclusive !== period.endExclusive) continue;
    const existing = byTarget.get(line.targetId) ?? [];
    existing.push(line);
    byTarget.set(line.targetId, existing);
  }
  const orders: (Pick<PackingOrder, 'targetId' | 'buyer' | 'crop' | 'unit' | 'requested'> & {
    lines: readonly FulfilmentLine[];
  })[] = [];
  let overlappingOrders = 0;
  for (const target of targets) {
    if (target.siteId !== siteId) continue;
    const weeks = weeklyProductionOrders(target, []);
    const exact = weeks.find(week => week.start === period.start && week.endExclusive === period.endExclusive);
    if (!exact) {
      if (weeks.some(week => week.start < period.endExclusive && period.start < week.endExclusive)) overlappingOrders++;
      continue;
    }
    orders.push({
      targetId: target.id, buyer: target.outlet ?? 'Buyer name unrecorded',
      crop: cropByKey(target.cropKey)?.name ?? target.cropKey,
      unit: exact.unit, requested: exact.requested,
      lines: byTarget.get(target.id) ?? [],
    });
  }
  orders.sort((a, b) => a.buyer.localeCompare(b.buyer) || a.crop.localeCompare(b.crop) || a.targetId.localeCompare(b.targetId));
  return { orders, overlappingOrders };
}

/** Scope lines after whole-book reconciliation to preserve shared ceilings. */
export function projectBuyerPackingWeek(
  siteId: string,
  period: WeeklyProductionWindow,
  targets: readonly HarvestTarget[],
  lines: readonly FulfilmentLine[],
): PackingWeek {
  const week = matchBuyerWeek(siteId, period, targets, lines);
  return {
    overlappingOrders: week.overlappingOrders,
    orders: week.orders.map(({ lines, ...order }) => ({
      ...order, allocated: quantity(lines, 'harvest-allocation'), delivered: quantity(lines, 'delivery'),
    })),
  };
}

type DeliveryReview = 'held' | 'unavailable' | 'missing' | 'zero' | 'request-unknown' | 'below' | 'above' | 'matches';

/** Preserve every checked decimal place in the weekly and packing views. */
export function formatExactBuyerTotal(total: DecimalQuantity | undefined): string | null {
  if (!total) return null;
  const { digits, exponent } = total;
  const coefficient = digits.toString();
  if (exponent >= 0) return coefficient + '0'.repeat(exponent);
  const offset = coefficient.length + exponent;
  const whole = offset > 0 ? coefficient.slice(0, offset) : '0';
  const fraction = (offset > 0 ? coefficient.slice(offset) : '0'.repeat(-offset) + coefficient).replace(/0+$/, '');
  return fraction ? whole + '.' + fraction : whole;
}

function compareDelivery(
  held: boolean, sourceChecked: boolean, total: DecimalQuantity | undefined, requested: number | null,
): DeliveryReview {
  if (held) return 'held';
  if (!sourceChecked) return 'unavailable';
  if (!total) return 'missing';
  if (total.digits === BigInt(0)) return 'zero';
  if (requested === null) return 'request-unknown';
  const comparison = compareDecimalQuantities(total, addDecimalQuantity(undefined, requested));
  return comparison < 0 ? 'below' : comparison > 0 ? 'above' : 'matches';
}

export function projectBuyerOrderReview(
  siteId: string,
  period: WeeklyProductionWindow,
  targets: readonly HarvestTarget[],
  lines: readonly FulfilmentLine[],
  sourceChecked: boolean,
) {
  const week = matchBuyerWeek(siteId, period, targets, lines);
  return {
    overlappingOrders: week.overlappingOrders,
    orders: week.orders.map(({ lines, ...order }) => {
      const deliveries = lines.filter(line => line.entry.kind === 'delivery');
      const total = deliveries.reduce<DecimalQuantity | undefined>((sum, line) =>
        line.status === 'checked' ? addDecimalQuantity(sum, line.entry.quantity) : sum, undefined);
      return {
        ...order, deliveries, checkedDelivery: formatExactBuyerTotal(total),
        review: compareDelivery(deliveries.some(line => line.status === 'held'), sourceChecked, total, order.requested),
      };
    }),
  };
}

export const recordUnits = ['kg', 'eggs', 'jars', 'bags', 'crates', 'bunches', 'trays', 'each'] as const;
export type RecordUnit = (typeof recordUnits)[number];

export function unitLabel(unit: RecordUnit) {
  return unit === 'each' ? 'items' : unit;
}

function isRecordUnit(unit: unknown): unit is RecordUnit {
  return recordUnits.some((candidate) => candidate === unit);
}

// Match the web ledger and Firestore rules. Only a genuine weight row can carry kg.
function quantityFields(quantity: unknown, unit: RecordUnit) {
  if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0) return null;
  if ((unit === 'eggs' || unit === 'each') && !Number.isSafeInteger(quantity)) return null;
  return { quantity, unit, kg: unit === 'kg' ? quantity : null };
}

export function productionDraft(crop: string, rawQuantity: string, unit: RecordUnit) {
  const product = crop.trim();
  const amount = rawQuantity.trim().replace(',', '.');
  if (!product || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(amount)) return null;
  const fields = quantityFields(Number(amount), unit);
  return fields ? { crop: product, ...fields } : null;
}

export function storedQuantity(row: Record<string, unknown>) {
  const unit = typeof row.unit === 'string' ? row.unit.trim().toLowerCase() : row.unit;
  if (unit === undefined && row.quantity === undefined) return quantityFields(row.kg, 'kg');
  if (!isRecordUnit(unit)) return null;
  const fields = quantityFields(row.quantity === undefined && unit === 'kg' ? row.kg : row.quantity, unit);
  return fields && fields.kg === row.kg ? fields : null;
}

export function dateMillis(value: unknown): number {
  if (typeof value === 'string') return Date.parse(value) || 0;
  if (value && typeof value === 'object' && 'toMillis' in value && typeof value.toMillis === 'function') {
    const millis: unknown = value.toMillis();
    if (typeof millis === 'number' && Number.isFinite(millis)) return millis;
  }
  return 0;
}

export function dateLabel(millis: number) {
  return millis
    ? new Date(millis).toLocaleDateString('en-ZA', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;
}

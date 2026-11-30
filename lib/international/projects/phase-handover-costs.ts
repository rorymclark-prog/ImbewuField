import type { ExpenseCategory } from '../../db/types';
import { isJournalDate, todayISODate } from '../../field-journal';

const categories: readonly ExpenseCategory[] = ['feed', 'seed', 'fuel', 'equipment', 'labour', 'transport', 'other'];
const recordIdPattern = /^[A-Za-z0-9_-]{1,160}$/u;

export interface PhaseCostReference {
  readonly recordId: string;
  readonly spentOn: string;
  readonly category: ExpenseCategory | null;
  readonly amount: number;
}

interface PhaseCostOption extends PhaseCostReference {
  readonly item: string;
  readonly spentAt: string;
}

export type PhaseCostSource =
  | { readonly status: 'held' }
  | { readonly status: 'ready'; readonly options: readonly PhaseCostOption[]; readonly hasHeldRows: boolean };

interface ExpenseSourceRow {
  readonly id: string;
  readonly data: Record<string, unknown>;
  readonly pending: boolean;
}

export function phaseCostCategoryLabel(category: ExpenseCategory | null): string {
  return category ? category[0].toUpperCase() + category.slice(1) : 'Category unrecorded';
}

function expenseDay(value: unknown): string | null {
  if (isJournalDate(value)) return value;
  if (typeof value !== 'string' || !isJournalDate(value.slice(0, 10))
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) return null;
  const timestamp = new Date(value);
  return Number.isFinite(timestamp.getTime()) ? todayISODate(timestamp) : null;
}

function isRecordedAmount(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return false;
  const fixed = value.toFixed(2);
  const cents = Math.round(value * 100);
  return Number(fixed) === value && Number.isSafeInteger(cents) && Number(fixed.replace('.', '')) === cents;
}

function validCategory(value: unknown): value is ExpenseCategory | null {
  return value === null || categories.includes(value as ExpenseCategory);
}

export function validPhaseCostReference(row: PhaseCostReference, first: string, last: string): boolean {
  return typeof row.recordId === 'string' && recordIdPattern.test(row.recordId) && isJournalDate(row.spentOn)
    && row.spentOn >= first && row.spentOn <= last && validCategory(row.category)
    && isRecordedAmount(row.amount);
}

/** Records has no trusted mapping from its garden ID to a saved canvas site.
 * Only unassigned rows can be explicitly attributed by the grower for this report. */
export function projectPhaseHandoverCosts(
  rows: readonly ExpenseSourceRow[], owner: string, first: string, last: string,
): PhaseCostSource {
  if (!owner || !isJournalDate(first) || !isJournalDate(last) || first > last) return { status: 'held' };
  const count = new Map<string, number>();
  for (const { id } of rows) count.set(id, (count.get(id) ?? 0) + 1);

  const options: PhaseCostOption[] = [];
  let hasHeldRows = false;
  for (const { id, data, pending } of rows) {
    const spentOn = expenseDay(data.spent_at);
    if (spentOn && (spentOn < first || spentOn > last)) continue;
    const category = data.category ?? null;
    const { amount, currency, garden_id: garden, item, spent_at: spentAt } = data;
    if (!spentOn || typeof spentAt !== 'string' || pending || data.profile_id !== owner
      || count.get(id) !== 1 || !recordIdPattern.test(id) || (data.id !== undefined && data.id !== id)
      || (garden !== null && garden !== undefined) || (currency !== 'ZAR' && Object.hasOwn(data, 'currency'))
      || Object.hasOwn(data, 'currencyBasis') || !validCategory(category)
      || !isRecordedAmount(amount) || typeof item !== 'string' || !item.trim()) {
      hasHeldRows = true;
      continue;
    }
    options.push({ recordId: id, spentOn, category, amount, item, spentAt });
  }
  options.sort((a, b) => b.spentOn.localeCompare(a.spentOn) || a.recordId.localeCompare(b.recordId));
  return { status: 'ready', options, hasHeldRows };
}

export function selectedPhaseHandoverCosts(
  source: PhaseCostSource | null, selected: ReadonlySet<string>,
): readonly PhaseCostOption[] | null {
  if (source?.status !== 'ready') return null;
  const rows = source.options.filter(row => selected.has(row.recordId));
  return rows.length === selected.size ? rows : null;
}

/** The checked source must still agree with every detail displayed for selection. */
export function phaseHandoverCostsMatch(
  selection: readonly PhaseCostOption[], latest: PhaseCostSource,
): boolean {
  if (latest.status !== 'ready') return false;
  const current = new Map(latest.options.map(row => [row.recordId, row]));
  return selection.every(({ recordId, spentOn, category, amount, item, spentAt }) => {
    const row = current.get(recordId);
    return !!row && row.spentOn === spentOn && row.category === category && row.amount === amount
      && row.item === item && row.spentAt === spentAt;
  });
}

import type { DeviceSnapshot } from './assistant-device-share';

export const ASSISTANT_FINANCE_PRICES = {
  title: 'Saved price assumptions',
  columns: ['Crop key', 'Retail (ZAR/kg)', 'Wholesale (ZAR/kg)'],
  limit: 'Saved price overrides are planning assumptions. A pair may include an unchanged reference value. These figures are not buyer quotes.',
} as const;

export const ASSISTANT_FINANCE_CASH = {
  title: 'Recorded cash flow',
  columns: ['Month', 'Money in (ZAR)', 'Money out (ZAR)', 'Recorded net (ZAR)'],
  limit: 'Months use this device’s calendar. These figures cover synced sales and costs plus paid invoices available here. Blank figures are unknown. This is not a bank balance or profit report.',
} as const;

const month = /^\d{4}-(0[1-9]|1[0-2])$/;
const cropKey = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const same = (values: readonly string[], expected: readonly string[]) =>
  values.length === expected.length && values.every((value, index) => value === expected[index]);

function price(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER / 100;
}

function cents(value: number) { return Math.round(value * 100); }
function recordedMoney(value: unknown, signed = false): value is number {
  return typeof value === 'number' && (value >= 0 || signed) && Number.isSafeInteger(cents(value)) && cents(value) / 100 === value;
}

export function isFinanceSnapshot(snapshot: DeviceSnapshot): boolean {
  if (!snapshot.sections.length || snapshot.sections.length > 2 ||
      snapshot.sections.reduce((total, section) => total + section.rows.length, 0) > 250) return false;
  const limits: string[] = [];
  const seen = new Set<string>();
  for (const section of snapshot.sections) {
    if (!section.rows.length || seen.has(section.title)) return false;
    seen.add(section.title);
    if (section.title === ASSISTANT_FINANCE_PRICES.title) {
      if (!same(section.columns, ASSISTANT_FINANCE_PRICES.columns)) return false;
      const keys = new Set<string>();
      for (const [key, retail, wholesale, ...extra] of section.rows) {
        if (typeof key !== 'string' || !cropKey.test(key) || keys.has(key) || !price(retail) || !price(wholesale) || extra.length) return false;
        keys.add(key);
      }
      limits.push(ASSISTANT_FINANCE_PRICES.limit);
    } else if (section.title === ASSISTANT_FINANCE_CASH.title) {
      if (!same(section.columns, ASSISTANT_FINANCE_CASH.columns) || section.rows.length > 12) return false;
      let previous = '';
      let measured = false;
      for (const [key, income, costs, net, ...extra] of section.rows) {
        if (typeof key !== 'string' || !month.test(key) || key <= previous || extra.length ||
            (income !== null && !recordedMoney(income)) || (costs !== null && !recordedMoney(costs))) return false;
        if (income === null || costs === null) {
          if (net !== null) return false;
        } else if (!recordedMoney(net, true) || cents(net) !== cents(income) - cents(costs)) return false;
        previous = key;
        measured ||= income !== null || costs !== null;
      }
      if (!measured) return false;
      limits.push(ASSISTANT_FINANCE_CASH.limit);
    } else return false;
  }
  return same(snapshot.limits, limits);
}

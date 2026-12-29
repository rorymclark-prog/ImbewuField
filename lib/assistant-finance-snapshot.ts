import { collection, getDocsFromServer, limit, query, where } from 'firebase/firestore';
import { activeAccountUid } from './account-local-storage';
import { ASSISTANT_FINANCE_CASH, ASSISTANT_FINANCE_PRICES, isFinanceSnapshot } from './assistant-finance-contract';
import type { DeviceSnapshot } from './assistant-device-share';
import { cropByKey } from './crop-catalog';
import { loadCropPriceOverrides, type CropPrice } from './crop-prices';
import type { ExpenseLog, SalesLog } from './db/types';
import { suspectedDuplicateIncomeIds } from './duplicate-income';
import { getFirebase } from './firebase/init';
import { buildFinanceSeries } from './finance-series';
import { localTodayISODate } from './field-teams';
import { cashLedgerSales } from './invoice-sales';
import { invoiceReadViewIsCurrent, readInvoiceView, releaseInvoiceReadView, type SavedInvoice } from './invoices';
import { isSampleMode } from './sample-mode';

type Section = DeviceSnapshot['sections'][number];
export type FinanceSelection = { prices: boolean; cashflow: boolean };
export type FinanceCapture = { snapshot: DeviceSnapshot | null; displayed: FinanceSelection };
type MoneyRecord = { amount: number; currency?: unknown };

const windowMonths = 12;
const rowLimit = 2000;

export function savedPriceAssumptions(overrides: Readonly<Record<string, CropPrice>>): Section | null {
  const rows = Object.entries(overrides).filter(([key, price]) => cropByKey(key) && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(key) &&
    [price.retailPerKg, price.wholesalePerKg].every(value => Number.isFinite(value) && value > 0 && value <= Number.MAX_SAFE_INTEGER / 100))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, price]) => [key, price.retailPerKg, price.wholesalePerKg]);
  if (!rows.length || rows.length > 250) return null;
  return { title: ASSISTANT_FINANCE_PRICES.title, columns: [...ASSISTANT_FINANCE_PRICES.columns], rows };
}

function monthKey(iso: string) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(iso)) return null;
  const date = new Date(iso), day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== iso.slice(0, 10)) return null;
  return localTodayISODate(date).slice(0, 7);
}

function validRand(row: MoneyRecord) {
  const cents = Math.round(row.amount * 100);
  return Number.isSafeInteger(cents) && cents >= 0 && cents / 100 === row.amount &&
    (row.currency === undefined || row.currency === 'ZAR');
}

export function recordedCashFlow(
  sales: readonly (SalesLog & MoneyRecord)[], expenses: readonly (ExpenseLog & MoneyRecord)[],
  invoices: readonly SavedInvoice[], now: Date,
): Section | null {
  if (!Number.isFinite(now.getTime()) || sales.some(row => monthKey(row.sold_at) === null) ||
    expenses.some(row => monthKey(row.spent_at) === null)) return null;
  const first = localTodayISODate(new Date(now.getFullYear(), now.getMonth() - windowMonths + 1, 1)).slice(0, 7);
  const current = localTodayISODate(now).slice(0, 7);
  const inWindow = (iso: string) => {
    const month = monthKey(iso);
    return month !== null && month >= first && month <= current;
  };
  const includedSales = sales.filter(row => inWindow(row.sold_at));
  const includedExpenses = expenses.filter(row => inWindow(row.spent_at));
  const represented = new Set(invoices.map(invoice => invoice.id));
  if (represented.size !== invoices.length || invoices.some(invoice => invoice.status === 'paid' &&
    (!invoice.paidAt || monthKey(invoice.paidAt) === null))) return null;
  // The invoice must be available to establish the linked sale's full cash and currency basis.
  if (includedSales.some(row => (row.invoice_id || row.invoice_line != null || row.invoice_source_sale) &&
    (!row.invoice_id || !represented.has(row.invoice_id)))) return null;
  const standalone = cashLedgerSales(includedSales, [...represented]);
  const paid = invoices.filter(invoice => invoice.status === 'paid' && invoice.paidAt && inWindow(invoice.paidAt));
  if ([...standalone, ...includedExpenses].some(row => !validRand(row)) || paid.some(invoice => !validRand({ amount: invoice.total }))) return null;
  if ([...standalone.map(row => row.sold_at), ...includedExpenses.map(row => row.spent_at), ...paid.map(row => row.paidAt!)]
    .some(iso => Date.parse(iso) > now.getTime())) return null;
  const duplicates = suspectedDuplicateIncomeIds([
    ...standalone.map(row => ({ id: `sale-${row.id}`, kind: 'sale' as const, amount: row.amount, iso: row.sold_at })),
    ...paid.map(row => ({ id: `invoice-${row.id}`, kind: 'invoice' as const, amount: row.total, iso: row.paidAt! })),
  ]);
  if (duplicates.size) return null;

  const series = buildFinanceSeries([], includedSales, includedExpenses, invoices, now, windowMonths);
  if (!series.hasRecords || series.moneyReview.status === 'held' || series.moneyReview.dateCoverageUnknown) return null;
  const revenueMonths = new Set([...standalone.map(row => monthKey(row.sold_at)), ...paid.map(row => monthKey(row.paidAt!))]);
  const costMonths = new Set(includedExpenses.map(row => monthKey(row.spent_at)));
  const exactRand = (value: number | null) => value === null ? null : Math.round(value * 100) / 100;
  const rows = series.months.map(point => {
    const received = revenueMonths.has(point.key) ? exactRand(point.moneyInZar) : null;
    const spent = costMonths.has(point.key) ? exactRand(point.moneyOutZar) : null;
    const net = received !== null && spent !== null ? exactRand(received - spent) : null;
    return [point.key, received, spent, net];
  });
  const section = { title: ASSISTANT_FINANCE_CASH.title, columns: [...ASSISTANT_FINANCE_CASH.columns], rows };
  return isFinanceSnapshot({ sections: [section], limits: [ASSISTANT_FINANCE_CASH.limit] }) ? section : null;
}

export async function captureFinanceSnapshot(owner: string, selection: FinanceSelection, isCurrent: () => boolean): Promise<FinanceCapture> {
  const unavailable = { snapshot: null, displayed: { prices: false, cashflow: false } };
  const firebase = getFirebase();
  const current = () => !!firebase && isCurrent() && !isSampleMode() && activeAccountUid() === owner && firebase.auth.currentUser?.uid === owner;
  if (!firebase || !current()) return unavailable;
  const prices = selection.prices ? savedPriceAssumptions(loadCropPriceOverrides()) : null;
  let cashflow: Section | null = null;
  if (selection.cashflow) {
    const invoice = readInvoiceView();
    try {
      if (invoice.status === 'ready' && invoiceReadViewIsCurrent(invoice)) {
        const ledger = (name: string) => getDocsFromServer(query(collection(firebase.db, name), where('profile_id', '==', owner), limit(rowLimit + 1)));
        const [sales, expenses] = await Promise.all([ledger('sales_logs'), ledger('expense_logs')]);
        if (!current()) return unavailable;
        if (invoiceReadViewIsCurrent(invoice) && [sales, expenses].every(book => book.size <= rowLimit &&
          !book.metadata.fromCache && !book.metadata.hasPendingWrites && book.docs.every(doc => doc.data().profile_id === owner))) {
          cashflow = recordedCashFlow(
            sales.docs.map(doc => ({ ...doc.data(), id: doc.id }) as SalesLog & MoneyRecord),
            expenses.docs.map(doc => ({ ...doc.data(), id: doc.id }) as ExpenseLog & MoneyRecord), invoice.invoices, new Date());
          if (!invoiceReadViewIsCurrent(invoice)) cashflow = null;
        }
      }
    } catch { cashflow = null; }
    finally { releaseInvoiceReadView(invoice); }
  }
  if (!current() || selection.prices && JSON.stringify(savedPriceAssumptions(loadCropPriceOverrides())) !== JSON.stringify(prices)) return unavailable;
  const sections = [prices, cashflow].filter((section): section is Section => section !== null);
  const limits = [...(prices ? [ASSISTANT_FINANCE_PRICES.limit] : []), ...(cashflow ? [ASSISTANT_FINANCE_CASH.limit] : [])];
  const snapshot = { sections, limits };
  return isFinanceSnapshot(snapshot) ? { snapshot, displayed: { prices: !!prices, cashflow: !!cashflow } } : unavailable;
}

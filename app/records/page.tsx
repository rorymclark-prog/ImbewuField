'use client';

import { useDialogFocus } from '@/lib/use-dialog-focus';
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { suspectedDuplicateIncomeIds, DUPLICATE_ROW_NOTE, DUPLICATE_LEDGER_FOOTER } from '@/lib/duplicate-income';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { TrendingUp, Scale, Receipt, Plus, Sprout, FileText, Download, Camera, Loader2, Pencil, Trash2, Sparkles, BarChart3, Eye, Upload, X } from 'lucide-react';
import ReceiptPreview, { ReceiptPaper } from '@/components/records/ReceiptPreview';
import CropIcon from '@/components/CropIcon';
import styles from './Records.module.css';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { getFirebase } from '@/lib/firebase/init';
import {
  addSale, addExpense, myProduction, mySales, myExpenses,
  updateSale, updateExpense, deleteSale, deleteExpense,
  WriteTimeoutError,
} from '@/lib/db/queries';
import type { SalesLog, ProductionLog, ExpenseLog, ExpenseCategory } from '@/lib/db/types';
import { loadInvoices, paymentMethodLabel, invoiceBookIsCurrent, type SavedInvoice } from '@/lib/invoices';
// A sample R12.50 cost appeared as R13 here while its receipt kept the cents.
// The ledger must use the same exact-money formatter as the buyer's document.
import { formatInvoiceZar } from '@/lib/invoice-document';
import {
  isSampleMode, enterSampleMode, getSampleMapSite,
  getSandboxSales, addSandboxSale, updateSandboxSale, deleteSandboxSale,
  getSandboxExpenses, addSandboxExpense, updateSandboxExpense, deleteSandboxExpense,
  getSandboxProduction,
} from '@/lib/sample-mode';
import HarvestReconciliation from '@/components/HarvestReconciliation';
import BrandLogo from '@/components/BrandLogo';
import DesktopPrimaryNav from '@/components/layout/DesktopPrimaryNav';
import LanguageDraftNote from '@/components/LanguageDraftNote';
import BackButton from '@/components/BackButton';
import SettingsButton from '@/components/SettingsButton';
import TabBar from '@/components/TabBar';
import LimaBar from '@/components/LimaBar';
import LessonLink from '@/components/design/LessonLink';
import EmptyState from '@/components/EmptyState';
import MyRecords from '@/components/MyRecords';
import { useInvoiceBookSource } from '@/components/invoice/useInvoiceBookSource';
import { InvoiceStorageNotice } from '@/components/InvoiceStorageStatus';
import QuickSaleCurrencyNotice from '@/components/invoice/QuickSaleCurrencyNotice';
import { cashLedgerSales, cashIncomeTotal, reviewInvoiceRandBasis, reviewInvoiceRandPeriod, invoiceRandReviewMessage, type InvoiceRandReview } from '@/lib/invoice-sales';
import { inspectInvoiceCurrencyBasis, invoiceRandConsumerEligibility } from '@/lib/invoice-currency';
import { formatRecordedMoney, formattingContext } from '@/lib/international/locales/formatting';
import { buildFinanceSeries, type FinanceSeries } from '@/lib/finance-series';
import { useAppLevel } from '@/lib/app-level';
import { loadCashflowSettings, DEFAULT_CASHFLOW_SETTINGS, type CashflowSettings, type PlanBed, type Planting } from '@/lib/crop-plan';
import { useFinancePlanSource } from '@/lib/finance-plan-source';
import SavedSiteUpdates from '@/components/international/countries/SavedSiteUpdates';
import ComingUpHarvests from '@/components/ComingUpHarvests';
import CashflowChart from '@/components/CashflowChart';
import FinanceGraphs from '@/components/FinanceGraphs';
import { CropPlanStorageNotice } from '@/components/CropPlanStorageStatus';
import AreaReturnCards from '@/components/AreaReturnCards';
import type { GrowingEnterprise } from '@/lib/area-returns';
import MenuButton from '@/components/MenuButton';
import type { CropPrice } from '@/lib/crop-prices';
import { loadCropPriceOverrides } from '@/lib/crop-prices';
import { buildFarmMetrics, isInFinancePeriod, type FinancePeriod } from '@/lib/farm-metrics';
import { countsWithScope, loadIncludePerennials, DEFAULT_INCLUDE_PERENNIALS } from '@/lib/produce-scope';
import { produceDisplayName } from '@/lib/perennial-produce';
import { paidApiHeaders } from '@/lib/api-client-auth';
import { useLanguage, translate } from '@/lib/i18n';
import { userFacingMessage } from '@/lib/user-facing-error';
import { activeAccountUid } from '@/lib/account-local-storage';
import {
  EXPENSE_RECEIPT_ACCEPT, expenseReceiptScope, receiptScopeIsCurrent,
  validateExpenseReceipt, saveExpenseWithReceipt,
} from '@/lib/expense-receipts';
import { APP_HEADER_INSET } from '@/lib/app-header';
import RecordQuantityFields from '@/components/records/RecordQuantityFields';
import RecordQuantitySummary from '@/components/records/RecordQuantitySummary';
import FarmReports from '@/components/FarmReports';
import { AssistantDeviceShare } from '@/components/assistant/AssistantDeviceShare';
import { captureFinanceSnapshot, type FinanceSelection } from '@/lib/assistant-finance-snapshot';
import { recordQuantity, recordUnit, recordQuantityPayload, recordWeightKg, quantityTotals, type RecordUnit } from '@/lib/farm-records';
import { parseDecimalInput } from '@/lib/decimal-input';
import { recordsFill, recordsPaired, recordsTemplate, recordsQuantityLabel, isRecordsRegionalLang, recordsDraftNotice } from '@/lib/records-regional-drafts';
import { recordsDate } from '@/lib/records-months';

// The shared subscriber emits the event read by the finance source hook.
const onFinancePlacesReceived = () => {};

// w19-12: on screen the thousands separator is a no-break space so "R8 175,00" never splits
// across lines. lib/invoice-document.ts keeps the plain space because jsPDF's core fonts
// cannot encode U+00A0 and the same formatter feeds the PDF.
const fmtZAR = (n: number): string => formatInvoiceZar(n).replace(/ /g, '\u00A0');

const nullableRand = (amount: number | null): string => amount === null ? 'Unavailable' : fmtZAR(amount);

function CurrencyReviewNotice({ review }: { review: InvoiceRandReview }) {
  const message = invoiceRandReviewMessage(review);
  return message ? <p role="status" className="font-sans text-sm my-3" style={{ color: 'var(--text-secondary)' }}>{message}</p> : null;
}

function invoiceMoneyLabel(invoice: SavedInvoice, lang: string): string {
  const basis = inspectInvoiceCurrencyBasis(invoice);
  if (basis.status === 'held') return 'Currency unavailable';
  if (basis.status === 'legacy-rand') return fmtZAR(invoice.total);
  return formatRecordedMoney({ amount: invoice.total, currency: basis.currency }, formattingContext(lang))?.text.replace(/[\u00a0\u202f]/g, ' ') ?? 'Currency unavailable';
}


/* ── One book, three tabs, and the charts as a view inside it ────────────────
 *
 * The Gogo Test audit (27 August, 375 x 812, an isiZulu-speaking KZN smallholder) found her money
 * behind separate doors: kilograms at "My Records", rands at "Finance", and nowhere that could
 * answer "how much did I make this season?". Its recommendation, verbatim: "one book with three
 * tabs: Picked · Sold · Spent. That's her mental model already and it needs no translation."
 *
 * So this route is that book. /finances is now a redirect onto it (app/finances/page.tsx).
 *
 * WHY THE ROUTE THAT SURVIVED IS THIS ONE. Both doors were translated in all ten locales, but
 * only /records already carried the harvest form — the one thing the audit's "do not touch" list
 * singles out ("Crop, kilograms, optional photo, save… This is already the right shape; the
 * problem is finding it, not filling it"). Keeping /records means that form never moves; only its
 * front door did.
 */
const BOOK_TABS = ['picked', 'sold', 'spent', 'charts'] as const;
type BookTab = (typeof BOOK_TABS)[number];

function isBookTab(value: string | null): value is BookTab {
  return value !== null && (BOOK_TABS as readonly string[]).includes(value);
}

/* ── Format helpers ──────────────────────────────────────────────────────── */

function fmtDate(raw: string | null | undefined, lang = 'en'): string {
  if (!raw) return '—';
  const d = new Date(raw);
  return isNaN(d.getTime())
    ? raw
    : recordsDate(lang, d, false);
}

function isThisMonth(isoString: string | null | undefined): boolean {
  if (!isoString) return false;
  const d = new Date(isoString);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

/* ── Expense categories ──────────────────────────────────────────────────── */

const EXPENSE_CATEGORIES: ExpenseCategory[] = ['feed', 'seed', 'fuel', 'equipment', 'labour', 'transport', 'other'];

function categoryLabel(c: ExpenseCategory | null | undefined, lang = 'en'): string {
  if (!c) return '';
  if (lang === 'zu') {
    const labels: Record<ExpenseCategory, string> = { feed: 'Okuphakelayo', seed: 'Imbewu', fuel: 'Uphethiloli', equipment: 'Imishini', labour: 'Umsebenzi', transport: 'Ezokuthutha', other: 'Okunye' };
    return labels[c];
  }
  return recordsFill(lang, c.charAt(0).toUpperCase() + c.slice(1));
}

/**
 * This page is outside the lesson translation queue; keep small UI labels here until they are reviewed.
 * isiZulu keeps its inline wording; Sesotho, Tshivenda and Xitsonga read the source-keyed drafts in
 * lib/records-regional-drafts.ts, and show English where there is none.
 */
function recordsText(lang: string, english: string, isiZulu: string): string {
  return lang === 'zu' ? isiZulu : recordsFill(lang, english);
}

/** Keep the English beside isiZulu (and beside a regional draft) when a farmer may act on money or saved records. */
function recordsInstruction(lang: string, english: string, isiZulu: string): string {
  return lang === 'zu' ? `${english} — ${isiZulu}` : recordsPaired(lang, english);
}

function recordsMessage(lang: string, message: string): string {
  if (lang !== 'zu') return recordsFill(lang, message);
  const translations: Record<string, string> = {
    'Crop, kg and price are required.': 'Kudingeka isitshalo, u-kg nenani.',
    'Item and amount are required.': 'Kudingeka into nenani.',
    'Failed to save. Try again.': 'Ukulondoloza kuhlulekile. Zama futhi.',
    'Could not read that photo.': 'Asikwazanga ukufunda leso sithombe.',
    'Could not read the slip.': 'Asikwazanga ukufunda irisidi.',
    'Read it — check the numbers before saving.': 'Ifundiwe — hlola izinombolo ngaphambi kokulondoloza.',
    'Could not read the slip. The photo is still attached; enter the cost below.': 'Asikwazanga ukufunda irisidi. Isithombe sisaxhunyiwe; faka izindleko ngezansi.',
    'Photo attached. Enter the item, supplier and total below.': 'Isithombe sifakiwe. Faka into, umhlinzeki nenani eliphelele ngezansi.',
    'Lima needs a connection. You can still enter the cost and save this photo offline.': 'ULima udinga uxhumano. Usengafaka izindleko bese ugcina lesi sithombe ungaxhunyiwe.',
    'Lima reads photos up to 4 MB. You can still save this original photo and enter the cost yourself.': 'ULima ufunda izithombe ezingafika ku-4 MB. Usengagcina lesi sithombe sokuqala bese ufaka izindleko wena.',
    'Your account changed. Reopen this cost before asking Lima to read it.': 'I-akhawunti yakho ishintshile. Vula lezi zindleko futhi ngaphambi kokucela uLima azifunde.',
    'The item, supplier and total are ready. Check them against the receipt before saving.': 'Into, umhlinzeki nenani sekulungile. Kuqhathanise nerisidi ngaphambi kokulondoloza.',
    'Cost saved. Its original receipt photo is saved on this device only.': 'Izindleko zilondoloziwe. Isithombe sokuqala serisidi sigcinwe kule divayisi kuphela.',
    'Entry saved.': 'Okufakiwe kulondoloziwe.',
  };
  return translations[message] ?? recordsFill(lang, message);
}

/* ── Skeleton loader ─────────────────────────────────────────────────────── */

function Skeleton({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={`animate-pulse rounded-lg ${className}`}
      style={{ background: 'color-mix(in srgb, var(--border) 55%, transparent)', ...style }}
    />
  );
}

/* ── Summary cards ───────────────────────────────────────────────────────── */

interface SummaryProps {
  sales: SalesLog[];
  production: ProductionLog[];
  expenses: ExpenseLog[];
  invoices: SavedInvoice[];
  loading: boolean;
}

/**
 * The orchard switch, read once on mount.
 *
 * Both kilogram tiles on this screen used to ignore it while the finance graphs and
 * the Records screen honoured it, so with the switch off the same farm showed two
 * different "kg" figures on one page and nothing on screen said why. The switch is
 * a kilogram filter only — it has never touched money, and it must not start here.
 */
function useIncludePerennials(): boolean {
  const [include, setInclude] = useState(DEFAULT_INCLUDE_PERENNIALS);
  useEffect(() => { setInclude(loadIncludePerennials()); }, []);
  return include;
}

/** Kilograms in scope, plus what was left out — never one without the other. */
function scopeKg(rows: { crop: string; kg?: number | null; quantity?: number; unit?: string }[], includePerennials: boolean) {
  let counted = 0;
  let excluded = 0;
  const excludedNames = new Set<string>();
  for (const row of rows) {
    const kg = recordWeightKg(row);
    if (kg === null) continue;
    if (countsWithScope(row.crop, includePerennials)) counted += kg;
    // The catalogue's own name: a picker-written harvest and a hand-typed sale are one fruit,
    // and naming it twice makes a farmer count trees they do not have.
    else { excluded += kg; excludedNames.add(produceDisplayName(row.crop)); }
  }
  return { counted, excluded, excludedNames: [...excludedNames].sort((a, b) => a.localeCompare(b, 'en-ZA')), quantities: quantityTotals(rows.filter((row) => recordWeightKg(row) === null || countsWithScope(row.crop, includePerennials))) };
}

function SummaryCards({ sales, production, expenses, invoices, loading }: SummaryProps) {
  const { lang } = useLanguage();
  const includePerennials = useIncludePerennials();
  const thisMonthSales = cashLedgerSales(sales, invoices.map(invoice => invoice.id)).filter((s) => isThisMonth(s.sold_at));
  const thisMonthPaidInvoices = invoices.filter((i) => i.status === 'paid' && isThisMonth(i.paidAt));
  const moneyReview = reviewInvoiceRandPeriod(invoices, { status: 'paid', dateField: 'paidAt', inPeriod: isThisMonth });
  const totalRevenue = moneyReview.status === 'held' ? null : cashIncomeTotal(thisMonthSales, thisMonthPaidInvoices, invoices);
  const totalSpent = expenses
    .filter((x) => isThisMonth(x.spent_at))
    .reduce((acc, x) => acc + (x.amount ?? 0), 0);
  const monthKg = scopeKg(production.filter((p) => isThisMonth(p.logged_at)), includePerennials);

  const cards = [
    {
      icon: <TrendingUp size={16} />,
      label: recordsText(lang, 'Sold this month', 'Okudayisiwe kule nyanga'),
      value: nullableRand(totalRevenue),
      color: 'var(--record-positive)',
      bg: 'rgba(46,107,58,0.08)',
      border: 'rgba(46,107,58,0.18)',
    },
    {
      icon: <Receipt size={16} />,
      label: recordsText(lang, 'Spent this month', 'Okusetshenzisiwe kule nyanga'),
      value: totalSpent ? fmtZAR(totalSpent) : 'R 0',
      color: 'var(--record-negative)',
      bg: 'rgba(192,122,30,0.08)',
      border: 'rgba(192,122,30,0.18)',
    },
    {
      icon: <Scale size={16} />,
      label: recordsFill(lang, 'Picked this month'),
      value: <RecordQuantitySummary compact totals={monthKg.quantities} />,
      color: 'var(--color-water)',
      bg: 'rgba(35,94,134,0.08)',
      border: 'rgba(35,94,134,0.18)',
    },
  ];

  return (
    <>
      <div className="grid grid-cols-3 gap-3">
      {cards.map((card, i) => (
        <div
          key={i}
          className="rounded-2xl p-3 flex flex-col gap-2"
          style={{
            background: card.bg,
            border: `1px solid ${card.border}`,
          }}
        >
          <div style={{ color: card.color }}>{card.icon}</div>
          {loading ? (
            <>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-3 w-full" />
            </>
          ) : (
            <>
              <div
                className="font-display font-bold text-sm leading-tight whitespace-nowrap"
                style={{ color: 'var(--color-ink)' }}
              >
                {card.value}
              </div>
              <p className="text-xs leading-tight break-words hyphens-auto min-w-0" style={{ color: 'var(--color-muted-strong)' }}>
                {card.label}
              </p>
            </>
          )}
        </div>
      ))}
      </div>
      {!loading && <CurrencyReviewNotice review={moneyReview} />}
      {!loading && monthKg.excluded > 0 && (
        /* Named and quantified, never just subtracted. The same condition that makes a
           capped chart axis honest rather than wrong applies to a filtered total: a
           number with its missing part nowhere on screen is not a filtered figure. */
        <p className="font-sans text-xs mt-2" style={{ color: 'var(--color-muted-strong)' }}>
          {recordsTemplate(lang,
            moneyReview.status === 'held' ? 'Orchard is switched off, so {kg} kg is not in the harvest figure: {names}.' : 'Orchard is switched off, so {kg} kg is not in the harvest figure: {names}. The rand figures still count every sale.',
            moneyReview.status === 'held' ? 'Orchard is switched off, so {kg} kg is not in the harvest figure: {names}.' : 'Ingadi yezithelo icishiwe, ngakho u-{kg} kg awufakiwe esivunweni: {names}. Amanani erandi asabala konke okudayisiwe.',
            { kg: monthKg.excluded.toFixed(1), names: monthKg.excludedNames.join(', ') })}
        </p>
      )}
    </>
  );
}

/* ── Simple mode: one plain-language answer, above the tabs ─────────────────
 *
 * The Charts tab is All tools only in Simple, so this is Simple's one number: the same 12-month
 * totalInZar / totalOutZar / totalNetZar the Charts tab's cash-flow chart computes (buildFinanceSeries()
 * in lib/finance-series.ts) — never a second calculation of the same money-in/out arithmetic.
 */
function SimpleMoneySummary({ series, lang }: { series: FinanceSeries; lang: string }) {
  if (!series.hasRecords) return null;
  const net = series.totalNetZar;
  if (net === null || series.totalInZar === null) return <div className="rounded-2xl p-4"><p className="font-display font-bold text-xl">Unavailable</p><CurrencyReviewNotice review={series.moneyReview} /><p>Money out {fmtZAR(series.totalOutZar)}</p></div>;
  const headline = net < 0
    ? recordsTemplate(lang, 'You spent {amount} more than you made', 'Usebenzise i-{amount} ngaphezu kwalokho okutholile', { amount: fmtZAR(Math.abs(net)) })
    : recordsTemplate(lang, 'You kept {amount}', 'Ugcine i-{amount}', { amount: fmtZAR(net) });
  return (
    <div
      className="rounded-2xl p-4"
      style={{
        background: net < 0 ? 'rgba(192,122,30,0.08)' : 'rgba(46,107,58,0.08)',
        border: `1px solid ${net < 0 ? 'rgba(192,122,30,0.18)' : 'rgba(46,107,58,0.18)'}`,
      }}
    >
      <p className="font-display font-bold text-xl" style={{ color: 'var(--color-ink)' }}>{headline}</p>
      <p className="font-sans text-sm mt-1" style={{ color: 'var(--color-muted-strong)' }}>
        {recordsTemplate(
          lang,
          'Money in {moneyIn} · Money out {moneyOut}',
          'Imali engenile {moneyIn} · Imali ephumile {moneyOut}',
          { moneyIn: fmtZAR(series.totalInZar), moneyOut: fmtZAR(series.totalOutZar) },
        )}
      </p>
      <p className="font-sans text-xs mt-2" style={{ color: 'var(--text-secondary)' }}>
        {recordsText(lang, 'Only what you have written down.', 'Yilokho kuphela osukubhalile.')}
      </p>
    </div>
  );
}

/* ── Recent sales/expenses/invoices ledger (phone) ───────────────────────── */

// Unified row shape the phone ledger renders — one of sale | expense | invoice.
interface PhoneRow {
  kind: 'sale' | 'expense' | 'invoice';
  id: string;
  iso: string;
  title: string;
  subtitle: string;
  amount: number | null;
  moneyLabel?: string;
  positive: boolean; // true = money in (green), false = money out (amber)
}

function RecordDocument({ kind, id, invoices, expenses, sales }: { kind: string; id: string; invoices: SavedInvoice[]; expenses: ExpenseLog[]; sales: SalesLog[] }) {
  const { lang } = useLanguage();
  const sale = kind === 'sale' ? sales.find(row => row.id === id) : undefined;
  const invoice = kind === 'invoice' ? invoices.find((row) => row.id === id) : sale ? invoices.find(row => row.id === sale.invoice_id || row.sourceSaleId === sale.id) : undefined;
  const expense = kind === 'expense' ? expenses.find((row) => row.id === id) : undefined;
  if (invoice) return <Link className={styles.documentLink} href={`/invoice?view=${encodeURIComponent(invoice.id)}`} aria-label={`${recordsText(lang, 'View invoice', 'Buka i-invoyisi')} ${invoice.no}`}><Eye size={16} /> {recordsText(lang, 'Invoice', 'I-invoyisi')} #{String(invoice.no).padStart(4, '0')} · {recordsText(lang, 'View', 'Buka')}</Link>;
  if (sale?.invoice_source_sale) return <Link className={styles.documentLink} href={`/invoice?sale=${encodeURIComponent(sale.id)}`}><FileText size={16} /> {recordsText(lang, 'Recover invoice', 'Buyisa i-invoyisi')}</Link>;
  if (sale && !sale.invoice_id && (recordQuantity(sale) ?? 0) > 0 && Number.isFinite(sale.amount) && sale.amount > 0) return <Link className={styles.documentLink} href={`/invoice?sale=${encodeURIComponent(sale.id)}`}><FileText size={16} /> {recordsText(lang, 'Create invoice', 'Dala i-invoyisi')}</Link>;
  if (expense) return <ReceiptPreview expense={expense} />;
  return null;
}

function toPhoneRows(sales: SalesLog[], expenses: ExpenseLog[], invoices: SavedInvoice[], lang = 'en'): PhoneRow[] {
  const saleRows: PhoneRow[] = cashLedgerSales(sales, invoices.map((invoice) => invoice.id)).map((s) => ({
    kind: 'sale', id: s.id, iso: s.sold_at ?? '',
    title: s.crop, subtitle: s.buyer ? `${recordsText(lang, 'via', 'ku')} ${s.buyer} · ${recordsQuantityLabel(s, lang)}` : `${recordsQuantityLabel(s, lang)}`,
    amount: s.amount ?? 0, positive: true,
  }));
  const expenseRows: PhoneRow[] = expenses.map((x) => ({
    kind: 'expense', id: x.id, iso: x.spent_at ?? '',
    title: x.item, subtitle: [categoryLabel(x.category, lang), x.supplier].filter(Boolean).join(' · '),
    amount: x.amount ?? 0, positive: false,
  }));
  const paidInvoiceRows: PhoneRow[] = invoices
    .filter((i) => i.status === 'paid')
    .map((i) => ({
      kind: 'invoice', id: i.id, iso: i.paidAt ?? '',
      title: i.items.map((item) => item.desc).join(', '),
      subtitle: `${i.billTo || recordsText(lang, 'Farm gate', 'Epulazini')} · ${i.items.map((item) => `${item.qty} ${item.unit}`).join(', ')} · ${recordsText(lang, 'Paid', 'Ikhokhiwe')}`,
      amount: invoiceRandConsumerEligibility(i).status === 'eligible' ? i.total ?? 0 : null, moneyLabel: invoiceMoneyLabel(i, lang), positive: true,
    }));
  return [...saleRows, ...expenseRows, ...paidInvoiceRows].sort((a, b) => (b.iso ?? '').localeCompare(a.iso ?? ''));
}

interface SalesLedgerProps {
  sales: SalesLog[];
  expenses: ExpenseLog[];
  invoices: SavedInvoice[];
  loading: boolean;
  onEditSale: (s: SalesLog) => void;
  onEditExpense: (x: ExpenseLog) => void;
  onDeleteSale: (id: string) => void;
  onDeleteExpense: (id: string) => void;
  /**
   * Which half of the book this list is standing in.
   *
   * A FILTER, NOT A SECOND LEDGER. Sold and Spent are two tabs over the same rows, built by the
   * same toPhoneRows() from the same three sources — so a paid invoice can still only appear
   * once, and the duplicate-income check upstream still sees the whole picture. Omitting it keeps
   * the old combined "Recent activity" list, which is what the desktop export still reads.
   */
  only?: 'in' | 'out';
  heading: string;
  emptyMessage: string;
}

function SalesLedger({ sales, expenses, invoices, loading, onEditSale, onEditExpense, onDeleteSale, onDeleteExpense, only, heading, emptyMessage }: SalesLedgerProps) {
  const { lang } = useLanguage();
  const allRows = toPhoneRows(sales, expenses, invoices, lang);
  const rows = only ? allRows.filter((r) => r.positive === (only === 'in')) : allRows;

  // Two-tap delete: first tap arms (shows confirm), second tap within 3.5s deletes.
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function requestDelete(row: PhoneRow) {
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    if (pendingDelete === row.id) {
      setPendingDelete(null);
      if (row.kind === 'sale') onDeleteSale(row.id);
      else if (row.kind === 'expense') onDeleteExpense(row.id);
      return;
    }
    setPendingDelete(row.id);
    pendingTimer.current = setTimeout(() => setPendingDelete(null), 3500);
  }

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
    >
      <CurrencyReviewNotice review={reviewInvoiceRandBasis(invoices.filter(invoice => invoice.status === 'paid'), invoices)} />
      <div
        className="px-4 py-3 flex items-center gap-2"
        style={{ borderBottom: '1px solid var(--color-border)' }}
      >
        <Receipt size={14} style={{ color: 'var(--color-muted-strong)' }} />
        <span className="text-xs uppercase tracking-wider" style={{ color: 'var(--color-muted-strong)' }}>
          {heading}
        </span>
      </div>

      {loading ? (
        <div className="p-4 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-2/3" style={{ animationDelay: `${i * 80}ms` }} />
                <Skeleton className="h-3 w-1/3" style={{ animationDelay: `${i * 80 + 40}ms` }} />
              </div>
              <Skeleton className="h-4 w-16" style={{ animationDelay: `${i * 80}ms` }} />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState message={emptyMessage} />
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
          {rows.map((item) => (
            <div key={`${item.kind}-${item.id}`} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="flex-1 min-w-0">
                <p
                  className="text-sm font-display font-medium leading-snug truncate"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {item.title}
                </p>
                {item.subtitle && (
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {item.subtitle}
                  </p>
                )}
                <div className={styles.documents}><RecordDocument kind={item.kind} id={item.id} invoices={invoices} expenses={expenses} sales={sales} /></div>
              </div>
              <div className="flex-shrink-0 text-right">
                <p
                  className="text-sm font-display font-semibold whitespace-nowrap"
                  style={{ color: item.positive ? 'var(--record-positive)' : 'var(--record-negative)' }}
                >
                  {item.moneyLabel ? (item.moneyLabel === 'Currency unavailable' ? item.moneyLabel : `+${item.moneyLabel}`) : `${item.positive ? '+' : '-'}${nullableRand(item.amount)}`}
                </p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {fmtDate(item.iso, lang)}
                </p>
              </div>
              {item.kind !== 'invoice' && (
                <div className="flex-shrink-0 flex items-center gap-1 pl-1">
                  <button
                    type="button"
                    aria-label={recordsText(lang, 'Edit', 'Hlela')}
                    onClick={() => {
                      const src = item.kind === 'sale' ? sales.find((s) => s.id === item.id) : expenses.find((x) => x.id === item.id);
                      if (!src) return;
                      if (item.kind === 'sale') onEditSale(src as SalesLog); else onEditExpense(src as ExpenseLog);
                    }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted-strong)', opacity: 0.55 }}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={pendingDelete === item.id ? recordsText(lang, 'Confirm delete', 'Qinisekisa ukususa') : recordsText(lang, 'Delete', 'Susa')}
                    onClick={() => requestDelete(item)}
                    style={pendingDelete === item.id
                      ? { background: 'rgba(196,58,58,0.12)', border: '1px solid rgba(196,58,58,0.35)', borderRadius: 8, cursor: 'pointer', minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 6px', color: '#B23A3A', fontSize: 12, fontFamily: 'inherit', fontWeight: 600 }
                      : { background: 'none', border: 'none', cursor: 'pointer', minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted-strong)', opacity: 0.55 }}
                  >
                    {pendingDelete === item.id ? recordsText(lang, 'Sure?', 'Uqinisekile?') : <Trash2 size={14} />}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Log a sale form ─────────────────────────────────────────────────────── */

interface SaleFormState {
  enterprise: GrowingEnterprise | null;
  crop: string;
  expenseCrop: string;
  quantity: string;
  unit: RecordUnit;
  price: string;
  buyer: string;
  category: ExpenseCategory | null;
  loading: boolean;
  error: string;
}

// Editing target: either an existing sale or expense being edited, or null for a fresh entry.
export type EditTarget = { type: 'sale'; row: SalesLog } | { type: 'expense'; row: ExpenseLog } | null;

const emptyForm = (): SaleFormState => ({ enterprise: null, crop: '', expenseCrop: '', quantity: '', unit: 'kg', price: '', buyer: '', category: null, loading: false, error: '' });

// `alwaysOpen` skips the collapsed "New entry" button state (the desktop modal
// provides its own open/close chrome); `onDone` fires on cancel or successful
// save so that chrome can dismiss itself. `online` is the SAME navigator.onLine
// signal the ledger's offline banner uses (lifted from the page below) — reused
// here, not duplicated, to word the timeout message honestly (see handleSubmit).
//
// `lockKind` is what the Sold and Spent tabs use. The money-in/money-out toggle was the right
// control on a single combined Finance screen and is the wrong one inside a tab that already
// says which half of the book you are in: a farmer standing on "Spent" who taps New entry and
// gets a form defaulting to "Money in" has been asked the same question twice, and the second
// answer overrides the first silently. Locking it does not remove a write path — both branches of
// handleSubmit are still reachable, one from each tab. `addLabel` names the button for the same
// reason: "New entry" on a tab called Spent tells her nothing she did not already say.
function LogSaleForm({ onSaved, editing, onCancelEdit, alwaysOpen = false, onDone, online, lockKind, addLabel = 'New entry', onSavingChange }: { onSaved: () => void; editing: EditTarget; onCancelEdit: () => void; alwaysOpen?: boolean; onDone?: () => void; online: boolean; lockKind?: 'in' | 'out'; addLabel?: string; onSavingChange?: (saving: boolean) => void }) {
  const { lang } = useLanguage();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'in' | 'out'>(lockKind ?? 'in');
  const quickSale = kind === 'in' && !editing;
  const invoiceSource = useInvoiceBookSource({ enabled: quickSale && (open || alwaysOpen) });
  const salePending = useRef(false), saleSequence = useRef(0);
  const [form, setForm] = useState<SaleFormState>(emptyForm());
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState('');
  const [shownSlip, setShownSlip] = useState<ExpenseLog | null>(null);
  const [receiptPhoto, setReceiptPhoto] = useState<File | null>(null);
  const [receiptUrl, setReceiptUrl] = useState('');
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [saveNote, setSaveNote] = useState('');
  const slipInputRef = useRef<HTMLInputElement>(null);
  const slipUploadRef = useRef<HTMLInputElement>(null);
  const receiptScopeRef = useRef(expenseReceiptScope());
  const receiptOwner = useRef(activeAccountUid());
  const draftExpenseId = useRef<string | null>(null);
  const receiptRequest = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    if (!quickSale) return;
    ++saleSequence.current; salePending.current = false;
    setForm(emptyForm()); setSaveNote('');
  }, [invoiceSource.epoch, quickSale]);

  useEffect(() => { onSavingChange?.(form.loading); }, [form.loading, onSavingChange]);

  const isIn = kind === 'in';
  const clearReceiptDraft = () => {
    receiptRequest.current += 1;
    scanAbort.current?.abort();
    setScanning(false); setReadingPhoto(false); setReceiptPhoto(null); setShownSlip(null);
    setScanNote(''); draftExpenseId.current = null;
  };
  const reset = () => { setForm(emptyForm()); clearReceiptDraft(); };
  const receiptWorkIsCurrent = (request: number) => mounted.current && request === receiptRequest.current && receiptScopeIsCurrent(receiptScopeRef.current);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; receiptRequest.current += 1; scanAbort.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!receiptPhoto) { setReceiptUrl(''); return; }
    const url = URL.createObjectURL(receiptPhoto);
    setReceiptUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [receiptPhoto]);

  // Prefill the form when a row is handed in for editing (from the ledger's ✎
  // button). When the edit ends elsewhere (e.g. saved via the desktop modal
  // while this instance sits hidden in the phone branch), close and reset so
  // stale prefill can't be re-submitted as a NEW entry later.
  useEffect(() => {
    clearReceiptDraft();
    setSaveNote('');
    if (!editing) {
      setOpen(false);
      setForm(emptyForm());
      setScanNote('');
      // Back to the tab's own half of the book. Without this, editing a sale and then cancelling
      // would leave a Spent-tab form quietly set to "Money in".
      if (lockKind) setKind(lockKind);
      return;
    }
    setOpen(true);
    setScanNote('');
    if (editing.type === 'sale') {
      setKind('in');
      setForm({ enterprise: editing.row.enterprise ?? null, crop: editing.row.crop, expenseCrop: '', quantity: String(recordQuantity(editing.row) ?? ''), unit: recordUnit(editing.row) ?? 'kg', price: String(editing.row.amount ?? ''), buyer: editing.row.buyer ?? '', category: null, loading: false, error: '' });
    } else {
      setKind('out');
      setForm({ enterprise: editing.row.enterprise ?? null, crop: editing.row.item, expenseCrop: editing.row.crop ?? '', quantity: '', unit: 'kg', price: String(editing.row.amount ?? ''), buyer: editing.row.supplier ?? '', category: editing.row.category ?? null, loading: false, error: '' });
    }
  }, [editing, lockKind]);

  // Selecting a photo is free, offline and draft-only. AI reading is a separate
  // explicit action; either way the original stays attached to the same draft.
  async function handlePickReceipt(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const request = ++receiptRequest.current;
    scanAbort.current?.abort();
    setScanning(false); setReadingPhoto(true); setScanNote(''); setSaveNote('');
    try {
      await validateExpenseReceipt(file);
      if (!receiptWorkIsCurrent(request)) return;
      setReceiptPhoto(file); setShownSlip(null);
      setForm(f => ({ ...f, error: '' }));
    } catch (error) {
      if (receiptWorkIsCurrent(request)) setForm(f => ({ ...f, error: recordsMessage(lang, userFacingMessage(error, 'Could not read that photo.', k => translate(lang, k))) }));
    } finally { if (receiptWorkIsCurrent(request)) setReadingPhoto(false); }
  }

  async function handleScan() {
    const file = receiptPhoto;
    if (!file || scanning || !receiptScopeIsCurrent(receiptScopeRef.current)) return;
    // The tour never submits an uploaded personal photo to a paid service.
    if (isSampleMode()) { setScanNote(recordsText(lang, 'Photo attached. Enter the item, supplier and total below.', 'Isithombe sifakiwe. Faka into, umhlinzeki nenani eliphelele ngezansi.')); return; }
    if (!online) { setScanNote(recordsText(lang, 'Lima needs a connection. You can still enter the cost and save this photo offline.', 'ULima udinga uxhumano. Usengafaka izindleko bese ugcina lesi sithombe ungaxhunyiwe.')); return; }
    if (file.size > 4 * 1024 * 1024) { setScanNote(recordsText(lang, 'Lima reads photos up to 4 MB. You can still save this original photo and enter the cost yourself.', 'ULima ufunda izithombe ezingafika ku-4 MB. Usengagcina lesi sithombe sokuqala bese ufaka izindleko wena.')); return; }
    const requestUser = getFirebase()?.auth.currentUser;
    if (!requestUser || requestUser.uid !== receiptOwner.current) { setScanNote(recordsText(lang, 'Your account changed. Reopen this cost before asking Lima to read it.', 'I-akhawunti yakho ishintshile. Vula lezi zindleko futhi ngaphambi kokucela uLima azifunde.')); return; }
    const request = receiptRequest.current;
    scanAbort.current?.abort();
    const controller = new AbortController();
    scanAbort.current = controller;
    setScanning(true);
    setScanNote('');
    setForm((f) => ({ ...f, error: '' }));
    try {
      const dataUrl: string = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = rej;
        r.readAsDataURL(file);
      });
      const data = dataUrl.split(',')[1] ?? '';
      const mediaType = dataUrl.slice(5, dataUrl.indexOf(';')) || 'image/jpeg';
      const headers = { 'Content-Type': 'application/json', ...await paidApiHeaders(requestUser) };
      if (!receiptWorkIsCurrent(request) || isSampleMode() || getFirebase()?.auth.currentUser?.uid !== requestUser.uid) return;
      const resp = await fetch('/api/read-slip', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({ image: { data, mediaType } }),
      });
      const r = await resp.json();
      if (!receiptWorkIsCurrent(request) || getFirebase()?.auth.currentUser?.uid !== requestUser.uid) return;
      if (r.ok) {
        setForm((f) => ({
          ...f,
          crop: r.item || f.crop,
          price: r.amount ? String(r.amount) : f.price,
          buyer: r.supplier || f.buyer,
          error: '',
        }));
        setScanNote(recordsMessage(lang, r.note || 'Read it — check the numbers before saving.'));
      } else {
        setScanNote(recordsMessage(lang, r.error || 'Could not read the slip.'));
      }
    } catch {
      if (receiptWorkIsCurrent(request) && !controller.signal.aborted) setScanNote(recordsMessage(lang, 'Could not read the slip. The photo is still attached; enter the cost below.'));
    } finally {
      if (receiptWorkIsCurrent(request)) setScanning(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.loading || readingPhoto || scanning || quickSale && salePending.current) return;
    if (quickSale && (!invoiceSource.ready || !invoiceSource.book || !invoiceSource.isActorCurrent() || !invoiceBookIsCurrent(invoiceSource.book))) {
      setForm(f => ({ ...f, error: 'Check the current invoice records before saving this sale.' })); return;
    }
    const what = form.crop.trim();
    const amount = parseDecimalInput(form.price);
    const quantity = parseDecimalInput(form.quantity);
    if (!what || !Number.isFinite(amount) || amount < 0 || (isIn && (!Number.isFinite(quantity) || quantity <= 0))) {
      setForm((f) => ({ ...f, error: isIn ? recordsPaired(lang, 'Product, quantity and amount are required.') : lang === 'zu' ? 'Kudingeka into nenani.' : recordsPaired(lang, 'Item and amount are required.') }));
      return;
    }
    const attempt = quickSale ? ++saleSequence.current : 0;
    if (quickSale) salePending.current = true;
    setForm((f) => ({ ...f, loading: true, error: '' }));
    try {
      const sampling = isSampleMode();
      if (isIn) {
        if (editing?.type === 'sale') {
          const patch = { enterprise: form.enterprise, crop: what, ...recordQuantityPayload(quantity, form.unit), amount, buyer: form.buyer.trim() || null };
          if (sampling) updateSandboxSale(editing.row.id, patch); else await updateSale(editing.row.id, patch);
        } else {
          const row = { enterprise: form.enterprise, crop: what, ...recordQuantityPayload(quantity, form.unit), amount, buyer: form.buyer.trim() || null, sold_at: new Date().toISOString() };
          const invoice = await addSale(row, invoiceSource.book!);
          // This save legitimately replaces its raw source. Completion belongs
          // to the original actor, not to the now-obsolete pre-write token.
          if (!mounted.current || attempt !== saleSequence.current || !invoiceSource.isActorCurrent()) return;
          reset();
          setSaveNote(sampling ? 'DEMO sale recorded. Your personal invoice records are unchanged.' : 'Sale and invoice saved.');
          invoiceSource.reload();
          if (!invoiceSource.isActorCurrent()) return;
          setOpen(false); onCancelEdit();
          if (!invoiceSource.isActorCurrent()) return;
          onSaved();
          if (!invoiceSource.isActorCurrent()) return;
          onDone?.();
          if (!invoiceSource.isActorCurrent()) return;
          router.push(`/invoice?view=${encodeURIComponent(invoice.id)}`);
          return;
        }
      } else {
        const expenseId = editing?.type === 'expense' ? editing.row.id : (draftExpenseId.current ??= crypto.randomUUID());
        await saveExpenseWithReceipt({
          scope: receiptScopeRef.current, expenseId, photo: receiptPhoto,
          isQueuedWrite: error => error instanceof WriteTimeoutError,
          saveExpense: async () => {
            const patch = { enterprise: form.enterprise, item: what, amount, supplier: form.buyer.trim() || null, category: form.category, crop: form.expenseCrop.trim() || null };
            if (editing?.type === 'expense') {
              if (sampling) updateSandboxExpense(expenseId, patch); else await updateExpense(expenseId, patch, receiptOwner.current);
            } else {
              const row = { ...patch, id: expenseId, spent_at: new Date().toISOString() };
              if (sampling) addSandboxExpense(row); else await addExpense(row, receiptOwner.current);
            }
          },
        });
      }
      if (!mounted.current || (!isIn && !receiptScopeIsCurrent(receiptScopeRef.current))) return;
      setSaveNote(recordsText(lang, !isIn && receiptPhoto ? 'Cost saved. Its original receipt photo is saved on this device only.' : 'Entry saved.', !isIn && receiptPhoto ? 'Izindleko zilondoloziwe. Isithombe sokuqala serisidi sigcinwe kule divayisi kuphela.' : 'Okufakiwe kulondoloziwe.'));
      reset();
      setOpen(false);
      onCancelEdit();
      onSaved();
      onDone?.();
    } catch (err) {
      if (quickSale && (attempt !== saleSequence.current || !invoiceSource.isActorCurrent())) return;
      if (!mounted.current || (!isIn && !receiptScopeIsCurrent(receiptScopeRef.current))) return;
      if (!quickSale && err instanceof WriteTimeoutError) {
        // lib/db/queries.ts gave up waiting for the server to confirm — but persistentLocalCache
        // (lib/firebase/init.ts) means the entry is already durably saved on this device and
        // Firestore is still trying to send it in the background; it is NOT lost and does NOT need
        // retyping. Clear the fields (not just the spinner) so a farmer re-reading this message and
        // tapping Save again can't accidentally log the same sale or cost twice — the ledger has
        // never forgiven that (see lib/duplicate-income.ts). Leave the form open so she can read it.
        clearReceiptDraft();
        setForm(() => ({
          ...emptyForm(),
          error: online
            ? recordsInstruction(lang, 'The entry is saved on your phone, waiting for the server to confirm. Any attached receipt photo stays on this device only.', 'Okufakiwe kulondolozwe ocingweni lwakho futhi kulindele ukuqinisekiswa yiseva. Isithombe serisidi esifakiwe sigcinwa kule divayisi kuphela.')
            : recordsInstruction(lang, "You're offline. The entry is saved on your phone, waiting to send. Any attached receipt photo stays on this device only.", 'Awuxhunyiwe. Okufakiwe kulondolozwe ocingweni lwakho futhi kulindele ukuthunyelwa. Isithombe serisidi esifakiwe sigcinwa kule divayisi kuphela.'),
        }));
        setScanNote('');
        onSaved();
        return;
      }
      setForm((f) => ({ ...f, loading: false, error: recordsMessage(lang, userFacingMessage(err, quickSale ? 'The sale could not be confirmed. Check the invoice records before saving again.' : 'Failed to save. Try again.', k => translate(lang, k))) }));
    } finally {
      if (quickSale && attempt === saleSequence.current) salePending.current = false;
    }
  }

  function closeForm() {
    if (form.loading) return;
    setOpen(false);
    reset();
    onCancelEdit();
    onDone?.();
  }

  if (!open && !alwaysOpen) {
    return (
      <div>
      {saveNote && <p role="status" className="text-sm mb-2" style={{ color: 'var(--color-ink)' }}>{saveNote}</p>}
      <button
        type="button"
        onClick={() => { setSaveNote(''); setOpen(true); }}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-display font-semibold transition-all"
        style={{ background: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.22)', color: 'var(--color-canvas)' }}
      >
        <Plus size={16} />
        {addLabel}
      </button>
      </div>
    );
  }

  const accent = isIn ? '#2E6B3A' : '#C07A1E';
  const idPrefix = alwaysOpen ? 'ledger-modal' : 'ledger';

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
      <div className="px-4 pt-3 pb-2">
        {editing ? (
          <p className="text-xs font-sans font-semibold uppercase tracking-wider" style={{ color: 'var(--color-muted-strong)' }}>
            {recordsText(lang, `Editing ${editing.type === 'sale' ? 'sale' : 'cost'}`, `Kuhlelwa ${editing.type === 'sale' ? 'ukudayisa' : 'izindleko'}`)}
          </p>
        ) : lockKind ? (
          /* The tab already answered "in or out". Saying it once, as a heading, beats asking
             again with a toggle whose wrong half is one mis-tap away. */
          <p className="text-xs font-sans font-semibold uppercase tracking-wider" style={{ color: 'var(--color-muted-strong)' }}>
            {recordsText(lang, lockKind === 'in' ? 'Money you were paid' : 'Money you paid out', lockKind === 'in' ? 'Imali oyitholile' : 'Imali oyikhokhile')}
          </p>
        ) : (
          /* Money in / out toggle */
          <div className="flex rounded-xl p-0.5 gap-0.5" style={{ background: 'color-mix(in srgb, var(--border) 50%, transparent)', border: '1px solid var(--color-border)' }}>
            {([['in', recordsText(lang, 'Money in', 'Imali engenayo')], ['out', recordsText(lang, 'Money out', 'Imali ephumayo')]] as const).map(([k, label]) => (
              <button key={k} type="button" disabled={form.loading} onClick={() => { clearReceiptDraft(); setKind(k); setForm((f) => ({ ...f, error: '' })); }}
                className="flex-1 py-1.5 rounded-lg font-sans font-semibold transition-all"
                style={kind === k
                  ? { background: k === 'in' ? '#2E6B3A' : '#9A6018', color: '#fff', fontSize: 13 }
                  : { color: 'var(--color-muted-strong)', fontSize: 13, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {quickSale && <div className="px-4"><QuickSaleCurrencyNotice /><InvoiceStorageNotice />
        {!invoiceSource.ready && <button type="button" disabled={form.loading || !invoiceSource.isActorCurrent()}
          className="min-h-11 rounded-lg border px-3 py-2 text-sm" onClick={() => {
            if (invoiceSource.reload()) { reset(); setSaveNote(''); }
            else setForm(f => ({ ...f, error: 'The invoice records are still unavailable. Check the storage notice before saving.' }));
          }}>Reload invoice records and clear this draft</button>}
      </div>}
      <form onSubmit={handleSubmit} className="p-4 pt-2 space-y-3">
        <fieldset disabled={form.loading || quickSale && !invoiceSource.ready} className="contents">
        <label className="block text-sm">{recordsText(lang, 'Growing area for this entry (optional)', 'Indawo yokulima yalokhu okufakiwe (uma uthanda)')}
          <select className="dark-input w-full rounded-lg border px-3 py-2 mt-1" style={{ background: 'var(--bg-1)', borderColor: 'var(--border)', color: 'var(--text-primary)', colorScheme: 'light dark' }} value={form.enterprise ?? ''} onChange={e => setForm(f => ({ ...f, enterprise: e.target.value ? e.target.value as GrowingEnterprise : null }))}>
            <option value="">{recordsText(lang, 'Unassigned', 'Ayikabelwanga')}</option><option value="vegetables">{recordsText(lang, 'Vegetable beds', 'Imibhede yemifino')}</option><option value="staples">{recordsText(lang, 'Staple plots', 'Amasimu ezitshalo eziyisisekelo')}</option>{!isIn && <option value="shared">{recordsText(lang, 'Shared by beds and staple plots', 'Kwabiwe phakathi kwemibhede namasimu ezitshalo eziyisisekelo')}</option>}<option value="other">{recordsText(lang, 'Orchard / other', 'Ingadi yezithelo / okunye')}</option>
          </select>
          <span className="block text-xs mt-1">{recordsInstruction(lang, 'Choose only when this sale or cost belongs to that growing area.', 'Khetha kuphela uma lokhu kudayisa noma lezi zindleko kuvela kuleyo ndawo yokulima.')}</span>
        </label>
        {/* The original belongs to the cost, regardless of whether Lima reads it. */}
        {!isIn && (
          <div className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--color-border)' }}>
            <p className="text-sm font-semibold" style={{ color: 'var(--color-ink)' }}>{recordsText(lang, 'Receipt photo', 'Isithombe serisidi')} <span className="font-normal">({recordsText(lang, 'optional', 'uma uthanda')})</span></p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => slipInputRef.current?.click()} disabled={readingPhoto || scanning} className="inline-flex items-center gap-2 rounded-lg border px-3 text-sm" style={{ minHeight: 44 }}><Camera size={17} /> {recordsText(lang, 'Take photo', 'Thatha isithombe')}</button>
              <button type="button" onClick={() => slipUploadRef.current?.click()} disabled={readingPhoto || scanning} className="inline-flex items-center gap-2 rounded-lg border px-3 text-sm" style={{ minHeight: 44 }}><Upload size={17} /> {recordsText(lang, 'Choose photo', 'Khetha isithombe')}</button>
            </div>
            <input ref={slipInputRef} type="file" accept={EXPENSE_RECEIPT_ACCEPT} capture="environment" className="hidden" onChange={handlePickReceipt} aria-label={recordsText(lang, 'Take a receipt photo', 'Thatha isithombe serisidi')} />
            <input ref={slipUploadRef} type="file" accept={EXPENSE_RECEIPT_ACCEPT} className="hidden" onChange={handlePickReceipt} aria-label={recordsText(lang, 'Choose a receipt photo', 'Khetha isithombe serisidi')} />
            <p className="text-xs" style={{ color: 'var(--color-muted-strong)' }}>{recordsInstruction(lang, 'Works offline. The original photo saves with this cost on this device only. JPG, PNG or WebP, up to 10 MB.', 'Isebenza ungaxhunyiwe. Isithombe sokuqala sigcinwa nalezi zindleko kule divayisi kuphela. JPG, PNG noma WebP, kufika ku-10 MB.')}</p>
            {readingPhoto && <p role="status" className="text-sm">{recordsText(lang, 'Checking photo…', 'Kuhlolwa isithombe…')}</p>}
            {receiptPhoto && receiptUrl && <div className="rounded-lg p-2" style={{ background: 'var(--color-canvas)' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={receiptUrl} alt={recordsText(lang, 'Receipt photo attached to this cost', 'Isithombe serisidi esifakwe kulezi zindleko')} style={{ maxHeight: 220, width: '100%', objectFit: 'contain' }} />
              <div className="flex items-center justify-between gap-2 mt-2"><p className="text-xs break-all">{receiptPhoto.name} · {(receiptPhoto.size / (1024 * 1024)).toFixed(1)} MB · {recordsText(lang, 'Ready to save', 'Silungele ukulondolozwa')}</p><button type="button" onClick={clearReceiptDraft} className="inline-flex items-center gap-1 text-sm" style={{ minHeight: 44 }}><X size={16} /> {recordsText(lang, 'Remove photo', 'Susa isithombe')}</button></div>
            </div>}
            {editing?.type === 'expense' && !receiptPhoto && <ReceiptPreview expense={editing.row} />}
            <button type="button" onClick={() => {
              if (!isSampleMode()) { void handleScan(); return; }
              const slip = getSandboxExpenses().find((row) => row.category === 'seed');
              if (!slip) return;
              setShownSlip(slip);
              setForm((f) => ({ ...f, crop: slip.item, price: String(slip.amount), buyer: slip.supplier ?? '', category: slip.category ?? null, enterprise: slip.enterprise ?? null }));
              setScanNote('The item, supplier and total are ready. Check them against the receipt before saving.');
            }} disabled={scanning || readingPhoto || (isSampleMode() ? !!receiptPhoto : !receiptPhoto || !online)}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-display font-semibold transition-all"
              style={{ minHeight: 44, background: 'rgba(192,122,30,0.1)', border: '1px solid rgba(192,122,30,0.3)', color: 'var(--record-negative)', cursor: scanning ? 'wait' : 'pointer' }}>
              {scanning ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {scanning ? recordsText(lang, 'Lima is reading...', 'ULima uyafunda...') : isSampleMode() ? recordsText(lang, 'Read a receipt with Lima', 'Funda irisidi ngoLima') : recordsText(lang, 'Read this photo with Lima', 'Funda lesi sithombe ngoLima')}
            </button>
            {!isSampleMode() && <p className="text-xs" style={{ color: 'var(--color-muted-strong)' }}>{recordsText(lang, online ? 'Optional AI reading uses your connection. You can also fill in the cost yourself.' : 'Lima needs a connection. Enter the cost yourself and keep the photo attached.', online ? 'Ukufundwa nge-AI kuyazikhethela futhi kusebenzisa uxhumano lwakho. Ungafaka izindleko wena.' : 'ULima udinga uxhumano. Faka izindleko wena bese ugcina isithombe sifakiwe.')}</p>}
            {shownSlip && <details open><summary>{recordsText(lang, 'Receipt', 'Irisidi')}</summary><ReceiptPaper expense={shownSlip} /></details>}
            {scanNote && (
              <p className="text-xs font-sans mt-2 flex items-start gap-1.5" style={{ color: 'var(--color-muted-strong)' }}>
                <Sprout size={13} style={{ color: 'var(--color-forest-800)', flexShrink: 0, marginTop: 1 }} />
                <span><span style={{ fontStyle: 'italic' }}>Lima:</span> {recordsMessage(lang, scanNote)}</span>
              </p>
            )}
          </div>
        )}

        {!isIn && (
          <div>
            <label htmlFor={`${idPrefix}-expense-crop`} className="block text-xs font-sans uppercase tracking-wider mb-1" style={{ color: 'var(--color-muted-strong)' }}>
              {recordsText(lang, 'Crop this cost was for', 'Isitshalo lezi zindleko ebezingezaso')} <span className="normal-case" style={{ color: 'var(--text-secondary)' }}>({recordsText(lang, 'optional', 'uma uthanda')})</span>
            </label>
            <input id={`${idPrefix}-expense-crop`} type="text" placeholder={recordsText(lang, 'Leave blank if it served the whole garden', 'Shiya kungenalutho uma bekusetshenziselwa ingadi yonke')}
              value={form.expenseCrop} onChange={(e) => setForm((f) => ({ ...f, expenseCrop: e.target.value }))}
              className="w-full rounded-lg px-3 py-2 text-sm font-display outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)]"
              style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-border)', color: 'var(--color-ink)' }} />
            <p className="text-xs font-sans mt-1" style={{ color: 'var(--text-secondary)' }}>{recordsInstruction(lang, 'Only tag a crop when this cost was just for that crop.', 'Faka isitshalo kuphela uma lezi zindleko bekuqondene naso sodwa.')}</p>
          </div>
        )}

        <div>
          <label htmlFor={`${idPrefix}-crop`} className="block text-xs font-sans uppercase tracking-wider mb-1" style={{ color: 'var(--color-muted-strong)' }}>
            {isIn ? recordsFill(lang, 'Produce / product') : recordsText(lang, 'What for', 'Bekungokwani')}
          </label>
          <input id={`${idPrefix}-crop`} type="text" placeholder={recordsText(lang, isIn ? 'e.g. Spinach' : 'e.g. Seedlings', isIn ? 'isb. Isipinashi' : 'isb. Izithombo')}
            value={form.crop} onChange={(e) => setForm((f) => ({ ...f, crop: e.target.value }))}
            className="w-full rounded-lg px-3 py-2 text-sm font-display outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)]"
            style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-border)', color: 'var(--color-ink)' }} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          {isIn && <div className="col-span-2"><RecordQuantityFields idPrefix={alwaysOpen ? 'ledger-modal-sale' : 'ledger-sale'} label="Quantity sold" quantity={form.quantity} unit={form.unit} onQuantityChange={(quantity) => setForm((f) => ({ ...f, quantity }))} onUnitChange={(unit) => setForm((f) => ({ ...f, unit }))} /></div>}
          <div className="col-span-2">
            <label htmlFor={`${idPrefix}-price`} className="block text-xs font-sans uppercase tracking-wider mb-1" style={{ color: 'var(--color-muted-strong)' }}>{recordsText(lang, 'Amount (R)', 'Inani (R)')}</label>
            <input id={`${idPrefix}-price`} type="number" placeholder="0.00" step="0.01" min="0"
              value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
              className="w-full rounded-lg px-3 py-2 text-sm font-display outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)]"
              style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-border)', color: 'var(--color-ink)' }} />
          </div>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-buyer`} className="block text-xs font-sans uppercase tracking-wider mb-1" style={{ color: 'var(--color-muted-strong)' }}>
            {recordsText(lang, isIn ? 'Buyer' : 'Supplier', isIn ? 'Umthengi' : 'Umhlinzeki')}
            <span className="ml-1 normal-case" style={{ color: 'var(--text-secondary)' }}>({recordsText(lang, 'optional', 'uma uthanda')})</span>
          </label>
          <input id={`${idPrefix}-buyer`} type="text" placeholder={recordsText(lang, isIn ? 'e.g. Local market' : 'e.g. Agri Co-op', isIn ? 'isb. Imakethe yendawo' : 'isb. Inhlangano yezolimo')}
            value={form.buyer} onChange={(e) => setForm((f) => ({ ...f, buyer: e.target.value }))}
            className="w-full rounded-lg px-3 py-2 text-sm font-display outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)]"
            style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-border)', color: 'var(--color-ink)' }} />
        </div>

        {/* Expense category — preset chips (Money out only) */}
        {!isIn && (
          <div>
            <label id={`${idPrefix}-category-label`} className="block text-xs font-sans uppercase tracking-wider mb-1" style={{ color: 'var(--color-muted-strong)' }}>
              {recordsText(lang, 'Category', 'Isigaba')} <span className="normal-case" style={{ color: 'var(--text-secondary)' }}>({recordsText(lang, 'optional', 'uma uthanda')})</span>
            </label>
            <div role="group" aria-labelledby={`${idPrefix}-category-label`} className="flex flex-wrap gap-1.5">
              {EXPENSE_CATEGORIES.map((c) => (
                <button key={c} type="button"
                  onClick={() => setForm((f) => ({ ...f, category: f.category === c ? null : c }))}
                  className="px-2.5 py-1 rounded-full text-xs font-sans font-semibold transition-all"
                  style={form.category === c
                    ? { background: '#9A6018', color: '#fff', border: '1px solid #9A6018', cursor: 'pointer' }
                    : { background: 'var(--color-canvas)', color: 'var(--color-muted-strong)', border: '1px solid var(--color-border)', cursor: 'pointer' }}>
                  {categoryLabel(c, lang)}
                </button>
              ))}
            </div>
          </div>
        )}

        {form.error && <p role="alert" className="text-sm font-sans" style={{ color: 'var(--record-negative)' }}>{form.error}</p>}
        {saveNote && <p role="status" className="text-sm">{saveNote}</p>}

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={closeForm}
            className="flex-1 py-2.5 rounded-xl text-sm font-display transition-all"
            style={{ background: 'transparent', border: '1px solid var(--color-border)', color: 'var(--color-muted-strong)' }}>
            {recordsText(lang, 'Cancel', 'Khansela')}
          </button>
          <button type="submit" disabled={form.loading || readingPhoto || scanning || quickSale && !invoiceSource.ready}
            className="flex-1 py-2.5 rounded-xl text-sm font-display font-semibold flex items-center justify-center gap-2 transition-all"
            style={{ background: form.loading ? 'rgba(31,77,43,0.06)' : accent, border: 'none', color: form.loading ? 'var(--color-muted-strong)' : '#fff', cursor: form.loading ? 'not-allowed' : 'pointer' }}>
            {form.loading ? (
              <>
                <span className="inline-block w-3 h-3 rounded-full border-2 animate-spin" style={{ borderColor: '#fff transparent transparent transparent' }} />
                {recordsText(lang, 'Saving...', 'Kuyalondolozwa...')}
              </>
            ) : editing ? recordsText(lang, 'Save changes', 'Londoloza izinguquko') : recordsText(lang, isIn ? 'Save sale & invoice' : 'Log cost', isIn ? 'Londoloza ukudayisa ne-invoyisi' : 'Rekhoda izindleko')}
          </button>
        </div>
        {isIn && !editing && <Link href="/invoice" className="block py-2 text-sm underline">{recordsText(lang, 'Multiple products or payment later? Create an invoice', 'Imikhiqizo eminingi noma ukukhokha kamuva? Dala i-invoyisi')}</Link>}
        </fieldset>
      </form>
    </div>
  );
}

/* ── Sign-in prompt ──────────────────────────────────────────────────────── */

function SignInPrompt() {
  const { lang } = useLanguage();
  // Drops into the same sandbox every other sample-mode entry point uses (home, onboarding) —
  // enterSampleMode() resets the in-memory sandbox and the localStorage shim itself; setting the
  // sessionStorage flag alone is not enough (learned that the hard way earlier tonight). A hard
  // reload, not client-side state, matches SampleModeBanner's own exit handler and guarantees every
  // hook on this page re-reads through isSampleMode() from a clean mount.
  function handlePreview() {
    if (enterSampleMode()) window.location.reload();
  }

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16 px-6 text-center">
      <div
        className="w-14 h-14 rounded-2xl flex items-center justify-center"
        style={{ background: 'rgba(31,77,43,0.08)', border: '1px solid rgba(31,77,43,0.12)' }}
      >
        <TrendingUp size={22} style={{ color: 'var(--color-forest-800)' }} />
      </div>
      <div>
        <p className="font-display font-semibold text-base mb-1" style={{ color: 'var(--color-ink)' }}>
          {recordsText(lang, 'Sign in to track your income', 'Ngena ngemvume ukuze ulandele imali engenayo')}
        </p>
        <p className="font-display text-xs leading-relaxed" style={{ color: 'var(--color-muted-strong)' }}>
          {recordsText(lang, 'Log crop sales and see your earnings over time.', 'Rekhoda ukudayisa izitshalo ukuze ubone imali oyitholayo ngokuhamba kwesikhathi.')}
        </p>
      </div>
      <a
        href="/login"
        className="px-5 py-2 rounded-xl text-sm font-display font-semibold transition-all"
        style={{
          background: 'var(--color-forest-800)',
          border: '1px solid rgba(31,77,43,0.22)',
          color: 'var(--color-canvas)',
        }}
      >
        {recordsText(lang, 'Go to sign in', 'Iya ekungeneneni')}
      </a>
      <button
        type="button"
        onClick={handlePreview}
        className="text-xs font-display font-medium underline underline-offset-2"
        style={{ color: 'var(--color-muted-strong)' }}
      >
        {recordsText(lang, 'Preview with demonstration records', 'Buka amarekhodi esibonelo')}
      </button>
    </div>
  );
}

/* ── Desktop financial sheet (lg+) — the laptop ledger workspace (handoff frame 15) ── */

// 'season' follows the SA growing calendar (Sep-Nov spring, Dec-Feb summer, Mar-May
// autumn, Jun-Aug winter), not the calendar year — so Dec/Jan/Feb is ONE season that
// crosses a year boundary. This page used to filter with its own copy of that rule,
// a naive "same calendar year, then same season-month-set" check that silently
// dropped every December row (sales, costs, harvests, paid invoices) the moment the
// clock ticked into January — exactly the weeks after peak December selling. The
// crossing case is genuinely easy to get wrong twice, so this page now takes the one
// already-correct implementation from lib/farm-metrics.ts (used by FarmMetrics below)
// instead of keeping its own second copy of the same rule.
type Period = FinancePeriod;

interface LedgerRow { kind: 'sale' | 'expense' | 'harvest' | 'invoice'; id: string; iso: string; date: string; desc: string; qty: string; inAmt: number | null; inLabel?: string; source: string; outAmt: number | null; duplicateSuspect?: boolean }

// Builds the unified ledger (sales + expenses + harvest + paid invoices) for a period.
// Shared by the desktop sheet and the phone CSV export so both stay in sync.
function buildLedgerRows(sales: SalesLog[], expenses: ExpenseLog[], production: ProductionLog[], invoices: SavedInvoice[], period: Period, now: Date, lang = 'en'): LedgerRow[] {
  const saleRows: LedgerRow[] = cashLedgerSales(sales, invoices.map((invoice) => invoice.id))
    .filter((s) => isInFinancePeriod(s.sold_at, period, now))
    .map((s) => ({ kind: 'sale' as const, id: s.id, iso: s.sold_at ?? '', date: fmtDate(s.sold_at, lang), desc: `${s.crop} ${recordsText(lang, 'sale', 'ukudayisa')}`, qty: recordsQuantityLabel(s, lang), inAmt: s.amount ?? 0, source: s.buyer || recordsText(lang, 'Direct sale', 'Ukudayisa ngokuqondile'), outAmt: null }));
  const expenseRows: LedgerRow[] = expenses
    .filter((x) => isInFinancePeriod(x.spent_at, period, now))
    .map((x) => ({ kind: 'expense' as const, id: x.id, iso: x.spent_at ?? '', date: fmtDate(x.spent_at, lang), desc: x.item, qty: categoryLabel(x.category, lang) || '—', inAmt: null, source: x.supplier || recordsText(lang, 'Cost', 'Izindleko'), outAmt: x.amount ?? 0 }));
  const harvestRows: LedgerRow[] = production
    .filter((p) => isInFinancePeriod(p.logged_at, period, now))
    .map((p) => ({ kind: 'harvest' as const, id: p.id, iso: p.logged_at ?? '', date: fmtDate(p.logged_at, lang), desc: `${p.crop} ${recordsText(lang, 'harvested', 'kuvunyiwe')}`, qty: recordsQuantityLabel(p, lang), inAmt: null, source: recordsText(lang, 'Yield log', 'Irekhodi lesivuno'), outAmt: null }));
  const invoiceRows: LedgerRow[] = invoices
    .filter((i) => i.status === 'paid' && isInFinancePeriod(i.paidAt, period, now))
    .map((i) => ({ kind: 'invoice' as const, id: i.id, iso: i.paidAt ?? i.dateISO, date: fmtDate(i.paidAt ?? i.dateISO, lang), desc: i.items.map(item => item.desc).join(', '), qty: i.items.map(item => `${item.qty} ${item.unit}`).join(', '), inAmt: invoiceRandConsumerEligibility(i).status === 'eligible' ? i.total ?? 0 : null, inLabel: invoiceMoneyLabel(i, lang), source: i.paymentMethod ? `${recordsText(lang, 'Invoice', 'I-invoyisi')} · ${recordsFill(lang, paymentMethodLabel(i.paymentMethod))}` : recordsText(lang, 'Invoice', 'I-invoyisi'), outAmt: null }));
  // Invoice-generated crop rows carry invoice_id and are deliberately absent from saleRows above:
  // the invoice is the money entry while its linked sale rows supply crop/kg evidence to harvest
  // reconciliation. This remaining heuristic catches a farmer manually entering the same sale as
  // well; those unlinked rows still need human review rather than silent deletion.
  const suspect = suspectedDuplicateIncomeIds(
    [...saleRows, ...invoiceRows].filter(r => r.inAmt !== null).map((r) => ({
      id: `${r.kind}-${r.id}`,
      kind: r.kind === 'invoice' ? 'invoice' as const : 'sale' as const,
      amount: r.inAmt ?? 0,
      iso: r.iso,
    })),
  );
  return [...saleRows, ...expenseRows, ...harvestRows, ...invoiceRows]
    .map((r) => ({ ...r, duplicateSuspect: suspect.has(`${r.kind}-${r.id}`) }))
    .sort((a, b) => (b.iso ?? '').localeCompare(a.iso ?? ''));
}

function filterLedgerRows(rows: LedgerRow[], only: 'picked' | 'in' | 'out' | undefined): LedgerRow[] {
  if (only === 'picked') return rows.filter((r) => r.kind === 'harvest');
  if (only === 'in') return rows.filter((r) => r.kind === 'sale' || r.kind === 'invoice');
  if (only === 'out') return rows.filter((r) => r.kind === 'expense');
  return rows;
}

/** The export keeps isiZulu's existing wording; the unreviewed regional drafts never go into a file. */
const csvLang = (lang: string) => (lang === 'zu' ? 'zu' : 'en');

function exportLedgerCsv(rows: LedgerRow[], period: Period, lang = 'en', moneyReview?: InvoiceRandReview) {
  const head = lang === 'zu'
    ? ['Usuku', 'Incazelo', 'Inani', 'Ingenayo', 'Umthombo', 'Ephumayo', 'Hlola']
    : ['Date', 'Description', 'Qty', 'In', 'Source', 'Out', 'Check'];
  // The CSV can leave the app for a lender or accountant, so unreviewed Sesotho, Tshivenda and
  // Xitsonga drafts stay out of it: those languages export English headings, as before.
  const duplicateNote = lang === 'zu' ? 'Kungenzeka ukuthi ukuthengisa kubalwe kabili — i-invoyisi ekhokhiwe isivele ibalwa njengemali engenayo.' : DUPLICATE_ROW_NOTE;
  const body = rows.map((r) => [r.date, r.desc, r.qty, r.inLabel ?? (r.inAmt != null ? fmtZAR(r.inAmt) : ''), r.source, r.outAmt != null ? fmtZAR(r.outAmt) : '', r.duplicateSuspect ? duplicateNote : '']);
  const reviewMessage = moneyReview ? invoiceRandReviewMessage(moneyReview) : null;
  if (reviewMessage) body.push(['', '', '', 'Unavailable', '', '', reviewMessage]);
  const csv = [head, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = `imbewufield-financial-sheet-${period}.csv`; a.click();
  URL.revokeObjectURL(url);
}

function FinancialSheet({ sales, production, expenses, invoices, name, loading, period, setPeriod, onAddEntry, onEditSale, onEditExpense, onSeeSample, onLogHarvest, only }: { sales: SalesLog[]; production: ProductionLog[]; expenses: ExpenseLog[]; invoices: SavedInvoice[]; name: string; loading: boolean; period: Period; setPeriod: (p: Period) => void; onAddEntry: () => void; onEditSale: (s: SalesLog) => void; onEditExpense: (x: ExpenseLog) => void; onSeeSample?: () => void; onLogHarvest: () => void;
  /**
   * Which book tab this sheet is standing in — the ledger listing narrows to that tab's rows
   * (Picked: harvests, Sold: sales + paid invoices, Spent: costs), same filter-not-second-ledger
   * rule SalesLedger's `only` follows. The stat row above stays the whole-period summary either
   * way, so switching tabs never makes income or margin look like it moved.
   */
  only?: 'picked' | 'in' | 'out' }) {
  const { lang } = useLanguage();
  const now = useMemo(() => new Date(), []);

  const allRows: LedgerRow[] = useMemo(
    () => buildLedgerRows(sales, expenses, production, invoices, period, now, lang),
    [sales, expenses, production, invoices, period, now, lang],
  );
  const rows: LedgerRow[] = useMemo(() => filterLedgerRows(allRows, only), [allRows, only]);

  const moneyReview = reviewInvoiceRandPeriod(invoices, { status: 'paid', dateField: 'paidAt', inPeriod: iso => isInFinancePeriod(iso, period, now) });
  const income = moneyReview.status === 'held' ? null : allRows.reduce((a, r) => a + (r.inAmt ?? 0), 0);
  const expenseTotal = allRows.reduce((a, r) => a + (r.outAmt ?? 0), 0);
  const net = income === null ? null : income - expenseTotal;
  const includePerennials = useIncludePerennials();
  const periodKg = scopeKg(production.filter((p) => isInFinancePeriod(p.logged_at, period, now)), includePerennials);
  const yieldLabel = <RecordQuantitySummary compact totals={periodKg.quantities} />;

  function exportCsv() { exportLedgerCsv(filterLedgerRows(buildLedgerRows(sales, expenses, production, invoices, period, now, csvLang(lang)), only), period, csvLang(lang), moneyReview); }

  const stats = [
    { label: recordsText(lang, 'Income', 'Imali engenayo'), value: nullableRand(income), color: 'var(--record-positive)' },
    { label: recordsText(lang, 'Expenses', 'Izindleko'), value: expenseTotal ? fmtZAR(expenseTotal) : '—', color: 'var(--record-negative)' },
    { label: recordsText(lang, 'Recorded cash margin', 'Imali esele erekhodiwe'), value: nullableRand(net), color: 'var(--color-forest-800)' },
    { label: recordsText(lang, 'Yield logged', 'Isivuno esirekhodiwe'), value: yieldLabel, color: 'var(--color-water)' },
  ];

  return (
    // 5xl (1024px) was leaving a third of a desktop empty on the one screen
    // in the book that is a wide table: four stat tiles and a dated ledger.
    <div className="mx-auto w-full" style={{ maxWidth: 1280 }}>
      {/* Title bar */}
      <div className="flex items-end justify-between gap-4 mb-5 flex-wrap">
        <div>
          <div className="font-sans uppercase tracking-widest" style={{ fontSize: 12, color: 'var(--text-secondary)', letterSpacing: '0.14em' }}>{name}</div>
          <h2 className="font-display font-semibold" style={{ fontSize: 30, color: 'var(--color-ink)', letterSpacing: '-0.02em', lineHeight: 1.1 }}>{recordsText(lang, 'Financial sheet', 'Ishidi lezimali')}</h2>
        </div>
        <div className="flex items-center gap-2">
          {onSeeSample && (
            <button onClick={onSeeSample}
              title={recordsText(lang, 'Open a fully-worked demo farm. Your own books are not touched.', 'Vula ipulazi lesibonelo elinerekhodi eligcwele. Amarekhodi akho awathintwa.')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-sans font-semibold transition-all"
              style={{ background: 'transparent', border: '1px dashed rgba(192,122,30,0.5)', color: 'var(--record-negative)', fontSize: 14, cursor: 'pointer' }}>
              <Sparkles size={15} />{recordsText(lang, 'Try My Records', 'Zama Amarekhodi Ami')}
            </button>
          )}
          <div className="flex rounded-lg p-0.5 gap-0.5" style={{ background: 'color-mix(in srgb, var(--border) 50%, transparent)', border: '1px solid var(--color-border)' }}>
            {(['month', 'season', 'year'] as Period[]).map((p) => (
              <button key={p} onClick={() => setPeriod(p)} aria-pressed={period === p}
                className="px-3 py-1.5 rounded-md font-sans font-semibold capitalize transition-all"
                style={period === p ? { background: 'var(--color-forest-800)', color: 'var(--color-canvas)', fontSize: 13 } : { color: 'var(--color-muted-strong)', fontSize: 13, background: 'transparent', border: 'none', cursor: 'pointer' }}>
                {recordsText(lang, p === 'month' ? 'month' : p === 'season' ? 'season' : 'year', p === 'month' ? 'inyanga' : p === 'season' ? 'isizini' : 'unyaka')}
              </button>
            ))}
          </div>
          <button onClick={exportCsv} disabled={rows.length === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-sans font-semibold transition-all"
            style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', color: rows.length ? 'var(--color-ink)' : 'var(--text-secondary)', fontSize: 14, cursor: rows.length ? 'pointer' : 'not-allowed' }}>
            <Download size={15} />{recordsText(lang, 'Export', 'Khipha')}
          </button>
          <Link href="/invoice" className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-sans font-semibold" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-primary)', fontSize: 14, textDecoration: 'none' }}>
            <FileText size={15} />{recordsText(lang, 'New invoice', 'I-invoyisi entsha')}
          </Link>
          {/* Was a Link to /records back when the harvest form lived behind a different door.
              Same one tap, no page load: Picked is a tab in this book now. */}
          <button type="button" onClick={onLogHarvest}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-sans font-semibold"
            style={{ background: 'rgba(35,94,134,0.05)', border: '1px solid rgba(35,94,134,0.25)', color: 'var(--blue)', fontSize: 14, cursor: 'pointer' }}>
            <Sprout size={15} />{recordsText(lang, 'Log harvest', 'Rekhoda isivuno')}
          </button>
          <button onClick={onAddEntry}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-sans font-semibold transition-all"
            style={{ background: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.22)', color: 'var(--color-canvas)', fontSize: 14, cursor: 'pointer' }}>
            <Plus size={15} />{recordsText(lang, 'New entry', 'Okufakiwe okusha')}
          </button>
        </div>
      </div>

      <CurrencyReviewNotice review={moneyReview} />
      {/* Stat row */}
      <div className="grid grid-cols-4 gap-4 mb-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl px-5 py-4" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
            <div className="font-sans uppercase tracking-widest" style={{ fontSize: 12, color: 'var(--text-secondary)', letterSpacing: '0.1em' }}>{s.label}</div>
            <div className="t-hero mt-1" style={{ color: s.color }}>{loading ? '…' : s.value}</div>
          </div>
        ))}
      </div>
      {!loading && periodKg.excluded > 0 && (
        /* Same rule as the phone summary: what the switch removes is named and
           counted on the same screen, so "Yield logged" is never quietly short. */
        <p className="font-sans mb-5" style={{ fontSize: 12, color: 'var(--color-muted-strong)', marginTop: -12 }}>
          {recordsTemplate(lang, moneyReview.status === 'held' ? 'Orchard is switched off, so {kg} kg is not in Yield logged: {names}.' : 'Orchard is switched off, so {kg} kg is not in Yield logged: {names}. Income and recorded cash margin still count every sale.', moneyReview.status === 'held' ? 'Orchard is switched off, so {kg} kg is not in Yield logged: {names}.' : 'Ingadi yezihlahla icishiwe, ngakho u-{kg} kg akafakiwe esivunweni esirekhodiwe: {names}. Imali engenayo nemali esele erekhodiwe kusaqhubeka nokubala konke okudayisiwe.', { kg: periodKg.excluded.toFixed(1), names: periodKg.excludedNames.join(', ') })}
        </p>
      )}

      {/* Ledger table */}
      <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
        <table className="w-full" style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
          {[recordsText(lang, 'Date', 'Usuku'), recordsText(lang, 'Description', 'Incazelo'), recordsText(lang, 'Qty', 'Inani'), recordsText(lang, 'In', 'Ingenayo'), recordsText(lang, 'Source', 'Umthombo'), recordsText(lang, 'Out', 'Ephumayo')].map((h, i) => (
                <th key={h} className="font-sans uppercase tracking-wider px-5 py-3"
                  style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: i === 3 || i === 5 ? 'right' : 'left', letterSpacing: '0.08em', fontWeight: 700 }}>{h}</th>
              ))}
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="px-5 py-10 text-center font-sans" style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
          {recordsText(lang, `No entries for this ${period}. Use the New-entry button, the Invoice tool, or your phone — everything shows here.`, `Akukho okufakiwe kwale ${period === 'month' ? 'nyanga' : period === 'season' ? 'sizini' : 'minyaka'}. Sebenzisa inkinobho yokufaka okusha, ithuluzi lama-invoyisi noma ifoni yakho — konke kubonakala lapha.`)} {recordsInstruction(lang, DUPLICATE_LEDGER_FOOTER, 'Imigqa yezitshalo kuma-invoyisi akhokhiwe ingena encwadini yokuthengisa ngokuzenzakalelayo futhi ibalwa kanye. Ungayifaki futhi.')}
              </td></tr>
            ) : rows.map((r, i) => (
              <tr key={`${r.kind}-${r.id}`} style={{ borderBottom: i < rows.length - 1 ? '1px solid var(--color-border)' : 'none' }}>
                <td className="px-5 py-3 font-sans" style={{ fontSize: 14, color: 'var(--color-muted-strong)', whiteSpace: 'nowrap' }}>{r.date}</td>
                <td className="px-5 py-3 font-display font-medium" style={{ fontSize: 14, color: 'var(--color-ink)' }}>
                  {r.desc}
                  <div className={styles.documents}><RecordDocument kind={r.kind} id={r.id} invoices={invoices} expenses={expenses} sales={sales} /></div>
                  {r.duplicateSuspect && (
                    <span className="block font-sans" style={{ fontSize: 12, color: 'var(--gold)', marginTop: 2 }}>
                      {recordsInstruction(lang, DUPLICATE_ROW_NOTE, 'Kungenzeka ukuthi lokhu ukuthengisa okufanayo — i-invoyisi ekhokhiwe isivele ibalwa njengemali engenayo.')}
                    </span>
                  )}
                </td>
                <td className="px-5 py-3 font-sans" style={{ fontSize: 14, color: 'var(--color-muted-strong)', whiteSpace: 'nowrap' }}>{r.qty}</td>
                <td className="px-5 py-3 font-display font-semibold tabular-nums" style={{ fontSize: 14, color: 'var(--record-positive)', textAlign: 'right', whiteSpace: 'nowrap' }}>{r.inLabel ?? (r.inAmt != null ? fmtZAR(r.inAmt) : '—')}</td>
                <td className="px-5 py-3 font-sans" style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{r.source}</td>
                <td className="px-5 py-3 font-display font-semibold tabular-nums" style={{ fontSize: 14, color: 'var(--record-negative)', textAlign: 'right', whiteSpace: 'nowrap' }}>{r.outAmt != null ? fmtZAR(r.outAmt) : '—'}</td>
                <td className="pr-4 py-3">
                  {(r.kind === 'sale' || r.kind === 'expense') && (
                    <button type="button" aria-label={recordsText(lang, 'Edit', 'Hlela')}
                      onClick={() => {
                        if (r.kind === 'sale') {
                          const src = sales.find((s) => s.id === r.id);
                          if (src) onEditSale(src);
                        } else {
                          const src = expenses.find((x) => x.id === r.id);
                          if (src) onEditExpense(src);
                        }
                      }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted-strong)', opacity: 0.55 }}>
                      <Pencil size={14} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="font-sans mt-3" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
        {recordsInstruction(lang, 'Synced with your phone', 'Ivumelanisiwe nefoni yakho')} · {rows.length} {recordsText(lang, rows.length === 1 ? 'entry' : 'entries', 'okufakiwe')} {recordsText(lang, period, period === 'month' ? 'kule nyanga' : period === 'season' ? 'kule sizini' : 'kulo nyaka')}. {recordsInstruction(lang, 'Add or edit sales and costs here, or with the New-entry button on your phone.', 'Faka noma uhlele ukudayisa nezindleko lapha, noma usebenzise inkinobho yokufaka okusha efonini yakho.')}
      </p>
    </div>
  );
}

/* ── Measured farm metrics ──────────────────────────────────────────────── */

function metricNumber(value: number | null, unit: string, lang: string): string {
  return value === null || !Number.isFinite(value) ? recordsText(lang, 'Unknown', 'Akwaziwa') : `${value.toFixed(1)} ${unit}`;
}

/**
 * BEDS AND PLANTINGS ARRIVE AS A PROP now (lib/finance-plan-source.ts), not from
 * this card's own read. It used to load the Design Studio canvas itself while
 * HarvestReconciliation, directly below it, loaded the LEGACY facilitator canvas
 * — 128 m² against 44 m² on the sample farm, so the two cards printed production
 * densities three times apart as facts about one farm. One source now answers
 * for the whole screen; the events this effect used to listen to are handled
 * there, so an edit in the Studio still updates every card at once.
 */
function FarmMetrics({ sales, production, expenses, invoices, period, now, loading, plantings, beds, planLoaded }: { sales: SalesLog[]; production: ProductionLog[]; expenses: ExpenseLog[]; invoices: SavedInvoice[]; period: FinancePeriod; now: Date; loading: boolean; plantings: Planting[]; beds: PlanBed[]; planLoaded: boolean }) {
  const { lang } = useLanguage();
  const metrics = useMemo(
    () => buildFarmMetrics(plantings, beds, production, sales, expenses, period, now, invoices),
    [plantings, beds, production, sales, expenses, period, now, invoices],
  );
  const waiting = loading || !planLoaded;

  return (
    <section className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <div className="px-4 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
        <h2 className="text-xl font-display font-semibold" style={{ color: 'var(--text-primary)' }}>{recordsText(lang, 'Crop performance', 'Ukusebenza kwezitshalo')}</h2>
        <p className="text-xs font-sans mt-1" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Yield leads: it compares growing work even when prices change.', 'Isivuno sibekwa kuqala: siqhathanisa umsebenzi wokulima ngisho noma amanani eshintsha.')}</p>
      </div>
      {!waiting && <CurrencyReviewNotice review={metrics.moneyReview} />}
      {waiting ? (
        <p className="px-4 py-6 text-xs font-sans" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Loading crop areas…', 'Kulayishwa izindawo zezitshalo…')}</p>
      ) : metrics.crops.length === 0 ? (
        <p className="px-4 py-6 text-sm font-display" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, `No crop activity or crop plan for this ${period}.`, `Akukho msebenzi wezitshalo noma uhlelo lwezitshalo lwale ${period === 'month' ? 'nyanga' : period === 'season' ? 'sizini' : 'minyaka'}.`)}</p>
      ) : (
        <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
          {metrics.crops.map((crop) => (
            <div key={crop.cropKey ?? crop.cropName} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3 mb-2">
                <p className="text-base font-display font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}><CropIcon cropKey={crop.cropKey ?? ''} icon="🌱" size={40} />{crop.cropName}</p>
                <p className="text-xs font-sans text-right" style={{ color: crop.areaM2 === null ? '#9E5C08' : '#5d5143' }}>
                  {crop.areaM2 === null ? recordsText(lang, 'Planted area not recorded', 'Indawo etshaliwe ayirekhodiwe') : `${crop.areaM2.toFixed(1)} m² ${recordsText(lang, 'planned', 'ihleliwe')}`}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div><p className="text-xs uppercase" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Yield', 'Isivuno')}</p><p className="text-sm font-display font-semibold" style={{ color: 'var(--color-forest-800)' }}>{crop.hasHarvest ? metricNumber(crop.yieldKgPerM2, 'kg/m²', lang) : recordsText(lang, 'No harvest logged', 'Asikho isivuno esirekhodiwe')}</p></div>
                <div><p className="text-xs uppercase" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Turnover', 'Imali yokudayisa')}</p><p className="text-sm font-display font-semibold" style={{ color: 'var(--blue)' }}>{crop.moneyReview.status === 'held' ? 'Unavailable' : crop.hasSale ? metricNumber(crop.turnoverZarPerM2, 'R/m²', lang) : recordsText(lang, 'No sales logged', 'Akukho okudayisiwe okurekhodiwe')}</p></div>
                <div><p className="text-xs uppercase" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Price', 'Inani')}</p><p className="text-sm font-display font-semibold" style={{ color: 'var(--gold)' }}>{crop.moneyReview.status === 'held' ? 'Unavailable' : crop.hasSale ? metricNumber(crop.priceZarPerKg, 'R/kg', lang) : recordsText(lang, 'No sales logged', 'Akukho okudayisiwe okurekhodiwe')}</p></div>
              </div>
              <p className="text-xs font-sans mt-2" style={{ color: 'var(--text-secondary)' }}>
                {crop.hasTaggedCost
                  ? `${recordsText(lang, 'Cost from tagged entries:', 'Izindleko ezivela kokufakiwe okumakiwe:')} ${metricNumber(crop.taggedCostZarPerM2, 'R/m²', lang)}${metrics.hasUnattributedExpenses ? ` · ${recordsText(lang, 'Other costs not attributed', 'Ezinye izindleko azabelwanga')}` : ''}`
                  : metrics.hasUnattributedExpenses ? recordsText(lang, 'Cost per m²: not attributed', 'Izindleko nge-m²: azabelwanga') : recordsText(lang, 'No crop cost logged', 'Azikho izindleko zesitshalo ezirekhodiwe')}
              </p>
            </div>
          ))}
        </div>
      )}
      {metrics.perennialCrops.length > 0 && (
        /* The orchard, measured the way a tree CAN be measured.
           Before this the card only named these produce and stopped, because every figure above is
           divided by bed area and a tree's fruit does not come off a bed. But two of the three
           figures a farmer actually asks for were never per-area: what came off the tree, and what
           it fetched per kilogram. The app was already computing both and dropping them on the
           floor. There is still deliberately no yield-per-area and no projection here — these are
           achieved numbers off the farmer's own logs, which is why they need no sourcing. */
        <div className="px-4 py-3" style={{ borderTop: '1px solid var(--border)' }}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Orchard & food forest', 'Ingadi yezihlahla nezithelo')}</p>
            <p className="text-xs font-sans" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'picked & sold, not per m²', 'kuvunyiwe kwadayiswa, akubalwa nge-m²')}</p>
          </div>
          {metrics.perennialCrops.map((row) => (
            <div key={row.cropName} className="mt-3">
              <p className="text-sm font-display font-semibold" style={{ color: 'var(--text-primary)' }}>{row.cropName}</p>
              <div className="grid grid-cols-3 gap-2 mt-1">
                <div>
                  <p className="text-xs uppercase" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Picked', 'Okuvunyiwe')}</p>
                  <p className="text-sm font-display font-semibold" style={{ color: 'var(--color-forest-800)' }}>
                    {row.hasHarvest ? metricNumber(row.harvestedKg, 'kg', lang) : recordsText(lang, 'No harvest logged', 'Asikho isivuno esirekhodiwe')}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Sold for', 'Kudayiswe ngo')}</p>
                  <p className="text-sm font-display font-semibold" style={{ color: 'var(--blue)' }}>
                    {row.moneyReview.status === 'held' ? 'Unavailable' : row.hasSale ? nullableRand(row.turnoverZar) : recordsText(lang, 'No sales logged', 'Akukho okudayisiwe okurekhodiwe')}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Price', 'Inani')}</p>
                  <p className="text-sm font-display font-semibold" style={{ color: 'var(--gold)' }}>
                    {row.moneyReview.status === 'held' ? 'Unavailable' : row.priceZarPerKg !== null ? metricNumber(row.priceZarPerKg, 'R/kg', lang) : recordsText(lang, 'No sales logged', 'Akukho okudayisiwe okurekhodiwe')}
                  </p>
                </div>
              </div>
              {row.hasSale && row.hasHarvest && row.soldKg < row.harvestedKg && (
                /* Said out loud rather than left for the farmer to subtract. The gap between picked
                   and sold is the eaten-at-home-or-lost share, and on fruit it is usually the
                   larger half — printing only the rand would quietly imply the rest was worthless. */
                <p className="text-xs font-sans mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {recordsTemplate(lang, '{sold} of that was sold · {kept} eaten at home, given away or lost', 'Kuthengiswe {sold} · {kept} kudliwe ekhaya, kwanikezwa abanye noma kulahlekile', { sold: metricNumber(row.soldKg, 'kg', lang), kept: metricNumber(row.harvestedKg - row.soldKg, 'kg', lang) })}
                </p>
              )}
            </div>
          ))}
          <p className="text-xs font-sans mt-3" style={{ color: 'var(--text-secondary)' }}>
            {recordsInstruction(lang, 'These are not rows in the list above because every figure there is worked out per square metre of bed, and fruit off a tree does not come off a bed. The sales here are already counted in the money below.', 'Lezi azikho ohlwini olungenhla ngoba izibalo zalo zisebenza ngemitha-skwele yemibhede, kanti izithelo zesihlahla aziveli embhedeni. Imali yokuthengisa lapha isivele ibaliwe emalini engezansi.')}
          </p>
        </div>
      )}
      <div className="px-4 py-3" style={{ background: 'var(--bg-1)', borderTop: '1px solid var(--border)' }}>
        <p className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, 'Garden gross margin', 'Imali yengadi esele ngaphambi kokunye')}</p>
        {metrics.gardenMargins.length === 0 ? (
          <p className="text-xs font-sans mt-1" style={{ color: 'var(--text-secondary)' }}>{recordsText(lang, `No sales or costs logged for this ${period}.`, `Akukho okudayisiwe noma izindleko ezirekhodiwe zale ${period === 'month' ? 'nyanga' : period === 'season' ? 'sizini' : 'minyaka'}.`)}</p>
        ) : metrics.gardenMargins.map((margin) => (
          <div key={margin.gardenId ?? 'this-farm'} className="flex items-baseline justify-between gap-3 mt-2">
            <p className="text-sm font-display" style={{ color: 'var(--text-primary)' }}>{margin.gardenId ? `${recordsText(lang, 'Garden', 'Ingadi')} ${margin.gardenId}` : recordsText(lang, 'This farm', 'Leli pulazi')}</p>
            <p className="text-sm font-display font-semibold" style={{ color: 'var(--color-forest-800)' }}>{nullableRand(margin.grossMarginZar)}</p>
          </div>
        ))}
        <p className="text-xs font-sans mt-1" style={{ color: 'var(--text-secondary)' }}>{recordsInstruction(lang, 'Sales logged minus expenses logged. Shared costs are never guessed into crop profit.', 'Imali yokudayisa erekhodiwe kukhishwe izindleko ezirekhodiwe. Izindleko ezabiwe azifakwa ngokuqagela enzuzweni yesitshalo.')}</p>
      </div>
    </section>
  );
}

/* ── Main page ───────────────────────────────────────────────────────────── */

// The Finance demo is sample mode (lib/sample-mode.ts, seeded from the Ubhejane Creche
// fixture in lib/demo-farm.ts): a full worked year of sales, harvests, running and capital
// costs, and seven invoices, held in memory for this tab only.
//
// It replaces an earlier "Load sample data" button that wrote thirteen 'Sample —' rows
// through the REAL addSale/addExpense/saveInvoice paths into the farmer's own books —
// demo data she then had to find and delete by hand. Sample mode shows strictly more,
// is equally editable, and cannot touch a real ledger.

function AccountFinanceShare({ owner, lang }: { owner: string; lang: string }) {
  const [selected, setSelected] = useState<FinanceSelection>({ prices: false, cashflow: false });
  const [notice, setNotice] = useState('');
  const context = `${owner}:${selected.prices}:${selected.cashflow}`;
  const active = useRef<string | null>(null);
  useLayoutEffect(() => {
    active.current = context;
    return () => { active.current = null; };
  }, [context]);
  const ui = (en: string, zu: string) => lang === 'zu' ? zu : en;
  const choose = (key: keyof FinanceSelection, checked: boolean) => {
    active.current = null;
    setNotice('');
    setSelected(current => ({ ...current, [key]: checked }));
  };
  const capture = async () => {
    const current = () => active.current === context;
    const result = await captureFinanceSnapshot(owner, selected, current);
    if (!current()) return null;
    const pricesUnavailable = selected.prices && !result.displayed.prices;
    const cashUnavailable = selected.cashflow && !result.displayed.cashflow;
    setNotice([
      pricesUnavailable ? ui('No usable saved price assumptions are available on this device.', 'Azikho izilinganiso zamanani ezigciniwe ezitholakalayo kule divayisi.') : '',
      cashUnavailable ? ui('Cash flow is unavailable until the synced records, invoice book and currencies can be checked.',
        'Ukuhamba kwemali akutholakali kuze kuhlolwe amarekhodi avumelanisiwe, incwadi yama-invoyisi nezimali.') : '',
    ].filter(Boolean).join(' '));
    return result.snapshot;
  };

  return <details className="space-y-3 rounded-xl border p-3">
    <summary className="min-h-12 cursor-pointer py-3 font-semibold">
      {ui('Share a private account snapshot', 'Yabelana ngekhophi eyimfihlo ye-akhawunti')}
    </summary>
    <fieldset className="space-y-2">
      <legend className="font-semibold">{ui('Choose what to include', 'Khetha ozokufaka')}</legend>
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" checked={selected.prices} onChange={event => choose('prices', event.target.checked)} />
        {ui('Saved price assumptions', 'Izilinganiso zamanani ezigciniwe')}
      </label>
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" checked={selected.cashflow} onChange={event => choose('cashflow', event.target.checked)} />
        {ui('Recorded cash flow for the last 12 months', 'Ukuhamba kwemali okubhalwe ezinyangeni eziyi-12 ezedlule')}
      </label>
    </fieldset>
    <p className="text-sm">{ui('The snapshot covers this account. Choose one assistant connection and review the exact rows before sharing.',
      'Ikhophi ihlanganisa le akhawunti. Khetha uxhumano olulodwa lomsizi bese ubheka imigqa ngaphambi kokwabelana.')}</p>
    {(selected.prices || selected.cashflow) && <AssistantDeviceShare key={context} kind="finance" capture={capture} />}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </details>;
}

export default function RecordsPage() {
  const { t, lang } = useLanguage();
  /**
   * WHICH PAGE OF THE BOOK IS OPEN.
   *
   * Picked first, deliberately. It holds the harvest form, which is the thing she opens this
   * screen to do most often and the one surface the audit told us not to touch; the money totals
   * sit above the tabs so the season's answer is on screen whichever page she is on.
   *
   * Read from ?tab= on mount rather than through useSearchParams(), which would drag this whole
   * client page into a Suspense boundary at build time for one optional string. Deep links
   * (/records?tab=spent) work, and so does anything /finances redirects across.
   */
  const [tab, setTab] = useState<BookTab>('picked');
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (isBookTab(wanted)) setTab(wanted);
  }, []);

  // Simple / All tools (lib/app-level.ts). Charts is All tools only: a farmer arriving on
  // ?tab=charts, or switching to Simple while already on that tab, lands on Picked instead.
  const level = useAppLevel();
  const simple = level === 'simple';
  useEffect(() => {
    if (simple && tab === 'charts') setTab('picked');
  }, [simple, tab]);

  const [user, setUser] = useState<User | null | 'loading'>('loading');
  const [sales, setSales] = useState<SalesLog[]>([]);
  const [production, setProduction] = useState<ProductionLog[]>([]);
  const [expenses, setExpenses] = useState<ExpenseLog[]>([]);
  const [invoices, setInvoices] = useState<SavedInvoice[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  // bug-02: a rejected read used to blank that list to [], looking exactly like lost data.
  // listError drives a retry banner instead; the previous rows stay on screen.
  const [listError, setListError] = useState(false);
  // bug-01: a delete that fails offline used to swallow the error — the row reappeared
  // (loadData() below re-reads the server copy) with no explanation why.
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<EditTarget>(null);
  const [desktopEntryOpen, setDesktopEntryOpen] = useState(false);
  const desktopEntryRef = useRef<HTMLDivElement>(null);
  useDialogFocus(desktopEntryOpen, desktopEntryRef);
  const [desktopEntrySaving, setDesktopEntrySaving] = useState(false);
  /**
   * WHETHER THE DEVICE IS ONLINE. An empty ledger and an unreachable one rendered identically —
   * "R 0" and "No sales logged yet" — because an offline getDocs FULFILS with an empty snapshot
   * rather than rejecting, so the allSettled handler below never saw a failure to report.
   *
   * This drives the honest offline banner. It used to also suppress the old sample-data offer,
   * which wrote real rows and so must never be shown over a wrongly-empty screen; the sample is
   * now session-only sample mode, which writes nothing and is safe to offer offline.
   */
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  // OPENS ON THE SEASON, not the calendar month. A smallholder's money arrives
  // in harvest flushes and leaves in capital lumps — a tank, a fence — so a
  // month window routinely opens on two rows and no expenses at all, which
  // reads as "this farm does nothing" rather than "you are looking at 4 days".
  // The toggle is right there for anyone who wants the tighter window.
  const [period, setPeriod] = useState<Period>('season');
  const now = useMemo(() => new Date(), []);

  // The same 12-month series the Charts tab's cash-flow chart builds (CashflowChart's default
  // windowMonths), so Simple's card and Charts can never show two different totals.
  const simpleMoneySeries = useMemo(
    () => buildFinanceSeries(production, sales, expenses, invoices, now, 12),
    [production, sales, expenses, invoices, now],
  );

  // ONE bed authority for this whole screen — see lib/finance-plan-source.ts for
  // the two-authorities bug this closed. Every card that measures land takes its
  // beds from here, so no two of them can be about different land again.
  const planSource = useFinancePlanSource();
  // The forward card values kilograms; both of these are read once here rather
  // than inside it, so the card stays a pure function of its props.
  const [priceOverrides, setPriceOverrides] = useState<Record<string, CropPrice>>({});
  const [cashflowSettings, setCashflowSettings] = useState<CashflowSettings>(DEFAULT_CASHFLOW_SETTINGS);
  useEffect(() => {
    setPriceOverrides(loadCropPriceOverrides());
    setCashflowSettings(loadCashflowSettings());
  }, []);

  // Auth: same pattern as MyRecords
  useEffect(() => {
    const fb = getFirebase();
    if (!fb) {
      setUser(null);
      return;
    }
    const unsub = onAuthStateChanged(fb.auth, (u) => {
      setUser(u);
    });
    return unsub;
  }, []);

  const loadData = useCallback(async () => {
    if (isSampleMode()) {
      setProduction(getSandboxProduction());
      setSales(getSandboxSales());
      setExpenses(getSandboxExpenses());
      setInvoices(loadInvoices());
      setListError(false);
      return;
    }
    setDataLoading(true);
    try {
      // allSettled, NOT all: one failing read (e.g. a missing Firestore composite index
      // on production_logs) must not blank the ENTIRE ledger — sales/expenses that read
      // fine should still show. A rejected stream now keeps its last-loaded value instead
      // of being overwritten with [] (bug-02); listError drives the retry banner below.
      const [prodResult, salesResult, expenseResult] = await Promise.allSettled([
        myProduction(),
        mySales(),
        myExpenses(),
      ]);
      if (prodResult.status === 'rejected') console.error('[finances] production read failed:', prodResult.reason);
      if (salesResult.status === 'rejected') console.error('[finances] sales read failed:', salesResult.reason);
      if (expenseResult.status === 'rejected') console.error('[finances] expenses read failed:', expenseResult.reason);
      setListError(prodResult.status === 'rejected' || salesResult.status === 'rejected' || expenseResult.status === 'rejected');
      if (prodResult.status === 'fulfilled') setProduction(prodResult.value);
      if (salesResult.status === 'fulfilled') setSales(salesResult.value);
      if (expenseResult.status === 'fulfilled') setExpenses(expenseResult.value);
      setInvoices(loadInvoices());
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSampleMode()) {
      void loadData();
    } else if (user && user !== 'loading') {
      void loadData();
    } else if (user === null) {
      setSales([]);
      setProduction([]);
      setExpenses([]);
      setInvoices(loadInvoices());
    }
  }, [user, loadData]);

  // Keep the invoice list in sync with edits made on the /invoice page (status toggles,
  // new invoices) without requiring a full page reload.
  useEffect(() => {
    const refresh = () => setInvoices(loadInvoices());
    refresh();
    window.addEventListener('imbewu-invoices-changed', refresh);
    return () => window.removeEventListener('imbewu-invoices-changed', refresh);
  }, []);

  async function handleDeleteSale(id: string) {
    setActionError('');
    setSales((prev) => prev.filter((s) => s.id !== id));
    try {
      if (isSampleMode()) deleteSandboxSale(id); else await deleteSale(id);
    } catch (err) {
      // bug-01: this used to be swallowed — the row reappeared once loadData() re-read the
      // (undeleted) server copy below, with no sign of why the delete itself had failed.
      setActionError(userFacingMessage(err, t('myRecordsDeleteError'), t));
    } finally {
      void loadData();
    }
  }
  async function handleDeleteExpense(id: string) {
    setActionError('');
    setExpenses((prev) => prev.filter((x) => x.id !== id));
    try {
      if (isSampleMode()) deleteSandboxExpense(id); else await deleteExpense(id);
    } catch (err) {
      setActionError(userFacingMessage(err, t('myRecordsDeleteError'), t));
    } finally {
      void loadData();
    }
  }

  const hasAnyData = sales.length > 0 || expenses.length > 0 || production.length > 0 || invoices.length > 0;
  // Read once per render rather than calling isSampleMode() inline in JSX: this drives the
  // sheet's own farm name, so it must never disagree with the data the same render shows.
  const sampling = isSampleMode();

  // Hard navigation, not client-side routing: enterSampleMode() reseeds the sandbox and the
  // localStorage shim, so every hook on this page must remount and re-read through
  // isSampleMode() from a clean mount (the same reason SampleModeBanner's exit handler
  // does a full location change).
  function handleSeeSample() {
    if (enterSampleMode()) window.location.href = '/records?tab=charts';
  }

  // Simple leaves Charts off the book's tabs entirely — All tools keeps all four, exactly as today.
  const bookTabs: { id: BookTab; label: string; Icon: typeof Sprout }[] = [
    { id: 'picked', label: lang === 'zu' ? translate('zu', 'bookTabPickedZuDraft') : recordsFill(lang, t('bookTabPicked')), Icon: Sprout },
    { id: 'sold', label: lang === 'zu' ? translate('zu', 'bookTabSoldZuDraft') : recordsFill(lang, t('bookTabSold')), Icon: TrendingUp },
    { id: 'spent', label: lang === 'zu' ? translate('zu', 'bookTabSpentZuDraft') : recordsFill(lang, t('bookTabSpent')), Icon: Receipt },
    ...(simple ? [] : [{ id: 'charts' as const, label: lang === 'zu' ? translate('zu', 'bookTabChartsZuDraft') : recordsFill(lang, t('bookTabCharts')), Icon: BarChart3 }]),
  ];
  // The ledger headings on Sold and Spent are the tab names, so they say the same word as the tab.
  const tabLabel = (id: BookTab) => bookTabs.find((tab) => tab.id === id)?.label ?? id;

  return (
    <div
      className={`${styles.page} flex flex-col overflow-hidden`}
      style={{ height: '100dvh', background: 'var(--color-canvas)' }}
    >
      {/* Header */}
      <header
        className="flex-shrink-0 flex items-center px-3 sm:px-4 gap-2 sm:gap-3 overflow-x-auto"
        style={{ ...APP_HEADER_INSET, background: 'var(--color-surface)', borderBottom: '1px solid var(--color-border)' }}
      >
        <MenuButton />
        {/* Records is a tab-bar root screen; Simple Home already has no Back on its root screen. */}
        {!simple && <BackButton fallback="/home" />}
        <BrandLogo />
        {/* On a 375px phone the burger, back arrow, logo, Learn, Invoice and Settings leave this
            label about four characters, so it truncated to something that told you less than
            nothing. The bottom nav already names this screen and highlights it, so below sm the
            label simply steps aside — the same pattern the funder and NGO headers use. */}
        <div className="w-px h-5 hidden sm:block" style={{ background: 'var(--color-border)' }} />
        <h1 className="text-xs font-display truncate min-w-0 m-0 sr-only sm:not-sr-only sm:block" style={{ color: 'var(--color-muted-strong)' }}>{t('myRecordsTitle')}</h1>
        {/* TabBar steps aside at lg+ (hideAtDesktop below), so the four destinations move up here. */}
        <DesktopPrimaryNav />
        <div className="flex-1" />
        {/* 'finances:overview', which is the id lib/lesson-registry.ts actually holds. The old
            /records header asked for 'finance:overview' — no such lesson — so Learn opened onto
            nothing on the one screen a farmer most needs explained. */}
        <LessonLink id="finances:overview" label={recordsText(lang, 'Learn', 'Funda')} />
        <Link href="/invoice"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-semibold"
          style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-primary)', textDecoration: 'none' }}>
          <FileText size={13} />{recordsText(lang, 'Invoice', 'I-invoyisi')}
        </Link>
        <SettingsButton />
      </header>

      <SavedSiteUpdates onPlaces={onFinancePlacesReceived} />

      {/* Content */}
      <main className="flex-1 overflow-y-auto px-4 lg:px-8 py-5 lg:py-8 space-y-4">
        {user === 'loading' ? (
          <>
            <div className="grid grid-cols-3 gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton
                  key={i}
                  className="h-20 rounded-2xl"
                  style={{ animationDelay: `${i * 80}ms` }}
                />
              ))}
            </div>
            <Skeleton className="h-48 rounded-2xl" />
          </>
        ) : !user && !isSampleMode() ? (
          <SignInPrompt />
        ) : (
          <>
            <LanguageDraftNote lang={lang} scope="records" />
            <FarmReports key={sampling ? 'sample' : user?.uid} production={production} sales={sales} expenses={expenses} invoices={invoices} sample={sampling} loading={dataLoading} readError={listError} online={online} onRetry={() => { void loadData(); }} />
            {!sampling && user && <AccountFinanceShare key={user.uid} owner={user.uid} lang={lang} />}

            {/* THE ANSWER, ABOVE THE TABS.
                "She cannot answer how much did I make this season" was the finding, and a number
                that only appears on one page of the book does not answer it — she would have to
                remember which page. Sold, spent and picked stay on screen whichever tab is open.
                Hidden on lg only because the desktop sheet prints its own, wider stat row. */}
            <div className={tab === 'picked' ? undefined : 'lg:hidden'}>
              <SummaryCards
                sales={sales}
                production={production}
                expenses={expenses}
                invoices={invoices}
                loading={dataLoading}
              />
            </div>

            {/* Simple's one plain-language answer for the last 12 months — Charts, where this same
                figure lives in full, is All tools only. */}
            {simple && !dataLoading && <SimpleMoneySummary series={simpleMoneySeries} lang={lang} />}

            {/* ── The three tabs, plus the charts as a view inside the book ──────────────
                Not a menu: four fixed pages, all visible at once, so she can see what this
                screen holds without opening anything. 48px tall and 13px type — above both
                the tap-target floor and the type floor the audit set. */}
            <div
              role="tablist"
              aria-label={t('myRecordsTitle')}
              className="flex gap-1 rounded-2xl p-1"
              style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
            >
              {bookTabs.map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(id)}
                    className={`flex-1 flex flex-col items-center justify-center gap-0.5 rounded-xl font-sans ${styles.bookTab}`}
                    style={{
                      minHeight: 48,
                      padding: '6px 2px',
                      background: active ? 'var(--color-forest-800)' : 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: active ? 'var(--color-canvas)' : 'var(--color-muted-strong)',
                      fontSize: 13,
                      fontWeight: active ? 700 : 600,
                    }}
                  >
                    <Icon size={16} strokeWidth={active ? 2.2 : 1.8} />
                    {label}
                  </button>
                );
              })}
            </div>
            {isRecordsRegionalLang(lang) && <p role="note" lang="en" data-records-draft-notice={lang} className="mt-1 text-xs" style={{ color: 'var(--color-muted-strong)' }}>{recordsDraftNotice(lang)} English tabs: {simple ? 'Picked · Sold · Spent.' : 'Picked · Sold · Spent · Charts.'}</p>}
            {tab === 'charts' && <CropPlanStorageNotice />}

            {/* bug-02: a failed read keeps showing the last-loaded rows instead of an empty
                ledger, so this banner — not a blank list — is what says the data may be stale. */}
            {listError && !dataLoading && (
              <div
                className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5"
                style={{ background: 'color-mix(in srgb, var(--orange) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--orange) 25%, transparent)' }}
              >
                <span className="font-sans" style={{ fontSize: 12.5, color: 'var(--orange)' }}>
                  {t('myRecordsLoadError')}
                </span>
                <button
                  type="button"
                  onClick={() => { void loadData(); }}
                  className="font-sans font-semibold flex-shrink-0"
                  style={{ fontSize: 12, color: 'var(--color-forest-800)', background: 'transparent', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  {t('myRecordsRetry')}
                </button>
              </div>
            )}

            {/* bug-01: a failed delete used to be swallowed — the row reappeared once loadData()
                re-read the (undeleted) server copy, with no sign of why. This says why. */}
            {actionError && (
              <div
                className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5"
                style={{ background: 'rgba(196,58,58,0.08)', border: '1px solid rgba(196,58,58,0.25)' }}
              >
                <span className="font-sans" style={{ fontSize: 12.5, color: '#B23A3A' }}>
                  {actionError}
                </span>
                <button
                  type="button"
                  onClick={() => setActionError('')}
                  className="font-sans font-semibold flex-shrink-0"
                  style={{ fontSize: 12, color: '#B23A3A', background: 'transparent', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  {recordsText(lang, 'Close', 'Vala')}
                </button>
              </div>
            )}

            <div data-book-tab={tab} className={`${styles.bookPage} space-y-4`}>
            {/* PICKED and SOLD both take their forms from the same mounted MyRecords, in the same
                JSX slot, so switching between them changes one prop instead of remounting and
                re-reading Firestore. The harvest form inside it is untouched by this merge —
                crop, kilograms, optional photo, save — only its front door moved. */}
            {(tab === 'picked' || tab === 'sold') && (
              <div
                // desk-12: Sold's own list-with-thumbnails view is the "phone layout on a
                // laptop" the audit flagged — on lg+ that tab now gets the FinancialSheet
                // ledger below instead. Picked has no desktop ledger substitute yet (its
                // harvest-entry form has no FinancialSheet equivalent), so it still shows
                // here at every width.
                // w19-11: plain wrapper (the MyRecords Card inside is the one surface) and
                // full width like the other tabs, no half-empty desktop.
                className={tab === 'sold' ? 'lg:hidden' : undefined}
              >
                <MyRecords section={tab} onChanged={loadData} />
              </div>
            )}

            {tab === 'sold' && (
              <div className="lg:hidden space-y-4">
                {/* Money in only. Same rows, same builder as Spent below — one ledger, filtered,
                    so a paid invoice still cannot be counted twice. */}
                <SalesLedger
                  sales={sales}
                  expenses={expenses}
                  invoices={invoices}
                  loading={dataLoading}
                  only="in"
                  heading={tabLabel('sold')}
                  emptyMessage={recordsText(lang, 'No sales logged yet', 'Akukho okudayisiwe okurekhodiwe okwamanje')}
                  onEditSale={(row) => setEditing({ type: 'sale', row })}
                  onEditExpense={(row) => setEditing({ type: 'expense', row })}
                  onDeleteSale={handleDeleteSale}
                  onDeleteExpense={handleDeleteExpense}
                />
                {/* The edit target for the pencil above, and the second way to enter a sale (the
                    plain-text one, without the crop picker) — kept because dropping a write path
                    is how a farmer's entry quietly stops being possible. */}
                <LogSaleForm
                  onSaved={loadData}
                  editing={editing}
                  onCancelEdit={() => setEditing(null)}
                  online={online}
                  lockKind="in"
                  addLabel={recordsText(lang, 'Add a sale by hand', 'Faka ukudayisa ngesandla')}
                />
              </div>
            )}

            {tab === 'spent' && (
              <div className="lg:hidden space-y-4">
                <SalesLedger
                  sales={sales}
                  expenses={expenses}
                  invoices={invoices}
                  loading={dataLoading}
                  only="out"
                  heading={tabLabel('spent')}
                  emptyMessage={recordsText(lang, 'No costs logged yet', 'Azikho izindleko ezirekhodiwe okwamanje')}
                  onEditSale={(row) => setEditing({ type: 'sale', row })}
                  onEditExpense={(row) => setEditing({ type: 'expense', row })}
                  onDeleteSale={handleDeleteSale}
                  onDeleteExpense={handleDeleteExpense}
                />
                {/* The only door to addExpense/updateExpense, and to the till-slip camera. */}
                <LogSaleForm
                  onSaved={loadData}
                  editing={editing}
                  onCancelEdit={() => setEditing(null)}
                  online={online}
                  lockKind="out"
                  addLabel={recordsText(lang, 'Log a cost', 'Rekhoda izindleko')}
                />
              </div>
            )}

            {/* desk-12: the desktop ledger used to be nested inside the Charts guard only, so
                Sold and Spent fell back to the phone list-and-form layout at 1280px. It now
                renders for all three money tabs, filtered to match (Sold/Spent narrow the
                ledger rows; Charts, with no `only`, keeps the full combined ledger plus the
                charts and metrics widgets that belong to it alone). */}
            {(tab === 'sold' || tab === 'spent' || tab === 'charts') && (
              <div className="hidden lg:block space-y-6">
                {tab === 'charts' && (
                  /* "a cashflow graph right at the top" — above the ledger, because the
                     ledger answers "what happened" and this answers "which way is it
                     going", and only one of those is worth the first screenful. */
                  <CashflowChart sales={sales} expenses={expenses} production={production} invoices={invoices} loading={dataLoading} wide />
                )}
                <FinancialSheet
                  sales={sales}
                  production={production}
                  expenses={expenses}
                  invoices={invoices}
                  name={(sampling ? getSampleMapSite()?.name : user?.displayName) ?? recordsText(lang, 'My farm', 'Ipulazi lami')}
                  loading={dataLoading}
                  period={period}
                  setPeriod={setPeriod}
                  only={tab === 'sold' ? 'in' : tab === 'spent' ? 'out' : undefined}
                  onAddEntry={() => { setEditing(null); setDesktopEntryOpen(true); }}
                  onEditSale={(row) => { setEditing({ type: 'sale', row }); setDesktopEntryOpen(true); }}
                  onEditExpense={(row) => { setEditing({ type: 'expense', row }); setDesktopEntryOpen(true); }}
                  onSeeSample={sampling ? undefined : handleSeeSample}
                  onLogHarvest={() => setTab('picked')}
                />
                {tab === 'charts' && (
                  <>
                    {/* Measured kilograms, then the plan's benchmark beside them. Sits
                        after the ledger and before the per-crop numbers: it is the
                        picture those numbers are the detail of. */}
                    <FinanceGraphs production={production} sales={sales} invoices={invoices} source={planSource} settings={cashflowSettings} wide />
                    <AreaReturnCards sample={sampling} beds={planSource.beds} sales={sales} expenses={expenses} invoices={invoices} period={period} now={now} loading={dataLoading || !planSource.loaded} />
                    <FarmMetrics sales={sales} production={production} expenses={expenses} invoices={invoices} period={period} now={now} loading={dataLoading} plantings={planSource.plantings} beds={planSource.beds} planLoaded={planSource.loaded} />
                    <ComingUpHarvests source={planSource} prices={priceOverrides} settings={cashflowSettings} />
                    <HarvestReconciliation production={production} sales={sales} period={period} now={now} loading={dataLoading} plantings={planSource.plantings} beds={planSource.beds} planLoaded={planSource.loaded} forecastPlantings={planSource.forecastPlantings} forecastAvailable={planSource.forecastAvailable} forecastReason={planSource.forecastReason} />
                  </>
                )}
                {/* Same LogSaleForm as the phone branch, hosted in a modal. Mounted
                    only while open so every dismissal starts the next entry fresh. */}
                {desktopEntryOpen && (
                  <div
                    ref={desktopEntryRef}
                    className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-10"
                    style={{ background: 'rgba(32,25,15,0.45)' }}
                    role="dialog" aria-modal="true" aria-label={recordsText(lang, 'Record an entry', 'Rekhoda okufakiwe')}
                    onClick={() => { if (!desktopEntrySaving) { setEditing(null); setDesktopEntryOpen(false); } }}
                    onKeyDown={e => {
                      if (e.key !== 'Escape' || (e.target as Element).closest('dialog')) return;
                      e.stopPropagation();
                      if (!desktopEntrySaving) { setEditing(null); setDesktopEntryOpen(false); }
                    }}
                  >
                    <div className="w-full max-w-md" style={{ boxShadow: '0 16px 48px rgba(32,25,15,0.25)', borderRadius: 16 }} onClick={(e) => e.stopPropagation()}>
                      <LogSaleForm
                        alwaysOpen
                        onSavingChange={setDesktopEntrySaving}
                        onSaved={loadData}
                        editing={editing}
                        onCancelEdit={() => setEditing(null)}
                        onDone={() => setDesktopEntryOpen(false)}
                        online={online}
                        lockKind={tab === 'sold' ? 'in' : tab === 'spent' ? 'out' : undefined}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'charts' && (
              <>
                {/* Phone / tablet: the simple money view */}
                <div className="lg:hidden space-y-4">
                  <CashflowChart sales={sales} expenses={expenses} production={production} invoices={invoices} loading={dataLoading} />
                  <FinanceGraphs production={production} sales={sales} invoices={invoices} source={planSource} settings={cashflowSettings} />
                  <ComingUpHarvests source={planSource} prices={priceOverrides} settings={cashflowSettings} />
                  <HarvestReconciliation production={production} sales={sales} period="month" now={now} loading={dataLoading} plantings={planSource.plantings} beds={planSource.beds} planLoaded={planSource.loaded} forecastPlantings={planSource.forecastPlantings} forecastAvailable={planSource.forecastAvailable} forecastReason={planSource.forecastReason} />
                  <AreaReturnCards sample={sampling} beds={planSource.beds} sales={sales} expenses={expenses} invoices={invoices} period="month" now={now} loading={dataLoading || !planSource.loaded} />
                  <FarmMetrics sales={sales} production={production} expenses={expenses} invoices={invoices} period="month" now={now} loading={dataLoading} plantings={planSource.plantings} beds={planSource.beds} planLoaded={planSource.loaded} />
                  {/* Never hidden behind a tab switch: "no data" may only mean "not reachable",
                      and every figure on this page is wrong in that case. */}
                  {!online && (
                    <div
                      className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-sm font-display"
                      style={{ background: 'color-mix(in srgb, var(--orange) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--orange) 30%, transparent)', color: 'var(--orange)' }}
                    >
                      {recordsInstruction(lang, 'You are offline — showing what is saved on this device. Anything missing will appear when you have signal again.', 'Awuxhunyiwe — kuboniswa lokho okulondolozwe kule divayisi. Okushodayo kuzovela uma usuthola uxhumano futhi.')}
                    </div>
                  )}
                  {/* Offered whether or not the ledger has rows — a farmer with one entry still
                      needs to see what a worked year looks like. Sample mode is session-only and
                      in-memory, so unlike the seeder this replaced it can never write to her books. */}
                  {!sampling && (
                    <button
                      type="button"
                      onClick={handleSeeSample}
                      className="w-full flex flex-col items-center justify-center gap-1.5 py-6 px-4 rounded-2xl text-sm font-display font-semibold transition-all"
                      style={{ background: 'transparent', border: '1px dashed rgba(192,122,30,0.5)', color: 'var(--record-negative)', cursor: 'pointer' }}
                    >
                      <span className="flex items-center gap-2"><Sparkles size={18} />{recordsText(lang, 'Try the Ubhejane money book', 'Zama incwadi yemali yase-Ubhejane')}</span>
                      <span className="font-sans font-normal" style={{ fontSize: 12, color: 'var(--color-muted-strong)', lineHeight: 1.4 }}>
                        {recordsText(lang, 'A worked year from the Ubhejane Crèche demo farm: sales, costs, harvests and invoices. Your own books are not touched.', 'Isibonelo sonyaka wasepulazini lokubonisa lase-Ubhejane Crèche: ukudayisa, izindleko, isivuno nama-invoyisi. Amarekhodi akho awathintwa.')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => exportLedgerCsv(buildLedgerRows(sales, expenses, production, invoices, 'month', new Date(), csvLang(lang)), 'month', csvLang(lang), reviewInvoiceRandPeriod(invoices, { status: 'paid', dateField: 'paidAt', inPeriod: iso => isInFinancePeriod(iso, 'month', new Date()) }))}
                    disabled={!hasAnyData}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-display font-semibold transition-all"
                    style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', color: hasAnyData ? 'var(--color-ink)' : 'var(--text-secondary)', cursor: hasAnyData ? 'pointer' : 'not-allowed' }}
                  >
                    <Download size={15} />{recordsText(lang, 'Export this month (CSV)', 'Khipha okwale nyanga (CSV)')}
                  </button>
                  {/* Everything, in date order — the one list that still crosses the tabs, because
                      "what happened lately" is a question about the whole book, not one page. */}
                  <SalesLedger
                    sales={sales}
                    expenses={expenses}
                    invoices={invoices}
                    loading={dataLoading}
                    heading={recordsText(lang, 'Recent activity', 'Okwenzeke kamuva')}
                    emptyMessage={recordsText(lang, 'Nothing logged yet', 'Akukho okufakiwe okwamanje')}
                    onEditSale={(row) => setEditing({ type: 'sale', row })}
                    onEditExpense={(row) => setEditing({ type: 'expense', row })}
                    onDeleteSale={handleDeleteSale}
                    onDeleteExpense={handleDeleteExpense}
                  />
                </div>
              </>
            )}
            </div>
          </>
        )}
      </main>

      {/* Lima in the document flow, not floating over the page. The draggable FAB was measured
          covering real content on every one of these screens — on /cropplan it sat on a task
          row's "Mark done" checkbox, a tap target. components/ChatWidget.tsx excludes these
          routes; this strip is the help it owes them, the same swap /student and /home already
          made. */}
      <LimaBar />

      <TabBar hideAtDesktop />
    </div>
  );
}

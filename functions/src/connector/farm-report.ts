import { csvCell } from './production-report';
import { fail } from './policy';

export const farmRecordCoverage = 'This private draft covers your own synced records across all sites. Device-only records, including local invoice books, are excluded. Invoice-linked synced sales are counted separately and excluded from sales amounts. Figures do not establish total income, profit or cash flow.';

export type FarmLedger = {
  harvest: { entries: number; totals: { unit: string; quantity: number }[] };
  sales: { standaloneRows: number; standaloneCents: number; excludedInvoiceRows: number };
  spending: { entries: number; totalCents: number; byCategoryCents: Record<string, number> };
};

type FarmReport = {
  from: string;
  through: string;
  timeZone: string;
  overall: FarmLedger;
  months: { month: string; ledger: FarmLedger }[];
};

type Group = { title: string; rows: { metric: string; value: number | ''; unit: string; display: string }[]; note?: string };
const decimal = new Intl.NumberFormat('en-ZA', { maximumSignificantDigits: 21 });

function money(cents: number) {
  // Formatting the whole and fractional parts separately preserves the exact
  // cents accepted by the ledger, even for amounts close to the safe limit.
  const rands = (BigInt(cents) / BigInt(100)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const remainder = String(cents % 100).padStart(2, '0');
  return `R\u00a0${rands}.${remainder}`;
}

function count(metric: string, value: number) {
  return { metric, value, unit: 'records', display: decimal.format(value) };
}

function amount(metric: string, value: number, recorded = true) {
  // An invoice-only month has no comparable standalone amount, even when the sum starts at zero.
  if (!recorded) return { metric, value: '' as const, unit: 'ZAR cents', display: 'No matching records' };
  return { metric, value, unit: 'ZAR cents', display: money(value) };
}

function ledgerGroups(ledger: FarmLedger): Group[] {
  return [
    { title: 'Recorded harvest', rows: [count('Harvest records', ledger.harvest.entries),
      ...ledger.harvest.totals.map(({ unit, quantity }) => ({ metric: 'Harvest quantity', value: quantity, unit,
        display: `${decimal.format(quantity)} ${unit === 'each' ? 'items' : unit}` }))],
      note: ledger.harvest.entries === 0 ? 'No harvest records in this period.' : 'Quantities keep their recorded units.' },
    { title: 'Recorded spending', rows: [count('Expense records', ledger.spending.entries),
      amount('Total recorded spending', ledger.spending.totalCents, ledger.spending.entries > 0),
      ...Object.entries(ledger.spending.byCategoryCents).sort(([a], [b]) => a.localeCompare(b, 'en'))
        .map(([category, value]) => amount(`Category: ${category.replace(/_/g, ' ')}`, value))],
      ...(ledger.spending.entries === 0 ? { note: 'No expense records in this period.' } : {}) },
    { title: 'Recorded sales', rows: [count('Standalone sales records', ledger.sales.standaloneRows),
      amount('Standalone sales amount', ledger.sales.standaloneCents, ledger.sales.standaloneRows > 0),
      count('Invoice-linked rows excluded', ledger.sales.excludedInvoiceRows)],
      note: 'Standalone sales include synced rand entries. Review invoice books, currencies and duplicate entries in My Records.' },
  ];
}

export function farmRecordMonths(timeZone: string) {
  const invalidTimeZone = 'Use a recognised IANA time zone such as Africa/Johannesburg, or use UTC.';
  if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(timeZone)) fail(invalidTimeZone, 422);
  let formatter: Intl.DateTimeFormat;
  try {
    // Without a day, ICU may return month names, which sort alphabetically in the export.
    formatter = new Intl.DateTimeFormat('en-US', { calendar: 'gregory', numberingSystem: 'latn', timeZone, year: 'numeric', month: '2-digit', day: '2-digit', era: 'short' });
  } catch {
    fail(invalidTimeZone, 422);
  }
  return {
    timeZone: formatter.resolvedOptions().timeZone,
    monthOf(value: string) {
      const parts = formatter.formatToParts(new Date(value));
      const year = Number(parts.find(part => part.type === 'year')?.value);
      const month = parts.find(part => part.type === 'month')?.value;
      if (!Number.isInteger(year) || !month || !/^(?:0[1-9]|1[0-2])$/.test(month)) fail('Check dates in My Records before compiling this report.', 422);
      const signedYear = parts.some(part => part.type === 'era' && part.value === 'BC') ? 1 - year : year;
      return `${String(signedYear).padStart(4, '0')}-${month}`;
    },
  };
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

function groupTable(group: Group, heading: 'h3' | 'h4') {
  const rows = group.rows.map(row => `<tr><th scope="row">${escapeHtml(row.metric)}</th><td>${escapeHtml(row.display)}</td></tr>`).join('');
  return `<section class="ledger"><${heading}>${escapeHtml(group.title)}</${heading}>
<table aria-label="${escapeHtml(group.title)}"><thead><tr><th scope="col">Figure</th><th scope="col">Recorded value</th></tr></thead><tbody>${rows}</tbody></table>
${group.note ? `<p>${escapeHtml(group.note)}</p>` : ''}</section>`;
}

function reportHtml(report: FarmReport) {
  const monthly = report.months.map(({ month, ledger }) => `<section class="month"><h3>${escapeHtml(month)}</h3>
${ledgerGroups(ledger).map(group => groupTable(group, 'h4')).join('')}</section>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ImbewuField · Farm records report</title>
<style>
:root{color:#24372c;background:#f4f4ed;font:16px/1.5 system-ui,sans-serif}
body{margin:0;padding:1.75rem 1rem}main{max-width:62rem;margin:auto}h1{font-size:clamp(1.7rem,5vw,2.4rem);line-height:1.15;margin:.25rem 0 1rem}
h2{font-size:1.35rem;margin:1.75rem 0 .75rem}h3,h4{font-size:1.04rem;margin:0 0 .6rem}p{margin:.5rem 0}
header,.month{border:1px solid #c5cec2;border-radius:12px;background:#fff;padding:1rem}
header p{max-width:66ch}header time{display:inline-block;overflow-wrap:anywhere}.period{display:grid;grid-template-columns:max-content 1fr;gap:.2rem .75rem;margin:.75rem 0}.period dt{font-weight:650}.period dd{margin:0;min-width:0}
.totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:.75rem}.ledger{min-width:0;border:1px solid #c5cec2;border-radius:8px;background:#fff;padding:.8rem;margin:0}.ledger p,.month-note{font-size:.875rem}
.month{margin-top:.75rem}.month>.ledger{display:inline-block;vertical-align:top;box-sizing:border-box;width:min(100%,18rem);margin:.25rem .25rem .25rem 0;max-width:100%}table{width:100%;border-collapse:collapse;font-size:.92rem}th,td{text-align:left;padding:.4rem .3rem;border-bottom:1px solid #d5dcd2;overflow-wrap:anywhere}tbody th{font-weight:500}td{text-align:right;font-variant-numeric:tabular-nums}thead th:last-child{text-align:right}
@media screen and (max-width:36rem){.period{grid-template-columns:1fr;gap:0}.period dt:not(:first-child){margin-top:.65rem}.period dd{overflow-wrap:anywhere}}
@page{margin:14mm}@media print{:root{background:#fff;font-size:12px}body{padding:0}header,.ledger,.month{border-radius:0}header,.ledger,tr{break-inside:avoid}h2,h3,h4{break-after:avoid}.month>.ledger{width:31%;margin-right:1%}thead{display:table-header-group}}
</style></head>
<body><main><header><p>ImbewuField · Private draft</p><h1>Farm records report</h1>
<dl class="period"><dt>From, inclusive</dt><dd><time>${escapeHtml(report.from)}</time></dd><dt>Through, inclusive</dt><dd><time>${escapeHtml(report.through)}</time></dd><dt>Reporting time zone</dt><dd>${escapeHtml(report.timeZone)}</dd></dl>
<p>${escapeHtml(farmRecordCoverage)}</p></header>
<section><h2>Selected period totals</h2><div class="totals">${ledgerGroups(report.overall).map(group => groupTable(group, 'h3')).join('')}</div></section>
<section><h2>Recorded activity by month</h2><p class="month-note">Months show records within the selected timestamps. Blank months are omitted.</p>
${monthly || '<p>No synced activity in the selected period.</p>'}</section>
</main></body></html>`;
}

function reportCsv(report: FarmReport) {
  const header = ['Period group', 'Month', 'Ledger', 'Metric', 'Value', 'Unit', 'From inclusive', 'Through inclusive', 'Reporting time zone', 'Coverage'];
  const rows = [{ month: '', ledger: report.overall }, ...report.months].flatMap(({ month, ledger }) =>
    ledgerGroups(ledger).flatMap(group => group.rows.map(row => [
      month ? 'Month' : 'Selected period', month, group.title, row.metric, row.value, row.unit,
      report.from, report.through, report.timeZone, farmRecordCoverage,
    ])));
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function farmRecordsReport(report: FarmReport, format: 'html' | 'csv') {
  const body = format === 'html' ? reportHtml(report) : reportCsv(report);
  if (Buffer.byteLength(body) > 224 * 1024) fail('Choose a shorter period to export the complete report.', 422);
  return { status: 'draft', from: report.from, through: report.through, timeZone: report.timeZone,
    coverage: farmRecordCoverage, filename: `imbewu-farm-records.${format}`, mimeType: `text/${format};charset=utf-8`,
    ...(format === 'html' ? { html: body } : { csv: body }) };
}

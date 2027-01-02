import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { runInBatches } from '../../../lib/batch';
import { buildCohortSeries, type CohortLedger } from '../../../lib/cohort-series';
import { hasConsent, type FarmerConsent } from '../../../lib/farmer-consent-fields';
import { southAfricanTodayISODate } from '../../../lib/field-teams';
import type { Tool } from './authoring';
import { fundedOrganisations, type FundedOrganisation } from './funded-organisations';
import { countBand, privacyMinimum, shownGroups } from './group-privacy';
import { fail } from './policy';
import { csvCell } from './production-report';
import type { ConnectorStorage, Context } from './storage';

// Survey answers are missing on purpose. The app refuses them to funders, who get
// approved assessment summaries instead. Location is never read here at all.
const books = {
  production: { collection: 'production_logs', fields: ['org_id', 'kg', 'quantity', 'unit', 'logged_at'] },
  sales: { collection: 'sales_logs', fields: ['org_id', 'kg', 'quantity', 'unit', 'amount', 'sold_at'] },
  expenses: { collection: 'expense_logs', fields: ['org_id', 'amount', 'spent_at'] },
  training: { collection: 'course_progress', fields: ['org_id', 'module', 'done'] },
} as const;
type Book = keyof typeof books;
const bookNames = Object.keys(books) as Book[];
const growerLimit = 500;
const rowLimit = 2000;
const batchSize = 25;
const exportLimit = 224 * 1024;

const historyMonths = z.union([z.literal(12), z.literal(24)]).default(12)
  .describe('Months of history for the totals and the monthly trend. The current month is not finished.');

type Grower = { ledger: CohortLedger; modules: number | null };
type Figures = {
  harvestedKg: number | null; soldKg: number | null; salesZar: number | null;
  spendingZar: number | null; completedModules: number | null;
};
// Which consent each figure needs. A figure is withheld with its own book.
const figureBook: Record<keyof Figures, Book> = {
  harvestedKg: 'production', soldKg: 'sales', salesZar: 'sales', spendingZar: 'expenses', completedModules: 'training',
};
const figureNames = Object.keys(figureBook) as (keyof Figures)[];

function readable(grower: Grower, book: Book) {
  return book === 'training' ? grower.modules !== null : grower.ledger[book] != null;
}
const sharing = (growers: Grower[], book: Book) => growers.filter(grower => readable(grower, book)).length;

async function readGrowers(store: ConnectorStorage, tx: Transaction, organizationId: string, limit: number) {
  const db = store.db;
  const profiles = await tx.get(db.collection('profiles').where('role', '==', 'farmer').where('org_id', '==', organizationId)
    .select('network.joinedAt').limit(limit + 1));
  if (profiles.size > limit) fail('This portfolio is too large for a complete summary here. Open it in the app.', 422);
  const growers = await runInBatches(profiles.docs, batchSize, async (profile): Promise<Grower | null> => {
    const [snapshot] = await tx.getAll(db.collection('farmer_consents').doc(profile.id),
      { fieldMask: ['uid', 'org_id', 'scopes', 'revoked_at'] });
    const consent = snapshot.data() as FarmerConsent | undefined;
    // Agreeing with one organisation is not agreeing with the next one joined.
    if (!consent || consent.uid !== profile.id || consent.org_id !== organizationId) return null;
    const agreed = bookNames.filter(book => hasConsent(consent, book));
    if (!agreed.length) return null;
    // A book the grower withheld is never queried, so it cannot leak through a bug below.
    const rows = Object.fromEntries(await Promise.all(agreed.map(async book => {
      const found = await tx.get(db.collection(books[book].collection).where('profile_id', '==', profile.id)
        .select(...books[book].fields).limit(rowLimit + 1));
      if (found.size > rowLimit) fail('A record book is too large for a complete summary here. Open the portfolio in the app.', 422);
      // Rows saved under another organisation stay with that organisation. Older
      // rows with no organisation are counted, as they are in the app.
      return [book, found.docs.map(doc => doc.data()).filter(row => row.org_id == null || row.org_id === organizationId)];
    }))) as Partial<Record<Book, any[]>>;
    return {
      ledger: {
        production: rows.production ?? null, sales: rows.sales ?? null, expenses: rows.expenses ?? null,
        joinedAt: profile.data().network?.joinedAt ?? null,
      },
      modules: rows.training ? new Set(rows.training.filter(row => row.done === true && typeof row.module === 'string')
        .map(row => row.module)).size : null,
    };
  });
  return { population: profiles.size, growers: growers.filter((grower): grower is Grower => grower !== null) };
}

function figures(growers: Grower[], months: number, shown: (book: Book) => boolean) {
  const series = buildCohortSeries(growers.map(grower => grower.ledger), { months });
  const values: Figures = {
    harvestedKg: series.totalProducedKg, soldKg: series.totalSoldKg, salesZar: series.totalIncomeZar,
    spendingZar: series.totalExpensesZar, completedModules: growers.reduce((sum, grower) => sum + (grower.modules ?? 0), 0),
  };
  const safe = <K extends keyof Figures>(key: K, value: number | null) => shown(figureBook[key]) ? value : null;
  return {
    totals: Object.fromEntries(figureNames.map(key => [key, safe(key, values[key])])) as Figures,
    monthly: series.months.map(month => ({
      month: month.key, harvestedKg: safe('harvestedKg', month.producedKg), soldKg: safe('soldKg', month.soldKg),
      salesZar: safe('salesZar', month.incomeZar), spendingZar: safe('spendingZar', month.expensesZar),
    })),
  };
}

const basis = 'Synced records of current growers who agreed to share that record with their organisation. Harvest and sales weight counts rows recorded in kilograms. Sales are recorded income, not profit. Completed course modules count each grower’s finished modules to date, whatever the period. These figures describe records and do not establish impact.';
const disclosure = 'A null figure was withheld because fewer than five growers share it, or because showing it would reveal a smaller group. It never means zero. Growers are counted in bands of five. No names, locations or individual figures are included.';

async function portfolio(store: ConnectorStorage, c: Context, months: 12 | 24) {
  return store.db.runTransaction(async tx => {
    const { organisations } = await fundedOrganisations(store, tx, c, 'field:portfolio');
    const open = organisations.filter(organisation => organisation.open).sort(byName);
    const groups: (FundedOrganisation & { population: number; growers: Grower[] })[] = [];
    let remaining = growerLimit;
    for (const organisation of open) {
      const read = await readGrowers(store, tx, organisation.organizationId, remaining);
      remaining -= read.population;
      groups.push({ ...organisation, ...read });
    }
    const everyone = groups.flatMap(group => group.growers);
    const shown = Object.fromEntries(bookNames.map(book => [book,
      shownGroups(groups.map(group => ({ id: group.organizationId, growers: sharing(group.growers, book) })))])) as Record<Book, Set<string>>;
    const all = figures(everyone, months, book => sharing(everyone, book) >= privacyMinimum);
    return {
      status: 'draft', asOf: southAfricanTodayISODate(), months,
      portfolio: {
        organisations: open.length,
        currentGrowers: countBand(groups.reduce((sum, group) => sum + group.population, 0)),
        growersSharing: Object.fromEntries(bookNames.map(book => [book, countBand(sharing(everyone, book))])) as Record<Book, ReturnType<typeof countBand>>,
        totals: all.totals, monthly: all.monthly,
      },
      organisations: groups.map(group => ({
        organizationId: group.organizationId, name: group.name, currentGrowers: countBand(group.population),
        totals: figures(group.growers, months, book => shown[book].has(group.organizationId)).totals,
      })),
      paused: organisations.filter(organisation => !organisation.open).sort(byName)
        .map(({ organizationId, name }) => ({ organizationId, name })),
      basis, disclosure,
    };
  }, { readOnly: true });
}
const byName = (a: FundedOrganisation, b: FundedOrganisation) =>
  a.name.localeCompare(b.name, 'en-ZA') || (a.organizationId < b.organizationId ? -1 : 1);

const columns: [keyof Figures, string][] = [
  ['harvestedKg', 'Harvest (kg)'], ['soldKg', 'Sold (kg)'], ['salesZar', 'Sales (ZAR)'],
  ['spendingZar', 'Spending (ZAR)'], ['completedModules', 'Course modules completed to date'],
];
// An empty cell reads as zero or as a mistake. Text is skipped by a spreadsheet sum.
const cell = (value: number | null) => value ?? 'Withheld';
const band = (value: ReturnType<typeof countBand>) => value ? `${value.lower} to ${value.upper}` : 'Fewer than 5';

function portfolioCsv(report: Awaited<ReturnType<typeof portfolio>>) {
  const row = (name: string, id: string, growers: ReturnType<typeof countBand>, totals: Figures) =>
    [name, id, band(growers), ...columns.map(([key]) => cell(totals[key]))];
  const monthColumns = columns.filter(([key]) => key !== 'completedModules') as [Exclude<keyof Figures, 'completedModules'>, string][];
  return [
    ['ImbewuField portfolio', 'Private draft'], ['Prepared', report.asOf], ['Months covered', report.months],
    [report.basis], [report.disclosure], [],
    ['Organisation', 'Organisation ID', 'Current growers', ...columns.map(([, label]) => label)],
    ...report.organisations.map(group => row(group.name, group.organizationId, group.currentGrowers, group.totals)),
    row('All organisations sharing now', '', report.portfolio.currentGrowers, report.portfolio.totals),
    ...report.paused.map(({ name, organizationId }) => [name, organizationId, 'Sharing paused by the organisation']), [],
    ['Month', ...monthColumns.map(([, label]) => label)],
    ...report.portfolio.monthly.map(month => [month.month, ...monthColumns.map(([key]) => cell(month[key]))]),
  ].map(cells => cells.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function registerPortfolio(tool: Tool, store: ConnectorStorage) {
  tool('list_funded_organisations',
    'List the organisations you fund by name, with the IDs other reports need and whether each is sharing with funders now.',
    'field:org', {}, false, async (_, c) => store.db.runTransaction(async tx => {
      const { organisations } = await fundedOrganisations(store, tx, c, 'field:org');
      return {
        count: organisations.length,
        organisations: organisations.sort(byName).map(({ organizationId, name, open }) =>
          ({ organizationId, name, sharing: open ? 'open' : 'paused' })),
        basis: 'Current funding links in ImbewuField. Paused means the organisation has switched off funder access, so its reports are closed to you.',
      };
    }, { readOnly: true }));
  tool('get_portfolio_overview',
    'Read combined harvest, sales, spending and course figures across the organisations you fund, with a monthly trend and a row for each organisation. Covers only growers who agreed to share. Small groups are withheld. No names, locations or individual figures.',
    'field:portfolio', { months: historyMonths }, false, async ({ months }, c) => portfolio(store, c, months));
  tool('export_portfolio',
    'Prepare the portfolio overview as a private CSV spreadsheet, with the same figures, limits and consent rules as get_portfolio_overview.',
    'field:portfolio', { months: historyMonths }, false, async ({ months }, c) => {
      const report = await portfolio(store, c, months);
      const csv = portfolioCsv(report);
      if (Buffer.byteLength(csv) > exportLimit) fail('This portfolio export is too large. Open it in the app.', 422);
      return { status: 'draft', filename: 'portfolio-' + report.asOf + '.csv', mimeType: 'text/csv;charset=utf-8', csv };
    });
}

import type { Transaction } from 'firebase-admin/firestore';
import { programmeProductionCoverage, type ProductionCoveragePeriods } from './programme-trends';
import { southAfricanTodayISODate } from '../../../lib/field-teams';
import { decideNetworkAccess, type CallerProfile } from '../../../lib/network-access';
import { productionAreaAccess, productionAreaSummary, validProductionSite, type ProductionSite } from '../../../lib/production-sites';
import { funderBrief } from './funder-export';
import { fail, identifier } from './policy';
import type { ConnectorStorage, Context } from './storage';

type Format = 'summary' | 'html' | 'csv';
type Site = Omit<ProductionSite, 'updatedBy'>;
type Summary = ReturnType<typeof productionAreaSummary>;
const observationLimit = 1000;
const exportByteLimit = 224 * 1024;

function selectedSite(row: ProductionSite): Site {
  const { code, name, observedOn, vegetableM2, stapleM2, boundaryM2, evidence, published, updatedAt } = row;
  return { code, name, observedOn, vegetableM2, stapleM2, boundaryM2, evidence, published, updatedAt };
}

function escapeHtml(text: string | number) {
  return String(text).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function csvCell(value: string | number | null) {
  const text = value === null ? '' : String(value);
  // A quoted cell can still execute as a formula in a spreadsheet.
  const formula = /^[\s\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]*[=+@-]/u;
  const safe = typeof value === 'string' && formula.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function summaryMetrics(summary: Summary, publishedOnly: boolean) {
  const covered = summary.sites > 0;
  return [
    { label: publishedOnly ? 'Published sites counted' : 'Sites counted', unit: 'sites', value: summary.sites },
    { label: 'Vegetable production area', unit: 'm²', value: covered ? summary.vegetableM2 : null },
    { label: 'Staple production area', unit: 'm²', value: covered ? summary.stapleM2 : null },
    { label: 'Combined production area', unit: 'm²', value: covered ? summary.combinedM2 : null },
    { label: 'Area in hectares', unit: 'ha', value: covered ? summary.hectares : null },
    { label: 'First observation', unit: 'date', value: summary.firstObserved },
    { label: 'Last observation', unit: 'date', value: summary.lastObserved },
  ];
}

const siteHeaders = ['Site code', 'Site name', 'Observed on', 'Vegetable area (m²)', 'Staple area (m²)',
  'Boundary (m²)', 'Measurement note', 'Visibility'];
function siteCells(site: Site) {
  return [site.code, site.name, site.observedOn, site.vegetableM2, site.stapleM2,
    site.boundaryM2, site.evidence, site.published ? 'Published' : 'Internal'];
}

function asCsv(summary: Summary, sites: Site[] | null) {
  const scope = sites === null ? 'Published observations' : 'Internal organisation observations';
  const metrics = summaryMetrics(summary, sites === null);
  const rows = metrics.map(metric => ['Summary', scope, metric.label, metric.unit, metric.value]);
  const detailHeaders = sites === null ? [] : siteHeaders;
  const header = ['Record type', 'Coverage', 'Metric', 'Unit', 'Value', ...detailHeaders];
  const details = sites?.map(site => ['Observation', scope, '', '', '', ...siteCells(site)]) ?? [];
  return [header, ...rows.map(row => [...row, ...detailHeaders.map(() => '')]), ...details]
    .map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function internalHtml(summary: Summary, sites: Site[]) {
  const metrics = summaryMetrics(summary, false).map(({ label, unit, value }) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${value === null ? 'Not recorded' : escapeHtml(value)}${value !== null && ['m²', 'ha'].includes(unit) ? ` <small>${unit}</small>` : ''}</dd></div>`).join('');
  const headers = siteHeaders.map(label => `<th scope="col">${escapeHtml(label)}</th>`).join('');
  const body = sites.map(site => `<tr>${siteCells(site).map((value, i) => `<td data-label="${escapeHtml(siteHeaders[i])}">${value === null ? 'Not recorded' : escapeHtml(value)}</td>`).join('')}</tr>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ImbewuField · Organisation production report</title>
<style>
:root{color:#193a2b;background:#eff4ee;font:15px/1.5 system-ui,sans-serif}
body{margin:0;padding:2rem 1rem}main{max-width:72rem;margin:auto}
header,section{background:white;border:1px solid #d5e0d3;border-radius:1rem;margin-bottom:1rem;padding:1.2rem 1.5rem}
header{border-top:.35rem solid #30704a}h1,h2,p{margin:0 0 .65rem}
.scope{color:#536b5b}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:.6rem;margin:0}
.metrics div{background:#edf5ee;padding:.7rem;border-radius:.5rem}dt{font-size:.85rem}dd{font-size:1.15rem;font-weight:650;margin:0}
.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:.88rem}
th,td{border-bottom:1px solid #dae4dc;padding:.45rem;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}
th{background:#edf5ee;overflow-wrap:normal}footer{color:#536b5b}
td:nth-child(3),th:last-child,td:last-child{white-space:nowrap}
@media screen and (max-width:52rem){
  body{padding:1rem .75rem}header,section{padding:1rem}
  h1{font-size:1.55rem}.metrics{grid-template-columns:repeat(auto-fit,minmax(min(100%,8.5rem),1fr))}
  table,tbody,tr{display:block}thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  tr+tr{margin-top:1.25rem;border-top:2px solid #30704a}
  td{display:grid;grid-template-columns:43% 1fr;gap:.45rem;padding:.45rem .1rem}
  td::before{content:attr(data-label);font-weight:600;white-space:normal}
}
@media print{:root{background:white}body{padding:0}header,.metrics,tr{break-inside:avoid}
.scroll{overflow:visible}table{font-size:8pt}th,td{padding:3pt}thead{display:table-header-group}}
</style></head>
<body><main><header><p class="scope">IMBEWUFIELD · INTERNAL ORGANISATION DRAFT</p>
<h1>Land under food production</h1>
<p>Recorded observations of production area. This report does not measure surveyed boundaries, yield, income or impact.</p></header>
<section aria-labelledby="totals"><h2 id="totals">Recorded totals</h2><dl class="metrics">${metrics}</dl></section>
<section aria-labelledby="observations"><h2 id="observations">Site observations</h2>
${sites.length ? `<div class="scroll"><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table></div>` : '<p>No observations are available for this organisation.</p>'}
</section><footer>Review the scope and measurements before sharing this private draft.</footer></main></body></html>`;
}

export async function productionReport(store: ConnectorStorage, c: Context, organizationId: string, format: Format, publishedOnly = false, periods?: ProductionCoveragePeriods) {
  if (periods && format !== 'summary') fail('Request a summary to review observation periods.');
  identifier(organizationId);
  const { rows, policy } = await store.db.runTransaction(async tx => {
    const viewer = await store.reportProfile(tx, c, 'field:org');
    const profile: CallerProfile = { id: c.grant.uid, role: viewer.role, org_id: c.grant.orgId };
    if (viewer.role !== c.profile.role) fail('Your organisation role changed. Check access before reporting.', 403);
    if (profile.role === 'funder' && profile.org_id) {
      // Match the exact organisation pair used by the app and Firestore rules.
      const link = (await tx.get(store.db.doc('grants/' + profile.org_id + '_' + organizationId))).data();
      if (link?.funder_org_id !== profile.org_id || link?.ngo_org_id !== organizationId)
        fail('This organisation is outside your current permissions.', 403);
      profile.fundedOrgIds = [organizationId];
    }
    const access = decideNetworkAccess(profile);
    if (!access.ok) fail(access.reason, 403);
    const [controls, permission] = await Promise.all([
      tx.get(store.db.doc(`organization_controls/${organizationId}`)),
      tx.get(store.db.doc(`org_permissions/${c.grant.uid}`)),
    ]);
    // A published preview can only narrow an otherwise authorised view.
    const allowed = productionAreaAccess(access, organizationId, permission.data() ?? null, controls.data()?.funderAccess !== false, false);
    const policy = allowed && publishedOnly
      ? productionAreaAccess(access, organizationId, permission.data() ?? null, controls.data()?.funderAccess !== false, true)
      : allowed;
    if (!policy) fail('This organisation or view is outside your current permissions.', 403);

    return { rows: await productionRows(store, tx, organizationId, policy.publishedOnly), policy };
  }, { readOnly: true });
  const summary = productionAreaSummary(rows, policy.publishedOnly);
  const sites = policy.publishedOnly ? null : rows.map(selectedSite);
  if (format === 'summary') return { organizationId, summary,
    ...(periods ? {coverage:programmeProductionCoverage(rows, periods, policy.publishedOnly)} : {}),
    ...(sites ? { sites, canManage: policy.manage } : {}) };
  const draft = format === 'csv' ? asCsv(summary, sites) : sites ? internalHtml(summary, sites) : funderBrief({ programmes: [{ summary }] });
  if (Buffer.byteLength(draft) > exportByteLimit) fail('This production report is too large to export here. Use the organisation’s reports workspace.', 422);
  return format === 'csv'
    ? { status: 'draft', mimeType: 'text/csv;charset=utf-8', filename: 'production-area-report.csv', csv: draft }
    : { status: 'draft', mimeType: 'text/html;charset=utf-8', filename: 'production-area-report.html', html: draft };
}

export async function productionRows(store: ConnectorStorage, tx: Transaction, organizationId: string, publishedOnly: boolean) {
  const collection = store.db.collection('production_sites').doc(organizationId).collection('sites');
  // Hidden rows must not change the funder's totals or trigger errors or size limits.
  const scoped = publishedOnly ? collection.where('published', '==', true) : collection;
  const snapshot = await tx.get(scoped.limit(observationLimit + 1));
  if (snapshot.size > observationLimit) fail('This organisation needs a filtered production view.', 422);
  const today = southAfricanTodayISODate();
  const rows: ProductionSite[] = [];
  for (const doc of snapshot.docs) {
    const row = doc.data();
    if (!validProductionSite(row, today) || typeof row.updatedAt !== 'string' || !Number.isFinite(Date.parse(row.updatedAt)))
      fail('Check the production observations available in this view before reporting totals.', 422);
    // The Studio stores the current observation under its site code. Never
    // resurrect an old public alias after that site has been made private.
    if (doc.id !== row.code) {
      if (publishedOnly) continue;
      fail('Check the site codes in this organisation before reporting totals.', 422);
    }
    rows.push(row);
  }
  return rows;
}

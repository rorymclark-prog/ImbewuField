import { z } from 'zod';
import { programmeCapabilities } from '../../../lib/mel';
import { validFieldId, southAfricanTodayISODate } from '../../../lib/field-teams';
import { milestoneAt, trainingTotals } from '../../../lib/programme-totals';
import type { ConnectorStorage, Context } from './storage';
import { csvCell } from './production-report';
import { fail } from './policy';

const id = z.string().regex(/^[\w-]{1,128}$/);
const date = z.iso.date();
export const programmeInput = {
  organizationId: id,
  asOf: date.optional(),
  publishedOnly: z.boolean().default(false),
  format: z.enum(['summary','csv','html']).default('summary'),
};
const input = z.object(programmeInput).strict();
// Project fields before any aggregation. Text, signatures and photographs from
// attendance records must never be copied into an assistant response.
const indicator = z.object({
  id, project: z.string().trim().min(1).max(120), title: z.string().trim().min(1).max(160),
  unit: z.string().trim().min(1).max(40), due: date, published: z.boolean(),
  baseline: z.number().nonnegative().nullable(), target: z.number().positive().nullable(),
  observations: z.array(z.object({date, actual:z.number().nonnegative()})).max(100),
});
const training = z.object({
  date, published:z.boolean(), presentCount:z.int().min(0).max(250),
  attendance:z.array(z.object({id,present:z.boolean()})).max(250),
});
const limit = 224 * 1024;

export async function programmeReport(store:ConnectorStorage, c:Context, request:unknown) {
  const validated = input.safeParse(request);
  if (!validated.success) fail('Choose a valid programme and date.');
  const today = southAfricanTodayISODate();
  const {organizationId:org, asOf=today, format, publishedOnly} = validated.data;
  if (asOf>today) fail('Choose a reporting date up to today.');
  const {uid,orgId} = c.grant;
  const db = store.db;
  // Read access controls and source data at a single point in time. A staff
  // report must never be returned after a concurrent change to funder status.
  const report = await db.runTransaction(async tx => {
    const [profile, permissions, token] = await tx.getAll(db.doc('profiles/'+uid),
      db.doc('org_permissions/'+uid),store.ref('grants',c.grantId));
    const role = profile.data()?.role;
    const grant = token.data();
    if (role !== c.profile.role || profile.data()?.org_id !== orgId || !validFieldId(orgId)
      || !grant || grant.revoked || grant.uid!==uid || grant.orgId!==orgId || !(grant.expiresAt>Date.now())
      || !grant.scopes?.includes('field:programme') || !c.grant.scopes.includes('field:programme'))
      fail('Check the current programme connection.',403);
    const funder = role==='funder';
    const published = funder || publishedOnly;
    if (funder) {
      const [link,control] = await tx.getAll(db.doc('grants/'+orgId+'_'+org),db.doc('organization_controls/'+org));
      if (!link.exists || link.data()?.funder_org_id!==orgId || link.data()?.ngo_org_id!==org ||
        control.data()?.funderAccess===false) fail('This programme is outside your current access.',403);
    } else if (org!==orgId || programmeCapabilities(role, permissions.data()??null).read!==true)
      fail('Programme evidence permission is required for this organisation.',403);

    const root = db.collection('programme_evidence').doc(org);
    const sessions = root.collection('sessions');
    const milestones = root.collection('milestones');
    const trainingQuery = role==='mentor' ? sessions.where('ownerId','==',uid) : sessions;
    const [courses,measures] = await Promise.all([
      tx.get((published ? trainingQuery.where('published','==',true) : trainingQuery)
        .select('date','presentCount','published','ownerId',...(published ? [] : ['attendance'])).limit(501)),
      tx.get((published ? milestones.where('published','==',true) : milestones)
        .select('id','project','title','unit','baseline','target','published','due','observations').limit(201)),
    ]);
    if (courses.size>500 || measures.size>200) fail('This programme is too large to report in one request. No partial totals returned.',422);
    const records = courses.docs.map(doc=>{
      const data = doc.data();
      const session = training.safeParse({...data,...(published?{attendance:[]}: {})});
      if (!session.success || session.data.date>today || (published && !session.data.published)
        || (role==='mentor' && data.ownerId!==uid)) fail('Check the training records in the programme.',422);
      const {attendance,presentCount}=session.data;
      if (!published && (new Set(attendance.map(a=>a.id)).size!==attendance.length ||
        attendance.filter(a=>a.present).length!==presentCount)) fail('Check the saved attendance counts.',422);
      return session.data;
    });
    const indicators = measures.docs.map(doc=>{
      const row = indicator.safeParse(doc.data());
      if (!row.success || row.data.id!==doc.id || (published && !row.data.published) ||
        row.data.observations.some(o=>o.date>today) ||
        new Set(row.data.observations.map(o=>o.date)).size!==row.data.observations.length)
        fail('Check the dated programme indicators before reporting.',422);
      const {project,title,unit,baseline,target,due}=row.data;
      const {actual,observedOn,status,remaining,percent}=milestoneAt(row.data,asOf);
      if (percent!==null && !Number.isFinite(percent)) fail('Check the target and actual value before reporting.',422);
      return {project,title,unit,baseline,target,due,actual,observedOn,status,remaining,percent};
    });
    return {asOf, scope:published?'Published evidence':'Internal evidence',
      trainingScope:role==='mentor'?'Own training sessions':'Organisation training sessions',
      training:trainingTotals(records,asOf,!published), indicators,
      basis:'Each attendance counts one person at one session, so someone who attends several sessions is counted several times. Indicators use current targets and the latest recorded observation up to the selected date. Missing figures are unknown.'};
  }, {readOnly:true});
  if (format==='summary') {
    if (Buffer.byteLength(JSON.stringify(report))>limit) fail('Request a CSV for this programme.',422);
    return report;
  }
  if (format==='html') {
    const html = programmeReportHtml(report);
    if (Buffer.byteLength(html)>limit) fail('This programme export is too large. Open the full report in the app.',422);
    return { status:'draft', filename:'programme-evidence-'+report.asOf+'.html',
      mimeType:'text/html;charset=utf-8', html };
  }
  const csv = [
    ['Evidence','Through','Training scope','Sessions','Attendances','Unique participants'],
    [report.scope,report.asOf,report.trainingScope,report.training.sessions,report.training.attendances,report.training.uniqueParticipants],
    [report.basis],[],
    ['Project','Indicator','Unit','Baseline','Current target','Due','Recorded value','Observed on','Status','Remaining','Percent'],
    ...report.indicators.map(m=>[m.project,m.title,m.unit,m.baseline,m.target,m.due,m.actual,m.observedOn,m.status,m.remaining,m.percent]),
  ].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
  if (Buffer.byteLength(csv)>limit) fail('This programme export is too large. Open the full report in the app.',422);
  return {status:'draft',filename:'programme-evidence-'+report.asOf+'.csv',mimeType:'text/csv;charset=utf-8',csv};
}


type ProgrammeDraft = {
  asOf: string;
  scope: string;
  trainingScope: string;
  training: ReturnType<typeof trainingTotals>;
  indicators: (Pick<z.infer<typeof indicator>, 'project' | 'title' | 'unit' | 'baseline' | 'target' | 'due'> &
    Omit<ReturnType<typeof milestoneAt>, 'evidence'>)[];
  basis: string;
};

const displayNumber = new Intl.NumberFormat('en-ZA', { maximumSignificantDigits: 21 });

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;' })[character]!);
}

function metric(label: string, value: string) {
  return `<div><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`;
}

// Keep original values in data exports. A repeating fraction should fit on a phone.
const displayPercent = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 1 });
function measure(value: number | null, unit: string) {
  if (value === 1 && unit === 'sessions') unit = 'session';
  return value === null ? 'Unknown' : `${displayNumber.format(value)}${unit ? ` <small>${escapeHtml(unit)}</small>` : ''}`;
}

function reportDate(value: string | null) {
  return value === null ? 'Unknown' : `<time datetime="${escapeHtml(value)}">${escapeHtml(value)}</time>`;
}

function programmeReportHtml(report: ProgrammeDraft) {
  const { sessions, attendances, uniqueParticipants } = report.training;
  const indicators = report.indicators.map(indicator => {
    const { project, title, unit, due, baseline, target, actual, observedOn, status, remaining, percent } = indicator;
    return `<article class="card indicator">
<h3>${escapeHtml(title)}</h3><p class="project">${escapeHtml(project)}</p>
<dl class="measures">${[
      metric('Recorded value', measure(actual, unit)), metric('Observed on', reportDate(observedOn)),
      metric('Status', escapeHtml(status)), metric('Baseline', measure(baseline, unit)),
      metric('Current target', measure(target, unit)), metric('Due', reportDate(due)),
      metric('Remaining to target', measure(remaining, unit)), metric('Progress towards target', percent === null ? 'Unknown' : displayPercent.format(percent) + '%'),
    ].join('')}</dl></article>`;
  }).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>ImbewuField · Programme evidence</title>
<style>
:root{color:#22372b;background:#eef3ed;font:16px/1.5 system-ui,sans-serif}body{margin:0;padding:1.75rem 1rem}
main{max-width:60rem;margin:auto}h1{font-size:clamp(1.7rem,5vw,2.4rem);line-height:1.15;margin:.25rem 0 .75rem}
h2{font-size:1.35rem;margin:1.6rem 0 .6rem}h3{font-size:1.1rem;margin:0}p{margin:.5rem 0}dl{margin:0}
.card{background:#fff;border:1px solid #c5cec2;border-radius:12px;padding:1rem;margin-bottom:.75rem;min-width:0}
time{white-space:nowrap}header.card{border-top:5px solid #376449}header p{max-width:68ch}.label{font-weight:600;color:#3e5548;font-size:.9rem}
.project{color:#3e5548;margin:.2rem 0 .75rem}.project,h3,dd{overflow-wrap:anywhere}
.measures{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9.25rem),1fr));gap:.5rem}
.measures div{background:#f1f5ef;border-radius:6px;padding:.5rem .65rem;min-width:0}dt{font-weight:500;font-size:.85rem}
dd{margin:0;font-size:1rem;font-weight:650;font-variant-numeric:tabular-nums}small{font-size:.875em}
@page{margin:14mm}@media print{:root{background:#fff;font-size:12px}body{padding:0}.card{border-radius:0;break-inside:avoid}
.measures{grid-template-columns:repeat(4,1fr)}.measures div{background:#fff;border:1px solid #d5ded2}h2,h3{break-after:avoid}}
</style></head>
<body><main><header class="card"><p class="label">ImbewuField · Private draft</p><h1>Programme evidence</h1>
<p>${escapeHtml(report.scope)} · Through ${reportDate(report.asOf)}</p>
<p>${escapeHtml(report.basis)}</p></header>
<section aria-labelledby="training-heading"><h2 id="training-heading">Training delivery</h2><div class="card">
<p class="project">${escapeHtml(report.trainingScope)}</p><dl class="measures">${[
    metric('Sessions recorded', measure(sessions, '')), metric('Attendances recorded', measure(attendances, '')),
    metric('Unique participants', uniqueParticipants === null ? 'Not included in this view' : measure(uniqueParticipants, '')),
  ].join('')}</dl></div></section>
<section aria-labelledby="indicator-heading"><h2 id="indicator-heading">Indicators and targets</h2>
${indicators || '<p>No indicators are available in this report.</p>'}</section></main></body></html>`;
}

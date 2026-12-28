import type { Transaction } from 'firebase-admin/firestore';
import { melCan, type MelPermission } from '../../../lib/mel';
import {
  projectFieldWorkspace,
  southAfricanTodayISODate,
  summariseFieldWork,
  validFieldTeam,
  validFieldVisit,
  validFieldId,
  type FieldMember,
  type FieldTeam,
  type FieldVisit,
  type FieldWorkspace,
} from '../../../lib/field-teams';
import type { Context, ConnectorStorage } from './storage';
import { fail } from './policy';

const MAX_TEAMS = 250;
const MAX_PEOPLE = 500;
const MAX_VISITS = 2000;

type VisitReportOptions = { from?: string; through?: string; format: 'summary' | 'html' };

function date(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function html(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function renderHtml(report: { scope: string; period: string; asOf: string; counts: Record<string, number>; focus: {focus: string; visits: number}[] }) {
  const rows = report.focus.map(row =>
    `<tr><th scope="row">${html(row.focus)}</th><td>${row.visits}</td></tr>`).join('');
  const focus = rows || '<tr><td colspan="2">No visit focus recorded in this period.</td></tr>';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ImbewuField · Field visit summary</title>
<style>body{font:16px/1.5 system-ui,sans-serif;color:#173a28;background:#f5f7f3;margin:0;padding:1.5rem}main{max-width:48rem;margin:auto}section{background:#fff;border:1px solid #d5dfd5;border-radius:12px;padding:1.25rem;margin:1rem 0}h1{font-size:1.7rem}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:.75rem}dl div{background:#f5f7f3;padding:.8rem;border-radius:8px}dt{font-size:.9rem}dd{font-size:1.25rem;font-weight:650;margin:.2rem 0 0}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.6rem;border-bottom:1px solid #d5dfd5}footer{font-size:.9rem;color:#45584b}@media print{body{background:#fff;padding:0}section{break-inside:avoid}}</style></head>
<body><main><h1>Field visit summary</h1><p>${html(report.scope)} · ${html(report.period)} · Prepared ${html(report.asOf)}</p>
<section aria-label="Aggregate visit counts"><h2>Recorded support</h2><dl>
<div><dt>Current assigned participants</dt><dd>${report.counts.assignedParticipants}</dd></div>
<div><dt>Assigned participants visited</dt><dd>${report.counts.participantsVisited}</dd></div>
<div><dt>No recorded visit in period</dt><dd>${report.counts.participantsWithoutVisit}</dd></div>
<div><dt>Saved visits</dt><dd>${report.counts.visits}</dd></div>
<div><dt>Open follow-up actions</dt><dd>${report.counts.openActions}</dd></div>
<div><dt>Due or overdue actions</dt><dd>${report.counts.dueOrOverdueActions}</dd></div>
<div><dt>Completed actions</dt><dd>${report.counts.completedActions}</dd></div></dl></section>
<section><h2>Recorded focus areas</h2><table><thead><tr><th scope="col">Focus</th><th scope="col">Visits</th></tr></thead><tbody>${focus}</tbody></table>
<p>One visit can include several focus areas. Focus totals are not unique visit totals.</p></section>
<footer><p>The figures come from saved visits in this organisation. Participant counts use current assignments. Visit counts cover the selected period. Follow-up status is current on the date shown. Other support may be unrecorded. These counts do not measure outcomes.</p></footer>
</main></body></html>`;
}

/** Build an aggregate report from the same live, consent-scoped workspace used by /api/field-teams. */
export async function visitReport(
  store: ConnectorStorage,
  c: Context,
  options: VisitReportOptions,
) {
  if (!options || (options.format !== 'summary' && options.format !== 'html')) fail('Choose summary or html format.');
  const from = options.from ?? '';
  const through = options.through ?? '';
  if ((from && !date(from)) || (through && !date(through)) || (from && through && from > through))
    fail('Choose a valid visit date range.');

  // Keep the team, role and visit counts on the same snapshot if a worker
  // is reassigned while the assistant prepares the report.
  return store.db.runTransaction(tx => readVisits(store, c, tx, from, through, options.format), { readOnly: true });
}

async function readVisits(store: ConnectorStorage, c: Context, tx: Transaction, from: string, through: string, format: VisitReportOptions['format']) {
  const orgId = c.profile.org_id;
  const role = c.profile.role;
  if (!validFieldId(orgId) || c.grant.orgId !== orgId) fail('Your organisation has not linked a field team.', 403);
  const [profile, permissionSnapshot] = await tx.getAll(
    store.db.collection('profiles').doc(c.grant.uid), store.db.collection('org_permissions').doc(c.grant.uid));
  const permissions = (permissionSnapshot.data() ?? null) as MelPermission | null;
  const manager = (role === 'ngo' || role === 'admin') && melCan(role, permissions, 'people');
  if (role !== 'mentor' && !manager) fail('A current mentor assignment or organisation people permission is required.', 403);
  if (profile.data()?.role !== role || profile.data()?.org_id !== orgId)
    fail('Your organisation role changed. Reconnect before creating a report.', 403);

  const teamsCollection = store.db.collection('field_teams').doc(orgId).collection('mentors');
  let teamDocs;
  if (manager) {
    const snapshot = await tx.get(teamsCollection.limit(MAX_TEAMS + 1));
    if (snapshot.size > MAX_TEAMS) fail('This field programme is too large for one complete report.', 422);
    teamDocs = snapshot.docs;
  } else {
    const snapshot = await tx.get(teamsCollection.doc(c.grant.uid));
    if (!snapshot.exists) fail('No current field team is assigned to this mentor.', 403);
    teamDocs = [snapshot];
  }

  const teams: FieldTeam[] = teamDocs.map(doc => {
    const data = doc.data();
    if (!data) fail('A field team changed while the report was being prepared.', 409);
    return { ...data, mentorId: doc.id } as FieldTeam;
  });
  if (teams.some(team => !validFieldTeam(team)))
    fail('A field team changed or is incomplete. Refresh the authorised workspace.', 409);

  const memberIds = [...new Set(teams.flatMap(team => [team.mentorId, ...team.farmerIds]))];
  if (memberIds.length > MAX_PEOPLE) fail('This team is too large for a complete report.', 422);
  let peopleDocs;
  if (manager) {
    const snapshot = await tx.get(store.db.collection('profiles').where('org_id', '==', orgId).limit(MAX_PEOPLE + 1));
    if (snapshot.size > MAX_PEOPLE) fail('This organisation directory is too large for one complete report.', 422);
    peopleDocs = snapshot.docs;
  } else {
    peopleDocs = await tx.getAll(store.db.collection('profiles').doc(c.grant.uid), ...memberIds.filter(id=>id!==c.grant.uid).map(id => store.db.collection('profiles').doc(id)));
  }
  const peopleById = new Map<string, FieldMember>();
  for (const doc of peopleDocs) {
    if (!doc.exists || doc.data()?.org_id !== orgId) continue;
    const profile = doc.data()!;
    peopleById.set(doc.id, { id: doc.id, name: profile.full_name ?? 'Unnamed member', role: profile.role });
  }
  for (const team of teams) {
    if (peopleById.get(team.mentorId)?.role !== 'mentor'
      || team.farmerIds.some(id => !['farmer', 'student'].includes(peopleById.get(id)?.role ?? '')))
      fail('A field team contains a former or unlinked member. Refresh the assignments before reporting.', 409);
  }

  const visitCollection = store.db.collection('field_team_visits').where('orgId', '==', orgId);
  const visitQuery = role === 'mentor' ? visitCollection.where('mentorId', '==', c.grant.uid) : visitCollection;
  const visitSnapshot = await tx.get(visitQuery.limit(MAX_VISITS + 1));
  if (visitSnapshot.size > MAX_VISITS) fail('This visit history is incomplete here. Review the full history in the app.', 422);
  const today = southAfricanTodayISODate();
  const visits: FieldVisit[] = visitSnapshot.docs.map(doc => {
    const saved = doc.data();
    if (saved.orgId !== orgId) fail('A visit belongs to another organisation.', 403);
    // Visit photos live in a separate collection. Never load image data for an aggregate.
    const visit = { ...saved, id: doc.id, photos: undefined } as FieldVisit;
    if (!validFieldVisit(visit, today)) fail('A saved visit is invalid or dated in the future. Review the field record.', 409);
    return visit;
  });

  const workspace: FieldWorkspace = projectFieldWorkspace({
    people: [...peopleById.values()], teams, visits, canManage: manager, selfId: c.grant.uid, sample: false,
  }, c.grant.uid, manager);
  const summary = summariseFieldWork(workspace, from, through, '', today);
  const report = {
    status: 'draft',
    scope: manager ? 'Current linked organisation teams' : 'Current assigned mentor team',
    period: from || through ? `${from || 'first recorded visit'} to ${through || 'latest recorded visit'}` : 'All saved visit dates',
    asOf: today,
    source: 'Current assigned teams and saved field visit records in this authorised organisation workspace.',
    counts: {
      assignedParticipants: summary.assigned.length,
      participantsVisited: summary.visited,
      participantsWithoutVisit: summary.unvisited,
      visits: summary.visits.length,
      openActions: summary.open.length,
      dueOrOverdueActions: summary.due.length,
      completedActions: summary.completed.length,
    },
    focus: summary.focus.map(row => ({ focus: row.label, visits: row.value })),
    limitations: [
      'Participant totals use current assignments. Visit counts use the selected period.',
      'Action status is current as of the prepared date, not reconstructed for a historical period.',
      'One visit can include several focus areas. Count each visit once.',
      'Other support may be unrecorded. These delivery counts do not establish outcomes or impact.',
    ],
  };
  if (format === 'summary') return report;
  return {
    status: 'draft',
    filename: `imbewufield-field-visit-summary-${from || 'all'}-${through || today}.html`,
    mimeType: 'text/html;charset=utf-8',
    html: renderHtml(report),
  };
}

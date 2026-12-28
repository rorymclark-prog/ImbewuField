import { z } from 'zod';
import type { Transaction } from 'firebase-admin/firestore';
import {
  analyseAssessment, compareAssessmentMeasures, compatibleMelStages, melCan, MEL_STAGES,
  type MelAssessment, type MelPermission, type MelResponse,
} from '../../../lib/mel';
import { MEL_TEMPLATES } from '../../../lib/mel-templates';
import { fail } from './policy';
import type { ConnectorStorage, Context } from './storage';

// Match the ID and list limits of the app's assessments route.
const idPattern = /^[\w-]{1,128}$/;
const id = z.string().regex(idPattern);
const assessmentLimit = 200;
const participantLimit = 250;
export const assessmentSummaryInput = {
  organizationId: id.optional(),
  assessmentId: id.optional(),
  compareId: id.optional(),
  publishedOnly: z.boolean().optional(),
};
const input = z.object(assessmentSummaryInput).strict();
type AssessmentSummaryInput = z.infer<typeof input>;

function assessmentRef(assessment: MelAssessment) {
  const { id, title, project, stage, version, due, state, published } = assessment;
  return { id, title, project, stage, version, due, state, published };
}

function validateAssessment(assessment: MelAssessment) {
  if (!MEL_STAGES.includes(assessment.stage) || assessment.version !== MEL_TEMPLATES[assessment.stage].version ||
      !Array.isArray(assessment.participantIds) || assessment.participantIds.length > participantLimit ||
      !assessment.participantIds.every(participantId => typeof participantId === 'string' && idPattern.test(participantId)))
    fail('Check this assessment’s version and participant list in the app before reporting.', 422);
}

/** Read role, current sharing and withdrawn responses from one consistent snapshot. */
export async function assessmentSummary(store: ConnectorStorage, c: Context, value: AssessmentSummaryInput) {
  const parsed = input.safeParse(value);
  if (!parsed.success) fail('Choose a valid organisation and assessment.');
  const options = parsed.data;
  if (options.compareId && !options.assessmentId) fail('Choose both assessments before comparing.');
  return store.db.runTransaction(tx => readSummary(store, c, tx, options), { readOnly: true });
}

async function readSummary(store: ConnectorStorage, c: Context, tx: Transaction, options: AssessmentSummaryInput) {
  const db = store.db;
  const [profile, permissions, connection] = await tx.getAll(db.collection('profiles').doc(c.grant.uid),
    db.collection('org_permissions').doc(c.grant.uid), store.ref('grants',c.grantId));
  const consent = connection.data();
  if (!consent || consent.revoked || !(consent.expiresAt>Date.now()) || consent.uid!==c.grant.uid ||
    consent.orgId!==c.grant.orgId || !consent.scopes?.includes('field:assessments') ||
    !c.grant.scopes.includes('field:assessments')) fail('Assessment access is no longer available.',403);
  const current = profile.data();
  const role = current?.role;
  const homeOrg = current?.org_id ?? null;
  if (role !== c.profile.role || homeOrg !== c.grant.orgId) fail('Your organisation role changed. Reconnect before creating a report.', 403);
  const orgId = options.organizationId ?? homeOrg;
  if (typeof orgId !== 'string' || !idPattern.test(orgId)) fail('Choose an organisation to review.', 403);

  const funder = role === 'funder';
  if (funder) {
    if (typeof homeOrg !== 'string' || !idPattern.test(homeOrg)) fail('Your funder organisation is not configured.', 403);
    const [grant, controls] = await tx.getAll(db.collection('grants').doc(`${homeOrg}_${orgId}`),
      db.collection('organization_controls').doc(orgId));
    if (!(orgId === homeOrg || (grant.exists && grant.data()?.funder_org_id===homeOrg && grant.data()?.ngo_org_id===orgId)) || controls.data()?.funderAccess === false)
      fail('This organisation has not shared assessment summaries with you.', 403);
  } else if ((role !== 'admin' && orgId !== homeOrg) || melCan(role, (permissions.data() ?? null) as MelPermission | null, 'analyse')!==true) {
    fail('Assessment analysis is restricted to authorised organisation staff.', 403);
  }

  const publishedOnly = funder || options.publishedOnly === true;
  const assessments = db.collection('mel_assessments');
  const scoped = assessments.where('orgId', '==', orgId);
  const list = async () => {
    const query = publishedOnly ? scoped.where('published', '==', true) : scoped;
    const snapshot = await tx.get(query.select('orgId', 'title', 'project', 'stage', 'version',
      'state', 'published', 'due', ...(options.assessmentId ? ['participantIds'] : [])).limit(assessmentLimit + 1));
    if (snapshot.size > assessmentLimit) fail('This organisation exceeds the assessment reporting limit. Open the assessments workspace.', 422);
    return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as MelAssessment)
      .filter(row => !publishedOnly || (row.published === true && row.state === 'closed'));
  };
  if (!options.assessmentId) return { organizationId: orgId, publishedOnly, assessments: (await list()).map(assessmentRef) };

  const published = publishedOnly ? await list() : null;
  const load = async (target: string) => {
    const ref = assessments.doc(target);
    const row = published
      ? published.find(record => record.id === target)
      : (await tx.get(ref)).data() as MelAssessment | undefined;
    if (!row || row.orgId !== orgId) fail('Assessment unavailable in this organisation view.', 403);
    const assessment = { ...row, id: ref.id };
    validateAssessment(assessment);
    return assessment;
  };
  const assessment = await load(options.assessmentId);
  const earlier = options.compareId ? await load(options.compareId) : null;
  if (earlier && (!compatibleMelStages(earlier.stage, assessment.stage) || earlier.project !== assessment.project || earlier.version !== assessment.version))
    fail('Compare matching stages and instrument versions from the same project.');

  const responses = async (a: MelAssessment) => {
    const measurableAnswers = MEL_TEMPLATES[a.stage].questions
      .filter(question => question.kind !== 'text' && (!publishedOnly || !question.private))
      .map(question => `answers.${question.id}`);
    const query = assessments.doc(a.id).collection('responses').where('consent', '==', true)
      .select('assessmentId', 'orgId', 'version', 'participantId', 'consent', 'submittedAt', ...measurableAnswers)
      .limit(participantLimit + 1);
    const snapshot = await tx.get(query);
    if (snapshot.size > participantLimit) fail('This assessment exceeds the response reporting limit.', 422);
    return snapshot.docs.map(doc => ({ answers: {}, ...doc.data() }) as MelResponse);
  };
  const [rows, earlierRows] = await Promise.all([responses(assessment), earlier ? responses(earlier) : []]);
  return projectAssessmentSummary(assessment, rows, publishedOnly, earlier ? { assessment: earlier, rows: earlierRows } : undefined);
}

/** Project only assessment metadata and shared aggregate measures. */
export function projectAssessmentSummary(
  assessment: MelAssessment,
  rows: readonly MelResponse[],
  publishedOnly: boolean,
  earlier?: { assessment: MelAssessment; rows: readonly MelResponse[] },
) {
  const template = MEL_TEMPLATES[assessment.stage];
  return {
    organizationId: assessment.orgId, publishedOnly, assessment: assessmentRef(assessment),
    ...analyseAssessment(assessment, template, rows, publishedOnly),
    ...(earlier ? { comparison: {
      earlier: assessmentRef(earlier.assessment),
      metrics: compareAssessmentMeasures(earlier.assessment, assessment, MEL_TEMPLATES[earlier.assessment.stage],
        template, earlier.rows, rows, publishedOnly),
    } } : {}),
    basis: 'Current consented assessment responses. Repeated submissions count once. Self-reported measures do not establish impact.',
  };
}

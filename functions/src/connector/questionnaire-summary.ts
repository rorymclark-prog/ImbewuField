import { FieldPath, type Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { melCan } from '../../../lib/mel';
import type { Tool } from './authoring';
import { fail } from './policy';
import type { ConnectorStorage, Context } from './storage';

const scope = 'field:questionnaires';
const idPattern = /^[A-Za-z0-9._-]{1,160}$/;
const id = z.string().regex(idPattern).refine(value => !['.', '..', '__proto__', 'constructor', 'prototype'].includes(value));
const input = {
  questionnaireId: id.optional().describe('Read one exact questionnaire ID returned by this tool.'),
  after: id.optional().describe('Use nextAfter from the previous page when listing questionnaires.'),
  limit: z.number().int().min(1).max(25).optional().describe('Number of questionnaires per list page. Default 10.'),
};
type Options = { questionnaireId?: string; after?: string; limit?: number };
const title = z.string().min(1).max(240).refine(value => value.trim().length > 0);
const metadata = z.object({ org_id: z.string(), title, title_zu: z.string().max(240).nullish() });

export function registerQuestionnaireSummary(tool: Tool, store: ConnectorStorage) {
  tool('get_organisation_questionnaire_summary',
    'Read questionnaire titles and submission-document counts for the connected staff member’s own organisation. This is separate from site surveys and programme assessments. No questions, answers, participant identities or creator records. Funders cannot use this action.',
    scope, input, false, (options: Options, c) => {
      if (options.questionnaireId && (options.after || options.limit !== undefined)) fail('Choose one questionnaire or list a page.');
      return store.db.runTransaction(tx => readSummary(store, c, tx, options), { readOnly: true });
    });
}

async function readSummary(store: ConnectorStorage, c: Context, tx: Transaction, options: Options) {
  const { uid, orgId } = c.grant;
  if (!orgId || !idPattern.test(orgId)) fail('A linked organisation is required for questionnaire summaries.', 403);
  const db = store.db;
  const [profile, permission, connection] = await tx.getAll(db.doc(`profiles/${uid}`), db.doc(`org_permissions/${uid}`),
    store.ref('grants', c.grantId));
  const grant = connection.data();
  const role = profile.data()?.role;
  const analysis = permission.data();
  // Match surveyAnalyst in the app's Firestore rules. An explicitly invalid
  // analyse value cannot fall through to the NGO default. Keep admin reads
  // within the connected organisation too.
  const canAnalyse = (role === 'ngo' || role === 'mentor') &&
    (analysis && Object.hasOwn(analysis, 'analyse') ? analysis.analyse === true : melCan(role, null, 'analyse'));
  if (!grant || grant.revoked || !(grant.expiresAt > Date.now()) || grant.uid !== uid || grant.orgId !== orgId ||
    !Array.isArray(grant.scopes) || !grant.scopes.includes(scope) || !c.grant.scopes.includes(scope) ||
    profile.data()?.org_id !== orgId || role !== c.profile.role || (role !== 'admin' && !canAnalyse)) {
    fail('Questionnaire counts require current same-organisation analyst access.', 403);
  }

  const collection = db.collection('surveys');
  const base = collection.where('org_id', '==', orgId);
  const limit = options.limit ?? 10;
  const { questionnaireId, after } = options;
  const ordered = base.orderBy(FieldPath.documentId());
  const query = questionnaireId ? base.where(FieldPath.documentId(), '==', questionnaireId).limit(1)
    : (after ? ordered.startAfter(after) : ordered).limit(limit + 1);
  const snapshot = await tx.get(query.select('org_id', 'title', 'title_zu'));
  if (questionnaireId && snapshot.empty) fail('Questionnaire unavailable in this organisation.', 404);

  const page = snapshot.docs.slice(0, limit);
  const questionnaires = await Promise.all(page.map(async doc => {
    const parsed = metadata.safeParse(doc.data());
    if (!parsed.success || parsed.data.org_id !== orgId) fail('Review incomplete questionnaire data in the Surveys workspace.', 422);
    // Same predicates as the badge in the app. Firestore returns just the
    // count, so respondent IDs and free-text answers are never loaded.
    const count = await tx.get(db.collection('survey_responses').where('survey_id', '==', doc.id)
      .where('org_id', '==', orgId).count());
    const submissions = count.data().count;
    if (!Number.isSafeInteger(submissions) || submissions < 0) fail('The questionnaire count is unavailable.', 503);
    const titleZu = parsed.data.title_zu;
    return { questionnaireId: doc.id, title: parsed.data.title, titleZu: titleZu?.trim() ? titleZu : null, submissionCount: submissions };
  }));
  return {
    questionnaires,
    nextAfter: snapshot.size > page.length ? page[page.length - 1].id : null,
    basis: 'Current submission documents carrying this organisation and questionnaire ID. Repeat submissions can be counted separately. Unscoped legacy documents are excluded.',
  };
}

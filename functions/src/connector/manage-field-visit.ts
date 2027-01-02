import { timingSafeEqual } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { fieldOperationReceipt, readFieldReceipt, writeFieldReceipt } from '../../../lib/field-operation-receipt';
import { canReadFieldVisit, southAfricanTodayISODate, summariseFieldWork, validFieldId, validFieldVisit, type FieldVisit } from '../../../lib/field-teams';
import type { Tool } from './authoring';
import { assignedLearners } from './assigned-learners';
import { fail, hash } from './policy';
import { fieldVisitParticipantRef, proof, reviewDurationMs, reviewPattern, timestampKey, visitSchema } from './record-field-visit';
import type { ConnectorStorage, Context } from './storage';

const MAX_VISITS = 2000;
// Growers were never told their name or a mentor's notes could reach an AI
// company. These values stay on the server: a result may say that text exists,
// never what it says. Every other visit field is a date or a fixed choice.
const PRIVATE_TEXT = new Set(['notes', 'supportRequested', 'observations', 'agreedAction', 'responsiblePerson', 'practicalSkill', 'actionOutcome']);

const visitId = z.string().regex(/^[\w-]{1,128}$/);
const listInput = {
  status: z.enum(['all', 'open', 'overdue', 'completed']).default('all').describe('open includes overdue actions.'),
  from: z.iso.date().optional().describe('Earliest visit date, inclusive.'),
  through: z.iso.date().optional().describe('Latest visit date, inclusive.'),
  limit: z.number().int().min(1).max(50).default(25),
  after: visitId.optional().describe('nextCursor from the previous page, with the same filters.'),
};
const listing = z.object(listInput).strict();

const changesSchema = visitSchema.partial();
const updateInput = {
  visitId: visitId.describe('Exact visitId returned by list_field_visits.'),
  retryKey: z.string().regex(/^[A-Za-z0-9_-]{20,80}$/).describe('Stable random operation key. Reuse it for the same change, including retries.'),
  changes: changesSchema.describe('Only the fields to replace. To close an action give actionCompletedOn and actionOutcome.'),
};
const update = z.object(updateInput).strict();
type UpdateInput = z.infer<typeof update>;
const saveInput = {
  ...updateInput,
  confirmed: z.literal(true).describe('Set true only when the user explicitly asks to save this reviewed change.'),
  reviewToken: z.string().regex(reviewPattern).describe('Exact, short-lived token returned by prepare_visit_update.'),
};
const saving = z.object(saveInput).strict();

function followUp(visit: FieldVisit, today: string) {
  // Same definitions as the app's worklist in summariseFieldWork.
  const status = visit.actionCompletedOn ? 'completed' : !visit.agreedAction?.trim() ? 'none'
    : !visit.followUpDate ? 'open-no-date' : visit.followUpDate < today ? 'overdue'
      : visit.followUpDate === today ? 'due-today' : 'open';
  return { status, dueOn: visit.followUpDate || null, completedOn: visit.actionCompletedOn || null };
}

async function listVisits(store: ConnectorStorage, context: Context, tx: Transaction, input: z.infer<typeof listing>) {
  const { status, from = '', through = '', limit, after } = input;
  if (from && through && from > through) fail('Choose a valid visit date range.');
  const { uid, orgId } = context.grant;
  const { assigned } = await assignedLearners(store, context, tx, 'field:visit-list');
  const saved = await tx.get(store.db.collection('field_team_visits').where('orgId', '==', orgId).where('mentorId', '==', uid).limit(MAX_VISITS + 1));
  if (saved.size > MAX_VISITS) fail('This visit history is too long to list here. Use the app.', 422);

  const today = southAfricanTodayISODate();
  const ids = new Set(assigned.map(person => person.id));
  const readable = saved.docs.map(doc => ({ ...doc.data(), id: doc.id }) as FieldVisit)
    .filter(visit => canReadFieldVisit(visit, uid, false, ids));
  const visits = readable.filter(visit => validFieldVisit(visit, today));
  const work = summariseFieldWork({ people: [], visits, canManage: false, selfId: uid, sample: false,
    teams: [{ mentorId: uid, location: '', guidance: '', updatedAt: '', farmerIds: [...ids] }] }, from, through, '', today);
  const overdue = work.due.filter(visit => visit.followUpDate! < today);
  const rows = { all: work.visits, open: work.open, overdue, completed: work.completed }[status];
  const start = after ? rows.findIndex(visit => visit.id === after) + 1 : 0;
  if (after && !start) fail('The visit list changed. Start again from the first page.', 409);
  const page = rows.slice(start, start + limit);

  const refs = new Map(assigned.map(person => {
    const name = person.data()?.full_name;
    return [person.id, typeof name === 'string' ? fieldVisitParticipantRef(context, person.id, name) : null];
  }));
  return {
    asOf: today,
    counts: { visits: work.visits.length, openActions: work.open.length, overdueActions: overdue.length, completedActions: work.completed.length },
    visits: page.map(visit => ({
      visitId: visit.id, participantRef: refs.get(visit.farmerId) ?? null, date: visit.date,
      focus: visit.focus ?? [], skillResult: visit.skillResult ?? 'not-assessed', followUp: followUp(visit, today),
    })),
    nextCursor: start + limit < rows.length ? page[page.length - 1].id : null,
    needsReviewInApp: readable.length - visits.length,
    privacy: 'Names, notes, agreed actions and locations are withheld. The mentor can read them in the app at /mentor.',
  };
}

async function reviewUpdate(store: ConnectorStorage, context: Context, tx: Transaction, input: UpdateInput, reviewToken?: string) {
  const { uid } = context.grant;
  const { assigned, grant, profile, team } = await assignedLearners(store, context, tx, 'field:visit-edit');
  const orgId = context.grant.orgId!;
  const ref = store.db.collection('field_team_visits').doc(input.visitId);
  const snapshot = await tx.get(ref);
  const saved = { ...snapshot.data(), id: ref.id } as FieldVisit & { orgId?: string };
  const farmer = assigned.find(person => person.id === saved.farmerId);
  // One answer for missing, foreign and unassigned visits, so an id cannot be probed.
  if (!validFieldId(input.visitId) || !snapshot.exists || saved.orgId !== orgId || !farmer
      || !canReadFieldVisit(saved, uid, false, new Set([farmer.id])))
    fail('That visit is unavailable on this connection.', 403);

  const changes = Object.fromEntries(Object.entries(input.changes).filter(([, value]) => value !== undefined)
    .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]).sort(([a], [b]) => String(a).localeCompare(String(b)))) as Partial<FieldVisit>;
  if (!Object.keys(changes).length) fail('Choose at least one field to change.');

  const reviewProof = (expires: string, stamp: string) => proof(context, 'field-visit-update-v1', [expires, stamp, ref.id, input.retryKey, changes]);
  const claim = reviewToken?.split('.');
  if (claim && !timingSafeEqual(Buffer.from(claim[2], 'hex'), Buffer.from(reviewProof(claim[0], claim[1]), 'hex')))
    fail('This change differs from the preview or belongs to another connection.', 409);
  const receipt = fieldOperationReceipt(store.db, uid, orgId, 'visit-update', {
    action: 'visit-update', id: ref.id, changes, clientOperationId: input.retryKey,
  });
  const prior = await readFieldReceipt(tx, receipt);
  if (prior) return { status: 'already-updated', visitId: ref.id, updatedAt: prior.updatedAt };

  const instant = new Date();
  const today = southAfricanTodayISODate(instant);
  const next = { ...saved, ...changes };
  if (!validFieldVisit(next, today))
    fail('Check the change. A visit needs notes or observations. A follow-up needs an agreed action and a date on or after the visit. Closing an action needs a completion date, not in the future, and an outcome.');
  // Any edit made in the app after the preview changes this stamp, so a stale
  // review can never overwrite newer notes.
  const revision = hash(JSON.stringify([grant, profile, team, farmer, snapshot].map(doc => timestampKey(doc.updateTime))));
  if (!claim) {
    const expires = String(instant.getTime() + reviewDurationMs);
    const before = saved as unknown as Record<string, unknown>;
    return {
      status: 'preview', visitId: ref.id, date: saved.date,
      changes: Object.entries(changes).map(([field, to]) => PRIVATE_TEXT.has(field)
        ? { field, to, replacesSavedText: Boolean(String(before[field] ?? '').trim()) }
        : { field, from: before[field] ?? null, to }),
      followUp: { before: followUp(saved, today), after: followUp(next, today) },
      warning: 'replacesSavedText means existing wording will be lost. It is not shown here. Check it in the app first.',
      reviewToken: `${expires}.${revision}.${reviewProof(expires, revision)}`, expiresAt: new Date(Number(expires)).toISOString(),
    };
  }
  if (Number(claim[0]) <= instant.getTime() || claim[1] !== revision)
    fail('This preview expired or the visit or assignment changed. Prepare the change again.', 409);
  const updatedAt = instant.toISOString();
  // Only the reviewed fields: photos, location and original notes stay as saved.
  tx.update(ref, { ...changes, updatedAt });
  writeFieldReceipt(tx, receipt, updatedAt);
  return { status: 'updated', visitId: ref.id, updatedAt, followUp: followUp(next, today) };
}

export function registerFieldVisitManagement(tool: Tool, store: ConnectorStorage) {
  tool('list_field_visits', 'List the mentor’s own saved visits to currently assigned growers, with open, overdue and completed follow-ups. Returns dates, focus areas and private references. No names, notes or action wording.',
    'field:visit-list', listInput, false, async (input, context) => store.db.runTransaction(
      tx => listVisits(store, context, tx, listing.parse(input)), { readOnly: true }));
  tool('prepare_visit_update', 'Preview a correction to one of the mentor’s own visits, or close its follow-up action, using only details supplied by the user. Saves nothing and never returns the existing wording.',
    'field:visit-edit', updateInput, false, async (input, context) => store.db.runTransaction(
      tx => reviewUpdate(store, context, tx, update.parse(input)), { readOnly: true }));
  tool('update_field_visit', 'Save the exact reviewed correction or completed action after the mentor explicitly asks to save it. Reuse the same retry key and review token when retrying.',
    'field:visit-edit', saveInput, true, async (input, context) => {
      const { reviewToken, confirmed: _confirmed, ...body } = saving.parse(input);
      return store.db.runTransaction(tx => reviewUpdate(store, context, tx, body, reviewToken));
    });
}

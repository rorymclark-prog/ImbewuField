import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { fieldOperationReceipt, readFieldReceipt, writeFieldReceipt } from '../../../lib/field-operation-receipt';
import { FIELD_FOCUS, fieldVisitDocumentId, southAfricanTodayISODate, validFieldVisit, type FieldFocus } from '../../../lib/field-teams';
import type { Tool } from './authoring';
import { assignedLearners } from './assigned-learners';
import { fail, hash } from './policy';
import type { ConnectorStorage, Context } from './storage';

export const reviewDurationMs = 10 * 60 * 1000;
export const reviewPattern = /^\d{13}\.[a-f0-9]{64}\.[a-f0-9]{64}$/;
const refPattern = /^[a-f0-9]{64}$/;
const optional = (maximum: number) => z.string().max(maximum).optional();
export const visitSchema = z.object({
  date: z.iso.date(),
  notes: optional(4000),
  supportRequested: optional(2000),
  observations: optional(4000),
  agreedAction: optional(2000),
  responsiblePerson: optional(120),
  followUpDate: z.union([z.iso.date(), z.literal('')]).optional(),
  focus: z.array(z.enum(Object.keys(FIELD_FOCUS) as [FieldFocus, ...FieldFocus[]])).max(Object.keys(FIELD_FOCUS).length).optional(),
  practicalSkill: optional(240),
  skillResult: z.enum(['not-assessed', 'demonstrated', 'needs-support']).optional(),
  actionCompletedOn: z.union([z.iso.date(), z.literal('')]).optional(),
  actionOutcome: optional(2000),
}).strict();
const visitInput = {
  participantRef: z.string().regex(refPattern).describe('Exact participant reference returned by find_visit_participant.'),
  retryKey: z.string().regex(/^[A-Za-z0-9_-]{20,80}$/).describe('Stable random operation key. Reuse it for the same visit, including retries.'),
  visit: visitSchema,
};
const preparation = z.object(visitInput).strict();
type VisitInput = z.infer<typeof preparation>;
const reviewInput = {
  ...visitInput,
  confirmed: z.literal(true).describe('Set true only when the user explicitly asks to save this reviewed visit.'),
  reviewToken: z.string().regex(reviewPattern).describe('Exact, short-lived token returned by prepare_field_visit.'),
};
const reviewed = z.object(reviewInput).strict();

export function proof(context: Context, purpose: string, values: readonly unknown[]) {
  // OAuth grant IDs are random secrets; hosts only receive the hash and bearer token.
  return createHmac('sha256', Buffer.from(context.grantId, 'base64url'))
    .update(JSON.stringify([purpose, context.grant.uid, context.grant.orgId, ...values])).digest('hex');
}

export function fieldVisitParticipantRef(context: Context, participantId: string, fullName: string) {
  return proof(context, 'field-visit-participant-v1', [participantId, fullName]);
}

function visitFields(visit: VisitInput['visit']) {
  return {
    date: visit.date,
    notes: visit.notes?.trim() ?? '',
    supportRequested: visit.supportRequested?.trim() ?? '',
    observations: visit.observations?.trim() ?? '',
    agreedAction: visit.agreedAction?.trim() ?? '',
    responsiblePerson: visit.responsiblePerson?.trim() ?? '',
    followUpDate: visit.followUpDate ?? '',
    focus: visit.focus ?? [],
    practicalSkill: visit.practicalSkill?.trim() ?? '',
    skillResult: visit.skillResult ?? 'not-assessed',
    actionCompletedOn: visit.actionCompletedOn ?? '',
    actionOutcome: visit.actionOutcome?.trim() ?? '',
  };
}

export function timestampKey(value: { seconds: number; nanoseconds: number } | undefined) {
  return value ? `${value.seconds}:${value.nanoseconds}` : null;
}

async function assignedParticipant(store: ConnectorStorage, context: Context, tx: Transaction, participantRef: string) {
  const { assigned, grant, profile, team } = await assignedLearners(store, context, tx, 'field:visit-write');
  const farmer = assigned.find(participant => {
    const name = participant.data()?.full_name;
    return typeof name === 'string' && fieldVisitParticipantRef(context, participant.id, name) === participantRef;
  });
  if (!farmer) fail('That participant is unavailable on this connection.', 403);
  const revision = hash(JSON.stringify([grant, profile, team, farmer].map(snapshot => timestampKey(snapshot.updateTime))));
  return { uid: context.grant.uid, orgId: context.grant.orgId!, farmerId: farmer.id, revision };
}

async function reviewVisit(store: ConnectorStorage, context: Context, tx: Transaction, input: VisitInput,
  approval?: { reviewToken: string }) {
  const { uid, orgId, farmerId, revision } = await assignedParticipant(store, context, tx, input.participantRef);
  const fields = visitFields(input.visit);
  const instant = new Date();
  const visitId = `assistant-${hash(JSON.stringify([orgId, input.retryKey])).slice(0, 40)}`;
  const id = fieldVisitDocumentId(uid, visitId);
  const next = { orgId, mentorId: uid, farmerId, ...fields, originalNotes: '', location: '',
    latitude: null, longitude: null, photoCount: 0, updatedAt: instant.toISOString() };
  if (!validFieldVisit({ ...next, id: visitId }, southAfricanTodayISODate(instant)))
    fail('Check the visit date, observations, practical skill and follow-up details.');

  const reviewProof = (expires: string, stamp: string) => proof(context, 'field-visit-review-v1',
    [expires, stamp, input.participantRef, farmerId, input.retryKey, fields]);
  const claim = approval?.reviewToken.split('.');
  if (claim) {
    const [expires, stamp, signature] = claim;
    if (!timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(reviewProof(expires, stamp), 'hex')))
      fail('This visit differs from the preview or belongs to another connection.', 409);
  }
  const receipt = fieldOperationReceipt(store.db, uid, orgId, 'visit', {
    action: 'visit', id, farmerId, ...fields, clientOperationId: input.retryKey,
  });
  const ref = store.db.collection('field_team_visits').doc(id);
  const [prior, existing] = await Promise.all([readFieldReceipt(tx, receipt), tx.get(ref)]);
  if (prior && existing.exists && existing.data()?.mentorId === uid && existing.data()?.orgId === orgId && existing.data()?.farmerId === farmerId)
    return { status: 'already-recorded', visitId: id, recordedAt: prior.updatedAt };
  if (prior || existing.exists) fail('This operation already has a visit record. It cannot replace a visit.', 409);

  if (!claim) {
    const expires = String(instant.getTime() + reviewDurationMs);
    return { status: 'preview', participantRef: input.participantRef, visit: fields,
      reviewToken: `${expires}.${revision}.${reviewProof(expires, revision)}`, expiresAt: new Date(Number(expires)).toISOString() };
  }
  if (Number(claim[0]) <= instant.getTime() || claim[1] !== revision)
    fail('This preview expired or the assignment changed. Prepare the visit again.', 409);
  tx.create(ref, next);
  writeFieldReceipt(tx, receipt, next.updatedAt);
  return { status: 'recorded', visitId: id, recordedAt: next.updatedAt };
}

export function registerFieldVisitWrite(tool: Tool, store: ConnectorStorage) {
  tool('prepare_field_visit', 'Preview one new visit for an assigned participant using only details supplied by the user. Creates no record.',
    'field:visit-write', visitInput, false, async (input, context) => store.db.runTransaction(
      tx => reviewVisit(store, context, tx, preparation.parse(input)), { readOnly: true }));
  tool('record_field_visit', 'Save the exact reviewed visit as a new record after the mentor explicitly asks to save it. Reuse the same retry key and review token when retrying.',
    'field:visit-write', reviewInput, true, async (input, context) => {
      const { reviewToken, confirmed: _confirmed, ...body } = reviewed.parse(input);
      return store.db.runTransaction(tx => reviewVisit(store, context, tx, body, { reviewToken }));
    });
}

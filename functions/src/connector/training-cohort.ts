import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { assignmentDocId, summariseAssignments, type AssignmentSummary, type CourseAssignment } from '../../../lib/course-assignments';
import { completedModuleIds, DEFAULT_TRACK, enrollmentDocId, STATUS_LABEL, summariseCohort, type CourseEnrollment } from '../../../lib/course-enrollment';
import { COURSE_MODULES } from '../../../lib/course-modules';
import { southAfricanTodayISODate, validFieldId } from '../../../lib/field-teams';
import { programmeCapabilities, type MelPermission } from '../../../lib/mel';
import { trainingTotals } from '../../../lib/programme-totals';
import type { Tool } from './authoring';
import { assignedLearners } from './assigned-learners';
import { fail } from './policy';
import type { ConnectorStorage, Context } from './storage';

const sessionsLimit = 500;
const inLimit = 30;
const modules = COURSE_MODULES.map(module => module.id);
const syllabus = new Set(modules);
const date = z.iso.date();
type CourseProgress = Parameters<typeof completedModuleIds>[0][number] & { profile_id: string };
const emptyAssignments: AssignmentSummary = { total: 0, done: 0, overdue: 0, dueSoon: 0, open: 0 };

async function trainingCohort(store: ConnectorStorage, context: Context) {
  const { uid, orgId } = context.grant;
  if (context.profile.role !== 'mentor' || !validFieldId(orgId)) fail('An organisation-linked mentor is required.', 403);
  if (!context.grant.scopes.includes('field:cohort')) fail('Allow cohort summaries for this connection.', 403);
  return store.db.runTransaction(tx => readCohort(store, context, tx, uid, orgId), { readOnly: true });
}

async function readCohort(store: ConnectorStorage, context: Context, tx: Transaction, uid: string, orgId: string) {
  const db = store.db;
  const {assigned, permission} = await assignedLearners(store,context,tx,'field:cohort');
  const learners = assigned.map(doc => doc.id);
  const chunks = Array.from({ length: Math.ceil(learners.length / inLimit) }, (_, index) => learners.slice(index * inLimit, (index + 1) * inLimit));
  const readCourseRows = async <T extends { id: string }>(collection: string, fields: string[]) => {
    const batches = await Promise.all(chunks.map(async ids => {
      const limit = ids.length * modules.length;
      const snapshot = await tx.get(db.collection(collection).where('org_id', '==', orgId).where('profile_id', 'in', ids)
        .select('profile_id', ...fields).limit(limit + 1));
      if (snapshot.size > limit) fail('This course history needs review before a complete summary is available.', 422);
      return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as T);
    }));
    return batches.flat();
  };
  const today = southAfricanTodayISODate();
  const attendanceAllowed = programmeCapabilities('mentor', (permission.data() ?? null) as MelPermission | null).read;
  const [enrolmentRows, progressRows, assignmentRows, attendance] = await Promise.all([
    readCourseRows<CourseEnrollment>('course_enrollments', ['track', 'status']),
    readCourseRows<CourseProgress>('course_progress', ['module', 'done']),
    readCourseRows<CourseAssignment>('course_assignments', ['module', 'due_at']),
    attendanceAllowed ? mentorAttendance(store, tx, orgId, uid, today) : null,
  ]);
  const enrolments = enrolmentRows.filter(row => row.track === DEFAULT_TRACK && row.id === enrollmentDocId(row.profile_id));
  if (enrolments.some(row => !Object.hasOwn(STATUS_LABEL, row.status)))
    fail('Current course enrolments need review before reporting their status.', 422);
  const progressBy: Record<string, CourseProgress[]> = Object.create(null);
  for (const row of progressRows) {
    if (row.done === true && syllabus.has(row.module)) (progressBy[row.profile_id] ??= []).push(row);
  }
  const assignmentsBy = new Map<string, CourseAssignment[]>();
  for (const row of assignmentRows) {
    if (!syllabus.has(row.module) || row.id !== assignmentDocId(row.profile_id, row.module)) continue;
    const group = assignmentsBy.get(row.profile_id) ?? [];
    group.push({ ...row, due_at: date.safeParse(row.due_at).success ? row.due_at : null });
    assignmentsBy.set(row.profile_id, group);
  }
  const assignments = { ...emptyAssignments };
  for (const [learner, rows] of assignmentsBy) {
    const summary = summariseAssignments(rows, completedModuleIds(progressBy[learner] ?? []), today);
    for (const key of Object.keys(assignments) as (keyof AssignmentSummary)[]) assignments[key] += summary[key];
  }
  return {
    asOf: today,
    assignedLearners: learners.length,
    enrolment: summariseCohort(enrolments, progressBy, modules),
    assignments,
    attendance,
    basis: 'Current field-team assignments and saved course records. Course progress uses recorded module ticks. Attendance covers sessions owned by the connected mentor and counts repeat attendances separately. These measures describe learning records and delivery.',
  };
}

async function mentorAttendance(store: ConnectorStorage, tx: Transaction, orgId: string, uid: string, today: string) {
  // The programme evidence route lets these roles read their own register records.
  // The connector only needs the stored session dates and present counts.
  const snapshot = await tx.get(store.db.collection('programme_evidence').doc(orgId).collection('sessions')
    .where('ownerId', '==', uid).select('date', 'presentCount').limit(sessionsLimit + 1));
  if (snapshot.size > sessionsLimit) fail('This programme needs a smaller training attendance report.', 422);
  const totals = trainingTotals(snapshot.docs.map(doc => {
    const row = doc.data();
    if (!date.safeParse(row.date).success || !Number.isSafeInteger(row.presentCount) || row.presentCount < 0 || row.presentCount > 250)
      fail('A saved training count needs review before reporting.', 422);
    return { date: row.date, presentCount: row.presentCount, attendance: [] };
  }), today, false);
  return { scope: 'mentor-owned-sessions', sessions: totals.sessions, attendances: totals.attendances };
}

export function registerTrainingCohort(tool: Tool, store: ConnectorStorage) {
  tool('get_training_cohort_summary',
    'Read aggregate course enrolment and module assignment counts for your current field team as an authorised mentor. Separately includes saved attendance totals from your own training sessions when permitted.',
    'field:cohort', {}, false, async (_, context) => trainingCohort(store, context));
}

// D-2 (grower course review decision, 17 December 2026): when a lesson is added to a module a
// grower already finished, the module stays done and their saved progress is left exactly as it
// is. The module card only says a new lesson was added. Each row names the lesson and the day it
// went live; a grower who marked the module done before that day sees the notice.
//
// Empty on purpose: the grower course lessons are held until they are translated (D-3), so no
// lesson has been added to a finished module yet. Add a row in the same change that publishes the
// lesson, with addedOn set to the day it goes live.
export interface LessonAddition {
  moduleId: string;
  lessonId: string;
  /** The day the lesson went live, as YYYY-MM-DD (South African date). */
  addedOn: string;
}

export const LESSON_ADDITIONS: readonly LessonAddition[] = [];

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Milliseconds for a saved progress time: a Firestore Timestamp, a Date, an ISO string or a number. */
export function progressTimeMs(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') { const ms = Date.parse(value); return Number.isFinite(ms) ? ms : null; }
  if (value instanceof Date) { const ms = value.getTime(); return Number.isFinite(ms) ? ms : null; }
  const timestamp = value as { toMillis?: () => number };
  if (typeof timestamp.toMillis === 'function') {
    try { const ms = timestamp.toMillis(); return Number.isFinite(ms) ? ms : null; } catch { return null; }
  }
  return null;
}

/** Start of a South African calendar day (UTC+2, no daylight saving), or null for a bad date. */
function dayStartMs(day: string): number | null {
  if (!DAY.test(day)) return null;
  const ms = Date.parse(day + 'T00:00:00+02:00');
  return Number.isFinite(ms) ? ms : null;
}

export function moduleHasAdditions(moduleId: string, additions: readonly LessonAddition[] = LESSON_ADDITIONS): boolean {
  return additions.some(row => row.moduleId === moduleId);
}

/**
 * Lessons added to a module after the grower marked it done. An unreadable progress time shows
 * nothing: the notice must never claim a lesson is new to someone who may already have seen it.
 */
export function lessonsAddedSince(
  moduleId: string,
  doneAt: unknown,
  additions: readonly LessonAddition[] = LESSON_ADDITIONS,
): LessonAddition[] {
  const doneMs = progressTimeMs(doneAt);
  if (doneMs === null) return [];
  return additions.filter(row => {
    if (row.moduleId !== moduleId) return false;
    const added = dayStartMs(row.addedOn);
    return added !== null && doneMs < added;
  });
}

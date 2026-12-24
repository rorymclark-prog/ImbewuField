import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isModuleUnlocked,
  isModuleComplete,
  currentModuleId,
  isCapstoneUnlocked,
  unlockReason,
  localisedUnlockReason,
  courseSubmissionDocId,
  submittedModuleIds,
  assignmentFor,
  MODULE_ASSIGNMENTS,
  minimumCourseDays,
  type GatingContext,
  type CourseSubmission,
  type ModuleAssignment,
} from '../lib/course-gating.ts';
import st from '../lib/locales/st.ts';
import { LESSON_ADDITIONS, lessonsAddedSince, moduleHasAdditions, progressTimeMs, type LessonAddition } from '../lib/course-lesson-additions.ts';
import { readFileSync } from 'node:fs';
import ts from '../lib/locales/ts.ts';
import ve from '../lib/locales/ve.ts';
import zu from '../lib/locales/zu.ts';
import { COURSE_MODULES } from '../lib/course-modules.ts';
import type { CourseAssignment } from '../lib/course-assignments.ts';

const MODULES = ['m1', 'm2', 'm3', 'm4', 'm5'];

function ctx(overrides: Partial<GatingContext> = {}): GatingContext {
  return {
    moduleIds: MODULES,
    doneIds: new Set(),
    submittedIds: new Set(),
    assignments: [],
    ...overrides,
  };
}

function assignment(profileId: string, module: string): CourseAssignment {
  return {
    id: `${profileId}_${module}`,
    profile_id: profileId,
    module,
    assigned_by: 'mentor-1',
    org_id: 'org-1',
    due_at: null,
    note: null,
    assigned_at: '2026-07-01T00:00:00.000Z',
  };
}

/** Temporarily injects real assignment content for one module so a test can exercise the
 *  "submission required" path, then always removes it — MODULE_ASSIGNMENTS ships empty and
 *  every other test in this file (and the rest of the suite) must see it that way. */
function withAssignmentContent<T>(entry: ModuleAssignment, fn: () => T): T {
  MODULE_ASSIGNMENTS.push(entry);
  try {
    return fn();
  } finally {
    const i = MODULE_ASSIGNMENTS.indexOf(entry);
    if (i !== -1) MODULE_ASSIGNMENTS.splice(i, 1);
  }
}

// ── doc id / submitted-ids helpers ────────────────────────────────────────────

test('courseSubmissionDocId is one row per learner per module, so resubmitting is an upsert', () => {
  assert.equal(courseSubmissionDocId('p1', 'm1'), 'p1_m1');
  assert.notEqual(courseSubmissionDocId('p1', 'm1'), courseSubmissionDocId('p2', 'm1'));
});

test('submittedModuleIds reads the module off each submission row', () => {
  const subs: CourseSubmission[] = [
    { id: 'p1_m1', profile_id: 'p1', module: 'm1', submitted_at: '2026-07-01T00:00:00.000Z', self_check: [], photo_path: 'course_submissions/p1/m1/photo.jpg', voice_path: null },
    { id: 'p1_m2', profile_id: 'p1', module: 'm2', submitted_at: '2026-07-02T00:00:00.000Z', self_check: ['watered beds'], photo_path: null, voice_path: null },
  ];
  assert.deepEqual(submittedModuleIds(subs), new Set(['m1', 'm2']));
});

// Was "ships empty" until 2026-07-27, when Rory supplied the authored content
// (lib/course-assignment-content.ts). Now asserts the shape of the REAL table instead: one entry
// per curriculum module, no orphans, and real pacing on each.
test('MODULE_ASSIGNMENTS covers exactly the shipped curriculum, with usable content', () => {
  const curriculum = COURSE_MODULES.map((m) => m.id);
  assert.equal(MODULE_ASSIGNMENTS.length, curriculum.length);
  for (const id of curriculum) {
    const a = assignmentFor(id);
    assert.ok(a, `${id} must have an authored assignment`);
    assert.ok(a!.prompt.trim().length > 0, `${id} prompt must not be empty`);
    assert.ok(a!.selfCheckItems.length > 0, `${id} must have at least one self-check item`);
    assert.ok(a!.minGateDays > 0, `${id} must carry realistic pacing`);
  }
  // An assignment whose moduleId does not exist would silently never reach a farmer.
  for (const a of MODULE_ASSIGNMENTS) {
    assert.ok(curriculum.includes(a.moduleId), `${a.moduleId} is not a curriculum module`);
  }
  assert.equal(assignmentFor('not-a-real-module'), undefined);
});

test("the owner's authored pacing is preserved: 70 module days + 10 capstone", () => {
  assert.equal(minimumCourseDays(), 80);
});

// ── module 1 / unknown ids ────────────────────────────────────────────────────

test('module 1 is always unlocked, with no reason to show', () => {
  assert.equal(isModuleUnlocked('m1', ctx()), true);
  assert.equal(unlockReason('m1', ctx()), null);
});

test('an id outside the curriculum is never gated', () => {
  assert.equal(isModuleUnlocked('not-a-real-module', ctx()), true);
});

// ── sequential unlock ─────────────────────────────────────────────────────────

test('sequential unlock, safety valve active (no assignment content anywhere): the done-tick alone opens the next module', () => {
  assert.equal(isModuleUnlocked('m2', ctx()), false);
  assert.equal(isModuleUnlocked('m2', ctx({ doneIds: new Set(['m1']) })), true);
  // m3 stays locked until m2 is also done, even though m1 is done+"complete"
  assert.equal(isModuleUnlocked('m3', ctx({ doneIds: new Set(['m1']) })), false);
  assert.equal(isModuleUnlocked('m3', ctx({ doneIds: new Set(['m1', 'm2']) })), true);
});

test('sequential unlock, WITH real assignment content for the previous module: done alone is not enough, submission is required', () => {
  withAssignmentContent({ moduleId: 'm1', prompt: 'Show your bed.', selfCheckItems: ['Bed is prepared'], minGateDays: 1 }, () => {
    // done but not submitted -> still locked
    assert.equal(isModuleUnlocked('m2', ctx({ doneIds: new Set(['m1']) })), false);
    // done AND submitted -> unlocked
    assert.equal(isModuleUnlocked('m2', ctx({ doneIds: new Set(['m1']), submittedIds: new Set(['m1']) })), true);
    // submitted but not done -> still locked (done is the learner's own tick, still required)
    assert.equal(isModuleUnlocked('m2', ctx({ submittedIds: new Set(['m1']) })), false);
  });
  // content removed again afterwards — confirm the valve is back off
  assert.equal(assignmentFor('m1'), undefined);
  assert.equal(isModuleUnlocked('m2', ctx({ doneIds: new Set(['m1']) })), true);
});

test('isModuleComplete mirrors the same done/submitted/safety-valve rule isModuleUnlocked reads from the previous module', () => {
  assert.equal(isModuleComplete('m1', ctx()), false);
  assert.equal(isModuleComplete('m1', ctx({ doneIds: new Set(['m1']) })), true); // no content -> safety valve
  withAssignmentContent({ moduleId: 'm1', prompt: 'p', selfCheckItems: [], minGateDays: 1 }, () => {
    assert.equal(isModuleComplete('m1', ctx({ doneIds: new Set(['m1']) })), false); // content exists, not submitted
    assert.equal(isModuleComplete('m1', ctx({ doneIds: new Set(['m1']), submittedIds: new Set(['m1']) })), true);
  });
});

// ── mentor override ───────────────────────────────────────────────────────────

test('an explicit mentor assignment unlocks a module out of order, with nothing else done', () => {
  const learnerCtx = ctx({ assignments: [assignment('p1', 'm4')] });
  assert.equal(isModuleUnlocked('m4', learnerCtx), true);
  // Sibling modules with no assignment stay gated normally
  assert.equal(isModuleUnlocked('m2', learnerCtx), false);
  assert.equal(isModuleUnlocked('m3', learnerCtx), false);
});

test('unlockReason reports the mentor override distinctly from the sequential-lock message', () => {
  const learnerCtx = ctx({ assignments: [assignment('p1', 'm3')] });
  assert.equal(unlockReason('m3', learnerCtx), 'Opened by your mentor');
  // 'm1' isn't a real curriculum id, so the title lookup falls back — exercises that branch.
  assert.equal(unlockReason('m2', learnerCtx), 'Finish the previous module to open this');
});

test('unlockReason uses the real module title and distinguishes "finish" vs "submit"', () => {
  const moduleIds = ['intro-permaculture', 'reading-landscape', 'water-harvesting'];
  assert.equal(
    unlockReason('reading-landscape', ctx({ moduleIds })),
    'Finish Introduction to Permaculture to open this',
  );
  withAssignmentContent({ moduleId: 'intro-permaculture', prompt: 'p', selfCheckItems: [], minGateDays: 1 }, () => {
    assert.equal(
      unlockReason('reading-landscape', ctx({ moduleIds, doneIds: new Set(['intro-permaculture']) })),
      'Submit the Introduction to Permaculture assignment to open this',
    );
  });
});

test('regional unlock explanations retain the title and keep finishing separate from submitting', () => {
  const title = 'Introduction to Permaculture';
  const finish = `Finish ${title} to open this`;
  const submit = `Submit the ${title} assignment to open this`;
  const stText = (key: string) => st[key] ?? key;
  const veText = (key: string) => ve[key] ?? key;
  const tsText = (key: string) => ts[key] ?? key;

  const sesothoFinish = localisedUnlockReason(finish, 'st', stText)!;
  const tshivendaSubmit = localisedUnlockReason(submit, 've', veText)!;
  const xitsongaFinish = localisedUnlockReason(finish, 'ts', tsText)!;
  const xitsongaSubmit = localisedUnlockReason(submit, 'ts', tsText)!;

  assert.equal(sesothoFinish, `Qetella thuto e reng “${title}” hore sena se bulehe`);
  assert.equal(tshivendaSubmit, `Rumelani mushumo wa ngudo ya “${title}” uri ni kone u vula izwi`);
  assert.equal(xitsongaFinish, `Hetisa dyondzo ya “${title}” leswaku u kota ku pfula lexi`);
  assert.equal(xitsongaSubmit, `Thumela xiave xa dyondzo xa “${title}” leswaku u kota ku pfula lexi`);
  for (const rendered of [sesothoFinish, tshivendaSubmit, xitsongaFinish, xitsongaSubmit]) {
    assert.ok(rendered.includes(title), 'the module title must not be lost');
    assert.doesNotMatch(rendered, /\{title\}/, 'the interpolation token must be replaced');
  }
  assert.notEqual(xitsongaFinish, xitsongaSubmit, 'completion and assignment submission have different gates');

  const localized = [
    { lang: 'st', dict: st },
    { lang: 've', dict: ve },
    { lang: 'ts', dict: ts },
  ] as const;
  for (const { lang, dict } of localized) {
    const t = (key: string) => dict[key] ?? key;
    const branches = [
      ['Opened by your mentor', 'studentOpenedByMentor', null],
      [finish, 'studentFinishToUnlock', title],
      [submit, 'studentSubmitToUnlock', title],
    ] as const;
    for (const [source, key, slot] of branches) {
      const template = t(key);
      const expected = slot ? template.replace('{title}', slot) : template;
      if (slot) assert.equal(template.split('{title}').length - 1, 1, `${lang}/${key} keeps {title} once`);
      assert.equal(localisedUnlockReason(source, lang, t), expected, `${lang}/${key} keeps its source branch`);
    }
  }
});

test('unlock explanations keep isiZulu, English, unknown reasons, and the canonical English source intact', () => {
  const title = 'Introduction to Permaculture';
  const finish = `Finish ${title} to open this`;
  const zuText = (key: string) => zu[key] ?? key;
  const shouldNotBeCalled = () => { throw new Error('English and unlisted languages must keep source text'); };
  const englishTemplates: Record<string, string> = {
    studentOpenedByMentor: 'Opened by your mentor',
    studentFinishToUnlock: 'Finish the lesson “{title}” to open this',
    studentSubmitToUnlock: 'Submit the “{title}” lesson task to open this',
  };

  assert.equal(localisedUnlockReason('Opened by your mentor', 'zu', zuText), 'Ivulwe umeluleki wakho');
  assert.equal(localisedUnlockReason(finish, 'zu', zuText), `Qedela isifundo esithi “${title}” ukuze uvule lesi`);
  assert.equal(
    localisedUnlockReason(`Submit the ${title} assignment to open this`, 'zu', zuText),
    `Thumela umsebenzi wesifundo esithi “${title}” ukuze uvule lesi`,
  );
  assert.equal(localisedUnlockReason(finish, 'en', shouldNotBeCalled), finish);
  assert.equal(localisedUnlockReason(finish, 'xh', shouldNotBeCalled), finish);
  assert.equal(localisedUnlockReason('A new source gate', 'st', (key) => st[key] ?? key), 'A new source gate');
  assert.equal(
    localisedUnlockReason(finish, 'st', (key) => englishTemplates[key]),
    `Finish the lesson “${title}” to open this`,
    'source companions use the canonical English template with the English module title',
  );
});

// ── currentModuleId ────────────────────────────────────────────────────────────

test('currentModuleId points at the first incomplete module, in curriculum order', () => {
  assert.equal(currentModuleId(ctx()), 'm1');
  assert.equal(currentModuleId(ctx({ doneIds: new Set(['m1']) })), 'm2');
  assert.equal(currentModuleId(ctx({ doneIds: new Set(['m1', 'm2', 'm3', 'm4', 'm5']) })), null);
});

// ── capstone ────────────────────────────────────────────────────────────────────

test('capstone stays locked until every module is complete, then unlocks', () => {
  assert.equal(isCapstoneUnlocked(ctx()), false);
  assert.equal(isCapstoneUnlocked(ctx({ doneIds: new Set(['m1', 'm2', 'm3', 'm4']) })), false);
  assert.equal(isCapstoneUnlocked(ctx({ doneIds: new Set(MODULES) })), true);
});

test('capstone respects the per-module submission requirement once content exists for that module', () => {
  withAssignmentContent({ moduleId: 'm5', prompt: 'p', selfCheckItems: [], minGateDays: 1 }, () => {
    assert.equal(isCapstoneUnlocked(ctx({ doneIds: new Set(MODULES) })), false); // m5 done but not submitted
    assert.equal(
      isCapstoneUnlocked(ctx({ doneIds: new Set(MODULES), submittedIds: new Set(['m5']) })),
      true,
    );
  });
});

test('capstone on an empty curriculum is never unlocked (defensive: no vacuous truth)', () => {
  assert.equal(isCapstoneUnlocked(ctx({ moduleIds: [] })), false);
});

// ── the non-negotiable: a solo learner is never degraded ─────────────────────────

// THE NON-NEGOTIABLE. An unattached learner — no mentor, no project, nobody to approve anything —
// must reach every module and the capstone under their own steam. Updated 2026-07-27 when the real
// assignment content arrived: a solo learner now also submits each module (photo + self-check),
// which is exactly the product behaviour — submission unlocks immediately, with no human gate, so
// nobody is ever stuck waiting on an offline mentor. If this ever fails, the solo path has been
// degraded to differentiate the mentored one, which is forbidden.
test('a solo learner — no mentor, no project, nobody to approve — can reach EVERY real module and the capstone', () => {
  const moduleIds = COURSE_MODULES.map((m) => m.id);
  assert.equal(moduleIds.length, 10, 'sanity check: the shipped curriculum is 10 modules');

  const done = new Set<string>();
  const submitted = new Set<string>();
  for (const id of moduleIds) {
    const solo: GatingContext = { moduleIds, doneIds: done, submittedIds: submitted, assignments: [] };
    assert.equal(isModuleUnlocked(id, solo), true, `${id} must be reachable by a solo learner`);
    // The learner does the work, ticks it done, and submits their own evidence — no approval step.
    done.add(id);
    submitted.add(id);
  }

  const finished: GatingContext = { moduleIds, doneIds: done, submittedIds: submitted, assignments: [] };
  assert.equal(isCapstoneUnlocked(finished), true, 'capstone must be reachable by a solo learner');
});

// The safety valve still has to work, because a module can lose its content in a future revision.
test('safety valve: a module with no authored assignment still opens on the done-tick alone', () => {
  const moduleIds = COURSE_MODULES.map((m) => m.id);
  const withoutContent = moduleIds.find((id) => !assignmentFor(id));
  assert.equal(withoutContent, undefined, 'every module currently has content — valve is dormant');
  // Prove the valve itself on a synthetic curriculum no authored content covers.
  const synthetic: GatingContext = {
    moduleIds: ['x1', 'x2'],
    doneIds: new Set(['x1']),
    submittedIds: new Set(),
    assignments: [],
  };
  assert.equal(isModuleUnlocked('x2', synthetic), true, 'no content ⇒ done alone must open the next module');
});

test('a mentored learner with a real due assignment still keeps the sequential path open behind it', () => {
  const moduleIds = COURSE_MODULES.map((m) => m.id);
  const mentored: GatingContext = {
    moduleIds,
    doneIds: new Set(),
    submittedIds: new Set(),
    assignments: [assignment('p1', moduleIds[4])],
  };
  // The assigned module (out of order) is open...
  assert.equal(isModuleUnlocked(moduleIds[4], mentored), true);
  // ...but the ordinary sequential module 2 is not magically opened by an unrelated assignment.
  assert.equal(isModuleUnlocked(moduleIds[1], mentored), false);
  // Module 1 is unaffected either way.
  assert.equal(isModuleUnlocked(moduleIds[0], mentored), true);
});

// Rory's 9 September access rule: only farmers progress in sequence. Browsing is never credit.
test('organisations, mentors, funders, admins and student previews open every lesson without earning completion', () => {
  for (const role of ['ngo', 'mentor', 'funder', 'admin', 'student']) {
    const context = ctx({ role, moduleIds: COURSE_MODULES.map(m => m.id) });
    for (const id of context.moduleIds) {
      assert.equal(isModuleUnlocked(id, context), true, `${role}: ${id}`);
      assert.equal(unlockReason(id, context), null);
      assert.equal(isModuleComplete(id, context), false);
    }
    assert.equal(isCapstoneUnlocked(context), false);
    assert.equal(currentModuleId(context), context.moduleIds[0]);
    assert.equal(context.doneIds.size, 0);
  }
});

test('farmers cannot skip ahead because a module has finished media; unresolved roles gain no browsing override', () => {
  for (const role of ['farmer', null, undefined, 'unknown']) {
    const context = ctx({ role, moduleIds: COURSE_MODULES.map(m => m.id) });
    assert.equal(isModuleUnlocked(context.moduleIds[0], context), true);
    for (const id of context.moduleIds.slice(1)) assert.equal(isModuleUnlocked(id, context), false);
    const first = context.moduleIds[0];
    context.doneIds.add(first);
    assert.equal(isModuleUnlocked(context.moduleIds[1], context), false, 'authored evidence is still needed');
    context.submittedIds.add(first);
    assert.equal(isModuleUnlocked(context.moduleIds[1], context), true);
    assert.equal(isModuleUnlocked('seeds-sovereignty', context), false);
    assert.equal(isModuleUnlocked('plant-guilds', context), false);
  }
});

// D-2 (grower course review, December 2026): a lesson added to a finished module keeps the module
// done and leaves saved progress alone; only a notice on the card says a lesson was added.
test('a lesson added after a module was finished shows the notice without touching progress', () => {
  const table: LessonAddition[] = [{ moduleId: 'soil-health', lessonId: 'soil-health-l9', addedOn: '2027-02-01' }];
  const before = { seconds: 0, toMillis: () => Date.parse('2027-01-31T21:59:00Z') }; // 23:59 in South Africa
  const sameDay = { toMillis: () => Date.parse('2027-01-31T22:00:00Z') };           // 00:00 on 1 February
  assert.deepEqual(lessonsAddedSince('soil-health', before, table).map(r => r.lessonId), ['soil-health-l9']);
  assert.deepEqual(lessonsAddedSince('soil-health', sameDay, table), []);
  assert.deepEqual(lessonsAddedSince('soil-health', '2026-12-01T08:00:00Z', table).length, 1);
  assert.deepEqual(lessonsAddedSince('water-harvesting', before, table), [], 'another module is not flagged');
  // An unreadable progress time must never claim a lesson is new.
  for (const unknown of [undefined, null, 'not a date', { toMillis: () => { throw Error('x'); } }, {}]) {
    assert.deepEqual(lessonsAddedSince('soil-health', unknown, table), []);
  }
  assert.deepEqual(lessonsAddedSince('soil-health', before, [{ moduleId: 'soil-health', lessonId: 'x', addedOn: '1 Feb 2027' }]), []);
  assert.equal(progressTimeMs(new Date('2027-01-01T00:00:00Z')), Date.parse('2027-01-01T00:00:00Z'));
  assert.equal(moduleHasAdditions('soil-health', table), true);
  assert.equal(moduleHasAdditions('soil-health', []), false);
});

test('no lesson is listed as added while the grower course lessons are held (D-3)', () => {
  // Every row must name a real module and lesson the day it ships; until then the table is empty.
  assert.deepEqual(LESSON_ADDITIONS, []);
  const notice = readFileSync(new URL('../components/studies/NewLessonNotice.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(notice, /setCourseProgress|setDoc|updateDoc/, 'the notice never writes progress');
  const page = readFileSync(new URL('../app/student/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /\{done && <NewLessonNotice moduleId=\{mod\.id\} \/>\}/, 'shown only on a finished module card');
});

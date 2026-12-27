# Checkpoints: three-day field-readiness review

**Status: draft for review.** One written checkpoint per milestone. Earlier drafts and their review history stay in git (`990c011f`, `99135713` and the commits below); nothing was deleted.

## Checkpoint 1 · Day 1, learner journey verified (18 December 2026)

**Done**
- Followed boundary → beds → seasonal plan → harvest and packing → report as one grower on the public practice garden at `b81efdd4`, 360 px wide, without signing in. Observations O-01 to O-27 are in `DAY-1-JOURNEY-AUDIT.md` and ledger section F, with saved screen text in `evidence/phone-walk-2026-12-18/`.
- Exercised a **missed step** three ways (no quantity; linking before the cycle is saved; reviewing the plan without confirming the bed), a **short harvest** (5 kg), an **offline save and reconnect** (no duplicates), and a **refused second handover**.
- Mapped each lesson to its module and checked the proposed IDs: all four are free and follow the `<module>-l<n>` pattern.
- **Corrected a wrong claim** in the editor's map: course progress is saved per module (`course_progress`), not per lesson. New finding: translation tests require equal lesson counts, so appended lessons need translation entries in the same change.
- Corrected the four lessons where the screen differed from the draft (19 corrections, listed in the audit §6). `JOURNEY-MATRIX.md` gives action, expected screen, learner evidence, correction and status for 48 steps.
- Checked that dimensions, quantities and dates agree across the story boxes, reading copy and exercises. They do; the only conflicting figure is in the app's relay planner card (O-06).

**Not observed (reviewer checklist R-1 to R-8)**
Naming chips and **Edit shape**; the Design Studio sector card; **Covered on paper** and calendar names; the signed-in offline message; the **Sold** form and printable files; **Site reports** and **Export PDF**; the sample-farm evidence report; real-phone GPS, screen reader and slow-network checks.

**Product findings for the app team** (not changed here): relay card numbers; Plan vs actual unavailable in the official sample; Finish/Done wording; two screen-reader names that differ from visible text; the D8 offline fallback; the seeded journal note not matched.

**Next:** Day 2 field materials.

## Checkpoint 2 · Day 2, field materials written (18 December 2026)

**Done** (all in `field-materials/`; index in `field-materials/README.md`)
- **Four one-page field cards**, one per lesson: site steps, phone steps, a quick check with blanks, and a table to record an observation. Each card uses only steps and screen names that are in its lesson.
- **Mentor's session guide**: session shape with times, a worked example through all four lessons using the practice-garden figures, 15 intervention points tied to what was seen on Day 1, and a 12-item observation checklist linked to the recovery exercises.
- **Variation A**, a shared community garden with rota picking and no signal at the garden (duplicate entry, entry date vs picking date, gifts vs sales, GPS corner error). Learner copy and worked example with marking.
- **Variation B**, a market garden with a short harvest and a buyer handover (16.7 kg needed vs 13 kg picked, 11 kg handed over, early warning to the buyer, UTC date). Learner copy and worked example with marking.
- **Capstone** from the Green Horizon story: trace a boundary, explain a plan assumption, reconcile expected with picked and packed amounts, and show evidence in a report. Includes a scoring guide (20 points, two must-pass items), an answer key, and five recovery exercises.
- All sums in the new materials were re-worked; the Green Horizon figures match the lessons and the Day 1 observations.

**Found while writing (source only, not yet seen on screen)**
- A grower can't delete or edit a saved harvest: the harvest list has no control and `deleteProduction` has no caller. The lessons and materials now say to flag a duplicate on paper rather than promise a fix. Added to the audit's product findings (item 8) and reviewer checklist R-9.
- A buyer entry holds one quantity and one handover date (`chooseEntry`, `BuyerFulfilmentPanel.tsx`), so a second drop edited into the same line keeps one date. The capstone marking note says so; checklist R-10.
- Lessons 3 and 4: "covered on paper" in the story boxes changed to "enough on paper", so it is not read as the app's **Covered on paper** status, which the practice garden never shows.

**Next:** Day 3 fact-check and review edition.

## Checkpoint 3 · Day 3, fact-checked review edition (18 December 2026)

**Done**
- **Links:** all 14 external URLs opened again; 13 load. ARC and DALRRD do not respond, and no figure relies on them (ledger §H).
- **Claims:** F-11 (spray waiting periods) stays **Not verified**: the 1947 text of Act 36 was opened, but the label-use rule is in a later amendment that could not be reached. F-20 (UTC+2) has secondary sources only. Both stay qualitative in the lessons. Two source-only app facts added (S-01 harvest can't be deleted; S-02 one date per buyer entry).
- **Region:** steps are framed as general practice. Sowing months always go back to the seed packet and local extension office; the reading copy and print cover say so. All Green Horizon and variation numbers are labelled fictional.
- **Plain language and screen readers:** quiz answers marked "(correct answer)" instead of an emoji; empty table header cells named; long learner sentences split; no skipped heading levels; reading and fieldwork times on separate lines.
- **Durations (draft editorial decision):** reading time only in `durationMins`: Reading the Landscape 25 → 40, Vegetables and Staple Crops 30 → 50, Market Gardening & Community 20 → 60. Fieldwork labelled as a separate estimate in each lesson and field card.
- **Glossary:** 14 new terms (§G) and 17 in-context examples for the native-language reviewer (§H).
- **Review edition files:** reading copy rebuilt; print-friendly field cards (5 A4 pages, checked in Chromium); reconciled editor's map (§7 materials map, §8 product findings); expert review log; ten-minute checklist; handback with commits, observed checks, known gaps and decisions D-1 to D-12.

**Not done:** no expert sign-off, no native-speaker check, no signed-in or real-phone run (R-1 to R-10), no translations, nothing published.

## Decisions record (19 December 2026)

Rory answered all twelve publishing decisions (D-1 to D-12); they are recorded in `HANDBACK.md`. Applied to the drafts:
- **D-4:** reading times recalculated at 100 words a minute: lesson 1 about 20 minutes, lessons 2–4 about 25–30 minutes; proposed `durationMins` 45 / 60 / 75 (`EDITOR-MAP.md` §1).
- **D-8:** thousands separators removed (1000, 1350, 10000); the decimal comma kept only where it quotes the screen.
- **D-12:** Cascade companion outline removed; it stays in git history.
- **D-2, D-3, D-5, D-6, D-7, D-9, D-10, D-11:** recorded in the editor's map, field-materials index, expert review log and phone checklist.

Not done in this pack, by design: the four app fixes (D-10), the "new lesson" notice (D-2) and translations (D-3). All are outside the draft folder or need the publishing step.

## Split edition (19 December 2026)

Decision D-5 applied in a new folder, `split-edition/`. The full drafts in `lessons/` are unchanged and stay the editable source.
- **Lesson bodies** (`L*-body.md`): plain opening, "story so far" box (lessons 2–4), field steps, *What kind of value is this?*, the common mistake, and the three quiz questions. Body text 610 / 697 / 678 / 584 words; with the quiz 847 / 995 / 957 / 875.
- **App guides** (`L*-app-guide.md`): the phone steps and the offline steps, moved without rewording. Part letters (A, B, …) replace 4a, 4b, ….
- **Practice sheets** (`L*-practice.md`): the practice garden, the practice cases and the exercise (lesson 4 also has the partner checklist). Learner downloads, as decided in D-7.
- **Facilitator notes**: moved to the mentor's guide §6.
- **D-4 recount**: reading time for the lesson page is 9–10 minutes. Proposed `durationMins` changes to **35 / 40 / 40** (it was 45 / 60 / 75 before the split).
- Cross-references that pointed at old section numbers were rewritten to name the app guide part or the sheet section.

## Lesson lines updated for the app fixes (24 December 2026)

The four D-10 fixes and the D-2 notice are in PR #1447. The fixes were walked on its preview build at 360 px (ledger O-28 to O-31, `evidence/phone-walk-2026-12-24/`), and the lines listed in `EDITOR-MAP.md` §8 now describe the fixed app:
- **Every lesson, offline section:** an unopened page is named on **Saved on this device**, not replaced by **Home**.
- **Lesson 2:** the relay planner card says its four beds are separate.
- **Lesson 3**, field card 3, mentor's guide, Variation A, recovery R3: how to delete a duplicate harvest, and keep the paper note.
- **Lesson 4**, field card 4: **Plan vs actual** opens after the country is confirmed. It compares carrots only; the lettuce harvest is listed as not in the plan.

**Live:** Rory approved the merge on 24 December (`6678549e`). The first deploy failed while fetching a Google font; one re-run succeeded. The relay card, **Plan vs actual** after confirming the country, the duplicate delete and the offline page were then walked on the public app and match (`evidence/phone-walk-2026-12-24/live/`). **Not seen on screen:** the refusal for a linked harvest, a signed-in delete (both R-9), and the "New lesson added" notice (its list is empty).

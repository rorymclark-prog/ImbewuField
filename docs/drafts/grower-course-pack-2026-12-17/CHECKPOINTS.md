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

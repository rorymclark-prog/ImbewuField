# Handback: grower course writing pack (review edition)

**Date:** 18 December 2026 · **Branch:** `claude/blissful-pasteur-1c4ne6` (draft PR 1444) · **Lessons first written against** `main` at `f92b4e67`; **walked on the public app at** `b81efdd4` (current `main` and production on 18 December).
**Status: drafts for review. Nothing is published. Rory keeps manual Send.**

The application, course data (`lib/course-modules.ts`), source translations, workflows and production are **untouched**. Only this folder changed. No real grower or customer records were used; every practice name and number is fictional.

## Commits

| Commit | What |
| --- | --- |
| `990c011f` | First pack: four lessons, reading copy, editor's map, ledger, glossary, companion outlines, handback (17 December) |
| `99135713` | Placement decision: lessons spread across modules, "story so far" boxes |
| `f3c32008` | Day 1: learner-journey audit, journey matrix, reviewer phone checklist, lesson corrections, evidence |
| `fc6347b9` | Day 2: field cards, mentor's guide, two practice variations, capstone |
| Day 3 commit (the one carrying this file) | Fact-check, plain-language and accessibility edit, glossary, durations, review-edition files |

Earlier versions of every file stay in git history; nothing was deleted. The 17 December handback is in commit `99135713`.

## What is in the review edition

| File | What it is |
| --- | --- |
| `READING-COPY.md` | **Single reading copy:** all four lessons in one file |
| `lessons/L1…L4-*.md` | **Editable sources** for the four lessons (rebuild the reading copy from these) |
| `split-edition/` | **Split edition (D-5, 19 December):** per lesson a `body` (what goes on the course page, with the quiz), an app guide (phone steps) and a practice sheet (learner download). Generated from `lessons/`; index and word counts in `split-edition/README.md` |
| `field-materials/` | **Editable sources** for the field cards, mentor's guide, variations and capstone (index in `field-materials/README.md`) |
| `FIELD-CARDS-PRINT.html` | **Print-friendly field cards**: a cover and one card per A4 page (built by `field-materials/field-cards/build-print.sh`) |
| `EDITOR-MAP.md` | **Reconciled editor's map**: placement, IDs, saved progress, translations, durations, format, guide vs screen, materials map, product findings |
| `FACT-AND-LINK-LEDGER.md` | **Sourced claim ledger**: F-01 to F-20, A-01 to A-24, O-01 to O-31 (observed), S-01 and S-02 (source only), link check |
| `TEN-MINUTE-REVIEW-CHECKLIST.md` | **Ten-minute review checklist** |
| `EXPERT-REVIEW-LOG.md` | Terms, figures and safety points for expert review |
| `GLOSSARY-FOR-ISIZULU.md` | Glossary for a native-language reviewer, with new terms (§G) and context examples (§H) |
| `DAY-1-JOURNEY-AUDIT.md`, `JOURNEY-MATRIX.md`, `evidence/` | What was observed on the public app, step by step, with saved screen text |
| `REVIEWER-PHONE-CHECKLIST.md` | R-1 to R-10: what still needs a signed-in or real-phone check |
| `CHECKPOINTS.md` | The written checkpoint after each day |
| `COMPANION-OUTLINES.md` | Pattern Intelligence outline; Cascade outline dropped for now (D-12) |

## Observed checks (18 December 2026)

- **Phone walk** on the public practice garden, 360 px wide, no sign-in: boundary → beds → seasonal plan → harvest and packing → report. 27 observations (O-01 to O-27), 48 journey steps (`JOURNEY-MATRIX.md`).
- **Edge cases seen:** a missed step three ways (no quantity; linking before the cycle is saved; reviewing the plan without confirming the bed); a short harvest (5 kg); an offline save and reconnect (no duplicate); a refused second handover.
- **Figures:** dimensions, quantities and dates agree across story boxes, reading copy, exercises, field materials and the app. Every sum in the variations and capstone was re-worked.
- **IDs:** all four proposed IDs are free and follow the `<module>-l<n>` pattern.
- **Links:** 13 of 14 external URLs load. ARC and DALRRD do not respond; nothing relies on them for a number.
- **Print:** the field cards render as 5 A4 pages (cover + 4), checked in Chromium.
- **Structure:** no skipped heading levels; every table has a header row; quiz answers marked in text, not by emoji; long learner sentences split.

## Known gaps

- **Not seen on screen:** naming chips and **Edit shape**; the Design Studio **Sector** card; **Covered on paper** and calendar names; the signed-in offline message; the **Sold** form; printable downloads; **Site reports**; the sample-farm evidence report; deleting a harvest on a signed-in account, and the refusal for a linked harvest; editing a buyer entry. Each has an R-number.
- **Not a real phone:** a headless browser at phone size. GPS, TalkBack and slow-network checks are R-8.
- **Not verified externally:** F-11 (spray waiting periods: regulation not opened), F-14 (regional sowing calendars: ARC and DALRRD unreachable), F-20 (UTC+2: secondary sources only).
- **No expert sign-off** of any kind (`EXPERT-REVIEW-LOG.md`).
- **No isiZulu checked by a speaker.** Glossary wording is quoted from the app and unreviewed.
- **No translations** of the new lessons; the translation tests need them (D-3).
- **App fixes are built but not merged** (PR #1447): D8, the duplicate-harvest delete, **Plan vs actual** in the sample and the relay card. The lessons now describe the fixed app, so merge PR #1447 before publishing them. The **D6** hint is still not on `main`; the lessons teach around it.

## Decisions (made by Rory, 18–19 December 2026)

All twelve publishing decisions are made. They are editorial decisions on drafts; nothing is published.

| # | Decision | Rory's answer | What it means next |
| --- | --- | --- | --- |
| D-1 | Lesson IDs | **Confirmed:** `reading-landscape-l5`, `vegetables-staples-l5`, `market-community-l4`, `market-community-l5` | Use these IDs when the lessons enter `COURSE_MODULES` |
| D-2 | Learners who already finished a module | **Keep the module done, and show a "New lesson added" notice** | **Built 19 December in PR #1447, waiting to be merged.** The list of added lessons is empty, so add each lesson to `lib/course-lesson-additions.ts` when it is published; no progress data changes |
| D-3 | Translations | **Hold until translated** | Publish nothing until draft translations of all four lessons exist for every language that already covers those modules (Sesotho, Xitsonga, Tshivenḓa; isiZulu source drafts). The equal-length tests stay as they are |
| D-4 | Module durations | **Reading only, at 100 words a minute** | Recounted after the split (19 December): 25 → **35**, 30 → **40**, 20 → **40** minutes. The app guides are read during the phone steps, so they sit in the fieldwork estimate. Fieldwork stays a separate estimate (`EDITOR-MAP.md` §1) |
| D-5 | Lesson length | **Split the phone steps out** | Lesson body keeps the plain opening, field steps and checks (about 600–900 words); phone steps go to linked app guides; facilitator notes go to the mentor's guide. The full drafts stay as the editable source. **Done 19 December** in `split-edition/`: 4 lesson bodies (584–701 words), 4 app guides, 4 practice sheets; mentor's guide §6 |
| D-6 | Quiz length | **Keep 3 questions** | No change to the drafts |
| D-7 | Where field materials live | **Split by audience** | Learner downloads from each lesson; mentor-only area for the guide, worked examples, marking and recovery (`field-materials/README.md`) |
| D-8 | Prices and number style | **Keep the labelled practice prices; no thousands separator** | Applied: 1000, 1350, 10000; the decimal comma kept only where it quotes the screen (6,0 kg) |
| D-9 | Expert sign-off | **Rory names the reviewers later** | Every row in `EXPERT-REVIEW-LOG.md` waits for a named reviewer; FS-3 and FS-4 stay as drafted until then |
| D-10 | App problems | **Fix four, then publish; teach around the rest** | Fix: no way to remove a duplicate harvest; **Plan vs actual** unavailable in the official sample; D8 offline page showing Home; relay planner card numbers. **Built 19 December in PR #1447, waiting to be merged**; lesson lines updated 24 December |
| D-11 | Signed-in phone checks | **Rory runs them** | About 45 minutes with a test account holding fictional data on an Android phone (`REVIEWER-PHONE-CHECKLIST.md`) |
| D-12 | "Cascade" companion | **Dropped for now** | Outline removed from `COMPANION-OUTLINES.md`; kept in git history (`183b35b4`) |

**Before publishing, still open:** merging PR #1447 (the four D-10 fixes and the D-2 notice), the phone checks (D-11), named expert reviewers and their sign-off (D-9), and translations (D-3). The D-5 split and the D-4 recount are done in `split-edition/` and need the same review as the full drafts.

## Product follow-ups (not for learners)

Recorded in `DAY-1-JOURNEY-AUDIT.md` §7 and `EDITOR-MAP.md` §4 and §8: in-app guide wording vs screens; relay planner card numbers; **Plan vs actual** unavailable in the sample; **Finish** vs **Done**; two screen-reader names that differ from visible text; D8; the seeded journal note not matched; **Charts** hidden by default; no way to remove a duplicate harvest; no date field on the harvest form; CP-057 (unrounded kg).

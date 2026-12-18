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
| `field-materials/` | **Editable sources** for the field cards, mentor's guide, variations and capstone (index in `field-materials/README.md`) |
| `FIELD-CARDS-PRINT.html` | **Print-friendly field cards**: a cover and one card per A4 page (built by `field-materials/field-cards/build-print.sh`) |
| `EDITOR-MAP.md` | **Reconciled editor's map**: placement, IDs, saved progress, translations, durations, format, guide vs screen, materials map, product findings |
| `FACT-AND-LINK-LEDGER.md` | **Sourced claim ledger**: F-01 to F-20, A-01 to A-24, O-01 to O-27 (observed), S-01 and S-02 (source only), link check |
| `TEN-MINUTE-REVIEW-CHECKLIST.md` | **Ten-minute review checklist** |
| `EXPERT-REVIEW-LOG.md` | Terms, figures and safety points for expert review |
| `GLOSSARY-FOR-ISIZULU.md` | Glossary for a native-language reviewer, with new terms (§G) and context examples (§H) |
| `DAY-1-JOURNEY-AUDIT.md`, `JOURNEY-MATRIX.md`, `evidence/` | What was observed on the public app, step by step, with saved screen text |
| `REVIEWER-PHONE-CHECKLIST.md` | R-1 to R-10: what still needs a signed-in or real-phone check |
| `CHECKPOINTS.md` | The written checkpoint after each day |
| `COMPANION-OUTLINES.md` | Unchanged from 17 December |

## Observed checks (18 December 2026)

- **Phone walk** on the public practice garden, 360 px wide, no sign-in: boundary → beds → seasonal plan → harvest and packing → report. 27 observations (O-01 to O-27), 48 journey steps (`JOURNEY-MATRIX.md`).
- **Edge cases seen:** a missed step three ways (no quantity; linking before the cycle is saved; reviewing the plan without confirming the bed); a short harvest (5 kg); an offline save and reconnect (no duplicate); a refused second handover.
- **Figures:** dimensions, quantities and dates agree across story boxes, reading copy, exercises, field materials and the app. Every sum in the variations and capstone was re-worked.
- **IDs:** all four proposed IDs are free and follow the `<module>-l<n>` pattern.
- **Links:** 13 of 14 external URLs load. ARC and DALRRD do not respond; nothing relies on them for a number.
- **Print:** the field cards render as 5 A4 pages (cover + 4), checked in Chromium.
- **Structure:** no skipped heading levels; every table has a header row; quiz answers marked in text, not by emoji; long learner sentences split.

## Known gaps

- **Not seen on screen:** naming chips and **Edit shape**; the Design Studio **Sector** card; **Covered on paper** and calendar names; the signed-in offline message; the **Sold** form; printable downloads; **Site reports**; the sample-farm evidence report; deleting a harvest; editing a buyer entry. Each has an R-number.
- **Not a real phone:** a headless browser at phone size. GPS, TalkBack and slow-network checks are R-8.
- **Not verified externally:** F-11 (spray waiting periods: regulation not opened), F-14 (regional sowing calendars: ARC and DALRRD unreachable), F-20 (UTC+2: secondary sources only).
- **No expert sign-off** of any kind (`EXPERT-REVIEW-LOG.md`).
- **No isiZulu checked by a speaker.** Glossary wording is quoted from the app and unreviewed.
- **No translations** of the new lessons; the translation tests need them (D-3).
- **D8 and D6** fixes are still not on `main`; the lessons teach around both.

## Decisions Rory needs to make before publishing

| # | Decision | Options | Where |
| --- | --- | --- | --- |
| D-1 | Confirm the four lesson IDs | `reading-landscape-l5`, `vegetables-staples-l5`, `market-community-l4`, `market-community-l5` (placement already decided: spread across modules) | `EDITOR-MAP.md` §1 |
| D-2 | Learners who already finished a module | Accept that they won't be sent back · show a "new lesson" notice · re-open the module | §1 (progress is per module) |
| D-3 | Translations of the appended lessons | Write the Sesotho, Xitsonga, Tshivenḓa (and isiZulu source) entries in the same change · agree a placeholder rule and adjust the tests · hold the lessons until translated | §1, §2 |
| D-4 | Module durations | Reading only, 40 / 50 / 60 minutes, fieldwork shown separately (draft) · something else; confirm 150 words a minute | §1 |
| D-5 | Lesson length | Lessons are 2,000–2,700 words; `body` holds 300–600. Split the phone steps into an app guide or linked page · keep long | §2 |
| D-6 | Quiz length | Keep 3 questions · cut to the course's 2 | §2 |
| D-7 | Where the field materials live | Course page · printable download · mentor-only area; and whether marking copies are hidden from learners | §7 |
| D-8 | Practice prices and number style | Keep the practice rand amounts (labelled) or remove them; one house style for 1 000 / 6,0 kg | `EXPERT-REVIEW-LOG.md` FM-1, FM-4 |
| D-9 | Expert sign-off | Who reviews food safety, growing, isiZulu and accessibility, and whether FS-3 and FS-4 should be stricter | `EXPERT-REVIEW-LOG.md` |
| D-10 | Product fixes first, or teach around them | Eight findings; most urgent for learners: no way to remove a duplicate harvest; **Plan vs actual** unavailable in the official sample; D8; the relay card numbers | `DAY-1-JOURNEY-AUDIT.md` §7; `EDITOR-MAP.md` §8 |
| D-11 | Who runs R-1 to R-10 | A signed-in test account with fictional data, on a real Android phone | `REVIEWER-PHONE-CHECKLIST.md` |
| D-12 | "Cascade" companion | Confirm what the ebook is before that outline goes further | `COMPANION-OUTLINES.md` |

## Product follow-ups (not for learners)

Recorded in `DAY-1-JOURNEY-AUDIT.md` §7 and `EDITOR-MAP.md` §4 and §8: in-app guide wording vs screens; relay planner card numbers; **Plan vs actual** unavailable in the sample; **Finish** vs **Done**; two screen-reader names that differ from visible text; D8; the seeded journal note not matched; **Charts** hidden by default; no way to remove a duplicate harvest; no date field on the harvest form; CP-057 (unrounded kg).

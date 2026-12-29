# Split edition (draft for review)

**Status: draft for review. Not published.** Decision D-5 (Rory, 19 December 2026): keep the lesson page short and move the phone steps out. The full drafts in [`../lessons/`](../lessons/) are **unchanged** and stay the editable source, with the reviewer notes. Everything here was generated from them on 19 December 2026; the only new words are the status lines, the short "On the phone" pointer in each body, and rewritten cross-references.

## What goes where

| Full draft section | Goes to | Why |
| --- | --- | --- |
| Title, fieldwork estimate, "You need", "story so far" box | `L*-body.md` header | The course page needs them; lessons 2–4 keep the recap |
| 1. Start here | `L*-body.md` §1 | Plain opening |
| 3. In the field (lesson 4: Before the report) | `L*-body.md` §2 | Field steps |
| 4. On the phone | `L*-app-guide.md` §1 | Phone steps, linked from the lesson. Part letters A, B, … replace 4a, 4b, … |
| 5. What kind of value is this? | `L*-body.md` §4 | A check the grower needs before trusting any number |
| 6. Without signal | `L*-app-guide.md` §2 | All of it is phone steps. The body keeps a one-line reminder |
| 2. The practice garden | `L*-practice.md` §1 | Worked numbers; a learner download (D-7) |
| 7. Practice cases | `L*-practice.md` §2 | Learner download |
| 8. Exercise | `L*-practice.md` §3 | Learner download |
| 9. Mentor checklist (lesson 4 only) | `L4-practice.md` §4 | The partner uses it to check the report |
| Common mistake | `L*-body.md` §5 | A check |
| Facilitator notes | `../field-materials/MENTOR-SESSION-GUIDE.md` §6 | Mentor only |
| Check your understanding | `L*-body.md`, "Quiz" | Goes in the lesson's `quiz` field (3 questions, D-6) |
| Reviewer notes | stay in `../lessons/` | Not for learners |

## Word counts and reading time (D-4 recount)

Counted without the status line, headings markup or claim IDs, at 100 words a minute.

| Lesson | Proposed ID | Body | Quiz | Lesson page | Reading time | App guide |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| 1 · Read the site, then trace the boundary | `reading-landscape-l5` | 610 | 237 | 847 | about 9 min | 583 |
| 2 · From beds and a sowing window to a seasonal plan | `vegetables-staples-l5` | 701 | 298 | 999 | about 10 min | 1077 |
| 3 · Record the real harvest, then hand it over for packing | `market-community-l4` | 687 | 279 | 966 | about 10 min | 1012 |
| 4 · Show what changed, in a report someone else can check | `market-community-l5` | 584 | 291 | 875 | about 9 min | 776 |

Proposed module `durationMins` (reading only, rounded up to 5): **35 / 40 / 40** (was 25 / 30 / 20 in the app; 45 / 60 / 75 for the unsplit drafts). The app guides are read while doing the phone steps, so they count in the fieldwork estimate. See `../EDITOR-MAP.md` §1.

## Rebuilding

If a full draft changes, regenerate these files rather than editing them by hand. From the pack folder:

```
python3 -I split-edition/build-split.py .
```

It rewrites the twelve `L*-*.md` files and prints the word counts. It does not touch the mentor's guide: add `--mentor-notes` to print the facilitator notes, then paste them into `MENTOR-SESSION-GUIDE.md` §6 by hand. Running it on 19 December reproduced the committed files exactly.

The single reading copy of the split edition, [`READING-COPY-SPLIT.md`](READING-COPY-SPLIT.md), is rebuilt from the pack folder with:

```
{ printf '# Split edition: reading copy\n\n**Status: draft for review. Not published.** Generated from `split-edition/` (decision D-5). For each lesson: the course-page body with its quiz, then the app guide, then the practice sheet. Rebuild with the loop in `split-edition/README.md`.\n'; for n in 1 2 3 4; do for k in body app-guide practice; do printf '\n\n---\n\n'; cat split-edition/L$n-$k.md; done; done; } > split-edition/READING-COPY-SPLIT.md
```

## Not checked yet

- Whether a lesson body reads well without the practice garden section. Lesson 2's quiz question 3 (chard, 12 bunches) and the value table still name practice figures; each one is explained where it appears. Review item for the editor.
- The app guides keep the claim IDs and the walked screen names exactly as they were. Rory's phone checks (R-1 to R-10) apply to them unchanged.

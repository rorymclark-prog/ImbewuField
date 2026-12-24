# Grower course writing pack (review edition, 18 December 2026)

**Drafts for review. Not published, not wired into the app.**

Four lessons for a grower using an ordinary phone, carried through one fictional practice garden, **Green Horizon Market Garden** (Pietermaritzburg, KwaZulu-Natal):

1. [Read the site, then trace the boundary](lessons/L1-read-the-site-trace-the-boundary.md)
2. [From beds and a sowing window to a seasonal plan](lessons/L2-beds-and-sowing-window-to-seasonal-plan.md)
3. [Record the real harvest, then hand it over for packing](lessons/L3-record-a-harvest-and-hand-over-for-packing.md)
4. [Show what changed, in a report someone else can check](lessons/L4-show-what-changed-in-a-report.md)

**Placement (decided):** spread across the existing modules, each appended at the end of its module. See [`EDITOR-MAP.md`](EDITOR-MAP.md) §1 for the proposed IDs. Each lesson can be read alone; L2–L4 open with a short "story so far".

The same record runs through all four: a 30 × 30 m traced boundary (0.09 ha) → three 1.2 × 16 m beds → an 8 kg/week lettuce order → 6 kg picked, 4 kg sold, 3 kg handed over → a report that keeps the plan and the records apart.

Each lesson has a plain-language opening, the practice record, short field actions, the phone steps with current screen names, a "what kind of value is this?" table (assumption, forecast or actual record), an offline section, a market-garden and a community-garden case, an exercise with evidence to collect, a common mistake, facilitator notes, and three assessment questions with answers and explanations.

**Start with** [`HANDBACK.md`](HANDBACK.md): what is here, what was checked, known gaps, and the decisions needed before publishing. For a quick pass, use [`TEN-MINUTE-REVIEW-CHECKLIST.md`](TEN-MINUTE-REVIEW-CHECKLIST.md).

**Review edition (Day 3):** [`FIELD-CARDS-PRINT.html`](FIELD-CARDS-PRINT.html) (print-friendly field cards; rebuild with `sh field-materials/field-cards/build-print.sh`), [`EXPERT-REVIEW-LOG.md`](EXPERT-REVIEW-LOG.md), the reconciled [`EDITOR-MAP.md`](EDITOR-MAP.md), the sourced [`FACT-AND-LINK-LEDGER.md`](FACT-AND-LINK-LEDGER.md) and the extended [`GLOSSARY-FOR-ISIZULU.md`](GLOSSARY-FOR-ISIZULU.md).

**Three-day field-readiness review (18 December 2026):** progress is recorded in [`CHECKPOINTS.md`](CHECKPOINTS.md). Day 1 added [`DAY-1-JOURNEY-AUDIT.md`](DAY-1-JOURNEY-AUDIT.md) (what was observed on the public app), [`JOURNEY-MATRIX.md`](JOURNEY-MATRIX.md) (step by step) and [`REVIEWER-PHONE-CHECKLIST.md`](REVIEWER-PHONE-CHECKLIST.md) (what still needs a signed-in or real-phone check). Saved screen text is in `evidence/phone-walk-2026-12-18/`. Day 2 added the [field materials](field-materials/README.md): four field cards, a mentor's session guide, two practice variations and a capstone.
**App fixes (24 December 2026):** the lessons describe the app with PR #1447. Merge that before publishing them; see `CHECKPOINTS.md`.
**Split edition (decision D-5, 19 December 2026):** [`split-edition/`](split-edition/README.md) holds, for each lesson, the short course-page `body`, a linked app guide and a practice sheet, generated from the full drafts.

Also here: [`READING-COPY.md`](READING-COPY.md) (all four lessons in one file), [`EDITOR-MAP.md`](EDITOR-MAP.md), [`FACT-AND-LINK-LEDGER.md`](FACT-AND-LINK-LEDGER.md), [`GLOSSARY-FOR-ISIZULU.md`](GLOSSARY-FOR-ISIZULU.md), [`COMPANION-OUTLINES.md`](COMPANION-OUTLINES.md).

`READING-COPY.md` is generated from the lesson files. Edit the lessons, then rebuild it:

```sh
cd docs/drafts/grower-course-pack-2026-12-17
{ cat reading-copy-header.md; for f in lessons/L*.md; do printf '\n\n---\n\n'; sed 's|`\.\./|`|g' "$f"; done; } > READING-COPY.md
```

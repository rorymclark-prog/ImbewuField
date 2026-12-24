# Editor's map: how the four lessons fit the existing course

**Status: draft for review; reconciled 18 December 2026.** Read against ImbewuField `main` at `f92b4e67` (17 December 2026), then checked on the public app at `b81efdd4` (18 December 2026; `DAY-1-JOURNEY-AUDIT.md`). Sources: `lib/course-modules.ts` (`COURSE_MODULES`) and `lib/course-app-guides.ts` (`APP_GUIDES`, served at `/student/guides/<id>`). Nothing in the application, the course data or the source translations has been changed.

## 1. Where the lessons sit

The existing course teaches **why and how in the field** (modules) and **which buttons to press** (app guides). The four new lessons sit between the two: one practice garden carried from field to phone to report, with the value types (assumption, forecast, actual record) kept apart.

**Decision (Rory, 17 December 2026): spread the lessons across the existing modules.** Each lesson goes at the **end** of its module under a new ID. Appending keeps every existing lesson ID unchanged, so lesson-level material keyed on those IDs (translation drafts, decks, audio and image briefs, `relatedLessonIds`) stays attached to the right lesson.

**How progress is saved (corrected 18 December 2026).** An earlier draft of this map said progress is stored per lesson in `lib/task-board.ts`. That was wrong: that file keeps task ticks. Course progress is stored **per module**: `app/student/page.tsx` toggles the module ID in the learner's `course_progress` record, and `lib/course-gating.ts` (`isModuleComplete`) unlocks the next module from it. So:
- adding a lesson cannot corrupt anyone's saved progress;
- a learner who has already ticked *Reading the Landscape*, *Vegetables and Staple Crops* or *Market Gardening & Community* as done will **not** be sent back to the new lesson. **Decided (D-2):** keep the module done and show a "New lesson added" notice; this needs a small app change.

**Translations must keep pace (found 18 December 2026).** About 14 test assertions require a translated module to have the same number of lessons as the English module, for example `tests/course-content.test.ts:39` and `tests/course-translation-drafts-st-reading-landscape.test.ts:50` (*all four source lessons must be represented*). Draft translations exist for all three affected modules (Sesotho, Xitsonga, Tshivenḓa; isiZulu sources in `lib/course-translation-draft-sources-zu.ts`). Appending a lesson in English alone would fail those tests. **Decided (D-3): hold until translated.** The lessons are not published until draft translations exist for every language that already covers those modules, so the tests stay as they are.

**IDs checked (18 December 2026).** None of the four proposed IDs appears anywhere in `app/`, `components/`, `lib/` or `tests/`, and each is the next free number in its module's `<module>-l<n>` pattern.

| New lesson | Module | Proposed ID (append) | Comes after | Builds on (proposed `relatedLessonIds`) | Pairs with app guides |
| --- | --- | --- | --- | --- | --- |
| **L1** Read the site, then trace the boundary | *Reading the Landscape* | `reading-landscape-l5` | `reading-landscape-l4` Making a Simple Site Map | `reading-landscape-l1`, `-l2`, `-l3`, `-l4`, `intro-permaculture-l3` | MAPPING, DESIGN |
| **L2** From beds and a sowing window to a seasonal plan | *Vegetables and Staple Crops* | `vegetables-staples-l5` | `vegetables-staples-l4` Observe and Manage Pests and Disease | `vegetables-staples-l1`, `-l2`, `soil-health-l3`, `reading-landscape-l5` | CROP_PLAN, OFFLINE |
| **L3** Record the real harvest, then hand it over for packing | *Market Gardening & Community* | `market-community-l4` | `market-community-l3` Building Community Food Networks | `market-community-l1`, `-l2`, `water-harvesting-l4`, `vegetables-staples-l5` | HARVEST, SALES, PAPER_SALES, OFFLINE |
| **L4** Show what changed, in a report someone else can check | *Market Gardening & Community* | `market-community-l5` | `market-community-l4` (L3) | `market-community-l1`, `-l3`, `market-community-l4` | CHARTS, EXPORT, EVIDENCE |

**Keeping the practice record continuous.** Spread out, a learner may meet L2 weeks after L1, or open L3 without L2. So:
- L2, L3 and L4 each start with a short **"The story so far"** box that restates the Green Horizon record up to that point. Each lesson can be read alone.
- The `relatedLessonIds` above link each lesson back to the previous one, so the chain stays one tap away.
- The practice garden itself does not depend on order: the **Market garden example** page always starts from the same 6 kg / 4 kg / 3 kg records.

**Module durations (decided by Rory, D-4).** `durationMins` counts **reading time only**. Fieldwork is shown in each lesson as a **separate estimate** and is not added to the module total. Reading time is estimated from the learner-facing words (lesson text without the status line, facilitator notes or reviewer notes) at **100 words a minute**, to allow for growers reading in a second language. Each module total is rounded up to the next 5 minutes.

| Module | Current `durationMins` (`lib/course-modules.ts`) | New lesson(s) | Reading estimate (min), split edition | Proposed `durationMins` | Fieldwork, separate estimate (not in the total) |
| --- | --- | --- | --- | --- | --- |
| Reading the Landscape | 25 (line 178) | `reading-landscape-l5` (847 words: body 610 + quiz 237) | ≈9 | **35** | 45–60 min at the site + 20–30 min on the phone |
| Vegetables and Staple Crops | 30 (line 611) | `vegetables-staples-l5` (999 words: body 701 + quiz 298) | ≈10 | **40** | 30–45 min at the beds + 30–40 min on the phone |
| Market Gardening & Community | 20 (line 1250) | `market-community-l4` (966 words: body 687 + quiz 279), `market-community-l5` (875 words: body 584 + quiz 291) | ≈10 + ≈9 | **40** | 30–60 min picking + 20–30 min phone; 30–45 min at a table |

**Recounted after the D-5 split (19 December 2026).** The counts are for the lesson page as it would appear in the course: the `body` text in `split-edition/L*-body.md` (with the "story so far" box) plus the three quiz questions, without the status line or claim IDs. The app guides (about 600–1050 words each) are read while doing the phone steps, so their time sits inside the phone fieldwork estimate, not in `durationMins`. The full drafts would have given 45 / 60 / 75; those figures are superseded. The field cards give the same fieldwork estimates.

**Order inside *Market Gardening & Community*.** L3 and L4 now come after *Building Community Food Networks*, not between Record-Keeping and Selling Surplus. That keeps existing IDs stable. *Record-Keeping* (`-l1`) still introduces the habit; L3 is its phone and handover version.

## 2. Format: what changes when the lessons go into `COURSE_MODULES`

| `Lesson` field | Existing lessons | New lessons (draft) | Conversion note |
| --- | --- | --- | --- |
| `title` | Title, then a colon and subtitle | Same style | Use as written |
| `body` | Plain paragraphs, about 300–600 words | about 2000–2700 learner-facing words each (counted 18 December), with tables, steps and boxes | **Too long for `body`. Decided (D-5): split, done 19 December in `split-edition/`.** `body` = plain opening, field actions, *What kind of value is this?* and the common mistake (584–701 words). Phone steps and offline steps → `L*-app-guide.md`. Practice garden, cases and exercise → `L*-practice.md` (learner download). Facilitator notes → mentor's guide §6. |
| `keyPoints` | 4 | none in the draft | Proposed below (§3) |
| `quiz` | **2** questions, 4 options, `correct` index, `rationale` | **3** questions, 4 options, answer marked *(correct answer)* in text, and explanation | Same shape. **Decided (D-6): keep 3.** `correct` is the 0-based index (B = 1, C = 2). |
| `infographicUrl/Alt` | Most lessons | none | Not produced. Antigravity's prototypes may supply visuals. |
| `videoUrl` | Some | none | — |
| `relatedLessonIds` | Some | — | Proposed in §1 |
| Translations | `lib/course-translation-drafts*.ts` per language | English only | New entries needed for each language; none written. Tests require equal lesson counts per translated module (§1), so the entries, or an agreed placeholder, must land in the same change. See `GLOSSARY-FOR-ISIZULU.md`. |

## 3. Proposed `keyPoints` (four per lesson)

**L1**
1. Walk the site before you trace it: sun, water, wind, access, hazards.
2. A traced line is a planning outline, not a legal boundary.
3. The map shows area in hectares: 0.09 ha = 900 m².
4. Open the map once with signal and prepare fieldwork before going out.

**L2**
1. A plan is what you expect; every number in it is a forecast or an assumption.
2. Check sowing months against the seed packet and local conditions, not one calendar.
3. Enough on paper (or **Covered on paper**, where shown) is not a promise to a buyer.
4. List each estimate with where it came from.

**L3**
1. Record what the scale shows, on picking day.
2. Keep picked, sold and handed-over amounts as separate records.
3. Clean hands, clean crates, shade, and only drinking-quality water on produce.
4. Offline saves wait on the phone; don't enter them twice. A saved harvest can't be deleted on the current app.

**L4**
1. A useful report lets someone else check each number.
2. Show before, after and evidence for each change.
3. Never add a forecast to an actual total.
4. Review a report for accuracy and privacy before sharing it.

## 4. Where the in-app guides and the screens differ

The lessons use the **screen** wording. These guide texts would teach a learner to look for a label that is not there. They are product follow-ups, not lesson edits.

| Guide | Guide says | Screen shows (source) | Lesson affected |
| --- | --- | --- | --- |
| MAPPING | "Finish" | **Done** (`lib/i18n.tsx` `drawFinishButton`) | L1 |
| MAPPING | (area units not stated) | Area in **ha** only | L1 |
| HARVEST | "Crop → Kg harvested" | **Produce / product**, **Quantity picked** + **Unit** (`components/MyRecords.tsx`) | L3 |
| HARVEST | (no mention) | **No date field**; the real date is set via **Link recorded harvest** → **Actual harvest date** | L3, L4 |
| CROP_PLAN | "Year one / Year two" written as if they were controls | They are **band headings** | L2 |
| EVIDENCE | "Saved sites & reports" | Page title **Site reports**, choices **Saved sites** / **Saved reports** | L4 |
| EVIDENCE | **Download evidence report** | Only on the sample farm (`/samples/farm`) | L4 |
| OFFLINE | "Offline & sync" | **Saved on this device** (page), **Saved on this phone** (nav), **Offline and sync** (drawer) | All |

## 5. Overlaps to watch

- **`reading-landscape-l4`** teaches a paper site map. L1 reuses that and adds the phone tracing. Keep the paper step; it is the offline fallback.
- **`intro-permaculture-l3`** teaches sectors. L1 only points to Design Studio's **The land's energies** and says to confirm on site.
- **`water-harvesting-l4`** owns greywater. L3 gives **no** greywater irrigation advice and only says greywater never touches produce. Keep it that way.
- **`soil-health-l3`** owns mulching. L2 mentions mulch for water only, with one extension source.
- **`market-community-l1`** already says "Write down every harvest as it happens… note where each went." L3 is the phone version of the same habit. The two agree.
- **`vegetables-staples-l1`** gives the 1–1.2 m bed width that Green Horizon uses (1.2 m).

## 6. Confusion points from the audits, and where each lesson handles them

| Audit finding | What a learner may get wrong | Handled in |
| --- | --- | --- |
| CP-047, D6 (country hold; D6 hint not on `main`) | Thinks the plan is broken | L2 §4b, facilitator notes |
| CP-048 (calendar far down on a phone) | Never finds the calendar | L2 §4c–4d (steps 7–15), facilitator notes |
| CP-049 (two panels titled "Harvest targets") | Edits the wrong one | L2 §4f (steps 22–24) |
| CP-057 (unrounded kg) | Copies long decimals into reports | L4 checklist (via "record IDs and dates") — not addressed directly; see handback |
| CP-068/069 (several "how much" figures) | Picks the biggest | L2 §5 |
| CP-070/071 (repeated rows) | Counts a harvest twice | L3 common mistake and §6 (offline double entry); Variation A task 3 |
| CP-072 ("Unknown" shown many times) | Reads "Unknown" as zero | L4 §5 rule: no record = not an actual |
| CP-073–083, CP-097 (calendars by region) | Trusts the app's month | L2 §3 box, Q2 |
| CP-079 (coverage statuses) | Reads "Covered on paper" as a promise | L2 §4f step 23, common mistake, Q1 (the practice garden does not show the status: O-12) |
| D8 (offline page showed Home; fixed in PR #1447) | Thinks data is lost | Every lesson's offline section |
| Day 1 walk (O-11) | Trusts an automatic plan that found 0 kg | L2 §4e step 18 (deliberate missed step) |
| Day 1 walk (O-16) | Can't find **Link recorded harvest** | L3 §4b box |
| Day 1 walk (O-22) | No **Charts** tab | L4 §4a box |

## 7. Lessons, field materials and assessment

| Lesson (proposed ID) | Field card | Mentor guide | Practice variation | Capstone part | Recovery |
| --- | --- | --- | --- | --- | --- |
| L1 `reading-landscape-l5` | Card 1 | §3 Lesson 1; checklist 1–4 | A task 1; B task 1 | Part 1 | R1, R5 |
| L2 `vegetables-staples-l5` | Card 2 | §3 Lesson 2; checklist 5–7 | A task 2; B tasks 2, 7 | Part 2 | R2, R5 |
| L3 `market-community-l4` | Card 3 | §3 Lesson 3; checklist 8–11 | A tasks 3–6; B tasks 3–6, 8 | Part 3 | R3 |
| L4 `market-community-l5` | Card 4 | §3 Lesson 4; checklist 12 | A task 7; B task 7 | Part 4 | R4, R5 |

All field materials are in `field-materials/`. They are drafts like the lessons and would need the same decisions before publishing: where they live (course page, printable download, mentor-only area), and whether the learner and marking copies are separated by role.

## 8. Product findings that affect the lessons

These are recorded in `DAY-1-JOURNEY-AUDIT.md` §7, outside this writing lane. If the app changes, update the lesson lines listed.

**Updated 24 December 2026:** the four rows marked *fixed* describe the app with PR #1447. The lesson lines are already changed to match, checked on its preview build (O-28 to O-31). **Don't publish these lessons before PR #1447 is live**; the public app still shows the old behaviour until then.

| Finding | Lesson lines that depend on it |
| --- | --- |
| Relay planner card numbers (O-06): *fixed, O-28* | L2 §4a box, §5 paragraph |
| Plan vs actual unavailable in the official sample (O-23): *fixed, O-29* | L4 §4a step 5 |
| Finish / Done wording (O-03) | L1 §4 intro, mentor guide |
| Screen-reader names differ from visible text (O-16, O-19) | Mentor guide accessibility note |
| D8 offline fallback (O-21): *fixed, O-31* | Every lesson's offline section |
| Seeded journal note not matched (O-19) | L4 §4c step 17 |
| Charts hidden for growers by default (O-22) | L4 §4a box, card 4 step 6, recovery R5 |
| No way to remove a duplicate harvest (source): *fixed, O-30* | L3 §6, card 3 step 11, Variation A, recovery R3 |

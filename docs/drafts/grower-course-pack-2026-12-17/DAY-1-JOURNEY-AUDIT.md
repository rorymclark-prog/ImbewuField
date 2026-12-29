# Day 1 · Learner journey audit

**Status: draft for review, 18 December 2026.** This records what was observed when the four lessons were followed as one grower on a phone-sized screen, what could not be observed, and what was corrected.

## 1. What was checked, and how

| Item | Detail |
| --- | --- |
| Lesson source | Branch `claude/blissful-pasteur-1c4ne6` at `99135713`. The lessons were first written against `main` at `f92b4e67`. |
| Current main | `b81efdd4`. The 13 commits since `f92b4e67` change the Rivier Uitsig sample, field-study scenes and CI helpers. None touch a file the lessons describe (checked with `git diff --name-only f92b4e67 b81efdd4`). |
| Public app | `https://imbewufield.vercel.app`. GitHub's Production deployment record shows `b81efdd4`, so the public app was running current main. |
| Device | Headless Chromium, 360 × 740 px, touch, mobile, `en-ZA`. Not a real phone. |
| Data | The official **Market garden example** (Green Horizon, fictional). No account, no sign-in, no real grower or customer records. All practice edits stayed in the browser tab. |
| Method | Scripted taps and reads, saving the page text at each step. The scripts are in `evidence/phone-walk-2026-12-18/walk-scripts.txt` so a reviewer can re-run them. |

## 2. What was observed (O-numbers)

These are things seen on screen on 18 December 2026, quoted exactly. The lessons and ledger cite them as [O-xx].

| ID | Where | Observed |
| --- | --- | --- |
| O-01 | Market garden example | First view has one button, **Open market garden workspace**. After it the page reloads and shows *Weekly veg box target*, the 8 kg request for the week of 2 November 2026, and the buttons **Open crop plan**, **Try the lettuce cycle**, **Open the map**, **Edit the beds**, **Open the task planner**, **Open the field journal**, **View harvest and sales**, **Reset practice workspace**. |
| O-02 | Map | *Saved on this device only.* **Find your land** opens tools: **Add to my map**, **Locate me**, **Save place**, *PLACES · 1*, *PARCELS · 1* with **0.09 ha**. |
| O-03 | Map, drawing | Hint: *Mark each corner of your land — tap the map, or centre the crosshair and tap Add corner*. Buttons **Cancel**, **Undo**, **GPS**, **Add corner**, **Done**. After one corner: *1 corner marked — add 2 more, then tap Finish* (the button still says **Done**). |
| O-04 | Map, drawing | With one corner, a single **Cancel** tap discarded the drawing; no *Discard?* step. Source: the confirmation only arms with 3 or more corners, for 3 seconds (`components/Map.tsx:3002`). |
| O-05 | Crop plan | **Green Horizon production plan**. A1 · Salad greens, 19.2 m², Lettuce, *Worked example · field entry 1 Oct 2026 · pick 2 Nov 2026 – 4 Nov 2026*, *Estimated 11.52 kg for the cycle. Review before saving.* A2 · Roots: *Saved sowing month · October. Picking dates and yield are unknown.* B1 chard also shows *Estimated 11.52 kg*. |
| O-06 | Market garden example | A *Practice relay planner · Beds A1–A4* card: *Sowing all four 16 kg lettuce beds on Day 1 floods week 7 with 32 kg*. This conflicts with Green Horizon's three beds and with its own arithmetic (4 × 16 ≠ 32). |
| O-07 | Crop plan | Before the country is saved, bed rows and **+ crop** are hidden. After **South Africa** + tick + **Save country details**: *Country details saved for this sample session only.* and *Saved country: South Africa. This is the grower's description, not local agronomy approval.* |
| O-08 | Crop plan | After the country: headings *YEAR ONE — FROM THIS MONTH* and *YEAR TWO — REPEAT CROPS; CHECK PLANT AGES*, and **+ crop** on each bed row. |
| O-09 | Add a crop | **Add a crop** list: *Twelve dots = Jan to Dec. Green marks the months you can sow that crop in this site's rainfall pattern.* Lettuce form: general spacing and timing notes, variety references, **Sow month**, *Conservative harvest window*, **How much of the bed?** with **Whole bed** or *Split this bed (intercrop or stagger a succession)?*, **This is already growing (not a new planting)**, **Add to bed**. |
| O-10 | Crop plan | *Climate area: Growing area not resolved.* Water, frost, sun and drainage *not recorded*. Ten-year projection shows *38.4 kg* a year from Dec 2027. No calendar name such as *Hot area, no frost*. |
| O-11 | Practice lettuce cycle | **Check saved design** → **Load practice inputs** → **Review automatic crop plan** with no bed confirmed: *Search result: with gaps*, *Estimated gross capacity: 0 kg*. With **I confirm availability for A1** ticked: *Search result: ready*, *Buyer demand: 8 kg over 7 days. Gross estimated cycle capacity needed: 10 kg*, *192 estimated plants; 11.52 kg for this whole cycle*, field entry 2026-10-01, picking ends (exclusive) 2026-11-05, field clear 2026-11-06, next entry 2026-11-10, *excess: ≈1.52 kg*. **Save all 1 planned crop cycles** → *Saved plan as accepted · field entry 1 Oct 2026 · picking 2 Nov 2026 – 4 Nov 2026*. |
| O-12 | Weekly orders | Lettuce: *Requested 8 kg · Planned quantity unknown · Quantity gap unknown*. Chard: *Planned 12 bunches* (week from 9 Nov), *Planned 0 bunches · Planning gap of 12 bunches* (week from 16 Nov). Carrots: *Requested 6 bunches*. *Harvest targets · 3 Your buyer-demand records* (before country) / *Plan from weekly demand* (after). No **Covered on paper** status anywhere in the practice garden. |
| O-13 | Take this plan with you | Phone shows **Share the plan (PDF)** and **Add 3 tasks to calendar**. |
| O-14 | My records | Tabs **Picked**, **Sold**, **Spent** (no Charts in *Simple*). **Log production**, **Produce / product**, **Quantity picked**, **Unit** (kg, eggs, jars, bags, crates, bunches, trays, items). *RECENT HARVESTS · Lettuce · 02 Nov 2026 · 6,0 kg*. |
| O-15 | My records | Save with no quantity: *Enter a product and a quantity greater than zero.* A 5 kg save shows *18 Dec 2026*. Offline (browser network off): header shows *Offline*; a 2 kg save appears at once; no *saved on your phone* message. After reconnecting: no duplicate rows; total *13,0 kg*. |
| O-16 | Task Planner | Before the cycle is saved: *No saved dated cycles can supply work here.* After: **Link recorded harvest** → **Link an existing harvest**, option *Lettuce · 6 kg · entered 2026-11-02 (UTC)*, **Actual harvest date**, tick, **Link harvest record** (disabled until ticked) → *DEMO harvest linked to this sample crop cycle.* The tick's screen-reader name is *Confirm harvest belongs to this crop cycle*, not its visible text. |
| O-17 | Buyer fulfilment | Weekly order review, lettuce, week 2026-11-02: *Ordered 8 kg · Planned Unknown · Harvested in this garden Unknown · Allocated to this order Unknown · Recorded delivery 3 kg*; *Delivery · 2026-11-02 · 3 kg · Checked*. |
| O-18 | Buyer fulfilment | A second delivery against the 4 kg sale in the same week: *This record already has an entry in the selected week. Edit the existing entry.* |
| O-19 | Crop progress report | **Crop progress reports** → **Download report** (screen-reader name *Download progress report for …*) → *Progress report downloaded. Review it before sharing.* File `DEMO-crop-progress-report.html`: bed area 19.2 m², planned dates, *Recorded work: No journal observations matched the current plan*, *Actual harvest: 2026-11-02 · 6 kg · green-horizon-example-harvest*, *Field entry to first pick: 32 days · Grower estimate*. |
| O-20 | Offline page | **Saved on this device**, *Before you leave signal*, **Prepare fieldwork on this device** (*Stay signed in on this device.*), *Saved entries waiting to send*, *Nothing waiting to send. My Records saves separately.*, *What stays available*, *Clearing site data removes downloads and unsent fieldwork.* After preparing: *Pages and available fieldwork records are saved on this device. Test reopening without signal before travelling.* |
| O-21 | Offline navigation | With the network off, opening `/samples/rivier-uitsig` (never opened in that browser) showed the Home page, title *Home — ImbewuField*, under the Rivier Uitsig address. This is the known D8 issue, still present on main. |
| O-22 | Charts | Growers start on *Simple*. **Home → Settings → HOW MUCH TO SHOW → All tools**, then the tab bar's **Records**, shows **Charts**. Loading the page by address instead reset the practice workspace setting. |
| O-23 | Plan vs actual | *Plan comparison unavailable. A saved planting has a bed identifier used by more than one design. Its planning source must be resolved before a finance forecast can be shown.* Then *Picked & sold still shows your recorded quantities. No forecast is counted as a recorded harvest.* Also *Entries land in the month you recorded them. There is no date field on the logging forms yet…* |
| O-24 | Farm reports | **Production & finance reports** opens **Farm reports**: **Reporting period** Month / Season / Calendar year; **Compare recorded totals** No comparison / Previous calendar period / Same calendar period last year. |
| O-25 | Site reports | `/reports` without signing in redirects to **Sign in** (`/login?from=%2Freports`). |
| O-26 | Daily handover | **Daily harvest and buyer handover**, **View date (UTC)**, **Previous day**, **Next day**, **Today**, **Picking plan**, **Checked harvest**, **Buyer handovers**, *A request window does not set a handover date.*, **Download printable day**: all present. |

## 3. What needs signed-in access or a separate check

| Flow | Why not observed | Checklist item |
| --- | --- | --- |
| Map naming chips, **Save name**, **Edit shape**, **Discard?** with 3+ corners | Scripted taps placed one corner; naming not reached | R-1 |
| Design Studio **Sector** card | Needs stepping through the design wizard | R-2 |
| **Covered on paper** statuses and calendar names | Not shown for the practice garden's fictional estimates | R-3 |
| Signed-in offline harvest message | Practice records never leave the tab | R-4 |
| **Sold** form, printable packing sheet and day | Not exercised | R-5 |
| **Site reports**, **Export PDF** | Need sign-in | R-6 |
| Sample-farm evidence report, Farm reports offline note | Not exercised | R-7 |
| Real phone: GPS corner, screen reader, low data | Headless browser only | R-8 |

## 4. Proposed lesson IDs and saved progress

| Check | Finding |
| --- | --- |
| Are the proposed IDs free? | Yes. `reading-landscape-l5`, `vegetables-staples-l5`, `market-community-l4` and `market-community-l5` appear nowhere in `app/`, `components/`, `lib/` or `tests/`. |
| Do they follow the pattern? | Yes: `<module>-l<n>`, next free number. Reading the Landscape ends at `-l4`; Vegetables and Staple Crops at `-l4` (*Observe and Manage Pests and Disease*); Market Gardening & Community at `-l3`. |
| How is progress saved? | **Per module, not per lesson.** `app/student/page.tsx` toggles a module ID in the learner's `course_progress` records; `lib/course-gating.ts` (`isModuleComplete`) unlocks the next module from that tick. The earlier editor's map wrongly cited `lib/task-board.ts`; that store holds task ticks. Corrected. |
| What does that mean? | Adding lessons does not break anyone's saved progress. But a learner who already ticked a module as done will **not** be sent back to the new lesson. Rory's decision (see `HANDBACK.md`). |
| What else keys on lesson IDs? | Lesson-level content and tests: translation drafts (Sesotho, Xitsonga and Tshivenḓa exist for all three modules; isiZulu sources in `lib/course-translation-draft-sources-zu.ts`), course decks, audio and image briefs. 14 test assertions require a translated module to have the **same number of lessons** as the English module (for example `tests/course-content.test.ts:39`). Appending a lesson therefore needs a translation entry, or an agreed placeholder, for every existing translation of that module in the same change. |
| Module durations | `durationMins` is per module and drives the learner's "minutes left" total: Reading the Landscape 25, Vegetables and Staple Crops 30, Market Gardening & Community 20. Proposed new values are in `EDITOR-MAP.md`. |

## 5. Consistency of figures across the story

Every dimension, quantity and date in the Green Horizon story was tabulated across the four lessons and compared with what the app showed. They agree:

| Figure | Lessons | App (observed) |
| --- | --- | --- |
| Boundary | 30 m × 30 m = 900 m² = 0.09 ha | *PARCELS · 1 · 0.09 ha* (O-02) |
| Beds | 3 × 1.2 m × 16 m = 3 × 19.2 m² = 57.6 m² | 19.2 m² each (O-05) |
| Lettuce cycle | 19.2 × 0.6 = 11.52 kg; 19.2 × 10 = 192 plants | *11.52 kg*, *192 estimated plants* (O-05, O-11) |
| To pick | 8 kg ÷ 0.8 = 10 kg | *capacity needed: 10 kg* (O-11) |
| Dates | Field entry 1 Oct + 32 days = 2 Nov; pick 2–4 Nov; clear 6 Nov; next 10 Nov | Same (O-11) |
| Records | 6 kg picked, 4 kg sold for R100, 3 kg handed over, all 2 Nov 2026 | Same (O-14, O-17, O-19) |
| Chard | 12 bunches, then 0 | Same (O-12) |

The only conflicting figure is in the app itself: the relay planner card (O-06).

## 6. Corrections made to the lessons

| Lesson | Correction | Evidence |
| --- | --- | --- |
| L1 | Added **Open market garden workspace** and the pre-traced 0.09 ha parcel | O-01, O-02 |
| L1 | Corner tapping, the corner-count hint and the **Finish**/**Done** mismatch | O-03 |
| L1 | **Cancel** rule rewritten (fewer than 3 corners discards at once); Q3 replaced | O-04 |
| L1–L4 | Offline known issue stated as observed; prepare-fieldwork wording | O-20, O-21 |
| L2 | Workspace step; country confirmation now required before **+ crop**; sample message | O-01, O-07 |
| L2 | **Add a crop** list and **How much of the bed?** (Whole bed / Split) | O-09 |
| L2 | Calendar step replaced: Green Horizon shows *Growing area not resolved* | O-10 |
| L2 | New section: practice lettuce cycle, with a deliberate missed step | O-11 |
| L2 | **Covered on paper** no longer claimed for Green Horizon; 80% marketable explained | O-11, O-12 |
| L2 | **Share the plan (PDF)**; relay card warning; extra "how much" figures | O-06, O-10, O-13 |
| L3 | Units list (*items*), decimal comma, missing-quantity message, entry date | O-14, O-15 |
| L3 | Save the cycle before **Link recorded harvest**; option wording; success message | O-16 |
| L3 | Weekly order review numbers; second-drop refusal and **Edit buyer entry** | O-17, O-18 |
| L3 | Offline: practice garden behaviour vs signed-in message | O-15 |
| L3, L4 | "Story so far" no longer says Green Horizon showed **Covered on paper** | O-12 |
| L4 | **All tools** needed for **Charts**; observed *Plan comparison unavailable* reason | O-22, O-23 |
| L4 | **Production & finance reports** → **Farm reports** | O-24 |
| L4 | Progress report columns and journal-match line | O-19 |
| L4 | Site reports need sign-in | O-25 |

The step-by-step version is `JOURNEY-MATRIX.md`.

## 7. Product findings (for the app team, not for learners)

These are outside this writing lane. They are recorded so the lessons can be updated if they change.

1. **Relay planner card numbers** (O-06): four 16 kg beds vs Green Horizon's three; 4 × 16 ≠ 32.
2. **Plan vs actual unavailable in the official sample** (O-23): the sample's own planting trips the "bed identifier used by more than one design" guard.
3. **Finish / Done** (O-03): the drawing hint says *tap Finish*; the button says **Done**.
4. **Screen-reader names differ from visible text** (O-16, O-19): the harvest-link tick and **Download report**. This conflicts with the usual "label in name" accessibility rule (WCAG 2.5.3).
5. **D8 offline fallback** (O-21) still shows Home under another page's address.
6. **Seeded journal note not matched** (O-19): the practice report says no journal observations matched, though the sample has a "First lettuce pick" note.
7. **Charts hidden for growers by default** (O-22): Lesson 4 now says how to switch; the in-app Charts guide may need the same step.
8. **No way to remove a duplicate harvest** (found on Day 2, source only): the **Recent harvests** list has no edit or delete control; `deleteProduction` in `lib/db/queries.ts` has no caller, while sales and expenses have a two-tap delete in `app/records/page.tsx`. The offline guidance tells growers not to save twice; a grower who does has no fix. Reviewer checklist R-9.

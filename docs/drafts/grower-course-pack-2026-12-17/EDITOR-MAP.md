# Editor's map: how the four lessons fit the existing course

**Status: draft for review.** Read against ImbewuField `main` at `f92b4e67` (17 December 2026): `lib/course-modules.ts` (`COURSE_MODULES`) and `lib/course-app-guides.ts` (`APP_GUIDES`, served at `/student/guides/<id>`). Nothing in the application, the course data or the source translations has been changed.

## 1. Where the lessons sit

The existing course teaches **why and how in the field** (modules) and **which buttons to press** (app guides). The four new lessons sit between the two: one practice garden carried from field to phone to report, with the value types (assumption, forecast, actual record) kept apart.

| New lesson | Builds on these course lessons | Pairs with these app guides | Suggested placement |
| --- | --- | --- | --- |
| **L1** Read the site, then trace the boundary | `reading-landscape-l1` Understanding Water Flow · `reading-landscape-l2` Sun Angles, Shade, and Aspect · `reading-landscape-l3` Wind, Frost, and Topography · `reading-landscape-l4` Making a Simple Site Map · `intro-permaculture-l3` Zones and Sectors | MAPPING, DESIGN | After `reading-landscape-l4`, as its applied phone step |
| **L2** From beds and a sowing window to a seasonal plan | `vegetables-staples-l1` Preparing and Planting Your Beds · `vegetables-staples-l2` Succession Planting and Intercropping · `soil-health-l3` Mulching and Cover Crops | CROP_PLAN, OFFLINE | After `vegetables-staples-l2` |
| **L3** Record the real harvest, then hand it over for packing | `market-community-l1` Record-Keeping · `market-community-l2` Selling Surplus · `water-harvesting-l4` Greywater: Check Before Reuse (for the water rule only) | HARVEST, SALES, PAPER_SALES, OFFLINE | Between `market-community-l1` and `-l2` |
| **L4** Show what changed, in a report someone else can check | `market-community-l1` Record-Keeping · `market-community-l3` Building Community Food Networks | CHARTS, EXPORT, EVIDENCE | After `market-community-l3`, as the course's closing exercise |

**Two placement options for the editor:**
- **A. A short applied module** ("From field to record", four lessons) after *Market Gardening & Community*. This keeps the existing modules unchanged and makes the practice garden one continuous story. **Recommended.**
- **B. Spread** each lesson into its module as above. This keeps topics together but breaks the single practice record across modules.

## 2. Format: what changes when the lessons go into `COURSE_MODULES`

| `Lesson` field | Existing lessons | New lessons (draft) | Conversion note |
| --- | --- | --- | --- |
| `title` | Title, then a colon and subtitle | Same style | Use as written |
| `body` | Plain paragraphs, about 300–600 words | about 2,200–2,500 words, with tables, steps and boxes | **Too long for `body`.** Use sections 1 and 3 (plain opening + field actions) as `body`. Move the phone steps to an app guide or a linked page. Move facilitator notes out of the learner view. |
| `keyPoints` | 4 | none in the draft | Proposed below (§3) |
| `quiz` | **2** questions, 4 options, `correct` index, `rationale` | **3** questions, 4 options, answer and explanation | Same shape. Either keep 3, or keep Q1 and Q3 of each. `correct` is the 0-based index (B = 1, C = 2). |
| `infographicUrl/Alt` | Most lessons | none | Not produced. Antigravity's prototypes may supply visuals. |
| `videoUrl` | Some | none | — |
| `relatedLessonIds` | Some | — | Proposed in §1 ("Builds on") |
| Translations | `lib/course-translation-drafts*.ts` per language | English only | New entries needed for each language; none written. See `GLOSSARY-FOR-ISIZULU.md`. |

## 3. Proposed `keyPoints` (four per lesson)

**L1**
1. Walk the site before you trace it: sun, water, wind, access, hazards.
2. A traced line is a planning outline, not a legal boundary.
3. The map shows area in hectares: 0.09 ha = 900 m².
4. Open the map once with signal and prepare fieldwork before going out.

**L2**
1. A plan is what you expect; every number in it is a forecast or an assumption.
2. Check sowing months against the seed packet and local conditions, not one calendar.
3. "Covered on paper" is not a promise to a buyer.
4. List each estimate with where it came from.

**L3**
1. Record what the scale shows, on picking day.
2. Keep picked, sold and handed-over amounts as separate records.
3. Clean hands, clean crates, shade, and only drinking-quality water on produce.
4. Offline saves wait on the phone; don't enter them twice.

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
| CP-047, D6 (country hold; D6 hint not on `main`) | Thinks the plan is broken | L2 §4 box, facilitator notes |
| CP-048 (calendar far down on a phone) | Never finds the calendar | L2 §4 step 8, facilitator notes |
| CP-049 (two panels titled "Harvest targets") | Edits the wrong one | L2 §4 step 11 |
| CP-057 (unrounded kg) | Copies long decimals into reports | L4 checklist (via "record IDs and dates") — not addressed directly; see handback |
| CP-068/069 (several "how much" figures) | Picks the biggest | L2 §5 |
| CP-070/071 (repeated rows) | Counts a harvest twice | L3 common mistake (offline double entry) |
| CP-072 ("Unknown" shown many times) | Reads "Unknown" as zero | L4 §5 rule: no record = not an actual |
| CP-073–083, CP-097 (calendars by region) | Trusts the app's month | L2 §3 box, Q2 |
| CP-079 (coverage statuses) | Reads "Covered on paper" as a promise | L2 common mistake, Q1 |
| D8 (offline page shows Home; fix not on `main`) | Thinks data is lost | Every lesson's offline section |

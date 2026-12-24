# Fact-and-link ledger

**Status: draft for review.** Every material claim in the four lessons about crops, water, food safety, mapping or the app appears here once. Each row has an ID, where the claim is used, its status and its source. Lessons cite these IDs as `[F-xx]` in their reviewer notes.

Claims are checked against three kinds of source:
- **External.** I opened the page or PDF myself on 17 December 2026 and quote it word for word. A Sonnet research agent opened them first; I re-opened GPS.gov, FAO T0073E ch. 5, FAO ae075e ch. 11, R638 and the WRC paper and confirmed the quotes.
- **App.** I read the ImbewuField source on `main` at `f92b4e67` (17 December 2026). File paths are given.
- **Not verified.** The source was unreachable, or no credible source was found. These claims are kept **qualitative** in the lessons and listed for agronomist review.

The status column uses these values:
- **Supported**: the source says it.
- **Partly supported**: the lesson wording is narrower than, or adapted from, the source. The adaptation is stated.
- **Inference**: my reasoning from a source. Shown so a reviewer can disagree.
- **Not verified**: a source is still needed.

## A. Food safety and handling

| ID | Claim as used in the lessons | Used in | Status | Source and exact passage |
| --- | --- | --- | --- | --- |
| F-01 | Pick in the coolest part of the day: early morning, or late afternoon. | L3 | Supported | FAO, *Post-harvest management of fruit and vegetables*, manual T0073E, ch. 5: "harvest during the coolest part of the day: early morning or late afternoon". http://www.fao.org/4/t0073e/T0073E03.htm |
| F-02 | Don't pick produce wet from dew or rain if you can avoid it, because wet produce overheats. | L3 | Supported | Same FAO page: "do not harvest produce when it is wet from dew or rain. Wet produce will overheat if not well ventilated". |
| F-03 | Keep picked produce in shade. | L3 | Supported | Same FAO page: "protect harvested produce in the field by putting it under open-sided shade when transport is not immediately available". Penn State Extension, *Keeping Produce Fresh*: "Shade harvested produce." https://extension.psu.edu/keeping-produce-fresh-best-practices-for-producers |
| F-04 | Cool and shade produce soon after picking. Delay shortens shelf life. | L3 | Partly supported | Penn State Extension (same page): "Minimize the delay between harvest and the start of cooling", and "A one-hour delay in cooling can reduce the shelf life of produce by a day or more." **The lessons keep this qualitative** and do not repeat the one-hour figure, which comes from a US commercial context. |
| F-05 | Use clean crates. Keep picked produce off bare soil. | L3 | Supported | FAO T0073E ch. 5 lists faults to avoid: "Placing the produce directly on to the soil, especially wet soil; Using dirty harvesting or field containers contaminated with soil, crop residues or decaying produce: containers must be kept clean". FAO/UC Davis, Kitinoja & Kader, *Small-scale postharvest handling practices*, ch. 11: "Produce once harvested should not be placed upon bare soils before being placed in clean and sanitary field containers." https://www.fao.org/4/ae075e/ae075e23.htm |
| F-06 | Don't use a crate that held fertiliser, manure or chemicals for food, unless it has been thoroughly cleaned. | L3 | Inference | It follows from F-05's "containers must be kept clean". No source names these materials. **Agronomist or food-safety reviewer to confirm**, or rephrase as "use crates kept for food only". |
| F-07 | Wash hands with soap and clean water before handling produce and after using the toilet. | L3 | Supported | Kitinoja & Kader ch. 11: "Workers who harvest produce must wash their hands after using the toilet." South Africa, *Regulations governing general hygiene requirements for food premises…* (R638, Gazette 41730, 22 June 2018), reg. 11: no person may handle food "who has not washed his or her hands thoroughly with soap and water … after every visit to a latrine or urinal". https://www.gov.za/sites/default/files/gcis_document/201806/41730gon638.pdf |
| F-08 | Someone with diarrhoea or vomiting should not pick or pack fresh produce that day. | L3 | Supported | Kitinoja & Kader ch. 11: "Workers who are ill with hepatitis A or who have symptoms of nausea, vomiting or diarrhea should not be assigned to harvest fresh produce." R638 reg. 11 bars food handling by a person suspected of suffering from "jaundice, diarrhoea, vomiting, fever". R638 regulates food premises, including stalls. The lesson applies the principle to the garden and does not cite R638's certificate requirement. |
| F-09 | Any water used to wash or cool produce must be safe to drink. Don't use river, dam or used household water. | L3 | Partly supported | Kitinoja & Kader ch. 11: "All water which comes in contact with produce for washing or hydrocooling must be safe to drink." R638 defines "water" as potable water complying with SANS 241. **"River, dam or used household water"** is my example of water that is not known to be safe. Reviewer to confirm. |
| F-10 | Leave greywater out of harvest and packing. For any reuse, follow the course's own greywater lesson. | L3 | Partly supported | Rodda, Carden, Armitage & du Plessis (2011), *Water SA* 37(5), a WRC project: "there are presently no formal guidelines for the use of greywater in South Africa"; restrictions include "Use irrigation methods that minimise contact of greywater with above-ground plant parts" and "Do not use kitchen greywater unless treated with minimum of a mulch filter." https://scielo.org.za/pdf/wsa/v37n5/v37n5a14.pdf. The existing course lesson `water-harvesting-l4` (*Greywater: Check Before Reuse*) already says to ask the municipality and a qualified sanitation adviser. The new lessons give **no** greywater irrigation advice and defer to that lesson. |
| F-11 | Before harvesting a sprayed crop, follow the waiting period on the product label. Use only products registered for that crop. | L3 (facilitator note) | Not verified | The registrar's *Residue Guidelines* (old.dalrrd.gov.za) did not open (connection reset, 17 December 2026). Act 36 of 1947 is named in search results only. **Kept as label-reading advice and flagged for agronomist review.** It is not a legal statement in the lesson. *18 December: the 1947 text of Act 36 (gov.za PDF) was opened; it has no rule on using a remedy only as the label says. Search results point to a later section 7bis and Government Notice R.1716 of 1991, neither opened. Still **Not verified**; the lessons keep the qualitative "follow the label" wording and the item is in `EXPERT-REVIEW-LOG.md`.* |

## B. Water and growing

| ID | Claim as used in the lessons | Used in | Status | Source and exact passage |
| --- | --- | --- | --- | --- |
| F-12 | Mulch reduces evaporation from the soil surface and helps keep soil moist. | L2 | Supported | Colorado State University Extension, *Mulches for the Vegetable Garden*: mulching "minimizes evaporation of water from the soil surface" and "helps stabilize soil moisture levels". https://extension.colostate.edu/resource/mulches-for-the-vegetable-garden/. UGA Extension C964 agrees. The source's "around 50%" figure is **not** used. |
| F-13 | Water early in the morning or late in the day when you can, avoid midday, and check the soil first. | L2 | Partly supported | UGA Extension C964, *Conserving Water in the Vegetable Garden*: "Watering early in the morning or at night reduces evaporation loss"; "Avoid watering at mid-day when evaporation losses are highest." https://fieldreport.caes.uga.edu/publications/C964/conserving-water-in-the-vegetable-garden/. Penn State Extension notes the timing matters less with drip under mulch. https://extension.psu.edu/does-it-matter-what-time-of-day-you-irrigate-with-drip-irrigation. The lesson adds "check the soil first". |
| F-14 | Sowing times differ by area: frost, summer heat and rainfall season. Check the seed packet and local extension advice, not a national calendar alone. | L2 | Partly supported | I could not open an ARC or DALRRD planting guide: arc.agric.za returned 503, and the old.dalrrd.gov.za brochures failed on 17 December 2026. Supporting evidence: my own crop-plan accuracy audit (`docs/audits/2026-11-10/crop-plan-accuracy-claude.md`, CP-073 to CP-083) found that the app's calendar assignment depends on the climate dataset used and differs by region. The Starke Ayres Swiss chard guideline (a seed company, not extension) says its guidance "may vary from region and soil". **No month is stated as advice in the lessons.** |
| F-15 | A bed about 1–1.2 m wide can be reached from both sides without stepping on it. | L1, L2 | App (existing course) | Existing course lesson `vegetables-staples-l1`, *Preparing and Planting Your Beds*. Not re-sourced here. The example beds are 1.2 m wide. |
| F-16 | Harvest timing depends on variety and season. Check the seed packet. | L2, L3 | Partly supported | General extension principle. The Starke Ayres chard guideline gives a regrowth period, but it is a company document, so **no days-to-harvest figure is used** in the lessons. Agronomist review requested. |

## C. Measuring and weighing

| ID | Claim as used in the lessons | Used in | Status | Source and exact passage |
| --- | --- | --- | --- | --- |
| F-17 | A bunch is not a fixed weight. Weigh, or weigh a sample bunch and write it down. | L3 | Partly supported | University of Maryland Extension, *To Weigh or Not to Weigh*: "Produce may be sold by weight, count, or measure." https://extension.umd.edu/resource/weigh-or-not-weigh. The app's own **Kg harvested** guidance says: "A count of bunches or crates is not a measured weight" (`lib/course-app-guides.ts`, HARVEST_GUIDE). No South African source was found. **Presented as a record-keeping rule, not a trading rule.** |
| F-18 | A phone's location is usually accurate to a few metres under open sky, and worse near buildings and trees. | L1 | Supported | GPS.gov, *GPS Accuracy*: "GPS-enabled smartphones are typically accurate to within a 4.9 m (16 ft.) radius under open sky … However, their accuracy worsens near buildings, bridges, and trees." https://www.gps.gov/gps-accuracy |
| F-19 | A line traced on a phone map is a planning outline, not a legal boundary. Legal boundaries come from diagrams approved by the Surveyor-General and prepared by a land surveyor. | L1 | Partly supported | Land Survey Act 8 of 1997, s14: "No general plan or diagram of any piece of land shall be accepted in any deeds registry … unless … approved by the Surveyor-General"; s16: prepared "under the direction of and signed by a land surveyor". https://www.gov.za/sites/default/files/gcis_document/201409/a8-97.pdf. That a traced outline does not meet this is **inference**. The app's own mapping guide says the same: "Traced lines, satellite imagery and device GPS do not by themselves establish a surveyed or legal boundary." |
| F-20 | UTC is two hours behind South African time, so work done between midnight and 02:00 shows under the previous UTC date. | L3 | Not re-sourced | South African Standard Time is UTC+2 with no daylight saving. Widely known, but no primary source opened in this pack. **Reviewer to confirm or cite.** *18 December: secondary sources say South African Standard Time is UTC+2, defined in Government Gazette No. 40125 of 8 July 2016; the gazette was not opened.* |

## D. App facts (ImbewuField `main` at `f92b4e67`, 17 December 2026)

| ID | Fact | Used in | Source |
| --- | --- | --- | --- |
| A-01 | Green Horizon Market Garden is a **fictional** practice garden at a Pietermaritzburg town marker, with a 30 m × 30 m example boundary (900 m²) drawn by hand (`source: 'manual_map'`, `approved: false`). | All | `lib/green-horizon-demo.ts` (`GREEN_HORIZON_SITE`, `buildGreenHorizonStorageSeeds`) |
| A-02 | Its beds are **A1 · Salad greens** (lettuce), **A2 · Roots** (carrots) and **B1 · Leafy greens** (Swiss chard), each 1.2 m × 16 m. | All | `lib/green-horizon-demo.ts` (`BEDS`, `BED_LENGTH`, `BED_WIDTH`) |
| A-03 | Its buyer targets are: lettuce 8 kg a week for *Weekly veg boxes (practice)* from 2 to 8 November 2026; Swiss chard 12 bunches a week for *Market stall (practice)*, with a weekly plan of 12 bunches in the week from 9 November and 0 in the week from 16 November; carrots 6 bunches a week for *Community kitchen (practice)*. | L2, L3, L4 | `lib/green-horizon-demo.ts` (`buildGreenHorizonLettuceTarget`, `buildGreenHorizonChardTarget`, `buildGreenHorizonCropPlan`) |
| A-04 | Its planning inputs are **fictional grower estimates**, labelled "Fictional Green Horizon exercise input": 10 plants/m², 0.6 kg/m² per cycle, direct sowing, 32 days to first harvest and so on. The code says they "are not crop recommendations". | L2 | `lib/green-horizon-demo.ts` (`buildGreenHorizonLettuceEstimate`, comment above `chardEstimate`) |
| A-05 | Its records, all dated 2 November 2026: **Picked** lettuce 6 kg; **Sold** lettuce 4 kg for R100 to *Weekly veg boxes (practice)*; a delivery of 3 kg recorded against the lettuce target and linked to that sale ("Synthetic partial handover"); a journal entry "First lettuce pick": "harvested 6 kg from A1 and set 4 kg aside for weekly veg boxes". | L3, L4 | `lib/green-horizon-demo.ts` (`buildGreenHorizonRecords`, `buildGreenHorizonCropPlan`, journal seed) |
| A-06 | The sample page is called **Market garden example**. Its text says: "Edits stay in this tab. Reloading or changing examples resets the practice records." | All | `app/samples/market-garden/page.tsx` |
| A-07 | *Superseded by A-16.* The in-app Harvest guide describes the form as "Crop → Kg harvested"; the current screen differs (see A-16 and the editor's map). | — | `lib/course-app-guides.ts` HARVEST_GUIDE vs `components/MyRecords.tsx` |
| A-08 | When a planned harvest could cover a target, the planner shows **Not covered yet**, **Covered on paper** or **Covered on paper, may be early**. | L2, L4 | `docs/audits/2026-11-11/crop-plan-decisions-claude.md` (CP-079). *18 December: shown only for an assessed target (`components/crops/HarvestTargetsPanel.tsx:446`); not shown anywhere in the Green Horizon practice garden (O-12). Signed-in check R-3.* |
| A-09 | The four sowing-calendar names are **Winter frost**, **Light frost at most**, **Hot area, no frost** and **Winter rainfall**. | L2 | Same audit (CP-097). *18 December: shown only when the site's growing area resolves; Green Horizon shows* Climate area: Growing area not resolved. *(O-10). Check R-3.* |
| A-10 | Offline, a page never opened on this device opens the saved **Saved on this device** page, which names the page and says it *is not saved on this device*. If that page is not saved either, the app still falls back to **Home**. *Fixed in PR #1447, live since 24 December 2026; replaces O-21.* | All (offline sections) | `app/sw.js/route.ts` (`offlineNotice`), `app/offline/page.tsx`; O-31 |
| A-11 | Until a site's country is confirmed, the production plan shows **Confirm the site country for regional reference** and **Site country and region** (checkbox *I confirm these details describe this mapped site.*, button **Save country details**). On the Market garden example the **Green Horizon production plan** renders **above** that hold, so the practice plan is visible either way. On the 15-minute tour sample, no hint on `main` says which country the sample is in. | L2 | `app/facilitator/crops/page.tsx` lines 2981–2990 (the hold branch renders `{greenHorizonProduction}` before `SiteCountryPanel`); `components/international/countries/PlannerSupportHold.tsx`, `SiteCountryPanel.tsx`; audit CP-047; D6 hand-back (fix not on `main`) |
| A-13 | Map labels: **Find your land**, **Search town or address**, **Locate me**, **Save place**, **Add to my map** (*What do you want to add?*), **Land boundary** (*Trace the edge of your land.*), **Add corner**, **Undo**, the finish button **Done** (`drawFinishButton`), **Name your land** with **What is it?** chips (site chips: Home plot, Vegetable garden, Staple crop plot, Field, Orchard, Grazing, Other), **Save name**, **Parcels** rows in **ha**, **Edit shape**. **Cancel** becomes **Discard?** on first tap. *Corrected 18 December: only with 3 or more corners, for about 3 seconds; with fewer, one tap discards (O-04, `components/Map.tsx:3002`). The draw hint says "tap Finish" while the button says **Done** (O-03).* | L1 | `lib/i18n.tsx` (`drawFinishButton: 'Done'`, `shapeNamingCategoryHeader`), `components/Map.tsx` (`SHAPE_CATEGORIES`, line 2315) |
| A-14 | Design Studio **Sector** step: card **The land's energies**, lines marked **Confirm on site**, button **Looks right**. | L1 | Design Studio components (explorer report, spot-checked) |
| A-15 | Crop-plan labels: **+ crop**, **Sow month**, **How much of the bed?** (*corrected 18 December: on the phone this shows **Whole bed** or *Split this bed (intercrop or stagger a succession)?*, O-09*), **This is already growing (not a new planting)**, **Add to bed** / **Add as existing**, *Outside the usual sowing window for this region — still allowed.*, **Conservative harvest window**, **Year one — from this month** / **Year two — repeat crops; check plant ages** (headings), **Make a new plan** / **Hide this list**, **Reliable irrigation for every crop cycle**, **Plan-cycle value**, **≈ N kg benchmark**, **Download the plan (PDF)** (*on a 360 px phone the button reads **Share the plan (PDF)**, O-13*). Harvest targets panel: **Plan from weekly demand**, **Your buyer-demand records**, "saving a target does not approve local farming advice or promise supply". | L2 | `app/facilitator/crops/page.tsx`, `components/crops/HarvestTargetsPanel.tsx` line 343, `components/crops/CropPlanExportCard.tsx` |
| A-16 | Harvest form: tab **Picked**, heading **Log production**, fields **Produce / product**, **Quantity picked**, **Unit** (kg default; also eggs, jars, bags, crates, bunches, trays, and a last option shown on screen as **items**, O-14), **Produce photo (optional)**, button **Save harvest**, list **Recent harvests**. **No date field.** The Charts screen says: "Entries land in the month you recorded them; the logging forms have no date field yet." Offline save message: "You're offline. This is saved on your phone and will reach the cloud the moment you have signal again." Sale form: **Quantity sold**, **Amount (R)**, **Buyer (optional)**, **Save sale & invoice**, list **Recent sales**. | L3, L4 | `components/MyRecords.tsx`; `components/FinanceGraphs.tsx` line 330; `lib/i18n.tsx` (`myRecordsSaveSale`, `myRecordsAmountLabel`, `myRecordsBuyerLabel`, `myRecordsSalesHeader`) |
| A-17 | Linking a harvest to a crop cycle: Task Planner (**Dated work from your estimates**) → **Link recorded harvest** → **Link an existing harvest**: **Harvest record**, **Actual harvest date**, checkbox *I confirm this record and picking date belong to this crop cycle.*, button **Link harvest record**. | L3 | `components/crops/GrowerOperationsPanel.tsx`, `components/crops/CycleHarvestLinkForm.tsx` |
| A-18 | **Daily harvest and buyer handover** (opened by **Open daily harvest and buyer handover**): **View date (UTC)**, **Previous day**, **Next day**, **Today**, panels **Picking plan**, **Checked harvest**, **Buyer handovers**, text *A request window does not set a handover date.*, **Download printable day** (practice files prefixed `DEMO-`). | L3 | `components/crops/GrowerWeeklyProduction.tsx`, `components/crops/GrowerDailyHandover.tsx` |
| A-19 | **Buyer fulfilment**: **Packing and handover sheet** (Requested / Checked allocation / Checked delivery); entry form **Buyer order**, **Order week**, **Entry type** (*Delivery against a recorded sale* / *Allocate linked harvest*), **Checked record**, **Actual handover date**, **Entry quantity**, **Save buyer entry**; message *Buyer entry saved. The original record is retained.*; warnings **Allocations exceed the recorded quantity**, **Date needs review**, **Original record changed**; **Download printable packing sheet**. | L3 | `components/crops/BuyerFulfilmentPanel.tsx` |
| A-20 | Offline page wording: h1 **Saved on this device**, **Prepare fieldwork on this device**, *Nothing waiting to send. My Records saves separately.*, *Local crop planning, journal notes and downloaded lessons can work without signal*, *Clearing site data removes downloads and unsent fieldwork.* Report chunk offline: **Reports need signal the first time** — *Open it once with signal and it will work offline after that.* | L1–L4 | `lib/i18n.tsx` (lines 96–97 and offline keys) |
| A-21 | Charts: **Harvest graphs** → **Picked & sold** / **Plan vs actual**; *No forecast is counted as a recorded harvest.*; **Plan comparison unavailable** with a reason; dashed outline = more sold than recorded picked; **Export this month (CSV)**. | L4 | `components/FinanceGraphs.tsx` lines 132, 326, 470–472; `app/records/page.tsx` |
| A-22 | **Farm reports** (on My Records): **Reporting period** Month / Season / Calendar year; **Compare recorded totals** No comparison / Previous calendar period / Same calendar period last year; offline note *Offline: this report uses the records currently available on this device. Newer shared records may be missing.* | L4 | `components/FarmReports.tsx` lines 51–57 |
| A-23 | Task Planner: **Record what happened**, **Date you observed this**, **Save observation in journal**, **Crop progress reports**, **Download report**, message *Progress report downloaded. Review it before sharing.* The progress report shows each harvest as "Picked {date} · Recorded {date} · {record ID}". | L4 | `components/crops/GrowerOperationsPanel.tsx`; `components/crops/GardenProgressReport.tsx` lines 181, 205 |
| A-24 | `/reports` title **Site reports**; choices **Saved sites** / **Saved reports**; **Open site & generate report**; **Improve this report** (*{count} of 7 areas have records · see what to add or review*); **Generate report**; **Export PDF**. **Download evidence report** and **Mentor notes and follow-up** appear only on `/samples/farm`. | L4 | `lib/i18n.tsx` lines 1951–1974; `components/report/ReportPreparation.tsx` line 54; `components/ReportView.tsx`; `app/samples/farm/page.tsx` |
| A-12 | **Prepare fieldwork on this device** is on the offline page. It stores field pages for use without signal. | All | `lib/i18n.tsx` `offlinePrepareButton`; OFFLINE_GUIDE |

Screen and control names in the lessons are taken from the components and `lib/i18n.tsx` (A-13 to A-24), not from the in-app guides. Where the guides differ, EDITOR-MAP.md lists the difference.

## E. Sources that failed (do not cite until reopened)

| URL | Result on 17 December 2026 |
| --- | --- |
| https://arc.agric.za/arc-vopi/Pages/Production-Guidelines.aspx | 503 |
| old.dalrrd.gov.za *Brochure Leafy Vegetables*, *Brochure Fruit vegetables*, *Tomato Brochure* | 503 or connection reset |
| old.dalrrd.gov.za *Residue Guidelines 04 April 2016* | Connection reset |
| KZN Department of Agriculture planting tables | 404 or 503 in my November audit (CP-083) |

## F. Observed on the public app (18 December 2026)

Seen on `https://imbewufield.vercel.app` running `main` at `b81efdd4`, with the **Market garden example** only, on a 360 × 740 px headless phone browser. No sign-in. The full wording, method and limits are in `DAY-1-JOURNEY-AUDIT.md` §2; saved screen text is in `evidence/phone-walk-2026-12-18/`. Where an O-row and an A-row disagree, the O-row is what the learner sees.

| ID | Observed (short form) | Used in | Evidence file |
| --- | --- | --- | --- |
| O-01 | **Open market garden workspace**, then the workspace buttons (Open crop plan, Try the lettuce cycle, Open the map, Edit the beds, Open the task planner, Open the field journal, View harvest and sales, Reset practice workspace) | L1–L4 | `screen-01-workspace.txt` |
| O-02 | Map: *Saved on this device only.*; Find your land tools; *PARCELS · 1 · 0.09 ha* | L1 | `screen-12-map.txt`, `screen-13-map-tools.txt` |
| O-03 | Draw hint and buttons; *1 corner marked — add 2 more, then tap Finish*; finish button reads **Done** | L1 | `screen-15-drawing.txt`, `screen-16-corners.txt` |
| O-04 | With 1 corner, one **Cancel** tap discards | L1 | `screen-17-cancel-once.txt` |
| O-05 | Green Horizon production plan, A1 *Estimated 11.52 kg for the cycle* | L2 | `screen-02-cropplan.txt` |
| O-06 | Relay planner card: four 16 kg beds, *floods week 7 with 32 kg* (conflicts with the story) | L2 | `screen-01-workspace.txt` |
| O-07 | Country step before **+ crop**; *Country details saved for this sample session only.* | L2 | `screen-02-cropplan.txt`, `screen-03-after-country.txt` |
| O-08 | Year one / Year two headings and **+ crop** rows | L2 | `screen-03-after-country.txt` |
| O-09 | Add a crop list and lettuce form (Whole bed / Split this bed) | L2 | `screen-04-add-crop.txt` |
| O-10 | *Climate area: Growing area not resolved.*; 38.4 kg a year projection | L2 | `screen-03-after-country.txt` |
| O-11 | Practice cycle: 0 kg *with gaps* until A1 is confirmed; then *ready*, 192 plants, 11.52 kg, capacity needed 10 kg; saved as accepted | L2, L3 | `w10-output.txt`, `screen-21-cycle.txt`, `screen-22-auto-plan.txt` |
| O-12 | Weekly orders: lettuce planned *unknown*; chard 12 then 0 (gap 12); no coverage status | L2, L4 | `screen-03-after-country.txt` |
| O-13 | **Share the plan (PDF)**, **Add 3 tasks to calendar** | L2 | `screen-03-after-country.txt` |
| O-14 | Records tabs and harvest form; units end with *items*; *6,0 kg* | L3 | `screen-05-records.txt` |
| O-15 | Missing quantity message; 5 kg dated 18 Dec 2026; offline save with no message; no duplicates after reconnect | L3 | `screen-09a-missed-step.txt`, `screen-09-short-harvest.txt`, `screen-10-offline-save.txt`, `screen-11-reconnect.txt` |
| O-16 | Link harvest needs a saved cycle; option text; success message; tick's screen-reader name differs | L3 | `screen-18-planner.txt`, `screen-23-planner-after.txt`, `screen-24-link-form.txt` |
| O-17 | Weekly order review: ordered 8 kg, delivery 3 kg, other columns *Unknown* | L3 | `screen-25-daily.txt` (buyer fulfilment section) |
| O-18 | Second entry in a week refused: *Edit the existing entry.* | L3 | `screen-25-daily.txt` |
| O-19 | Progress report download and contents | L4 | `download-DEMO-crop-progress-report.txt` |
| O-20 | Offline page wording and the prepared message | L1–L4 | `screen-26-offline-page.txt`, `screen-27-prepared.txt` |
| O-21 | D8 still present: unopened page shows Home offline | L1–L4 | `screen-28-offline-unopened.txt` |
| O-22 | Charts only after **All tools**; reload resets | L4 | `screen-07-charts.txt` |
| O-23 | *Plan comparison unavailable* (bed identifier reason) | L4 | `screen-08-plan-vs-actual.txt` |
| O-24 | Production & finance reports → Farm reports | L4 | `screen-30-farm-reports.txt` |
| O-25 | `/reports` → Sign in | L4 | `screen-29-reports.txt` |
| O-26 | Daily handover labels all present | L3 | `screen-25-daily.txt` |
| O-27 | Production = `b81efdd4`; lesson-relevant files unchanged since `f92b4e67` | All | `git diff --name-only f92b4e67 b81efdd4` |

### Observed on the app fixes, preview build then public app (24 December 2026)

Seen on `https://imbewufield-grower-app-fixes-1797680254.vercel.app` (PR #1447 at `a7ca2e4f`), same method and screen size, practice garden only, no sign-in. PR #1447 then went live as `6678549e`, and O-28 to O-31 were seen again on `https://imbewufield.vercel.app` the same day (`live/` subfolder; the "before country" screen in O-29 was not saved again). Saved screen text is in `evidence/phone-walk-2026-12-24/`.

| ID | Observed (short form) | Used in | Evidence file |
| --- | --- | --- | --- |
| O-28 | Relay planner card: *Four practice lettuce beds, separate from the three beds in the Green Horizon plan*; 16 kg a bed over two weeks; 32 kg in each of weeks 7 and 8 when all are sown on Day 1 (replaces O-06) | L2 | `screen-01-relay-card.txt` |
| O-29 | **Plan vs actual**: unavailable until the country is confirmed (*no confirmed supported planning basis*); then opens with Carrots *0.0 kg of 38.4 kg* and *Harvested but not in the plan, so not compared: Lettuce.* (replaces O-23) | L4 | `screen-02-plan-vs-actual-before-country.txt`, `screen-03-plan-vs-actual-after-country.txt` |
| O-30 | Two 2 kg lettuce entries saved; bin, then **Sure?**, removes one; the other and the 6 kg entry stay | L3 | `screen-04-duplicate-saved.txt`, `screen-05-duplicate-deleted.txt` |
| O-31 | Offline, two pages never opened go to **Saved on this device** with *… is not saved on this device* (replaces O-21) | L1–L4 | `screen-06-offline-unopened.txt`, `screen-07-offline-unopened-cropplan.txt` |

## G. Source-only app facts added on Day 2 (`main` at `b81efdd4`)

| ID | Fact | Used in | Source | Check |
| --- | --- | --- | --- | --- |
| S-01 | A grower can delete a saved harvest with two taps when online. A harvest linked to a crop cycle is refused: *This harvest is linked to a crop cycle. Remove the link in the Task Planner first, then delete it here.* The control there is **Remove harvest link**. Offline, a signed-in delete is refused: *Connect to the internet to delete this harvest safely.* *In PR #1447, live since 24 December 2026. The two refusals are from source and tests, not seen on screen.* | L3 §6, field card 3, mentor guide, Variation A, recovery R3 | `lib/db/cycle-harvest.ts` (`deleteHarvestRecord`), `components/MyRecords.tsx` (`ProductionList`), `components/crops/CycleHarvestLinkForm.tsx` | R-9 |
| S-02 | A buyer entry holds one quantity and one **Actual handover date**; **Edit buyer entry** reloads both, and **Remove buyer entry** sits beside it. | Capstone marking, Part 3 Q4 | `components/crops/BuyerFulfilmentPanel.tsx` (`chooseEntry`, lines 210–222, 525–526) | R-10 |

## H. Link check (18 December 2026)

Every external URL in the pack was opened with `curl -L` through the session's proxy on 18 December 2026. "200" means the page loaded; the quotes were confirmed on 17 December (sections A–C).

| URL | Result | Used for |
| --- | --- | --- |
| http://www.fao.org/4/t0073e/T0073E03.htm | 200 | F-01 to F-05 |
| https://www.fao.org/4/ae075e/ae075e23.htm | 200 | F-05, F-07 to F-09 |
| https://extension.psu.edu/keeping-produce-fresh-best-practices-for-producers | 200 | F-03, F-04 |
| https://extension.psu.edu/does-it-matter-what-time-of-day-you-irrigate-with-drip-irrigation | 200 | F-13 |
| https://fieldreport.caes.uga.edu/publications/C964/conserving-water-in-the-vegetable-garden/ | 200 | F-12, F-13 |
| https://extension.colostate.edu/resource/mulches-for-the-vegetable-garden/ | 200 | F-12 |
| https://extension.umd.edu/resource/weigh-or-not-weigh | 200 | F-17 |
| https://www.gps.gov/gps-accuracy | 200 | F-18 |
| https://www.gov.za/sites/default/files/gcis_document/201409/a8-97.pdf | 200 | F-19 (Land Survey Act) |
| https://www.gov.za/sites/default/files/gcis_document/201806/41730gon638.pdf | 200 | F-07 (R638) |
| https://scielo.org.za/pdf/wsa/v37n5/v37n5a14.pdf | 200 | F-10 |
| https://imbewufield.vercel.app and `/samples/market-garden` | 200 | All app steps |
| https://arc.agric.za/arc-vopi/Pages/Production-Guidelines.aspx | No response within 30 s (twice); the ARC home page loads | F-14 stays partly supported, no figures used |
| old.dalrrd.gov.za and www.dalrrd.gov.za | No response within 30 s | F-11, F-14 |

**Region.** The growing, water and food-safety steps in the lessons are general practice from FAO, extension services and South African regulation. None of them is a planting date, spacing or yield for a particular region. Green Horizon's numbers are labelled fictional exercise inputs. Sowing months are always sent back to the seed packet and local extension advice [F-14].

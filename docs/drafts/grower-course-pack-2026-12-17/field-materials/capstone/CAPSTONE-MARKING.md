# Capstone · Scoring guide and answer key (mentor copy)

**Status: draft for review.** Keep this separate from the learner copy. Screen results quoted here were seen on the public practice garden on 18 December 2026 (O-numbers in `../../DAY-1-JOURNEY-AUDIT.md`). If the screen has changed, mark the reasoning, not the exact wording.

## Scoring guide

Four parts, 5 points each, **20 points** in all.

| Level | Points per part | What it looks like |
| --- | --- | --- |
| Complete | 5 | All answers right, evidence attached, each value labelled by kind |
| Mostly | 3–4 | One slip in a sum or a label; evidence attached |
| Partly | 1–2 | Right idea, but sums or evidence missing |
| Not yet | 0 | Missing, or forecasts treated as actual records |

**Two must-pass items** (the learner needs these whatever the total):
- **M1, Part 3:** the table balances (6 = 4 + 1.5 + 0.5) and the learner does not claim the week's order was met.
- **M2, Part 4:** no forecast or assumption appears in the report as if it were picked or sold.

**Result:** 14 or more **and** both must-pass items → ready to use the app with real records, with a mentor nearby. Otherwise, give the matching recovery exercise (`CAPSTONE-RECOVERY.md`) and re-mark that part only.

## Answer key

### Part 1 · Trace the boundary

1. *PARCELS · 1 · 0.09 ha* [O-02].
2. 30 × 30 = **900 m²** → 900 ÷ 10 000 = **0.09 ha**. Matches.
3. A trapezium: (30 + 60) ÷ 2 × 30 = 45 × 30 = **1 350 m²** = **0.135 ha**. ✓ The fix is **Edit shape** in **Parcels**, moving C back.
4. Tap **Undo**: it removes the last corner only. Avoid **Cancel**: with fewer than 3 corners, one tap throws the whole drawing away [O-04].

| Points | For |
| --- | --- |
| 1 | Reads 0.09 ha |
| 1 | 900 m² and 0.09 ha |
| 2 | 1 350 m² / 0.135 ha with working (1 point if the method is right but the arithmetic slips) |
| 1 | **Undo**, not **Cancel**, with the reason |

### Part 2 · Explain a plan assumption

2. *192 estimated plants; 11.52 kg for this whole cycle*; *Gross estimated cycle capacity needed: 10 kg* [O-11].
3. *Saved plan as accepted · field entry 1 Oct 2026 · picking 2 Nov 2026 – 4 Nov 2026* [O-11].
4. a) 8 kg ÷ 0.8 = **10 kg**. The buyer wants 8 kg; only 80% of the pick is assumed sellable.
   b) Buyer's request: 8 kg a week. Assumptions: 80% sellable; 0.6 kg per m². Forecasts: 11.52 kg for the cycle; 10 kg to pick (worked out from an assumption).
   c) 70%: 8 ÷ 0.7 ≈ **11.43 kg**. 11.52 kg is still enough on paper, but only by about 0.09 kg. 60%: 8 ÷ 0.6 ≈ **13.33 kg**. 11.52 kg is **not** enough: about 1.81 kg short. The plan is sensitive to the sellable share.
   d) *Search result: with gaps* and *Estimated gross capacity: 0 kg* [O-11]. The planner will not assume a bed is free unless the grower confirms it.

| Points | For |
| --- | --- |
| 1 | Screen numbers and the saved-plan screenshot |
| 1 | 8 ÷ 0.8 = 10 |
| 1 | All five values sorted correctly |
| 1 | 11.43 kg and 13.33 kg, with the right "enough / not enough" |
| 1 | *with gaps* / 0 kg, and why |

### Part 3 · Reconcile expected, picked and packed

1.

| Amount | kg | Kind of value | Where recorded |
| --- | --- | --- | --- |
| Estimated for the cycle | 11.52 | Forecast | App (plan) |
| Needed to pick for the week | 10 | Forecast from an assumption | App (plan) |
| Picked | 6 | Actual | Both |
| Packed for the veg-box buyer | 4 | Actual | Paper (the 4 kg **sale** is in the app) |
| Handed over to the veg-box buyer | 3 | Actual | Both |
| Still owed to the veg-box buyer | 1 | Worked out (4 − 3) | Paper |
| Sold at the gate | 1.5 | Actual | Paper only |
| Wilted, composted | 0.5 | Actual | Paper only |

2. 4 + 1.5 + 0.5 = **6**. ✓ Balances.
3. The **gate sale** is missing: **Sold**, 1.5 kg, R30. It will show the day it is **entered**, not 2 November [A-16], [O-15]. Note the real date on paper and in the report.
4. Use **Edit buyer entry** on the existing 3 kg line and change it to 4 kg, with the real handover date in mind. A second new entry for the same sale and week is refused: *This record already has an entry in the selected week. Edit the existing entry.* [O-18].
   *Mentor note:* a buyer entry holds one quantity and one **Actual handover date** (source: `chooseEntry` in `components/crops/BuyerFulfilmentPanel.tsx`). After editing to 4 kg the entry shows one date, so the grower keeps both delivery dates (2 Nov and Thursday) on the packing sheet or in a journal note. Not yet checked on screen (R-10). Accept any answer that edits the existing line and keeps a paper note of both dates.
5. **No.** 6 kg is one day's pick; the order is for the week. The records don't show the rest of the week.

| Points | For |
| --- | --- |
| 2 | Table complete and labelled (1 if one or two rows are wrong) |
| 1 | Balance check (**M1**) |
| 1 | Missing gate sale and its entry date |
| 1 | **Edit buyer entry**, and "can't say the week was met" (**M1**) |

### Part 4 · Show the evidence in a report

1. Message: *DEMO harvest linked to this sample crop cycle.* [O-16]. If the learner skipped saving the cycle in Part 2, the planner says *No saved dated cycles can supply work here.* → recovery R5.
2. *2026-11-02 · 6 kg · green-horizon-example-harvest* [O-19].
3. Example claims (any five, correctly labelled):

| Claim | Kind | Evidence |
| --- | --- | --- |
| The boundary is about 0.09 ha, traced not surveyed | Actual (traced outline) | **Parcels** screenshot, paced sketch |
| A1 could give 11.52 kg this cycle | Forecast | Saved plan; inputs are fictional estimates |
| We assumed 80% of the pick is sellable | Assumption | Practice target |
| 6 kg lettuce was picked from A1 on 2 Nov | Actual | Harvest record, progress report line, notebook |
| 4 kg was sold for R100 to the veg-box buyer | Actual | Sale record |
| 3 kg was handed over; 1 kg is owed | Actual / worked out | Buyer fulfilment line, notebook |
| 1.5 kg was sold at the gate for R30 | Actual (paper only until entered) | Notebook |

4. Example paragraph:
   > On 2 November we picked 6 kg of lettuce from bed A1. We packed 4 kg for the veg-box buyer and handed over 3 kg; the last 1 kg box is due on Thursday. Of the other 2 kg, 1.5 kg was sold at the gate for R30 and 0.5 kg wilted. The plan estimated 11.52 kg for the whole cycle against 10 kg needed, but that is an estimate, and one day's pick can't tell us whether the week's 8 kg order was met. The gate sale still needs to be entered in the app.
5. Any two, with a reason: "8 kg target met" (one day ≠ one week); "yield 0.31 kg/m²" (one day's pick over a whole bed); "on track" (the plan is a forecast); a total that includes the 11.52 kg; the gate buyer's or members' names (privacy).

| Points | For |
| --- | --- |
| 1 | Report downloaded and the **Actual harvest** line copied |
| 2 | Five claims, each with kind and evidence (1 if three or four) |
| 1 | Paragraph uses only supported facts (**M2**) |
| 1 | Two "must not say" items with reasons |

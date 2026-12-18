# Practice variation A · A shared community garden with patchy signal (worked example)

**Status: draft for review. Mentor copy.** Same fictional garden as the learner copy (`A-shared-community-garden-LEARNER.md`). Accept other wording that reaches the same point. Where an answer depends on how the app behaves, the source is given; anything not yet checked on screen is marked.

## 1. Boundary

a) 40 m × 25 m = **1 000 m²**. 1 000 ÷ 10 000 = **0.10 ha**.

b) 0.12 ha is 20% more than the paced area. The likely cause is the corner placed with **GPS** from the gate: that corner is several metres outside the real corner, which stretches the shape. Open **Parcels** → **Edit shape** and move that corner, or redraw the boundary standing on each corner. Write in the notes: "traced, not surveyed; one corner corrected on [date]."

*Mentor note:* the size of a GPS error depends on the phone and the sky. Don't quote a fixed number of metres [F-18].

## 2. Plan assumptions

a) Any two of:
- the tank has enough water every week (the sheet already says "tank half full");
- pickers take only leaves that are ready, so the plants keep producing;
- both beds stay healthy (yellow leaves on 14 November);
- someone is free to pick every Saturday.

b) **Forecast**, built on the committee's **assumptions**. Nobody has counted it yet.

## 3. Reconcile the pick

a) 9 + 7 + 5 = **21 bunches**, from the paper sheet.

b) The phone shows 9 + 7 + 7 + 5 = **28 bunches**. The 7 bunches were typed twice: once offline at the garden, once again at the clinic gate.

c) **Do:** treat the paper sheet as the source: 21 bunches. Mark the duplicate on the sheet ("7 bunches typed twice on 16 Nov; true total 21"), add a journal note saying the same, and use **21** in every report. Tell the mentor, who can ask for the extra entry to be removed. **Don't:** change the paper sheet to say 28, quietly leave both entries, or "balance" the duplicate with a fake negative entry.

*Why not simply delete it?* On current `main` the **Recent harvests** list has no edit or delete button. A delete function exists in the code (`deleteProduction` in `lib/db/queries.ts`) but no screen calls it, while sales and expenses do have a two-tap delete (`app/records/page.tsx`). This is from the source only; reviewer checklist R-9 confirms it on a phone. If a correction control is added later, use it and keep the paper note.

## 4. Where the bunches went

a) Households **10** + soup kitchen **6** + stall **5** = **21**. It matches the pick. The plan expected 4 at the stall; the stall got 5 because 21 were picked, not 20.

b) Only the **stall sale** goes in **Sold**: 5 bunches, **R50** (practice price). The household shares and the soup kitchen bunches are not sales. Write them on the paper sheet and in a journal note (**Open the field journal**), for example "14 Nov: 10 bunches to member households, 6 to soup kitchen."

c) (0.40 + 0.35 + 0.45) ÷ 3 = 1.20 ÷ 3 = **0.40 kg** a bunch, so 21 bunches is roughly 8.4 kg. It is an estimate because only three bunches were weighed, and bunches vary [F-17]. Keep the record in **bunches**, the unit that was counted.

## 5. Dates

Records take the day they are **entered** (16 November), not the day they were picked [A-16], [O-15]. If the chard cycle is saved in the Task Planner, use **Link recorded harvest** and set **Actual harvest date** to 14 November [A-17], [O-16]. If it is not saved, write the real date on the paper sheet and in the report, and say the phone date is the entry date.

## 6. Shared work and no signal: example rules

- **One entry per line of the sheet.** After typing a line, the record keeper ticks it on the paper. A ticked line is never typed again.
- **Save once, offline is fine.** Saving with no signal works. When signal returns, check **Recent harvests** once against the ticked sheet.
- (Also good) Pickers write on the sheet only. Only the record keeper types.
- (Also good) Type the sheet on Saturday afternoon, not Monday, so the entry date is closer to the picking date.

## 7. Report (example)

> The committee planned about 20 bunches of chard a week from C1 and C2. On Saturday 14 November three members picked 21 bunches: 10 went to member households, 6 to the soup kitchen and 5 were sold at the stall for R50. One entry was typed twice on the phone and has been corrected against the paper sheet; the phone shows the entry date, 16 November. We don't yet know whether the yellow leaves in C2 or the low tank will reduce next week's pick.

## Marking (10 points)

| Task | Points | Full marks if |
| --- | --- | --- |
| 1 | 1 | 0.10 ha and a correct fix for the GPS corner |
| 2 | 1 | Two real dependencies; "forecast" |
| 3 | 3 | 21 picked; duplicate found; paper sheet treated as the source; duplicate flagged, not hidden |
| 4 | 2 | Totals match; only the stall sale in **Sold** |
| 5 | 1 | Entry date vs picking date explained |
| 6 | 1 | Two rules that would prevent the duplicate |
| 7 | 1 | Plan, count and unknowns kept separate |

Seven or more, with full marks on task 3, shows the learner can run a shared garden's records. Below that, use recovery exercise R3 in `../capstone/CAPSTONE-RECOVERY.md`.

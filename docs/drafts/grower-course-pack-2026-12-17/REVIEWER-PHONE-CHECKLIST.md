# Reviewer phone checklist (steps not observed on 18 December)

**Status: draft for review. Run by: Rory, with a test account holding fictional data on an Android phone (decision D-11, 19 December).** About 45 minutes. The Day 1 walk could not reach these steps without signing in, or without a real phone. Each item can be repeated by any reviewer. Use the **Market garden example** or a test account with **fictional** data only. Never enter a real grower's or buyer's details.

**Before you start**
- Use a phone, or a browser window 360 px wide.
- Open `https://imbewufield.vercel.app/samples/market-garden` → **Open market garden workspace**.
- Move between screens with the app's own buttons and tab bar. Reloading or typing an address resets the practice garden.
- Note the date, phone model, browser and app version (bottom of Settings, if shown) beside each result.

| ID | Check | Steps | Pass if | Lesson lines to fix if it fails |
| --- | --- | --- | --- | --- |
| R-1 | Naming a traced boundary | **Open the map** → **Find your land** → **Add to my map** → **Land boundary** → place 4 corners → **Done** | **Name your land** opens with **What is it?** chips and **Save name**; after saving, **Parcels** shows the area in ha and **Edit shape** is offered. With 3+ corners, the first **Cancel** shows **Discard?** for about 3 seconds | L1 steps 9–11, Q3, reviewer notes |
| R-2 | Design Studio **Sector** card | From the workspace, open the design flow and step to **Sector** | Card **The land's energies**, lines marked **Confirm on site**, button **Looks right** | L1 Design Studio step (currently marked "not checked on a phone") |
| R-3 | **Covered on paper** and calendar names | Signed in, on a test site with a resolved location and an assessed harvest target, open the crop plan | The status shows **Not covered yet**, **Covered on paper** or **Covered on paper, may be early**; the sowing calendar shows one of **Winter frost**, **Light frost at most**, **Hot area, no frost**, **Winter rainfall** | L2 §4d, §5 table, facilitator notes |
| R-4 | Offline harvest message, signed in | Signed in, open **My records** → **Picked** → switch on flight mode → save 1 kg → switch flight mode off | The message *You're offline. This is saved on your phone and will reach the cloud the moment you have signal again.* appears; after signal returns there is one row, not two | L3 offline section |
| R-5 | **Sold** form and printable files | **View harvest and sales** → **Sold**: 1 kg, R10, buyer "Practice buyer" → **Save sale & invoice**. Then the daily handover → **Download printable day**; buyer fulfilment → **Download printable packing sheet** | The sale appears in **Recent sales**; both files download with names starting `DEMO-` and open on the phone | L3 steps on selling and printing |
| R-6 | **Site reports** and **Export PDF** | Signed in with a test site → **Site reports** → **Open site & generate report** → **Generate report** → **Export PDF** | A PDF downloads; **Improve this report** shows *N of 7 areas have records* | L4 steps 18–21 |
| R-7 | Sample-farm evidence report; Farm reports offline | Open `/samples/farm` → **Download evidence report**. Then on **Farm reports**, switch on flight mode | The evidence report downloads; offline, the note *Offline: this report uses the records currently available on this device…* appears | L4 reviewer notes |
| R-8 | Real-phone checks | On a real Android phone: place one corner with **GPS** outdoors; repeat one lesson with TalkBack on; repeat Lesson 3 on a slow connection | GPS corner lands within a few metres of where you stand; every button in the lesson can be found by its spoken name (note the two known mismatches in `DAY-1-JOURNEY-AUDIT.md` §7.4); the harvest saves on a slow connection | All lessons, accessibility notes |

**Record results** in a copy of this table with a **Result** column (Pass / Fail / Different wording) and the exact words you saw. Send them to the editor. A **Fail** or different wording means the lesson line in the last column must change before publishing.

## Added on Day 2 (needed by the practice variations and capstone)

| ID | Check | Steps | Pass if | Material to fix if it fails |
| --- | --- | --- | --- | --- |
| R-9 | Deleting a duplicate harvest | Ready to run: the app fixes (PR #1447) are live. Signed in with fictional data: **My Records** → **Picked** → save 2 kg twice → tap the bin beside one entry → **Sure?**. Then link a harvest to a crop cycle and try to delete that one | One 2 kg entry goes and the other stays; the linked harvest is refused with a message naming the Task Planner. Seen in the practice garden on 24 December (O-30); the linked refusal and a signed-in account are not yet seen | L3 offline section; Variation A worked example, task 3; capstone recovery R3; mentor guide; field card 3 step 11 |
| R-10 | Editing a buyer entry for a second drop | **Buyer fulfilment** → **Edit buyer entry** on the 3 kg Green Horizon delivery → change to 4 kg → save | The entry saves as 4 kg with a single **Actual handover date** (source: one date per entry); also note that **Remove buyer entry** sits beside **Edit buyer entry** | Lesson 3 step 20; capstone Part 3 question 4 and its marking note |

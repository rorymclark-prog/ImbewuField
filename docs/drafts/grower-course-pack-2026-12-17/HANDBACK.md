# Handback: grower course writing pack

**Date:** 17 December 2026 · **Base:** `main` at `f92b4e67` · **Branch:** `claude/blissful-pasteur-1c4ne6`
**Status: drafts for review. Nothing is published. Rory keeps manual Send.**

## What is here

| File | What it is |
| --- | --- |
| `lessons/L1…L4-*.md` | Four complete, editable lessons |
| `READING-COPY.md` | All four lessons in one file, for reading straight through |
| `EDITOR-MAP.md` | Where each lesson fits the existing modules and app guides; format conversion; guide-vs-screen mismatches |
| `FACT-AND-LINK-LEDGER.md` | Every material claim, with source, exact passage and status (F-01–F-20, A-01–A-24) |
| `GLOSSARY-FOR-ISIZULU.md` | Terms for a future isiZulu translation, with senses to avoid |
| `COMPANION-OUTLINES.md` | Outlines for the Pattern Intelligence and Cascade companion readings |

The application, course data, source translations, workflows and production are **untouched**. Only this folder was added.

## How it was checked

- **Screen names:** every label in the lessons was searched for in `app/`, `components/` and `lib/` on `main` and found (ledger A-13 to A-24). The lessons follow the screen where it differs from the in-app guides.
- **External claims:** food-safety, water, GPS and legal-boundary quotes were reopened and matched word for word (ledger §A–C).
- **Not done:** no browser run. This container has no `node_modules`, so the screens were read from source, not seen. A reviewer should walk each lesson on a phone before publication.

## Needs agronomist or food-safety review

1. **L3 §3, picking and handling.** Sourced from FAO and extension material written for wider contexts (F-01 to F-09). Confirm it fits KwaZulu-Natal smallholders.
2. **F-06, crates.** "Not a crate that held fertiliser, manure or chemicals" is my inference.
3. **F-11, sprayed crops.** The registrar's residue guidelines would not open. The lessons only say "read the label waiting period"; confirm the wording.
4. **F-09 / F-10, water.** "River, dam or used household water" is my example of unsafe wash water. Greywater advice is left to `water-harvesting-l4`.
5. **F-14 / F-16, sowing and harvest timing.** ARC, DALRRD and KZN planting guides were unreachable. No month or days-to-harvest figure is given as advice. A local sowing table would strengthen L2.
6. **L2 practice cases.** "Pick outer leaves more lightly" (chard gap) and "staggered by a few weeks" (carrots) are general practice, not sourced.
7. **Green Horizon estimates** (10 plants/m², 0.6 kg/m², 32 days) are the app's fictional inputs. The lessons say so every time; confirm they are not misleading as examples.
8. **F-20, UTC+2.** Not re-sourced.

## Needs native-language (isiZulu) review

All isiZulu in the glossary is existing app wording that I have **not** reviewed and cannot vouch for. Decisions needed:
- **bed:** *umbhede* or *isicansi*;
- **picked / harvested:** *-vuna* or *-qoqa* (the app has "Kg eqoqiwe"; "Picked" has no isiZulu string yet);
- **estimate:** *isilinganiso* is ambiguous (estimate / average / measure);
- **sample:** *isibonelo* or *isampula*;
- **pack:** download pack vs packing produce;
- **share:** three senses (send a file, share produce, fair share);
- **nursery:** seedlings vs crèche;
- **season:** reporting season vs climate season;
- **parcels:** *Iziqephu*.

Local crop names (morogo, imifino, Swiss chard / spinach) also need a speaker's check.

## Product follow-ups found while writing (not for learners)

- The in-app guides say **Finish**, **Crop → Kg harvested**, **Saved sites & reports** and **Offline & sync**. The screens say **Done**, **Produce / product** + **Quantity picked**, **Site reports** and **Saved on this device**. Year one / Year two are headings, not controls. Details in `EDITOR-MAP.md` §4.
- The harvest form has **no date field**; late entries land in the month typed.
- **D8** (offline navigation shows Home under the wrong address) and **D6** (country hint on the tour sample) were fixed in an earlier patch that was handed back but is **not on `main`**. The lessons teach around both. If the patch lands, update A-10, A-11 and each lesson's offline section.
- **CP-057** (unrounded kg) is not taught around directly.

## Open questions for Rory

1. ~~Placement~~ **Decided 17 December: spread across modules**, appended as `reading-landscape-l5`, `vegetables-staples-l5`, `market-community-l4` and `market-community-l5` so existing lesson IDs (and saved progress) stay stable. L2–L4 now open with a "story so far" box. Module `durationMins` still needs an editor decision (`EDITOR-MAP.md` §1).
2. Quiz length: keep three questions, or cut to the course's two?
3. "Cascade": confirm what the ebook is before the companion outline is drafted further.

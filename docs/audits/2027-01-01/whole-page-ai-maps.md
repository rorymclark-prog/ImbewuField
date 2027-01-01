# Whole-page AI maps and the Export page audit — 2027-01-01

- Auditor: Claude, for the repository owner
- Reviewed revision: bf5837e9edfed4bebd10462816a0edbe87101652 (#1531, including #1528 to #1530) plus branch `claude/whole-page-ai-maps` (#1532)
- Deployment inspected: not inspected. Nothing here is deployed.
- Previous audit: [Studio sheets and ChatGPT map exports](map-exports.md), carrying MAP-2701-01 to MAP-2701-05
- Scope: nine AI sheets from Studio and the ChatGPT connector, both engines, preview to saved result, and the Preview & Export page
- Evidence type: source review, automated tests, Chromium

## What was already done

MAP-2701-01 to MAP-2701-04 are retained as merged into #1531. That branch also built a
clean guide for the Whole Design sheet. This work extends it to the other eight.

## Findings and disposition

| ID | User-visible problem or coverage gap | Status | Evidence and next action |
| --- | --- | --- | --- |
| MAP-2701-05 | Earlier AI illustrations kept obsolete proposals or ambiguous leaders. | Open | Saved paid maps are never changed. Compare each with its exact sheet before use. |
| MAP-2701-06 | AI sheets came back as near copies of the technical map, with mixed-up codes and counts. Only the key `all` received a guide. Every other connector sheet, and every Studio sheet, sent the finished map. | Implemented | One guide and feature list per sheet, used by Studio and the connector. Needs a paid page from each engine to confirm the result. |
| MAP-2701-07 | A returned copy of the guide, or a resized copy of the exact sheet, could pass as new artwork. | Implemented | `verifyIllustration` compares the page with both inputs. Simulated provider images only. |
| MAP-2701-08 | Export had a proposed-area tick-box panel nobody asked for. | Implemented | Panel and its code path removed. Exclusions frozen in older sets are untouched. |
| MAP-2701-09 | The Export page needed six numbered steps and repeated its settings in three places. | Implemented | Three steps. Other settings are under More options. Viewed on desktop, phone and in Simple mode. |
| MAP-2701-10 | The exact Sector sheet measures the driveway bearing in frame proportions, so its compass label can be skewed on a wide or tall map. | Open | Found while matching the guide. The guide agrees with the exact sheet. Correcting both would change the exact map, so it needs its own decision. |
| MAP-2701-11 | An area the owner considers obsolete is still in a saved design. | Open, owner action | New sets include it. Correct the design. The code does not single out names or IDs. |
| MAP-2701-12 | On a real drawing, 8 of 15 zone numbers in the AI guide and its list stood outside their bent strips. Saved label moves were ignored. | Verified locally | Found in the repository owner's check of 3c4c33a7 and reproduced. The guide now calls `zoneBadgePositions` on the cropped sheet, as the exact Zones sheet does. All 15 stand inside. |
| MAP-2701-13 | With open fences and no boundary, driveway or roof trace, the guide cropped the fixed pin places twice. Pin 1 went to 21%,16%. Pin 6 had the same fault. | Verified locally | `phasePinPosition` now runs on the cropped drawing. Pins 1 and 6 stand at 40%,40% and 60%,60%, as on the exact sheet. |
| MAP-2701-14 | Zone wash and phase pin colour codes sat among words the brief says to letter exactly. | Verified locally | Colours moved behind the bar with the positions. All nine sheets checked. An earlier test had trimmed the code off before comparing, which hid this. |

## Verification

- Typecheck: both projects passed.
- Rendering suite: 818 passed, 0 failed. Related tests at 3c4c33a7: 1,799 passed, 0 failed, across 86 files.
- Full suite: not completed locally. See the pull request checks.
- `functions/copilot-test.cjs` has one failure, "saved Zones and Planting exports link the exact version". It fails the same way on the unchanged base.
- `functions/connector-map-batch-flow.cjs` was updated for guides but not run. It needs the Firebase emulators.
- Output inspected: all nine guides beside their exact sheets, on photo and plain backgrounds, for an invented garden. Keys, codes, counts, arrows and phase pins agree. The free AI preview was followed to the approval step.
- Real drawing: read through the connector without edits. All nine lists checked for colour codes and positions in lettered text. Zones and Implementation guides viewed on plain paper. The listed centres of its 15 ground areas were already inside their outlines.
- New regression tests run the Studio drawing code for zone numbers and phase pins and compare it with the guide's list and drawn tags. They fail on 3c4c33a7.
- Not inspected: AI artwork from this code, the real garden's aerial through the hosted path, and a physical phone.

This changes the picture. `PLAN_VERSION`, saved geometry and species are unchanged.

## Next continuation

1. Use #1532 as the combined change against main. It contains #1528 to #1531 and the year fix they need. Deploy the site and Functions together. An old Studio tab is refused before any charge.
2. Prepare one real garden's sheets again and check the free preview.
3. With the owner's approval of the price, make the Planting sheet first and check every code and count against the exact map.

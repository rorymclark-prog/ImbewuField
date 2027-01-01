# Studio sheets and ChatGPT map exports — 1 January 2027

- Codex reviewed the signed-in grower's map export workflow.
- Production at [ImbewuField](https://imbewufield.vercel.app) ran 697a1cfc94dd23d8026a85fc19881f72af7c0496 (#1527). Both deployment workflows succeeded.
- Follow-up review used 19752024c7ca729cb1499b624d3911110361919c on `codex/zone-number-placement-0101` (#1530). This includes #1528 and #1529.
- Previous work includes [Studio photo history](../2026-12-27/studio-photo-history.md) and [the connector garden check](../2026-12-27/connector-garden-check.md). MCP-029 remains relevant for combining symbols, paths and areas. MCP-031 covers job discovery. Neither verifies what a printed map actually shows.

## What was already done

The #1527 release removed the vegetable area from the sector overlay and made room for a sixteenth planting category. A before-and-after check with the same registered photograph confirmed the sector change and a clean diagonal edge. Another flight still showed two solid triangles.

## Findings and disposition

| ID | Observation | Disposition and evidence |
| --- | --- | --- |
| MAP-2701-01 | A busy whole-garden key dropped six of 31 categories and a proposal lost its last category. | Verified locally in #1528. Denser rows fit both examples. Known statuses have separate columns. Unknown status keeps the total. An overflow notice gives the omitted count on larger designs. |
| MAP-2701-02 | Compression on the first scanline hid opposite diagonal margins. | Verified locally in #1528 using three registered images. The shared footprint check fits the diagonal from interior rows and still rejects flat rectangles and textured corners. Only the image is clipped. |
| MAP-2701-03 | A traced access track acquired a tar label without material evidence. Round planting markers prompted digging even for retained or unclassified planting. | Verified locally in #1529. The base sheet uses a neutral label. The earthworks drawing and key both use the same test for potential tree pits. Check pits on site. |
| MAP-2701-04 | Seven automatic numbers sat outside bent zones on a 15-ring drawing. | Verified locally in #1530. All 15 centres fell in their own rings at four tested radii. The saved offsets remain unchanged. Degenerate rings without an available interior position retain the separated fallback. |
| MAP-2701-05 | Earlier AI illustrations retained obsolete proposals or ambiguous leaders. | Open for illustration review. Gallery verification establishes redraw and persistence only. Never silently rerender or overwrite a paid map. Recheck labels against the matching source before use. |

## Combined review

The combined branch at e9a5669f449ab977641ace22748792c31a17be61 (#1531) includes the three follow-ups above. Re-rendered the historical base, structures, zones and implementation sheets from that code. Verified the base inventory, the removal of unrelated planting from structure and zone views, and the unchanged implementation output. The private review pack uses those revised sheets. The review copy omits one obsolete proposal without editing the saved garden. Drip lines overlap all nine recorded bed symbols. Separately check water for the extra proposed bed and the keyhole before planting.

## Verification

- Both TypeScript projects passed. The rendering suite passed 813 tests and a partly overlapping focused run passed 262. Whitespace passed.
- The [main run after #1527](https://github.com/rorymclark-prog/ImbewuField/actions/runs/53059111850) exposed a year-dependent course assignment failure in shard 4. Record the eventual full-suite result with the release in issue #35.
- Inspected nine live 1460 × 1000 exports after #1527, four earlier AI previews, local follow-up previews and nine Studio sheets at 2389 × 1689 in a PDF review copy. Used the historical base separately from the later design. No physical survey or new paid generation.
- This changes the picture. PLAN_VERSION and saved geometry remain unchanged. Private photographs, exact site data and exported files stay out of version control.

## Next continuation

Use the combined branch, verify the final test aggregate and re-export the busy key and compressed flight through the deployed connector. Check the live revision and report release evidence in issue #35. Keep remaining field checks distinct from rendering defects.

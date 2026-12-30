# Design Studio backlog

The design chat records what growers need. The coding chat checks the current implementation, takes the next agreed item and reports the result here. Read this file at the start and end of technical work and when asked to check the backlog. This file does not send notifications.

The shared copy is on `codex/design-studio-backlog` until incorporated into `main`. Read the latest copy before editing. Preserve concurrent entries and use the current file SHA for GitHub updates. Keep garden names, coordinates, photos and client records out of this log.

## Priorities

| ID | Status on 30 December 2026 | What the grower should see |
| --- | --- | --- |
| **DS-02A** | **P0 · Do first · 30 December 2026** | Open a saved design over a chosen drone photo on the full Studio canvas |
| DS-01 | Verify [#1507](https://github.com/rorymclark-prog/ImbewuField/pull/1507) | Water and contour information when opening 03 Water |
| DS-02 | Verify #1507 in Studio and hosted MCP | Independent analysis layers on saved and future designs |
| DS-03 | Check coverage in #1507 | Consistent seasonal winds and editable sector questions |
| DS-04 | Check existing controls | Quick switching between dated photos and satellite imagery |
| DS-05 | Check existing tools | Smart driveway with a uniform connection to the gate |
| DS-06 | Check existing tools | Accurate snapping and selectable fence corners |
| DS-07 | Check existing tools | Surface materials separate from land use |
| DS-08 | New · Water view | Find saved site observations in Studio and link a note to a roof without tracing a gutter |

## Acceptance checks

### DS-02A · P0 · Show the saved layout on the chosen aerial

- Owner priority for the coding chat. Take this next ahead of other Studio features. Check for overlapping work before starting. Record branch, PR and preview here when picked up.
- Reproduce with two distinct versions on a test garden. Open a historical working drawing, select a later drone flight and open a saved future layout. Today only the tiny Versions preview changes. The main canvas still shows the historical drawing and Restore can be disabled. Switching layers cannot select a version.
- Open the selected version read-only at full size from Versions and from a combined versionId and flight link. Keep both selections on reload. Use the saved version’s geometry and registered photo alignment. Show the version name, flight date, read-only state and a clear return to the working drawing. Explain missing or incompatible data instead of silently showing the wrong drawing.
- Viewing must work while editing is locked. No restore, background change, writes to the garden or crop plan, or silent unlocking. Keep the separate editing issue in DS-02.
- Verify visually on split-screen and desktop. Confirm the full-size 05 Zones polygons AND 06 Planting beds and teaching path over the dated photo, with pan, zoom and layer toggles. Check that the working drawing and originals remain unchanged. Compare against the same saved version’s photo export. Test a second garden and the hosted MCP link. Use no client data in repository fixtures or screenshots.
- Report when ready for the design chat to verify the real saved proposal privately. A thumbnail, exported image or passing test suite alone does not close this item.

### DS-01 · Water and contours

- Reproduce with a saved historical drawing containing a roof, tank, level platform and four joined fence lines, without a separate boundary. The live view previously showed base features even with Contours enabled, with no explanation for the missing lines.
- Make the traced roof catchment and tank legible over a drone photo. Separate the potential catchment from the area known to feed a tank. Distinguish recorded outlets, possible runoff and proposed pipes. A tank discharging onto the ground does not establish a downstream route.
- Use the site boundary first. Use a single closed recorded fence only to clip guides when the boundary is absent. Leave open fences open. Mask roofs and level platforms. Label estimated guides with their source and vertical interval. Where inputs are missing, explain why guides are unavailable.
- Check Water and Earthworks on narrow and wide screens with the photo visible. Test a second garden with incomplete terrain data.

### DS-02 · Analysis layers and rollback

- 30 Dec · Restore blocker. Studio shows Saved, yet Versions says “Unlock the drawing to restore a version” and disables Restore for editing on desktop and narrow screens. The old Geometry Lock control was retired but the page still reads its persisted flag. Distinguish this from pending saves, storage errors and layer locks. Offer an explicit owner unlock with a clear reason. Test with the legacy lock enabled, then verify Save backup and restore, rollback, protected originals, and the selected aerial. Never clear a lock silently.
- Reproduce with a historical working map, a saved proposal containing Zones 0–5 and a later registered flight. Opening the version shows a thumbnail without the photo. Closing it returns to the working geometry even with Zones enabled. Let growers open that version read-only at full size on the chosen flight, switch to 05 Zones, zoom and compare. Keep the active version name and photo date visible. Verify the polygons match the version-specific Zones export, including Zone 5, with no restore, autosave, crop change or background replacement.
- Toggle Sector, Water, Shade and Contours independently over a historical version and a future design. Check opacity, hide all and return to the previous view. Verify geometry and the working revision remain unchanged after viewing another version.
- Show the season, time and height assumptions for shade. Distinguish a photographed shadow from modelled seasonal shade.
- Check hosted MCP discovery and actual calls separately from the web release. Verify version-specific view links, preview of analysis questions, approval and saved-copy recovery on test drawings.

### DS-03 · Sector analysis

- Compare regional wind sources, seasonal labels and arrow directions across Studio and MCP. Show where the wind comes from. Allow site observations to be distinguished from regional estimates.
- Let growers mark potential road dust, noise, smoke, fire exposure and gate traffic as questions using lines, arrows or areas. Keep unconfirmed checks separate from recorded features.

### DS-04 · Photo switching

- Switch directly between satellite providers and multiple dated drone photos without reopening the photo manager each time. Keep the viewport, drawing, alignment and active overlays. Show the selected date and fit warning. Leave the saved background unchanged unless explicitly requested.

### DS-05 · Smart driveway

- Preview a constant-width route from the actual gate to a chosen endpoint. Use the measured opening or a grower-entered width. Show a mismatch before saving. Keep the adjoining platform and gate fixed and support undo.

### DS-06 · Snapping and selection

- Make overlapping fence lines individually selectable at touch sizes. Preview joins to posts, corners and gate endpoints. Preserve deliberate openings. Verify shared endpoints after save, reopen and undo.

### DS-07 · Surface materials

- Keep use, material and level ground separate. Allow an unknown material. A continuous level platform should keep a consistent appearance without acquiring a parking or paving label. Verify the legend and the reopened drawing.

### DS-08 · Make saved water observations discoverable

- A saved place note can be read under Map → Places but is easy to miss in 03 Water. Show a link to the current garden’s notes and make it clear which changes affect a drawing. Keep private notes out of shared exports unless specifically selected.
- Let a grower attach a selected observation to a whole roof, tank or drawing version without a line. Preserve uncertain dates and outlets. A broken gutter does not establish zero collection or a working connection. Keep potential roof yield separate from actual collection.
- Check Pen on narrow screens with a pointer and touch. During one browser session the Draw line control was disabled and dragging panned the map with the photo both visible and hidden. Reproduce manually before diagnosing. Make draw and pan modes clear and provide an accessible alternative.
- Test a note saved via MCP while Studio is already open. Verify the note appears after sync, can be found on reopening, and leaves geometry and unrelated notes unchanged.

## Verification log

- 30 December 2026 · DS-02A · 30 December integration follow-up: previous exact-head `4ecbdcc4cf2667f11556bcb0bbe2e2d8becd0e7f` passed all eight combined-tree full-suite shards (11,793 tests, zero failures), final aggregate, both fast lanes, both rules jobs, hosted preview and desktop/split-screen visual checks. Main advanced to `d92193a8d67d6202093afc53f3a49ac8c211ec87` (#1517 private flagged AI page review). The only shared changed file was the release note. Integrated the new main as the second parent of `6553c5fbee12d83328356c4025244eb73d91961c`, retaining the exact upstream blobs and all previous DS-02A code/tests; the final comparison to current main is the same 19-file DS-02A delta. Preserved both release-note entries and anchored this one to the integration commit. New head `4eaaa429601efe10b5efd18c07a1d444ca495014` is mergeable, but needs its own [combined-tree CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52810992509), [push CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52810983758), [preview](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52810983718) and visual recheck. No client data changes, paid requests, or PLAN_VERSION change. Still draft, not merged.

- 30 December 2026 · DS-02A · 30 December exact-head visual follow-up — `4ecbdcc4cf2667f11556bcb0bbe2e2d8becd0e7f`: [desktop](https://imbewufield-642u8e732-rorymclark-9763s-projects.vercel.app/design/saved-version-review) and [680px split-screen](https://imbewufield-642u8e732-rorymclark-9763s-projects.vercel.app/design/saved-version-review?layout=split) hosted previews both use the actual saved-version viewer and synthetic data only. Garden A desktop and Garden B split-screen each show original and future geometries over their own June 2022 registered fixture. Split-screen showed green/on and white/off Zones/Planting toggles, co-registered zoom/pan (drag over a bed moved the entire view), safe incompatible-frame warning, and Escape returned to the opener with unchanged original fixture revision and photo checksum. Desktop combined-link reload retained the future selection and registered photo. Modal keyboard traversal returned to the first in-modal control after the browser focus boundary, never reaching an underlying editor control; Escape restored focus to the fixture opener. On the normal Studio access modal, sign-in preserved both link IDs; Escape removed only versionId and restored the working view. Real preview sign-in remains unavailable (Google hostname restriction); no bypass used. Exact push checks/rules/focused-render and preview green; six of eight combined-tree full-suite shards successful, shards 3 and 5 still running and aggregate pending. [PR CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52789753583) · [preview CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52789742269). Hosted MCP combined link must still be verified after release. No client data changes, paid renders, or PLAN_VERSION change. Still draft, not merged.

- 30 December 2026 · DS-02A · 30 December visual and integration follow-up: exact previous head `059b2919` passed all eight combined-tree full-suite shards and final aggregate, both fast lanes, both rules jobs and preview. On its [hosted synthetic fixture](https://imbewufield-r5dirvwe5-rorymclark-9763s-projects.vercel.app/design/saved-version-review), visually verified both distinct synthetic versions in both gardens, layer switching for Zones and Planting, photo and plan panning/zooming together without moving a bed, missing-frame warning, combined-link reload, original checksum/geometry preservation, and Escape/return focus. The actual signed-out Studio prompt preserved both IDs and closed correctly. No real signed-in account on preview (Google disallows its hostname). Integrated latest production `9b05f7256a562d208a9661086911f8a0c6479528` including newer AI/MCP functionality; reconciled connector tests, field instructions, release notes and canonical test manifest without losing upstream changes. New head `4ecbdcc4cf2667f11556bcb0bbe2e2d8becd0e7f` adds distinguishable on/off layer buttons, narrow-screen scroll and a preview-only same-origin split-screen fixture using the real viewer. Release-note anchor `c76104b48`; final delta is 19 scoped files. [New push CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52789742155); exact new combined-tree CI, preview, split-screen and hosted MCP link check remain outstanding. Still draft, no merge, client writes, paid requests or PLAN_VERSION change.

- 30 December 2026 · DS-02A · 30 December follow-up — head `059b2919ecf74abe095e412ca320170784c9ed8f` integrates production main `223939ccb3fd1daeed055fe3249a8c32e19aeafc` (#1507 analysis controls and #1508 roof records retained). Found and guarded read-only canvas dragging and step-based dimming. Added a preview-only synthetic review page using the real saved-version canvas, verified original-byte transport and same fixture geometry as the connector export tests. No account data or auth bypass. Current [PR full CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52758147249), [push fast lane](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52758138938), [preview](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52758138922) pending. Inspect two synthetic gardens and missing-frame state in the deployed preview, plus focus/return/reload. The hosted connector must be checked after deployment. Release-note anchor updated to integration commit ff8285a43. No PLAN_VERSION change, client writes or paid requests. Still draft.

- 30 December 2026 · DS-02A · Exact-head `5e74730e4` passed all eight PR full-suite shards, final `test`, checks, focused-render, rules, fast push lane and [Deploy preview](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52701954415). [Combined-tree CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52701961252). Synthetic second-garden/frame tests passed. Opened the actual hosted preview with synthetic IDs; sign-in notice and keyboard focus isolation were visible, but both Escape and Return left the prompt open after removing versionId. Draft [#1509](https://github.com/rorymclark-prog/ImbewuField/pull/1509) advanced to `01e8ef15fcfa95305e413a7f87bacd8835fb417c` with a router URL synchronisation fix and regression tests; visual recheck and CI pending. Still blocked on authenticated visual overlay, hosted combined link, and #1507 integration. No production or data changes.

- 30 December 2026 · DS-02A · Draft [#1509](https://github.com/rorymclark-prog/ImbewuField/pull/1509) advanced to `5e74730e49b407df0782045998b623c5b931e85d` and incorporated current main `fb804f3a3712e7ee17d5f393aa9d632ded8e2869`. Code inspection found that the saved viewer mistakenly screened registrations against the working drawing frame. It now supplies the saved version's verified frame, retaining the existing site, registration and original checksum checks. Added synthetic two-garden, incompatible-frame and working-view regressions. Confirmed the combined 11-file delta and release-note anchor; exact new-head CI and preview pending. #1507 remains separate, unmerged; reconcile and retest after it lands. Authenticated visual overlay verification and hosted version-plus-flight navigation remain blocked by preview sign-in. No production deployment, paid requests, garden writes or PLAN_VERSION change.

- 30 December 2026 · DS-02A · Exact-head push and pull-request full Tests passed at `432d239` (11,761/11,761 each, 0 failures or skips); both focused-render jobs passed 790/790 and both rules jobs and Deploy preview succeeded. [Push CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52639391284) · [PR CI](https://github.com/rorymclark-prog/ImbewuField/actions/runs/52639398250). Hosted MCP 1.5.8 independently returned read-only Zones and Planting images for the same saved version, revision and compatible photo registration; visually inspected both, and the saved-version studioUrl has versionId but no flight parameter. This verifies the export reference, not the new Studio overlay or combined URL navigation. Google sign-in rejects the hosted preview hostname; no authorised password session available. Full-screen signed-in visual comparison, viewer focus return, split screen, second synthetic/authorised garden, combined link and #1507 integration remain open. No merge, production deployment, client data writes or PLAN_VERSION change.

- 30 December 2026 · DS-02A · Draft [#1509](https://github.com/rorymclark-prog/ImbewuField/pull/1509) on `codex/ds-02a-saved-version-overlay` at `432d239`. Local typecheck, 790 render tests and focused version/photo tests passed. Full CI and preview pending. The exact-head hosted preview is READY and visually shows the signed-out access notice. Keyboard focus was checked cycling between Sign in and Return to working drawing, and stayed inside the modal. Google sign-in remains rejected for this preview hostname; authenticated registered-photo, split-screen, two-garden and hosted MCP checks remain open. Preserve #1507's changes when integrating.\n
Record the ID, branch or PR, test outcome, visual check, Studio release, hosted MCP release if relevant, and remaining gaps. Only mark an item verified after checking the relevant user-facing result. Use test gardens for writes. Follow the project release rules.

- 29 December 2026 · DS-01–03 · #1507 was an open draft at `0a3f916` when reviewed. Its description covers contour fallback, layer controls, wind sources and MCP analysis checks. The coding chat is handling verification. Production and hosted MCP results remain to be recorded.

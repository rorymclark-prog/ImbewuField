# Design Studio backlog

The design chat records what growers need. The coding chat checks the current implementation, takes the next agreed item and reports the result here. Read this file at the start and end of technical work and when asked to check the backlog. This file does not send notifications.

The shared copy is on `codex/design-studio-backlog` until incorporated into `main`. Read the latest copy before editing. Preserve concurrent entries and use the current file SHA for GitHub updates. Keep garden names, coordinates, photos and client records out of this log.

## Priorities

| ID | Status on 29 December 2026 | What the grower should see |
| --- | --- | --- |
| DS-01 | Verify [#1507](https://github.com/rorymclark-prog/ImbewuField/pull/1507) first | Water and contour information when opening 03 Water |
| DS-02 | Verify #1507 in Studio and hosted MCP | Independent analysis layers on saved and future designs |
| DS-03 | Check coverage in #1507 | Consistent seasonal winds and editable sector questions |
| DS-04 | Check existing controls | Quick switching between dated photos and satellite imagery |
| DS-05 | Check existing tools | Smart driveway with a uniform connection to the gate |
| DS-06 | Check existing tools | Accurate snapping and selectable fence corners |
| DS-07 | Check existing tools | Surface materials separate from land use |
| DS-08 | New · Water view | Find saved site observations in Studio and link a note to a roof without tracing a gutter |

## Acceptance checks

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

Record the ID, branch or PR, test outcome, visual check, Studio release, hosted MCP release if relevant, and remaining gaps. Only mark an item verified after checking the relevant user-facing result. Use test gardens for writes. Follow the project release rules.

- 29 December 2026 · DS-01–03 · #1507 was an open draft at `0a3f916` when reviewed. Its description covers contour fallback, layer controls, wind sources and MCP analysis checks. The coding chat is handling verification. Production and hosted MCP results remain to be recorded.

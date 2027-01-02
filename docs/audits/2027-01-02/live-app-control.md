# Assistant control of the open app audit — 2027-01-02

- Auditor: Claude
- Reviewed revision: 2a78a3d097f761f3293892b169c6d8099a791ece, branch claude/project-thread-aorej0
- Deployment inspected: not inspected
- Previous audit: [connector implementation](../2026-11-03/assistant-connector-codex.md)
- Scope: connector live tools, drone photo in map export, Studio, Assistant connections
- Evidence type: source review, automated tests, browser against local emulators

## What was already done

The connector could read and export a design but could not move the app. Map exports
could use a registered historical photo, not the photo saved as the Studio background.

## Findings and disposition

| ID | User-visible problem or coverage gap | Status | Evidence and next action |
| --- | --- | --- | --- |
| live-app-001 | A chat could not open a garden or move the map on the owner's screen | implemented | `control_live_app` and `get_live_app`. Browser run on emulators opened a garden, showed the photo, hid panels and zoomed to a named feature |
| live-app-002 | A chat could not show a design over its saved drone photo | implemented | `export_design_drawing` background photo. Pixel and alignment tests in `functions/map-export-test.cjs` |
| live-app-003 | Chrome slows background tabs, and the chat is usually in front | needs verification | Timers avoid the one-minute throttle by design. Headless Chromium never hides a tab, so check in normal Chrome after release |
| live-app-004 | Safari may refuse to draw the canvas picture | needs verification | HTML labels are redrawn as SVG text first. Only Chromium was run |
| live-app-005 | isiZulu wording of the permission question is unreviewed | open | Needs a fluent reader |

## Safety

Screen control is off until the owner allows it, per account and per device. Requests
live in the owner's existing private records, so no rule changed. The app refuses
while a shape, form, question or saved version is open. A garden outside the
connection is never described. The saved photo address is never fetched: only an
object in the owner's own Studio folder is read. The background switch is saved with
the design, so it needs design access.

## Verification

- Typecheck: app and functions passed
- Full test suite: not run locally. The pull request runs it
- Affected tests: 2,466 app tests and the connector tests passed
- Output inspected: Studio, permission question, switch and both pictures at 1280 x 800
- Other limits: one real chat host, a physical phone and a hidden tab were not tried

This changes no saved sheet picture. `PLAN_VERSION` is unchanged.

## Next continuation

After release, refresh the assistant's tool list, allow one device and repeat the
browser run from a real chat with the app in a background tab.

# Historical photos on the Design Studio canvas

A signed-in grower can open an existing private alignment on the satellite canvas. A date selector, fade slider, movable panel and close control help compare the photo and drawing. The original, registration, chosen base, geometry, print inputs and paid maps are unchanged. Alignment is approximate.

## Checks

- TypeScript, 22 connector and release checks, 786 rendering checks, pending release notes and whitespace passed.
- Mounted the Studio canvas and account viewer in isolated Chrome using recorded MCP responses and the verified local originals. Network requests were intercepted locally. No live sign-in or live satellite layer was used in this test.
- Selected five dates with the mouse. Verified one selected download at a time, original dimensions and hash, the six matrix terms, 0 and 100 percent fade, refitting at a different zoom, switching gardens, closing and signing out. No edit callback fired.
- Reviewed the canvas at 960 × 640 and the controls at 375 × 545. The lower panel covered a point of interest, so the open controls now start above the image and can move down. The phone picker displays the date first for dated filenames.
- The private field test exposed a drawing that used report-page orientation. The photo overlay makes this mismatch visible. No photo registration changes a design or establishes surveyed corners.

Private imagery, coordinates and account credentials are excluded from this public log.

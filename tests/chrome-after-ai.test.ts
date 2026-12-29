import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

import * as legendLayout from '@/lib/sheet-legend-layout';

import {
  COMPOSED_SHEET_ASPECT_MARGIN,
  SHEET_CHROME_ELEMENTS,
  modelInputCarriesChrome,
  paidPolishNeedsChromePass,
} from '@/lib/sheet-chrome-pass';
import { AI_INPUT_WIDTH } from '@/lib/sheet-scale';
import { calculateSheetLegendPlacement, calculateStyleSheetSize } from '@/lib/reference-presentation';
import { fullTreatmentProtectPolicy } from '@/lib/locked-polish-flow';
import { SHEET_RENDER_RECIPE, savedSheetFreshness } from '@/lib/sheet-render-recipe';

// CHROME IS DRAWN AFTER THE AI PASS, ALWAYS.
//
// The sheet that forced this: "Planting · Photo Plan · AI polished · Geometry locked", a paid Full
// Treatment render, delivered with NO plant labels, NO legend panel, no title block, no north
// arrow and no scale bar — and the property boundary sitting on it as a hard vector line stamped
// over ground the model had completely repainted.
//
// Two failures, one picture. The second paid pass was handed the ALREADY-COMPOSED sheet, and an
// image model cannot reproduce 9px type, so it erased every label and repainted the legend. And
// the app's own re-draw of that chrome was conditional on a comparison — uploaded input SIZE
// against map size — that the upload pipeline guarantees will fail: capForAiInput uniformly
// downscales every AI-bound bitmap to AI_INPUT_WIDTH.
//
// Both halves are asserted here: the model never receives chrome, and the app always draws it.

const DESIGN_GLOSSY_SOURCE = readFileSync(
  new URL('../components/design/DesignGlossy.tsx', import.meta.url),
  'utf8',
);

/** Body of a `const <name> = useCallback(...)` up to the closing `}, [deps]);` at that indent. */
function callbackBody(name: string): string {
  const start = DESIGN_GLOSSY_SOURCE.indexOf(`const ${name} = useCallback(`);
  assert.notEqual(start, -1, `${name} not found — this test needs updating, not deleting`);
  const end = DESIGN_GLOSSY_SOURCE.indexOf('\n  }, [', start);
  assert.notEqual(end, -1, `could not find the end of ${name}`);
  return DESIGN_GLOSSY_SOURCE.slice(start, end);
}

function functionBody(signature: string, endMarker: string): string {
  const start = DESIGN_GLOSSY_SOURCE.indexOf(signature);
  assert.notEqual(start, -1, `${signature} not found — this test needs updating, not deleting`);
  const end = DESIGN_GLOSSY_SOURCE.indexOf(endMarker, start);
  assert.ok(end > start, `could not find the end of ${signature}`);
  return DESIGN_GLOSSY_SOURCE.slice(start, end);
}

// ── The regression itself ────────────────────────────────────────────────────────────────────

test('a downscaled map upload is never mistaken for a composed page', () => {
  // THE EXACT SHIPPED FAILURE. A High-quality sheet draws its map at frame.imgW (960) x SCALE 3 =
  // 2880px, and the upload is capped to AI_INPUT_WIDTH (1920). The old guard compared those two
  // numbers, found 960px of disagreement, concluded "legacy composed-page input", and skipped the
  // chrome pass on every single paid polish. The ratio is untouched by the cap, which is why the
  // decision is made on the ratio.
  const mapW = 2880;
  const mapH = 1400;
  const uploadedW = AI_INPUT_WIDTH;
  const uploadedH = Math.round(mapH * (AI_INPUT_WIDTH / mapW));

  assert.notEqual(uploadedW, mapW, 'this test is meaningless if the upload is not downscaled');
  assert.equal(modelInputCarriesChrome(uploadedW, uploadedH, mapW, mapH), false);
});

test('a real composed page IS recognised, at every map shape the sheet builder produces', () => {
  // A composed sheet is [gutter][map][gutter][legend]; the legend alone is 30% of the
  // gutter-inclusive canvas with a 360px floor. Ask the real size calculator rather than assuming.
  for (const [mapW, mapH] of [[2880, 1400], [1920, 1920], [1200, 2400], [600, 500]] as const) {
    const sheet = calculateStyleSheetSize(mapW, mapH);
    assert.equal(
      modelInputCarriesChrome(sheet.W, sheet.H, mapW, mapH),
      true,
      `a composed ${mapW}x${mapH} sheet must be recognised as carrying chrome`,
    );
    // And downscaling that page for upload must not change the answer either.
    const scale = AI_INPUT_WIDTH / sheet.W;
    if (scale < 1) {
      assert.equal(
        modelInputCarriesChrome(AI_INPUT_WIDTH, Math.round(sheet.H * scale), mapW, mapH),
        true,
        'the page verdict must survive the upload cap too',
      );
    }
  }
});

test('the aspect margin sits clear of both cases it separates', () => {
  // Map-only measures 1.00x the map aspect; the narrowest composed page the size calculator can
  // produce is well above the margin. If a layout change ever closes that gap, this fails here
  // rather than on a farmer's paid sheet.
  const narrowest = Math.min(
    ...[[2880, 1400], [1920, 1920], [1200, 2400], [600, 500]].map(([mapW, mapH]) => {
      const sheet = calculateStyleSheetSize(mapW, mapH);
      return (sheet.W / sheet.H) / (mapW / mapH);
    }),
  );
  assert.ok(COMPOSED_SHEET_ASPECT_MARGIN > 1, 'map-only artwork must fall below the margin');
  assert.ok(
    narrowest > COMPOSED_SHEET_ASPECT_MARGIN,
    `the narrowest composed sheet (${narrowest.toFixed(3)}x) must stay above the margin`,
  );
});

test('an unmeasurable input assumes the current map-only contract', () => {
  const cases: Array<[number, number, number, number]> = [
    [0, 0, 100, 100],
    [Number.NaN, 10, 100, 100],
    [10, 10, 0, 100],
  ];
  for (const [a, b, c, d] of cases) {
    assert.equal(modelInputCarriesChrome(a, b, c, d), false);
  }
});

// ── Who runs the chrome pass ─────────────────────────────────────────────────────────────────

test('the chrome pass is decided by the committed stage, not by what happens to be fetchable', () => {
  assert.equal(
    paidPolishNeedsChromePass({ resultKind: 'ai-polished', geometryLock: false, modelChromeStyle: false }),
    true,
    'a paid polish always gets the app chrome drawn back over it',
  );
  // A missing protect mask, a failed input fetch and a mismatched image size were each, at some
  // point, enough to skip the chrome pass. None of them is an input to this decision any more —
  // there is nowhere left to put them.
  assert.equal(
    paidPolishNeedsChromePass({ resultKind: 'hybrid', geometryLock: true, modelChromeStyle: false }),
    false,
    'the Hybrid tier composes its chrome further along its own path',
  );
  assert.equal(
    paidPolishNeedsChromePass({ resultKind: 'ai-polished', geometryLock: false, modelChromeStyle: true }),
    false,
    'Satellite Overlay is commissioned to draw its own legend — recomposing would nest a sheet in a sheet',
  );
  assert.equal(
    paidPolishNeedsChromePass({ resultKind: undefined, geometryLock: false, modelChromeStyle: false }),
    false,
    'an unstaged legacy job is not a paid polish',
  );
});

// ── The output always carries the app's legend rows and label chips ──────────────────────────

test('the chrome pass draws every app-owned element over the model art', () => {
  const pass = functionBody(
    'async function composeSheetChromeOverMapArt(',
    '\n}\n',
  );

  // Boundary stroke — drawn here, in the same pass as everything else, rather than byte-restored
  // alone onto repainted ground.
  assert.match(pass, /await burnPaintedBoundary\(unboundedArt, state, frame, refLayers, filter, W, H\)/);
  const boundaryPass = functionBody('async function burnPaintedBoundary(', '\nasync function buildProtectMask(');
  assert.match(boundaryPass, /drawBlueprintBoundary\(ctx, refLayers\.boundary/);
  assert.match(boundaryPass, /buildCanopyForeground\(map, state, frame, filter, W, H\)/,
    'the shared boundary pass must run behind foreground foliage on both paid stages');
  // Plant labels, leaders and the gutter layout: burnExactLabelLayer is the exact sheet's own
  // label block (drawGroundAreaNames + drawPlantMarks + sheetGutterLayout), so a paid sheet's
  // names are the exact sheet's names.
  assert.match(pass, /await burnExactLabelLayer\(mapArt, state, frame, refLayers, filter, W, H, labelMode\)/);
  // Legend panel, title block, north arrow, scale bar — and the gutter callouts the label planner
  // just laid out.
  assert.match(pass, /await composeStyleSheet\(\s*labelled\.map,/);
  assert.match(pass, /gutterLayout: labelled\.gutterLayout/);
  assert.match(pass, /labelMode,/);

  // The legend rows are DERIVED, never carried over from the model's picture: composeStyleSheet
  // falls back to sheetLegendRows for any caller that does not supply its own, and this caller
  // deliberately does not.
  assert.doesNotMatch(pass, /legendRows:/);
  assert.match(
    DESIGN_GLOSSY_SOURCE,
    /\.\.\.\(options\.legendRows \?\? sheetLegendRows\(state, refLayers, filter/,
    'composeStyleSheet must still derive legend rows from the saved design when none are supplied',
  );

  // Every element named in the contract has an owner in this pipeline.
  assert.deepEqual([...SHEET_CHROME_ELEMENTS], [
    'boundary-stroke',
    'plant-labels',
    'label-gutters',
    'legend-panel',
    'title-block',
    'north-arrow',
    'scale-bar',
  ]);
});

test('a full masterplan has one grouped inventory, not leader labels repeated in side gutters', () => {
  // Rory's full design render showed the same trees three times: a code on the map, a grouped
  // legend at right, then an item-by-item leader list in both cream margins. The last list made
  // the drawing smaller and the leaders crossed the whole farm. Focused layer sheets keep those
  // callouts; a complete plan must reserve its space for the actual map.
  const exactLabels = functionBody(
    'async function burnExactLabelLayer(',
    '\n/**\n * The name of a traced AREA',
  );
  assert.match(exactLabels, /filter === 'planting' \|\| filter === 'structures'/);
  assert.doesNotMatch(exactLabels, /filter === 'structures' \|\| filter === 'all'/,
    'the masterplan must not create a gutter row for every object');

  const composer = functionBody(
    'async function composeStyleSheet(',
    '\n// ── Persistence',
  );
  assert.match(composer, /includeLabelGutters\?: boolean/);
  // The margin decision now lives with the shared placement arithmetic. Check both the wiring
  // and its actual result; pinning the old inline ternary would reject that one-authority move
  // while still being unable to notice a helper that left the unwanted margins in place.
  // The old inline-call assertion could not guard the exported page envelope. The compact
  // masterplan was enlarged by the PDF, so the same size must now own placement AND paper.
  assert.match(composer, /const sheetSize = calculateStyleSheetSize\(mapW, H\)/);
  assert.match(composer, /calculateSheetLegendPlacement\(sheetSize,/);
  assert.match(composer, /padToPaperSheet\(canvas, sheetSize\.W\)/);
  assert.match(composer, /includeLabelGutters: options\.includeLabelGutters/);
  assert.match(composer, /const gutter = placement\.mapX/);
  const size = calculateStyleSheetSize(2200, 2400);
  const compact = calculateSheetLegendPlacement(size, { includeLabelGutters: false });
  assert.equal(compact.mapX, 0, 'the unpadded masterplan must not reserve duplicate callout bands');
  assert.equal(compact.legendX, size.mapW, 'the unpadded key follows the actual map');
  assert.ok(compact.W < size.W, 'the compositor omits leader bands; common paper is added afterwards without scaling');

  const pass = functionBody(
    'async function composeSheetChromeOverMapArt(',
    '\n}\n',
  );
  assert.match(pass, /includeLabelGutters: filter !== 'all'/,
    'the paid chrome pass must apply the compact masterplan layout too');
});

test('nothing can stop the chrome pass running on a paid polish', () => {
  const finisher = callbackBody('finishStyledSheet');
  const branchStart = finisher.indexOf('if (paidPolishNeedsChromePass({');
  assert.ok(branchStart > 0, 'the polish branch must be gated on the committed stage alone');
  const branch = finisher.slice(branchStart, finisher.indexOf('\n      // The model input and every exact overlay'));

  // The three old guards, each of which shipped a chrome-less paid sheet when it fired.
  assert.doesNotMatch(branch, /Math\.abs\(src\.width/, 'a size comparison must never gate the chrome pass');
  assert.doesNotMatch(branch, /restoreProtectedPixels\(/, 'the polish tier restores nothing');
  assert.doesNotMatch(
    branch,
    /if \(showcase && !locked && protectMask && sourceImage\)/,
    'a missing mask or a failed input fetch must not decide whether a sheet gets its legend',
  );

  // Both exits from the branch compose chrome. The catch path is the one that used to return the
  // bare source map, which is a map with no legend and no labels on it.
  const exits = branch.match(/return\s+\w+\.sheet;/g) ?? [];
  assert.equal(exits.length, 2, 'every exit from the polish branch must return a composed sheet');
  assert.match(branch, /catch \(err\)[\s\S]*composeSheetChromeOverMapArt\(/);

  // And the raw "ship what the model returned" exit is now closed to the polish stage.
  assert.match(
    finisher,
    /if \(showcase && !locked && !polishStage\) return restoredImage;/,
    'only the model-authored showcase tier may ship a model page without app chrome',
  );
});

test('the paid-difference gate scores map against map, so the chrome cannot flatter it', () => {
  // The chrome pass publishes the model art it composed around. Scoring the composed PAGE against
  // the map the model was given would count this app's own gutters, legend and title as the
  // model's work — a verbatim copy would then pass as "redrawn", and the gate would certify the
  // exact failure it exists to catch.
  assert.match(DESIGN_GLOSSY_SOURCE, /polishedMapRef\.current = composed\.mapArt;/);
  assert.match(DESIGN_GLOSSY_SOURCE, /polishedMapRef\.current = fallback\.mapArt;/);
  assert.match(DESIGN_GLOSSY_SOURCE, /if \(isPolishedResult\) polishedMapRef\.current = factualModelImage;/);
  assert.match(DESIGN_GLOSSY_SOURCE, /const polishedArtifact = polishedMapRef\.current \?\? finalSheet;/);
});

test('the polish protect mask still marks only the app-owned boundary corridor', () => {
  // Nothing is byte-restored on this tier any more; the boundary is redrawn as chrome instead. The
  // mask stays because the difference gate needs to know which pixels the farmer sees the app's
  // version of — and it must not grow, because every protected pixel is a pixel the model is no
  // longer asked to have changed.
  const policy = fullTreatmentProtectPolicy();
  assert.equal(policy.protectBoundary, true);
  for (const key of ['protectOutside', 'protectDriveway', 'protectHouse', 'protectLines', 'protectItems', 'protectUnmarkedGround'] as const) {
    assert.equal(policy[key], false, `${key} must stay editable — protecting it would weaken the gate`);
  }
});

// ── The model input excludes chrome, on every paid path ──────────────────────────────────────

test('the design-layer polish uploads the Hybrid MAP, never the Hybrid page', () => {
  const flow = callbackBody('generateOneViaQueue');
  assert.match(
    flow,
    /const polishSource = fullSheetPolish \? hybridMapForPolishRef\.current : null;/,
    'the polish input is the stashed map, keyed by filter',
  );
  assert.match(flow, /const exactSheetInput = fullSheetPolish && polishSource \? polishSource\.map : null;/);
  // hybridResultRef holds the composed PAGE. It may be consumed (so a stale sheet cannot leak into
  // a later render) but it must never become an upload.
  assert.doesNotMatch(
    flow,
    /compositeDataUrl: hybridResultRef/,
    'the composed page must never be uploaded to the model',
  );
  // The stash uses the pre-label map and a cancelled completion may never overwrite it.
  assert.match(
    DESIGN_GLOSSY_SOURCE,
    /if \(locked && canPublish\(\)\) hybridMapForPolishRef\.current = \{ key: f, map: final \};/,
  );
});

test('Sector uploads unannotated artwork while Existing Site retains its map-only crop', () => {
  const flow = callbackBody('generateSectorViaQueue');
  assert.match(
    flow,
    /kind === 'sector'[\s\S]*?hybridMapForPolishRef\.current\.map[\s\S]*?: await cropStyleSheetToMap\(hybridInput, mapWidth, mapHeight\)/,
    'a Sector crop still contains analysis, so it must use raw artwork; Base keeps its crop',
  );
  assert.match(flow, /compositeDataUrl: composite,/);
  assert.doesNotMatch(
    flow,
    /const composite = hybridInput\s*$/m,
    'the raw composed page must not become the composite',
  );
});

test('Phasing uploads the map column, and the schedule panel is not in the image at all', () => {
  const flow = callbackBody('generatePhasingViaQueue');
  assert.match(flow, /const compositeDataUrl = await cropSheetRegion\(/);
  assert.match(flow, /phasingMapColumn/, 'the crop must be the map column, by name');
  // Defence in depth: the panel is blanked as well as cropped away, so two independent steps have
  // to be wrong before a real date reaches a model.
  assert.match(flow, /blankPhasingPanel\(/);
  // A sheet-shaped mask over a map-shaped input would have frozen the right-hand quarter of the
  // MAP and hidden it from the difference gate.
  assert.match(flow, /const protectMaskDataUrl: string \| undefined = undefined;/);
  assert.doesNotMatch(DESIGN_GLOSSY_SOURCE, /function buildPhasingProtectMask\(/);
});

test('no paid path can rebuild a page-shaped protect mask', () => {
  // extendProtectMaskToStyleSheet existed only to widen a map mask onto a composed page. There is
  // no composed page in any paid pipeline any more, and its geometry (map at x=0, no gutters) was
  // one gutter out from every sheet composeStyleSheet has ever produced.
  assert.doesNotMatch(DESIGN_GLOSSY_SOURCE, /async function extendProtectMaskToStyleSheet\(/);
  assert.doesNotMatch(DESIGN_GLOSSY_SOURCE, /extendProtectMaskToStyleSheet\(/);
});

test('a change to what a paid sheet looks like bumps the recipe token', () => {
  // The last-render display effect re-serves whatever localStorage holds for this key on mount, so
  // without a bump the farmer (and Rory, checking the fix) sees the PRE-fix picture — the chrome-
  // less Full Treatment this whole change exists to stop re-serving — without rendering anything.
  assert.ok(
    DESIGN_GLOSSY_SOURCE.includes('+ `:${SHEET_RENDER_RECIPE}`'),
    'the last-render cache must use the same recipe authority as durable saved sheets',
  );
  // The former equality pinned r5 rather than the cache rule and rejected this legitimate
  // legend-shell repair. Pre-shared-panel bitmaps must remain available but read as older.
  assert.match(SHEET_RENDER_RECIPE, /^r[1-9]\d*$/);
  assert.ok(Number(SHEET_RENDER_RECIPE.slice(1)) > 5, 'the shared-panel recipe must differ from pre-repair r5');
  assert.equal(savedSheetFreshness({ planVersion: 'same', renderRecipe: 'r5' }, 'same'), 'older-render');
  assert.equal(savedSheetFreshness({ planVersion: 'same', renderRecipe: SHEET_RENDER_RECIPE }, 'same'), 'current');
  // PLAN_VERSION must NOT move with it: bumping that re-keys the gallery and takes paid renders
  // away from farmers who already have them.
  assert.match(
    DESIGN_GLOSSY_SOURCE,
    /PLAN_VERSION stays untouched/,
    'the r-token contract must keep saying why it is not a PLAN_VERSION bump',
  );
});

test('the locked paid render keeps model element artwork while exact Zones remain factual', () => {
  // Rory, holding a Photo Plan and a plain-paper plan both badged "AI Polished": "its just
  // giveing us exact theres no ai polished" … "i have asked and asked for you to correct this".
  //
  // He was right. The locked path restored every protected pixel from the source AND THEN stacked
  // exactFeatureOverlay — the app's own tree, bed and basin sprites — over the finished map. The
  // one region the protect mask deliberately leaves editable, the elements themselves, was covered
  // again a moment later, so the paid pass could not change the picture whatever the model did.
  // Exact, wearing a paid badge, charged for.
  //
  // What locked still guarantees, and what the stack below must keep: ground, structures, and
  // everything outside the plot stay exact, and labels/legend are drawn by the app from saved data.
  const src = readFileSync(new URL('../components/design/DesignGlossy.tsx', import.meta.url), 'utf8');
  // Zones keep their saved polygons. A fresh Structures result also omitted its recorded net
  // canopy, so the narrow shade-only helper may restore that permeable material. This replaces
  // the obsolete blanket 'undefined' claim, not the protection against restamping every plant.
  // Its executable test checks only cloth, exact saved dimensions and visible beds underneath.
  const at = src.indexOf("const overlayImage = f === 'zones'");
  assert.ok(at > 0, 'the locked overlay decision moved — re-pin it, do not delete this guard');
  // The decision ends at its terminating statement, independently of extra terrain arguments.
  const decision = src.slice(at, src.indexOf(': undefined;', at) + ': undefined;'.length);
  assert.match(decision, /const overlayImage = f === 'zones'[\s\S]*?\? buildZoneOverlay\([\s\S]*?: locked\s*\n?\s*\? buildRecordedShadeCoverOverlay\(renderState,renderFrame,f,W,H\)/,
    'locked artwork may receive only the narrow recorded-cover material, never the whole exact feature layer');
  const cover = src.slice(src.indexOf('function buildRecordedShadeCoverOverlay('), src.indexOf('function drawFilteredItems('));
  assert.match(cover, /if\(filter!=='structures'\)return undefined/, 'other painted sheets must not receive these stamps');
  assert.match(cover, /state.items.filter\(item=>isShadeClothStructure\(item.defId\)\)/, 'ordinary plants/structures must never be restored by this exception');
  // And the builder itself is gone: a full-resolution canvas per sheet that nothing consumes, on
  // the path iOS has been killing for memory.
  assert.ok(!/const exactFeatureOverlay =/.test(src),
    'the unused exact feature overlay is being built again');
  // The exact GROUND and STRUCTURE overlays must survive — they are the geometry half of the
  // promise, and dropping them would let the model repaint roofs and driveways.
  assert.ok(/stackOverlayImages\(exactGroundOverlay, structureOverlay/.test(src),
    'ground + structures are no longer composited exactly — geometry lock is now a lie');
});

test('Reference Blueprint zone edges stay map lines, never wide coloured berms', () => {
  const start = DESIGN_GLOSSY_SOURCE.indexOf('function buildZoneOverlay(');
  const end = DESIGN_GLOSSY_SOURCE.indexOf('\nfunction waterItemsFor(', start);
  const zonePainter = DESIGN_GLOSSY_SOURCE.slice(start, end);
  const widthRatios = [...zonePainter.matchAll(/lineWidth = Math\.max\([^,]+, W \* ([0-9.]+)\)/g)]
    .map((match) => Number(match[1]));
  assert.ok(widthRatios.length >= 2, 'zone keyline widths are no longer scale-aware');
  assert.ok(widthRatios.every((ratio) => ratio <= 0.01),
    'a Zone boundary exceeds 1% of map width and will read as a coloured berm');
  assert.doesNotMatch(zonePainter, /ctx\.clip\('evenodd'\)[\s\S]*?ctx\.stroke\(\)/,
    'the broad clipped inner-band painter has returned');
});

test('Reference Blueprint gives a soft aerial roof a definite traced plan silhouette', () => {
  const start = DESIGN_GLOSSY_SOURCE.indexOf('async function buildHouseOverlay(');
  const end = DESIGN_GLOSSY_SOURCE.indexOf('\n// Draw the traced driveway', start);
  const housePainter = DESIGN_GLOSSY_SOURCE.slice(start, end);
  const tone = housePainter.match(/benchmark without asking[\s\S]*?rgba\(42,55,53,([0-9.]+)\)/);
  assert.ok(tone, 'the benchmark roof treatment is no longer explicit');
  assert.ok(Number(tone[1]) >= 0.5,
    'the Reference Blueprint roof is too transparent to resolve a blurred aerial tile');
  assert.ok(Number(tone[1]) < 1,
    'the Reference Blueprint roof must retain some real source texture');
});

test('a short exact Sector sheet paints every key and every provenance note inside the legend frame', async () => {
  const map = { width: 1920, height: 1280 };
  const frame = { imgW: 960, imgH: 640, mPerPx: 0.2467116546579947, satDataUrl: 'photo' };
  const rows = [
    'Summer sun — ESE → N → WSW',
    'Winter sun — ENE → N → WNW',
    'Regional summer cooling wind — NE ᴬ',
    'Regional cold front — driving rain — SW ᴬ',
    'Regional berg wind — NW ᴬ',
    'Regional fire approach (NW) ᴬ',
    'Driveway access — dust & noise — NE',
    'Regional DEM contour — 5 m overview',
    'Terrace fall (from your entered levels)',
    'Cold-air drainage (inferred)',
    'Site boundary',
  ].map((text, index) => ({ swatch: '#446677', text: `${index + 1}. ${text}` }));
  const notes = [
    'PROPERTY-SPECIFIC EVIDENCE — latitude sun path, terrain fall, traced driveway access, coordinate climate grid.',
    'ᴬ REGIONAL SECTOR ASSUMPTIONS — wind, berg and fire directions are the documented regional pattern for coastal KwaZulu-Natal, not measurements at this site. Confirm local wind, fire and runoff directions by on-site observation before siting windbreaks or firebreaks. Sun path is computed from latitude. Bearings are TRUE north.',
    'COORDINATE CLIMATE GRID — summer mean FROM NE; winter mean FROM SW. This is coarse climatology for these coordinates, not an on-site wind observation.',
    'REGIONAL DEM CONTOURS — Mapbox Terrain-RGB overview, not a ground survey. Local horizontal/vertical accuracy and height datum are unverified; no excavation set-out. The separate five-point SRTM slope is indicative.',
  ].join(' ');
  const placement = calculateSheetLegendPlacement(calculateStyleSheetSize(map.width, map.height));
  const panel = legendLayout.sheetLegendPanelMetrics(placement.legendWidth, map.height);
  const left = placement.legendX + panel.contentLeft;
  const right = placement.legendX + panel.contentRight;
  const painted: { text: string; size: number; left: number; right: number; top: number; bottom: number; band: 'header' | 'rows' | 'footer' }[] = [];
  const symbols: { text: string; x: number; y: number; end: number }[] = [];
  let offsetX = 0;
  let offsetY = 0;
  let clipped = false;
  let rowBand: [number, number] | undefined;
  let mapPaint: number[] | undefined;
  const stack: { offsetX: number; offsetY: number; clipped: boolean }[] = [];
  const ctx = {
    font: '', textBaseline: '',
    fontSize() { return Number(this.font.match(/(\d+)px/)?.[1]); },
    measureText(text: string) { return { width: [...text].length * this.fontSize() * .63 }; },
    fillText(text: string, x: number, y: number) {
      const size = this.fontSize();
      const top = offsetY + y - (this.textBaseline === 'middle' ? size / 2 : size);
      painted.push({ text, size, left: offsetX + x, right: offsetX + x + this.measureText(text).width,
        top, bottom: top + size, band: clipped ? 'rows' : rowBand ? 'footer' : 'header' });
    },
    drawImage(_image: unknown, x: number, y: number, ...dimensions: number[]) { mapPaint = [x, y, ...dimensions]; },
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    rect(_x: number, y: number, _w: number, h: number) { rowBand = [y, y + h]; },
    clip() { clipped = true; },
    save() { stack.push({ offsetX, offsetY, clipped }); },
    restore() { ({ offsetX, offsetY, clipped } = stack.pop()!); },
    translate(x: number, y: number) { offsetX += x; offsetY += y; },
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const dependencies = {
    ...legendLayout, calculateStyleSheetSize, calculateSheetLegendPlacement,
    PAPER: '#fff', REFERENCE_LABEL_FONT: 'sans-serif', SHEET_BODY_FONT: 'sans-serif',
    document: { createElement: () => canvas }, loadImage: () => map, basemapAttribution: () => '',
    releaseCanvas() {},
    drawSheetLegendPanel: () => panel, releaseImageSource() {}, preloadReferenceArtworkUrls() {},
    drawStyleLegendSymbol(_ctx: unknown, row: typeof rows[number], x: number, y: number, width: number) {
      symbols.push({ text: row.text, x: offsetX + x, y: offsetY + y, end: offsetX + x + width });
    },
    roundRectPath() {}, drawBlueprintScaleBar() {}, drawSheetNorthArrow() {}, finishClassicSheet() {},
    padToPaperSheet: () => 'finished', UserFacingError: Error,
  };
  const compose = functionBody('async function composeStyleSheet(', '\n// extendProtectMaskToStyleSheet');
  const js = ts.transpileModule(compose, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const render = new Function(...Object.keys(dependencies), `${js}; return composeStyleSheet;`)(...Object.values(dependencies));
  const result = await render('map', {}, frame, {}, 'all', 'Synthetic farm',
    'Property evidence: latitude sun path, terrain fall, traced driveway access, coordinate climate grid',
    'Sector analysis', false, true, {
      sheetNumber: '02', legendRows: rows, footerHeading: 'NOTES & PROVENANCE', footerBox: true,
      footerText: notes,
    });

  assert.equal(result, 'finished');
  assert.deepEqual(mapPaint, [placement.mapX, 0], 'the layout must preserve map position and scale');
  assert.ok(rowBand);
  assert.deepEqual(symbols.map(symbol => symbol.text), rows.map(row => row.text));
  assert.ok(symbols.every(symbol => symbol.x >= left && symbol.end <= right && symbol.y >= rowBand![0] && symbol.y <= rowBand![1]));
  const keyText = painted.filter(glyph => glyph.band === 'rows');
  assert.equal(keyText.map(glyph => glyph.text).join(' '), rows.map(row => row.text).join(' '));
  assert.ok(keyText.every(glyph => glyph.size >= 9 && glyph.top >= rowBand![0] && glyph.bottom <= rowBand![1]));
  const footer = painted.filter(glyph => glyph.band === 'footer');
  assert.equal(footer.map(glyph => glyph.text).join(' '), `NOTES & PROVENANCE ${notes}`);
  assert.ok(footer.every(glyph => glyph.size >= 12 && glyph.top >= rowBand![1] && glyph.bottom <= panel.contentBottom));
  assert.ok(painted.every(glyph => glyph.left >= left && glyph.right <= right), 'no wording extends outside the panel');
});

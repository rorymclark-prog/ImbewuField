import { reportMapType } from '../lib/report-map-selection';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { STYLE_LINES } from '../lib/producer-prompt.ts';
import { EXACT_PLANTING_FINISHES } from '../lib/planting-cartography.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { act, create } from 'react-test-renderer';
import ts from 'typescript';
import { newestSavedMapForSheet, savedMapSheetNo } from '../lib/saved-map-preview.ts';
import { useEscapeClose } from '../lib/use-escape-close.ts';

const glossy = readFileSync(new URL('../components/design/DesignGlossy.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../components/design/DesignGlossy.module.css', import.meta.url), 'utf8');
const page = readFileSync(new URL('../app/design/page.tsx', import.meta.url), 'utf8');

// Execute the actual rerun callback: checking only the fresh image's creation misses a saved
// gallery selection which still wins the centre preview (reproduced in the deployed sample).
const glossyTree = ts.createSourceFile('DesignGlossy.tsx', glossy, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let rerunCallback: ts.ArrowFunction | undefined;
function findRerun(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(glossyTree) === 'runCurrentSheet'
    && node.initializer && ts.isCallExpression(node.initializer)) {
    const callback = node.initializer.arguments[0];
    if (callback && ts.isArrowFunction(callback)) rerunCallback = callback;
  }
  ts.forEachChild(node, findRerun);
}
findRerun(glossyTree);
assert.ok(rerunCallback, 'the visible render actions need a shared rerun entry point');
const rerunJs = ts.transpileModule(`const rerun = ${rerunCallback.getText(glossyTree)}; return rerun;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

for (const [label, flags, renderer] of [
  ['base', { exactSheet: 'base' }, 'renderBaseMap'],
  ['sector', { exactSheet: 'sector' }, 'renderSectorMap'],
  ['Phasing', { exactSheet: 'implementation' }, 'renderImplementationMap'],
  ['Phasing AI', { phasingAiMode: true }, 'generatePhasingViaQueue'],
  ['sector AI', { restyleAiKind: 'sector' }, 'generateSectorViaQueue'],
  ['styled', { producerStyle: 'reference' }, 'generateOneViaQueue'],
  ['analysis', { analysisStyle: 'implementation' }, 'generate'],
  ['design', {}, 'renderDesignMap'],
] as const) {
  test(`a new ${label} render leaves the older saved preview before dispatch`, () => {
    const events: unknown[][] = [];
    const autoPreviewHandledKeyRef = { current: null as string | null };
    const scope: Record<string, unknown> = Object.assign({
      selectedSheet: null, exactSheet: null, phasingAiMode: false,
      restyleAiKind: null, producerStyle: null, analysisStyle: null,
      gallerySiteId: 'qa-site', selectedNo: '09', autoPreviewHandledKeyRef,
      setGalleryViewId: (id: string | null) => events.push(['preview', id]),
    }, flags);
    for (const name of ['renderBaseMap', 'renderSectorMap', 'renderImplementationMap',
      'generatePhasingViaQueue', 'generateSectorViaQueue', 'generateOneViaQueue', 'generate', 'renderDesignMap']) {
      scope[name] = () => {
        assert.deepEqual(events, [['preview', null]],
          'a selected historical map otherwise masks the newly produced image');
        assert.equal(autoPreviewHandledKeyRef.current, 'qa-site:09',
          'late metadata must not reopen an old map after the deliberate rerun');
        events.push(['render', name]);
        return name;
      };
    }
    const run = new Function(...Object.keys(scope), rerunJs)(...Object.values(scope));
    assert.equal(run(), renderer);
    assert.deepEqual(events, [['preview', null], ['render', renderer]]);
  });
}

function expectGalleryEscapeRoutes() {
  const start = glossy.indexOf('  const galleryDialogRef =');
  const end = glossy.indexOf('\n  // A stable cache key', start);
  assert.ok(start > 0 && end > start, 'the real saved-map controls must remain covered');
  const js = ts.transpileModule(glossy.slice(start, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const controls = new Function('scope', `with(scope) { ${js} }`);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    for (const galleryOpen of [false, true]) {
      const events = new EventTarget();
      Object.defineProperty(globalThis, 'window', { configurable: true, value: events });
      const changes: Record<string, unknown> = {};
      const Probe = ({ zoomOpen }: { zoomOpen: boolean }) => {
        controls({
          galleryOpen, galleryZoomOpen: zoomOpen, useRef: React.useRef,
          useCallback: React.useCallback, useDialogFocus() {}, useEscapeClose,
          setGalleryOpen: (value: boolean) => { changes.gallery = value; },
          setGalleryViewId: (value: string | null) => { changes.view = value; },
          setGalleryZoomOpen: (value: boolean) => { changes.zoom = value; },
          setExportMode: (value: boolean) => { changes.export = value; },
          setExportSel: (value: Set<string>) => { changes.selection = value; },
        });
        return null;
      };
      const press = (key: string) => {
        const event = new Event('keydown');
        Object.defineProperty(event, 'key', { value: key });
        act(() => { events.dispatchEvent(event); });
      };
      let view!: ReturnType<typeof create>;
      act(() => { view = create(React.createElement(Probe, { zoomOpen: true })); });
      try {
        press('Enter');
        assert.deepEqual(changes, {}, 'ordinary keys cannot dismiss a map');
        press('Escape');
        assert.deepEqual(changes, { zoom: false }, 'Escape closes the full-screen map first');
        if (galleryOpen) {
          act(() => { view.update(React.createElement(Probe, { zoomOpen: false })); });
          press('Escape');
          assert.deepEqual(changes, {
            zoom: false, gallery: false, view: null, export: false, selection: new Set(),
          }, 'the next Escape closes the gallery and clears its selection');
        }
      } finally { act(() => { view.unmount(); }); }
    }
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else delete (globalThis as any).window;
  }
}

test('Glossy owns the whole studio width instead of inheriting the drawing rails', () => {
  assert.match(page, /canvasState && canvasState\.step !== 'glossy'/,
    'the drawing wizard must not stay mounted beside Preview & Export');
  // The farmer can now request Layers in Simple too. The actual visible docks determine
  // these margins, including when a split window constrains both widths.
  assert.match(page, /marginLeft: isPhone \|\| canvasState\?\.step === 'glossy' \? 0 : elementsReservedPx/,
    'the drawing map must keep a gutter matching the farmer-adjusted Elements dock');
  assert.match(page, /marginRight: isPhone \|\| canvasState\?\.step === 'glossy' \? 0 : layersReservedPx/,
    'the drawing map must keep a gutter matching the farmer-adjusted Layers dock');
  assert.match(page, /const elementsReservedPx = reservedDesktopPanelSpace\(effectiveWorkspaceMode, effectiveDesktopPanelLayout\.elements\)/,
    'elementsReservedPx must still be the real reserved-space calculation for All tools');
  assert.match(page, /gardenDock = gardenLayers && !isPhone && effectiveWorkspaceMode === 'docked'/,
    'a closed or floating garden panel must not take space away from the map');
  assert.match(page, /dockLayout = rivierDock \|\| gardenDock \? computeRivierDesktopPanelLayout/,
    'both gardens use the same available-width limit');
  assert.match(page, /layersReservedPx = dockLayout \? reservedDesktopPanelSpace\('docked', dockLayout\.layers\) : 0/,
    'reserve the actual width of the docked Layers panel only');
});

test('the live Glossy component, not the prototype route, owns all three preview rails', () => {
  assert.match(glossy, /className=\{compact \? undefined : styles\.settingsRail\}/);
  assert.match(glossy, /className=\{compact \? undefined : styles\.mapStage\}/);
  assert.match(glossy, /className=\{styles\.savedRail\}/);
  assert.match(css, /grid-template-columns:\s*minmax\(250px, 300px\) minmax\(0, 1fr\) minmax\(250px, 300px\)/);
  assert.doesNotMatch(glossy, />Preview &amp; Export</,
    'new farmer-facing workspace text must remain attached to the active app language');
});

test('Preview map chooses a starting sheet without reviving the retired compact workspace', () => {
  assert.match(glossy, /const compact = false;/);
  assert.doesNotMatch(glossy, /const compact = initialFilter != null/,
    'a starting filter is navigation state, not permission to swap the entire Glossy UI');
});

test('the left rail reads as one numbered Preview & Export workflow', () => {
  assert.match(glossy, /className=\{styles\.controlsBackdrop\}/);
  for (let number = 1; number <= 5; number += 1) {
    assert.match(glossy, new RegExp(`WorkflowHeading number=\\{${number}\\}`));
  }
  // The tester-only engine/style steps disappear for ordinary accounts.
  assert.match(glossy, /WorkflowHeading number=\{aiRenderOn \? 6 : 4\}/);
  assert.match(css, /\.controlsBackdrop \{[\s\S]*?grid-row: 2 \/ span 2;/,
    'settings and finish controls should sit on one visual panel rather than swapped cards');
});

test('saved-map rail stays thumbnail-only and the centre loads at most one full image', () => {
  const railStart = glossy.indexOf('<aside className={styles.savedRail}');
  const modalStart = glossy.indexOf('{/* ── Saved-maps gallery', railStart);
  assert.ok(railStart > 0 && modalStart > railStart, 'saved-map rail boundaries moved');
  const rail = glossy.slice(railStart, modalStart);

  assert.match(rail, /<img src=\{item\.thumb\}/,
    'the list must render its small thumbnails, not decode every full saved sheet');
  assert.doesNotMatch(rail, /item\.image \?\?/,
    'a full-image fallback in every rail row recreates the iPhone memory crash');
  assert.match(glossy, /const railPreviewImage = galleryViewItem\s*\? \(galleryViewImage \?\? galleryViewItem\.image/,
    'the selected row should be the only saved sheet promoted to the centre preview');
});

test('All sheets uses the large centre stage instead of reducing maps to a modal grid', () => {
  const toolbar = glossy.indexOf('<div className={styles.stageToolbar}');
  const savedStage = glossy.indexOf('className={styles.savedGalleryStage}', toolbar);
  const mapStageEnd = glossy.indexOf('<div className={compact ? undefined : styles.actionsRail}', savedStage);
  const stage = glossy.slice(toolbar, mapStageEnd);

  assert.ok(toolbar >= 0 && savedStage > toolbar && mapStageEnd > savedStage,
    'the centre stage must own the All sheets view');
  assert.match(stage, /setStageScope\('saved'\)/);
  assert.match(stage, /stageScope === 'saved'/);
  assert.match(stage, /setGalleryViewId\(item\.id\);[\s\S]*?setStageScope\('sheet'\)/,
    'opening a large saved-map tile should return to that map’s full preview');
  assert.match(css, /\.savedGalleryGrid \{[\s\S]*?minmax\(210px, 1fr\)/,
    'saved maps need a card size useful for judging a whole plan');
});

test('a phone never repairs legacy thumbnails beside an exact render', () => {
  const loadStart = glossy.indexOf('void loadSheetMetas(gallerySiteId)');
  const pushStart = glossy.indexOf('const pushGallery = useCallback', loadStart);
  assert.ok(loadStart > 0 && pushStart > loadStart, 'saved-gallery loading effect moved');
  const loadEffect = glossy.slice(loadStart, pushStart);
  assert.match(loadEffect, /if \(phoneGradeDevice\(\)\) return;[\s\S]*?backfillThumbnails/,
    'mobile must stop before legacy full-image decodes can compete with sheet composition');
});

test('saved maps can switch sites without retargeting the open design or a paid render', () => {
  const railStart = glossy.indexOf('<aside className={styles.savedRail}');
  const modalStart = glossy.indexOf('{/* ── Saved-maps gallery', railStart);
  const rail = glossy.slice(railStart, modalStart);

  assert.match(rail, /<select[\s\S]*?value=\{gallerySiteId\}[\s\S]*?gallerySiteOptions\.map/,
    'the live Saved maps rail needs a direct site selector');
  assert.match(glossy, /loadSheetMetas\(gallerySiteId\)/,
    'changing the selector must load the chosen site, not keep showing the open design');
  assert.match(glossy, /clearSheets\(gallerySiteId\)/,
    'Manage → Clear must apply to the site named by the gallery selector');
  assert.match(glossy, /sheetExportFileName\(\s*gallerySiteName,/,
    'downloads from another site must carry that site name, not the open design name');
  assert.match(glossy, /saveSheet\(\{ \.\.\.item, siteId: targetSiteId/,
    'rendered sheets must remain attached to their captured design, never the browsed gallery site');
  assert.match(glossy, /const targetSiteId = provenance\.siteId \?\? state\.siteId/);
  assert.doesNotMatch(glossy, /saveSheet\(\{ \.\.\.item, siteId: gallerySiteId/,
    'browsing another site must not retarget a paid render');
});

test('saved-map preview downloads the selected durable image and follows sheet-aware controls', () => {
  assert.match(glossy, /link\.href = stageResultImage/);
  assert.match(glossy, /onClick=\{handleStageDownload\}/);
  assert.match(glossy, /galleryViewItem\.resultKind === 'exact'[\s\S]*?t\('designGlossyExactCanvas'\)/,
    'the export summary must describe the saved sheet being previewed, not stale style controls');
  assert.match(glossy, /newestSavedMapForSheet\(gallery, selectedNo\)/,
    'the empty centre should open the newest saved map for the chosen plan-set sheet');
  assert.match(glossy, /galleryLoadedSiteId !== gallerySiteId/,
    'site switching must wait for the selected site rather than preview a stale farm');
  assert.match(glossy, /previous\.selectedNo === selectedNo[\s\S]*?previous\.producerStyle !== producerStyle[\s\S]*?setGalleryViewId\(null\)/,
    'changing only the underlay or style must return to the not-yet-generated state');
  assert.match(glossy, /underlay: r\.underlay/,
    'restored gallery rows must retain the underlay baked into each immutable bitmap');
  assert.match(glossy, /underlay: provenance\.underlay \?\? underlay,\s*\n\s*freshness: 'current'/,
    'a new exact or AI sheet must save the underlay that was actually rendered');
  assert.match(glossy, /savedSheetUnderlayNote\(galleryViewItem\.underlay, underlay\)/,
    'the selected saved map must distinguish its baked underlay from the picker for the next render');
});

test('saved-map labels from every plan-set layer select the right sheet', () => {
  const examples: Array<[string, string]> = [
    ['Existing site & base · Exact master', '01'],
    ['Sun & Wind (sector) map · AI illustrated', '02'],
    ['Zones map · Reference Blueprint · Exact styled', '03'],
    ['Water map · Exact master', '04'],
    ['Earthworks map · Exact master', '05'],
    ['Planting map · older render', '06'],
    ['Structures map · Exact master', '07'],
    ['Full design · Photo Plan · AI Polished · geometry locked', '08'],
    ['Implementation & phasing · Exact master', '09'],
  ];
  for (const [label, sheetNo] of examples) assert.equal(savedMapSheetNo(label), sheetNo);
  assert.equal(savedMapSheetNo('Unclassified legacy drawing'), null);
});

test('the newest saved map for a sheet wins without crossing into another layer', () => {
  const items = [
    { id: 'old-water', label: 'Water map · Exact master' },
    { id: 'whole', label: 'Whole design · Exact master' },
    { id: 'new-water', label: 'Water map · Photo Plan · AI Polished · geometry locked' },
  ];
  assert.equal(newestSavedMapForSheet(items, '04')?.id, 'new-water');
  assert.equal(newestSavedMapForSheet(items, '03'), null);
});

test('a completed free Exact map no longer keeps saying it is building', () => {
  const exactStart = glossy.indexOf('const renderDesignMap = useCallback');
  const exactEnd = glossy.indexOf('// Deterministic Implementation', exactStart);
  assert.ok(exactStart > 0 && exactEnd > exactStart, 'exact renderer boundaries moved');
  assert.match(glossy.slice(exactStart, exactEnd), /else if \(!hybridAfterExactRef\.current\)[\s\S]*?setNotice\(null\)/,
    'the success path must clear its progress line unless it is advancing into paid Hybrid');
});

test('desktop, tablet and phone each have an explicit responsive layout', () => {
  assert.match(css, /@media \(max-width: 900px\)/,
    'landscape tablets should keep all three rails beside one another like the approved reference');
  const phoneCss = css.slice(css.indexOf('@media (max-width: 760px)'));
  assert.ok(phoneCss.length > 0, 'the phone breakpoint is missing');
  assert.match(phoneCss, /\.workspace \{[\s\S]*?display: flex;[\s\S]*?flex-direction: column;/,
    'phone layout must become a scrollable single column rather than crush three rails together');
  assert.match(phoneCss, /\.workspace \{[\s\S]*?position: absolute;[\s\S]*?height: 100%;[\s\S]*?overflow-y: auto;/,
    'the phone column must own a bounded scrollport because the global page body cannot scroll');
  assert.doesNotMatch(phoneCss, /\.workspace \{[\s\S]*?overflow: visible;/,
    'visible overflow puts the map and export actions below the locked page viewport');
});

test('map-toolbar chrome only shows controls that explain or change the preview', () => {
  const toolbarStart = glossy.indexOf('<div className={styles.stageToolbar}>');
  const toolbarEnd = glossy.indexOf('</div>', toolbarStart);
  assert.ok(toolbarStart > 0 && toolbarEnd > toolbarStart, 'preview toolbar boundaries moved');
  const toolbar = glossy.slice(toolbarStart, toolbarEnd);
  assert.match(toolbar, /designGlossyPreviewScope/);
  assert.doesNotMatch(toolbar, /stageChip|SeasonalSun|<Wind|<Sun/,
    'static weather pills look like site analysis controls but carry no site data or action');
});

test('a long settings rail cannot stretch the sheet preview into a black screen', () => {
  const stageStart = css.indexOf('.mapStage {');
  const stageEnd = css.indexOf('\n}', stageStart);
  assert.ok(stageStart >= 0 && stageEnd > stageStart, 'map stage rule moved');
  assert.match(css.slice(stageStart, stageEnd), /align-self:\s*start;/,
    'the centre stage must size to its sheet instead of stretching to the taller settings rail');

  const frameStart = css.indexOf('.resultImageFrame {');
  const frameEnd = css.indexOf('\n}', frameStart);
  assert.ok(frameStart >= 0 && frameEnd > frameStart, 'result image frame rule moved');
  assert.match(css.slice(frameStart, frameEnd), /background:\s*#fbf6ec;/i,
    'any contain-fit remainder should read as sheet paper, never a black panel');
});

test('the centre sheet opens full screen and has three simple ways back', () => {
  const previewStart = glossy.indexOf('className={styles.stagePreviewButton}');
  assert.ok(previewStart > 0, 'the centre sheet should be an obvious full-screen trigger');
  assert.match(glossy.slice(previewStart, previewStart + 700), /onClick=\{\(\) => setGalleryZoomOpen\(true\)\}/);
  assert.match(glossy, /galleryZoomOpen && stageResultImage/,
    'both newly rendered and saved centre sheets should use the full-screen viewer');
  assert.match(glossy, /createPortal\(\([\s\S]*?document\.body\)/,
    'phone layouts must mount the viewer at the page root so a sheet container cannot clip it');
  assert.match(glossy, /aria-modal="true"/);
  // The shared Escape hook replaced the inline listener after it lost events during rerenders.
  // Exercise real key events through that hook and the component's current callbacks instead
  // of pinning a listener spelling that cannot prove the farmer can dismiss the map.
  expectGalleryEscapeRoutes();
  assert.match(glossy, /onClick=\{\(\) => setGalleryZoomOpen\(false\)\}[\s\S]*?designGlossyCloseFullScreen/,
    'the backdrop and visible close button should both leave full screen');
});

test('the full-screen sheet itself minimises, with a visible non-blocking cue', () => {
  const viewerStart = glossy.indexOf('{galleryZoomOpen && stageResultImage');
  const viewer = glossy.slice(viewerStart);
  assert.ok(viewerStart > 0, 'full-screen viewer boundaries moved');
  assert.match(viewer, /<img[\s\S]*?onClick=\{\(\) => setGalleryZoomOpen\(false\)\}[\s\S]*?cursor: 'zoom-out'/,
    'the map image must minimise the viewer instead of swallowing the backdrop click');
  assert.match(viewer, /designGlossyClickMapToMinimise/,
    'the full-screen viewer should explain the direct map action without blocking the image');
});

test('enlarging a finished map keeps its original image and lets a reader pan without dismissing it', () => {
  const start = glossy.indexOf('{galleryZoomOpen && stageResultImage') + 1;
  const endMarker = '), document.body)';
  const end = glossy.indexOf(endMarker, start) + endMarker.length;
  const js = ts.transpileModule(`return (${glossy.slice(start, end)});`, {
    fileName: 'viewer.tsx', compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const render = new Function('scope', `with (scope) { ${js} }`);
  const source = 'saved-map.png';
  const dragOrigin = { current: null };
  const simulated: unknown[] = [];
  function Viewer() {
    const [inspectDetail, setInspectDetail] = React.useState(false);
    return render({ React, inspectDetail, setInspectDetail, dragOrigin, document: { body: {} },
      galleryZoomOpen: true, stageResultImage: source, galleryZoomRef: null, fullScreenTitle: 'Sector',
      createPortal: (node: React.ReactNode) => node, formatDesignTranslation: () => 'Sector',
      t: (key: string) => key, DARK: '#111', styles: {}, X: 'span', ZoomIn: 'span', ZoomOut: 'span',
      setGalleryZoomOpen: () => assert.fail('inspection must keep the map open'),
      canSimulate: true, galleryViewItem: { label: 'Sector' }, gallerySiteId: 'site-a', state: { siteId: 'site-a' },
      reportMapType, onSimulate: (map: unknown) => simulated.push(map), simulateText: (en: string) => en,
      GREEN: '#234', PAPER: '#fff', Play: 'span',
    });
  }
  const view = create(React.createElement(Viewer));
  try {
    let simulateStopped = false;
    view.root.findAllByType('button').at(-1)!.props.onClick({ stopPropagation() { simulateStopped = true; } });
    assert.deepEqual(simulated, ['sector'], 'the full-screen map opens its own simulation');
    assert.ok(simulateStopped, 'starting the simulation must not reach the close-on-click backdrop');
    const toggle = () => view.root.findAllByType('button')[1].props.onClick({ stopPropagation() {} });
    act(toggle);
    const pane = view.root.findByProps({ role: 'region' });
    assert.equal(pane.findByType('img').props.src, source);
    let stopped = false;
    pane.props.onClick({ stopPropagation() { stopped = true; } });
    assert.ok(stopped, 'a touch on a detail must not reach the close-on-click backdrop');
    const target = { scrollLeft: 150, scrollTop: 75, setPointerCapture() {}, hasPointerCapture: () => true,
      scrollTo(x: number, y: number) { this.scrollLeft = x; this.scrollTop = y; } };
    const event = { pointerType: 'mouse', button: 0, pointerId: 1, clientX: 40, clientY: 25, currentTarget: target };
    pane.props.onPointerDown(event);
    pane.props.onPointerMove({ ...event, clientX: 65, clientY: 10 });
    assert.deepEqual([target.scrollLeft, target.scrollTop], [125, 90]);
    pane.props.onLostPointerCapture();
    assert.equal(dragOrigin.current, null);
    act(toggle);
    assert.equal(view.root.findAllByProps({ role: 'region' }).length, 0);
    assert.equal(view.root.findByType('img').props.src, source);
  } finally { act(() => view.unmount()); }
});

test('finish choices appear before advanced options and their longer explanation', () => {
  const actionsStart = glossy.indexOf('className={compact ? undefined : styles.actionsRail}');
  const savedRailStart = glossy.indexOf('<aside className={styles.savedRail}', actionsStart);
  assert.ok(actionsStart > 0 && savedRailStart > actionsStart, 'action rail boundaries moved');
  const actions = glossy.slice(actionsStart, savedRailStart);
  const finish = actions.indexOf("t('designGlossyFinishHeading')");
  const explanation = actions.indexOf("t('designGlossyHowFinishesWork')");
  const more = actions.indexOf("t('designGlossyMoreOptions')");

  assert.ok(finish >= 0 && explanation > finish && more >= 0,
    'finish controls and their collapsed explanation must remain in the primary action rail');
  assert.match(actions, /WorkflowHeading number=\{5\}[\s\S]*?enginePicker[\s\S]*?qualityPicker[\s\S]*?WorkflowHeading number=\{aiRenderOn \? 6 : 4\}[\s\S]*?designGlossyFinishHeading/,
    'engine and quality are step 5; the paid/free finish decision follows as step 6');
  assert.match(actions, /order: 1,[\s\S]*?WorkflowHeading number=\{aiRenderOn \? 6 : 4\}[\s\S]*?order: 2,[\s\S]*?designGlossyHowFinishesWork/,
    'the numbered finish choice and its disclosure must lead the action rail');
  assert.match(actions, /order: 3,[\s\S]*?designGlossyMoreOptions/,
    'advanced controls must visually follow the primary finish controls');
  assert.doesNotMatch(actions.slice(0, finish), /designGlossyFinishHelp/,
    'the long finish explanation must stay collapsed until after the finish choice');
});

test('every offered finish has its own decodable-format garden sample before a farmer spends a credit', () => {
  const seen = new Set<string>();
  for (const [kind, choices] of [['ai', STYLE_LINES], ['exact', EXACT_PLANTING_FINISHES]] as const) {
    for (const key of Object.keys(choices)) {
      const image = readFileSync(new URL(`../public/map-finishes/${kind}-${key}.webp`, import.meta.url));
      assert.equal(image.toString('ascii', 0, 4), 'RIFF');
      assert.equal(image.toString('ascii', 8, 12), 'WEBP');
      assert.equal(image.readUInt32LE(4), image.length - 8, `complete sample for ${key}`);
      const digest = createHash('sha256').update(image).digest('hex');
      assert.ok(!seen.has(digest), `${key} needs an illustration of its own finish`);
      seen.add(digest);
    }
  }
});

test('phone previews keep the whole sheet and zoom hint above the caption', () => {
  // At 375 px the button was taller than its centred frame. Its top was
  // unreachable even by scrolling, while the bottom hid the legend.
  const phone = css.slice(css.indexOf('@media (max-width: 760px)'));
  assert.match(phone, /\.mapStage\s*\{[^}]*flex-shrink:\s*0;/);
  for (const selector of ['resultWrap', 'resultCard', 'resultImageFrame']) {
    const rule = css.split('.' + selector + ' {')[1]?.split('}')[0] ?? '';
    assert.match(rule, /flex:\s*1 0 auto;/, selector + ' must reserve the content height');
  }
  assert.match(css, /\.resultImageFrame img\s*\{[^}]*height:\s*auto !important;/);
  assert.doesNotMatch(css.split('.stagePreviewHint {')[1].split('}')[0], /position:\s*absolute/);
});

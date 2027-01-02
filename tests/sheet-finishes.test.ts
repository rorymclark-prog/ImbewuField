import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { aiPageSpec, assertPageContract, baseCandidates, withBaseLandmarks, pageExtent, pageShapeChanged } from '../lib/ai-page.ts';
import { calculateBoundaryPresentationLayout } from '../lib/reference-presentation.ts';
import { balancedLegendColumnRanges } from '../lib/sheet-legend-layout.ts';
import { workerRenderJobContractError } from '../functions/src/render-job-contract.ts';
import type { DesignCanvasState } from '../lib/design-canvas.ts';

// TWO FINISHES, AND ONLY TWO. Rory: "I just want an exact version for now and a ai render polished
// version also those 2 because you haven't been able to fix the hybrid properly and messes the ai
// polished version too."
//
// So the picker offers Exact Canvas and ONE paid AI render, and the SECOND paid pass — Full
// Treatment — is shelved: not offered, so nobody spends a render on it, but not deleted either
// ("shelve it but don't delete it I may decide to look at it again later"), so every line of the
// pipeline stays put and every sheet already paid for still opens.
//
// These are source guards because what is being protected is a SHAPE — one free button, one paid
// button, and no second way to spend two renders — which is not observable from a unit call, and is
// exactly the kind of thing a later edit undoes without noticing.

const glossy = readFileSync(new URL('../components/design/DesignGlossy.tsx', import.meta.url), 'utf8');
// Design Studio chrome keys (like designGlossyAiHybrid below) live in the pending-English block,
// which now sits in lib/i18n-pending.ts rather than inline in lib/i18n.tsx — see lib/i18n.tsx's
// loadLocale split. Concatenate both so this guard still sees the English text it is checking.
const i18n =
  readFileSync(new URL('../lib/i18n.tsx', import.meta.url), 'utf8') +
  readFileSync(new URL('../lib/i18n-pending.ts', import.meta.url), 'utf8');

// On 30 December every paid sheet moved to a page painted wholly by the AI. Fences opened, counts
// drifted and swale planting climbed uphill. Rory asked for the November maps back: the AI paints
// the ground and the app puts its exact marks on top. Only Satellite Overlay letters its own page.
test('all top-down purchases review a complete page before one explicit paid action', () => {
  const ui = glossy.slice(glossy.indexOf('const visibleResultImage ='));
  assert.doesNotMatch(ui, /runLockedPolishFlow\(|generateLegacyBatch\(|fullTreatmentVisible/);
  // One way in. The header and the picture each used to carry a second button for the same review.
  assert.equal((ui.match(/setPageReview\('one'\)/g) ?? []).length, 1);
  assert.equal((ui.match(/openPagePreview\(\)/g) ?? []).length, 1);
  assert.match(glossy, /const generateAllViaQueue = \(\) => setPageReview\('batch'\)/);
  const review = readFileSync(new URL('../components/design/AiPageReview.tsx', import.meta.url), 'utf8');
  assert.match(review, /Preview exact reference · free/);
  assert.equal((review.match(/await preview\.submit\(\)/g) ?? []).length, 1);
  const prepare = glossy.slice(glossy.indexOf('async function prepareAiPages'),glossy.indexOf('const generateAllViaQueue ='));
  assert.equal((prepare.match(/await enqueueRenderJobCapped\(/g) ?? []).length, 1);
  assert.ok(prepare.indexOf('submit: async') > 0 && prepare.indexOf('submit: async') < prepare.indexOf('await enqueueRenderJobCapped'));
  assert.match(prepare, /await Promise.all\(writes\)/);
  assert.match(prepare, /const ownPage = isModelChromeStyle\(pageStyle\);/);
  assert.match(prepare, /if \(!ownPage\) \{\s*specs\.push\(await buildArtworkSheetSpec\(key, label, pageStyle, scene\)\);\s*continue;/);
  assert.match(prepare, /outputMode: 'hybrid'/);
  assert.match(prepare, /pushGallery\(sheet\.label \+ ' · Exact reference', exacts\[i\]/);
  const spec = glossy.slice(glossy.indexOf('async function buildArtworkSheetSpec'), glossy.indexOf('function paintPlannedCanopyFootprints'));
  assert.match(spec, /resultKind: 'hybrid'/);
  assert.match(spec, /renderAuthorityFlagsForStyle\(style\)/);
  assert.match(spec, /lockedProtectMaskOptions\(filter, style, source === 'photo'\)/);
  assert.equal((spec.match(/artworkGuards\(/g) ?? []).length, 1);
  assert.equal((spec.match(/\$\{guards\(/g) ?? []).length, 3);
  assert.doesNotMatch(spec, /guideDataUrl|polishAfter/);
});

test('a resumed page goes straight to the gallery after validation with no app overpaint', () => {
  const branch = glossy.slice(glossy.indexOf("if (sheet.resultKind === 'ai-page')"), glossy.indexOf("if (job.engine === 'openai') raw = await registerOpenAiMapOutput"));
  assert.match(branch, /assertPageContract\(sheet\)/);
  assert.match(branch, /measureRenderDifference\(sourceImage, raw/);
  assert.match(branch, /diff.verdict !== 'redrawn'/);
  assert.match(branch, /pushGalleryRef\.current\([\s\S]*positions'\), raw,/);
  assert.match(branch, /assembled.add\(sheet.key\);\s*continue;/);
  assert.doesNotMatch(branch, /composeStyleSheet|finishRef|restoreProtectedPixels|burnOverlay|assertMatchingImageAspects|registerOpenAiMapOutput/);
});

test('shelving never hides a sheet a farmer has already paid for', () => {
  // The gallery reads stored results by provenance, and must not consult the shelf flag: a paid
  // Full Treatment sheet rendered last month still opens, downloads and shares after shelving.
  const galleryRegion = glossy.slice(glossy.indexOf('pushGallery'));
  assert.doesNotMatch(galleryRegion.slice(0, 40_000), /SECOND_POLISH_PASS_SHELVED|fullTreatmentVisible/,
    'gallery playback of stored paid renders must be independent of the shelf');
});

test('the shelved pipeline is still present to come back to', () => {
  // Rory: "shelve it but don't delete it I may decide to look at it again later."
  const flow = readFileSync(new URL('../lib/locked-polish-flow.ts', import.meta.url), 'utf8');
  assert.match(flow, /SheetOutputMode/, 'the three-mode flow must survive shelving');
  assert.match(flow, /fullTreatmentProtectPolicy/, 'the polish protect policy must survive shelving');
});

test('the internal stage name is untouched, so paid sheets keep their provenance', () => {
  // Only the words on the button changed. 'hybrid' is the stage name in the render queue, in stored
  // resultKind and in every gallery entry already written to a farmer's device — renaming it would
  // strand sheets that have already been paid for behind a label nothing looks up.
  // copy-07 (wave 15) put the label in sentence case with every other button.
  assert.match(i18n, /designGlossyAiHybrid: 'AI polished'/, 'the farmer-facing name is the result, not the plumbing');
  const jobs = readFileSync(new URL('../lib/render-jobs.ts', import.meta.url), 'utf8');
  assert.match(jobs, /'hybrid' \| 'ai-polished' \| 'legacy-ai'/, 'stored provenance must not be renamed');
});

test('a finished sheet is badged with the button the farmer pressed', () => {
  // Rory, on his first AI Polished render, seeing it come back stamped "GEOMETRY-LOCKED HYBRID":
  // "Still doing the hybrid?" It was not — one paid pass, exactly as the button promised — but
  // every badge still carried the internal stage name, so the app looked like it had quietly run
  // something the picker no longer offers.
  //
  // The stored resultKind stays 'hybrid' (see the provenance test above); only the words change.
  assert.doesNotMatch(glossy, /Geometry-locked hybrid/, 'no badge may name the internal stage');
  assert.doesNotMatch(glossy, /'AI hybrid'/, 'no label may name the internal stage');
  // A requested geometry lock and an image-change score do not verify every AI-drawn feature.
  assert.match(glossy, /AI Polished · \$\{item.validationStatus/, 'keep the button name and expose the actual review status');
  assert.doesNotMatch(glossy, /AI Polished · geometry locked/, 'never infer verified geometry from the paid stage');
  // The shelved second pass keeps a distinct name, so a sheet already paid for still says which of
  // the two produced it.
  assert.match(glossy, /AI Polished \+ 2nd pass/);
});

function garden(siteId: string) {
  return {
    siteId, frame:{centerLat:1,centerLng:2,imgW:1000,imgH:1000,zoom:17,mPerPx:0.1},
    items:[{id:'a',defId:'shed',status:'existing',x:0.5,y:0.5,wM:10,hM:2,rot:90}],
    lines:[{id:'north',kind:'fence',status:'existing',points:[[0.35,0.38],[0.65,0.38]]}],
    zones:[],
  } as unknown as DesignCanvasState;
}

test('include only approved landmarks from the same garden and frame, without restoring history', () => {
  for (const id of ['one','two']) {
    const current = garden(id);
    const base = garden(id);
    base.lines[0].id = 'reversed';
    base.lines[0].points.reverse();
    base.items.push({...base.items[0],id:'gate',defId:'gate',x:0.35},
      {...base.items[0],id:'trial',status:'proposed',x:0.7});
    const before = JSON.stringify([current,base]);
    assert.deepEqual(baseCandidates(current,base,k=>k).map(x=>x.id), ['gate']);
    assert.deepEqual(withBaseLandmarks(current,base,['gate']).items.map(x=>x.id), ['a','gate']);
    assert.throws(()=>withBaseLandmarks(current,base,['trial']));
    assert.throws(()=>withBaseLandmarks(current,garden('other'),[]));
    assert.equal(JSON.stringify([current,base]),before);
    base.frame.zoom++;
    assert.throws(()=>withBaseLandmarks(current,base,['gate']));
  }
});

test('open fence ends and the rotated shed determine the fit without a boundary', () => {
  const plan = garden('fit');
  const points = pageExtent(plan,plan.frame,{boundary:[],house:[],driveway:[]},()=>undefined);
  const layout = calculateBoundaryPresentationLayout(points,plan.frame);
  assert.ok(layout && layout.cropWidth < 0.7);
  for (const [x,y] of points) {
    assert.ok(x >= layout.cropX && x <= layout.cropX + layout.cropWidth);
    assert.ok(y >= layout.cropY && y <= layout.cropY + layout.cropHeight);
  }
  assert.deepEqual(points, [[0.35,0.38],[0.65,0.38],[0.49,0.45],[0.51,0.55]]);
});

test('legend keeps a group together unless doing so clips its entries', () => {
  const breaks = (available:number) => balancedLegendColumnRanges([10,10,10,10,10,10],2,undefined,
    {names:['A','A','W','W','W','W'],available}).map(x=>x.end);
  assert.deepEqual(breaks(40),[2,6]);
  assert.deepEqual(breaks(30),[3,6]);
  const grouped = {names:['A','A','W','W'],available:40};
  const rows = [10,10,10,10];
  assert.deepEqual(balancedLegendColumnRanges(rows,2,()=>NaN,grouped),[]);
  // A bad measurement at the preferred section break must lose to a valid split.
  const ranges = balancedLegendColumnRanges(rows,2,(start,end)=>end===2 ? NaN : 10*(end-start),grouped);
  assert.deepEqual(ranges.map(x=>x.end),[1,4]);
});

test('both workers accept whole AI pages and reject masks, corrections and geometry locking', () => {
  for (const engine of ['openai','gemini']) {
    const sheet = aiPageSpec('water','Water','reference','guide','ink','paper',['Gate']);
    const check = (s:object) => workerRenderJobContractError({uid:'u',siteId:'a',engine,style:'ink',sheets:[s]});
    assert.equal(check(sheet),null);
    assert.match(sheet.prompt,/legend/);
    assert.match(sheet.prompt,/Gate/);
    assertPageContract(sheet);
    for (const invalid of [{geometryLock:true},{showcase:false},{prompt:'wrong'},{protectMaskPath:'mask'},
      {useProtectMaskForEdit:true},{correctionNotes:['note']}]) {
      assert.ok(check({...sheet,...invalid}));
      assert.throws(()=>assertPageContract({...sheet,...invalid}));
    }
  }
});

test('provider rounding is fine and a changed page shape is marked for review', () => {
  const before = {width:1920,height:1358};
  assert.equal(pageShapeChanged(before,{width:1536,height:1088}),false);
  assert.equal(pageShapeChanged(before,{width:1024,height:1024}),true);
  assert.throws(()=>pageShapeChanged(before,{width:0,height:512}));
});

test('the AI guide is shrunk with the exact map, so the two stay the same size', () => {
  const source = readFileSync(new URL('../components/design/DesignGlossy.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('async function enqueueRenderJobCapped(');
  const body = source.slice(start, source.indexOf('\n}', start));
  assert.match(body, /compositeDataUrl: await capForAiInput\(sheet\.compositeDataUrl\)/);
  assert.match(body, /guideDataUrl: await capForAiInput\(sheet\.guideDataUrl\)/);
});

test('a saved base map drawn alone uses only that drawing, on plain paper', () => {
  const glossy = readFileSync(new URL('../components/design/DesignGlossy.tsx', import.meta.url), 'utf8');
  const review = readFileSync(new URL('../components/design/AiPageReview.tsx', import.meta.url), 'utf8');
  const prepare = glossy.slice(glossy.indexOf('async function prepareAiPages'), glossy.indexOf('const generateAllViaQueue ='));
  assert.match(review, /prepare\(base\.drawing,\['01'\],true\)/);
  assert.match(prepare, /const paper = savedAlone \? 'plain' as const : underlay;/);
  assert.match(prepare, /savedAlone \? frameForUnderlay\(frameProp, 'plain'\) : frame;/);
  assert.match(prepare, /state: drawing, frame: sheetFrame,.*underlay: paper,/);
});

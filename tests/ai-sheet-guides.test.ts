import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import ts from 'typescript';
import { drawGuideMarks, drawPlainGround, fitPlanGuide, planGuide } from '../lib/ai-render/illustration-guide.ts';
import { ALREADY_THERE, OPEN_GROUND, SHADE_NET, planFacts, wholePageSettings } from '../lib/ai-render/whole-page.ts';
import { pageExtent } from '../lib/ai-page.ts';
import { zoneBadgePositions } from '../lib/canvas-labels.ts';
import { pointInRing } from '../lib/design-canvas.ts';
import { exactSheetElementRegister } from '../lib/glossy-filters.ts';
import { ELEMENTS_BY_ID, ZONE_DEFS } from '../lib/design-elements.ts';
import { buildPhasePlan, phasePinPosition } from '../lib/phasing.ts';
import { RENDER_SHEET_KEYS } from '../lib/render-job-contract.ts';
import { calculateBoundaryPresentationLayout, calculateStyleSheetSize } from '../lib/reference-presentation.ts';
import { verifyIllustration } from '../functions/src/artwork-verification.ts';
import { guideFor, quoteMaps, mapModel } from '../functions/src/map-batch.ts';
import { workerRenderJobContractError } from '../functions/src/render-job-contract.ts';
import { illustratedGarden } from './helpers/illustrated-garden.ts';

// Until 1 January 2027 only the Whole design had a construction guide. The other eight sheets, and
// every Studio page, sent the finished technical map, and the painter traced it: pasted icons,
// swapped plant codes and wrong counts. These claims cover every sheet, not one garden.

type Key = Parameters<typeof planGuide>[3] & string;
function page(scene: ReturnType<typeof illustratedGarden>, key: Key) {
  const extent = pageExtent(scene.state, scene.frame, scene.refLayers, (id) => ELEMENTS_BY_ID[id]);
  const crop = calculateBoundaryPresentationLayout(extent, scene.frame, scene.outputScale)!;
  const size = calculateStyleSheetSize(crop.imgW * scene.outputScale, crop.imgH * scene.outputScale);
  return { width: key === 'all' ? size.W - size.gutter : size.W, height: size.H };
}
function guide(key: Key, change?: (scene: ReturnType<typeof illustratedGarden>) => void) {
  const scene = illustratedGarden();
  change?.(scene);
  const { width, height } = page(scene, key);
  return planGuide(scene, width, height, key);
}
const keyed = (key: Key) => guide(key).features.filter((f) => f.startsWith('Key: '))
  .map((f) => f.slice(5).split(' | ')[0]).sort();
const site = ['Driveway', 'Existing fence', 'Property boundary'];

// Written out by hand from the exact sheets drawn in Studio from the same garden. Comparing with
// the guide's own helper functions would let both be wrong together.
const EXACT_KEYS: Partial<Record<Key, string[]>> = {
  base: [...site, 'Classroom', 'Store room', 'Play court', 'JoJo Tank 2500L ×1', 'Mango Tree ×1'],
  sector: ['1. Summer sun — ESE → N → WSW', '2. Winter sun — ENE → N → WNW', '3. Regional summer cooling wind — NE',
    '4. Regional cold front — driving rain — SW', '5. Regional berg wind — NW', '6. Driveway access — dust & noise — WNW',
    '7. Site boundary', 'Existing fence'],
  water: [...site, 'JoJo Tank 2500L ×1', 'JoJo Tank 2500L (existing) ×1', 'Tap Point ×1', 'TB · Tree Basin ×1',
    'Buried water pipe ×1', 'Drip header and laterals ×1', 'Filtered greywater line ×1',
    'Swale — earthwork (see sheet 05) — 1.5 m wide ×1', 'Swale — earthwork (see sheet 05) ×1',
    'Overland flow — downhill to the E (4.2° site slope)'],
  earthworks: [...site, 'Possible tree pit · verify ×10', 'TB · Tree Basin ×1', 'VB · Vegetable Bed ×4',
    'Swale / cut-and-fill earthwork — 1.5 m wide ×1', 'Swale / cut-and-fill earthwork ×1'],
  planting: [...site, 'Orchard / food forest', 'Staple garden', 'VB · Vegetable Bed ×4', 'AV · Avocado Tree ×2',
    'MG · Mango Tree ×2', 'MG · Mango Tree (existing) ×1', 'MO · Moringa Tree ×4', 'NP · Natal Plum ×3',
    'TB · Tree Basin ×1', 'Windbreak hedge ×1'],
  structures: ['Driveway', 'Property boundary', 'Store room', 'Compost Bay (3-bin) ×1', 'Existing fence ×2',
    'Proposed fence ×1', 'Path ×1'],
};
test('each guide names exactly what its exact sheet names, with the same codes and counts', () => {
  for (const [key, rows] of Object.entries(EXACT_KEYS)) assert.deepEqual(keyed(key as Key), [...rows].sort(), key);
  // Compared whole. An earlier version of this check trimmed the wash colour off first, and so
  // passed while the painter was being told to letter "wash #D02A2A" in the key.
  assert.deepEqual(keyed('zones'),
    [...site, 'Zone 0 — Home & hub', 'Zone 1 — Daily garden', 'Zone 3 — Field crops'].sort());
});

test('the codes drawn on each guide add up to the counts in its key', () => {
  for (const key of ['planting', 'water', 'earthworks'] as const) {
    const plan = guide(key);
    const counts = new Map<string, number>();
    for (const row of plan.features) {
      const match = /^Key: ([A-Z]{2}) · .* ×(\d+)/.exec(row);
      if (match) counts.set(match[1], (counts.get(match[1]) ?? 0) + Number(match[2]));
    }
    assert.ok(counts.size, key);
    const drawn = new Map<string, number>();
    for (const { tag } of plan.marks) if (tag) drawn.set(tag, (drawn.get(tag) ?? 0) + 1);
    assert.deepEqual([...drawn].sort(), [...counts].sort(), key);
  }
});

test('a guide follows the drawing it was given and changes nothing in it', () => {
  for (const key of RENDER_SHEET_KEYS) {
    const scene = illustratedGarden(), before = JSON.stringify(scene);
    const { width, height } = page(scene, key);
    planGuide(scene, width, height, key);
    assert.equal(JSON.stringify(scene), before, key);
  }
  const without = guide('planting', ({ state }) => { state.items = state.items.filter((i) => i.defId !== 'tree_moringa'); });
  assert.ok(!without.features.some((f) => f.includes('Moringa')), 'no memory of one garden');
  // An area taken out of a frozen drawing must not come back through the list of names.
  const cut = guide('planting', ({ state }) => { state.zones = state.zones.filter((z) => z.feature !== 'staple_garden'); });
  assert.ok(!cut.features.some((f) => f.includes('Staple garden')));
  assert.ok(cut.features.some((f) => f.includes('Orchard')), 'the other area stays');
});

test('words to be lettered carry no colour codes, positions or drawing directions', () => {
  for (const key of RENDER_SHEET_KEYS) for (const row of guide(key).features) {
    // Whole design has no "Key:" rows. Its brief asks for short names and no coordinates.
    if (!/^(Key|Text): /.test(row)) { assert.doesNotMatch(row, /#[0-9a-f]{3}/i, key); continue; }
    const lettered = row.startsWith('Key: ') ? row.split(' | ')[0] : row;
    assert.doesNotMatch(lettered, /#[0-9a-f]{3,8}\b|\bwash\b|\bpin #|\d+(\.\d+)?,\d|already there|as traced|arc from|arrow comes/i, `${key}: ${lettered}`);
  }
  // Moved, not lost: the painter still needs each colour.
  assert.equal(guide('zones').features.filter((f) => /^Key: Zone \d[^|]* \| wash #[0-9A-F]{6} \/ \d/.test(f)).length, 3);
  assert.equal(guide('implementation').features.filter((f) => /^Key: \d · [^|#]* \| pin #[0-9A-F]{6} \/ \d/.test(f)).length, 6);
});

// ── Places that were wrong on a real garden ──────────────────────────────────────────────────────
// It has open fence runs, no traced boundary or driveway, and effort zones that wrap round the
// buildings. This invented garden has the same features. The exact positions come from running the
// Studio drawing code itself, so a constant copied into the guide cannot quietly fall out of step.
const studio = readFileSync(new URL('../components/design/DesignGlossy.tsx', import.meta.url), 'utf8');
const studioTree = ts.createSourceFile('DesignGlossy.tsx', studio, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromStudio(name: string, scope: Record<string, unknown>): any {
  const node = studioTree.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === name);
  assert.ok(node, name);
  const { outputText } = ts.transpileModule(node.getText(studioTree).replace(/^export /, ''), { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  return new Function(...Object.keys(scope), `${outputText}; return ${name};`)(...Object.values(scope));
}
type Lettered = { text: string; x: number; y: number };
function pen() {
  const lettered: Lettered[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (own, name) => name in own ? own[name as string]
      : name === 'fillText' ? (text: string, x: number, y: number) => lettered.push({ text, x, y }) : () => undefined,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, lettered };
}
function openGarden() {
  const scene = illustratedGarden();
  scene.refLayers = { boundary: [], house: [], driveway: [] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const zones = scene.state.zones as any[];
  zones.splice(0, 3,
    { id: 'hub', zone: 0, points: [[0.28, 0.22], [0.48, 0.22], [0.48, 0.37], [0.28, 0.37]], labelDx: -0.04, labelDy: 0.02 },
    // An L, a U and a thin C: each corner average falls in the gap, not in the strip.
    { id: 'bend', zone: 1, points: [[0.22, 0.18], [0.26, 0.18], [0.26, 0.5], [0.6, 0.5], [0.6, 0.55], [0.22, 0.55]] },
    { id: 'cup', zone: 2, points: [[0.3, 0.57], [0.34, 0.57], [0.34, 0.76], [0.7, 0.76], [0.7, 0.57], [0.74, 0.57], [0.74, 0.8], [0.3, 0.8]] },
    { id: 'edge', zone: 4, points: [[0.2, 0.15], [0.8, 0.14], [0.8, 0.165], [0.205, 0.175], [0.21, 0.83], [0.8, 0.82], [0.8, 0.85], [0.2, 0.86]] },
    // Two identical plots: their numbers must separate and both stay inside.
    { id: 'twin-a', zone: 3, points: [[0.5, 0.58], [0.66, 0.58], [0.66, 0.74], [0.5, 0.74]] },
    { id: 'twin-b', zone: 3, points: [[0.5, 0.58], [0.66, 0.58], [0.66, 0.74], [0.5, 0.74]] });
  return scene;
}
async function exactPanel(scene: ReturnType<typeof openGarden>) {
  const cropped = await fromStudio('boundaryPresentationContext', {
    calculateBoundaryPresentationLayout, SCALE: scene.outputScale,
    presentationExtentRing: (state: never, frame: never, refs: never) => pageExtent(state, frame, refs, (id) => ELEMENTS_BY_ID[id]),
  })(scene.state, scene.frame, scene.refLayers);
  return { cropped, W: cropped.frame.imgW * scene.outputScale, H: cropped.frame.imgH * scene.outputScale };
}
const agree = (drawn: Lettered[], exact: Lettered[], what: string) => {
  const order = (rows: Lettered[]) => rows.map((r) => ({ ...r })).sort((a, b) => a.text.localeCompare(b.text) || a.x - b.x || a.y - b.y);
  assert.deepEqual(drawn.map((r) => r.text).sort(), exact.map((r) => r.text).sort(), what);
  const [a, b] = [order(drawn), order(exact)];
  a.forEach((row, i) => assert.ok(Math.hypot(row.x - b[i].x, row.y - b[i].y) < 0.01, `${what} ${row.text}: ${JSON.stringify([row, b[i]])}`));
};
const listedAt = (row: string) => row.split(' | ')[1].split(' / ').slice(1).map((p) => p.split(',').map(Number));

test('zone numbers stand where the exact Zones sheet puts them, inside bent strips', async () => {
  for (const outputScale of [1, 2, 3]) {
    const scene = openGarden();
    scene.outputScale = outputScale;
    const { width, height } = page(scene, 'zones');
    const plan = planGuide(scene, width, height, 'zones');
    const { cropped, W, H } = await exactPanel(scene);
    assert.ok(plan.crop.cropWidth < 0.95 && plan.crop.cropX > 0.02, 'the sheet must be cropped for this to mean anything');
    assert.deepEqual([plan.mapW, plan.mapH], [W, H]);

    const exact = pen(), drawn = pen();
    fromStudio('buildZoneOverlay', {
      document: { createElement: () => ({ getContext: () => exact.ctx }) }, ZONE_DEFS, SHEET_BODY_FONT: 'Arial',
      zoneFillPolys: () => [], zoneBadgePositions, drainCanvasToDataUrl: () => '', releaseCanvas: () => {},
    })(cropped.state, cropped.refLayers, W, H);
    drawGuideMarks(drawn.ctx, plan.marks, W, H, false, 1.5);
    assert.equal(exact.lettered.length, 6);
    agree(drawn.lettered, exact.lettered, 'zone number');

    const tagged = plan.marks.filter((m) => m.tag);
    const hub = tagged.find((m) => m.tag === '0')!;
    for (const mark of tagged) assert.ok(pointInRing(mark.at!, mark.points), `zone ${mark.tag} left its strip`);
    const average = (points: [number, number][], axis: 0 | 1) => points.reduce((sum, p) => sum + p[axis], 0) / points.length;
    assert.ok(tagged.filter((m) => !pointInRing([average(m.points, 0), average(m.points, 1)], m.points)).length >= 3,
      'the fixture must hold strips whose corner average falls outside');
    // A dragged number stays exactly where the grower left it, scaled with the crop.
    assert.ok(Math.abs(hub.at![0] - average(hub.points, 0) + (0.04 * W) / plan.crop.cropWidth) < 1e-6);
    assert.ok(Math.abs(hub.at![1] - average(hub.points, 1) - (0.02 * H) / plan.crop.cropHeight) < 1e-6);
    const [one, two] = tagged.filter((m) => m.tag === '3').map((m) => m.at!);
    assert.ok(Math.hypot((one[0] - two[0]) / W, (one[1] - two[1]) / H) * W >= 42.9, 'twin plots keep two readable numbers');

    for (const row of plan.features.filter((f) => f.startsWith('Key: Zone'))) {
      const marks = tagged.filter((m) => m.tag === row[10]);
      const places = listedAt(row);
      assert.equal(places.length, marks.length, row);
      places.forEach(([x, y], i) => {
        assert.ok(pointInRing([(x * W) / 100, (y * H) / 100], marks[i].points), row);
        assert.ok(Math.abs(x - (100 * marks[i].at![0]) / W) <= 0.0501 && Math.abs(y - (100 * marks[i].at![1]) / H) <= 0.0501, row);
      });
    }
  }
  // Shortening a long list must not round a number out of a narrow strip.
  const scene = openGarden(), { width, height } = page(scene, 'zones');
  const places = (detail: 0 | 2) => planGuide(scene, width, height, 'zones', { detail }).features.filter((f) => f.startsWith('Key: Zone'));
  assert.deepEqual(places(2), places(0));
});

test('phase pins stand where the exact schedule puts them, with or without a traced boundary', async () => {
  const gardens = { open: openGarden(), traced: illustratedGarden(), house: openGarden() };
  gardens.house.refLayers = { ...gardens.house.refLayers, house: illustratedGarden().refLayers.house };
  for (const [name, scene] of Object.entries(gardens)) {
    const { width, height } = page(scene, 'implementation');
    const plan = planGuide(scene, width, height, 'implementation');
    const { cropped, W, H } = await exactPanel(scene);
    assert.ok(plan.crop.cropWidth < 0.95 && plan.crop.cropX > 0.02, name);
    const exact = pen(), drawn = pen();
    await fromStudio('drawPhasingExactContent', {
      drawBlueprintBoundary: () => {}, phasePinPosition, readableTextOn: () => '#000', SHEET_BODY_FONT: 'Arial',
    })(exact.ctx, cropped.state, cropped.frame, cropped.refLayers,
      buildPhasePlan(scene.state, scene.refLayers, scene.site as never), W, H, true);
    drawGuideMarks(drawn.ctx, plan.marks, W, H, false, 1.5);
    assert.ok(exact.lettered.length >= 5, name);
    agree(drawn.lettered, exact.lettered, name + ' pin');
    for (const { text, x, y } of exact.lettered) {
      const row = plan.features.find((f) => f.startsWith(`Key: ${text} · `))!;
      const [[px, py]] = listedAt(row);
      assert.ok(Math.abs(px - (100 * x) / W) <= 0.0501 && Math.abs(py - (100 * y) / H) <= 0.0501, `${name}: ${row}`);
    }
    if (name === 'open') {
      const [first, last] = [exact.lettered[0], exact.lettered[exact.lettered.length - 1]];
      assert.deepEqual([first, last].map(({ x, y }) => [x / W, y / H].map((n) => +n.toFixed(6))), [[0.4, 0.4], [0.6, 0.6]],
        'the two fixed places belong to the cropped sheet, so cropping them again is the fault');
    }
  }
});

test('each sheet keeps to its subject', () => {
  const listed = (key: Key) => guide(key).features.join('\n');
  assert.doesNotMatch(listed('structures'), /Tree|Swale|Zone|pipe/);
  assert.doesNotMatch(listed('zones'), /Tree|Swale|pipe|Path/);
  assert.doesNotMatch(listed('base'), /Swale|Moringa|Orchard|Proposed|Zone/);
  assert.match(listed('water'), /Placed storage: 5 000 L/);
  const phases = guide('implementation');
  assert.deepEqual(phases.marks.flatMap((m) => m.tag ?? []), ['1', '2', '3', '4', '5', '6']);
  assert.equal(phases.features.filter((f) => /^Key: \d · .*Hold Point/.test(f)).length, 6);
});

test('a long list loses decimals before it loses a feature, then stops while preparation is free', () => {
  const many = (count: number) => {
    const scene = illustratedGarden();
    for (let i = 0; i < count; i++) scene.state.items.push({ id: 'extra' + i, defId: 'tree_moringa', status: 'proposed',
      x: 0.3 + (i % 40) * 0.01, y: 0.3 + Math.floor(i / 40) * 0.01 } as typeof scene.state.items[number]);
    const { width, height } = page(scene, 'planting');
    return fitPlanGuide(scene, width, height, 'planting', { label: 'Planting', style: 'ink', background: 'plain' });
  };
  const some = many(0).features, more = many(1000).features;
  assert.equal(more.length, some.length, 'every entry survives');
  const row = more.find((f) => f.includes('Moringa'))!;
  assert.match(row, /×1004 \| \d+,\d+ \//, 'whole percentages');
  assert.equal(row.split(' / ').length, 1004, 'every plant keeps its position');
  assert.throws(() => many(3000), /Too many landmark descriptions/);
});

test('all nine sheets share one brief that never mentions an exact plan to copy', () => {
  for (const key of RENDER_SHEET_KEYS) {
    const { prompt } = wholePageSettings(key, 'photo plan', 'photo', guide(key).features, 'overhead', key);
    assert.match(prompt, /temporary construction guide/, key);
    assert.match(prompt, /No dashboard, box grid, generic icon library/, key);
    assert.doesNotMatch(prompt, /supplied exact plan|Follow the exact plan/, key);
    assert.ok(prompt.length < 16000, key);
  }
});

test('an old set keeps its one guide and asks for the other sheets to be prepared again', () => {
  const old = { guide: { sha256: '7'.repeat(64), features: ['Proposed path (1)'] } };
  assert.deepEqual(guideFor(old as never, 'all'), { key: 'all', ...old.guide });
  assert.equal(guideFor(old as never, 'planting'), undefined);
  const pack = { siteId: 's', packId: 'p', designRevision: 'a'.repeat(64), style: 'photo_plan', imagery: 'photo',
    imageDigest: null, view: 'overhead', sheets: [{ key: 'planting', sha256: 'c'.repeat(64) }], ...old };
  const rate = { model: mapModel('openai', 'low'), estimateMicros: 1, ceilingMicros: 2, validUntil: 9 };
  assert.throws(() => quoteMaps(pack as never, ['planting'], 'openai', 'low', rate, 1), /Prepare the sheets again.*No render requested/);
});

test('a guide travels only with a whole page, from a path the worker derives', () => {
  const sheet = { ...wholePageSettings('Planting', 'ink', 'plain', [], 'overhead', 'planting'), key: 'planting', status: 'pending',
    inputPath: 'renders/u/j/input-planting.jpg', guidePath: 'renders/u/j/guide-planting.png' };
  const job = (change = {}) => ({ uid: 'u', jobId: 'j', siteId: 's', engine: 'openai', quality: 'low', style: 'ink', status: 'queued', sheets: [{ ...sheet, ...change }] });
  const fault = (change = {}) => workerRenderJobContractError(job(change) as never);
  assert.equal(fault(), null);
  assert.equal(fault({ resultKind: undefined }), 'invalid illustration guide', 'a guide belongs only to a whole illustrated page');
  const worker = readFileSync(new URL('../functions/src/index.ts', import.meta.url), 'utf8');
  const refusal = worker.indexOf('This Studio tab is out of date');
  // The worker derives this path itself, so a client cannot point it at another file.
  const derived = worker.indexOf('renders/${job.uid}/${jobId}/guide-${sheet.key}.png');
  assert.ok(refusal > 0 && derived > refusal, 'an old tab is refused before its files are opened');
});

function picture(paint: (x: number, y: number) => number[], width = 480, height = 320) {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) png.data.set([...paint(x, y), 255], 4 * (y * width + x));
  return PNG.sync.write(png);
}
const PAPER = [255, 255, 255];
const inMap = (x: number, y: number) => x > 20 && x < 340 && y > 20 && y < 300;
const block = (x: number, y: number) => Math.floor(x / 16) % 3 === 0 && Math.floor(y / 16) % 2 === 0;
const technical = (x: number, y: number) => inMap(x, y) ? (block(x, y) ? [30, 90, 40] : [200, 190, 160])
  : x > 360 && y % 24 < 6 ? [40, 40, 40] : PAPER;
const traced = (x: number, y: number) => inMap(x, y) && (x % 64 < 2 || y % 64 < 2) ? [90, 90, 90] : PAPER;
const painted = (x: number, y: number) => inMap(x, y) ? [90 + ((x * 7 + y * 3) % 90), 120 + ((x + y * 5) % 70), 60 + ((x * 3) % 60)]
  : x > 360 && (y + 9) % 30 < 7 ? [70, 50, 30] : PAPER;

test('a returned copy of the technical map or of the guide is refused, even resized', async () => {
  const exact = picture(technical), lines = picture(traced);
  const verdict = async (output: Buffer) => (await verifyIllustration(exact, lines, output, 'openai')).status;
  assert.notEqual(await verdict(exact), 'redrawn');
  assert.notEqual(await verdict(lines), 'redrawn');
  const twice = picture((x, y) => technical(Math.floor(x / 2), Math.floor(y / 2)), 960, 640);
  assert.notEqual(await verdict(twice), 'redrawn', 'resizing is not painting');
  assert.notEqual(await verdict(picture(() => PAPER)), 'redrawn', 'an empty page is not a map');
  const proof = await verifyIllustration(exact, lines, picture(painted), 'openai');
  assert.equal(proof.status, 'redrawn', proof.reason ?? '');
  assert.match(proof.guideSha256 ?? '', /^[0-9a-f]{64}$/);
  assert.notEqual(proof.guideSha256, proof.sourceSha256, 'the exact map and the guide stay separate records');
});

test('sending the exact sheet as its own guide is refused', async () => {
  const exact = picture(technical);
  const proof = await verifyIllustration(exact, exact, picture(painted), 'gemini');
  assert.equal(proof.status, 'rejected');
  assert.match(proof.reason ?? '', /guide is the exact sheet/);
});

// The nine Mzomoyethu sheets of 2 January 2027: each passed the pixel-difference check and was wrong.
test('every sheet says recorded open ground is open ground, so a grey yard is not roofed', () => {
  const yard: [number, number][] = [[0.3, 0.3], [0.5, 0.35], [0.45, 0.55], [0.3, 0.5]];
  for (const key of RENDER_SHEET_KEYS) {
    const { features } = guide(key, (scene) =>
      scene.state.zones.push({ id: 'yard', zone: 0, feature: 'patio', name: 'Yard & parking', points: yard }));
    assert.ok(
      features.some((line) => line.startsWith('Context: ' + OPEN_GROUND + 'Yard & parking | ')),
      key,
    );
  }
});

test('the phase sheet is told what is already built and how many, and that a pond is not a tank', () => {
  const { features } = guide('implementation');
  const built = features.filter((line) => line.startsWith('Context: ' + ALREADY_THERE));
  const scene = illustratedGarden();
  const existing = [...scene.state.items, ...scene.state.lines].filter((x) => x.status !== 'proposed');
  let total = 0;
  for (const line of built) {
    const count = Number(/×(\d+)/.exec(line)?.[1]);
    assert.equal(line.split(' | ')[1].split(' / ').length, count, line);
    total += count;
  }
  assert.equal(total, existing.length);
});

test('a pond is named as water, never left to pass for one more tank', () => {
  const { features } = guide('implementation', (scene) =>
    scene.state.items.push({ id: 'pond', defId: 'pond_small', x: 0.5, y: 0.5, status: 'existing' }));
  assert.ok(features.some((line) => line.startsWith('Context: Already there: Small Pond ×1, open water')));
});

test('the brief lets no count be made up and no pale ground be roofed', () => {
  const sector = wholePageSettings('Garden', 'Watercolour', 'auto', [], 'overhead', 'sector').prompt;
  assert.match(sector, /A line without ×N has no count, so print none/);
  assert.match(sector, /no roof, wall, shed or building/);
  assert.match(sector, /Distinguish existing and proposed features/);
  const phases = wholePageSettings('Garden', 'Watercolour', 'auto', [], 'overhead', 'implementation').prompt;
  assert.match(phases, /The phase schedule is the only key/);
  assert.doesNotMatch(phases, /Distinguish existing and proposed features/);
});

// The renders read a shade net over the vegetable garden as two metal roofs.
test('on every sheet and background only what is listed is drawn, never what a photo seems to show', () => {
  for (const key of RENDER_SHEET_KEYS) {
    for (const background of ['satellite', 'photo', 'plain']) {
      const { prompt } = wholePageSettings('Garden', 'Watercolour', background, guide(key).features, 'overhead', key);
      assert.match(prompt, /Draw only what the inventory and guide marks record/, key);
      assert.match(prompt, /A photo supplies only ground colour and terrain/, key);
      assert.match(prompt, /including neighbouring buildings and any grey, pale or dark patch/, key);
      assert.match(prompt, /On plain paper add nothing unlisted/, key);
      assert.doesNotMatch(prompt, /structures in place|already in the photo/, key);
    }
  }
});

// Rory, 2 January 2027: "the ai images are making the shade tunnel a building".
test('a recorded shade tunnel is called a net wherever it is drawn, never a building', () => {
  for (const key of RENDER_SHEET_KEYS) {
    const change = (scene: ReturnType<typeof illustratedGarden>) =>
      scene.state.items.push({ id: 'net', defId: 'shade_house', x: 0.5, y: 0.5, wM: 15, hM: 13, status: 'existing' });
    const { features } = guide(key, change);
    const drawn = features.some((line) => line.includes('Shade Tunnel'));
    const named = features.some((line) => line.startsWith('Context: ' + SHADE_NET + 'Shade Tunnel | '));
    assert.equal(named, drawn, key);
    if (key === 'all' || key === 'base' || key === 'structures' || key === 'implementation') assert.ok(named, key);
    const { prompt } = wholePageSettings('Garden', 'Watercolour', 'satellite', features, 'overhead', key);
    assert.match(prompt, /thin see-through netting on slim poles/, key);
  }
});

test('every sheet lists the recorded buildings, since only what is listed is drawn', () => {
  assert.ok(illustratedGarden().refLayers.house.length >= 3);
  for (const key of RENDER_SHEET_KEYS) {
    assert.ok(guide(key).features.some((line) => /Classroom|building|house/i.test(line)), key);
  }
});

test('the water sheet lists the beds it shows under the drip rows', () => {
  const { state } = illustratedGarden();
  const beds = state.items.filter((item) =>
    exactSheetElementRegister(ELEMENTS_BY_ID[item.defId], 'water') === 'context');
  assert.ok(beds.length);
  const listed = guide('water').features
    .filter((line) => line.startsWith('Context: ') && / ×\d+ \| /.test(line));
  assert.equal(listed.reduce((sum, line) => sum + Number(/×(\d+)/.exec(line)![1]), 0), beds.length);
  for (const line of listed)
    assert.equal(line.split(' | ')[1].split(' / ').length, Number(/×(\d+)/.exec(line)![1]), line);
});

test('the review checklist carries the guide’s counts and none of its drawing directions', () => {
  for (const key of ['water', 'planting', 'earthworks', 'implementation', 'all'] as const) {
    const { features } = guide(key);
    const facts = planFacts(wholePageSettings('Garden', 'Watercolour', 'auto', features, 'overhead', key).prompt);
    assert.ok(facts.length, key);
    for (const fact of facts) assert.doesNotMatch(fact, /\||#[0-9A-F]{6}|\d+\.\d,\d+\.\d/, fact);
    for (const line of features.filter((f) => /^Key: .*×\d+/.test(f)))
      assert.ok(facts.some((fact) => fact.startsWith(line.slice(5).split(' | ')[0])), line);
  }
  assert.deepEqual(planFacts('no inventory here'), []);
});

// 2 January 2027: words forbade invented buildings and a grey patch in the satellite picture still
// came back with a metal roof. The picture itself has to stop carrying it.
test('the painter gets plain soil colour, and the satellite picture only inside recorded roofs', () => {
  const scene = illustratedGarden();
  const { width, height } = page(scene, 'base');
  const plan = planGuide(scene, width, height, 'base');
  assert.equal(plan.roofs.length, 2);

  const source = { satellite: true };
  const sharp: boolean[] = [];
  const clips: boolean[] = [false];
  const ctx = {
    fillStyle: '', fillRect: () => {},
    save: () => { clips.push(clips[clips.length - 1]); }, restore: () => { clips.pop(); },
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {},
    clip: () => { clips[clips.length - 1] = true; },
    drawImage: (image: unknown) => { assert.equal(image, source); sharp.push(clips[clips.length - 1]); },
  };
  // Mostly red soil, with a third of the picture a grey roof.
  const pixels = Uint8ClampedArray.from({ length: 48 * 48 * 4 }, (_, i) =>
    (i < 48 * 48 * 4 / 3 ? [150, 150, 150, 255] : [140, 100, 70, 255])[i % 4]);
  const before = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0,
    getContext: () => ({ drawImage: () => {}, getImageData: () => ({ data: pixels }) }) }) } as never;
  try {
    drawPlainGround(ctx as never, source as never, [0, 0, 1280, 960], plan.mapW, plan.mapH, plan.roofs);
  } finally {
    globalThis.document = before;
  }
  assert.equal(ctx.fillStyle, 'rgb(140,100,70)');
  assert.deepEqual(sharp, [true, true], 'real picture only inside a recorded roof');
});

// A paid page drew seven of nine beds under a shade net, and the net as a small tunnel beside them.
// The guide held nine bed outlines and the net's own outline, all in thin lines of one weight.
test('beds are solid shapes, and a net over them is marked by its posts, not outlined across them', () => {
  const change = (scene: ReturnType<typeof illustratedGarden>) => {
    for (let i = 0; i < 9; i++) scene.state.items.push({ id: 'bed-under-net-' + i, defId: 'raised_bed',
      x: 0.48 + i * 0.006, y: 0.5, wM: 1.05, hM: 11, status: 'existing' });
    scene.state.items.push({ id: 'net', defId: 'shade_house', x: 0.504, y: 0.5, wM: 15, hM: 13, status: 'existing' });
  };
  for (const key of ['all', 'base', 'structures'] as const) {
    const scene = illustratedGarden();
    change(scene);
    const { width, height } = page(scene, key);
    const { marks, features, mapW } = planGuide(scene, width, height, key);
    const size = (points: number[][]) => Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x));
    const before = guide(key).marks;
    const added = marks.filter((m) => !before.some((b) => String(b.points) === String(m.points)));
    assert.equal(added.filter((m) => m.points.length === 12 && size(m.points) < mapW / 100).length, 4, key);
    const beds = added.filter((m) => m.fill);
    assert.equal(beds.length, key === 'structures' ? 0 : 9, key);
    assert.ok(!added.some((m) => !m.fill && m.points.length === 4), key + ' outlines the net');
    const net = features.find((line) => line.startsWith('Context: ' + SHADE_NET))!;
    assert.match(net, /corner posts( \/ [\d.]+,[\d.]+){4}/, key);
    // The nine added beds and any the garden already had under the net. Structures draws no beds.
    const under = /stretched over the (\d+) beds? beneath$/.exec(net);
    assert.equal(!!under && Number(under[1]) >= 9, key !== 'structures', key);
  }
  assert.match(wholePageSettings('Garden', 'Watercolour', 'satellite', [], 'overhead', 'all').prompt,
    /A solid green shape is one planted bed/);
});

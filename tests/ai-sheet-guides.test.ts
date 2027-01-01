import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { fitPlanGuide, planGuide } from '../lib/ai-render/illustration-guide.ts';
import { wholePageSettings } from '../lib/ai-render/whole-page.ts';
import { pageExtent } from '../lib/ai-page.ts';
import { ELEMENTS_BY_ID } from '../lib/design-elements.ts';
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
  // The zone rows also carry the wash colour the exact sheet shows as a swatch.
  assert.deepEqual(keyed('zones').map((row) => row.replace(/ · wash #[0-9A-F]{6}$/, '')),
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

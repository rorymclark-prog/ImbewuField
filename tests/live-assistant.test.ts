import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLiveLayers, LIVE_LAYERS, LIVE_MAX_ZOOM, liveFeaturePoints, liveTransform, liveViewOf, type LiveCommand } from '@/lib/live-assistant';
import { applyToStudio, type LiveCanvas, type LiveStudioView } from '@/lib/use-live-studio';
import type { DesignLayerState } from '@/lib/design-elements';

const all = (on: boolean) => Object.fromEntries(LIVE_LAYERS.map(key => [key, on])) as DesignLayerState;
const drawing = {
  siteId: 'site:-28.00000,30.00000', step: 'water',
  items: [{ id: 'tank', x: 0.25, y: 0.5 }],
  zones: [{ id: 'tunnel', points: [[0.6, 0.6], [0.8, 0.6], [0.8, 0.7], [0.6, 0.7]] }], lines: [],
};

test('showing only water hides the other features and keeps the boundary and names', () => {
  const next = applyLiveLayers(all(true), { only: ['water'] });
  assert.equal(next.water, true);
  assert.deepEqual([next.planting, next.structures, next.zones], [false, false, false]);
  assert.equal(next.references, true);
  assert.equal(applyLiveLayers(next, { show: ['planting'], hide: ['water'] }).water, false);
});

test('zooming to a feature centres it, keeps it in frame and stays in range', () => {
  const { points, missing } = liveFeaturePoints(drawing as never, ['tunnel', 'gone']);
  assert.deepEqual(missing, ['gone']);
  const to = liveTransform(points, 800, 600), view = liveViewOf(to, 800, 600);
  assert.ok(Math.abs(view.x - 0.7) < 0.001 && Math.abs(view.y - 0.65) < 0.001);
  for (const [x, y] of points) {
    const px = x * 800 * to.k + to.tx, py = y * 600 * to.k + to.ty;
    assert.ok(px >= 0 && px <= 800 && py >= 0 && py <= 600);
  }
  assert.equal(liveTransform([[0.5, 0.5]], 800, 600, 99).k, LIVE_MAX_ZOOM);
  assert.equal(liveTransform([[0, 0], [1, 1]], 800, 600).k, 1);
});

function studio(change: Partial<LiveStudioView> = {}) {
  const log: string[] = [];
  const canvas: LiveCanvas = {
    fit: () => { log.push('fit'); }, show: points => { log.push('show ' + points?.length); },
    view: () => ({ zoom: 1, x: 0.5, y: 0.5 }), drafting: () => false, picture: async () => { log.push('picture'); return 'jpeg'; },
  };
  const now: LiveStudioView = {
    siteId: drawing.siteId, ready: true, state: drawing as never, frame: { satDataUrl: 'data:,a' } as never,
    background: 'satellite', hasPhoto: true, imageReady: () => true, layers: all(true), panels: true, selected: [],
    covered: false, drawing: false, unsaved: false, canvas: { current: canvas },
    setStep: step => { log.push('step ' + step); now.state = { ...drawing, step } as never; now.layers = all(true); },
    setBackground: mode => { log.push('background ' + mode); now.background = mode; },
    setLayers: layers => { log.push('layers'); now.layers = layers; },
    setPanels: shown => { log.push('panels ' + shown); now.panels = shown; },
    select: ids => { log.push('select ' + ids); now.selected = ids; },
    showWorkingDrawing: () => { log.push('working'); },
    ...change,
  };
  const run = (command: Partial<LiveCommand>) => applyToStudio(() => now, { siteId: drawing.siteId, open: true, ...command }, 1);
  return { now, log, run };
}
Object.assign(globalThis, { document: { visibilityState: 'hidden', activeElement: null } });

test('one request applies in an order where nothing undoes an earlier part', async () => {
  const { log, run } = studio();
  const reply = await run({ step: 'planting', background: 'photo', panels: 'hidden', layers: { only: ['water'] }, select: ['tunnel', 'gone'], view: { featureIds: ['tunnel'] }, picture: true });
  assert.deepEqual(log, ['step planting', 'background photo', 'layers', 'panels false', 'select tunnel', 'show 4', 'picture']);
  assert.equal(reply.ok, true);
  assert.deepEqual(reply.missing, ['gone']);
  assert.equal(reply.jpeg, 'jpeg');
  assert.equal(reply.state.background, 'photo');
  assert.equal(reply.state.panels, 'hidden');
  assert.ok(!reply.state.layers.includes('planting'));
  assert.equal(reply.state.onScreen, false);
});

for (const [name, change, command, reason] of [
  ['a half-drawn shape', { drawing: true }, { panels: 'hidden' }, 'drawing'],
  ['an open saved version', { covered: true }, { view: { fit: true } }, 'review-open'],
  ['an unsaved change', { unsaved: true }, { step: 'zones' }, 'typing'],
  ['a missing drone photo', { hasPhoto: false }, { background: 'photo', panels: 'hidden' }, 'no-photo'],
] as const) test(`${name} stops the request before anything moves`, async () => {
  const { log, run } = studio(change);
  const reply = await run(command as Partial<LiveCommand>);
  assert.equal(reply.reason, reason);
  assert.equal(reply.ok, false);
  assert.deepEqual(log, []);
});

test('a photo that cannot open is reported, not claimed', async () => {
  // Studio goes back to the satellite map by itself when the saved photo fails.
  const { now, run } = studio({ setBackground: () => { now.background = 'satellite'; } });
  assert.equal((await run({ background: 'photo' })).reason, 'failed');
});

test('a named feature is shown even when its layer was off', async () => {
  const design = { ...drawing, items: [{ id: 'house', defId: 'shade_house', x: 0.5, y: 0.5 }] } as never;
  const { run } = studio({ state: design, layers: all(false) });
  const { state } = await run({ view: { featureIds: ['house'] } });
  assert.ok(state.layers.includes('structures'));
  assert.ok(!state.layers.includes('planting'));
});

test('looking at the finished sheets never moves them, and a zoom leaves them for Review', async () => {
  const sheets = { ...drawing, step: 'glossy' } as never;
  const look = studio({ state: sheets });
  await look.run({});
  assert.deepEqual(look.log, []);
  const zoom = studio({ state: sheets });
  await zoom.run({ view: { fit: true } });
  assert.deepEqual(zoom.log, ['step review', 'fit']);
});

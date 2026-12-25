import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoCropPlan, buildDemoDesignCanvasState } from '../lib/demo-farm.ts';
import type { DesignCanvasState } from '../lib/design-canvas.ts';
import { ELEMENT_CATALOG } from '../lib/design-elements.ts';
import { buildSimScene, kindOfDef, SIM_KINDS } from '../lib/sim/scene.ts';
import { buildSimPlan } from '../lib/sim/plan.ts';
import { buildSimTour } from '../lib/sim/tour.ts';
import { buildDemoSimulation, demoSite } from '../lib/sim/demo.ts';
import type { SimPoint } from '../lib/sim/types.ts';

const run = (state: DesignCanvasState) => {
  const scene = buildSimScene(state, demoSite(state));
  const plan = buildSimPlan(scene, { cropPlan: buildDemoCropPlan() });
  return { scene, plan, tour: buildSimTour(scene, plan) };
};
const numbers = (text: string) => text.replace(/(\d)[  ](?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? [];
const close = (a: number, b: number, tolerance = 0.15) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);

test('positions and sizes are the design in metres', () => {
  const { scene } = buildDemoSimulation();
  const by = (id: string) => scene.objects.find(o => o.id === id) as SimPoint;
  // Sample plot metres: centre (20, 14), y south.
  close(by('demo-di-mango').x, 7 - 20); close(by('demo-di-mango').z, 23 - 14);
  close(by('demo-di-tank').x, 2.6 - 20); close(by('demo-di-tank').z, 3.6 - 14);
  assert.equal(by('demo-di-mango').wM, 10);
  const house = scene.objects.find(o => o.kind === 'house');
  assert.ok(house?.type === 'area');
  close(house.areaM2, 144, 1);
});

test('every design object is in the scene and effort zones are not', () => {
  const state = buildDemoDesignCanvasState();
  const ids = new Set(run(state).scene.objects.map(o => o.id));
  for (const o of [...state.items, ...state.lines, ...state.zones.filter(z => z.feature)]) assert.ok(ids.has(o.id), o.id);
  for (const z of state.zones.filter(z => !z.feature)) assert.ok(!ids.has(z.id), z.id);
});

test('every catalogue element has a kind from the list', () => {
  for (const def of ELEMENT_CATALOG) {
    const kind = kindOfDef(def.id);
    assert.ok(SIM_KINDS.includes(kind), def.id);
    assert.notEqual(kind, 'box', def.id);
  }
});

test('stage costs and labour add up to the monthly rows', () => {
  const { plan } = buildDemoSimulation();
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  assert.equal(sum(plan.months.map(m => m.spend)), sum(plan.stages.map(s => s.materialCost + s.labourCost)));
  close(sum(plan.months.map(m => m.labourDays)), sum(plan.stages.map(s => s.labourDays)), 0.01);
  for (const s of plan.stages) assert.equal(sum(s.lines.map(l => l.cost)), s.materialCost + s.labourCost, s.id);
  assert.equal(plan.months.length, 120);
  const last = plan.months[119];
  assert.equal(last.balanceLow, sum(plan.months.map(m => m.harvestLow - m.spend)));
  assert.equal(last.balanceHigh, sum(plan.months.map(m => m.harvestHigh - m.spend)));
  assert.ok(last.balanceLow <= last.balanceHigh);
});

test('existing items cost nothing and need no work', () => {
  const state = buildDemoDesignCanvasState();
  state.items = state.items.map(i => ({ ...i, status: 'existing' }));
  state.lines = state.lines.map(l => ({ ...l, status: 'existing' }));
  const { scene, plan } = run(state);
  assert.ok(scene.objects.every(o => o.stage === 'today'));
  assert.deepEqual(plan.stages.map(s => s.id), ['today']);
  assert.ok(plan.months.every(m => m.spend === 0 && m.labourDays === 0));
});

test('crew size, day rate and work rates change the plan', () => {
  const base = buildDemoSimulation().plan;
  const dearer = buildDemoSimulation({ dayRateRand: 500 }).plan;
  const slower = buildDemoSimulation({ rates: { swale: 1 } }).plan;
  const cost = (p: typeof base) => p.stages.reduce((a, s) => a + s.labourCost, 0);
  assert.ok(cost(dearer) > cost(base));
  assert.ok(slower.stages.find(s => s.id === 'earthworks')!.labourDays > base.stages.find(s => s.id === 'earthworks')!.labourDays);
});

test('every number spoken is in that stop\'s facts, and stops are short', () => {
  const { tour } = buildDemoSimulation();
  assert.ok(tour.stops.length >= 6 && tour.stops.length <= 10);
  for (const stop of tour.stops) {
    const known = new Set(stop.facts.flatMap(f => numbers(f.text)));
    for (const x of numbers(stop.say)) assert.ok(known.has(x), `${stop.id}: ${x} is not in the facts`);
    const words = stop.say.split(/\s+/).length;
    assert.ok(words >= 25 && words <= 60, `${stop.id}: ${words} words`);
  }
});

test('moving or adding a tree changes scene, plan and tour', () => {
  const before = run(buildDemoDesignCanvasState());
  const added = buildDemoDesignCanvasState();
  added.items.push({ id: 'extra', defId: 'tree_guava', x: 0.6, y: 0.6 });
  const after = run(added);
  assert.equal(after.scene.objects.length, before.scene.objects.length + 1);
  assert.notDeepEqual(after.plan.months, before.plan.months);
  assert.notEqual(after.tour.stops.find(s => s.id === 'trees')!.say, before.tour.stops.find(s => s.id === 'trees')!.say);

  // Move every tree well uphill of the swale: the tour must stop saying they sit below it.
  const moved = buildDemoDesignCanvasState();
  moved.items = moved.items.map(i => (i.defId.startsWith('tree_') ? { ...i, y: 0.3 } : i));
  const up = run(moved);
  assert.notDeepEqual(up.scene.objects, before.scene.objects);
  assert.match(before.tour.stops.find(s => s.id === 'swales')!.say, /5 of your 5 trees sit below it/);
  assert.match(up.tour.stops.find(s => s.id === 'swales')!.say, /none of your 5 trees/);
});

test('no swale means no swale stop', () => {
  const state = buildDemoDesignCanvasState();
  state.lines = state.lines.filter(l => l.kind !== 'swale');
  assert.ok(!run(state).tour.stops.some(s => s.id === 'swales'));
});

test('an empty design with a bare site does not crash', () => {
  const state = { ...buildDemoDesignCanvasState(), items: [], zones: [], lines: [] };
  const scene = buildSimScene(state, { name: 'New site', lat: -25 });
  const plan = buildSimPlan(scene);
  const tour = buildSimTour(scene, plan);
  assert.equal(scene.objects.length, 0);
  assert.equal(scene.slopeBasis, 'example-assumption');
  assert.deepEqual(scene.monthlyRainMm, []);
  assert.deepEqual(tour.stops.map(s => s.id), ['today', 'sun-wind', 'rain']);
  assert.ok(plan.months.every(m => m.spend === 0 && m.harvestHigh === 0));
});

test('bare and odd designs still give full, grounded stops', () => {
  const base = buildDemoDesignCanvasState();
  const item = (defId: string) => ({ id: defId, defId, x: 0.5, y: 0.5 });
  for (const items of [[], [item('jojo_2500')], [item('pond_small')], [item('shade_house'), item('tree_other')], [item('veg_bed'), item('tree_mango')]]) {
    const scene = buildSimScene({ ...base, items, lines: [], zones: [] }, { name: 'New site', lat: -25 });
    const tour = buildSimTour(scene, buildSimPlan(scene));
    for (const stop of tour.stops) {
      const known = new Set(stop.facts.flatMap(f => numbers(f.text)));
      for (const x of numbers(stop.say)) assert.ok(known.has(x), `${stop.id}: ${x} is not in the facts`);
      const words = stop.say.split(/\s+/).length;
      assert.ok(words >= 25 && words <= 60, `${stop.id}: ${words} words: ${stop.say}`);
      assert.doesNotMatch(stop.say, /\b1 (days|trees|beds|months)\b/);
    }
  }
});

test('the day rate moves swale labour and bundled lines say so', () => {
  const stage = (rate: number, id: string) => buildDemoSimulation({ dayRateRand: rate }).plan.stages.find(s => s.id === id)!;
  const swale = stage(250, 'earthworks');
  assert.equal(swale.labourCost, Math.round(swale.labourDays * 250));
  assert.equal(stage(500, 'earthworks').labourCost, Math.round(swale.labourDays * 500));
  assert.equal(stage(500, 'access').labourCost, 0);
  assert.ok(stage(250, 'access').lines.every(l => l.label.includes('price includes the work')));
});

test('spoken text has no dashes, gives crew days and owns up to what is left out', () => {
  const { tour, scene } = buildDemoSimulation();
  for (const s of tour.stops) assert.doesNotMatch(s.say, /[\u2013\u2014]|\s-\s|-R/, s.id);
  const by = (id: string) => tour.stops.find(s => s.id === id)!;
  assert.match(by('today').say, /The design shows 4 staple fields/);
  assert.match(by('work').say, /for a crew of 3/);
  assert.match(by('money').missing!, /4 staple fields/);
  assert.equal(by('sun-wind').say.match(/regional guess is/g)?.length, 1);
  assert.match(by('rain').facts[0].source, /NASA POWER/);
  assert.equal((scene as { rainSource?: string }).rainSource, by('rain').facts[0].source);
});

test('sample winds carry their months and stay labelled regional', () => {
  const { scene } = buildDemoSimulation();
  assert.ok(scene.winds.every(w => w.months.length && w.basis === 'regional-assumption'));
  assert.deepEqual(scene.fire?.months, [5, 6, 7, 8]);
});

test('a farmer scale correction scales every length', () => {
  const state = buildDemoDesignCanvasState();
  const plain = buildSimScene(state, demoSite(state));
  const doubled = buildSimScene({ ...state, scaleFactor: 2 }, demoSite(state));
  close(doubled.widthM, plain.widthM * 2, 0.001);
});

const assert = require('node:assert/strict');
const { applyModelWatershed, applyTool, createWatershedState, GRID_SIZE, MAX_UNDO, setWeatherMode, stepWatershed } =
  require('./lib/lib/watershed-voxel');

function advance(initial, steps) {
  let state = initial;
  for (let tick = 0; tick < steps; tick++) state = stepWatershed(state, 0.25);
  return state;
}

function verifyComparison(report, untouched, edited) {
  assert.equal(report.status, 'model-comparison');
  assert.equal(report.run.finalTicks, untouched.tick);
  assert.equal(report.run.finalTicks, edited.tick);
  assert.deepEqual(Object.keys(report.metrics), [
    'waterHarvestPct', 'soilHealthPct', 'shelterPct', 'biodiversityPct', 'restorationScore', 'avgMoisturePct', 'basinFrostPct',
  ]);
  for (const [key, values] of Object.entries(report.metrics)) {
    assert.deepEqual(values, { unmodified: untouched.metrics[key], edited: edited.metrics[key],
      difference: edited.metrics[key] - untouched.metrics[key] });
  }
  assert.doesNotMatch(JSON.stringify(report), /soilSavedKg|latitude|longitude|siteId|capturedRain|escapedRunoff/);
}

module.exports = async function watershedFlow({ tool, client, fixture }) {
  const run = (options = {}, error = false) => tool(client, 'run_watershed_lesson', options, error);
  const controls = await run();
  assert.equal(controls.status, 'lesson-controls');
  assert.equal(controls.level, 'storm');
  assert.equal(controls.initialWeather, createWatershedState('storm').weather);
  assert.equal(controls.grid.size, GRID_SIZE);
  assert.deepEqual(controls.levels, ['storm', 'frost', 'drought', 'sandbox']);
  assert.ok(controls.grid.protectedHomesteadCells.length > 0);
  const [homestead] = controls.grid.protectedHomesteadCells;
  const blocked = await run({ steps: 2, actions: [{ tool: 'earth', ...homestead }] });
  assert.equal(blocked.appliedActions[0].applied, false);
  const unedited = advance(createWatershedState('storm'), 2);
  verifyComparison(blocked, unedited, unedited);

  const actions = [
    { tool: 'gabion', x: 9, z: 4 }, { tool: 'swale', x: 5, z: 5 }, { tool: 'mulch', x: 4, z: 7 },
  ];
  const start = createWatershedState('storm');
  let changed = start;
  for (const edit of actions) changed = applyTool(changed, edit.x, edit.z, edit.tool, { contourLock: true }).state;
  const storm = await run({ level: 'storm', weather: 'rain', steps: 8, actions });
  assert.equal(storm.appliedActions[1].contourLock, true);
  assert.ok(Object.values(storm.metrics).some(row => row.difference !== 0), 'the edited scenario changes a model metric');
  verifyComparison(storm, advance(setWeatherMode(start, 'rain'), 8), advance(setWeatherMode(changed, 'rain'), 8));

  const demo = applyModelWatershed('frost');
  const sameWarmup = advance(setWeatherMode(createWatershedState('frost'), demo.weather), demo.tick);
  const frost = await run({ level: 'frost', preset: 'auto-build', weather: 'sun', steps: 3 });
  assert.deepEqual(frost.run.warmup, { ticks: demo.tick, weather: demo.weather });
  verifyComparison(frost, advance(setWeatherMode(sameWarmup, 'sun'), 3), advance(setWeatherMode(demo, 'sun'), 3));

  await run({ siteId: fixture.siteA, steps: 2 }, true);
  await run({ steps: controls.stepsRange[1] + 1 }, true);
  await run({ actions }, true);
  await run({ steps: 0, preset: 'auto-build', actions }, true);
  await run({ steps: 0, actions: [{ tool: 'mulch', x: GRID_SIZE, z: 0 }] }, true);
  await run({ steps: 0, actions: [{ tool: 'gabion', x: 1, z: 1, contourLock: true }] }, true);
  await run({ steps: 0, actions: Array(MAX_UNDO + 1).fill(actions[0]) }, true);
};

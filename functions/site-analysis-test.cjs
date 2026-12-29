const assert = require('node:assert/strict');
const test = require('node:test');
const { analyseSite, estimateSiteWater, registerSiteAnalysis } = require('./lib/functions/src/connector/site-analysis.js');
const { deriveSolar } = require('./lib/lib/solar.js');
const { computeTankSizing } = require('./lib/lib/tank-sizing.js');

const siteId = 'site:-29.80000,30.95000';
const savedAt = '2026-01-02T03:04:05.000Z';
const summerRain = [150, 150, 110, 30, 20, 10, 5, 5, 20, 20, 110, 150];
const collected = (value, source = 'OpenTopoData SRTM30m; coarse grid; confirm on site') => ({ value, kind: 'modelled', source });
function fixture(overrides = {}) {
  return { current: { id: siteId, lat: -29.8, lon: 30.95, placeId: 'fixture', uniquePin: true },
    place: { rainfall: 600, rainfallSource: 'grower-entered' },
    survey: { roofMainM2: 100, roofAreaSource: 'manual' },
    design: { dailyWaterUseL: 80, localWind: { prevailingFrom: 'WNW', recordedAt: savedAt } },
    ...overrides };
}
function snapshot({ climate = {}, terrain = {}, soil = {}, site = {} } = {}) {
  return { savedAt, provenance: 'Owner-shared saved report', evidence: { climate, terrain, soil, ecology: {}, site } };
}

test('seasonal sun matches Studio, and a prevailing observation stays separate from a guess about damaging winds', () => {
  const data = fixture();
  const analysis = analyseSite(data, null);
  assert.deepEqual(analysis.sun.summer, deriveSolar(data.current.lat).summer);
  assert.deepEqual(analysis.sun.winter, deriveSolar(data.current.lat).winter);
  assert.equal(analysis.wind.prevailing.fromLabel, 'WNW');
  assert.equal(analysis.wind.prevailing.provenance, 'observed on site');
  assert.equal(analysis.wind.strongestObserved, null);
  assert.ok(analysis.wind.regionalSectors.length > 0);
  assert.equal(analysis.wind.regionalFireWind, null);
  assert.equal(analysis.terrain.modelledFall, null);
  assert.equal(analysis.climate.sharedRainTiming, null);
});

test('a northern site gets its own solstices without South African regional sectors', () => {
  const data = fixture({ current: { id: 'site:43.00000,12.00000', lat: 43, lon: 12, placeId: null, uniquePin: false }, design: null });
  const analysis = analyseSite(data, null);
  assert.equal(analysis.sun.summer.season, 'june');
  assert.equal(analysis.sun.winter.season, 'december');
  assert.deepEqual(analysis.wind.regionalSectors, []);
  assert.equal(analysis.wind.prevailing, null);
  assert.equal(analysis.wind.regionalFireWind, null);
});

test('a historical grid reading needs a retained sampling baseline before it supports a downhill direction', () => {
  const terrain = { directionConfidence: collected('site-local-indicative'), slopeDeg: collected(3),
    slopePct: collected(5.2), aspectDeg: collected(90) };
  const report = snapshot({ terrain, climate: { monthlyRainfallMm: collected(summerRain, 'nasa-power') },
    soil: { ph: collected(5.2, 'SoilGrids model') } });
  const withoutBaseline = analyseSite(fixture(), report);
  assert.equal(withoutBaseline.terrain.modelledFall, null);
  assert.equal(withoutBaseline.sharedReport.terrain.aspectDeg, undefined);
  assert.equal(withoutBaseline.sharedReport.soil.ph.value, 5.2);
  assert.equal(withoutBaseline.wind.regionalFireWind.provenance, 'regional-assumption');
  report.evidence.terrain.sampleBaselineM = collected(120);
  const withBaseline = analyseSite(fixture(), report);
  assert.equal(withBaseline.terrain.modelledFall.downhillBearingDeg, 90);
  assert.equal(withBaseline.terrain.modelledFall.sampleBaselineM, 120);
  assert.equal(withBaseline.terrain.modelledFall.savedAt, savedAt);
});

test('annual rain estimates roof catch but cannot size tanks, and a sourced zero is a known zero', () => {
  const saved = estimateSiteWater(fixture(), null, {});
  assert.deepEqual(saved.annualHarvest, { litres: 48000, runoffCoefficient: 0.8 });
  assert.equal(saved.roofAreaM2.basis, 'saved-survey-roof-subtotal');
  assert.equal(saved.roofAreaM2.secondaryM2, null);
  assert.equal(saved.annualRainfallMm.source, 'grower-entered');
  assert.equal(saved.dailyUseL.basis, 'saved-studio-daily-use');
  assert.equal(saved.storage, null);
  assert.deepEqual(saved.missing, ['twelve monthly rainfall totals']);
  const zero = estimateSiteWater(fixture(), null, { annualRainfallMm: 0 });
  assert.equal(zero.annualHarvest.litres, 0);
  assert.equal(zero.annualRainfallMm.basis, 'explicit-scenario');
  const noRain = estimateSiteWater(fixture({ place: { rainfall: 600 } }), null, {});
  assert.equal(noRain.annualHarvest, null);
  assert.equal(noRain.annualRainfallMm, null);
});

test('an annual scenario does not borrow a seasonal profile, and monthly scenarios use the calculator totals', () => {
  const report = snapshot({ climate: { monthlyRainfallMm: collected(summerRain, 'nasa-power') } });
  const annualScenario = estimateSiteWater(fixture(), report, { annualRainfallMm: 600 });
  assert.equal(annualScenario.monthlyRainfallMm, null);
  assert.equal(annualScenario.storage, null);
  assert.throws(() => estimateSiteWater(fixture(), report, { annualRainfallMm: 600, monthlyRainfallMm: summerRain }), /annual or monthly/);
  const monthlyScenario = estimateSiteWater(fixture(), report, { monthlyRainfallMm: summerRain, dailyUseL: 40, roofAreaM2: 120 });
  const studio = computeTankSizing({ monthlyRainfallMm: summerRain, dailyUseL: 40, roofAreaM2: 120 });
  assert.equal(monthlyScenario.monthlyRainfallMm.basis, 'explicit-scenario');
  assert.equal(monthlyScenario.annualRainfallMm.value, summerRain.reduce((sum, mm) => sum + mm, 0));
  assert.equal(monthlyScenario.storage.storageToBridgeModelledDrawdownL, studio.recommendedStorageL);
  assert.equal(monthlyScenario.storage.annualUseL, studio.annualUseL);
  assert.equal(monthlyScenario.storage.annualHarvestL, studio.annualHarvestL);
  assert.equal(monthlyScenario.storage.longestDeficitMonths, studio.dryMonths);
  assert.equal(monthlyScenario.storage.annualDemandExceedsHarvest, false);
});

test('monthly evidence needs recognisable provenance, and a dry or net-negative scenario gives no tank capacity promise', () => {
  const unknown = snapshot({ climate: { monthlyRainfallMm: collected(Array(12).fill(50), 'unknown') } });
  assert.equal(estimateSiteWater(fixture(), unknown, {}).monthlyRainfallMm, null);
  const report = snapshot({ climate: { monthlyRainfallMm: collected(summerRain, 'nasa-power') } });
  const shortfall = estimateSiteWater(fixture(), report, { dailyUseL: 300 });
  assert.equal(shortfall.monthlyRainfallMm.savedAt, savedAt);
  assert.equal(shortfall.storage.annualDemandExceedsHarvest, true);
  assert.equal(shortfall.storage.storageToBridgeModelledDrawdownL, null);
  const dry = estimateSiteWater(fixture(), report, { monthlyRainfallMm: Array(12).fill(0) });
  assert.equal(dry.annualHarvest.litres, 0);
  assert.equal(dry.storage, null);
  assert.match(dry.storageLimits, /no harvest/);
  assert.throws(() => estimateSiteWater(fixture(), null, { annualRainfallMm: Number.MAX_SAFE_INTEGER }), /supported range/);
});

test('each MCP analysis tool checks the exact garden before attempting an owner-shared report read', async () => {
  const registered = new Map();
  const context = { grant: { uid: 'synthetic-owner' }, profile: { role: 'farmer' } };
  const store = { map() { assert.fail('Read a report before authorising the garden'); } };
  const unauthorised = 'site:-30.00000,31.00000';
  registerSiteAnalysis((name, _description, scope, shape, write, run) => {
    assert.equal(scope, 'field:read');
    assert.equal(write, false);
    registered.set(name, { shape, run });
  }, store, async (activeStore, activeContext, id) => {
    assert.equal(activeStore, store);
    assert.equal(activeContext, context);
    assert.equal(id, unauthorised);
    throw new Error('garden not available');
  });
  for (const name of ['get_site_analysis', 'estimate_site_water_harvest']) {
    await assert.rejects(registered.get(name).run({ siteId: unauthorised }, context), /garden not available/);
  }
  const { monthlyRainfallMm } = registered.get('estimate_site_water_harvest').shape;
  assert.equal(monthlyRainfallMm.safeParse([1, 2]).success, false);
  assert.equal(monthlyRainfallMm.safeParse(Array(12).fill(-1)).success, false);
});

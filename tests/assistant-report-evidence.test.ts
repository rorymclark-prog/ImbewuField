import test from 'node:test';
import assert from 'node:assert/strict';
import { mapEvidence, reportEvidence } from '../lib/assistant-report-evidence.ts';
import type { SavedReport } from '../lib/saved-reports.ts';
import { BIOMES } from '../lib/biome.ts';
import { syntheticTemperatureEvidence } from './fixtures/provisional-temperature.ts';

function fixture(): SavedReport {
  const temperature = syntheticTemperatureEvidence();
  return {
    id: 'private-id', name: 'Private owner name', savedAt: '2026-12-28T00:00:00Z', lang: 'en', origin: 'generated',
    report: 'Private report with contact owner@example.test and https://private.test',
    location: {
      lat: 0, lon: 0, biome: BIOMES.SAVANNA, biomeSource: 'sanbi',
      rainfall: { annual: 0, monthly: Array(12).fill(0), rainfallSource: 'grower-entered', pattern: 'summer' },
      climate: { monthlyTemp: [...temperature.receipt.monthlyC], monthlyTempCoverage: { source: 'nasa-power', status: 'complete' },
        monthlyTempReference: temperature.receipt, monthlyTempSnapshot: temperature.snapshot,
        minTemp: 0, minTempSource: 'nasa-power', windSpeed: 0, windSource: 'nasa-power', koppen: 'Cfa' },
      elevation: { elevation: 0, slopeDeg: 0, slopePct: 0, aspectDeg: 0, aspectLabel: 'N', sampleBaselineM: 30, directionConfidence: 'site-local-indicative' },
      soil: { ph: 6.5, organicCarbon: 0, soilSource: 'soilgrids' },
    },
    facts: { farmName: 'Private name', boundary: { areaM2: 100, source: 'owner@example.test' },
      roof: { areaM2: 20, source: 'https://private.test' },
      marketEvidence: { notes: 'Contact Alice at owner@example.test; price R50; https://private.test', source: 'Alice 0821234567', observedOn: '2026-12-01' } },
    groundPhotos: [{ url: 'https://private.test/photo' }],
  } as unknown as SavedReport;
}

test('authorised report evidence keeps sourced zeroes and distinguishes reported, mapped and modelled values', () => {
  const input = fixture();
  const before = structuredClone(input);
  const result = reportEvidence(input);
  assert.equal(result.climate.annualRainfallMm.value, 0);
  assert.equal(result.climate.annualRainfallMm.kind, 'reported');
  assert.equal(result.climate.recordMinimumC.value, 0);
  assert.equal(result.climate.monthlyTemperatureC.kind, 'modelled');
  assert.equal(result.climate.temperaturePeriodStart.value, '2001-01');
  assert.equal(result.terrain.elevationM.value, 0);
  assert.equal(result.terrain.sampleBaselineM.value, 30);
  assert.equal(result.terrain.aspectDeg.value, 0);
  assert.equal(result.soil.organicCarbonPercent.value, 0);
  assert.equal(result.site.boundaryAreaM2.kind, 'mapped');
  assert.equal(result.market.observedOn, '2026-12-01');
  assert.deepEqual(input, before);
  (result.climate.monthlyRainfallMm.value as number[])[0] = 90;
  assert.equal(input.location.rainfall.monthly[0], 0);
});

test('sharing evidence never copies personal prose, coordinates, images, URLs or market costs', () => {
  const result = reportEvidence(fixture());
  const json = JSON.stringify(result);
  assert.doesNotMatch(json, /private|Alice|0821234567|@|https?:|latitude|longitude|groundPhotos|R50|farmName/i);
  assert.equal(result.market.hasNotes, true);
  assert.equal(result.market.hasSource, true);
  assert.deepEqual(JSON.parse(json), result, 'output contains no undefined or non-JSON values');
  assert.ok(json.length < 7000);
});

test('outage defaults and unsupported legacy readings cannot become sourced farm evidence', () => {
  const input = fixture();
  delete input.location.rainfall.rainfallSource;
  delete input.location.climate.monthlyTempCoverage;
  delete input.location.climate.minTempSource;
  delete input.location.climate.windSource;
  delete input.location.elevation.sampleBaselineM;
  input.location.soil.soilSource = 'estimate';
  input.location.biomeSource = 'estimated';
  const result = reportEvidence(input);
  for (const section of ['climate', 'terrain', 'soil', 'ecology'] as const) assert.deepEqual(result[section], {});
});

test('unconfirmed terrain direction, malformed market dates and prepared examples stay unclaimed', () => {
  const input = fixture();
  input.location.elevation.directionConfidence = 'unconfirmed';
  input.facts!.marketEvidence!.observedOn = '2026-02-31';
  let result = reportEvidence(input);
  assert.equal(result.terrain.aspectDeg, undefined);
  assert.equal(result.terrain.directionConfidence.value, 'unconfirmed');
  assert.equal(result.market.observedOn, null);
  input.origin = 'prepared-example';
  result = reportEvidence(input);
  for (const section of ['climate', 'terrain', 'soil', 'ecology', 'site'] as const) assert.deepEqual(result[section], {});
  assert.equal(result.market.recorded, false);
});

test('invalid readings and free-form ecology names cannot enter the shared evidence', () => {
  const input = fixture();
  input.location.climate.minTemp = -999;
  input.location.climate.windSpeed = Number.NaN;
  input.location.soil.ph = Number.NaN;
  input.location.soil.organicCarbon = -1;
  input.location.elevation.slopeDeg = 91;
  input.location.vegetation = { biome: 'Alice owner@example.test', vegUnit: 'Private address' } as SavedReport['location']['vegetation'];
  const result = reportEvidence(input);
  assert.equal(result.climate.recordMinimumC, undefined);
  assert.equal(result.climate.windSpeedMs, undefined);
  assert.deepEqual(result.soil, {});
  assert.equal(result.terrain.slopeDeg, undefined);
  assert.doesNotMatch(JSON.stringify(result), /Alice|@|Private address/);
  assert.doesNotThrow(() => reportEvidence({} as SavedReport));
});

test('laboratory attribution remains a reported claim and partial climate series cannot establish seasons', () => {
  const input = fixture();
  input.location.soil.soilSource = 'lab';
  input.location.rainfall.monthly = [1];
  input.location.climate.monthlyTemp = [20];
  const result = reportEvidence(input);
  assert.equal(result.soil.ph.kind, 'reported');
  assert.match(result.soil.ph.source, /original report and sample\/site correspondence not verified/);
  assert.equal(result.climate.monthlyRainfallMm, undefined);
  assert.equal(result.climate.monthlyTemperatureC, undefined);
  assert.equal(result.climate.koppen, undefined);
  assert.equal(result.climate.annualRainfallMm.value, 0, 'annual evidence remains independent of monthly coverage');
  assert.deepEqual(reportEvidence({ ...input, origin: 'unknown' } as unknown as SavedReport).soil, {});
});

test('the assistant gets the planner’s own season and calendar, including borderline choices', async () => {
  const { siteClimateFromLocationData } = await import('../lib/site-climate.ts');
  const input = fixture();
  input.location.rainfall.rainfallSource = 'open-meteo';
  input.location.rainfall.monthly = [125,98,90,50,45,19,10,16,30,71,100,115];
  const planner = siteClimateFromLocationData(input.location,input.location.lat);
  assert.ok(planner);
  const fields = reportEvidence(input).climate;
  assert.equal(fields.rainSeason.value,planner.rainSeason);
  assert.equal(fields.plannerColumn.value,planner.pattern);
  assert.equal(fields.alternativeColumn?.value ?? null,planner.closeCall);
  input.location.rainfall.monthly.pop();
  assert.equal(reportEvidence(input).climate.plannerColumn,undefined);
});

function mapFixture() {
  const location = fixture().location;
  Object.assign(location.rainfall, { rainfallSource: 'open-meteo', wetSeason: 'summer', drySeason: 'winter' });
  Object.assign(location.climate, { meanTemp: 20, maxTemp: 30, solarRadiation: 5, koppenDesc: 'Private text',
    windFromSummer: 'N', windFromWinter: 'E' });
  Object.assign(location.soil, { textureClass: 'Private text', clay: 20, sand: 50, silt: 30, bulkDensity: 1.3 });
  return location;
}

test('map shares carry source-labelled soil and climate for one saved pin without a report', () => {
  const location = mapFixture();
  const raw = JSON.stringify(location);
  const result = mapEvidence(location, raw);
  assert.ok(result);
  assert.equal(result.soil.clayPercent.value, 20);
  assert.equal(result.soil.sandPercent.value, 50);
  assert.equal(result.soil.siltPercent.value, 30);
  assert.equal(result.soil.organicCarbonPercent.value, 0);
  assert.equal(result.soil.ph.value, 6.5);
  assert.match(result.soil.ph.source, /SoilGrids/);
  assert.equal(result.climate.monthlyRainfallMm.source, 'open-meteo');
  assert.equal(result.climate.monthlyTemperatureC.source, 'nasa-power');
  assert.deepEqual(result.climate.monthlyTemperatureC.value, location.climate.monthlyTemp);
  assert.ok(Object.values(result.soil).every(field => field.source.length <= 260 && field.kind === 'modelled'));
  assert.doesNotMatch(JSON.stringify(result), /private|@|https?:|latitude|longitude/i);
  assert.equal(mapEvidence({ lat: 1, lon: 0 }, raw), null);
  assert.equal(mapEvidence(location, '{'), null);
  assert.equal(mapEvidence(location, null), null);
});

test('missing providers and grower or lab overrides stay out of map shares', () => {
  const location = mapFixture();
  location.soil.soilSource = 'lab';
  location.rainfall.rainfallSource = 'grower-entered';
  const partial = mapEvidence(location, JSON.stringify(location));
  assert.ok(partial?.climate.monthlyTemperatureC);
  assert.deepEqual(partial.soil, {});
  assert.equal(partial.climate.monthlyRainfallMm, undefined);
  assert.equal(partial.climate.plannerColumn, undefined);
  delete location.climate.monthlyTempCoverage;
  delete location.climate.minTempSource;
  delete location.climate.windSource;
  location.soil.soilSource = 'estimate';
  assert.equal(mapEvidence(location, JSON.stringify(location)), null);
  location.soil.soilSource = 'soilgrids';
  location.soil.clay = 120;
  const soilOnly = mapEvidence(location, JSON.stringify(location));
  assert.ok(soilOnly?.soil.ph);
  assert.deepEqual(soilOnly.climate, {});
  assert.equal(soilOnly.soil.clayPercent, undefined);
});

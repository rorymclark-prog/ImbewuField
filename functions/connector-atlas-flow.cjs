const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function atlasFlow({ tool, client, fixture, db }) {
  const { id: uid } = await tool(client, 'get_profile');
  const site = { siteId: fixture.siteA };
  const saved = await tool(client, 'get_site', site);
  assert.ok(saved.site.placeId);
  const ref = db.doc(`user_map_data/${uid}/data/assistant-report-${saved.site.placeId}`);
  const previous = await ref.get();
  const savedAt = '2026-01-02T03:04:05.000Z';
  const mean = Array(12).fill(28);
  const rainfall = [12, 0, 5, 1, 2, 0, 0, 1, 1, 0, 8, 10];
  const attributed = (value, source) => ({ value, source, kind: 'modelled' });
  const climate = {
    monthlyTemperatureC: attributed(mean, 'nasa-power'),
    monthlyRainfallMm: attributed(rainfall, 'open-meteo'),
    temperaturePeriodStart: attributed('2001-01', 'nasa-power retained temperature receipt'),
    temperaturePeriodEnd: attributed('2020-12', 'nasa-power retained temperature receipt'),
    koppen: attributed('EF', 'nasa-power climate classification'),
  };
  const evidence = { schemaVersion: 1, climate, terrain: {}, soil: {}, ecology: {}, site: {},
    market: { recorded: false, hasNotes: false, hasSource: false, observedOn: null, kind: 'reported', source: 'grower-reported-unverified' },
    limitations: [] };
  const snapshot = { ...site, placeId: saved.site.placeId, token: randomUUID(), savedAt, origin: 'generated', evidence,
    excerpt: 'PRIVATE SYNTHETIC REPORT PROSE' };
  const read = () => tool(client, 'get_site_atlas', site);
  try {
    await ref.delete();
    const absent = await read();
    assert.equal(absent.status, 'unavailable');
    assert.equal(absent.classification, null);
    assert.equal(absent.sharedReportDate, null);
    await tool(client, 'get_site_atlas', { siteId: fixture.siteB }, true);

    await ref.set(snapshot);
    const observed = await read();
    assert.equal(observed.status, 'classified');
    assert.equal(observed.classification.code, 'BWh', 'Atlas must recompute from the monthly data rather than trust the stored EF label');
    assert.equal(observed.sharedReportDate, savedAt);
    assert.deepEqual(observed.temperatures.period, { start: '2001-01', end: '2020-12' });
    assert.equal(observed.rainfall.annualTotalMm, rainfall.reduce((a, b) => a + b, 0));
    assert.deepEqual(observed.rainfall.monthlyMm, rainfall);
    assert.equal(observed.rainfall.source, 'open-meteo');
    assert.doesNotMatch(JSON.stringify(observed), /PRIVATE|growerNote|plannerColumn|sowMonths/);

    async function setClimate(fields) {
      await ref.set({ ...snapshot, evidence: { ...snapshot.evidence, climate: fields } });
      return read();
    }
    const noRain = await setClimate({ ...climate, monthlyRainfallMm: attributed(rainfall, 'unknown') });
    assert.equal(noRain.classification, null);
    assert.equal(noRain.temperatures.source, 'nasa-power');
    assert.equal(noRain.rainfall, null);
    const growerRain = await setClimate({ ...climate, monthlyRainfallMm: { value: rainfall, kind: 'reported', source: 'grower-entered' } });
    assert.equal(growerRain.classification, null);
    const sentinel = await setClimate({ ...climate, monthlyTemperatureC: attributed([-999, ...mean.slice(1)], 'nasa-power') });
    assert.equal(sentinel.classification, null);
    assert.equal(sentinel.temperatures, null);
    assert.equal(sentinel.rainfall.source, 'open-meteo');
    const partial = await setClimate({ ...climate, monthlyTemperatureC: attributed(mean.slice(1), 'nasa-power') });
    assert.equal(partial.classification, null);
    const zero = await setClimate({ ...climate, monthlyRainfallMm: attributed(Array(12).fill(0), 'open-meteo') });
    assert.equal(zero.rainfall.annualTotalMm, 0);
    assert.equal(zero.rainfall.timing, null);

    await ref.set({ ...snapshot, siteId: fixture.siteB });
    assert.equal((await read()).status, 'unavailable');
  } finally {
    if (previous.exists) await ref.set(previous.data());
    else await ref.delete();
  }
};

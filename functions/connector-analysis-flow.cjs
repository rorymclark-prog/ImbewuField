const assert = require('node:assert/strict');

module.exports = async function analysisFlow({ tool, client, fixture }) {
  const site = { siteId: fixture.siteA };
  const forbidden = { siteId: fixture.siteB };
  const before = await tool(client, 'get_design', site);
  const analysis = await tool(client, 'get_site_analysis', site);
  assert.equal(analysis.siteId, fixture.siteA);
  assert.equal(analysis.sun.summer.season, 'december');
  assert.equal(analysis.sun.winter.season, 'june');
  assert.ok(analysis.sun.summer.noonAltitudeDeg > analysis.sun.winter.noonAltitudeDeg);
  assert.equal(analysis.climate.savedAnnualRainfall, null);
  assert.equal(analysis.terrain.modelledFall, null);
  await tool(client, 'get_site_analysis', forbidden, true);

  const noRain = await tool(client, 'estimate_site_water_harvest', { ...site, roofAreaM2: 100 });
  assert.equal(noRain.annualHarvest, null);
  assert.equal(noRain.storage, null);
  const annual = await tool(client, 'estimate_site_water_harvest', { ...site, roofAreaM2: 100, annualRainfallMm: 500 });
  assert.equal(annual.annualHarvest.litres, 40000);
  assert.equal(annual.storage, null);
  const monthlyRainfallMm = [150, 150, 100, 30, 20, 10, 5, 5, 20, 20, 100, 150];
  const seasonalArgs = { ...site, roofAreaM2: 100, dailyUseL: 80, monthlyRainfallMm };
  const seasonal = await tool(client, 'estimate_site_water_harvest', seasonalArgs);
  assert.equal(seasonal.monthlyRainfallMm.basis, 'explicit-scenario');
  assert.equal(seasonal.storage.annualDemandExceedsHarvest, false);
  assert.ok(seasonal.storage.storageToBridgeModelledDrawdownL > 0);
  await tool(client, 'estimate_site_water_harvest', { ...seasonalArgs, ...forbidden }, true);
  await tool(client, 'estimate_site_water_harvest', { ...seasonalArgs, annualRainfallMm: 500 }, true);
  await tool(client, 'estimate_site_water_harvest', { ...seasonalArgs, monthlyRainfallMm: [10] }, true);
  assert.equal((await tool(client, 'get_design', site)).revision, before.revision);
};

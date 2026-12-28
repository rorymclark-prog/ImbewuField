const assert = require('node:assert/strict');
const { cropByKey } = require('./lib/lib/crop-catalog');
const { priceFor, priceDateLabel } = require('./lib/lib/crop-price-reference');

module.exports = async function planningFlow({ tool, client, fixture }) {
  const context = { reference: 'south-african-reference' };
  const calendar = { calendar: 'all-year', cropKeys: ['tomatoes'] };
  const result = await tool(client, 'get_planting_calendar', { ...context, ...calendar });
  assert.equal(result.status, 'catalogue-reference');
  assert.deepEqual(result.crops[0].sowingMonths, cropByKey('tomatoes').sowMonths['all-year']);
  assert.equal(result.crops[0].frostFreeCalendarCited, true);

  const held = await tool(client, 'get_planting_calendar', { siteId: fixture.siteA, ...calendar });
  assert.equal(held.context.countryStatus, 'unknown');
  assert.deepEqual(held.crops, []);
  await tool(client, 'get_planting_calendar', { siteId: fixture.siteB, ...calendar }, true);
  await tool(client, 'get_planting_calendar', { siteId: fixture.siteA, ...context, ...calendar }, true);

  const prices = await tool(client, 'get_crop_reference_prices', { cropKeys: ['turnip', 'true-spinach'] });
  const turnip = priceFor('turnip', {});
  assert.equal(prices.status, 'historical-reference');
  assert.deepEqual(prices.crops.find(row => row.cropKey === 'turnip').referencePrice,
    { ...turnip, pricedAt: priceDateLabel(turnip) });
  assert.equal(prices.crops.find(row => row.cropKey === 'true-spinach').referencePrice, null);
  await tool(client, 'get_crop_reference_prices', { cropKeys: ['not-a-catalogue-crop'] }, true);
};

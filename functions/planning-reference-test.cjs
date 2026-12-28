const { test } = require('node:test');
const assert = require('node:assert/strict');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { connectorTools } = require('./lib/functions/src/connector/tools');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage');
const { CROPS, cropByKey, FROST_FREE_CALENDAR_CITED } = require('./lib/lib/crop-catalog');
const { DEFAULT_CROP_PRICES, priceDateLabel, priceFor } = require('./lib/lib/crop-price-reference');
const { bindSiteContext } = require('./lib/lib/international/site-context');
const { SOWING_CALENDAR_OPTIONS } = require('./lib/lib/sowing-calendar-options');

const southAfrica = 'site:-30.00000,30.00000';
const foreign = 'site:43.00000,-89.00000';
const unconfirmed = 'site:-29.00000,30.00000';
const conflict = 'site:-28.00000,30.00000';
const outsideGrant = 'site:-27.00000,30.00000';
const savedAt = '2026-01-01T12:00:00.000Z';
const reference = { reference: 'south-african-reference' };

function place(id, siteId, countryCode) {
  const [lat, lon] = siteId.slice(5).split(',').map(Number);
  const row = { id, lat, lon, name: id, savedAt };
  if (countryCode) row.siteCountryContext = bindSiteContext({
    version: 1, siteId, countryCode, provenance: 'grower-confirmed', confirmedAt: savedAt,
    jurisdictionReference: 'private jurisdiction note', agriculturalRegionReference: 'private region note',
  }, row);
  return row;
}

async function start(t, scopes = ['field:read']) {
  const context = {
    grantId: 'planning-reference-test', profile: { role: 'farmer' }, operator: false,
    grant: { uid: 'synthetic-owner', scopes, siteIds: [southAfrica, foreign, unconfirmed, conflict], gardenEditingPaused: true },
  };
  const places = [place('sa', southAfrica, 'ZA'), place('us', foreign, 'US'),
    { ...place('stale', unconfirmed, 'ZA'), updatedAt: Date.parse(savedAt) + 1 },
    place('conflicting-1', conflict, 'ZA'), place('conflicting-2', conflict), place('unshared', outsideGrant, 'ZA')];
  const reads = [];
  const store = new ConnectorStorage({ doc: path => ({ get: async () => {
    reads.push(path);
    assert.match(path, /^user_map_data\/synthetic-owner\/data\/(places|design_canvas)$/);
    return { data: () => path.endsWith('/places') ? { places } : {} };
  } }) });
  store.context = async () => structuredClone(context);
  const server = connectorTools(store, {}, structuredClone(context), 'https://app.example/api/assistant');
  const client = new Client({ name: 'planning-reference-test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  await client.connect(a);
  t.after(async () => { await client.close(); await server.close(); });
  const raw = (name, args = {}) => client.callTool({ name, arguments: args });
  const call = async (name, args) => {
    const result = await raw(name, args);
    assert.ok(!result.isError, result.content?.[0]?.text);
    return result.structuredContent;
  };
  return { client, raw, call, reads };
}

test('reference reads are discoverable under field:read and remain readable while editing is paused', async t => {
  const { client, call, reads } = await start(t);
  const tools = (await client.listTools()).tools;
  for (const [workflow, name] of [['calendar', 'get_planting_calendar'], ['prices', 'get_crop_reference_prices']]) {
    const tool = tools.find(t => t.name === name);
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.deepEqual(tool._meta.securitySchemes, [{ type: 'oauth2', scopes: ['field:read'] }]);
    const coverage = await call('get_tool_coverage', { workflow, hostTools: [name] });
    assert.equal(coverage.workflows[0].appOnly, false);
    assert.equal(coverage.workflows[0].steps.find(step => step.name === name).state, 'scope-and-host-present');
  }
  reads.length = 0;
  const result = await call('get_planting_calendar', { calendar: 'all-year' });
  assert.equal(result.status, 'choose-supported-context');
  assert.deepEqual(result.crops, []);
  assert.deepEqual(result.calendarOptions, SOWING_CALENDAR_OPTIONS);
  assert.equal((await call('get_planting_calendar', reference)).status, 'choose-calendar');
  assert.deepEqual(reads, []);
});

test('planting references follow all four existing catalogue columns without inventing empty windows', async t => {
  const { call, raw, reads } = await start(t);
  for (const { value: calendar, label } of SOWING_CALENDAR_OPTIONS) {
    const result = await call('get_planting_calendar', { ...reference, calendar });
    assert.deepEqual(result.calendar, { key: calendar, label, selection: 'explicit' });
    assert.equal(result.crops.length, CROPS.length);
    for (const row of result.crops) {
      const crop = cropByKey(row.cropKey);
      assert.equal(row.name, crop.name);
      assert.deepEqual(row.sowingMonths, [...new Set(crop.sowMonths[calendar])].sort((a, b) => a - b));
      if (calendar === 'all-year') assert.equal(row.frostFreeCalendarCited, FROST_FREE_CALENDAR_CITED.has(row.cropKey));
    }
  }
  const month = 1;
  const summer = await call('get_planting_calendar', { ...reference, calendar: 'summer', month });
  assert.deepEqual(summer.crops.map(r => r.cropKey), CROPS.filter(c => c.sowMonths.summer.includes(month)).map(c => c.key));
  const empty = CROPS.find(c => !c.sowMonths.winter.length);
  const winter = await call('get_planting_calendar', { ...reference, calendar: 'winter', month, cropKeys: [empty.key] });
  assert.deepEqual(winter.crops[0].sowingMonths, []);
  assert.equal(winter.crops[0].inCatalogueWindow, false);
  assert.equal((await raw('get_planting_calendar', { ...reference, calendar: 'summer', month: 0 })).isError, true);
  assert.equal((await raw('get_planting_calendar', { ...reference, calendar: 'summer', cropKeys: ['unknown-crop'] })).isError, true);
  assert.deepEqual(reads, []);
});

test('a chosen calendar cannot bypass site authorisation, stale country confirmation or a conflicting alias', async t => {
  const { call, raw, reads } = await start(t);
  assert.equal((await raw('get_planting_calendar', { siteId: outsideGrant, calendar: 'summer' })).isError, true);
  assert.equal((await raw('get_planting_calendar', { siteId: foreign, ...reference, calendar: 'summer' })).isError, true);
  assert.deepEqual(reads, []);
  for (const [siteId, countryStatus, countryCode] of [
    [foreign, 'confirmed', 'US'], [unconfirmed, 'unknown', null], [conflict, 'conflict', null],
  ]) {
    const result = await call('get_planting_calendar', { siteId, calendar: 'summer' });
    assert.equal(result.status, 'choose-supported-context');
    assert.deepEqual(result.crops, []);
    assert.deepEqual(result.calendarOptions, []);
    assert.equal(result.context.countryStatus, countryStatus);
    assert.equal(result.context.countryCode, countryCode);
  }
  const result = await call('get_planting_calendar', { siteId: southAfrica, calendar: 'summer', cropKeys: ['tomatoes'] });
  assert.equal(result.context.mode, 'south-african-site');
  assert.equal(result.context.countryCode, 'ZA');
  assert.deepEqual(result.crops[0].sowingMonths, cropByKey('tomatoes').sowMonths.summer);
  assert.doesNotMatch(JSON.stringify(result), /private jurisdiction note|private region note/);
});

test('prices preserve app values, confidence, individual dates and unpriced crop gaps without reading the account', async t => {
  const { call, raw, reads } = await start(t);
  const { crops, currency, unit, status } = await call('get_crop_reference_prices', {
    cropKeys: ['carrots', 'turnip', 'cowpea', 'true-spinach', 'oats'],
  });
  assert.deepEqual({ currency, unit, status }, { currency: 'ZAR', unit: 'kg', status: 'historical-reference' });
  const byKey = new Map(crops.map(c => [c.cropKey, c.referencePrice]));
  for (const key of ['carrots', 'turnip', 'cowpea']) {
    const price = DEFAULT_CROP_PRICES[key];
    assert.deepEqual(byKey.get(key), { ...price, pricedAt: priceDateLabel(price) });
  }
  assert.notEqual(byKey.get('carrots').pricedAt, byKey.get('turnip').pricedAt);
  assert.equal(byKey.get('true-spinach'), null);
  assert.equal(byKey.get('oats'), null);
  const list = await call('get_crop_reference_prices');
  assert.deepEqual(list.crops.map(c => c.cropKey).sort(), Object.keys(DEFAULT_CROP_PRICES).sort());
  assert.equal((await raw('get_crop_reference_prices', { siteId: southAfrica })).isError, true);
  assert.equal((await raw('get_crop_reference_prices', { cropKeys: ['constructor'] })).isError, true);
  assert.equal(priceFor('constructor', {}), null, 'the shared lookup does not report inherited properties as prices');
  assert.deepEqual(reads, []);
});

test('reference tools require the session read scope', async t => {
  const { raw, reads } = await start(t, ['field:records']);
  assert.equal((await raw('get_planting_calendar', reference)).isError, true);
  assert.equal((await raw('get_crop_reference_prices')).isError, true);
  assert.deepEqual(reads, []);
});

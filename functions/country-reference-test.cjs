const { test } = require('node:test');
const assert = require('node:assert/strict');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { connectorTools } = require('./lib/functions/src/connector/tools');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage');
const { COUNTRY_PROFILES } = require('./lib/lib/international/countries/registry');
const { evaluateCountryReadiness, sourceEvidenceState, sourcePublicationText } = require('./lib/lib/international/countries/readiness');
const { bindSiteContext } = require('./lib/lib/international/site-context');
const { PROJECT_TEMPLATES, projectTemplate } = require('./lib/lib/international/projects/templates');

const confirmed = 'site:-0.50000,37.00000';
const stale = 'site:-0.60000,37.00000';
const conflicting = 'site:-0.70000,37.00000';
const unauthorised = 'site:-0.80000,37.00000';
const savedAt = '2026-01-01T12:00:00.000Z';

function place(id, siteId, countryCode = 'KE') {
  const [lat, lon] = siteId.slice(5).split(',').map(Number);
  const row = { id, lat, lon, name: id, savedAt };
  row.siteCountryContext = bindSiteContext({
    version: 1, siteId, countryCode, provenance: 'grower-confirmed', confirmedAt: savedAt,
    jurisdictionReference: 'private jurisdiction note', agriculturalRegionReference: 'private region note',
  }, row);
  return row;
}

async function start(t, scopes = ['field:read']) {
  const context = {
    grantId: 'country-reference-test', profile: { role: 'farmer' }, operator: false,
    grant: { uid: 'synthetic-owner', scopes, siteIds: [confirmed, stale, conflicting] },
  };
  const places = [place('confirmed place', confirmed), place('unshared place', unauthorised),
    { ...place('stale place', stale), updatedAt: Date.parse(savedAt) + 1 },
    place('conflicting place 1', conflicting), place('conflicting place 2', conflicting, 'US')];
  const reads = [];
  const store = new ConnectorStorage({ doc: path => ({ get: async () => {
    reads.push(path);
    assert.match(path, /^user_map_data\/synthetic-owner\/data\/(places|design_canvas)$/);
    return { data: () => path.endsWith('/places') ? { places } : {} };
  } }) });
  store.context = async () => structuredClone(context);
  const server = connectorTools(store, {}, structuredClone(context), 'https://app.example/api/assistant');
  const client = new Client({ name: 'country-reference-test', version: '1' });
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

test('international discovery offers the existing dossiers without assuming a country', async t => {
  const { call, raw, reads, client } = await start(t);
  const tools = (await client.listTools()).tools;
  for (const [workflow, name] of [['international', 'get_country_reference'], ['projects', 'get_project_workflow']]) {
    const tool = tools.find(t => t.name === name);
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.deepEqual(tool._meta.securitySchemes, [{ type: 'oauth2', scopes: ['field:read'] }]);
    const coverage = await call('get_tool_coverage', { workflow, hostTools: [name] });
    assert.equal(coverage.workflows[0].steps.find(step => step.name === name).state, 'scope-and-host-present');
  }
  reads.length = 0;
  const index = await call('get_country_reference');
  assert.equal(index.status, 'choose-country');
  assert.deepEqual(index.countryOptions.map(row => row.code), COUNTRY_PROFILES.map(row => row.code));
  assert.deepEqual(index.evidence, []);
  assert.equal(index.selection.countryCode, null);
  assert.equal((await raw('get_country_reference', { countryCode: 'Europe' })).isError, true);
  const canada = await call('get_country_reference', { countryCode: 'CA' });
  assert.equal(canada.status, 'unsupported-country');
  assert.equal(canada.country, null);
  assert.equal(canada.productionPlanSupported, false);
  assert.equal(canada.southAfricanFallbackAllowed, false);
  assert.ok(canada.evidence.every(row => row.sources.length === 0));
  assert.deepEqual(reads, []);
});

test('the existing dossier owns source claims, permission gaps and evidence date precision', async t => {
  const { call, reads } = await start(t);
  for (const { code } of COUNTRY_PROFILES) {
    const result = await call('get_country_reference', { countryCode: code });
    const app = evaluateCountryReadiness({ countryCode: code }, result.asOf);
    assert.equal(result.status, app.status);
    assert.equal(result.localReviewComplete, app.localReviewComplete);
    assert.equal(result.productionPlanSupported, false);
    assert.deepEqual(result.gaps, app.gaps);
    assert.deepEqual(result.evidence, app.evidence.map(entry => ({
      ...entry, sources: entry.sources.map(source => ({ ...source,
        evidenceState: sourceEvidenceState(source, result.asOf), publicationLabel: sourcePublicationText(source),
      })),
    })));
  }
  const kenya = await call('get_country_reference', { countryCode: 'KE', category: 'agricultural-extension' });
  assert.equal(kenya.evidence.length, 1);
  assert.equal(kenya.evidence[0].category, 'agricultural-extension');
  assert.equal(kenya.evidence[0].sources.find(s => s.id.endsWith('-cabbage')).publicationLabel, '2024-06 (day unknown)');
  const us = await call('get_country_reference', { countryCode: 'US', category: 'plant-legality' });
  assert.equal(us.evidence[0].sources[0].evidenceState, 'undated');
  assert.equal(us.evidence[0].sources[0].publicationLabel, 'Unknown');
  const uk = await call('get_country_reference', { countryCode: 'GB', category: 'agricultural-extension' });
  assert.equal(uk.evidence[0].sources[0].evidenceState, 'missing');
  assert.deepEqual(reads, []);
});

test('saved-site country must be consented and bound to its current place, and private site notes are excluded', async t => {
  const { call, raw, reads } = await start(t);
  assert.equal((await raw('get_country_reference', { siteId: unauthorised })).isError, true);
  assert.equal((await raw('get_country_reference', { siteId: confirmed, countryCode: 'US' })).isError, true);
  assert.deepEqual(reads, []);
  for (const [siteId, countryStatus] of [[stale, 'unknown'], [conflicting, 'conflict']]) {
    const actual = await call('get_country_reference', { siteId });
    assert.equal(actual.status, 'site-country-unconfirmed');
    assert.equal(actual.selection.countryStatus, countryStatus);
    assert.deepEqual(actual.evidence, []);
  }
  const valid = await call('get_country_reference', { siteId: confirmed });
  assert.equal(valid.selection.basis, 'saved-site');
  assert.equal(valid.selection.countryStatus, 'confirmed');
  assert.equal(valid.country.code, 'KE');
  assert.equal(valid.region, null);
  assert.doesNotMatch(JSON.stringify(valid), /private jurisdiction note|private region note|confirmed place/);
});

test('project templates expose only the grower reference and exact evidence requirements', async t => {
  const { call, raw, reads } = await start(t);
  const options = await call('get_project_workflow');
  assert.deepEqual(options.templateOptions.map(row => row.id), PROJECT_TEMPLATES.map(row => row.id));
  assert.equal(options.template, undefined);
  const result = await call('get_project_workflow', { templateId: 'agroforestry' });
  assert.equal(result.status, 'workflow-reference');
  assert.deepEqual(result.template, projectTemplate('agroforestry'));
  assert.equal(result.template.owner, 'grower');
  assert.deepEqual(result.template.indicators.find(row => row.id === 'cohort-survival').requirements,
    { baseline: true, followUp: true, denominator: true, method: true });
  assert.equal((await raw('get_project_workflow', { templateId: 'unpublished' })).isError, true);
  assert.equal((await raw('get_project_workflow', { templateId: 'agroforestry', siteId: confirmed })).isError, true);
  assert.deepEqual(reads, []);
});

test('both international reference tools require the session read scope', async t => {
  const { raw, reads } = await start(t, ['field:records']);
  assert.equal((await raw('get_country_reference', { countryCode: 'KE' })).isError, true);
  assert.equal((await raw('get_project_workflow')).isError, true);
  assert.deepEqual(reads, []);
});

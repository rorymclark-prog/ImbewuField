const assert = require('node:assert/strict');
const { projectTemplate } = require('./lib/lib/international/projects/templates');

module.exports = async function countryFlow({ tool, client, fixture }) {
  const kenya = await tool(client, 'get_country_reference', { countryCode: 'KE', category: 'agricultural-extension' });
  assert.equal(kenya.country.code, 'KE');
  assert.equal(kenya.productionPlanSupported, false);
  assert.equal(kenya.evidence[0].sources.find(row => row.id.endsWith('-cabbage')).publicationLabel, '2024-06 (day unknown)');
  const held = await tool(client, 'get_country_reference', { siteId: fixture.siteA });
  assert.equal(held.status, 'site-country-unconfirmed');
  assert.deepEqual(held.evidence, []);
  await tool(client, 'get_country_reference', { siteId: fixture.siteB }, true);
  await tool(client, 'get_country_reference', { siteId: fixture.siteA, countryCode: 'KE' }, true);

  const workflow = await tool(client, 'get_project_workflow', { templateId: 'agroforestry' });
  assert.equal(workflow.status, 'workflow-reference');
  assert.deepEqual(workflow.template, projectTemplate('agroforestry'));
  await tool(client, 'get_project_workflow', { templateId: 'unpublished' }, true);
};

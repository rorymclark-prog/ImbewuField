import assert from 'node:assert/strict';
import test from 'node:test';
import { CUSTOMER_SCOPES, GARDEN_SCOPES, OPTIONAL_SCOPES, SCOPES, scopes } from '../functions/src/connector/policy.ts';
import { connectorRole, describeScope, roleAllowsScope, roleBundle, roleLabel, roleOffersTool } from '../functions/src/connector/role-tools.ts';
import { fieldGuideFor, workflowGuide } from '../functions/src/connector/workflows.ts';
import { countBand, shownGroups } from '../functions/src/connector/group-privacy.ts';
import { sharedTrainingPhotos } from '../lib/training-photo-sharing.ts';

const own = [...GARDEN_SCOPES, 'field:harvest', 'field:records', 'field:costs', 'field:learning', 'field:ledger', 'field:remove'];
const allowed = (role: unknown) => Object.keys(SCOPES).filter(scope => roleAllowsScope(role, scope)).sort();
const only = (...extra: string[]) => [...own, ...extra].sort();

test('a farmer or student is offered their own gardens and records, and nothing about other people', () => {
  assert.deepEqual(allowed('farmer'), only());
  assert.deepEqual(allowed('student'), only());
});

test('an extension officer keeps their own gardens and gains only the people assigned to them', () => {
  assert.deepEqual(allowed('mentor'), only('field:programme', 'field:cohort', 'field:questionnaires', 'field:assessments', 'field:visit-write', 'field:visit-list', 'field:visit-edit', 'field:visits'));
  assert.equal(roleLabel('mentor'), 'Extension officer');
});

test('an organisation sees its totals but cannot record a visit as an officer or read a funder portfolio', () => {
  assert.deepEqual(allowed('ngo'), only('field:network', 'field:org', 'field:programme', 'field:questionnaires', 'field:assessments', 'field:visits'));
  assert.equal(roleOffersTool('ngo', { name: 'get_funder_report', scope: 'field:org' }), false);
  assert.equal(roleOffersTool('ngo', { name: 'list_funded_organisations', scope: 'field:org' }), false);
  assert.equal(roleOffersTool('ngo', { name: 'get_organization_production', scope: 'field:org' }), true);
});

test('a funder is offered shared reports only: no garden, no record book, and nothing that writes', () => {
  assert.deepEqual(allowed('funder'), ['field:assessments', 'field:evidence', 'field:org', 'field:portfolio', 'field:programme', 'field:read']);
  // field:read covers the garden tools too, so those are refused by name.
  for (const name of ['list_sites', 'get_site', 'get_design', 'list_attachments', 'a_garden_tool_added_later'])
    assert.equal(roleOffersTool('funder', { name, scope: 'field:read' }), false, name);
  for (const name of ['get_profile', 'get_connection', 'get_tool_coverage'])
    assert.equal(roleOffersTool('funder', { name, scope: 'field:read' }), true, name);
});

test('platform owner tools need the separate owner claim whatever the role says', () => {
  const tool = { name: 'set_ai_map_kill_switch', scope: 'field:operator' };
  for (const role of ['farmer', 'mentor', 'ngo', 'funder', 'admin']) {
    assert.equal(roleOffersTool(role, tool), false, role);
    assert.equal(roleOffersTool(role, tool, true), true, role);
  }
});

test('a missing or unknown role is never treated as staff or a funder', () => {
  for (const role of [undefined, null, '', 'supervisor', 'toString', '__proto__', 7]) {
    assert.equal(connectorRole(role), 'farmer');
    assert.deepEqual(allowed(role), only());
  }
});

test('one tap never approves more than the assistant asked for or the role can use', () => {
  for (const role of ['farmer', 'student', 'mentor', 'ngo', 'funder', 'admin']) {
    const bundle = roleBundle(role, CUSTOMER_SCOPES)!;
    assert.ok(bundle.scopes.includes('field:read'), role);
    assert.ok(bundle.scopes.every(scope => roleAllowsScope(role, scope)), role);
    assert.ok(bundle.scopes.every(scope => scope === 'field:read' || OPTIONAL_SCOPES.includes(scope)), role);
    // Money, harvests and account-wide records are ticked one by one.
    for (const scope of ['field:records', 'field:costs', 'field:harvest', 'field:ledger', 'field:remove', 'field:operator']) assert.ok(!bundle.scopes.includes(scope), role + ' ' + scope);
    assert.equal(bundle.gardens, role !== 'funder', role);
    const narrow = roleBundle(role, ['field:read', 'field:programme']);
    assert.ok(!narrow || narrow.scopes.every(scope => ['field:read', 'field:programme'].includes(scope)), role);
  }
  assert.deepEqual(roleBundle('farmer', scopes())!.scopes, GARDEN_SCOPES);
});

test('a request for part of the garden access goes to the garden picker instead of opening every garden', () => {
  assert.equal(roleBundle('farmer', ['field:read', 'field:write']), null);
  const officer = roleBundle('mentor', ['field:read', 'field:write', 'field:visits'])!;
  assert.deepEqual(officer.scopes, ['field:read', 'field:visits']);
  assert.equal(officer.gardens, false);
  assert.doesNotMatch(officer.summary, /gardens/);
});

test('a request that includes platform controls gets no one-tap approval', () => {
  assert.equal(roleBundle('admin', [...CUSTOMER_SCOPES, 'field:operator']), null);
});

test('the approval screen does not tell a funder that the assistant will read gardens', () => {
  assert.doesNotMatch(describeScope('funder', 'field:read'), /site|design|garden/i);
  assert.equal(describeScope('farmer', 'field:read'), SCOPES['field:read']);
});

test('each role is guided only to tasks with a tool it has', () => {
  const tools = [
    { name: 'get_profile', scope: 'field:read' }, { name: 'get_design', scope: 'field:read' },
    { name: 'prepare_programme_report', scope: 'field:programme' }, { name: 'get_portfolio_overview', scope: 'field:portfolio' },
    { name: 'record_field_visit', scope: 'field:visit-write' }, { name: 'get_network_summary', scope: 'field:network' },
  ];
  const tasks = (role: string) => {
    const actions = tools.filter(tool => roleOffersTool(role, tool)).map(tool => ({ ...tool, scopeGranted: true }));
    const guide = workflowGuide('all', actions, undefined, false, 'https://app.example', 'https://app.example', connectorRole(role));
    for (const workflow of guide.workflows!) for (const step of workflow.steps) assert.ok(actions.some(action => action.name === step.name), role + ' ' + step.name);
    return guide.workflows!.map(workflow => workflow.task as string);
  };
  assert.ok(tasks('farmer').includes('design') && !tasks('farmer').some(task => ['funder', 'organisation', 'mentor', 'network', 'record-visit'].includes(task)));
  assert.ok(tasks('mentor').includes('record-visit') && !tasks('mentor').includes('funder'));
  assert.ok(tasks('ngo').includes('network') && !tasks('ngo').includes('record-visit'));
  assert.ok(tasks('funder').includes('funder') && !tasks('funder').some(task => ['design', 'organisation', 'mentor'].includes(task)));
  assert.deepEqual(fieldGuideFor('funder').workflows, ['funder']);
  const refused = workflowGuide('funder', [], undefined, false, 'https://app.example', 'https://app.example', 'farmer');
  assert.deepEqual(refused.workflows, []);
});

test('an organisation with a few sharing growers cannot be worked out from the portfolio total', () => {
  const rows = (...growers: number[]) => growers.map((count, index) => ({ id: 'org-' + index, growers: count }));
  assert.deepEqual([...shownGroups(rows(8, 9))].sort(), ['org-0', 'org-1']);
  // Showing both large rows would leave the two growers as total minus rows.
  assert.deepEqual([...shownGroups(rows(8, 9, 2))], ['org-1']);
  assert.deepEqual([...shownGroups(rows(8, 2))], []);
  // Two small groups together are large enough to stay hidden in the remainder.
  assert.deepEqual([...shownGroups(rows(8, 3, 4))], ['org-0']);
  assert.deepEqual([...shownGroups(rows(8, 0))], ['org-0']);
  assert.equal(countBand(4), null);
  assert.deepEqual(countBand(5), { lower: 5, upper: 9 });
});

test('a paper register or an unapproved training photo is never shared, even if it was marked shared', () => {
  const photos = [{ kind: 'register', shared: true }, { kind: 'group', shared: false }, { kind: 'group' }, { kind: 'group', shared: true }];
  assert.deepEqual(sharedTrainingPhotos(photos), [photos[3]]);
});

test('every permission is offered to at least one role, so a new one cannot be silently hidden from everyone', () => {
  const roles = ['farmer', 'student', 'mentor', 'ngo', 'funder', 'admin'];
  assert.deepEqual(CUSTOMER_SCOPES.filter(scope => !roles.some(role => roleAllowsScope(role, scope))), []);
});

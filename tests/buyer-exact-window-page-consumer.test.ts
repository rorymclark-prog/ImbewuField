import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import ts from 'typescript';
import { bindSiteContext, createSiteCountryContext } from '../lib/international/site-context.ts';
import { resolvePlanningSupport } from '../lib/international/planning-policy.ts';
import { buildGreenHorizonLettuceTarget, buildGreenHorizonPlanningDraft, buildGreenHorizonWeeklyPracticeDraft } from '../lib/green-horizon-demo.ts';
import { buildRivierUitsigPlanningDraft } from '../lib/rivier-uitsig-demo.ts';
import { RIVIER_UITSIG_SITE_ID } from '../lib/rivier-uitsig-layout.ts';

import { createProvisionalCycleContext } from '../lib/international/provisional-profile.ts';
import { weeklyAcceptedCycles } from '../lib/international/grower-weekly-production.ts';
import { provisionalCalendarFixture } from './provisional-calendar-fixture.ts';

// Execute actual route JSX availability and prop expressions without importing
// the page's hooks/browser. Boundary components are markers, not mounted editors
// or live actor/source authority. Other suites exercise those real consumers.
const source = readFileSync(new URL('../app/facilitator/crops/page.tsx', import.meta.url), 'utf8');
const page = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let ownSection: ts.Expression | undefined;
let productionOverview: ts.Expression | undefined;
let rivierPracticeDeclaration: ts.VariableStatement | undefined;
let rivierProductionOverview: ts.Expression | undefined;
const weeklyDeclarations = new Map<string, ts.VariableStatement>();
const targetNodes: ts.JsxSelfClosingElement[] = [];
const ownReferences: ts.JsxExpression[] = [];
function visit(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'growerPlanningPanel') ownSection = node.initializer;
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'greenHorizonProduction') productionOverview = node.initializer;
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'rivierUitsigProduction') rivierProductionOverview = node.initializer;
  if (ts.isVariableStatement(node)) {
    const name = node.declarationList.declarations[0]?.name;
    if (name && ts.isIdentifier(name) && ['checkedGrowerCycleContext', 'weeklyTargets', 'weeklyProduction'].includes(name.text)) {
      weeklyDeclarations.set(name.text, node);
    }
    if (name && ts.isIdentifier(name) && name.text === 'rivierUitsigPractice') rivierPracticeDeclaration = node;
  }
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(page) === 'HarvestTargetsPanel') targetNodes.push(node);
  if (ts.isJsxExpression(node) && node.expression && ts.isIdentifier(node.expression) && node.expression.text === 'growerPlanningPanel') ownReferences.push(node);
  ts.forEachChild(node, visit);
}
visit(page); assert.ok(ownSection, 'Actual route own-planning section must be inspectable');
assert.ok(rivierPracticeDeclaration, 'Actual Rivier Uitsig practice binding must be inspectable');
function explicitOwn(node: ts.JsxSelfClosingElement) {
  return node.attributes.properties.some(attribute => ts.isJsxAttribute(attribute) && attribute.name.getText(page) === 'basis'
    && attribute.initializer && ts.isStringLiteral(attribute.initializer) && attribute.initializer.text === 'own-records');
}
const ownNode = targetNodes.find(explicitOwn), legacyNode = targetNodes.find(node => !explicitOwn(node));
assert.ok(ownNode); assert.ok(legacyNode);
assert.ok(ownSection.pos <= ownNode.pos && ownNode.end <= ownSection.end, 'Own-records editor belongs to the actual shared section');
function contains(outer: ts.Node, inner: ts.Node) { return outer.pos <= inner.pos && inner.end <= outer.end; }
function hasCatalogueFlag(node: ts.Node): boolean {
  let found = false;
  function inspect(child: ts.Node) { if (ts.isIdentifier(child) && child.text === 'allowCataloguePlanning') found = true; ts.forEachChild(child, inspect); }
  inspect(node); return found;
}
let legacyAvailability: ts.Expression | undefined, legacyCountry: ts.ConditionalExpression | undefined;
for (let node: ts.Node | undefined = legacyNode.parent; node; node = node.parent) {
  if (!legacyAvailability && ts.isJsxExpression(node) && node.expression) legacyAvailability = node.expression;
  if (ts.isConditionalExpression(node) && hasCatalogueFlag(node.condition)) { legacyCountry = node; break; }
}
assert.ok(legacyAvailability, 'Actual lower-editor availability expression must remain');
assert.ok(legacyCountry, 'Lower catalogue editor must remain inside a country-support branch');
const legacyExpression = `(${legacyCountry.condition.getText(page)}) ? (${contains(legacyCountry.whenTrue, legacyNode) ? legacyAvailability.getText(page) : 'null'})
  : (${contains(legacyCountry.whenFalse, legacyNode) ? legacyAvailability.getText(page) : 'null'})`;
// The shared section now also mounts the provisional preview. Keep it as a
// boundary here; its actual UI/source lifecycle has its own mounted tests.
const names = ['SavedGrowerRows', 'HarvestTargetsPanel', 'ProvisionalCropPreview', 'GrowerPlanningPanel', 'GrowerAutoPlanPanel', 'GrowerNurseryReviewPanel', 'SavedGrowerNurseryReviewPanel', 'GreenHorizonProductionPlan', 'GrowerWeeklyProduction'];
const boundaries = Object.fromEntries(names.map(name => [name, function Boundary() { return null; }]));
function compile(expression: string, declarations = ''): (input: Record<string, unknown>) => unknown {
  const compiled = ts.transpileModule(`function view(){${declarations} return (${expression});}`, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, jsx: ts.JsxEmit.React,
  } }).outputText;
  return Function('React', 'boundaries', `const {${names.join(',')}}=boundaries;return input=>{with(input){${compiled};return view();}}`)(React, boundaries);
}
const rivierPracticeBinding = rivierPracticeDeclaration.getText(page);
const renderOwn = compile(ownSection.getText(page), rivierPracticeBinding), renderLegacy = compile(`<>{${legacyExpression}}</>`);
function elements(value: unknown): React.ReactElement<Record<string, unknown>>[] {
  if (!React.isValidElement<Record<string, unknown>>(value)) return [];
  const children = value.props.children;
  return [value, ...(Array.isArray(children) ? children.flatMap(elements) : elements(children))];
}
function target(value: unknown) { return elements(value).find(element => element.type === boundaries.HarvestTargetsPanel); }
const siteId = 'site:0.00000,0.00000';
function support(country?: string) {
  const place = { id: 'fictional-place', name: 'Engineering fixture', lat: 0, lon: 0, savedAt: '2026-11-01T12:00:00.000Z' };
  if (!country) return resolvePlanningSupport({ places: [place], siteId });
  const confirmation = createSiteCountryContext({ siteId, countryCode: country, confirmed: true }, '2026-11-02T12:00:00.000Z'); assert.ok(confirmation);
  const context = bindSiteContext(confirmation, place); assert.ok(context);
  return resolvePlanningSupport({ places: [{ ...place, siteCountryContext: context }], siteId });
}
function input(allowCataloguePlanning: boolean) {
  const targets = Object.freeze([{ marker: 'complete-current-target-row' }]), beds = Object.freeze([{ marker: 'current-bed-row' }]), plantings = Object.freeze([{ marker: 'current-planting-row' }]);
  const saveContext = Object.freeze({ marker: 'current-save-context' });
  const saved: unknown[][] = [];
  const saveHarvestTargets = (...args: unknown[]) => { saved.push(args); };
  const source = Object.freeze({ marker: 'current-checked-source' });
  const onReview = () => { throw Error('Consumer mount must not review automatically'); };
  // The saved records and weekly view receive the checked source context.
  const checkedGrowerCycleContext = Object.freeze({ marker: 'current-cycle-context' });
  const exportSavedGrowerRecord = () => { throw Error('Consumer mount must not export automatically'); };
  // The actual page's preview revision now includes climate changes. Supply
  // that state boundary too, so extracting its JSX still exercises the buyer
  // editor rather than failing on an unrelated missing lexical binding.
  const climateState = { revision: 7 };
  return { mounted: true, allowCataloguePlanning, productionSiteId: siteId, growerScope: { kind: 'mapped-site', siteId }, growerScopeKey: 'current-scope-key',
    planningScopeKey: 'current-catalogue-key', markedPlantings: [], plan: { harvestTargets: targets, growerPlanningProfiles: [], plantings },
    selectedGrowerSource: null, beds, plantings, pattern: 'mild-frost', harvestSaveContext: saveContext, saveHarvestTargets,
    checkedGrowerCycleContext, weeklyProduction: null, setReviewedAvailability() {},
    canvasSite: null, design: null, designBeds: [], saveGrowerProfiles() {},
    growerActorIsCurrent: () => true, siteCountry: { status: 'unknown', context: null, siteId, placeIds: ['fictional-place'] }, planningSupport: { fingerprint: 'fixture-policy' },
    saveProvisionalProfile() { throw Error('Consumer mount must not save automatically'); },
    growerWorkflow: { source, sourceIssue: null, checking: false, contextRevision: 4, onReview, onRefresh() {}, onAccept() {},
      onCheckPreviewSource() { throw Error('Consumer mount must not read preview source automatically'); }, acceptance: { status: 'idle' }, savedNurseryReview: null },
    placeName: 'Engineering source', designTitle: 'Engineering design', growerSample: false, growerOwner: 'fixture-owner',
    getSampleWorkspace: () => null, buildGreenHorizonLettuceTarget, buildGreenHorizonPlanningDraft, buildGreenHorizonWeeklyPracticeDraft,
    buildRivierUitsigPlanningDraft, RIVIER_UITSIG_SITE_ID,
    countryPlaces: [{ id: 'fictional-place', name: 'Engineering fixture' }],
    siteClimate: null, hasSiteCoords: false, siteLat: 0, siteSurvey: null, saved,
    exportSavedGrowerRecord,
    get provisionalClimateRevision() { return climateState.revision; },
    setProvisionalClimateRevision(update: (value: number) => number) { climateState.revision = update(climateState.revision); } };
}

for (const country of ['ZA', 'US', undefined]) test(`${country ?? 'unconfirmed'} mapped country can reach the own-records editor and automatic own-estimate planner together`, () => {
  const policy = support(country); assert.equal(policy.allowCataloguePlanning, country === 'ZA');
  const fixture = { ...input(policy.allowCataloguePlanning), siteCountry: policy.siteCountry }, tree = renderOwn(fixture), editor = target(tree); assert.ok(editor);
  assert.equal(editor.props.basis, 'own-records'); assert.equal(editor.props.siteId, siteId);
  assert.ok(elements(tree).some(element => element.type === boundaries.GrowerAutoPlanPanel)); assert.equal(fixture.saved.length, 0);
  const preview = elements(tree).find(element => element.type === boundaries.ProvisionalCropPreview); assert.ok(preview);
  assert.equal(preview.props.scope, fixture.growerScope); assert.equal(preview.props.actorIsCurrent, fixture.growerActorIsCurrent);
  assert.equal(preview.props.countryCode, policy.siteCountry.status === 'confirmed' ? country : null);
  assert.equal(preview.props.sourceName, 'Engineering fixture', 'use current scope-matched places, not the older cover-name state');
  assert.equal(preview.props.onSaveProfile, fixture.saveProvisionalProfile);
  assert.equal(preview.props.onCheckSource, fixture.growerWorkflow.onCheckPreviewSource);
  assert.equal(preview.props.profiles, fixture.plan.growerPlanningProfiles);
});

test('provisional place labels use only this mapped scope or the selected unmapped design', () => {
  const fixture = input(false);
  const preview = (changes: Record<string, unknown>) => elements(renderOwn({ ...fixture, ...changes }))
    .find(element => element.type === boundaries.ProvisionalCropPreview)!;
  assert.equal(preview({ countryPlaces: [
    { id: 'another-place', name: 'Wrong garden' }, { id: 'fictional-place', name: 'Right garden' },
  ], placeName: 'Old cover label' }).props.sourceName, 'Right garden');
  assert.equal(preview({ countryPlaces: [{ id: 'another-place', name: 'Wrong garden' }] }).props.sourceName, '');
  assert.equal(preview({ siteCountry: { ...fixture.siteCountry, placeIds: ['fictional-place', 'alias'] },
    countryPlaces: [{ id: 'fictional-place', name: ' ' }, { id: 'alias', name: '' }] }).props.sourceName, '');
  assert.equal(preview({ growerScope: { kind: 'unmapped-workspace', workspaceId: 'design:fixture' },
    design: { title: 'Selected workspace' }, placeName: 'Old mapped label' }).props.sourceName, 'Selected workspace');
});

test('the actual preview mount forwards climate revision changes without reviewing or saving the buyer plan', () => {
  const fixture = input(false), before = JSON.stringify(fixture.plan);
  const preview = () => elements(renderOwn(fixture)).find(element => element.type === boundaries.ProvisionalCropPreview)!;
  const initial = preview(); assert.ok(initial);
  assert.equal(fixture.provisionalClimateRevision, 7, 'mounting must not invoke the change callback');
  assert.equal(initial.props.contextRevision, '4:fixture-policy:7');
  assert.equal(typeof initial.props.onClimateChanged, 'function');
  (initial.props.onClimateChanged as () => void)();
  assert.equal(fixture.provisionalClimateRevision, 8);
  assert.equal(preview().props.contextRevision, '4:fixture-policy:8', 'the next actual mount must receive the changed climate revision');
  assert.equal(JSON.stringify(fixture.plan), before); assert.equal(fixture.saved.length, 0);
});

test('absent site, absent grower scope and unmapped workspace cannot acquire the saved buyer editor', () => {
  for (const allowed of [false, true]) for (const change of [
    { productionSiteId: null }, { productionSiteId: '' }, { growerScope: null }, { growerScope: { kind: 'unmapped-workspace', workspaceId: 'reference-only' } },
  ]) assert.equal(target(renderOwn({ ...input(allowed), ...change })), undefined);
});

test('mapped target entry stays reachable before bed measurements are supplied, without starting source reads or reviews', () => {
  const fixture = { ...input(true), beds: [], selectedGrowerSource: null, designBeds: [] };
  const editor = target(renderOwn(fixture)); assert.ok(editor); assert.deepEqual(editor.props.beds, []); assert.equal(fixture.saved.length, 0);
});

test('the actual own-records mount retains its exact key, full rows, save context and request-bound callbacks', () => {
  const fixture = input(true), tree = renderOwn(fixture), editor = target(tree); assert.ok(editor);
  assert.equal(editor.key, `own-targets:${siteId}:${fixture.growerScopeKey}`);
  assert.equal(editor.props.targets, fixture.plan.harvestTargets); assert.equal(editor.props.beds, fixture.beds); assert.equal(editor.props.plantings, fixture.plantings);
  assert.equal(editor.props.pattern, fixture.pattern); assert.deepEqual(editor.props.climate, {});
  assert.equal(editor.props.saveContext, fixture.harvestSaveContext); assert.equal(editor.props.onTargets, fixture.saveHarvestTargets); assert.equal(editor.props.onSaveTargets, fixture.saveHarvestTargets);
  assert.equal(typeof editor.props.onAccept, 'function');
  const before = JSON.stringify(fixture.plan);
  (editor.props.onAccept as () => void)(); assert.equal(JSON.stringify(fixture.plan), before); assert.equal(fixture.saved.length, 0);
  const auto = elements(tree).find(element => element.type === boundaries.GrowerAutoPlanPanel); assert.ok(auto);
  assert.equal(auto.props.source, fixture.growerWorkflow.source); assert.equal(auto.props.onReview, fixture.growerWorkflow.onReview);
  const history = elements(tree).find(element => element.type === boundaries.SavedGrowerRows); assert.ok(history);
  assert.equal(history.props.wholeBookRows, fixture.plan.plantings);
  assert.equal(history.props.context, fixture.checkedGrowerCycleContext);
  assert.equal(history.props.onExport, fixture.exportSavedGrowerRecord);
});

test('only the active Green Horizon workspace at its mapped site receives the practice inputs', () => {
  const practiceSiteId = buildGreenHorizonLettuceTarget().siteId;
  const draftFor = (workspace: string | null, productionSiteId: string) => elements(renderOwn({
    ...input(false), getSampleWorkspace: () => workspace, productionSiteId,
  })).find(element => element.type === boundaries.GrowerAutoPlanPanel)?.props;
  assert.deepEqual(draftFor('green-horizon', practiceSiteId)?.practiceDraft, buildGreenHorizonPlanningDraft());
  assert.deepEqual(draftFor('green-horizon', practiceSiteId)?.weeklyPracticeDraft, buildGreenHorizonWeeklyPracticeDraft());
  for (const props of [draftFor('green-horizon', siteId), draftFor('ubhejane', practiceSiteId), draftFor(null, practiceSiteId)]) {
    assert.equal(props?.practiceDraft, undefined);
    assert.equal(props?.weeklyPracticeDraft, undefined);
  }
});

test('the filled production overview uses the active Green Horizon mapped plan only', () => {
  assert.ok(productionOverview);
  const render = compile(productionOverview.getText(page));
  const fixture = input(false);
  const selected = { ...fixture, productionSiteId: buildGreenHorizonLettuceTarget().siteId, getSampleWorkspace: () => 'green-horizon' };
  const overview = elements(render(selected)).find(element => element.type === boundaries.GreenHorizonProductionPlan);
  assert.ok(overview);
  assert.equal(overview.props.plan, fixture.plan);
  assert.equal(overview.props.beds, fixture.beds);
  assert.equal(overview.props.siteId, selected.productionSiteId);
  assert.deepEqual(overview.props.fulfilmentSave, { context: fixture.harvestSaveContext, onSave: fixture.saveHarvestTargets });
  assert.equal(overview.props.rivierPractice, undefined);
  assert.equal(render({ ...selected, getSampleWorkspace: () => null }), null);
  assert.equal(render({ ...selected, getSampleWorkspace: () => 'ubhejane' }), null);
  assert.equal(render({ ...selected, getSampleWorkspace: () => 'rivier-uitsig' }), null);
  assert.equal(render({ ...selected, productionSiteId: siteId }), null);
});

test('Rivier Uitsig opens the filled overview and both draft cycles only at its own mapped sample site', () => {
  assert.ok(rivierProductionOverview);
  const render = compile(rivierProductionOverview.getText(page), rivierPracticeBinding);
  const fixture = input(false);
  const selected = {
    ...fixture, productionSiteId: RIVIER_UITSIG_SITE_ID, growerSample: true,
    getSampleWorkspace: () => 'rivier-uitsig',
  };
  assert.deepEqual(elements(render({ ...selected, mounted: false })), [], 'session-only practice content waits for hydration');
  const overview = elements(render(selected)).find(element => element.type === boundaries.GreenHorizonProductionPlan);
  assert.ok(overview);
  assert.equal(overview.props.plan, fixture.plan);
  assert.equal(overview.props.beds, fixture.beds);
  assert.equal(overview.props.siteId, RIVIER_UITSIG_SITE_ID);
  assert.deepEqual(overview.props.rivierPractice, buildRivierUitsigPlanningDraft());
  assert.equal(overview.props.fulfilmentSave, undefined);
  const panel = (args: Record<string, unknown>) => elements(renderOwn(args))
    .find(element => element.type === boundaries.GrowerAutoPlanPanel)?.props;
  const practice = panel(selected);
  assert.equal(practice?.rivierPractice, true);
  assert.equal(practice?.weeklyPracticeDraft, undefined);
  assert.deepEqual(practice?.practiceDraft, buildRivierUitsigPlanningDraft());
  assert.equal(fixture.saved.length, 0);
  for (const other of [
    { ...selected, getSampleWorkspace: () => null, growerSample: false },
    { ...selected, getSampleWorkspace: () => 'ubhejane' },
    { ...selected, getSampleWorkspace: () => 'green-horizon' },
    { ...selected, productionSiteId: siteId },
    { ...selected, productionSiteId: buildGreenHorizonLettuceTarget().siteId },
  ]) {
    assert.equal(render(other), null);
    assert.equal(panel(other)?.practiceDraft, undefined);
  }
});

test('the Rivier Uitsig practice anchor never enables a modelled-climate request', () => {
  const preview = (workspace: string | null) => elements(renderOwn({
    ...input(false), productionSiteId: RIVIER_UITSIG_SITE_ID, hasSiteCoords: true, siteLat: 0.5, siteLon: 0.5,
    getSampleWorkspace: () => workspace,
  })).find(element => element.type === boundaries.ProvisionalCropPreview)?.props;
  assert.equal(preview('rivier-uitsig')?.sitePoint, null);
  assert.deepEqual(preview(null)?.sitePoint, { latitude: 0.5, longitude: 0.5 });
});

test('an absent current plan passes empty target rows rather than borrowing another source', () => {
  const editor = target(renderOwn({ ...input(false), plan: null })); assert.ok(editor); assert.deepEqual(editor.props.targets, []);
});

test('the separate legacy catalogue editor keeps its actual supported-country and growing-space guards', () => {
  for (const country of ['ZA', 'US', undefined]) {
    const policy = support(country), fixture = input(policy.allowCataloguePlanning), editor = target(renderLegacy(fixture));
    assert.equal(!!editor, country === 'ZA');
    if (editor) { assert.equal(editor.props.basis, undefined); assert.equal(editor.props.saveContext, fixture.harvestSaveContext); }
  }
  assert.equal(target(renderLegacy({ ...input(true), productionSiteId: null })), undefined);
  assert.equal(target(renderLegacy({ ...input(true), beds: [] })), undefined);
});

test('the shared own-planning section remains referenced on both actual country-support branches', () => {
  const paths = ownReferences.map(reference => {
    for (let node: ts.Node | undefined = reference.parent; node; node = node.parent) {
      if (ts.isConditionalExpression(node) && hasCatalogueFlag(node.condition)) {
        const gate = node;
        const evaluate = Function('allowCataloguePlanning', `return (${gate.condition.getText(page)});`);
        const condition = (allowed: boolean): boolean => {
          const result: unknown = evaluate(allowed);
          assert.equal(typeof result, 'boolean', 'Actual country-support condition must evaluate to a boolean');
          if (typeof result !== 'boolean') assert.fail('Country-support branch returned a non-boolean result');
          return result;
        };
        return (allowed: boolean) => condition(allowed) ? contains(gate.whenTrue, reference) : contains(gate.whenFalse, reference);
      }
    }
    assert.fail('Actual shared-section use must retain its country-support route branch');
  });
  for (const country of ['ZA', 'US', undefined]) {
    const allowed = support(country).allowCataloguePlanning;
    assert.ok(paths.some(path => path(allowed)), 'Both catalogue-supported and held-country routes retain the own-estimate section');
  }
});

test('the weekly saved-design view keeps a current provisional cycle and holds a stale one', async () => {
  const { row, source, context } = await provisionalCalendarFixture();
  const productionSiteId = 'design:private-calendar-fixture';
  const route = compile(`(() => {
    ${['checkedGrowerCycleContext', 'weeklyTargets', 'weeklyProduction'].map(name => {
      const declaration = weeklyDeclarations.get(name);
      assert.ok(declaration, `Actual weekly route declaration missing: ${name}`);
      return declaration.getText(page);
    }).join('\n')}
    return weeklyProduction;
  })()`);
  const growerConditions = { countryCode: 'US', agriculturalRegionReference: 'Great Lakes States',
    policyFingerprint: 'private-calendar-policy', knownPlantingRestriction: null };
  const args = { growerSample: false, growerScope: source.scope, productionSiteId,
    selectedGrowerSource: { ...source, resourceSiteId: productionSiteId },
    growerConditions, createProvisionalCycleContext, weeklyAcceptedCycles, reviewedAvailability: null,
    beds: source.beds, plan: { plantings: [row], harvestTargets: [{ siteId: productionSiteId }] },
    harvestSaveContext: { current: 'fixture' }, saveHarvestTargets: () => false };
  const current = elements(route(args))[0];
  assert.ok(current);
  assert.equal(current.props.siteId, context.scope.siteId);
  assert.equal(current.props.targetSiteId, productionSiteId);
  assert.deepEqual(current.props.fulfilmentSave, { context: args.harvestSaveContext, onSave: args.saveHarvestTargets });
  assert.deepEqual((current.props.cycles as ReturnType<typeof weeklyAcceptedCycles>).map(cycle => ({
    siteId: cycle.siteId, plantingId: cycle.plantingId, firstHarvestDate: cycle.schedule.firstHarvestDate,
  })), [{ siteId: productionSiteId, plantingId: row.id, firstHarvestDate: '2028-02-09' }]);
  assert.deepEqual(elements(route({ ...args, growerConditions: { ...growerConditions,
    policyFingerprint: 'changed-policy' } }))[0]?.props.cycles, []);
});

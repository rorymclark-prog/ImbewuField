import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { assessGrowerPlanning, type GrowerInput, type GrowerPlanningProfile } from '../lib/international/grower-planning.ts';
import { buildProvisionalCropPreviewHtml, buildProvisionalCycleEvidence } from '../lib/international/provisional-crop-export.ts';
import type { ProvisionalFieldCandidate } from '../lib/international/provisional-crop-planning.ts';
import { createProvisionalCycleContext, createSavedProvisionalProfile, readSavedProvisionalProfile } from '../lib/international/provisional-profile.ts';
import { wisconsinTomatoFirstHarvestCandidates, type WisconsinTomatoFirstHarvestUse } from '../lib/international/providers/wisconsin-tomato-first-harvest.ts';
import { provisionalCalendarFixture } from './provisional-calendar-fixture.ts';

test('public cycle evidence includes the archived transplant start and field-clear dates', async () => {
  const { evidence } = await provisionalCalendarFixture();
  const text = evidence.lines.join('\n');
  assert.match(text, /Nursery start \(UTC\): 2028-02-01/);
  assert.match(text, /picking ends before 2028-02-11; field clear: 2028-02-11; next field entry 2028-02-12 \(UTC\)/);
  assert.doesNotMatch(text, /private-calendar/);
});

test('public evidence names the Wisconsin endpoint and qualifies only first-harvest dates drawn from it', async () => {
  const { source, saved } = await provisionalCalendarFixture();
  const original = readSavedProvisionalProfile(saved);
  assert.ok(original);
  const recordedAt = '2026-11-19T12:00:00.000Z';
  const own = <T, U extends string>(value: T, unit: U): GrowerInput<T, U> => ({
    state: 'provided', value, unit, provenance: { kind: 'grower-estimate', recordedAt },
  });
  const context = { ...original.request.context, agriculturalRegionReference: 'Wisconsin',
    wisconsinTomatoFirstHarvest: { version: 1, purpose: 'outdoor-fresh-market-transplant', basis: 'lower-bound' } satisfies WisconsinTomatoFirstHarvestUse };
  const review = createProvisionalCycleContext(source, { countryCode: 'US', agriculturalRegionReference: 'Wisconsin',
    policyFingerprint: 'synthetic-evidence-policy', knownPlantingRestriction: null }, recordedAt);
  assert.ok(review);
  const bed = source.beds[0];
  const qualifier = 'Conditional estimate from the 1997 Wisconsin outdoor fresh-market tomato guide.';
  for (const edited of [false, true]) {
    const request = { ...original.request, cropKey: 'tomatoes', context, recordedAt, asOf: '2026-11-19',
      candidates: wisconsinTomatoFirstHarvestCandidates(context, 'tomatoes', recordedAt),
      overrides: { ...original.request.overrides, establishment: own('transplant' as const, 'method'), fieldOccupancyDays: own(90, 'days'),
        fieldEntryToFirstHarvestDays: edited ? own(3, 'days') : undefined } };
    const profile = createSavedProvisionalProfile(request, 'synthetic-wisconsin', recordedAt, source, bed.id, bed.label);
    assert.ok(profile);
    const assessment = assessGrowerPlanning({ profile, scope: context.scope, measuredAreaM2: request.measuredAreaM2,
      fieldEntryDate: request.fieldEntryDate, countAreaBinding: { bedId: bed.id }, provisionalContext: review });
    assert.equal(assessment.status, 'ready');
    const evidence = buildProvisionalCycleEvidence(assessment.snapshot);
    assert.ok(evidence);
    const text = evidence.lines.join('\n');
    assert.match(text, /Field entry to first harvest \(days\) default planning value: lower-bound\./);
    assert.equal(text.split(qualifier).length - 1, edited ? 0 : 1);
  }
});

test('reopened estimates distinguish missing, zero, and derived weight and keep uncertainty visible', async () => {
  const fixture = await provisionalCalendarFixture();
  const { source, saved } = fixture;
  const original = readSavedProvisionalProfile(saved);
  assert.ok(original);
  const bed = source.beds[0];
  const profiles = [undefined, 0, 0.1].map((weight, i) => {
    const request = { ...original.request, candidates: [], overrides: weight === undefined ? {} : {
      yieldKgPerM2: { state: 'provided', value: weight, unit: 'kg/m2/cycle',
        provenance: { kind: 'grower-estimate', recordedAt: original.request.recordedAt } },
    } } satisfies typeof original.request;
    const profile = createSavedProvisionalProfile(request, `synthetic-saved-${i}`, original.origin.savedAt, source, bed.id, bed.label);
    assert.ok(profile);
    return profile;
  });
  const text = await renderSavedProfiles(fixture, profiles);
  assert.match(text, /Saved estimate: Unknown \(missing-inputs\); harvest weight Unknown \(missing-inputs\)/);
  assert.match(text, /harvest weight 0 kg \(ready\)/);
  assert.match(text, /harvest weight 1\.2 kg \(ready\)/);
  assert.match(text, /Uncertainties: entry-window-unknown, establishment-unknown/);
});

test('a basis-only conflict discloses each admitted choice in saved readback, HTML and adopted evidence', async () => {
  const fixture = await provisionalCalendarFixture();
  const { source, saved, context } = fixture;
  const original = readSavedProvisionalProfile(saved);
  assert.ok(original);
  const bed = source.beds[0];
  const option = (basis: 'lower-bound' | 'upper-bound'): ProvisionalFieldCandidate => ({
    id: `synthetic-${basis}`, field: 'nurseryDays', cropKey: 'cabbage', tier: 'grower-estimate',
    geography: { kind: 'country', countryCode: 'US' }, temporalScope: { kind: 'recurring-season' },
    establishment: 'transplant', waterRegime: 'any', reportedRange: [7, 7], planningValueBasis: basis, assumptions: [],
    input: { state: 'provided', value: 7, unit: 'days', provenance: { kind: 'grower-estimate', recordedAt: original.request.recordedAt } },
  });
  const request = { ...original.request, candidates: [...original.request.candidates,
    option('lower-bound'), option('upper-bound'), { ...option('lower-bound'), id: 'rejected', cropKey: 'tomatoes', planningValueBasis: 'reported-point' as const }] };
  const profile = createSavedProvisionalProfile(request, 'synthetic-basis-conflict', original.origin.savedAt, source, bed.id, bed.label);
  assert.ok(profile);
  const reopened = readSavedProvisionalProfile(profile);
  assert.ok(reopened?.result.fields.nurseryDays.defaultConflict);
  assert.equal(reopened.result.fingerprint, profile.provisionalOrigin?.previewFingerprint);
  const printable = buildProvisionalCropPreviewHtml(request, { bedLabel: bed.label, sample: true });
  assert.ok(printable);
  const assessment = assessGrowerPlanning({ profile, scope: context.scope, measuredAreaM2: request.measuredAreaM2,
    fieldEntryDate: request.fieldEntryDate, countAreaBinding: { bedId: bed.id }, provisionalContext: context.provisionalContext });
  assert.equal(assessment.status, 'ready');
  const publicEvidence = buildProvisionalCycleEvidence(assessment.snapshot);
  assert.ok(publicEvidence);
  const savedText = await renderSavedProfiles(fixture, [profile]);
  for (const text of [savedText, printable.html, publicEvidence.lines.join('\n')]) {
    assert.match(text, /7 days; reported range 7–7; planning value basis: lower-bound/);
    assert.match(text, /7 days; reported range 7–7; planning value basis: upper-bound/);
    assert.doesNotMatch(text, /planning value basis: reported-point/);
    assert.match(text, /conflicting defaults/i);
  }
});

async function renderSavedProfiles({ source, context }: Awaited<ReturnType<typeof provisionalCalendarFixture>>,
  profiles: readonly GrowerPlanningProfile[]) {
  const hooks = registerHooks({ load(url, ctx, next) {
    if (url.endsWith('/lib/api-client-auth.ts')) return { shortCircuit: true, format: 'module', source: 'export async function paidApiHeaders(){return {};}' };
    if (!/\/components\/crops\/(ProvisionalCropPreview|EcccObservationPanel|DwdKlObservationPanel)\.tsx$/.test(url)) return next(url, ctx);
    return { shortCircuit: true, format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText };
  } });
  try {
    const { default: Panel } = await import('../components/crops/ProvisionalCropPreview.tsx');
    const html = renderToStaticMarkup(React.createElement(Panel, { ownerKey: 'synthetic-owner', scope: context.scope,
      source, countryCode: 'US', agriculturalRegionReference: 'Great Lakes States', contextRevision: 1, checking: false,
      actorIsCurrent: () => true, onRefresh: async () => {}, onCheckSource: async () => null, profiles }));
    return html.replace(/<[^>]+>/g, '');
  } finally {
    hooks.deregister();
  }
}

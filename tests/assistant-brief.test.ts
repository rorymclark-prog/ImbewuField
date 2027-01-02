import {test} from 'node:test';
import assert from 'node:assert/strict';
import {budgetSummary, personalSpending, siteReport} from '../lib/assistant-brief.ts';
import {connectorToolError, scopes, consentScopes, CUSTOMER_SCOPES, OPTIONAL_SCOPES} from '../functions/src/connector/policy.ts';
import {readFileSync} from 'node:fs';

test('a host requesting every permission still needs the owner to select new account-wide access',()=>{
  const base=consentScopes(CUSTOMER_SCOPES);
  assert(base.includes('field:read'));
  for(const scope of OPTIONAL_SCOPES) {
    assert(!base.includes(scope));
    assert.deepEqual(consentScopes(['field:read',scope],[scope]),['field:read',scope]);
    assert.throws(()=>consentScopes(['field:read'],[scope]));
  }
  assert.throws(()=>consentScopes(CUSTOMER_SCOPES,['field:operator']));
  assert.throws(()=>consentScopes(CUSTOMER_SCOPES,'field:create'));
});
test('a standard connection offers full garden work while narrow clients and unselected permissions stay narrow',()=>{
  const garden=['field:read','field:create','field:write','field:design','field:survey'];
  assert.deepEqual(scopes(),garden);
  assert.deepEqual(scopes([]),garden);
  assert.deepEqual(scopes(['field:read']),['field:read']);
  assert.deepEqual(consentScopes(CUSTOMER_SCOPES),['field:read']);
  assert.deepEqual(consentScopes(scopes(),garden.slice(1)),garden);
  assert.throws(()=>consentScopes(scopes(),['field:costs']));
  assert.throws(()=>consentScopes(scopes(['field:read']),['field:survey']));
});
test('draft budgets use exact cents and cannot silently turn incomplete cost records into a total',()=>{
  const sample=[{item:'Box',quantity:3,unitCents:29}];
  const budget=budgetSummary(sample,70);
  assert.equal(budget.totalCents,87);
  assert.equal(budget.remainingCents,-17);
  assert.equal(budgetSummary(sample).remainingCents,null);
  for(const unitCents of [-1,0.5,NaN,Number.MAX_SAFE_INTEGER]) assert.throws(()=>budgetSummary([{...sample[0],unitCents}]));
  const from='2025-01-01T00:00:00Z',to='2025-02-01T00:00:00Z';
  const row={amount:0.29,profile_id:'me',spent_at:'2025-01-01T02:00:00+02:00',category:'other'};
  const total=personalSpending([row,{...row,amount:0.01}],'me',from,to);
  assert.equal(total.totalCents,30);
  for(const patch of [{amount:0.001},{currency:'USD'},{amount:null},{spent_at:'bad'},{profile_id:'another'}])
    assert.throws(()=>personalSpending([{...row,...patch}],'me',from,to));
});
test('site reports separate missing evidence, existing features and proposals',()=>{
  const early=siteReport('Demo',undefined,undefined,undefined);
  assert.equal(early.design,null);
  assert.equal(early.surveyPresent,false);
  assert.equal(early.checks.length,3);
  const design={items:[{status:'proposed'},{status:'existing'},{}]};
  const report=siteReport('Demo','Keep the gate',{goals:['food'],waterSource:['river']},design);
  assert.deepEqual(report.design,{recorded:1,proposed:1,unspecified:1});
  assert.equal(report.status,'draft');
});
test('a new tool without an audit entry and a skill instruction cannot silently disappear from the workflow',()=>{
  const read=(name:string)=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const code=['tools','copilot','design','survey','field-review','planning-reference','country-reference','training-cohort','questionnaire-summary','device-share','site-atlas','watershed-lesson','record-field-visit','manage-field-visit','visit-lookup','network-summary','farm-report'].map(part=>read('functions/src/connector/'+part+'.ts')).join('\n');
  const names=[...code.matchAll(/(?:\btool|registerTool|\bchange)\(\s*'([a-z_]+)'/g)].map(m=>m[1]);
  // The shared-copy readers register through a wrapper. Check every kind, including the original two.
  for(const [,name] of code.matchAll(/\breader\('([a-z_]+)'/g)) names.push(name);
  for(const name of ['get_shared_crop_plan','get_shared_journal','get_shared_handover','get_shared_forecast'])
    assert(names.includes(name),name);
  // The authoring wrapper binds a site, a permission and a checked preview.
  for(const match of code.matchAll(/\bedit\(\s*tool,\s*store,\s*(?:publish\s*\?\s*'([a-z_]+)'\s*:\s*)?'([a-z_]+)'/g)) {
    if(match[1]) names.push(match[1]);
    names.push(match[2]);
  }
  assert(names.includes('reshape_proposed_features'));
  assert(names.includes('create_design') && names.includes('record_harvest') && names.includes('submit_site_survey'));
  assert(names.includes('create_site') && names.includes('get_profile'));
  const audit=read('docs/ASSISTANT-TOOL-AUDIT.md');
  const skill=read('plugins/imbewu-field/skills/field-work/SKILL.md');
  for(const name of names) {
    assert(audit.includes('`'+name+'`'),name+' needs an audit entry');
    assert(skill.includes('`'+name+'`'),name+' needs usage instructions');
  }
});

test('connector errors give recovery instructions the action can follow', () => {
  const unavailable = new Error('Private backend failure');
  assert.deepEqual(connectorToolError(unavailable, false, false), {
    status: 503,
    error: 'ImbewuField could not complete this read. Try it again shortly.',
  });
  assert.deepEqual(connectorToolError(unavailable, true, true), {
    status: 503,
    error: 'ImbewuField could not confirm this change. Check its current state before retrying with the same retry key.',
  });
  assert.deepEqual(connectorToolError(null, true, false), {
    status: 503,
    error: 'ImbewuField could not confirm this change. Check its current state before retrying.',
  });
  assert.deepEqual(connectorToolError(Object.assign(new Error('Reconnect ImbewuField'), { status: 401 }), false, false), {
    status: 401,
    error: 'Reconnect ImbewuField',
  });
});

test('site note previews validate the current place before offering a save', () => {
  const tools = readFileSync(new URL('../functions/src/connector/tools.ts', import.meta.url), 'utf8');
  const start = tools.indexOf("tool('update_site_notes'");
  const end = tools.indexOf("tool('update_feature'", start);
  assert(start >= 0 && end > start);
  const handler = tools.slice(start, end);
  const freshness = handler.indexOf('!== a.expectedUpdatedAt');
  const preview = handler.indexOf("if (!a.apply) return { status: 'preview'");
  assert(freshness >= 0 && preview > freshness);
  assert(handler.indexOf('tx.set(', preview) > preview);
  assert.match(handler, /store\.db\.runTransaction\(update\)/);
});

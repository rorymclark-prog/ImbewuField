const assert = require('node:assert/strict');
const { test } = require('node:test');
const { z } = require('zod');
const { registerCopilot } = require('./lib/functions/src/connector/copilot');
const { hash } = require('./lib/functions/src/connector/policy');
const { programmeReport } = require('./lib/functions/src/connector/programme-report');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage');

const asOf = '2026-03-05';
const organizationId = 'synthetic-ngo';
const sponsor = 'synthetic-funder';
const emptyOrg = 'empty-ngo';
const withdrawnOrg = 'withdrawn-ngo';
const orgGrant = org => 'grants/' + sponsor + '_' + org;
const programmePath = 'programme_evidence/' + organizationId;
const sitesPath = org => 'production_sites/' + org + '/sites';

function fixture() {
  const grant = {uid:'synthetic-viewer',orgId:sponsor,clientId:'fixture',
    scopes:['field:org','field:programme'],expiresAt:Date.now()+60_000};
  const context = {grant,grantId:'fixture-grant',profile:{role:'funder',org_id:sponsor},operator:false};
  const tokenPath = 'assistant_grants/' + hash(context.grantId);
  const production = {code:'public-site',name:'PRIVATE_SITE',observedOn:'2026-02-01',vegetableM2:12,
    stapleM2:30,boundaryM2:500,evidence:'PRIVATE_PRODUCTION_EVIDENCE',published:true,updatedAt:'2026-02-01T10:00:00Z'};
  const session = {date:'2026-03-04',presentCount:2,published:true,ownerId:'PRIVATE_OWNER',
    attendance:[{id:'PRIVATE_PARTICIPANT'}]};
  const milestone = {id:'public',project:'Water and training',title:'=Published <indicator>',unit:'sessions',
    due:'2026-03-01',published:true,baseline:null,target:null,
    observations:[{date:'2026-03-06',actual:9,evidence:'PRIVATE_OBSERVATION'}]};
  const docs = new Map(Object.entries({
    [tokenPath]: grant,
    ['profiles/'+grant.uid]: context.profile,
    [orgGrant(organizationId)]: {funder_org_id:sponsor,ngo_org_id:organizationId},
    [orgGrant(emptyOrg)]: {funder_org_id:sponsor,ngo_org_id:emptyOrg},
    [orgGrant(withdrawnOrg)]: {funder_org_id:sponsor,ngo_org_id:withdrawnOrg},
    ['organization_controls/'+withdrawnOrg]: {funderAccess:false},
    [sitesPath(organizationId)+'/public-site']: production,
    [sitesPath(organizationId)+'/hidden-site']: {published:false},
    [sitesPath(withdrawnOrg)+'/public-site']: production,
    [programmePath+'/sessions/public']: session,
    [programmePath+'/sessions/private']: {published:false},
    [programmePath+'/milestones/public']: milestone,
    [programmePath+'/milestones/private']: {published:false},
  }));
  const reads = [];
  function snapshot(path, fields) {
    const data = docs.get(path);
    return {
      id:path.split('/').at(-1), exists:data !== undefined,
      data:() => data && fields ? Object.fromEntries(fields.map(field => [field, data[field]])) : data,
    };
  }
  function doc(path) {
    return {get:async () => snapshot(path),collection:name => collection(path+'/'+name)};
  }
  function collection(path, filters=[], fields, max=Infinity) {
    return {
      doc:id => doc(path+'/'+id),
      where(field, operator, value) {
        assert.equal(operator, '==');
        return collection(path, [...filters, [field,value]], fields, max);
      },
      select:(...selected) => collection(path, filters, selected, max),
      limit:count => collection(path, filters, fields, count),
      async get() {
        reads.push({path,filters,fields});
        const prefix = path+'/';
        const rows = [...docs.entries()].filter(([name,data]) => name.startsWith(prefix)
          && !name.slice(prefix.length).includes('/') && filters.every(([field,value]) => data[field] === value));
        const selected = rows.slice(0,max).map(([name]) => snapshot(name,fields));
        return {size:selected.length,docs:selected};
      },
    };
  }
  const store = new ConnectorStorage({doc,collection,async runTransaction(run, options) {
    assert.equal(options.readOnly, true);
    return run({
      get:ref => ref.get(),
      getAll:(...refs) => Promise.all(refs.filter(ref => ref.get).map(ref => ref.get())),
    });
  }});
  let funder;
  registerCopilot((name, description, scope, shape, write, run) => {
    if (name !== 'get_funder_report') return;
    assert.equal(scope, 'field:org');
    assert.equal(write, false);
    const schema = z.object(shape).strict();
    funder = async (args = {}) => run(schema.parse(args), context);
  }, store, {}, 'https://app.example');
  return {
    reads, funder, docs, tokenPath, context,
    programme:async (args = {}) => programmeReport(store,context,{organizationId,asOf,...args}),
  };
}

test('a focused funder draft projects only already published measures and marks unobserved areas unknown', async () => {
  const {funder,reads} = fixture();
  const legacy = await funder();
  assert.equal(legacy.programmes[0].organizationId, organizationId);
  assert.equal(legacy.programmes[0].summary.combinedM2, 42);
  assert.equal('sections' in legacy, false);
  assert.equal('evidence' in legacy, false);
  const area = await funder({sections:['production-area']});
  assert.deepEqual(area.programmes.map(row => row.summary), [
    {vegetableM2:12,stapleM2:30,combinedM2:42,hectares:0.0042},
    {vegetableM2:null,stapleM2:null,combinedM2:null,hectares:null},
  ]);
  assert.match(area.programmes[1].gaps[0], /No published site observations/);
  assert.doesNotMatch(JSON.stringify(area), /PRIVATE_|synthetic-ngo|withdrawn-ngo|firstObserved|lastObserved/);
  assert.equal(reads.some(read => read.path === sitesPath(withdrawnOrg)), false);
  assert.deepEqual(reads.find(read => read.path === sitesPath(organizationId)).filters, [['published',true]]);
  const coverage = await funder({sections:['observation-coverage']});
  assert.deepEqual(coverage.programmes.map(row => row.summary), [
    {sites:1,firstObserved:'2026-02-01',lastObserved:'2026-02-01'}, {sites:0,firstObserved:null,lastObserved:null},
  ]);
  const {html, status} = await funder({format:'html',sections:['observation-coverage']});
  assert.equal(status,'draft');
  assert.match(html,/Coverage of the full programme is unknown/);
  assert.match(html,/Published sites counted/);
  assert.match(html,/No published site observations/);
  assert.doesNotMatch(html,/PRIVATE_|synthetic-ngo|withdrawn-ngo|Combined production area|0\.0042/);
});

test('programme section selection avoids unrequested records and keeps dated evidence gaps in exports', async () => {
  const {programme,reads} = fixture();
  const training = await programme({sections:['training']});
  assert.deepEqual(training.training, {sessions:1,attendances:2,uniqueParticipants:null});
  assert.equal('indicators' in training, false);
  assert.match(training.evidence.training.gaps[0], /unique participant counts/);
  assert.deepEqual(reads.map(read => read.path), [programmePath+'/sessions']);
  assert.deepEqual(reads[0].filters, [['published',true]]);
  assert.equal(reads[0].fields.includes('attendance'), false);
  reads.length = 0;
  const indicators = await programme({sections:['indicators']});
  assert.equal('training' in indicators, false);
  assert.deepEqual(reads.map(read => read.path), [programmePath+'/milestones']);
  assert.equal(indicators.indicators.length, 1);
  assert.equal(indicators.indicators[0].actual, null);
  assert.match(indicators.evidence.indicators.gaps.join(' '), /through the selected date/);
  assert.match(indicators.evidence.indicators.gaps.join(' '), /No current target/);
  assert.doesNotMatch(JSON.stringify([training,indicators]), /PRIVATE_|2026-03-06/);
  const {html, status} = await programme({format:'html',sections:['indicators']});
  assert.equal(status,'draft');
  assert.match(html,/Private draft/);
  assert.match(html,/Published &lt;indicator&gt;/);
  assert.match(html,/recorded observation through the selected date/);
  assert.doesNotMatch(html,/training-heading|<indicator>|2026-03-06|PRIVATE_/);
  const {csv} = await programme({format:'csv',sections:['indicators']});
  assert.match(csv,/"'=Published <indicator>"/);
  assert.match(csv,/"indicators","Data gap"/);
  assert.doesNotMatch(csv,/Training scope|2026-03-06|PRIVATE_/);
  const legacy = await programme();
  assert.deepEqual(legacy.training,training.training);
  assert.deepEqual(legacy.indicators,indicators.indicators);
  assert.equal('evidence' in legacy,false);
});

test('custom sections cannot select private evidence or bypass current report grants', async () => {
  const {funder,programme,docs,tokenPath,reads} = fixture();
  for (const sections of [[], ['private'], ['production-area','production-area']]) {
    await assert.rejects(funder({sections}), z.ZodError);
  }
  for (const sections of [[], ['private'], ['training','training']]) {
    await assert.rejects(programme({sections}), {status:400});
  }
  await assert.rejects(programme({sections:['training'],organizationId:withdrawnOrg}), {status:403});
  docs.delete(orgGrant(organizationId));
  await assert.rejects(programme({sections:['training']}), {status:403});
  assert.equal(reads.length,0);
  const remaining = await funder({sections:['observation-coverage']});
  assert.deepEqual(remaining.programmes.map(row => row.summary.sites), [0]);
  docs.set(tokenPath,{...docs.get(tokenPath),revoked:true});
  await assert.rejects(funder({sections:['observation-coverage']}), {status:403});
  await assert.rejects(programme({sections:['training']}), {status:403});
});

test('a reporting window counts returning people once even when they trained before the window', async () => {
  const {context,docs,programme} = fixture();
  context.profile.role = 'ngo';
  context.profile.org_id = context.grant.orgId = organizationId;
  docs.delete(programmePath+'/sessions/private');
  docs.delete(programmePath+'/milestones/private');
  const session = docs.get(programmePath+'/sessions/public');
  session.attendance = [{id:'PRIVATE_ONE',present:true},{id:'PRIVATE_TWO',present:true}];
  for (const date of ['2026-02-28','2026-03-01','2026-03-05','2026-03-06']) {
    docs.set(programmePath+'/sessions/'+date, {...session,date,presentCount:1,
      attendance:[{id:date==='2026-03-06'?'PRIVATE_THREE':'PRIVATE_ONE',present:true}]});
  }
  const opts = {from:'2026-03-01',sections:['training']};
  const report = await programme(opts);
  assert.equal(report.from,opts.from);
  assert.deepEqual(report.training,{sessions:3,attendances:4,uniqueParticipants:2});
  assert.deepEqual((await programme({...opts,from:asOf})).training,{sessions:1,attendances:1,uniqueParticipants:1});
  assert.deepEqual((await programme({sections:['training']})).training,{sessions:4,attendances:5,uniqueParticipants:2});
  assert.equal((await programme({...opts,publishedOnly:true})).training.uniqueParticipants,null);
  assert.doesNotMatch(JSON.stringify(report),/PRIVATE_|indicators/);
});

test('published drafts flag old observations and distinguish a measured zero from missing evidence',async()=>{
  const {docs,programme,reads} = fixture();
  const milestone = docs.get(programmePath+'/milestones/public');
  milestone.observations.push({date:'2026-02-28',actual:7});
  const opts = {from:'2026-03-01'};
  const result = await programme(opts);
  assert.equal(result.indicators[0].observationPeriod,'Before period');
  assert.equal(result.indicators[0].actual,7);
  assert.equal(result.training.uniqueParticipants,null);
  assert.ok(reads.every(r=>!r.fields.includes('attendance')));
  assert.match(result.evidence.indicators.gaps.join(' '),/predates/);
  const html = await programme({...opts,format:'html'});
  const csv = await programme({...opts,format:'csv'});
  for (const body of [html.html,csv.csv]) {
    for (const value of [opts.from,asOf,'Before period','2026-02-28']) assert.ok(body.includes(value));
    assert.doesNotMatch(body,/PRIVATE_|2026-03-06/);
  }
  assert.equal((await programme({from:'2026-01-01',asOf:'2026-01-31'})).indicators[0].observationPeriod,'No observation');
  milestone.observations.push({date:opts.from,actual:0});
  const fresh = await programme(opts);
  assert.equal(fresh.indicators[0].observationPeriod,'In period');
  assert.equal(fresh.indicators[0].actual,0);
  assert.doesNotMatch(fresh.evidence.indicators.gaps.join(' '),/predates/);
});

test('invalid periods cannot fall back to a cumulative report',async()=>{
  const {programme,reads} = fixture();
  for (const from of ['2026-02-29','2026-03-06','']) await assert.rejects(programme({from}));
  assert.deepEqual(reads,[]);
});

function trendFixture(role) {
  const built = fixture();
  const {context,docs} = built;
  const milestone = docs.get(programmePath+'/milestones/public');
  Object.assign(milestone, {target:20, method:'Count signed <session> sheets', owner:'PRIVATE_OWNER', observations:[
    {date:'2026-03-06',actual:9,evidence:'PRIVATE_OBSERVATION'},
    {date:'2026-02-10',actual:0,evidence:'PRIVATE_OBSERVATION'},
    {date:'2025-12-31',actual:7,evidence:'PRIVATE_OBSERVATION'},
  ]});
  docs.set(programmePath+'/milestones/private', {...milestone,id:'private',title:'INTERNAL_INDICATOR',published:false,
    method:undefined, observations:[]});
  if (role !== 'funder') {
    context.profile.role = role;
    context.profile.org_id = context.grant.orgId = organizationId;
    docs.set('org_permissions/'+context.grant.uid, {analyse:true});
  }
  return built;
}
const trendRequest = {sections:['indicators'],trend:'month'};

test('a funder sees the dated readings of published indicators only, with missing months marked', async () => {
  const {programme,reads} = trendFixture('funder');
  for (const publishedOnly of [true,false]) {
    const report = await programme({...trendRequest,publishedOnly});
    assert.equal(report.scope,'Published evidence');
    assert.equal(report.trendPeriod,'month');
    assert.equal(report.indicators.length,1);
    const [indicator] = report.indicators;
    assert.deepEqual([indicator.unit,indicator.target,indicator.method],['sessions',20,'Count signed <session> sheets']);
    assert.deepEqual(indicator.trend.map(({period,missing,partial,readings}) => [period,missing,partial,readings]), [
      ['2025-12',false,false,[{date:'2025-12-31',actual:7}]],
      ['2026-01',true,false,[]],
      ['2026-02',false,false,[{date:'2026-02-10',actual:0}]],
      ['2026-03',true,true,[]],
    ]);
    assert.match(report.evidence.indicators.gaps.join(' '),/no reading for 1 of 1/);
    assert.match(report.basis,/not zero and nothing was estimated/);
    assert.doesNotMatch(JSON.stringify(report),/PRIVATE_|INTERNAL_|2026-03-06/);
  }
  assert.ok(reads.every(read => read.filters.some(([field,value]) => field==='published' && value===true)));
});

test('organisation staff and mentors see internal indicator trends until they ask for the published view', async () => {
  for (const role of ['ngo','mentor']) {
    const {programme} = trendFixture(role);
    const report = await programme(trendRequest);
    assert.equal(report.scope,'Internal evidence');
    const internal = report.indicators.find(row => row.title==='INTERNAL_INDICATOR');
    assert.equal(internal.method,null);
    assert.deepEqual(internal.trend,[]);
    assert.match(report.evidence.indicators.gaps.join(' '),/No recorded method for 1 of 2/);
    assert.doesNotMatch(JSON.stringify(report),/PRIVATE_|2026-03-06/);
    const published = await programme({...trendRequest,publishedOnly:true});
    assert.deepEqual(published, await trendFixture('funder').programme(trendRequest));
  }
});

test('a trend cannot be read by farmers, students, unpermitted mentors or an unshared funder', async () => {
  for (const role of ['farmer','student','mentor']) {
    const {programme,docs,context,reads} = trendFixture(role);
    if (role==='mentor') docs.set('org_permissions/'+context.grant.uid,{analyse:false,training:false});
    await assert.rejects(programme(trendRequest),{status:403});
    assert.deepEqual(reads,[]);
  }
  const {programme,docs} = trendFixture('funder');
  await assert.rejects(programme({...trendRequest,organizationId:withdrawnOrg}),{status:403});
  docs.delete(orgGrant(organizationId));
  await assert.rejects(programme(trendRequest),{status:403});
});

test('trend exports name the method and missing periods, and standard reports stay unchanged', async () => {
  const {programme,reads} = trendFixture('funder');
  const {csv} = await programme({...trendRequest,format:'csv'});
  assert.match(csv,/"2026-01","2026-01-01","2026-01-31","Missing","",""/);
  assert.match(csv,/"2026-02","2026-02-01","2026-02-28","Recorded","2026-02-10","0"/);
  assert.match(csv,/"Missing \(part period\)"/);
  const {html} = await programme({...trendRequest,format:'html'});
  assert.match(html,/Count signed &lt;session&gt; sheets/);
  assert.match(html,/<th scope="row">2026-01<\/th><td colspan="2">Missing<\/td>/);
  for (const body of [csv,html]) assert.doesNotMatch(body,/PRIVATE_|INTERNAL_|2026-03-06/);
  reads.length = 0;
  const standard = await programme({sections:['indicators']});
  assert.equal('trendPeriod' in standard,false);
  assert.equal('trend' in standard.indicators[0] || 'method' in standard.indicators[0],false);
  assert.equal(reads[0].fields.includes('method'),false);
  await assert.rejects(programme({sections:['training'],trend:'month'}),{status:400});
  await assert.rejects(programme({trend:'week'}),{status:400});
});

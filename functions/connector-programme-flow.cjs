const assert = require('node:assert/strict');
const { trainingTotals, milestoneAt } = require('./lib/lib/programme-totals');

module.exports = async function programmeFlow({ seed, oauth, connect, tool, db }) {
  const org = 'programme-test', sponsor = 'sponsor-test';
  const root = db.collection('programme_evidence').doc(org);
  const grant = db.doc('grants/'+sponsor+'_'+org);
  const controls = db.doc('organization_controls/'+org);
  const mentorPermission = db.doc('org_permissions/programme-mentor');
  const clients = [];
  const session = { date:'2026-02-01',presentCount:1,
    attendance:[{id:'secret_one',name:'secret_name',present:true}],published:true,ownerId:'programme-mentor'};
  const otherSession = {...session,date:'2026-03-01',published:false,ownerId:'other'};
  const target = {id:'public',project:'Example project <field> & learning',title:'=Example',unit:'sessions',due:'2026-02-15',owner:'secret_owner',method:'Count sessions held',
    observations:[{date:'2026-02-02',actual:1,evidence:'secret_one'},{date:'2026-04-04',actual:4,evidence:'secret_two'}],
    published:true,baseline:null,target:3};
  async function login(role, scope='field:programme') {
    const actor = await seed('programme-'+role+(scope==='field:org'?'-limited':''), role, role==='funder'?sponsor:org);
    const client = await connect(await oauth(actor,'field:read '+scope,[],[scope]));
    clients.push(client);
    return client;
  }
  await Promise.all([
    grant.set({funder_org_id:sponsor,ngo_org_id:org}), controls.set({funderAccess:true}),
    mentorPermission.set({training:true,analyse:false}),
    root.collection('sessions').doc('public').set(session), root.collection('sessions').doc('other').set(otherSession),
    root.collection('milestones').doc('public').set(target),
    root.collection('milestones').doc('private').set({...target,id:'private',title:'Internal only',published:false}),
  ]);
  const asOf='2026-03-05';
  const run = (c,args={},denied=false)=>tool(c,'prepare_programme_report',{organizationId:org,asOf,...args},denied);
  try {
    const manager = await login('ngo'), mentor = await login('mentor'), funder = await login('funder');
    await run(await login('farmer'),{},true);
    await run(await login('ngo','field:org'),{},true);
    await run(manager,{organizationId:'outside'},true);
    const internal = await run(manager);
    assert.deepEqual(internal.training,trainingTotals([session,otherSession],asOf));
    assert.equal(internal.indicators.length,2);
    assert.equal(internal.indicators[0].status,milestoneAt(target,asOf).status);
    assert.equal(internal.indicators[0].actual,1);
    assert.doesNotMatch(JSON.stringify(internal),/secret_/);
    assert.equal((await run(mentor)).training.sessions,1);
    const trend = {sections:['indicators'],trend:'month'};
    const internalTrend = await run(manager,trend);
    assert.equal(internalTrend.indicators.length,2);
    const sharedTrend = await run(funder,trend);
    assert.deepEqual(sharedTrend,await run(manager,{...trend,publishedOnly:true}));
    assert.equal(sharedTrend.indicators.length,1);
    assert.equal(sharedTrend.indicators[0].method,'Count sessions held');
    assert.deepEqual(sharedTrend.indicators[0].trend.map(p=>[p.period,p.missing,p.readings]),
      [['2026-02',false,[{date:'2026-02-02',actual:1}]],['2026-03',true,[]]]);
    assert.doesNotMatch(JSON.stringify([internalTrend,sharedTrend]),/secret_|2026-04-04/);
    assert.doesNotMatch(JSON.stringify(sharedTrend),/Internal only/);
    const window = {from:'2026-03-01'};
    const during = await run(manager,window);
    assert.deepEqual(during.training,trainingTotals([otherSession],asOf));
    assert.equal(during.from,window.from);
    assert.equal(during.indicators[0].observationPeriod,'Before period');
    assert.equal((await run(mentor,window)).training.sessions,0);
    const shared = await run(funder,window);
    assert.deepEqual(shared,await run(manager,{...window,publishedOnly:true}));
    assert.deepEqual(shared.training,trainingTotals([],asOf,false));
    assert.doesNotMatch(JSON.stringify(shared),/secret_|Internal only|programme-mentor|2026-04-04/);
    const periodHtml = await run(funder,{...window,format:'html'});
    assert.match(periodHtml.html,/Before period/);
    assert.match(periodHtml.html,/No session records in scope during this period/);
    const periodCsv = await run(manager,{...window,format:'csv'});
    assert.match(periodCsv.csv,/"Internal evidence","2026-03-01","2026-03-05"/);
    await run(manager,{from:'2026-03-06'},true);
    await mentorPermission.set({training:false,analyse:false});
    await run(mentor,{},true);
    const published = await run(funder);
    assert.deepEqual(published,await run(manager,{publishedOnly:true}));
    assert.deepEqual(published.training,trainingTotals([session],asOf,false));
    assert.equal(published.indicators.length,1);
    assert.equal((await run(funder,{asOf:'2026-01-31'})).indicators[0].actual,null);
    const file = await run(funder,{format:'csv',publishedOnly:false});
    assert.match(file.csv,/"'=Example"/);
    assert.doesNotMatch(JSON.stringify([file,published]),/secret_|Internal only|programme-mentor/);
    const html = await run(funder,{format:'html',publishedOnly:false});
    const internalHtml = await run(manager,{format:'html'});
    assert.deepEqual({ status:html.status, filename:html.filename, mimeType:html.mimeType }, {
      status:'draft', filename:'programme-evidence-2026-03-05.html', mimeType:'text/html;charset=utf-8',
    });
    assert.match(html.html,/^<!doctype html>/);
    assert.match(html.html,/<h1>Programme evidence<\/h1>/);
    assert.match(html.html,/@media print/);
    assert.match(html.html,/ImbewuField · Private draft/);
    assert.match(html.html,/Published evidence · Through <time datetime="2026-03-05">2026-03-05<\/time>/);
    assert.match(html.html,/Example project &lt;field&gt; &amp; learning/);
    assert.match(html.html,/<dt>Recorded value<\/dt><dd>1 <small>session<\/small><\/dd>/);
    assert.match(html.html,/<dt>Progress towards target<\/dt><dd>33[,.]3%<\/dd>/,'a repeating ratio stays readable in the narrow card while the data export retains precision');
    assert.match(html.html,/<dt>Unique participants<\/dt><dd>Not included in this view<\/dd>/);
    assert.match(html.html,/<dt>Baseline<\/dt><dd>Unknown<\/dd>/);
    assert.doesNotMatch(html.html,/secret_|Internal only|programme-mentor|sponsor-test|2026-04-04|<field>/);
    assert.match(internalHtml.html,/Internal evidence/);
    assert.match(internalHtml.html,/<dt>Sessions recorded<\/dt><dd>2<\/dd>/);
    assert.match(internalHtml.html,/<dt>Unique participants<\/dt><dd>1<\/dd>/);
    assert.match(internalHtml.html,/Internal only/);
    assert.doesNotMatch(internalHtml.html,/secret_|programme-mentor|<field>/);
    assert.equal(html.html,(await run(manager,{format:'html',publishedOnly:true})).html);
    const earlierHtml = await run(funder,{format:'html',asOf:'2026-01-31'});
    assert.match(earlierHtml.html,/<dt>Recorded value<\/dt><dd>Unknown<\/dd>/);
    // A returning participant attended before the window. Their new attendance
    // must count even though the cumulative headcount didn't increase.
    await root.collection('sessions').doc('return').set({...session,date:asOf});
    await root.collection('milestones').doc('public').set({...target,project:'Fictional field school',
      title:'Water management workshops'});
    await root.collection('milestones').doc('followup').set({...target,id:'followup',
      project:'Fictional field school',title:'Gardens with a follow-up visit',unit:'gardens',
      observations:[{date:asOf,actual:0}],due:'2026-03-31'});
    const repeat = await run(manager,window);
    assert.deepEqual(repeat.training,{sessions:2,attendances:2,uniqueParticipants:1});
    const updated = await run(funder,window);
    assert.deepEqual(updated.training,{sessions:1,attendances:1,uniqueParticipants:null});
    assert.equal(updated.indicators.find(m=>m.unit==='gardens').observationPeriod,'In period');
    const example = await run(funder,{...window,format:'html'});
    assert.match(example.html,/Before period/);
    assert.match(example.html,/In period/);
    assert.match(example.html,/0 <small>gardens<\/small>/);
    assert.doesNotMatch(example.html,/Internal only|secret_|programme-mentor|sponsor-test/);
    if (process.env.CONNECTOR_PREVIEW_DIR && process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      const fs = require('node:fs');
      const path = require('node:path');
      fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'programme-window.html'),periodHtml.html);
      fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'programme-example.html'),example.html);
      fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'programme-window.csv'),periodCsv.csv);
      fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'programme-published.html'),html.html);
      fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'programme-internal.html'),internalHtml.html);
    }
    await controls.set({funderAccess:false});
    await run(funder,window,true);
    await run(funder,{},true);
    await run(funder,{format:'html'},true);
    await controls.set({funderAccess:true});
    await grant.delete();
    await run(funder,{},true);
    await run(funder,{format:'html'},true);
  } finally { await Promise.all(clients.map(client=>client.close())); }
};

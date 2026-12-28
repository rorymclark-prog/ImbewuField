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
  const target = {id:'public',project:'Example project',title:'=Example',unit:'sessions',due:'2026-02-15',owner:'secret_owner',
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
    await controls.set({funderAccess:false});
    await run(funder,{},true);
    await controls.set({funderAccess:true});
    await grant.delete();
    await run(funder,{},true);
  } finally { await Promise.all(clients.map(client=>client.close())); }
};

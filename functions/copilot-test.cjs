const {test} = require('node:test');
const assert = require('node:assert/strict');
const {InMemoryTransport} = require('@modelcontextprotocol/sdk/inMemory.js');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {connectorTools} = require('./lib/functions/src/connector/tools');
const {ConnectorStorage} = require('./lib/functions/src/connector/storage');
const {assertSite,hash,SCOPES} = require('./lib/functions/src/connector/policy');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const oldSite = 'site:-30.00000,30.00000';
const day='2025-01-02T08:30:00+02:00';
const windowInput={from:'2025-01-01T00:00:00Z',through:'2025-01-31T23:59:59Z'};
const draft={name:'Fixture',goals:'Improve access',keep:'Existing path',pin:{lat:-31,lon:30}};
const expense={item:'Packaging',amountCents:1250,category:'other',spentAt:day};
const scopeList = Object.keys(SCOPES).filter(s=>s!=='field:operator');
async function start(t,scopes=scopeList,role='farmer') {
  const grant={uid:'owner',scopes,orgId:'group',siteIds:[oldSite],revoked:false,expiresAt:Date.now()+100000};
  const ctx={grantId:'g',grant,profile:{role,org_id:'group'},operator:false};
  const docs = new Map([
    ['profiles/owner',ctx.profile],['assistant_grants/'+hash('g'),grant],
    ['user_map_data/owner/data/places',{places:[{id:'one',name:'Existing',lat:-30,lon:30}],deleted:{old:1}}],
    ['user_map_data/owner/data/design_canvas',{designCanvasJson:JSON.stringify({[oldSite]:{siteId:oldSite,items:[{defId:'bed',status:'proposed'}]}})}],
    ['user_map_data/owner/data/surveys',{surveys:{[oldSite]:{goals:['food'],waterSource:['river'],roofMainM2:0}}}],
  ]);
  let serial=0;
  const snapshot = key => ({id:key.split('/').pop(),data:()=>docs.get(key),exists:docs.has(key)});
  const ref = key => ({key, get:async()=>snapshot(key),collection:k=>collection(key+'/'+k)});
  function collection(k,filters=[],limit=Infinity) {
    return {doc:(id='auto'+(++serial))=>ref(k+'/'+id),
      where:(field,op,value)=>{assert.equal(op,'==');return collection(k,[...filters,[field,value]],limit);},
      limit:n=>collection(k,filters,n),
      get:async()=>{const found=[...docs.keys()].filter(id=>id.startsWith(k+'/')&&!id.slice(k.length+1).includes('/')&&filters.every(([f,v])=>docs.get(id)[f]===v)).slice(0,limit).map(snapshot);return {size:found.length,docs:found};}};
  }
  const store=new ConnectorStorage({doc:ref,collection,runTransaction:async run=>{
    const writes=[];
    const result=await run({get:async r=>{assert.equal(writes.length,0);return snapshot(r.key);},
      create:(r,value)=>{assert(!docs.has(r.key));writes.push([r.key,value]);},
      set:(r,value,opts)=>writes.push([r.key,opts?.merge?{...docs.get(r.key),...value}:value])});
    for (const [k,v] of writes) docs.set(k,v);
    return result;
  }});
  store.context=async()=>structuredClone(ctx);
  const server=connectorTools(store,{},structuredClone(ctx),'https://app.example/api/assistant');
  const client=new Client({name:'acceptance-test',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  await server.connect(b);
  await client.connect(a);
  t.after(async()=>{await client.close();await server.close();});
  const raw=(name,args={})=>client.callTool({name,arguments:args});
  const call=async(name,args)=>{const r=await raw(name,args);assert(!r.isError,r.content?.[0]?.text);return r.structuredContent;};
  const denied=async(name,args)=>assert.equal((await raw(name,args)).isError,true,name);
  return {docs,call,denied,client,ctx,store};
}

test('discovery advertises the right scope, keeps operators hidden and cannot grant write by argument',async t=>{
  const {client,denied,call,docs}=await start(t,['field:read']);
  const list=(await client.listTools()).tools;
  for(const tool of list) {
    assert(!tool._meta.securitySchemes.some(x=>x.scopes.includes('field:operator')));
    assert.equal(tool.annotations.readOnlyHint,!['update_site_notes','update_feature','prepare_upload','finish_upload','prepare_photo_registration','create_site','record_expense'].includes(tool.name),tool.name);
  }
  const before=structuredClone(docs);
  const initial=await call('prepare_new_site',{name:'Garden',goals:'A market garden'});
  assert.equal(initial.previewId,null);
  await denied('prepare_new_site',{...draft,apply:true});
  await denied('prepare_new_site',{...draft,pin:{lat:-100,lon:0}});
  const {previewId}=await call('prepare_new_site',draft);
  await denied('create_site',{...draft,apply:true,retryKey:'approved-1',previewId});
  for (const action of ['get_spending_summary','get_sales_summary','get_harvest_summary']) await denied(action,windowInput);
  await denied('get_my_learning');
  await denied('get_funder_report');
  await denied('inspect_site_photo',{url:'https://remote.example/photo.jpg'});
  assert.deepEqual(docs,before);
});

test('one approved pin creates one named place, preserves tombstones and never selects itself or mutates a design',async t=>{
  const {docs,call,denied}=await start(t);
  const before=structuredClone(docs);
  const {previewId}=await call('prepare_new_site',draft);
  const approval={...draft,apply:true,previewId,retryKey:'approved-2'};
  await denied('create_site',{...approval,goals:'different'});
  assert.deepEqual(docs,before);
  const saved=await call('create_site',approval);
  assert.equal(saved.status,'saved');
  assert.equal(saved.connected,false);
  assert.deepEqual(await call('create_site',approval),saved);
  await denied('create_site',{...approval,retryKey:'approved-3'});
  await denied('get_site',{siteId:saved.siteId});
  const current=docs.get('user_map_data/owner/data/places');
  assert.deepEqual(current.deleted,{old:1});
  assert.equal(current.places.length,2);
  assert.equal(current.places[1].rainfall,undefined);
  assert.equal(current.places[1].elevation,null);
  assert.match(current.places[1].notes,/Existing path/);
  assert.deepEqual(docs.get('user_map_data/owner/data/design_canvas'),before.get('user_map_data/owner/data/design_canvas'));
  assert.equal([...docs.keys()].filter(k=>k.startsWith('assistant_audit/')).length,1);
});

test('a rounded coordinate collision with a private design, invalid map store or removed permission prevents creation',async t=>{
  const {docs,call,denied,ctx}=await start(t);
  const {previewId}=await call('prepare_new_site',draft);
  const approve={...draft,previewId,apply:true,retryKey:'approved-4'};
  const key='user_map_data/owner/data/design_canvas';
  docs.set(key,{designCanvasJson:JSON.stringify({'site:-31.00000,30.00000':{}})});
  await denied('create_site',approve);
  docs.set(key,{designCanvasJson:'{'});
  await denied('create_site',approve);
  docs.delete(key);
  ctx.grant.scopes=['field:read'];
  await denied('create_site',approve);
  assert.equal(docs.get('user_map_data/owner/data/places').places.length,1);
});

test('costs require confirmation and idempotent retries, account summaries cannot pull in a neighbour, invoice rows or private names',async t=>{
  const {docs,call,denied}=await start(t);
  const preview=await call('prepare_expense',expense);
  const save={...expense,previewId:preview.previewId,retryKey:'cost-0001',apply:true};
  await denied('record_expense',{...save,amountCents:2000});
  await denied('record_expense',{...save,profile_id:'neighbour'});
  const saved=await call('record_expense',save);
  assert.equal(saved.paidByTool,false);
  assert.deepEqual(await call('record_expense',save),saved);
  docs.set('expense_logs/other',{profile_id:'neighbour',amount:13,spent_at:day});
  const spending=await call('get_spending_summary',windowInput);
  assert.equal(spending.entries,1);
  assert.equal(spending.totalCents,1250);
  assert(!JSON.stringify(spending).includes(expense.item));
  docs.set('sales_logs/manual',{profile_id:'owner',sold_at:day,amount:0.29,buyer:'Private'});
  docs.set('sales_logs/invoice',{profile_id:'owner',sold_at:day,amount:345,invoice_id:'private'});
  const sales=await call('get_sales_summary',windowInput);
  assert.equal(sales.standaloneCents,29);
  assert.equal(sales.excludedInvoiceRows,1);
  assert(!JSON.stringify(sales).includes('Private'));
  docs.set('production_logs/p',{profile_id:'owner',logged_at:day,kg:null,unit:'eggs',quantity:6});
  assert.deepEqual((await call('get_harvest_summary',windowInput)).totals,[{unit:'eggs',quantity:6}]);
  docs.set('production_logs/bad',{profile_id:'owner',logged_at:day,kg:null,unit:'each',quantity:0.5});
  await denied('get_harvest_summary',windowInput);
  assert.equal((await call('plan_budget',{lines:[{item:'Packaging',quantity:3,unitCents:1250}],availableCents:4000})).remainingCents,250);
});

test('report, site water evidence, inventory and learning respect their different boundaries',async t=>{
  const {docs,call,denied}=await start(t);
  for (const tool of ['prepare_site_report','get_site_water_evidence','get_design_inventory']) await denied(tool,{siteId:'site:-29.00000,29.00000'});
  const site={siteId:oldSite};
  assert.equal((await call('prepare_site_report',site)).design.proposed,1);
  assert.equal((await call('get_site_water_evidence',site)).roofMainM2,0);
  assert.equal((await call('get_design_inventory',site)).symbols[0].existing,0);
  docs.set('course_assignments/one',{profile_id:'owner',module:'assignment',note:'Private note'});
  docs.set('course_progress/one',{profile_id:'other',done:true,module:'other'});
  assert.deepEqual(await call('get_my_learning'),{completed:[],assigned:[{module:'assignment',due:null}]});
  await denied('get_funder_report');
});

test('funder portfolio only reports published production totals for enabled grants, never descriptions, individual sites or disabled programmes',async t=>{
  const {docs,call}=await start(t,['field:read','field:org'],'funder');
  for(const id of ['allowed','disabled','unrelated']) {
    docs.set('grants/'+id,{funder_org_id:id==='unrelated'?'elsewhere':'group',ngo_org_id:id});
    docs.set('organization_controls/'+id,{funderAccess:id!=='disabled'});
    for (const published of [true,false]) {
      const code=published?'visible':'hidden';
      docs.set('production_sites/'+id+'/sites/'+code,{code,published,name:'Secret Garden',observedOn:'2025-11-03',vegetableM2:published?4:800,stapleM2:3,boundaryM2:null,evidence:'private evidence',updatedAt:'2025-11-03'});
    }
  }
  const report=await call('get_funder_report');
  assert.equal(report.programmes.length,1);
  assert.equal(report.programmes[0].organizationId,'allowed');
  assert.equal(report.programmes[0].summary.combinedM2,7);
  assert.doesNotMatch(JSON.stringify(report),/Secret|private|hidden|disabled|unrelated/);
});

function jpeg() {
  // Synthetic TIFF with real GPS rationals. A southern latitude must keep its sign.
  const tif=Buffer.alloc(128);
  tif.write('II');tif.writeUInt16LE(42,2);tif.writeUInt32LE(8,4);
  function entry(at,tag,type,count,value){
    tif.writeUInt16LE(tag,at);tif.writeUInt16LE(type,at+2);tif.writeUInt32LE(count,at+4);tif.writeUInt32LE(value,at+8);
  }
  tif.writeUInt16LE(1,8);entry(10,0x8825,4,1,26);
  tif.writeUInt16LE(4,26);
  entry(28,1,2,2,83);entry(40,2,5,3,80);entry(52,3,2,2,69);entry(64,4,5,3,104);
  [30,30,0,29,15,0].forEach((value,i)=>{tif.writeUInt32LE(value,80+i*8);tif.writeUInt32LE(1,84+i*8);});
  return Buffer.concat([Buffer.from('ffd8ffe10088457869660000','hex'),tif,Buffer.from('ffd9','hex')]);
}
test('the bundled photo helper passes only the JPEG metadata segment through the real MCP client and retains hemisphere',async t=>{
  const {call,denied}=await start(t,['field:read']);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'field-photo-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'sample.jpg');
  fs.writeFileSync(file,jpeg());
  const script=path.join(__dirname,'../plugins/imbewu-field/skills/field-work/scripts/photo-metadata.mjs');
  const {jpegExifBase64}=JSON.parse(execFileSync(process.execPath,[script,file]));
  const read=await call('inspect_site_photo',{jpegExifBase64});
  assert.deepEqual(read.camera,{lat:-30.5,lon:29.25});
  assert.equal(read.captureLocal,null);
  assert.equal(read.saved,false);
  await denied('inspect_site_photo',{jpegExifBase64:'Zm9v'});
  await denied('inspect_site_photo',{assetId:'other',jpegExifBase64});
});

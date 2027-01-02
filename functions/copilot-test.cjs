const {test} = require('node:test');
const assert = require('node:assert/strict');
const {InMemoryTransport} = require('@modelcontextprotocol/sdk/inMemory.js');
const {Client} = require('@modelcontextprotocol/sdk/client/index.js');
const {connectorTools} = require('./lib/functions/src/connector/tools');
const {ConnectorMedia} = require('./lib/functions/src/connector/media');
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
test('animated plans preserve point locations and exclude markup, private notes and very large paths',()=>{
  const {animatePlan}=require('./lib/functions/src/connector/animated-plan');
  const frame={imgW:960,imgH:640};
  const point={x:0.2,y:0.5,status:'existing',defId:'bench',sourceNote:'private notes'};
  const {svg}=animatePlan('<script>alert(1)</script>',[point],frame);
  assert.doesNotMatch(svg,/<script|href=|onload=|private notes|NaN|Infinity|100%,100%/i);
  assert.match(svg,/translate\(349\.00 323\.00\)/);
  assert.match(svg,/prefers-reduced-motion/);
  assert.throws(()=>animatePlan('Test',[{kind:'path',points:Array(501).fill([0,0])}],frame));
  assert.throws(()=>animatePlan('Test',[point],{imgW:0,imgH:100}));
});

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
  const ref = key => ({key, get:async()=>snapshot(key),collection:k=>collection(key+'/'+k),
    update:async value=>{assert(docs.has(key)); docs.set(key,{...docs.get(key),...value});}});
  function collection(k,filters=[],limit=Infinity) {
    return {doc:(id='auto'+(++serial))=>ref(k+'/'+id),
      where:(field,op,value)=>{assert.equal(op,'==');return collection(k,[...filters,[field,value]],limit);},
      limit:n=>collection(k,filters,n),
      get:async()=>{const found=[...docs.keys()].filter(id=>id.startsWith(k+'/')&&!id.slice(k.length+1).includes('/')&&filters.every(([f,v])=>docs.get(id)[f]===v)).slice(0,limit).map(snapshot);return {size:found.length,docs:found};}};
  }
  const store=new ConnectorStorage({doc:ref,collection,runTransaction:async run=>{
    const writes=[];
    const result=await run({get:async r=>{assert.equal(writes.length,0);return r.get();},
      getAll:async (...refs)=>{assert.equal(writes.length,0);return Promise.all(refs.filter(r=>r.key).map(r=>r.get()));},
      create:(r,value)=>{assert(!docs.has(r.key));writes.push([r.key,value]);},
      update:(r,value)=>{assert(docs.has(r.key));writes.push([r.key,{...docs.get(r.key),...value}]);},
      delete:r=>writes.push([r.key,undefined]),
      set:(r,value,opts)=>writes.push([r.key,opts?.merge?{...docs.get(r.key),...value}:value])});
    for (const [k,v] of writes) v===undefined ? docs.delete(k) : docs.set(k,v);
    return result;
  }});
  store.context=async()=>structuredClone(ctx);
  const server=connectorTools(store,new ConnectorMedia(store,'https://app.example'),structuredClone(ctx),'https://app.example/api/assistant');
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
  // An extension officer is offered every kind of write in this list. Each role's
  // own list is checked in tests/connector-roles.test.ts and connector-roles-test.cjs.
  const {client,denied,call,docs}=await start(t,['field:read'],'mentor');
  const list=(await client.listTools()).tools;
  // The host must ask before every write, including a new tool added to an
  // existing permission. The old list predated survey, harvest and geometry writes.
  // A chat attachment can write an original in one call. It must be
  // advertised as a write even when the host only requests read access.
  const attachment=list.find(t=>t.name==='import_chat_file');
  assert.deepEqual(attachment._meta['openai/fileParams'],['file']);
  const file=attachment.inputSchema.properties.file;
  assert.deepEqual(Object.keys(file.properties).sort(),['download_url','file_id','file_name','mime_type']);
  assert.deepEqual([...file.required].sort(),['download_url','file_id']);
  assert.equal(attachment.annotations.openWorldHint,true);
  const writers = {
    // Saving a test result persists a private record even when the tested action only reads a map.
    'field:write':['update_site','update_site_notes','update_feature','import_chat_file','prepare_upload','finish_upload','prepare_photo_registration','upload_original_bytes','log_workflow_test'],
    'field:create':['create_site'], 'field:costs':['record_expense'], 'field:harvest':['record_harvest'],
    // Reading single records and changing them is one decision, apart from the
    // older permissions, so nobody who allowed new costs has allowed deletion.
    'field:ledger':['update_record','delete_record','record_sale'],
    'field:remove':['delete_site','delete_attachment'],
    // Whole-sketch alignment can change approximate existing centres, so the host must ask too.
    // Redrawing proposed traces is a separate write even when a design already exists.
    // Both create expiring review requests. Neither is a read, even though no drawing changes.
    // Deleting needs the same permission as drawing, and always a write prompt.
    // A named snapshot also persists the grower's private Pen marks, even
    // though saving a version leaves the working drawing untouched.
    // A quote persists a receipt. Submitting it can spend against the owner's
    // separate approval. Neither may be available with a read-only grant.
    'field:design':['preview_map_batch','submit_map_batch','save_design_version','restore_design_version','request_studio_maps','prepare_crop_proposal','set_design_background','set_satellite_alignment','reshape_proposed_features','rename_design_features','delete_design_features','create_design','draw_boundary','add_design_features','place_bed_grid','move_proposed_items','align_illustrative_design'],
    // A confirmed visit now writes to the team register. Reporting access
    // must never authorise that write, matching a name or previewing a visit.
    'field:visit-write':['record_field_visit'],
    // Listing visits must never authorise changing one.
    'field:visit-edit':['update_field_visit'],
    'field:survey':['save_survey_draft','submit_site_survey','discard_survey_draft'],
    // Moving the owner's open screen changes no record with read access, but it is
    // not a silent read either. The saved background switch is refused separately.
    'field:read':['control_live_app'],
  };
  assert.equal(list.find(action=>action.name==='control_live_app').annotations.destructiveHint,false);
  for(const name of ['find_visit_participant','prepare_field_visit']) {
    assert.deepEqual(list.find(action=>action.name===name)._meta.securitySchemes[0].scopes,['field:visit-write']);
  }
  for(const [name,scope] of [['list_field_visits','field:visit-list'],['prepare_visit_update','field:visit-edit']])
    assert.deepEqual(list.find(action=>action.name===name)._meta.securitySchemes[0].scopes,[scope]);
  assert.deepEqual(list.filter(t=>!t.annotations.readOnlyHint).map(t=>t.name).sort(),Object.values(writers).flat().sort());
  for(const tool of list) {
    assert(!tool._meta.securitySchemes.some(x=>x.scopes.includes('field:operator')));
    const expected=Object.entries(writers).find(([,names])=>names.includes(tool.name));
    assert.equal(tool.annotations.readOnlyHint,!expected,tool.name);
    if(expected) assert.deepEqual(tool._meta.securitySchemes[0].scopes,[expected[0]],tool.name);
  }
  const before=structuredClone(docs);
  assert.equal(list.find(action=>action.name==='list_design_versions').annotations.readOnlyHint,true);
  for (const name of ['list_map_packs','list_finished_maps','get_finished_map','inspect_render_artwork']) {
    assert.equal(list.find(tool=>tool.name===name).annotations.readOnlyHint,true,name);
  }
  assert.equal(list.find(tool=>tool.name==='submit_map_batch').annotations.openWorldHint,true);
  await denied('preview_map_batch',{siteId:oldSite,packId:'4135ab42-2651-480a-b2f6-994ab451bf81',
    designRevision:'a'.repeat(64),sheets:['water'],engine:'gemini',quality:'low',retryKey:'read-only-quote'});
  await denied('submit_map_batch',{batchId:'a'.repeat(64),digest:'b'.repeat(64)});
  await denied('save_design_version',{siteId:oldSite,name:'Walkover',expectedRevision:'a'.repeat(64),retryKey:'read-only-mark'});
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

const testResult = {siteId:oldSite, workflow:'design', tool:'get_design', outcome:'failed',
  issue:'wrong-result', userRequested:true, retryKey:'private-retry-marker'};

test('workflow tests require an explicit request and cannot collect conversations or garden details',async t=>{
  const {call,denied,docs,client}=await start(t,['field:read','field:write']);
  const before=structuredClone(docs);
  const {userRequested,...implicit}=testResult;
  for (const invalid of [implicit, {...testResult,userRequested:false}, {...testResult,notes:'PRIVATE garden details'},
    {...testResult,workflow:'PRIVATE'}, {...testResult,tool:'PRIVATE'}, {...testResult,issue:'PRIVATE'},
    {...testResult,outcome:'PRIVATE'}, {...testResult,outcome:'passed'}, {...testResult,issue:'none'}]) {
    await denied('log_workflow_test',{...invalid,apply:true});
  }
  const preview=await call('log_workflow_test',testResult);
  assert.equal(preview.status,'preview');
  assert.equal(preview.test.issue,testResult.issue);
  assert.equal((await call('get_workflow_tests',{siteId:oldSite})).count,0);
  assert.deepEqual(docs,before,'preview and invalid submissions leave no persisted log or retry receipt');

  const submit={...testResult,apply:true};
  const first=await call('log_workflow_test',submit);
  assert.equal(first.status,'saved');
  assert.ok(first.test.recordedAt);
  const {recordedAt,...publicFields}=first.test;
  assert.deepEqual(publicFields,{workflow:'design',tool:'get_design',outcome:'failed',issue:'wrong-result',
    connectorVersion:client.getServerVersion().version});
  const persisted=structuredClone(docs);
  const replay=await call('log_workflow_test',submit);
  assert.equal(replay.replayed,true);
  assert.deepEqual(replay.test,first.test);
  await denied('log_workflow_test',{...submit,issue:'sync'});
  const history=await call('get_workflow_tests',{siteId:oldSite});
  assert.deepEqual(history.tests,[first.test]);
  assert.equal(history.count,1);
  assert.deepEqual(docs,persisted,'a replay never creates another entry or replaces its timestamp');
  for (const [key,value] of before) assert.deepEqual(docs.get(key),value,key+' stays unchanged');
  const created=[...docs].filter(([key])=>!before.has(key));
  assert.ok(created.some(([key])=>key.startsWith('assistant_workflow_tests/')));
  const shared=JSON.stringify([created,preview,first,replay,history]);
  for (const secret of [oldSite, '"Existing"', '"owner"', '"group"', 'PRIVATE', testResult.retryKey])
    assert.ok(!shared.includes(secret),'private field leaked into history or receipt: '+secret);
});

test('workflow history is bounded and checking a retry still requires the live garden grant',async t=>{
  const {call,denied,docs}=await start(t,['field:read','field:write']);
  const save={...testResult,apply:true};
  await call('log_workflow_test',save);
  for (let i=1;i<=20;i++) await call('log_workflow_test',{...save,retryKey:'approved-check-'+i,
    outcome:i===20?'blocked':'passed',issue:i===20?'access':'none'});
  const read={siteId:oldSite};
  const all=await call('get_workflow_tests',read);
  assert.equal(all.tests.length,20);
  assert.equal(all.count,20);
  assert.equal(all.tests.filter(test=>test.outcome==='passed').length,19);
  assert.equal(all.tests[0].outcome,'blocked');
  assert.deepEqual((await call('get_workflow_tests',{...read,limit:1})).tests,[all.tests[0]]);
  for (const limit of [0,21,1.5]) await denied('get_workflow_tests',{...read,limit});
  assert.equal((await call('log_workflow_test',save)).replayed,true);
  assert.deepEqual(await call('get_workflow_tests',read),all,'a late retry must not evict a newer report');
  // The host session still has its original authorisation. Only the transaction
  // sees the newer grant, so a receipt lookup before that check would leak it.
  const key='assistant_grants/'+hash('g');
  const grant=docs.get(key);
  for (const change of [{siteIds:[]},{revoked:true},{expiresAt:0}]) {
    docs.set(key,{...grant,...change});
    await denied('get_workflow_tests',read);
    await denied('log_workflow_test',save);
  }
});

test('a garden recreated at the same pin cannot inherit workflow tests or replay the previous receipt',async t=>{
  const {call,denied,docs}=await start(t,['field:read','field:write']);
  const read={siteId:oldSite};
  const save={...testResult,apply:true};
  await call('log_workflow_test',save);
  const places=docs.get('user_map_data/owner/data/places');
  const original=places.places[0];
  places.places=[{...original,id:'replacement'}];
  assert.deepEqual((await call('get_workflow_tests',read)).tests,[]);
  await denied('log_workflow_test',save);
  places.places.push(original);
  await denied('get_workflow_tests',read);
  await denied('log_workflow_test',{...save,retryKey:'ambiguous-garden'});
  places.places=[original];
  const book=[...docs.keys()].find(key=>key.startsWith('assistant_workflow_tests/'));
  docs.get(book).tests[0].notes='PRIVATE';
  const before=structuredClone(docs);
  await denied('get_workflow_tests',read);
  await denied('log_workflow_test',{...save,retryKey:'malformed-book'});
  assert.deepEqual(docs,before,'an unexpected private field cannot be silently stripped or overwritten');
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
  const {docs,call,denied}=await start(t,['field:read','field:org'],'funder');
  for(const id of ['allowed','disabled','unrelated']) {
    // A grant only exists at the canonical pair in the app. A stale alias cannot restore access.
    docs.set('grants/group_'+id,{funder_org_id:id==='unrelated'?'elsewhere':'group',ngo_org_id:id});
    docs.set('organization_controls/'+id,{funderAccess:id!=='disabled'});
    for (const published of [true,false]) {
      const code=published?'visible':'hidden';
      docs.set('production_sites/'+id+'/sites/'+code,{code,published,name:'Secret Garden',observedOn:'2025-11-03',vegetableM2:published?4:800,stapleM2:3,boundaryM2:null,evidence:'private evidence',updatedAt:'2025-11-03'});
    }
  }
  docs.set('grants/alias',{funder_org_id:'group',ngo_org_id:'unrelated'});
  const report=await call('get_funder_report');
  assert.equal(report.programmes.length,1);
  assert.equal(report.programmes[0].organizationId,'allowed');
  assert.equal(report.programmes[0].summary.combinedM2,7);
  assert.doesNotMatch(JSON.stringify(report),/Secret|private|hidden|disabled|unrelated/);
  await denied('get_organization_production',{organizationId:'unrelated'});
  // start() simulates an already-authenticated caller. Revocation after discovery must still win.
  docs.delete('assistant_grants/'+hash('g'));
  await denied('get_funder_report');
  await denied('get_organization_production',{organizationId:'allowed'});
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


// Each case contains only synthetic EXIF, so these checks cannot disclose a grower's photo.
function photoLocationFixture({lat=[30,30,0],lon=[29,15,0],latRef='N',lonRef='W',gps=true}={}) {
  const tif=Buffer.alloc(240);
  tif.write('II');tif.writeUInt16LE(42,2);tif.writeUInt32LE(8,4);
  function entry(at,tag,type,count,value){
    tif.writeUInt16LE(tag,at);tif.writeUInt16LE(type,at+2);tif.writeUInt32LE(count,at+4);tif.writeUInt32LE(value,at+8);
  }
  tif.writeUInt16LE(2,8);
  entry(10,gps?0x8825:0xffff,4,1,38);
  const privateText='PRIVATE CAMERA COMMENT';
  entry(22,0x010e,2,privateText.length+1,180);
  tif.write(privateText,180);
  tif.writeUInt16LE(4,38);
  entry(40,latRef===null?0xffff:1,2,2,latRef===null?0:latRef.charCodeAt(0));
  entry(52,2,5,3,92);
  entry(64,lonRef===null?0xffff:3,2,2,lonRef===null?0:lonRef.charCodeAt(0));
  entry(76,4,5,3,116);
  [...lat,...lon].forEach((value,i)=>{tif.writeUInt32LE(value,92+i*8);tif.writeUInt32LE(1,96+i*8);});
  const prefix=Buffer.from('ffd8ffe10000457869660000','hex');
  prefix.writeUInt16BE(tif.length+8,4);
  return Buffer.concat([prefix,tif,Buffer.from('ffd9','hex')]).toString('base64');
}

test('photo metadata preserves worldwide hemispheres and legitimate zero coordinates without inventing a garden pin',async t=>{
  const {call,docs}=await start(t,['field:read']);
  const before=structuredClone(docs);
  const fixtureTags=await require('exifr').parse(Buffer.from(photoLocationFixture(),'base64'));
  assert.equal(fixtureTags.ImageDescription,'PRIVATE CAMERA COMMENT','privacy check contains actual parsable identifying metadata');
  const cases=[
    ['north and west',{}, {lat:30.5,lon:-29.25}],
    ['equator',{lat:[0,0,0]}, {lat:0,lon:-29.25}],
    ['prime meridian',{lon:[0,0,0],lonRef:'E'}, {lat:30.5,lon:0}],
    ['zero placeholder',{lat:[0,0,0],lon:[0,0,0],lonRef:'E'},null],
    ['no GPS',{gps:false},null],
    ['missing latitude hemisphere',{latRef:null},null],
    ['missing longitude hemisphere',{lonRef:null},null],
  ];
  for(const [name,input,camera] of cases){
    const result=await call('inspect_site_photo',{jpegExifBase64:photoLocationFixture(input)});
    assert.deepEqual(result.camera,camera,name);
    assert.equal(result.saved,false,name);
    assert.match(result.limitation,/camera may be outside the garden/i,name);
    assert.deepEqual(Object.keys(result).sort(),['camera','captureLocal','limitation','saved','source','utcOffset'].sort(),name);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE CAMERA COMMENT|ImageDescription/,name);
    assert.deepEqual(docs,before,`${name} must not create or move a site pin`);
  }
});

const siteKey='user_map_data/owner/data/';
const designInput={siteId:oldSite,expectedRevision:'new',source:'Synthetic test trace',retryKey:'new-test-design'};
const corners=[{x:0.1,y:0.1},{x:0.9,y:0.1},{x:0.9,y:0.9},{x:0.1,y:0.9}];
const ready={siteType:'community',goals:['food'],landPrepMethod:'hand',soilCondition:'unknown',
  waterSource:['rainwater'],waterDelivery:['drip'],farmingPractice:'organic',challenges:['water'],hasGutters:true,isCommercial:false};
async function approve(call,tool,args) {
  const preview=await call(tool,args);
  assert(!preview.saved && preview.status==='preview' && preview.previewId);
  const input={...args,apply:true,previewId:preview.previewId};
  const receipt=await call(tool,input);
  assert.equal(receipt.saved,true);
  assert.deepEqual(await call(tool,input),receipt);
  return receipt;
}

test('existing edit access cannot widen to drawings, survey responses or harvests',async t=>{
  const {docs,denied}=await start(t,['field:read','field:write']);
  const before=structuredClone(docs);
  await denied('create_design',designInput);
  await denied('save_survey_draft',{siteId:oldSite,expectedRevision:'a'.repeat(64),answers:ready,retryKey:'old-edit-access'});
  await denied('record_harvest',{crop:'Fixture',unit:'kg',quantity:1,loggedAt:day,retryKey:'old-harvest-access'});
  assert.deepEqual(docs,before);
});

test('drawing rejects invalid boundaries, unselected pins and malformed neighbour data before any write',async t=>{
  const {docs,call,denied}=await start(t);
  const ref=siteKey+'design_canvas';
  docs.set(ref,{designCanvasJson:'{"other":{"x":1,"x":2}}'});
  await denied('create_design',designInput);
  assert.equal(docs.get(ref).designCanvasJson,'{"other":{"x":1,"x":2}}');
  const unrelated={neighbour:{unchanged:true}};
  docs.set(ref,{designCanvasJson:JSON.stringify(unrelated)});
  const before=structuredClone(docs);
  await denied('create_design',{...designInput,siteId:'site:-29.00000,30.00000'});
  await denied('create_design',{...designInput,apply:true});
  for (const bad of [[corners[0],corners[2],corners[1],corners[3]],corners.slice(0,2),
    [{x:0,y:0},{x:0,y:1},{x:0,y:0.4}],corners.map(p=>({x:p.x/3,y:p.y/3})),
    [...corners,{lon:10,lat:10}],[...corners,{x:2,y:0.2}]]) await denied('create_design',{...designInput,corners:bad});
  const preview=await call('create_design',{...designInput,corners});
  await denied('create_design',{...designInput,previewId:preview.previewId,apply:true});
  await denied('create_design',{...designInput,items:[{defId:'tree_other',at:corners[0],status:'proposed'}]});
  assert.deepEqual(docs,before);
  const first=await approve(call,'create_design',{...designInput,corners});
  await denied('create_design',{...designInput,retryKey:'retry-another'});
  const args={siteId:oldSite,expectedRevision:first.revision,source:'Fixture drawing',retryKey:'new-items-test'};
  await denied('draw_boundary',{...args,corners});
  const features={items:[{defId:'shed',status:'existing',at:{x:0.3,y:0.4}},{defId:'gate',status:'proposed',at:corners[0]}],
    lines:[{kind:'path',status:'proposed',points:corners.slice(0,2)}]};
  const second=await approve(call,'add_design_features',{...args,...features});
  await denied('add_design_features',{...args,...features,retryKey:'stale-design'});
  const move={...args,expectedRevision:second.revision,retryKey:'move-one',moves:[{itemId:second.changed[0],at:corners[1]}]};
  await denied('move_proposed_items',move);
  move.moves[0].itemId=second.changed[1];
  await approve(call,'move_proposed_items',move);
  const all=JSON.parse(docs.get(ref).designCanvasJson);
  assert.deepEqual(all.neighbour,unrelated.neighbour);
  const state=all[oldSite];
  assert.equal(state.rev,3);
  assert.deepEqual(state.items.map(i=>[i.x,i.y]),[[0.3,0.4],[0.9,0.1]]);
  assert.deepEqual(state.zones[0].points,corners.map(({x,y})=>[x,y]));
  assert.equal(state.lines.length,1);
});

test('moving an identified tree preserves its evidence and refuses recorded, grouped or unsafe edits',async t=>{
  const {docs,call,denied}=await start(t);
  const ref=siteKey+'design_canvas';
  docs.set(ref,{designCanvasJson:'{}'});
  await approve(call,'create_design',{...designInput,corners});
  const all=JSON.parse(docs.get(ref).designCanvasJson);
  const tree={id:'planned-tree',defId:'tree_other',speciesId:'fixture-id',sourceNote:'Initial planting record',
    x:0.21,y:0.28,status:'proposed',wM:1,hM:2};
  const move={siteId:oldSite,source:'Move reviewed by grower',retryKey:'move-tree-1',
    moves:[{itemId:tree.id,at:corners[1]}]};
  async function seed(items) {
    all[oldSite].items=items;
    docs.set(ref,{designCanvasJson:JSON.stringify(all)});
    return (await call('get_design',{siteId:oldSite})).revision;
  }
  for(const rows of [[tree,tree],...[{status:'existing'},{fieldBlockId:'field-1'},{defId:'gate'},
    {defId:'tree_guava'},{defId:'unknown'},{x:-1}].map(overrides=>[{...tree,...overrides}])]) {
    const expectedRevision=await seed(rows);
    await denied('move_proposed_items',{...move,expectedRevision});
    assert.equal((await call('get_design',{siteId:oldSite})).revision,expectedRevision);
  }
  const expectedRevision=await seed([tree]);
  await approve(call,'move_proposed_items',{...move,expectedRevision});
  assert.deepEqual(JSON.parse(docs.get(ref).designCanvasJson)[oldSite].items,[{...tree,...corners[1]}]);
});

test('the tree shortlist uses the saved biome and clearly marks a missing climate',async t=>{
  const {docs,call,denied}=await start(t);
  const catalogue=()=>call('get_design_catalogue',{siteId:oldSite});
  const all=await catalogue();
  assert.equal(all.climates,null);
  assert.ok(all.trees.some(entry=>entry.defId==='tree_mango'));
  docs.get(siteKey+'places').places[0].biome='Grassland';
  const filtered=await catalogue();
  assert.deepEqual(filtered.climates,['temperate']);
  assert.ok(!filtered.trees.some(entry=>entry.defId==='tree_mango'));
  assert.ok(filtered.trees.some(entry=>entry.defId==='tree_apple'));
  await denied('get_design_catalogue',{siteId:'site:-29.00000,30.00000'});
});

test('survey drafts cannot overwrite a concurrent app edit, lose evidence or masquerade as submitted answers',async t=>{
  const {docs,call,denied}=await start(t);
  const live=docs.get(siteKey+'surveys').surveys[oldSite];
  live.energyEvidence={kept:'synthetic'};
  const get=()=>call('get_site_survey',{siteId:oldSite});
  const args={siteId:oldSite,expectedRevision:(await get()).revision,answers:{goals:['education']},retryKey:'survey-answer'};
  await denied('submit_site_survey',args);
  await denied('save_survey_draft',{...args,answers:{waterSource:['river','none']}});
  await approve(call,'save_survey_draft',args);
  assert.deepEqual((await get()).survey.goals,['food']);
  live.notes='New phone answer';
  const after=await get();
  assert(after.draftStale);
  await denied('submit_site_survey',{...args,expectedRevision:after.revision,answers:ready});
  await approve(call,'discard_survey_draft',{siteId:oldSite,expectedRevision:after.revision,retryKey:'clear-only-draft'});
  await approve(call,'submit_site_survey',{...args,expectedRevision:(await get()).revision,answers:{...ready,roofMainM2:0}});
  const confirmed=await get();
  assert.equal(confirmed.survey.notes,live.notes);
  assert.deepEqual(confirmed.survey.energyEvidence,live.energyEvidence);
  assert.equal(confirmed.survey.roofAreaSource,'manual');
  assert.equal(confirmed.survey.roofMainM2,0);
  assert(!confirmed.draft && !confirmed.missing.length);
});

test('a damaged stored design cannot be silently replaced or exported as misleading coordinates',async t=>{
  const {docs,denied}=await start(t);
  const ref=siteKey+'design_canvas';
  docs.set(ref,{designCanvasJson:JSON.stringify({[oldSite]:null})});
  await denied('create_design',designInput);
  assert.equal(JSON.parse(docs.get(ref).designCanvasJson)[oldSite],null);
  const state={siteId:oldSite,items:[{id:'one',defId:'shed',x:0.5,y:null}],zones:[],lines:[],
    frame:{centerLat:-30,centerLng:30,zoom:17,imgW:960,imgH:640,mPerPx:1}};
  docs.set(ref,{designCanvasJson:JSON.stringify({[oldSite]:state})});
  await denied('export_design_geojson',{siteId:oldSite,expectedRevision:hash(JSON.stringify(state))});
});

test('a biome name shared across continents cannot select South African climate guidance for a foreign garden', async t => {
  const { call, docs, ctx } = await start(t, ['field:read']);
  const siteId = 'site:1.23456,36.12345';
  docs.get(siteKey + 'places').places.push({ id: 'foreign', name: 'Test site', lat: 1.23456, lon: 36.12345, biome: 'Savanna' });
  ctx.grant.siteIds.push(siteId);
  const local = await call('get_design_catalogue', {siteId});
  assert.equal(local.biome, 'Savanna');
  assert.equal(local.climates, null);
  assert.match(local.plantingNote, /unfiltered.*South African catalogue.*local/i);
  assert.deepEqual(local.trees, (await call('get_design_catalogue', {})).trees);
});

test('the chat reads only the selected site’s approved evidence and pages of text, even after switching accounts or replacing a report',async t=>{
  const {call,docs,denied,ctx}=await start(t,['field:read']);
  const site={siteId:oldSite};
  const key='user_map_data/owner/data/assistant-report-one';
  const token='00000000-1111-4333-8444-555555555555';
  const rainfall={value:0,source:'grower-entered',kind:'reported',unit:'mm/year'};
  const evidence={schemaVersion:1,climate:{annualRainfallMm:rainfall,hidden:'financial detail'},soil:{},site:{},terrain:{},ecology:{},
    market:{recorded:false,hasNotes:false,hasSource:false,observedOn:null,kind:'reported',source:'grower-reported-unverified'},limitations:[]};
  const fixture={...site,token,placeId:'one',savedAt:day,origin:'generated',evidence,excerpt:'x'.repeat(6000)+'Read only this second page.'};
  docs.set(key.replace('owner','other'),fixture);
  assert.equal((await call('get_site_conditions',site)).sharedReport,null);
  docs.set(key,fixture);
  const conditions=await call('get_site_conditions',site);
  assert.deepEqual(conditions.sharedReport.evidence.climate,{annualRainfallMm:rainfall});
  assert.equal(conditions.sharedReport.textAvailable,true);
  assert.equal(conditions.sharedReport.text,undefined);
  assert.equal(conditions.observations.terrain.wholeSiteSlopePct,null);
  const brief=await call('prepare_site_report',site);
  assert.equal(brief.sharedReport.text,undefined);
  const page=async offset=>(await call('prepare_site_report',{...site,reportPage:{token,offset}})).sharedReport;
  assert.equal((await page(0)).nextOffset,6000);
  assert.equal((await page(6000)).text,'Read only this second page.');
  assert.equal((await page(6000)).nextOffset,null);
  await denied('get_site_conditions',{siteId:'site:-29.00000,30.00000'});
  ctx.profile.role='funder';
  // A funder is no longer offered garden tools, so the whole brief is refused.
  await denied('prepare_site_report',site);
  await denied('prepare_site_report',{...site,reportPage:{token}});
  ctx.profile.role='farmer';
  for(const change of [{origin:'prepared-example'},{placeId:'different'},{siteId:'site:-29.00000,30.00000'},
    {evidence:{...evidence,climate:{annualRainfallMm:{...rainfall,value:-1}}}},{excerpt:'a'.repeat(48001)}]){
    docs.set(key,{...fixture,...change});
    assert.equal((await call('get_site_conditions',site)).sharedReport,null);
  }
  docs.set(key,{...fixture,token:'22222222-1111-4333-8444-555555555555'});
  await denied('prepare_site_report',{...site,reportPage:{token,offset:6000}});
  docs.set(key,{...fixture,excerpt:''});
  assert.equal((await call('prepare_site_report',site)).sharedReport.textAvailable,false);
  await denied('prepare_site_report',{...site,reportPage:{token}});
  docs.delete(key);
  assert.equal((await call('get_site_conditions',site)).sharedReport,null);
  await denied('prepare_site_report',{...site,reportPage:{token}});
});

test('reading an image cannot bypass the active site selection or change the original',async t=>{
  const {store,ctx,docs}=await start(t,['field:read']);
  const {ConnectorMedia}=require('./lib/functions/src/connector/media');
  const {attachmentPreview}=require('./lib/functions/src/connector/attachment-preview');
  const sharp=require('sharp');
  const media=new ConnectorMedia(store,'https://app.example');
  let reads=0;
  let bytes=Buffer.alloc(0);
  store.bucket=()=>({file:()=>({download:async()=>{reads++;return [bytes]}})});
  const id='picture';
  const base={uid:'owner',siteId:oldSite,id,mime:'image/jpeg',path:'assistant/originals/owner/picture',size:8};
  const get=()=>attachmentPreview(store,media,ctx,id);
  const replace=change=>docs.set('assistant_assets/'+hash(id),{...base,...change});
  for(const other of [{uid:'another'},{siteId:'site:-29.00000,30.00000'},{mime:'application/pdf'},{path:'other-path'}]){
    replace(other);
    await assert.rejects(get);
  }
  assert.equal(reads,0);
  for(const [format,mime] of [['jpeg','image/jpeg'],['png','image/png'],['webp','image/webp']]){
    bytes=await sharp({create:{width:24,height:10,channels:3,background:'#12411e'}}).toFormat(format).toBuffer();
    const before=Buffer.from(bytes);
    replace({mime,size:bytes.length,sha256:hash(bytes)});
    const picture=await get();
    assert.equal(picture.details.width,24);
    assert.equal(picture.details.height,10);
    assert.equal((await sharp(Buffer.from(picture.data,'base64')).metadata()).format,'jpeg');
    assert.deepEqual(bytes,before);
    replace({mime,size:bytes.length,sha256:hash('wrong')});
    await assert.rejects(get);
  }
});

test('chat files stay in the selected grower account and a retry with a refreshed URL keeps one verified attachment',async t=>{
  const {call,denied,docs,store}=await start(t,['field:read','field:write']);
  const reader=await start(t,['field:read']);
  const objects=new Map();
  store.bucket=()=>({file:path=>({
    save:async (bytes,opts)=>{assert.equal(opts.preconditionOpts.ifGenerationMatch,0); assert(!objects.has(path)); objects.set(path,Buffer.from(bytes));},
    download:async()=>[objects.get(path)],
  })});
  const bytes=Buffer.concat([Buffer.from('%PDF-1.6\n'),Buffer.alloc(400*1024,65),Buffer.from('\n%%EOF')]);
  const request={siteId:oldSite,retryKey:'attachment',expectedSha256:hash(bytes),
    file:{file_name:'plan.pdf',mime_type:'application/pdf',file_id:'file-123',download_url:'https://files.oaiusercontent.com/file-123?sig=private-test'}};
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(bytes,{headers:{'content-type':'application/pdf'}}));
  await reader.denied('import_chat_file',request);
  await denied('import_chat_file',{...request,siteId:'site:-29.00000,30.00000'});
  assert.equal(fetch.mock.callCount(),0);
  await denied('import_chat_file',{...request,expectedSha256:hash('wrong')});
  assert.equal(objects.size,0);
  const result=await call('import_chat_file',request);
  assert.equal(result.status,'complete');
  assert.equal(result.verifiedAgainstSuppliedHash,true);
  assert.equal(result.sha256,hash(bytes));
  assert.equal(result.siteId,oldSite);
  assert.deepEqual([...objects.values()][0],bytes);
  const retry=await call('import_chat_file',{...request,file:{...request.file,download_url:request.file.download_url+'2'}});
  assert.equal(retry.assetId,result.assetId);
  assert.equal(retry.deduplicated,true);
  assert.equal((await call('import_chat_file',{...request,retryKey:'different'})).deduplicated,true);
  assert.equal([...docs.keys()].filter(k=>k.startsWith('assistant_assets/')).length,1);
  assert.doesNotMatch(JSON.stringify([[...docs],result,retry]),/private-test|files\.oaiusercontent/);
});

test('a grower can withdraw file permission during the download before any attachment is stored',async t=>{
  const {client,docs}=await start(t,['field:read','field:write']);
  const fetch=t.mock.method(globalThis,'fetch',async()=>{
    docs.get('assistant_grants/'+hash('g')).revoked=true;
    return new Response(Buffer.from('%PDF-1.6\n%%EOF'));
  });
  const reply=await client.callTool({name:'import_chat_file',arguments:{siteId:oldSite,retryKey:'during-fetch',
    file:{file_id:'file-123',download_url:'https://files.oaiusercontent.com/file-123'}}});
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(reply.isError,true);
  assert.equal(JSON.parse(reply.content[0].text).status,401);
  assert.equal([...docs.keys()].some(k=>/^assistant_(assets|uploads|receipts)\//.test(k)),false);
});

test('farm advice follows submitted constraints, keeps conflicting needs visible and never certifies or edits a garden', async t => {
  const { docs, call, denied } = await start(t, ['field:read']);
  const survey = docs.get(siteKey + 'surveys').surveys[oldSite];
  const conditions = () => call('get_site_conditions', {siteId:oldSite});
  const first = await conditions();
  assert.deepEqual(first.productionReview.checks, []);
  assert.equal(first.productionReview.organicStatus, 'unverified');
  Object.assign(survey, {
    farmingPractice: 'organic', challenges: ['pests', 'water', 'drought', 'market', 'flooding', 'made-up private claim'],
    productionConditions: { drainage:'stays-wet', drySeasonWater:'limited' },
  });
  const before = structuredClone(docs);
  const review = (await conditions()).productionReview;
  assert.equal(review.organicStatus, 'unverified');
  assert.deepEqual(review.checks.map(x => x.topic).sort(), ['damage','drainage','dry-season','market','organic']);
  assert.ok(!JSON.stringify(review).includes('made-up private claim'));
  assert.ok(review.checks.every(x => x.ask.endsWith('?') && x.compare && x.reconsider));
  assert.deepEqual(docs, before);
  Object.assign(survey, { farmingPractice:'conventional', challenges:['soil','labour','funding'],productionConditions:{} });
  const changed = await conditions();
  assert.deepEqual(changed.productionReview.checks.map(x => x.topic).sort(), ['cash','soil','work']);
  assert.equal(changed.observations.field.cultivation.farmingPractice, 'conventional');
  await denied('get_site_conditions',{siteId:'site:-29.00000,30.00000'});
});

test('a water record follows the selected drawing and approved outlet without inventing a route',async t=>{
  const {docs,call,denied}=await start(t);
  const ref=siteKey+'design_canvas';
  docs.set(ref,{designCanvasJson:JSON.stringify({neighbour:{unchanged:true}})});
  await approve(call,'create_design',{...designInput,corners});
  const all=JSON.parse(docs.get(ref).designCanvasJson);
  const plan=all[oldSite];
  plan.items.push({id:'store',defId:'jojo_2500',x:0.6,y:0.4,status:'existing'});
  plan.zones.push({id:'roof',feature:'house',status:'existing',zone:0,points:[[0.2,0.2],[0.4,0.2],[0.3,0.5]]});
  const original=JSON.stringify(all);
  docs.set(ref,{designCanvasJson:original});
  const read=()=>call('get_design',{siteId:oldSite,section:'positions'});
  const before=await read();
  assert.equal(before.drainageTargets.tanks[0].id,'store');
  assert.equal(before.drainageTargets.roofs[0].id,'roof');
  const waterRecord={period:'historical',date:'2019',roof:'Small roof',roofId:'roof',gutter:'broken',
    downpipe:'unknown',destination:'tank',tankId:'store',overflow:'Check outlet',evidence:'Fixture only'};
  const args={siteId:oldSite,expectedRevision:before.revision,retryKey:'water-record-test',source:'Fixture drawing',waterRecord};
  const action='add_design_features';
  await denied(action,{...args,apply:true,directDesignRevision:0});
  await denied(action,{...args,waterRecord:{...waterRecord,tankId:'foreign'}});
  const preview=await call(action,args);
  assert.equal(preview.changes[0].waterRecord.gutter,'broken');
  await denied(action,{...args,apply:true,previewId:preview.previewId,waterRecord:{...waterRecord,gutter:'working'}});
  assert.equal(docs.get(ref).designCanvasJson,original);
  await approve(call,action,args);
  const saved=await read();
  assert.equal(saved.roofDrainage[0].period,'historical');
  assert.equal(saved.roofDrainage[0].linkWarning,null);
  await denied(action,{...args,retryKey:'water-record-stale'});
  const now={...waterRecord,period:'current',gutter:'working',date:'2026'};
  await approve(call,action,{...args,waterRecord:now,retryKey:'water-record-new',expectedRevision:saved.revision});
  const later=await read();
  assert.deepEqual(later.roofDrainage.map(r=>r.gutter),['broken','working']);
  await approve(call,action,{...args,waterRecord:{...now,recordId:later.roofDrainage[1].id,overflow:'Outlet unknown'},
    expectedRevision:later.revision,retryKey:'water-record-edit'});
  assert.deepEqual((await read()).roofDrainage.map(r=>r.overflow),['Check outlet','Outlet unknown']);
  const result=JSON.parse(docs.get(ref).designCanvasJson);
  assert.deepEqual(result.neighbour,all.neighbour);
  for (const key of ['items','zones','lines','frame']) assert.deepEqual(result[oldSite][key],plan[key]);
});

test('site note previews and saves reject an intervening update through the MCP transport',async t=>{
  const {docs,call,denied}=await start(t);
  const key=siteKey+'places';
  const input={siteId:oldSite,expectedUpdatedAt:0,notes:'New note',retryKey:'drainage-note-update'};
  const before=structuredClone(docs.get(key));
  const review=await call('update_site_notes',input);
  assert.equal(review.status,'preview');
  assert.deepEqual(docs.get(key),before);
  const intervening={...before,places:[{...before.places[0],updatedAt:10,notes:'Another editor'}]};
  docs.set(key,structuredClone(intervening));
  await denied('update_site_notes',input);
  await denied('update_site_notes',{...input,apply:true});
  assert.deepEqual(docs.get(key),intervening);
  const current={...input,expectedUpdatedAt:10,retryKey:'drainage-note-current'};
  assert.equal((await call('update_site_notes',current)).status,'preview');
  assert.equal((await call('update_site_notes',{...current,apply:true})).status,'saved');
  assert.equal(docs.get(key).places[0].notes,input.notes);
});


test('saved Zones and Planting exports link the exact version and validated registration, not the working drawing',async t=>{
  const {docs,call,denied,store}=await start(t);
  const ref=siteKey+'design_canvas';
  const {first:plan,second:next}=require('../tests/fixtures/saved-version-review.json');
  const {frame}=plan;
  assert.equal(plan.siteId,oldSite);
  const writeFixture=value=>docs.set(ref,{designCanvasJson:JSON.stringify({[oldSite]:value})});
  writeFixture(plan);
  const first=await approve(call,'save_design_version',{siteId:oldSite,name:'Original fixture',
    expectedRevision:hash(JSON.stringify(plan)),retryKey:'saved-link-first'});
  writeFixture(next);
  const second=await approve(call,'save_design_version',{siteId:oldSite,name:'Future fixture',
    expectedRevision:hash(JSON.stringify(next)),retryKey:'saved-link-second'});
  writeFixture({...next,rev:3,zones:[],items:[]});

  const sharp=require('sharp');
  const bytes=await sharp({create:{width:96,height:64,channels:3,background:'#655c42'}}).jpeg().toBuffer();
  const sha=hash(bytes),asset='a'.repeat(64),registrationId='b'.repeat(64);
  const path='assistant/originals/owner/'+asset;
  docs.set('assistant_assets/'+hash(asset),{id:asset,uid:'owner',siteId:oldSite,path,mime:'image/jpeg',size:bytes.length,sha256:sha});
  const controls=[{source:[0,0],target:[0,0]},{source:[96,0],target:[960,0]},{source:[0,64],target:[0,640]}];
  docs.set('assistant_registrations/'+hash(registrationId),{id:registrationId,uid:'owner',siteId:oldSite,
    purpose:'historical-site-evidence',status:'needs-visual-review',assetId:asset,sourceSha256:sha,
    sourceWidth:96,sourceHeight:64,frameFingerprint:hash(JSON.stringify(frame)),controls,matrix:[10,0,0,10,0,0]});
  store.bucket=()=>({file:requested=>{assert.equal(requested,path);return {download:async()=>[Buffer.from(bytes)]};}});
  const before=structuredClone(docs);
  for (const [version,counts] of [[first,{zones:1,planting:1}],[second,{zones:2,planting:3}]]) {
    for (const sheet of ['zones','planting']) {
      const args={siteId:oldSite,versionId:version.versionId,expectedRevision:version.revision,format:'map',sheet,registrationId};
      const jpeg=await call('export_design_drawing',args);
      const url=new URL(jpeg.studioUrl);
      assert.equal(url.searchParams.get('versionId'),version.versionId);
      assert.equal(url.searchParams.get('flight'),registrationId);
      assert.equal(jpeg.revision,version.revision);
      assert.equal(jpeg.sourceSha256,sha);
      assert.equal(jpeg.count,counts[sheet]);
      const unregistered=await call('export_design_drawing',{...args,registrationId:undefined});
      assert.equal(new URL(unregistered.studioUrl).searchParams.get('flight'),null);
      await denied('export_design_drawing',{...args,registrationId:'c'.repeat(64)});
    }
  }
  // Cloning drops the class of a server timestamp, so both sides must be clones.
  // Comparing the live records with a clone failed even when nothing had changed.
  assert.deepEqual(structuredClone(docs),before,'reading saved maps cannot change any drawing or registration');
  assert.equal(hash(bytes),sha);
});

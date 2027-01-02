import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { verifyArtwork } from '../functions/src/artwork-verification.ts';
import { jobSummary } from '../functions/src/connector/render-artwork.ts';

function map(width: number, height: number, paint: (x: number,y: number) => number[]) {
  const png = new PNG({width,height});
  for (let y=0;y<height;y++) for(let x=0;x<width;x++) png.data.set(paint(x,y),4*(y*width+x));
  return PNG.sync.write(png);
}
const base = map(120,80,(x,y) => x<60 ? [70,120,80,255] : [130,90,60,255]);
const resized = map(240,160,(x,y) => x<120 ? [70,120,80,255] : [130,90,60,255]);
const tinted = map(120,80,(x,y) => x<60 ? [82,132,92,255] : [142,102,72,255]);
const drawn = map(120,80,(x,y) => ((x+y)%8<4) ? [180,110,45,255] : [35,145,185,255]);
const white = map(120,80,() => [255,255,255,255]);

test('provider PNG response is not a new artwork if it merely copies, rescales or tints the source', async () => {
  assert.equal((await verifyArtwork(base,base,'gemini')).status,'unchanged');
  assert.equal((await verifyArtwork(base,resized,'gemini')).status,'unchanged');
  assert.equal((await verifyArtwork(base,tinted,'gemini')).status,'filtered-only');
  assert.equal((await verifyArtwork(base,drawn,'gemini')).status,'redrawn');
  assert.equal((await verifyArtwork(base,white,'gemini')).status,'rejected');
  assert.equal((await verifyArtwork(base,Buffer.from('bad PNG'),'openai')).status,'rejected');
  assert.equal((await verifyArtwork(base,map(80,80,() => [40,50,60,255]),'gemini')).status,'rejected');
});
test('painting only the protected area is not a successful paid redraw', async () => {
  const mask=map(120,80,(x) => [0,0,0,x<60?255:0]);
  const outside=map(120,80,(x) => x<60?[220,10,40,255]:[130,90,60,255]);
  assert.equal((await verifyArtwork(base,outside,'gemini',mask)).status,'unchanged');
  assert.equal((await verifyArtwork(base,drawn,'gemini',mask)).status,'redrawn');
});
test('legacy provider completion and successful raw redraw never certify final assembly or gallery persistence', () => {
  const job={uid:'owner',siteId:'garden2',status:'complete',engine:'gemini',sheets:[{key:'planting',status:'done',outputPath:'renders/owner/job/output-planting.png',artwork:{status:'redrawn'}}]};
  assert.equal(jobSummary('job',job).status,'unverified');
  const raw=jobSummary('job',job,{planting:{status:'redrawn'}});
  assert.equal(raw.status,'awaiting-finishing');
  assert.equal(raw.finalMapVerified,false);
  assert.equal(raw.galleryPersistence,'not-confirmed');
  const failed=jobSummary('job',{...job,status:'failed',sheets:[{key:'planting',status:'error'}]},{planting:{status:'unchanged'}});
  assert.equal(failed.status,'unchanged');
  assert.equal(failed.sheets[0].providerCompleted,true);
  assert.equal(failed.sheets[0].rawOutputAvailable,false);
  assert.equal(jobSummary('job',{...job,status:'error',sheets:[{key:'planting',status:'queued'}]}).status,'failed');
});

test('inspection rechecks garden access and derives every private artifact path before reading', async () => {
  const {inspectRenderArtwork} = await import('../functions/src/connector/render-artwork.ts');
  const {AttachmentPreview} = await import('../functions/src/connector/image-response.ts');
  const owner='fixture-owner', jobId='fixture-job', root=`renders/${owner}/${jobId}`;
  const job={uid:owner,siteId:'garden2',engine:'gemini',sheets:[{key:'planting',status:'done',inputPath:'renders/another-owner/private/input-planting.jpg',outputPath:`${root}/output-planting.png`}]};
  const objects: Record<string,Buffer>={[`${root}/input-planting.jpg`]:base,[`${root}/output-planting.png`]:resized};
  const reads:string[]=[];
  let permitted=true;
  const store={db:{collection:()=>({doc:()=>({get:async()=>({data:()=>job})})})},
    requireSite:async (_c:unknown,site:string)=>{assert.equal(site,'garden2');if(!permitted)throw new Error('garden denied');},
    bucket:()=>({file:(path:string)=>{reads.push(path);return {getMetadata:async()=>[{size:objects[path].length}],download:async()=>[objects[path]]};}}),
  } as unknown as Parameters<typeof inspectRenderArtwork>[0];
  const ctx=(uid:string)=>({grant:{uid}}) as Parameters<typeof inspectRenderArtwork>[1];
  await assert.rejects(inspectRenderArtwork(store,ctx('another-owner'),jobId,'planting'),/not found/i);
  permitted=false;
  await assert.rejects(inspectRenderArtwork(store,ctx(owner),jobId,'planting'),/garden denied/);
  assert.deepEqual(reads,[]);
  permitted=true;
  const actual=await inspectRenderArtwork(store,ctx(owner),jobId,'planting','output');
  assert.ok(actual instanceof AttachmentPreview);
  assert.equal(actual.details.finalMapVerified,false);
  assert.equal(actual.details.previewKind,'raw-artwork-not-final-map');
  assert.equal(actual.mimeType,'image/png');
  const preview=PNG.sync.read(Buffer.from(actual.data,'base64'));
  assert.deepEqual([preview.width,preview.height],[240,160]);
  assert.equal((actual.details.artwork as {status:string}).status,'unchanged');
  assert.deepEqual(reads,[`${root}/input-planting.jpg`,`${root}/output-planting.png`]);
  job.sheets[0].outputPath='renders/another-owner/private/output-planting.png';
  await assert.rejects(inspectRenderArtwork(store,ctx(owner),jobId,'planting'),/Only retained PNG/);
  assert.equal(reads.length,2);
});

import { approvalDigest, checkApproval, mapModel, quoteMaps } from '../functions/src/map-batch.ts';
import { assertBatchCapacity } from '../functions/src/render-quotas.ts';
import { RENDER_SHEET_KEYS } from '../functions/src/render-job-contract.ts';

const samplePack = {
  siteId:'garden-a', packId:'prepared', designRevision:'a'.repeat(64), style:'precision_atlas',
  imagery:'photo', imageDigest:'b'.repeat(64), view:'overhead' as const,
  sheets:RENDER_SHEET_KEYS.map(key=>({key,sha256:'c'.repeat(64)})),
  guides:RENDER_SHEET_KEYS.map(key=>({key:key as string,sha256:'9'.repeat(64),features:['Key: '+key]})),
};
const rate = {model:mapModel('gemini','high'), estimateMicros:10, ceilingMicros:20, validUntil:100};
test('one quote counts every distinct sheet, respects worker limits and fails closed before any spend',()=>{
  const keys=[...RENDER_SHEET_KEYS];
  const q=quoteMaps(samplePack,keys,'gemini','high',rate,1);
  assert.deepEqual(q.jobs.map(j=>j.length),[5,4]);
  assert.equal(q.ceilingMicros,180);
  assert.throws(()=>assertBatchCapacity('ordinary',q.count,q.jobs.length,{},0),/quota/);
  assert.throws(()=>assertBatchCapacity('ordinary',2,1,{sheets:7},0),/quota/);
  assert.throws(()=>assertBatchCapacity('ordinary',1,1,{},4,4),/quota/);
  assert.doesNotThrow(()=>assertBatchCapacity('ordinary',3,1,{},0));
  for (const tariff of [undefined,{...rate,validUntil:1},{...rate,ceilingMicros:0},{...rate,model:'other'}])
    assert.throws(()=>quoteMaps(samplePack,keys,'gemini','high',tariff,1));
  assert.throws(()=>quoteMaps(samplePack,['water','water'],'gemini','high',rate,1));
});
test('spending approval cannot transfer to another account, grant, sheet, engine, revision or image',()=>{
  const q=quoteMaps(samplePack,['water'],'gemini','high',rate,1);
  const id=approvalDigest('a','g',q,80);
  const valid=(digest:string,limit=20,now=2)=>checkApproval(q,digest,id,limit,80,now);
  valid(id);
  assert.throws(()=>valid(id,19));
  assert.throws(()=>valid(id,20,80));
  assert.throws(()=>valid(approvalDigest('b','g',q,80)));
  assert.throws(()=>valid(approvalDigest('a','g2',q,80)));
  for (const changed of [{siteId:'garden-b'},{engine:'openai' as const},{style:'watercolour'},
    {sheets:[samplePack.sheets[0]]},{imageDigest:'new'},{designRevision:'other'},{ceilingMicros:21}])
    assert.throws(()=>valid(approvalDigest('a','g',{...q,...changed},80)));
});

import { calculateStyleSheetSize, photoComparisonPlacement } from '../lib/reference-presentation.ts';

test('photo comparison stays inside the measured map, clear of the legend and label gutters', () => {
  const photo = { width: 1080, height: 920 };
  const page = calculateStyleSheetSize(photo.width, photo.height);
  assert.deepEqual(photoComparisonPlacement('planting', photo, page.W, page.H), { x:page.gutter, width:photo.width });
  assert.deepEqual(photoComparisonPlacement('all', photo, page.W-page.gutter, page.H), { x:0, width:photo.width });
  assert.equal(photoComparisonPlacement('all', photo, page.W, page.H), null);
  assert.equal(photoComparisonPlacement('planting', photo, page.W, page.H-1), null);
  const reference = { ...photo, sha256:'d'.repeat(64) };
  const quote = quoteMaps({ ...samplePack, reference }, ['water'], 'gemini', 'high', rate, 1);
  assert.notEqual(approvalDigest('a','g',quote,80),
    approvalDigest('a','g',{ ...quote, reference:{ ...reference, sha256:'e'.repeat(64) } },80));
});

test('a relocated key can trigger the erasure check without making the rejected Studio page a finished map', async () => {
  const { reviewablePage } = await import('../functions/src/artwork-verification.ts');
  const left = map(120,80,x=>x<40 ? [50,80,40,255] : [255,255,255,255]);
  const right = map(120,80,x=>x>=80 ? [50,80,40,255] : [255,255,255,255]);
  for (const engine of ['openai','gemini']) {
    const evidence = await verifyArtwork(left,right,engine,undefined,true);
    assert.equal(evidence.status,'rejected');
    assert.equal(reviewablePage('ai-page',false,evidence),true);
    assert.equal(reviewablePage('hybrid',false,evidence),false);
    assert.equal(reviewablePage('ai-page',true,evidence),false);
    assert.equal(reviewablePage('ai-page',false,await verifyArtwork(left,left,engine,undefined,true)),false);
    assert.equal(reviewablePage('ai-page',false,await verifyArtwork(left,Buffer.from('bad'),engine,undefined,true)),false);
    const summary = jobSummary('job',{uid:'a', status:'failed',sheets:[{key:'all',status:'error',resultKind:'ai-page'}]},
      {all:{...evidence,reviewAvailable:true}});
    assert.equal(summary.status,'rejected');
    assert.equal(summary.finalMapVerified,false);
    assert.equal(summary.sheets[0].mapId,null);
    assert.match(summary.next,/flagged page/);
  }
});

import { planGuide } from '../lib/ai-render/illustration-guide.ts';
import { wholePageSettings } from '../lib/ai-render/whole-page.ts';
import { aiPageSpec } from '../lib/ai-page.ts';

test('specialist pages do not request the whole garden when selecting one layer', () => {
  for (const [key, detail] of Object.entries({
    base: 'Existing site only', sector: 'sun paths', zones: 'effort zones', water: 'drip row',
    earthworks: 'basin pits', planting: 'outlines unfilled', structures: 'access routes',
    implementation: 'hold point',
  })) {
    const studio = aiPageSpec(key, 'Translated title', 'reference', 'guide', 'ink', 'paper', []);
    const batch = wholePageSettings('Translated title', 'ink', 'paper', [], 'overhead', key);
    assert.equal(studio.prompt, batch.prompt);
    // Studio submits the exact sheet for comparison and the guide for painting, never one for both.
    assert.equal(studio.compositeDataUrl, 'reference');
    assert.equal(studio.guideDataUrl, 'guide');
    assert.ok(batch.prompt.includes(detail), key);
    assert.match(batch.prompt, /one continuous fence: paint them joined/);
    assert.doesNotMatch(batch.prompt, /Reillustrate the ground, roofs, planting, paths and water system/);
    if (key !== 'zones') assert.doesNotMatch(batch.prompt, /effort zones/);
    if (key !== 'planting') assert.doesNotMatch(batch.prompt, /species codes/);
  }
});
import { calculateBoundaryPresentationLayout } from '../lib/reference-presentation.ts';

test('a whole-plan aerial keeps the bend in an existing swale and leaves the entire key unpainted',()=>{
  const frame={imgW:960,imgH:640,centerLat:0,centerLng:0,zoom:17,mPerPx:1,satDataUrl:null};
  const boundary:[number,number][]=[[0.2,0.2],[0.8,0.2],[0.8,0.8],[0.2,0.8]];
  const scene:Parameters<typeof planGuide>[0]={
    frame,outputScale:2,placeName:'Test Crèche',refLayers:{boundary,house:[],driveway:[]},
    state:{zones:[],lines:[{id:'one',kind:'swale',status:'existing',points:[[0.3,0.3],[0.5,0.5],[0.7,0.3]]}],
      items:[{id:'bed',defId:'raised_bed',x:0.5,y:0.5,rot:90,wM:1,hM:8,note:'private'}]},
  };
  const saved=JSON.stringify(scene);
  const crop=calculateBoundaryPresentationLayout(boundary,frame,2)!;
  const size=calculateStyleSheetSize(crop.imgW*2,crop.imgH*2);
  const width=size.W-size.gutter;
  const {marks,features,mapW,mapH}=planGuide(scene,width,size.H);
  assert.equal(JSON.stringify(scene),saved);
  assert.equal(marks[1].close,false);
  assert.equal(marks[1].points.length,3);
  assert.ok(Math.abs(marks[1].points[1][0]-mapW/2)<0.001);
  assert.ok(Math.abs(marks[1].points[1][1]-mapH/2)<0.001);
  assert.ok(marks.every(m=>m.points.every(([x,y])=>x>=0&&x<mapW&&y>=0&&y<mapH)));
  assert.ok(mapW<width);
  assert.equal(marks[2].proposed,true);
  assert.ok(Math.abs(marks[2].points[0][0]-marks[2].points[1][0])<0.001);
  assert.match(features.join(' '),/Existing swale \(1\)/);
  assert.doesNotMatch(features.join(' '),/private|staple garden/i);
  assert.throws(()=>planGuide(scene,width+1,size.H),/frames disagree/);
  const runs = planGuide({...scene,state:{...scene.state,lines:[
    {id:'open',kind:'fence',status:'existing',points:[[.3,.3],[.5,.5],[.7,.3]]},
    {id:'pond',kind:'fence',status:'proposed',points:[[.4,.4],[.6,.6],[.6,.4],[.4,.4]]},
  ]}},width,size.H);
  assert.match(runs.features.join(' '), /Existing fence \(1\) [\d.,]+ to 50.0,50.0 to [\d.,]+/);
  assert.match(runs.features.join(' '), /Proposed fence \(1\) ([\d.,]+) to [\d.,]+ to [\d.,]+ to \1/);
});

// Every sheet now needs its own guide. Before, all but Whole design were quoted with none, which
// sent the finished technical drawing to be traced. A set from that time can still buy Whole
// design with the guide it was frozen with, and nothing else.
test('the approved drawing guide cannot be exchanged or leaked to a different sheet',()=>{
  const guide={sha256:'7'.repeat(64),features:['Existing swale (1) 25,50 to 55,55']};
  const pack={...samplePack,guides:undefined,style:'photo_plan',guide};
  const price=quoteMaps(pack,['all'],'gemini','high',rate,1);
  assert.deepEqual(price.guides,[{key:'all',...guide}]);
  assert.throws(()=>quoteMaps(pack,['water'],'gemini','high',rate,1),/Prepare the sheets again/);
  const water={key:'water',sha256:'6'.repeat(64),features:['Key: Swale']};
  const both={...pack,guide:undefined,guides:[{key:'all',...guide},water]};
  assert.deepEqual(quoteMaps(both,['water'],'gemini','high',rate,1).guides,[water]);
  const id=approvalDigest('a','g',price,80);
  for(const other of [[],[{...price.guides[0],sha256:'8'.repeat(64)}],[{...price.guides[0],features:['another drawing']}],[{...price.guides[0],key:'water'}]]){
    assert.notEqual(approvalDigest('a','g',{...price,guides:other},80),id);
  }
  const plan=wholePageSettings('Whole design','photo plan','photo',guide.features,'overhead');
  assert.match(plan.prompt,/Existing swale/);
  assert.match(plan.prompt,/empty paper at right/);
  assert.match(plan.prompt,/one continuous fence: paint them joined/);
  assert.match(plan.prompt,/gate standing half open/);
  assert.match(plan.prompt,/downhill side/);
  assert.doesNotMatch(plan.prompt,/garden fill the available map panel/);
  assert.doesNotMatch(plan.prompt,/supplied exact plan/);
  assert.equal(plan.geometryLock,false);
  assert.throws(()=>wholePageSettings('Whole design','photo plan','photo',['x'.repeat(16000)],'overhead'));
});

import { paperSheetCanvas, calculateSheetLegendPlacement } from '../lib/reference-presentation.ts';

test('a printed Photo Plan aligns the aerial and all its marks after Studio adds paper margins',()=>{
  // The unpadded map used to pass the unit test while every real padded masterplan was refused.
  // Include a full-width plot where the paper also adds space above and below the map.
  for(const outputScale of [2,3]) for(const inset of [0,0.3]){
    const frame={imgW:960,imgH:640,centerLat:0,centerLng:0,zoom:17,mPerPx:1,satDataUrl:null};
    const b=1-inset;
    const boundary:[number,number][]=[[inset,inset],[b,inset],[b,b],[inset,b]];
    const scene:Parameters<typeof planGuide>[0]={frame,outputScale,refLayers:{boundary,house:[],driveway:[]},
      state:{items:[],zones:[],lines:[{id:'one',kind:'swale',points:[[0.4,0.45],[0.5,0.5],[0.6,0.45]]}]}};
    const crop=calculateBoundaryPresentationLayout(boundary,frame,outputScale)??frame;
    const photo={width:crop.imgW*outputScale,height:crop.imgH*outputScale};
    const size=calculateStyleSheetSize(photo.width,photo.height);
    const sheet=calculateSheetLegendPlacement(size,{includeLabelGutters:false});
    const paper=paperSheetCanvas(Math.max(sheet.W,size.W),sheet.H);
    const guide=planGuide(scene,paper.width,paper.height);
    assert.ok(guide.mapX>0);
    if(!inset) assert.ok(guide.mapY>0);
    assert.equal(guide.mapX+guide.mapW+sheet.legendWidth,paper.width);
    assert.equal(guide.mapY,Math.round((paper.height-photo.height)/2));
    assert.deepEqual(photoComparisonPlacement('all',photo,paper.width,paper.height),
      {x:guide.mapX,y:guide.mapY,...photo});
    const raw=planGuide(scene,sheet.W,sheet.H);
    assert.deepEqual(guide.marks,raw.marks);
    assert.deepEqual(guide.features,raw.features);
    assert.throws(()=>planGuide(scene,paper.width+1,paper.height),/frames disagree/);
    assert.throws(()=>planGuide(scene,paper.width,paper.height+1),/frames disagree/);
  }
});

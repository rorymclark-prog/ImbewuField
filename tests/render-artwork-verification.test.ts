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

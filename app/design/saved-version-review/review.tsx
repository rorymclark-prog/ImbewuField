'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import SavedVersionCanvas, { type SavedVersionReader, type SavedVersionSelection } from '@/components/design/SavedVersionCanvas';
import { readVersion, readVersionIndex, type VersionEntry } from '@/lib/design-versions';
import { historicalBaseView, type DesignCanvasState } from '@/lib/design-canvas';
import { fitPhotoRegistration } from '@/lib/assistant-registration';
import { originalChecksum, type OriginalPhoto, type PhotoDraft } from '@/lib/studio-photo-history';
import fixture from '../../../tests/fixtures/saved-version-review.json';

const syntheticUser = { uid:'synthetic-review-only', async getIdToken():Promise<string> {
  throw Error('A synthetic review must never request an account token.');
} };

function photoPixels(second:boolean) {
  const canvas=document.createElement('canvas');
  canvas.width=960; canvas.height=640;
  const ctx=canvas.getContext('2d');
  if (!ctx) throw Error('Could not construct the synthetic original.');
  ctx.fillStyle=second?'#7c8b56':'#8c9059';ctx.fillRect(0,0,960,640);
  // Deterministic field texture, path and roof landmarks, not a photograph of any garden.
  let seed=second?29:19;
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  for(let i=0;i<8000;i++){
    ctx.fillStyle=i%3?'#3f5b2a25':'#d7c18d40';
    ctx.fillRect(rnd()*960,rnd()*640,3+rnd()*14,1+rnd()*5);
  }
  ctx.fillStyle='#beae86';ctx.fillRect(0,500,960,60);ctx.fillRect(55,0,60,500);
  ctx.fillStyle='#505c45';ctx.fillRect(second?765:135,65,112,65);
  ctx.fillStyle='#d5cec2';ctx.fillRect(second?760:130,55,112,65);
  for(let i=0;i<24;i++){
    const x=180+rnd()*700,y=370+rnd()*100;
    ctx.beginPath();ctx.fillStyle='#315b39';ctx.arc(x,y,10+rnd()*12,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.fillStyle='#698048';ctx.arc(x-4,y-4,9,0,Math.PI*2);ctx.fill();
  }
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not encode the fixture.')),'image/png'));
}

async function prepare(garden:string) {
  const second=garden==='b';
  const siteId=second?'site:-31.50000,31.50000':fixture.first.siteId;
  const placeId='synthetic-'+garden;
  const plans=[fixture.first,fixture.second].map(raw=>{
    const cloned=structuredClone(raw) as unknown as DesignCanvasState;
    if(second) {
      cloned.siteId=siteId;
      cloned.frame={...cloned.frame,centerLat:-31.5,centerLng:31.5};
      for(const row of cloned.items) row.x=1-row.x;
      for(const row of [...cloned.zones,...cloned.lines]) row.points=row.points.map(([x,y])=>[1-x,y]);
    }
    return cloned;
  });
  const shifted=structuredClone(plans[1]);
  shifted.rev=3;shifted.frame={...shifted.frame,zoom:shifted.frame.zoom+1,mPerPx:shifted.frame.mPerPx/2};
  plans.push(shifted);
  const versions=await Promise.all(plans.map(async (plan,i)=>{
    const canvasJson=JSON.stringify(plan);
    const revision=await originalChecksum(new Blob([canvasJson]));
    const entry:VersionEntry={id:(second?['d','e','f']:['a','b','c'])[i].repeat(64),siteId,placeId,
      name:['Original fixture','Future fixture','Mismatched frame fixture'][i],createdAt:plan.updatedAt,
      revision,sourceRevision:revision,rev:plan.rev??0,author:'studio',items:plan.items.length,zones:plan.zones.length,lines:plan.lines.length};
    return {entry,canvasJson};
  }));
  const entries=readVersionIndex({entries:versions.map(row=>row.entry)},siteId,placeId);
  const frame=plans[0].frame;
  const blob=await photoPixels(second),checksum=await originalChecksum(blob);
  const asset:OriginalPhoto={id:(second?'9':'8').repeat(64),siteId,name:'synthetic_2022-06-15.png',size:blob.size,mime:'image/png',sha256:checksum};
  const registration:PhotoDraft={...fitPhotoRegistration([
    {source:[0,0],target:[0,0]},{source:[960,0],target:[960,0]},{source:[0,640],target:[0,640]}
  ],960,640,960,640),id:(second?'7':'6').repeat(64),assetId:asset.id,siteId,sourceWidth:960,sourceHeight:640,
    sourceSha256:checksum,targetFrame:frame,purpose:'historical-site-evidence',status:'needs-visual-review',note:'Identity fixture, not a survey.'};
  const reader:SavedVersionReader={
    async list(id){if(id!==siteId)throw Error('Wrong fixture garden.');return entries;},
    async open(entry){
      const version=versions.find(row=>row.entry.id===entry.id);
      if(!version||entry.siteId!==siteId)throw Error('Wrong fixture version.');
      const raw=readVersion(version,entry);
      if(await originalChecksum(new Blob([raw]))!==entry.revision)throw Error('Fixture revision changed.');
      return JSON.parse(raw) as DesignCanvasState;
    },
    photos:{
      async list(id){if(id!==siteId)throw Error('Wrong fixture garden.');return {registrations:[registration],assets:[asset],frame:shifted.frame};},
      async original(value){if(value.id!==asset.id||value.siteId!==siteId)throw Error('Wrong fixture original.');return blob;}
    }
  };
  return {reader,entries,asset,flight:registration.id,originalRevision:entries[0].revision};
}

type Fixture=Awaited<ReturnType<typeof prepare>>;

export default function SavedVersionReview(){
  const params=useSearchParams();
  if(params.get('layout')==='split') return <main style={{display:'flex',flexWrap:'wrap',gap:12,padding:12,height:'100dvh',boxSizing:'border-box',overflow:'auto'}}>
    <iframe title="Split-screen saved design review" src="/design/saved-version-review?garden=b"
      style={{width:'min(680px, 100%)',height:'calc(100dvh - 24px)',border:'1px solid #758775',boxSizing:'border-box'}}/>
    <aside style={{flex:1,minWidth:160}}><h1>Split-screen review</h1>
      <p>Garden B in a narrow viewport. Synthetic data only.</p><a href="?garden=b">Open full-width fixture</a></aside>
  </main>;
  return <FixtureViewer/>;
}

function FixtureViewer(){
  const params=useSearchParams(), garden=params.get('garden')==='b'?'b':'a';
  const flight=params.get('flight');
  const [base,setBase]=useState(false);
  const [data,setData]=useState<Fixture>();
  const [selection,setSelection]=useState<SavedVersionSelection|null>(null);
  const [error,setError]=useState('');
  const opener=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    let live=true;
    setData(undefined);setSelection(null);setError('');
    prepare(garden).then(async next=>{
      if(!live)return;setData(next);
      const id=new URLSearchParams(location.search).get('versionId');
      const entry=next.entries.find(value=>value.id===id);
      if(entry){
        const plan=await next.reader.open(entry);
        if(live)setSelection({entry,plan});
      }else if(id)setError('That fixture version is unavailable.');
    }).catch(e=>{if(live)setError(e instanceof Error?e.message:'Fixture could not load.');});
    return()=>{live=false};
  },[garden]);
  async function open(){
    if(!data)return;
    const entry=data.entries[0],plan=await data.reader.open(entry);
    setSelection({entry,plan});
    const url=new URL(location.href);
    url.searchParams.set('versionId',entry.id);url.searchParams.set('flight',data.flight);
    window.history.replaceState(null,'',url.pathname+url.search);
  }
  function close(){
    setSelection(null);
    const url=new URL(location.href);url.searchParams.delete('versionId');
    window.history.replaceState(null,'',url.pathname+url.search);
    requestAnimationFrame(()=>opener.current?.focus());
  }
  return <main style={{padding:24,maxWidth:760,margin:'0 auto'}}>
    <h1>Saved design · synthetic visual review</h1>
    <p>Preview-only fixtures. No account, garden data, real photograph, paid imagery or edits.</p>
    <p>Switch test garden: <a href="?garden=a">Garden A</a> · <a href="?garden=b">Garden B</a> · <a href="?layout=split">Split-screen review</a></p>
    {error&&<p role="alert">{error}</p>}
    {data?<><p>Garden {garden.toUpperCase()} · working revision 4 (fixture only)</p>
      <p>Original fixture revision: <code>{data.originalRevision.slice(0,12)}</code><br/>Photo checksum: <code>{data.asset.sha256.slice(0,12)}</code></p>
      <button type="button" onClick={()=>{setBase(true);void open();}}>Check dated base</button>
      <button type="button" ref={opener} onClick={()=>void open()}>Open registered photo and saved design</button>
    </>:<p>Preparing synthetic original…</p>}
    {data&&selection&&base&&<SavedVersionCanvas key={garden+'-base'} reader={data.reader}
      initial={{entry:selection.entry,plan:historicalBaseView(selection.plan)}} user={syntheticUser}
      baseYear="2022" flight="" currentFrame={null} navigation={<strong>Synthetic garden · 2022 · Read only</strong>}
      selected={()=>{}} close={()=>setBase(false)}/>}
    {data&&selection&&!base&&<SavedVersionCanvas key={garden} reader={data.reader}
      initial={selection} user={syntheticUser} flight={flight??data.flight} currentFrame={null}
      selected={setSelection} close={close}/>}
  </main>;
}

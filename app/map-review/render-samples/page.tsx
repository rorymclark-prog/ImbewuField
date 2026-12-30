'use client';

import { useState, useEffect, useRef } from 'react';

import { photoComparisonPlacement } from '@/lib/reference-presentation';
import styles from '../review.module.css';

type MapPage = {
  id: string;
  sheetKey: string;
  siteId: string;
  designRevision: string;
  imagery: string;
  engine: string;
  model: string;
  style: string;
  view: string;
  quality: string;
  sourceSha256: string;
  width: number;
  height: number;
  downloadUrl: string;
  originalUrl?: string;
  referenceUrl?: string;
  reference?: { width: number; height: number; sha256: string };
};
type Approval = {
  digest: string;
  expiresAt: number;
  approved: boolean;
  submitted: boolean;
  quote: {
    model: string;
    engine: string;
    count: number;
    style: string;
    view: string;
    quality: string;
    imagery: string;
    siteId: string;
    designRevision: string;
    revisionNumber?: number;
    estimateMicros: number;
    ceilingMicros: number;
    sheets: { key: string }[];
  };
};
const money = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 }).format(
    n / 1e6,
  );

function CompareMaps({ maps }: { maps: MapPage[] }) {
  const [zoom, setZoom] = useState(1);
  const [split, setSplit] = useState(50);
  const [slide, setSlide] = useState(false);
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState(1);
  const [offset, setOffset] = useState([0, 0]);
  const start = useRef<number[] | null>(null);
  const w = maps[0].width / 2;
  const band = Math.max(32, Math.ceil(w * 0.06));
  const h = maps[0].height - band;
  const [unavailable, setUnavailable] = useState(false);
  const primary = maps[0];
  const photo =
    primary.reference && primary.referenceUrl
      ? photoComparisonPlacement(primary.sheetKey, primary.reference, w, h)
      : null;
  const choices = [
    'Exact Studio map',
    ...maps.map((m) => (m.engine === 'openai' ? 'GPT illustration' : 'Gemini illustration')),
  ];
  function panel(side: number) {
    const m = maps[Math.max(0, side - 1)];
    const reference = side === -1 && photo;
    return (
      <div className={styles.frame} style={{ aspectRatio: w + '/' + h }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            transform: `translate(${offset[0]}px,${offset[1]}px) scale(${zoom})`,
          }}
        >
          {/* Never display the last layer with the new crop or provider label while its PNG loads. */}
          {reference ? (
            <img
              key={primary.referenceUrl}
              alt="Saved design on the registered photo"
              draggable={false}
              src={primary.referenceUrl}
              referrerPolicy="no-referrer"
              onError={() => setUnavailable(true)}
              style={{
                position: 'absolute',
                top: 0,
                left: (100 * reference.x) / w + '%',
                width: (100 * reference.width) / w + '%',
                height: '100%',
                maxWidth: 'none',
              }}
            />
          ) : (
            <img
              key={m.downloadUrl}
              alt={choices[side]}
              onError={() => setUnavailable(true)}
              draggable={false}
              src={m.downloadUrl}
              referrerPolicy="no-referrer"
              style={{
                position: 'absolute',
                left: side ? '-100%' : 0,
                top: (-100 * band) / h + '%',
                width: '200%',
                height: (m.height / h) * 100 + '%',
                maxWidth: 'none',
              }}
            />
          )}
        </div>
      </div>
    );
  }
  return (
    <section>
      <div className={styles.controls}>
        {[left, right].map((v, i) => (
          <select
            key={i}
            aria-label={i ? 'Right layer' : 'Left layer'}
            value={v}
            onChange={(e) => (i ? setRight : setLeft)(Number(e.target.value))}
          >
            {photo && <option value={-1}>Design on registered photo</option>}
            {choices.map((name, k) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        ))}
        {primary.view === 'overhead' && (
          <button onClick={() => setSlide(!slide)}>{slide ? 'Side by side' : 'Compare with slider'}</button>
        )}
        <button
          onClick={() => {
            setZoom(1);
            setOffset([0, 0]);
          }}
        >
          Reset view
        </button>
      </div>
      {unavailable && <p role="alert">An image is unavailable. Reload to renew the private links.</p>}
      {primary.view === 'oblique' && <p>Perspective artwork cannot be aligned with the overhead plan.</p>}
      <label>
        Zoom {zoom.toFixed(1)}×{' '}
        <input
          type="range"
          min="1"
          max="6"
          step=".1"
          value={zoom}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (next < zoom) setOffset([0, 0]);
            setZoom(next);
          }}
        />
      </label>
      <div
        className={styles.stage}
        style={{ gridTemplateColumns: slide ? '1fr' : '1fr 1fr' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = [e.clientX - offset[0], e.clientY - offset[1]];
        }}
        onPointerMove={(e) => {
          if (!start.current || zoom <= 1) return;
          const frame = e.currentTarget.firstElementChild?.getBoundingClientRect();
          if (!frame) return;
          const bounded = (n: number, extent: number) => {
            const edge = (extent * (zoom - 1)) / 2;
            return Math.max(-edge, Math.min(edge, n));
          };
          setOffset([
            bounded(e.clientX - start.current[0], frame.width),
            bounded(e.clientY - start.current[1], frame.height),
          ]);
        }}
        onLostPointerCapture={() => {
          start.current = null;
        }}
      >
        {panel(left)}
        <div
          style={
            slide ? { position: 'absolute', inset: 0, clipPath: `inset(0 0 0 ${split}%)` } : { minWidth: 0 }
          }
        >
          {panel(right)}
        </div>
        {slide && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: split + '%',
              borderLeft: '2px solid #fff',
              boxShadow: '0 0 3px #111',
            }}
          />
        )}
      </div>
      {slide && (
        <label>
          Divider{' '}
          <input
            type="range"
            min="0"
            max="100"
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
          />
        </label>
      )}
      <p>
        Drag to pan both views. Check counts, paths, boundaries and names against the exact map. Illustrations
        are for review only.
      </p>
      <div className={styles.controls}>
        {maps.map((m) => (
          <div className={styles.controls} key={m.id}>
          {m.originalUrl && <a href={m.originalUrl} referrerPolicy="no-referrer">
            Download {m.engine === 'openai' ? 'GPT' : 'Gemini'} original AI page
          </a>}
          <a href={m.downloadUrl} referrerPolicy="no-referrer">
            Download {m.engine === 'openai' ? 'GPT' : 'Gemini'} comparison PNG
          </a>
          </div>
        ))}
      </div>
      <small>Private links last five minutes. Reload this page to refresh them.</small>
    </section>
  );
}


const drawing={siteId:'example',frame:{centerLat:0,centerLng:0,imgW:640,imgH:420,mPerPx:1,zoom:18},items:[],lines:[],zones:[]} as unknown as DesignCanvasState;
const listStudioVersions=async (_uid:string,_site:string)=>[{id:'test',rev:1,name:'Example base'} as VersionEntry];
const openStudioVersion=async (_uid:string,_entry:VersionEntry)=>({...drawing,items:[{id:'gate',label:'Example gate',status:'existing',defId:'gate',x:0.1,y:0.4}]}) as unknown as DesignCanvasState;
import type { VersionEntry } from '@/lib/design-versions';
import type { DesignCanvasState } from '@/lib/design-canvas';
import { ELEMENTS_BY_ID } from '@/lib/design-elements';
import { baseCandidates, withBaseLandmarks, type Landmark } from '@/lib/ai-page';
import { MAX_RENDER_SHEETS_PER_JOB } from '@/lib/render-job-contract';

interface Props {
  uid: string;
  state: DesignCanvasState;
  choices: { no: string; label: string }[];
  details: string;
  close(): void;
  prepare(drawing: DesignCanvasState, sheets: string[]): Promise<{
    pages: { image: string; label: string }[];
    submit(): Promise<void>;
  }>;
}

const action = { padding: '10px 14px', borderRadius: 12, border: '1px solid #708575', fontWeight: 700 };
const name = (id: string) => ELEMENTS_BY_ID[id]?.name ?? id;

function AiPageReview({uid, state, choices, details, close, prepare}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<VersionEntry[]>([]);
  const [base, setBase] = useState<{entry: VersionEntry; drawing: DesignCanvasState; options: Landmark[]}>();
  const [ids, setIds] = useState<string[]>([]);
  const [sheets, setSheets] = useState<string[]>(choices.length === 1 ? [choices[0].no] : []);
  const [preview, setPreview] = useState<Awaited<ReturnType<Props['prepare']>>>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let live = true;
    void listStudioVersions(uid, state.siteId).then(entries => { if (live) setVersions(entries); })
      .catch(() => { if (live) setError('Saved versions unavailable. Check the current drawing carefully.'); });
    return () => { live = false; el.close(); };
  }, [uid, state.siteId]);

  async function run(status: string, work: () => Promise<void>) {
    if (busy || submitting.current) return;
    setError(''); setBusy(status);
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not prepare this map.'); }
    finally { setBusy(''); }
  }
  async function load(id: string) {
    setBase(undefined); setIds([]);
    const entry = versions.find(v => v.id === id);
    if (!entry) return;
    const drawing = await openStudioVersion(uid, entry);
    setBase({ entry, drawing, options: baseCandidates(state, drawing, name) });
  }
  const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(i => i !== id) : [...list, id];
  const count = preview?.pages.length ?? 0;
  return <dialog ref={dialog} lang="en" aria-labelledby="ai-page-heading" onCancel={e => {
    e.preventDefault(); if (!busy) close();
  }} style={{background:'#fffdf8',color:'#19382b',border:0,borderRadius:18,width:'min(94vw, 940px)',maxHeight:'92dvh',padding:18,boxSizing:'border-box'}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}>
      <h2 id="ai-page-heading" style={{margin:0,fontSize:21}}>{preview ? 'Check the exact reference' : 'AI-generated map'}</h2>
      <button type="button" style={{...action,flexShrink:0,whiteSpace:'nowrap'}} disabled={!!busy} onClick={close}>Close</button>
    </div>
    <p>{details}</p>
    {!preview ? <>
      {choices.length > 1 && <fieldset disabled={!!busy}>
        <legend>Choose up to {MAX_RENDER_SHEETS_PER_JOB} sheets</legend>
        {choices.map(s => <label key={s.no} style={{display:'inline-block',padding:8}}>
          <input type="checkbox" checked={sheets.includes(s.no)} disabled={sheets.length >= MAX_RENDER_SHEETS_PER_JOB && !sheets.includes(s.no)}
            onChange={()=>setSheets(toggle(sheets,s.no))}/> {s.no} · {s.label}
        </label>)}
      </fieldset>}
      <p>Check buildings, trees, gates, fences and access. A photo alone does not identify which features still exist.</p>
      <label style={{display:'block'}}>Include landmarks from a saved base map
        <select style={{display:'block',width:'100%',boxSizing:'border-box',padding:10,marginTop:6}} value={base?.entry.id ?? ''} disabled={!!busy}
          onChange={e => {const id=e.target.value; void run('Checking the saved frame…',()=>load(id));}}>
          <option value="">Current drawing only</option>
          {versions.map(v=><option key={v.id} value={v.id}>{v.name} · R{v.rev}</option>)}
        </select>
      </label>
      {base && <fieldset disabled={!!busy} style={{marginTop:12}}>
        <legend>Existing features from R{base.entry.rev}</legend>
        <p>Only tick features still in place. Check for moved or duplicate features in the preview. Neither drawing changes.</p>
        {!base.options.length && <p>No additional existing landmarks found.</p>}
        {base.options.map(o=><label key={o.id} style={{display:'block',padding:6}}>
          <input type="checkbox" checked={ids.includes(o.id)} onChange={()=>setIds(toggle(ids,o.id))}/> {o.label}
          {o.point && <small> · {Math.round(o.point[0]*100)}% across, {Math.round(o.point[1]*100)}% down</small>}
        </label>)}
      </fieldset>}
      <p>The AI draws the entire page, including its labels and legend. Use the exact map for measurements and planting counts.</p>
      <button type="button" style={action} disabled={!!busy || !sheets.length} onClick={()=>void run('Drawing the reference…',async()=>{
        setPreview(await prepare(base ? withBaseLandmarks(state,base.drawing,ids) : state,sheets));
      })}>Preview exact reference · free</button>
    </> : <>
      <button type="button" style={action} disabled={!!busy} onClick={()=>setZoom(!zoom)}>{zoom?'Fit page':'Enlarge'}</button>
      {preview.pages.map(p=><div key={p.label} style={{overflow:'auto',marginTop:10}}>
        <img src={p.image} alt={p.label} style={{width:zoom?'190%':'100%',maxWidth:'none',display:'block'}}/>
      </div>)}
      <p>Check the crop, labels and landmarks. The selected provider will receive these references and draw the complete page. AI can change text, counts and positions.</p>
      <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
        <button type="button" style={action} disabled={!!busy || submitting.current} onClick={()=>{setPreview(undefined);setError('');}}>Edit selection</button>
        <button type="button" style={{...action,background:'#17452f',color:'white'}} disabled={!!busy || submitting.current} onClick={()=>void run('Submitting…',async()=>{
          submitting.current = true;
          await preview.submit();
          close();
        })}>Generate · {count} paid {count===1?'render':'renders'}</button>
      </div>
    </>}
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}

// Only synthetic component stories. This branch is never a production candidate.
export default function Samples() {
  const [mode,setMode]=useState('compare');
  const [receipt,setReceipt]=useState<Approval>({digest:'test',approved:false,submitted:false,expiresAt:Date.now()+600000,quote:{quality:'low',model:'Fixture only',engine:'openai',count:1,style:'precision_atlas',view:'overhead',imagery:'plain',siteId:'Test garden',designRevision:'a'.repeat(64),estimateMicros:10,ceilingMicros:20,sheets:[{key:'planting'}]}});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [proof,setProof]=useState<{digest:string;key:string;image:string}>();
  const maps=['openai','gemini'].map(engine=>({id:engine,engine,model:'fixture',quality:'low',sheetKey:'planting',siteId:'example',designRevision:'a'.repeat(64),sourceSha256:'test',style:'precision_atlas',imagery:'plain',view:mode==='perspective'?'oblique':'overhead',width:2332,height:490,reference:{width:640,height:420,sha256:'example'},referenceUrl:'/render-samples/photo.png',downloadUrl:'/render-samples/'+engine+'-pair.png',originalUrl:'/render-samples/'+engine+'.png'}));
  const a=mode==='approval'?receipt:undefined,q=a?.quote;
  const m=mode==='compare'||mode==='perspective'?maps[0]:undefined;
  const view={maps};
  return (<main className={styles.root}>
   <small>VISUAL TEST · Synthetic data · No charges or submissions</small>
   <div className={styles.controls}>{['compare','perspective','approval','studio'].map(t=><button key={t} onClick={()=>setMode(t)}>{t}</button>)}</div>
   {mode==='studio'&&<AiPageReview uid="fixture" state={drawing} choices={['Site','Sector','Zones','Water','Earthworks','Planting','Structures','Whole design','Phasing'].map((label,i)=>({label,no:'0'+(i+1)}))} details="Synthetic test · No charges" close={()=>setMode('compare')} prepare={async(_,keys)=>({pages:keys.map(label=>({label,image:'/render-samples/exact.png'})),submit:async()=>{throw Error('Demo only')}})}/>}
   <h1>{m ? 'Compare maps' : 'Review AI maps'}</h1>
      {a && q && (
        <section>
          <h2>
            {q.count} {q.count === 1 ? 'illustration' : 'illustrations'} ·{' '}
            {q.engine === 'openai' ? 'OpenAI' : 'Google Gemini'}
          </h2>
          <p>
            {q.siteId} · {q.revisionNumber != null ? 'R' + q.revisionNumber + ' · ' : ''}
            {q.designRevision.slice(0, 12)}
          </p>
          {q.view === 'overhead' && <p>The AI draws the entire page, including labels and legend. Use the exact sheet for measurements.</p>}
          <p>Inspect the exact sheets before approving</p>
          <div className={styles.controls}>
            {q.sheets.map(({ key }) => (
              <button
                type="button"
                key={key}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setProof(undefined);
                  try {
                    const result = {image:'/render-samples/exact.png'};
                    setProof({ digest: a.digest, key, image: result.image });
                  } catch {
                    setError('This sheet could not be verified. Reload the page before approving.');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {key}
              </button>
            ))}
          </div>
          {proof?.digest === a.digest && (
            <img
              alt={'Exact Studio sheet · ' + proof.key}
              src={proof.image}
              style={{ display: 'block', width: '100%', maxWidth: 960, height: 'auto' }}
            />
          )}
          <p>
            {q.model} · {q.quality} · {q.style.replace(/_/g, ' ')} · {q.view} · {q.imagery}
          </p>
          <h2>Maximum {money(q.ceilingMicros)} USD</h2>
          <p>
            Estimated {money(q.estimateMicros)} USD. Approval expires{' '}
            {new Date(a.expiresAt).toLocaleString('en-ZA', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
              timeZoneName: 'short',
            })}
            .
          </p>
          <p>
            Approval lets this connection send these exact sheets, including imagery and labels, to the named
            provider once. A failed result can still cost money. No automatic retries.
          </p>
          {a.approved ? (
            <strong>
              {a.submitted ? 'Batch submitted' : 'Approved. Return to ChatGPT to submit this batch.'}
            </strong>
          ) : (
            <button
              disabled={busy || Boolean(error)}
              onClick={async () => {
                setBusy(true);
                try {
                  setReceipt({...receipt,approved:true});
                } catch {
                  setError('Approval could not be confirmed. Reload to check before trying again.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Approve up to {money(q.ceilingMicros)} USD
            </button>
          )}
        </section>
      )}
      {m && view?.maps && (
        <>
          <p>
            {m.sheetKey} · {m.style.replace(/_/g, ' ')} · {m.view} · {m.imagery} ·{' '}
            {m.designRevision.slice(0, 12)}
          </p>
          <CompareMaps key={mode} maps={view.maps} />
        </>
      )}
    </main>
  );
}

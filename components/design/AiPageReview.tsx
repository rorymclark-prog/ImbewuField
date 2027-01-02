'use client';
import { useEffect, useRef, useState } from 'react';
import { flaggedSheets, openFlaggedSheet } from '@/lib/render-jobs';
import { useTheme } from '@/lib/theme';
import { listStudioVersions, openStudioVersion } from '@/lib/studio-version-store';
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
  aloneDetails: string;
  /** Provider of a satellite picture nobody has compared with this drawing yet. */
  uncheckedSatellite?: string;
  usePlainPaper(): void;
  lineUpPicture?(): void;
  /** Given when the drawing sits on the farmer's own photo. */
  useOwnPhoto?(): void;
  close(): void;
  prepare(drawing: DesignCanvasState, sheets: string[], savedAlone?: boolean): Promise<{
    pages: { image: string; exact: string; label: string }[];
    /** True only for the one style where the AI letters its own page. */
    ownPage?: boolean;
    submit(): Promise<void>;
  }>;
}

const action = { padding: '10px 14px', borderRadius: 12, border: '1px solid #708575', fontWeight: 700 };
const name = (id: string) => ELEMENTS_BY_ID[id]?.name ?? id;

export default function AiPageReview({uid, state, choices, details, aloneDetails, uncheckedSatellite, usePlainPaper, lineUpPicture, useOwnPhoto, close, prepare}: Props) {
  // The root zoom scales viewport units too. Keep both ends of a tall dialog reachable.
  const { textScale } = useTheme();
  const dialog = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<VersionEntry[]>([]);
  const [base, setBase] = useState<{entry: VersionEntry; drawing: DesignCanvasState; options: Landmark[]}>();
  const [ids, setIds] = useState<string[]>([]);
  const [alone, setAlone] = useState(false);
  const [sheets, setSheets] = useState<string[]>(choices.length === 1 ? [choices[0].no] : []);
  const [preview, setPreview] = useState<Awaited<ReturnType<Props['prepare']>>>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const [zoom, setZoom] = useState(false);
  const [linedUp, setLinedUp] = useState(false);
  const needsLook = !!uncheckedSatellite && !alone && !linedUp;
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
    setBase(undefined); setIds([]); setAlone(false);
    const entry = versions.find(v => v.id === id);
    if (!entry) return;
    const drawing = await openStudioVersion(uid, entry);
    setBase({ entry, drawing, options: baseCandidates(state, drawing, name) });
  }
  const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(i => i !== id) : [...list, id];
  const count = preview?.pages.length ?? 0;
  return <dialog ref={dialog} lang="en" aria-labelledby="ai-page-heading" onCancel={e => {
    e.preventDefault(); if (!busy) close();
  }} style={{background:'#fffdf8',color:'#19382b',border:0,borderRadius:18,width:`min(${94 / textScale}vw, 940px)`,maxHeight:`${92 / textScale}dvh`,overflow:'auto',padding:18,boxSizing:'border-box'}}>
    <div style={{display:'flex',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:12}}>
      <h2 id="ai-page-heading" style={{margin:0,fontSize:21}}>{preview ? 'Check the map before paying' : 'AI-generated map'}</h2>
      <button type="button" style={{...action,flexShrink:0,whiteSpace:'nowrap'}} disabled={!!busy} onClick={close}>Close</button>
    </div>
    <p>{alone ? aloneDetails : details}</p>
    {!preview ? <>
      {choices.length > 1 && !alone && <fieldset disabled={!!busy}>
        <legend>Choose up to {MAX_RENDER_SHEETS_PER_JOB} sheets</legend>
        {choices.map(s => <label key={s.no} style={{display:'inline-block',padding:8}}>
          <input type="checkbox" checked={sheets.includes(s.no)} disabled={sheets.length >= MAX_RENDER_SHEETS_PER_JOB && !sheets.includes(s.no)}
            onChange={()=>setSheets(toggle(sheets,s.no))}/> {s.no} · {s.label}
        </label>)}
      </fieldset>}
      <p>First see a free preview of what the AI will work from. Nothing is charged until you press Generate.</p>
      <details style={{margin:'12px 0'}}>
      <summary style={{cursor:'pointer',minHeight:44,paddingBlock:10,fontWeight:700}}>Use a saved base map</summary>
      <p>Draw a saved map on its own, or borrow buildings, trees, gates and fences that are missing from the current drawing. A photo alone does not identify which features still exist.</p>
      <label style={{display:'block',marginTop:8}}>Saved base map
        <select style={{display:'block',width:'100%',boxSizing:'border-box',padding:10,marginTop:6}} value={base?.entry.id ?? ''} disabled={!!busy}
          onChange={e => {const id=e.target.value; void run('Checking the saved frame…',()=>load(id));}}>
          <option value="">Current drawing only</option>
          {versions.map(v=><option key={v.id} value={v.id}>{v.name} · R{v.rev}</option>)}
        </select>
      </label>
      {base && <label style={{display:'block',padding:'12px 6px',fontWeight:700}}>
        <input type="checkbox" checked={alone} disabled={!!busy} onChange={()=>setAlone(!alone)}/> Draw this saved map on its own
      </label>}
      {alone && <p>Makes the Site sheet from this saved map only, on plain paper. Nothing from the current drawing goes in, and neither drawing changes.</p>}
      {base && !alone && <fieldset disabled={!!busy} style={{marginTop:12}}>
        <legend>Existing features from R{base.entry.rev}</legend>
        <p>Only tick features still in place. Check for moved or duplicate features in the preview. Neither drawing changes.</p>
        {!base.options.length && <p>No additional existing landmarks found.</p>}
        {base.options.map(o=><label key={o.id} style={{display:'block',padding:6}}>
          <input type="checkbox" checked={ids.includes(o.id)} onChange={()=>setIds(toggle(ids,o.id))}/> {o.label}
          {o.point && <small> · {Math.round(o.point[0]*100)}% across, {Math.round(o.point[1]*100)}% down</small>}
        </label>)}
      </fieldset>}
      </details>
      <button type="button" style={action} disabled={!!busy || (!alone && !sheets.length)} onClick={()=>void run('Drawing the reference…',async()=>{
        setPreview(await (alone && base ? prepare(base.drawing,['01'],true)
          : prepare(base ? withBaseLandmarks(state,base.drawing,ids) : state,sheets)));
      })}>Preview exact reference · free</button>
    </> : <>
      <button type="button" style={action} disabled={!!busy} onClick={()=>setZoom(!zoom)}>{zoom?'Fit page':'Enlarge'}</button>
      {preview.pages.map(p=><section key={p.label} aria-label={p.label} style={{marginTop:14}}>
        <h3 style={{margin:0,fontSize:17}}>{p.label}</h3>
        {([[preview.ownPage ? 'Construction guide · sent to the AI' : 'Picture the AI paints over',p.image],[preview.ownPage ? 'Exact map · kept separately, not sent' : 'Your exact map · lines, labels and key go back on top',p.exact]] as const).map(([caption,src])=>
          <figure key={caption} style={{margin:'8px 0 0'}}>
            <figcaption>{caption}</figcaption>
            <div style={{overflow:'auto'}}>
              <img src={src} alt={p.label + ' · ' + caption} style={{width:zoom?'190%':'100%',maxWidth:'none',display:'block'}}/>
            </div>
          </figure>)}
      </section>)}
      {uncheckedSatellite && !alone && <fieldset disabled={!!busy} style={{margin:'14px 0',padding:12,borderRadius:12,border:'2px solid #b4661a'}}>
        <legend style={{fontWeight:700}}>Does the satellite picture line up?</legend>
        <p style={{marginTop:0}}>The {uncheckedSatellite} picture can sit a few metres off. Press Enlarge and look at the house in the exact map. Its outline should follow the roof in the picture. If it does not, the AI may draw things in the wrong place.</p>
        <label style={{display:'block',padding:'8px 0',fontWeight:700}}>
          <input type="checkbox" checked={linedUp} onChange={()=>setLinedUp(!linedUp)}/> The outlines sit on the picture
        </label>
        <p>{useOwnPhoto ? 'If they do not, use your own photo, or plain paper.' : 'If they do not, move the picture first, or leave it out.'}</p>
        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          {lineUpPicture && <button type="button" style={action} onClick={lineUpPicture}>Move the picture</button>}
          {useOwnPhoto && <button type="button" style={action} onClick={useOwnPhoto}>Use my photo instead</button>}
          <button type="button" style={action} onClick={usePlainPaper}>Use plain paper instead</button>
        </div>
      </fieldset>}
      <p>{preview.ownPage
        ? 'Check the crop, placements and landmarks. The selected provider will receive each guide with a list of its features, and paint the complete page. AI can change text, counts and positions.'
        : 'Check that everything is in the right place. The AI paints the ground, plants and materials. The app then draws your exact fences, lines, labels and key on top. Check the painted plants against your exact map.'}</p>
      {needsLook && <p style={{fontWeight:700}}>Tick “The outlines sit on the picture” above before you generate.</p>}
      <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
        <button type="button" style={action} disabled={!!busy || submitting.current} onClick={()=>{setPreview(undefined);setError('');}}>Edit selection</button>
        <button type="button" style={{...action,background:'#17452f',color:'white'}} disabled={!!busy || submitting.current || needsLook} onClick={()=>void run('Submitting…',async()=>{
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

type PrivatePage = Awaited<ReturnType<typeof flaggedSheets>>[number];

export function FlaggedPages({uid,siteId,latest}: {uid:string;siteId:string;latest:string|null}) {
  const [pages,setPages] = useState<PrivatePage[]>([]);
  const [selected,setSelected] = useState<PrivatePage>();
  const [images,setImages] = useState<{exact:string;flagged:string}>();
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const storageKey = 'fp-flagged-pages:' + JSON.stringify([uid,siteId]);
    const ids = new Set<string>();
    if (latest?.startsWith(uid + '_')) ids.add(latest);
    try {
      const earlier = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(earlier)) for (const id of earlier.slice(0,4)) {
        if (typeof id === 'string' && id.startsWith(uid + '_')) ids.add(id);
      }
      if (latest) localStorage.setItem(storageKey,JSON.stringify([...ids].slice(0,4)));
    } catch { /* The active job still works in private browsing. */ }
    void Promise.all([...ids].slice(0,4).map(id => flaggedSheets(uid,siteId,id).catch(() => [])))
      .then(rows => { if (live) setPages(rows.flat()); });
    return () => { live = false; };
  },[uid,siteId,latest]);

  useEffect(() => {
    setFailed(false);
    setImages(undefined);
    if (!selected) return;
    let live = true;
    const urls:string[] = [];
    void openFlaggedSheet(uid,selected).then(data => {
      if (!live) return;
      const exact = URL.createObjectURL(data.exact), flagged = URL.createObjectURL(data.flagged);
      urls.push(exact,flagged);
      setImages({exact,flagged});
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; urls.forEach(url => URL.revokeObjectURL(url)); };
  },[selected,uid]);
  if (!pages.length) return null;
  return <section lang="en" aria-label="Private review" style={{marginBlock:12}}>
    <strong>Check for missing details</strong>
    <p>These AI pages failed the picture check. They are separate from Saved maps. Use only the exact plan for measurements and planting. Opening a review is free.</p>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      {pages.map(page => <button key={page.jobId + '/' + page.key} type="button" style={action}
        aria-pressed={selected === page} onClick={() => {setImages(undefined);setSelected(page === selected ? undefined : page);}}>
        {selected === page ? 'Close' : 'Review'} {page.engine === 'gemini' ? 'Gemini' : 'GPT Image'} · {page.label}
      </button>)}
    </div>
    {selected && (failed ? <p role="alert">Could not verify these images. Check your connection before reopening the review. No new render started.</p>
      : !images ? <p role="status">Checking both images…</p>
      : <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%, 340px),1fr))',gap:12}}>
        <div><h3>Exact reference</h3><img style={{width:'100%'}} alt="Exact plan kept for comparison" src={images.exact}/></div>
        <div><h3>Flagged AI page · unverified</h3><img style={{width:'100%'}} alt="Rejected illustration for review only" src={images.flagged}/>
          <a download={`unverified-${selected.engine}-${selected.key}.png`} href={images.flagged}>Download unverified PNG</a>
        </div>
      </div>)}
  </section>;
}

'use client';
import { AnalysisSwitches, type AnalysisControls } from './AnalysisLayers';
import { largestStudioRing } from '@/lib/base-layers';
import { AnalysisInk, ContourInk, studioContours } from './AnalysisLayers';
import SectorOverlay from './SectorOverlay';
import { deriveSectorModel, type SectorSite } from '@/lib/sector';
import { activeBaseMPerPx, scaledMPerPx } from '@/lib/design-canvas';
import { useEffect, useRef, useState } from 'react';
import { listStudioVersions, openStudioVersion, saveStudioVersion } from '@/lib/studio-version-store';
import { versionForEditing } from '@/lib/studio-version-restore';
import type { VersionEntry } from '@/lib/design-versions';
import type { DesignCanvasState } from '@/lib/design-canvas';
import { footprint } from '@/lib/garden-review';
import { GardenPlan } from './GardenOptions';
import styles from './GardenOptions.module.css';

type Props = {
  analysis?: AnalysisControls; lon?:number; site?:SectorSite|null;
  uid: string; state: DesignCanvasState; siteName: string; requested: string;
  locked: boolean; close(): void; openFull(entry: VersionEntry, plan: DesignCanvasState): void;
  change(update: (state: DesignCanvasState) => DesignCanvasState, saved: () => void, reject: (message: string) => void): void;
};
const count = (s: DesignCanvasState) => s.items.length + s.zones.length + s.lines.length;
const message = (e: unknown) => e instanceof Error ? e.message : 'Could not open versions. Check your connection.';
function checkPlan(plan: DesignCanvasState) {
  for (const item of plan.items) footprint(item, plan.frame);
  return plan;
}

export default function DesignVersions({ uid, state, siteName, requested, locked, close, change, openFull, analysis, lon, site:context }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entries, setEntries] = useState<VersionEntry[]>([]);
  const [view, setView] = useState<{entry: VersionEntry; plan: DesignCanvasState}>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(true);
  const [warning, setWarning] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<DesignCanvasState>();
  const site = state.siteId;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let live = true;
    void (async () => {
      const all = await listStudioVersions(uid,site);
      if (!live) return;
      setEntries(all);
      if (requested) {
        const entry = all.find(x => x.id === requested);
        if (!entry) throw Error('That version is unavailable for this garden and account.');
        const plan = checkPlan(await openStudioVersion(uid,entry));
        if (live) { setView({ entry, plan }); openFull(entry, plan); }
      }
    })().catch(e => { if (live) setWarning(message(e)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; el.close(); };
  },[uid,site,requested]);

  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setNotice(''); setWarning(''); setConfirm(undefined);
    try { await work(); } catch (e) { setWarning(message(e)); }
    finally { setBusy(false); }
  }
  async function save(title: string) {
    const entry = await saveStudioVersion(uid,state,title);
    setEntries(list => [entry, ...list]);
    return entry;
  }
  const plan = view?.plan ?? state;
  const model = analysis ? deriveSectorModel(context,analysis.lat,lon) : null;
  const boundary = largestStudioRing(plan,'boundary') ?? [];
  const {imgW, imgH} = plan.frame;
  const shown = analysis?.view;
  const roofFrame = {state:plan,w:imgW,h:imgH,mPerPx:activeBaseMPerPx(plan,scaledMPerPx(plan.frame.mPerPx,plan.scaleFactor))};
  const elevation=context?.elevation;
  const guide=studioContours(plan,boundary,elevation?.slopeDeg,
    elevation?.directionConfidence==='unconfirmed' ? undefined : elevation?.aspectDeg,roofFrame.mPerPx,imgW,imgH);
  const overlay = shown && model && (shown.sector || shown.water || shown.shade || shown.contours) ? <>
    {shown.contours && <ContourInk guide={guide} state={plan} imgW={imgW} imgH={imgH} opacity={shown.opacity}/>}
    {(shown.sector || shown.water) && <g opacity={shown.opacity/100}>
      <SectorOverlay showSector={shown.sector} showWater={shown.water} model={model} boundary={boundary} imgW={imgW} imgH={imgH}/></g>}
    <AnalysisInk {...roofFrame} view={shown} model={model}/>
  </> : undefined;
  function restore() {
    if (!view || locked) return;
    if (!confirm) { setConfirm(state); return; }
    void act(async () => {
      if (state !== confirm) throw Error('The working design changed. Review it again.');
      const next = versionForEditing(state, view.plan);
      await save('Before restoring · revision ' + (state.rev ?? 0));
      if (!dialog.current?.open) return;
      await new Promise<void>((resolve,reject) => change(prev => {
        if (prev !== state) throw Error('The working design changed. Review it again.');
        return next;
      }, () => queueMicrotask(resolve), reason => queueMicrotask(() => reject(Error(reason)))));
      close();
    });
  }
  const preview = (() => { try { return checkPlan(plan); } catch { return null; } })();
  return <dialog ref={dialog} className={styles.review + " " + styles.versions} aria-labelledby="versions-title"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <header>
      <div><small>{siteName}</small><h2 id="versions-title">Design versions</h2></div>
      <button onClick={close}>Close</button>
    </header>
    {!view && <div className={styles.bar}>
      <input aria-label="Version name" placeholder="Name this working design" maxLength={64}
        style={{fontSize:16, minHeight:44, minWidth:0, flex:'1 1 220px', padding:'6px 12px', border:'1px solid #acbaa8', borderRadius:10}}
        value={name} onChange={e => setName(e.target.value)} />
      <button className={styles.primary} disabled={busy || !name.trim()} onClick={() => void act(async () => {
        const entry = await save(name.trim());
        setName(''); setView(undefined); setNotice('Saved “' + entry.name + '”. You can keep editing the working design.');
      })}>Save a copy</button>
    </div>}
    <div className={styles.layout} style={{marginTop:16}}>
      <div className={styles.map}>
        {preview ? <GardenPlan overlay={overlay} plan={preview} state={preview} versionLabel={view?.entry.name ?? "Working design"}
          refs={{boundary:preview.zones.find(z => z.feature === "boundary")?.points ?? [],house:[],driveway:[]}} moved={new Set()}
          frame={{...preview.frame, satDataUrl:null}} /> : <p>Preview unavailable for these symbols.</p>}
        <small style={{maxWidth:"92%",overflowWrap:"anywhere"}}>{view ? view.entry.name : 'Working design'} · {count(plan)} features</small>
      </div>
      <div className={styles.details}>
        <h3>Compare layouts</h3>
        {analysis && <AnalysisSwitches {...analysis} terrainNote={guide.note} roofFrame={roofFrame} />}
        <p>{view ? 'Preview only. Photos and crop records stay with the garden.' : 'Select a saved drawing to preview it.'}</p>
        <div className={styles.versionsList}>
          <button aria-pressed={!view} disabled={busy} onClick={() => {setView(undefined);setConfirm(undefined);setWarning('');setNotice('');}}>
            Working design · revision {state.rev ?? 0}
          </button>
          {entries.map(entry => <button key={entry.id} disabled={busy} aria-pressed={view?.entry.id === entry.id}
            onClick={() => void act(async () => {
              const chosen = checkPlan(await openStudioVersion(uid,entry));
              setView({entry, plan:chosen});
              dialog.current?.scrollTo(0,0);
            })}>
            {entry.name}<br /><span style={{fontSize:13,fontWeight:400}}>
              {entry.author === 'assistant' ? 'Assistant' : 'Studio'} · {new Date(entry.createdAt).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}
            </span>
          </button>)}
        </div>
        {!busy && !entries.length && !warning && <p>Save your first copy above. Give the assistant its own copy to explore another layout.</p>}
      </div>
    </div>
    {warning && <p className={styles.warning} role="alert">{warning}</p>}
    <footer>
      <span role="status">{busy ? 'Checking versions…' : notice || (confirm
        ? 'Save a safety copy of the working design, then replace it with “' + view?.entry.name + '”?'
        : locked ? 'Unlock the drawing to restore a version.' : 'Saved copies stay unchanged as you edit.')}</span>
      {confirm && <button onClick={() => setConfirm(undefined)}>Cancel</button>}
      {view && <button className={styles.primary} disabled={busy} onClick={() => openFull(view.entry, view.plan)}>Open full screen</button>}
      {view && <button className={styles.primary} disabled={busy || locked} onClick={restore}>
        {confirm ? 'Save backup and restore' : 'Restore for editing'}
      </button>}
    </footer>
  </dialog>;
}

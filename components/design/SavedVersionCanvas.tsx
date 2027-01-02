'use client';

import { useEffect, useRef, useState } from 'react';
import { designBaseMode, activeBaseMPerPx, scaledMPerPx, type CanvasFrame, type DesignCanvasState } from '@/lib/design-canvas';
import { frameKey } from '@/lib/studio-photo-history';
import { DESIGN_LAYER_KEYS, type DesignLayerState } from '@/lib/design-elements';
import type { VersionEntry } from '@/lib/design-versions';
import { listStudioVersions, openStudioVersion } from '@/lib/studio-version-store';
import DesignCanvas from './DesignCanvas';
import { AnalysisSwitches, studioContours } from './AnalysisLayers';
import { analysisView, type AnalysisView } from '@/lib/analysis-layers';
import { largestStudioRing } from '@/lib/base-layers';
import type { SectorSite } from '@/lib/sector';
import type { PhotoSession } from './PhotoHistory';

export type SavedVersionSelection = { entry: VersionEntry; plan: DesignCanvasState };
type Selection = SavedVersionSelection;
// A preview-only fixture can supply its own read transport without authenticating or touching garden storage.
export type SavedVersionReader = {
  list(siteId: string): Promise<VersionEntry[]>;
  open(entry: VersionEntry): Promise<DesignCanvasState>;
  photos: NonNullable<PhotoSession['reader']>;
};
type Props = { navigation?: React.ReactNode; baseYear?:string; reader?: SavedVersionReader; initial: Selection; user: PhotoSession['user']; flight: string; currentFrame: CanvasFrame | null; initialAnalysis?: AnalysisView; site?: SectorSite | null; lat?: number; lon?: number; selected(value: Selection): void; close(): void; edit?(versionId: string): void };
const initialLayers = Object.fromEntries(DESIGN_LAYER_KEYS.map(key => [key, key !== 'contours' && key !== 'sector'])) as DesignLayerState;

/** A version is displayed in its own coordinate frame and has no path to a writer. */
export default function SavedVersionCanvas({ navigation, baseYear, reader, initial, user, flight, currentFrame, initialAnalysis, site, lat, lon, selected: tellParent, close, edit }: Props) {
  const [selected, setSelected] = useState(initial);
  const [entries, setEntries] = useState<VersionEntry[]>([initial.entry]);
  const [layers, setLayers] = useState(initialLayers);
  // Saved-view switches must never change the working Studio's view or geometry.
  const [analysis, setAnalysis] = useState(() => initialAnalysis ?? analysisView(null));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => { if (el.open) el.close(); };
  }, []);
  const generation = useRef(0);
  const cache = useRef(new Map([[initial.entry.id, initial]]));
  const siteId = initial.entry.siteId;
  useEffect(() => {
    if (navigation) return;
    let live = true;
    void (reader ? reader.list(siteId) : listStudioVersions(user.uid, siteId)).then(list => { if (live) setEntries(list); })
      .catch(() => { if (live) setError('Could not load the version list. Check your connection.'); });
    return () => { live = false; generation.current++; };
  }, [user.uid, siteId, reader, navigation]);
  async function choose(id: string) {
    const entry = entries.find(item => item.id === id);
    if (!entry || entry.id === selected.entry.id) return;
    const request = ++generation.current;
    setBusy(true); setError('');
    try {
      const saved = cache.current.get(entry.id);
      const plan = saved && saved.entry.revision === entry.revision ? saved.plan : await (reader ? reader.open(entry) : openStudioVersion(user.uid, entry));
      cache.current.set(entry.id, {entry, plan});
      if (request !== generation.current) return;
      setLayers(initialLayers);
      setAnalysis(analysisView(null));
      setSelected({ entry, plan });
      tellParent({ entry, plan });
      const url = new URL(window.location.href);
      url.searchParams.set('versionId', entry.id);
      // Let Next's native-history bridge notify the page of this selection.
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) {
      if (request === generation.current) setError(e instanceof Error ? e.message : 'Could not open this version.');
    } finally { if (request === generation.current) setBusy(false); }
  }
  const { entry, plan } = selected;
  const satellite = currentFrame && frameKey(currentFrame) === frameKey(plan.frame) ? currentFrame : null;
  const frame = { ...plan.frame, satDataUrl: satellite?.satDataUrl ?? null, satAttribution: satellite?.satAttribution };
  const compatible = designBaseMode(plan) === 'satellite';
  const boundary = largestStudioRing(plan,'boundary') ?? [];
  const roofFrame = {state:plan,w:frame.imgW,h:frame.imgH,mPerPx:activeBaseMPerPx(plan,scaledMPerPx(frame.mPerPx,plan.scaleFactor))};
  const elevation = site?.elevation;
  const guide = studioContours(plan,boundary,elevation?.slopeDeg,elevation?.directionConfidence==='unconfirmed' ? undefined : elevation?.aspectDeg,roofFrame.mPerPx,frame.imgW,frame.imgH);
  return <dialog ref={dialog} aria-label="Saved design viewer" onCancel={event => {event.preventDefault(); close();}}
    style={{position:'fixed', inset:0, margin:0, border:0, width:'100%', height:'100%', maxWidth:'none', maxHeight:'none', boxSizing:'border-box', padding:0, background:'#fffdf5', display:'flex', flexDirection:'column'}}>
    <header style={{display:'flex', flexWrap:'wrap', alignItems:'center', gap:8, padding:8, color:'#173927', borderBottom:'1px solid #d5dacd', flexShrink:0}}>
      {navigation ?? <>
      <strong>Saved design</strong>
      {edit && <button type="button" disabled={busy} onClick={() => edit(entry.id)} style={{minHeight:44,padding:'4px 12px',border:'1px solid #174b39',borderRadius:8,background:'#174b39',color:'white',fontWeight:700}}>Edit this version</button>}
      {!flight && !satellite?.satDataUrl && <span>Select Photos to choose an aligned image.</span>}
      <label>Version <select aria-label="Choose saved design" value={entry.id} disabled={busy}
        onChange={event => void choose(event.target.value)} style={{minHeight:44,maxWidth:'min(260px, 68vw)',background:'white',color:'#173927',border:'1px solid #517057',borderRadius:8,padding:'4px 8px'}}>
        {entries.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <button type="button" onClick={close} style={{minHeight:44,padding:'4px 10px',border:'1px solid #517057',borderRadius:8,background:'white',color:'#173927',fontWeight:600}}>Return to working drawing</button>
      {busy && <span role="status">Opening design…</span>}
      {error && <span role="alert">{error}</span>}
      </>}
      {navigation && <button type="button" style={{minHeight:44,padding:'0 12px',borderRadius:10,color:'white',background:'#174b39'}}
        onClick={close}>Future design</button>}
    </header>
    <details open={!navigation} style={{flexShrink:0}}>
      <summary style={{minHeight:36,padding:8,cursor:'pointer'}}>Layers</summary>
    <div style={{display:'flex', flexWrap:'wrap', gap:4, padding:'6px 8px',maxHeight:'min(30vh, 156px)',overflowY:'auto',alignContent:'start',flexShrink:0}} role="group" aria-label="Visible layers">
      {DESIGN_LAYER_KEYS.filter(key=>key!=='sector' && key!=='contours' && (!baseYear || key!=='zones')).map(key =>
        <button type="button" key={key} aria-pressed={layers[key]} onClick={() => setLayers(value => ({...value,[key]:!value[key]}))}
          style={{minHeight:44,padding:'4px 10px',border:'1px solid #517057',borderRadius:8,background:layers[key]?'#174b39':'white',color:layers[key]?'white':'#173927', textTransform:'capitalize', fontWeight:layers[key] ? 700 : 400}}>{key}</button>)}
    </div>
    </details>
    <details style={{padding:'0 8px 6px',maxHeight:'40vh',overflowY:'auto'}}>
      <summary style={{minHeight:32,fontWeight:700}}>Site analysis</summary>
      <AnalysisSwitches readOnly view={analysis} change={setAnalysis} lat={lat ?? frame.centerLat} roofFrame={roofFrame} terrainNote={guide.note}/>
    </details>
    <div style={{position:'relative', flex:1, minHeight:0}}>
      {compatible ? <DesignCanvas readOnly frame={frame} state={plan} onChange={() => {}} tool="select" placeDefId={null} placeSpeciesId={null}
        zoneDraw={0} lineKind="swale" activeLayers={{...layers,sector:analysis.sector,contours:analysis.contours}}
        analysis={analysis} sectorSite={site} lat={lat ?? frame.centerLat} lon={lon ?? frame.centerLng}
        slopeDeg={elevation?.slopeDeg} aspectDeg={elevation?.aspectDeg}
        refLayers={{boundary, house:[], driveway:[]}} selectedId={null} selectedIds={[]}
        onSelect={() => {}} onSelectMany={() => {}}
        historySession={{user, siteId, requested:flight, baseYear, registrationFrame:plan.frame, reader:reader?.photos, onFlightChange: id => {
          if (baseYear) return;
          const url = new URL(window.location.href);
          if (id) url.searchParams.set('flight', id); else url.searchParams.delete('flight');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }}} /> :
        <p role="alert">This saved design uses a different background. Open its original map to review the alignment.</p>}
    </div>
  </dialog>;
}

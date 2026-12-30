'use client';

import { useEffect, useRef, useState } from 'react';
import { designBaseMode, type CanvasFrame, type DesignCanvasState } from '@/lib/design-canvas';
import { frameKey } from '@/lib/studio-photo-history';
import { DESIGN_LAYER_KEYS, type DesignLayerState } from '@/lib/design-elements';
import type { VersionEntry } from '@/lib/design-versions';
import { listStudioVersions, openStudioVersion } from '@/lib/studio-version-store';
import DesignCanvas from './DesignCanvas';
import type { PhotoSession } from './PhotoHistory';

type Selection = { entry: VersionEntry; plan: DesignCanvasState };
type Props = { initial: Selection; user: PhotoSession['user']; flight: string; currentFrame: CanvasFrame | null; selected(value: Selection): void; close(): void };
const initialLayers = Object.fromEntries(DESIGN_LAYER_KEYS.map(key => [key, key !== 'contours' && key !== 'sector'])) as DesignLayerState;

/** A version is displayed in its own coordinate frame and has no path to a writer. */
export default function SavedVersionCanvas({ initial, user, flight, currentFrame, selected: tellParent, close }: Props) {
  const [selected, setSelected] = useState(initial);
  const [entries, setEntries] = useState<VersionEntry[]>([initial.entry]);
  const [layers, setLayers] = useState(initialLayers);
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
    let live = true;
    void listStudioVersions(user.uid, siteId).then(list => { if (live) setEntries(list); })
      .catch(() => { if (live) setError('Could not load the version list. Check your connection.'); });
    return () => { live = false; generation.current++; };
  }, [user.uid, siteId]);
  async function choose(id: string) {
    const entry = entries.find(item => item.id === id);
    if (!entry || entry.id === selected.entry.id) return;
    const request = ++generation.current;
    setBusy(true); setError('');
    try {
      const saved = cache.current.get(entry.id);
      const plan = saved && saved.entry.revision === entry.revision ? saved.plan : await openStudioVersion(user.uid, entry);
      cache.current.set(entry.id, {entry, plan});
      if (request !== generation.current) return;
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
  return <dialog ref={dialog} aria-label="Saved design viewer" onCancel={event => {event.preventDefault(); close();}}
    style={{position:'fixed', inset:0, margin:0, border:0, width:'100%', height:'100%', maxWidth:'none', maxHeight:'none', boxSizing:'border-box', padding:0, background:'#fffdf5', display:'flex', flexDirection:'column'}}>
    <header style={{display:'flex', flexWrap:'wrap', alignItems:'center', gap:8, padding:8, color:'#173927'}}>
      <strong>Read-only saved design</strong>
      {!flight && !satellite?.satDataUrl && <span>Select Photos to choose an aligned image.</span>}
      <label>Version <select aria-label="Choose saved design" value={entry.id} disabled={busy}
        onChange={event => void choose(event.target.value)} style={{minHeight:44,maxWidth:260}}>
        {entries.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <button type="button" onClick={close} style={{minHeight:44}}>Return to working drawing</button>
      {busy && <span role="status">Opening design…</span>}
      {error && <span role="alert">{error}</span>}
    </header>
    <div style={{display:'flex', flexWrap:'wrap', gap:4, padding:'0 8px 6px'}} role="group" aria-label="Visible layers">
      {DESIGN_LAYER_KEYS.map(key =>
        <button type="button" key={key} aria-pressed={layers[key]} onClick={() => setLayers(value => ({...value,[key]:!value[key]}))}
          style={{minHeight:44, textTransform:'capitalize', fontWeight:layers[key] ? 700 : 400}}>{key}</button>)}
    </div>
    <div style={{position:'relative', flex:1, minHeight:0}}>
      {compatible ? <DesignCanvas frame={frame} state={plan} onChange={() => {}} tool="select" placeDefId={null} placeSpeciesId={null}
        zoneDraw={0} lineKind="swale" activeLayers={layers}
        refLayers={{boundary:[], house:[], driveway:[]}} selectedId={null} selectedIds={[]}
        onSelect={() => {}} onSelectMany={() => {}}
        historySession={{user, siteId, requested:flight, registrationFrame:plan.frame, onFlightChange: id => {
          const url = new URL(window.location.href);
          if (id) url.searchParams.set('flight', id); else url.searchParams.delete('flight');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }}} /> :
        <p role="alert">This saved design uses a different background. Open its original map to review the alignment.</p>}
    </div>
  </dialog>;
}

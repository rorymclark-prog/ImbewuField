'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { studioPhotos, verifiedOriginal, type HistoricalPhoto } from '@/lib/studio-photo-history';
import { makeMercatorProjector, type StudioFrame } from '@/lib/studio-projection';

export type PhotoSession = {
  user: { uid: string; getIdToken(): Promise<string> };
  siteId: string;
  requested: string;
};

type Props = PhotoSession & { frame: StudioFrame; layer: SVGGElement | null };

export default function PhotoHistory(props: Props) {
  const [open, setOpen] = useState(!!props.requested);
  return open ? <Viewer {...props} close={() => setOpen(false)} /> : (
    <button type="button" lang="en" style={{ ...dock, top: 72, bottom: 'auto', left: 'auto', right: 62, transform: 'none',
        padding: '7px 12px', minHeight: 44 }}
      onClick={() => setOpen(true)}>Photo history</button>
  );
}

const dock = {
  position: 'absolute', bottom: 'calc(12px + max(var(--map-bottom-inset, 0px), env(safe-area-inset-bottom)))',
  left: '50%', transform: 'translateX(-50%)', zIndex: 3, borderRadius: 16,
  background: '#173927', color: '#fffdf5', border: '1px solid #ffffff60',
  boxShadow: '0 2px 9px #0004', fontSize: 14, fontWeight: 600, cursor: 'pointer',
} as const;

// Studio fits the authenticated saved frame to this device. Both satellite views
// use north-up Mercator, so the change in logical pixels is a translation and scale.
// Check the draft against the server frame first, never a custom or paper base.
function fitDisplay(row: HistoricalPhoto, view: StudioFrame): HistoricalPhoto | null {
  const {draft, original} = row;
  const from = draft.targetFrame;
  const project = makeMercatorProjector(view.centerLng, view.centerLat, view.zoom, view.imgW, view.imgH, 0, 0);
  const [cx, cy] = project([from.centerLng, from.centerLat]);
  const k = 2 ** (view.zoom - from.zoom);
  const [a,b,c,d,e,f] = draft.matrix;
  const x = cx + k * (e - from.imgW / 2), y = cy + k * (f - from.imgH / 2);
  if (![k,x,y].every(Number.isFinite) || k <= 0 ||
      !draft.controls.some(({target:[u,v]}) =>
        Math.abs(cx + k * (u - from.imgW / 2) - view.imgW / 2) <= view.imgW / 2 &&
        Math.abs(cy + k * (v - from.imgH / 2) - view.imgH / 2) <= view.imgH / 2)) return null;
  return {original, draft: {...draft, matrix: [k*a,k*b,k*c,k*d,x,y]}};
}

function Viewer({user, siteId, requested, layer, frame, close}: Props & {close():void}) {
  const { centerLat, centerLng, zoom, imgW, imgH, mPerPx } = frame;
  const display = useMemo(() => ({centerLat, centerLng, zoom, imgW, imgH, mPerPx}),
    [centerLat, centerLng, zoom, imgW, imgH, mPerPx]);
  const [list, setList] = useState<HistoricalPhoto[]>();
  const [id, setId] = useState(requested);
  const [photo, setPhoto] = useState<{id: string; url: string}>();
  const [opacity, fade] = useState(100);
  const [atTop, setAtTop] = useState(true);
  const [error, setError] = useState('');
  const selected = list?.find(row => row.draft.id === id);

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    async function load() {
      const token = await user.getIdToken();
      async function get(path: string) {
        const response = await fetch('/api/assistant/' + path + '?site=' + encodeURIComponent(siteId), {
          headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal,
        });
        if (!response.ok) throw Error('Could not load photo history. Check your connection and account.');
        return response.json();
      }
      const [drafts, originals] = await Promise.all([get('site-registrations'), get('site-assets')]);
      if (signal.aborted) return;
      const rows = drafts.design?.frame
        ? studioPhotos(siteId, drafts.design.frame, drafts.registrations, originals.assets)
          .map(row => fitDisplay(row, display))
          .filter((row): row is HistoricalPhoto => !!row)
        : [];
      setList(rows);
      if (requested && !rows.some(row => row.draft.id === requested)) {
        setError('That photo is unavailable on this map. Check the garden and map scale.');
      } else if (!rows.length) {
        setError(drafts.registrations.length ? 'No photos match this map frame. Review the alignments.' : 'No aligned photos for this garden yet.');
      }
    }
    void load().catch(() => { if (!signal.aborted) setError('Could not load photo history. Check your connection and account.'); });
    return () => controller.abort();
  }, [siteId, user, display, requested]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const {signal} = controller;
    let url = '';
    async function show({ draft, original }: HistoricalPhoto) {
      const blob = await verifiedOriginal(original, await user.getIdToken(), signal);
      if (signal.aborted) return;
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (signal.aborted) return;
      if (image.naturalWidth !== draft.sourceWidth || image.naturalHeight !== draft.sourceHeight) {
        throw Error('Photo dimensions have changed.');
      }
      setPhoto({id: draft.id, url});
    }
    void show(selected).catch(() => { if (!signal.aborted) setError('Could not verify this photo. Try opening the original.'); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [selected, user]);

  const ready = selected && photo && photo.id === selected.draft.id && !error;
  return (
    <section lang="en" aria-label="Photo history" style={{...dock, ...(atTop ? {top: 10, bottom: 'auto'} : {}),
      width: 'min(410px, calc(100% - 118px))',
      maxHeight:'65%', overflowY:'auto', padding: '6px 9px', lineHeight: 1.3, cursor:'default' }}>
      {ready && layer && createPortal(
        <image href={photo.url} width={selected.draft.sourceWidth} height={selected.draft.sourceHeight}
          transform={'matrix(' + selected.draft.matrix.join(' ') + ')'} opacity={opacity / 100}
          preserveAspectRatio="none" pointerEvents="none" />, layer)}
      <div style={{display:'flex', alignItems:'center', gap:6}}>
        <select aria-label="Choose a historical photo" disabled={!list?.length}
          value={selected ? id : ''} style={{flex:1,minWidth:0, fontSize: 16, background:'#fffdf5', color:'#173927', height:44, borderRadius:9, padding:'0 4px'}}
          onChange={e => { setError(''); setPhoto(undefined); setId(e.target.value); fade(100); }}>
          <option value="">{list || error ? 'Choose a photo' : 'Loading photos…'}</option>
          {list?.map(row => <option value={row.draft.id} key={row.draft.id}>{row.original.name}</option>)}
        </select>
        <button type="button" aria-label={atTop ? 'Move controls down' : 'Move controls up'}
          onClick={() => setAtTop(v => !v)} style={{width:44, height:44, fontSize:20, color:'inherit', cursor:'pointer'}}>
          {atTop ? '↓' : '↑'}
        </button>
        <button type="button" aria-label="Close photo history" onClick={close}
          style={{width:44,height:44,fontSize:23,color:'inherit',cursor:'pointer'}}>×</button>
      </div>
      {error ? <div role="status">{error}</div> : selected && !ready ? <div role="status">Checking original…</div> : null}
      {ready && <>
        <label style={{display:'flex', alignItems:'center', gap:8, minHeight:38}}>
          Fade <input type="range" min={0} max={100} value={opacity} aria-label="Photo opacity"
            style={{flex:1,minWidth:0,accentColor:'#ffcf73',height:36}} onChange={e => fade(Number(e.target.value))} />
          <output>{opacity}%</output>
        </label>
        <details key={selected.draft.id} style={{fontWeight:400,fontSize:13}}>
          <summary style={{cursor:'pointer', color:'#ffdf9a'}}>Approximate fit · Review notes</summary>
          <p>{selected.draft.note}</p>
          <p>The photo moves with the map. This view does not change the saved drawing or printed plans.</p>
        </details>
      </>}
      <a style={{display:'flex', alignItems:'center', minHeight:44, color:'#ffdf9a', textDecoration:'underline'}}
        href={'/connect/imbewu?site=' + encodeURIComponent(siteId) + '#originals'}>Add photos or reports</a>
    </section>
  );
}

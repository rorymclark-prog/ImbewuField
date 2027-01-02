'use client';

import { useId, useEffect, useMemo, useRef, useState } from 'react';
import { Image as ShowImage, ImageOff, Satellite } from 'lucide-react';
import type { DesignBaseMode } from '@/lib/design-canvas';
import { createPortal } from 'react-dom';
import { ImageryChoice, type useStudioComparison } from './StudioComparison';
import { photoFootprint, uniqueAnnualFlight, flightLabel, photoViewKey, readPhotoView, studioPhotos, verifiedOriginal, verifyOriginalBytes, type OriginalPhoto, type PhotoDraft, type HistoricalPhoto } from '@/lib/studio-photo-history';
import { makeMercatorProjector, type StudioFrame } from '@/lib/studio-projection';

import { releaseCanvas } from '@/lib/release-canvas';

export async function fetchPhotoHistory(user:PhotoSession['user'], siteId:string, signal:AbortSignal) {
  const token = await user.getIdToken();
  async function get(path: string) {
    const response = await fetch('/api/assistant/' + path + '?site=' + encodeURIComponent(siteId), {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal,
    });
    if (!response.ok) throw Error('Could not load photo history. Check your connection and account.');
    return response.json();
  }
  const [drafts, originals] = await Promise.all([get('site-registrations'), get('site-assets')]);
  return { registrations: drafts.registrations as PhotoDraft[], assets: originals.assets as OriginalPhoto[], frame: drafts.design?.frame as StudioFrame | undefined };
}

export function inspectCorners(image: HTMLImageElement) {
  const sample = document.createElement('canvas');
  try {
    sample.width = sample.height = 384;
    const ctx = sample.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(image, 0, 0, sample.width, sample.height);
    return photoFootprint(ctx.getImageData(0, 0, sample.width, sample.height));
  } catch {
    // A device without canvas readback can still display the verified original.
    return undefined;
  } finally {
    releaseCanvas(sample);
  }
}

// Read transport for isolated synthetic review. Real Studio never supplies it.
export type PhotoReader = {
  list(siteId: string, signal: AbortSignal): Promise<{ registrations: PhotoDraft[]; assets: OriginalPhoto[]; frame?: StudioFrame }>;
  original(asset: OriginalPhoto, signal: AbortSignal): Promise<Blob>;
};
export type PhotoSession = {
  reader?: PhotoReader;
  user: { uid: string; getIdToken(): Promise<string> };
  siteId: string;
  requested: string;
  baseYear?: string;
  // Saved versions keep the frame that their own geometry was measured in.
  registrationFrame?: StudioFrame;
  onFlightChange?(flight: string): void;
};

type Props = PhotoSession & {
  frame: StudioFrame;
  layer: SVGGElement | null;
  comparison: ReturnType<typeof useStudioComparison>;
  iconTop: number;
  savedBase?: { hasPhoto: boolean; onSelect(mode: DesignBaseMode): void } | null;
  // View only: what lies under the drawing on this screen. Never the saved base.
  ground?: { paper: boolean; setPaper(value: boolean): void };
};

export default function PhotoHistory(props: Props) {
  const key = photoViewKey(props.user.uid, props.siteId, props.requested);
  const [view, setView] = useState(() => {
    if (props.baseYear) return readPhotoView(null, props.requested);
    try { return readPhotoView(window.sessionStorage.getItem(key), props.requested); }
    catch { return readPhotoView(null, props.requested); }
  });
  const { open, visible, id } = view;
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (props.baseYear) return;
    try { window.sessionStorage.setItem(key, JSON.stringify(view)); }
    catch { /* The layer still works when storage is disabled. */ }
  }, [key, view, props.baseYear]);
  const change = (patch: Partial<typeof view>) => setView(prev => ({ ...prev, ...patch }));
  const toggleVisible = () => change({ visible: !visible, ...(!visible && !view.opacity ? {opacity:100} : {}) });
  const { ground, comparison } = props;
  const setPaper = ground?.setPaper;
  // Any other way of showing a flight (panel, dated base) leaves paper too.
  useEffect(() => { if (visible && id) setPaper?.(false); }, [visible, id, setPaper]);
  const visibilityLabel = visible ? 'Hide photo' : 'Show photo';
  const toggle = id && <button type="button" aria-pressed={visible}
    style={{color:'#173927', background:'#fffdf5', borderRadius:10, minHeight:44, padding:'0 10px',
      cursor:'pointer', fontWeight:700, whiteSpace:'nowrap'}}
    onClick={toggleVisible}>{visibilityLabel}</button>;

  // The expanded panel can move above or below the drawing. Its shortcut
  // always belongs beside the satellite tool, clear of the Pen directly below.
  const compact = (status?: string) => status ? (
    <button lang="en" type="button" style={{...edgeButton, top:props.iconTop + (ground ? 50 : 0), left:ground ? 12 : 60, width:'auto',
      maxWidth:'calc(100% - 120px)', padding:'0 8px'}} onClick={() => change({open:true})}>
      <span role="status">{status}</span>
    </button>
  ) : ground ? null : (
    <button lang="en" type="button" aria-label={visibilityLabel} title={visibilityLabel}
      style={{...edgeButton, top:props.iconTop, left:60, ...(visible ? {background:'#fffdf5',color:'#173927'} : {})}}
      onClick={toggleVisible}>
      {visible ? <ImageOff size={16} aria-hidden /> : <ShowImage size={16} aria-hidden />}
      {visible ? 'Hide' : 'Show'}
    </button>
  );
  function background() {
    if (!ground) return null;
    const drone = Boolean(id && visible);
    const sources = comparison.sources ?? [];
    // With no imagery loaded the drawing is already on white, so say so.
    const paper = !drone && (ground.paper || !comparison.active);
    const choices = [
      { key: 'paper', label: 'Paper', title: 'Blank paper', on: paper, pick: () => {
        change({visible:false}); ground.setPaper(true);
      } },
      ...sources.map(source => ({ key: source, label: source === 'esri' ? 'Esri' : 'Satellite',
        title: source === 'esri' ? 'Esri satellite' : 'Mapbox satellite',
        on: !drone && !paper && comparison.active === source, pick: async () => {
          if (!await comparison.choose(source)) { change({open:true}); return; }
          change({visible:false}); ground.setPaper(false);
        } })),
      { key: 'drone', label: 'Drone', title: 'Your drone photo. Tap again to choose another', on: drone, pick: () => {
        ground.setPaper(false);
        if (drone || !id) change({open:true});
        else toggleVisible();
      } },
    ];
    return <div lang="en" role="group" aria-label="Background" style={{position:'absolute', top:props.iconTop, left:60,
      maxWidth:'calc(100% - 72px)', display:'flex', overflowX:'auto', borderRadius:14, border:'1px solid #ffffff99',
      background:'#163e35', boxShadow:'0 2px 8px #0005'}}>
      {choices.map(choice => <button key={choice.key} type="button" aria-pressed={choice.on} title={choice.title}
        disabled={comparison.busy} onClick={() => void choice.pick()}
        style={{minWidth:58, minHeight:42, padding:'0 9px', border:0, cursor:'pointer', fontSize:12, fontWeight:700,
          background:choice.on ? '#ffdf9a' : 'transparent', color:choice.on ? '#173927' : '#fffdf5'}}>
        {choice.label}
      </button>)}
    </div>;
  }
  return <>
    {background()}
    <button ref={launcher} lang="en" type="button" aria-expanded={open} aria-label="Satellite and drone photos"
      title="Satellite and drone photos" onClick={() => change({open: !open})}
      style={{...edgeButton, left:12, top:props.iconTop, ...(open ? {border:'2px solid #ffcf73'} : {})}}>
      <Satellite size={16} aria-hidden />Photos
    </button>
    {(open || id || props.baseYear) && <Viewer {...props} view={view} change={change} toggle={toggle} compact={compact}
      minimise={() => { change({open:false}); launcher.current?.focus({preventScroll:true}); }} />}
  </>;
}

const edgeButton = {
  position:'absolute', width:44, height:44, borderRadius:14, padding:0,
  border:'1px solid #ffffff99', color:'#fffdf5', background:'#163e35',
  display:'grid', justifyItems:'center', alignContent:'center', gap:2,
  fontSize:11, lineHeight:1.1, fontWeight:700, boxShadow:'0 2px 8px #0005', cursor:'pointer',
} as const;

const dock = {
  position: 'absolute', bottom: 'calc(36px + max(var(--map-bottom-inset, 0px), env(safe-area-inset-bottom)))',
  left: '50%', transform: 'translateX(-50%)', zIndex: 3, borderRadius: 16,
  background: '#173927', color: '#fffdf5', border: '1px solid #ffffff60',
  boxShadow: '0 2px 9px #0004', fontSize: 14, fontWeight: 600, cursor: 'pointer',
} as const;

// Studio fits the authenticated saved frame to this device. Both satellite views
// use north-up Mercator, so the change in logical pixels is a translation and scale.
// Check the draft against the server frame first, never a custom or paper base.
export function fitDisplay(row: HistoricalPhoto, view: StudioFrame): HistoricalPhoto | null {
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

type View = ReturnType<typeof readPhotoView>;
function Viewer({baseYear, user, siteId, layer, frame, view, change, toggle, comparison, compact, minimise, savedBase, ground, onFlightChange, registrationFrame, reader}: Props & {
  compact(status?: string): React.ReactNode;
  minimise(): void;
  view: View; change(patch: Partial<View>): void; toggle: React.ReactNode;
}) {
  const { id, opacity, top: atTop, open, visible } = view;
  const { centerLat, centerLng, zoom, imgW, imgH, mPerPx } = frame;
  const display = useMemo(() => ({centerLat, centerLng, zoom, imgW, imgH, mPerPx}),
    [centerLat, centerLng, zoom, imgW, imgH, mPerPx]);
  const [list, setList] = useState<HistoricalPhoto[]>();
  const [requested] = useState(id);
  const triedYear = useRef(false);
  // A hidden layer restored on a phone should not spend data until needed.
  // Once verified, keep the same image alive for instant hide/show.
  const [started, setStarted] = useState(visible || open);
  useEffect(() => { if (visible || open) setStarted(true); }, [visible, open]);
  const clipId = useId();
  type FlightImage = { id: string; url: string; footprint?: string };
  const [photo, setPhoto] = useState<FlightImage>();
  // This viewer is keyed by account, garden and frame. Keep at most three
  // verified flights here so comparing them doesn't fetch the originals again.
  const cache = useRef(new Map<string, FlightImage>());
  useEffect(() => {
    const urls = cache.current;
    return () => {
      for (const {url} of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const [error, setError] = useState('');
  const selected = list?.find(row => row.draft.id === id);

  useEffect(() => {
    if (!started) return;
    const controller = new AbortController();
    const {signal} = controller;
    async function load() {
      const source = await (reader ? reader.list(siteId, signal) : fetchPhotoHistory(user,siteId,signal));
      if (signal.aborted) return;
      // A saved version may predate a reframed working drawing. Do not silently
      // use the working registration frame to approve or reject its photo.
      const target = registrationFrame ?? source.frame;
      const rows = target
        ? studioPhotos(siteId, target, source.registrations, source.assets)
          .map(row => fitDisplay(row, display))
          .filter((row): row is HistoricalPhoto => !!row)
        : [];
      setList(rows);
      if (baseYear && !requested && !triedYear.current) {
        triedYear.current = true;
        const matching = uniqueAnnualFlight(rows, baseYear);
        if (matching) change({id:matching, visible:true});
        else setError('Choose an aligned photo for ' + baseYear + ' in Photos.');
      }
      if (requested && !rows.some(row => row.draft.id === requested)) {
        setError('That photo is unavailable on this map. Check the garden and map scale.');
      } else if (!rows.length) {
        setError(source.registrations.length ? 'No photos match this map frame. Review the alignments.' : 'No aligned photos for this garden yet.');
      }
    }
    void load().catch(() => { if (!signal.aborted) setError('Could not load photo history. Check your connection and account.'); });
    return () => controller.abort();
  }, [siteId, user, display, requested, started, registrationFrame, reader, baseYear]);

  useEffect(() => {
    if (!selected) return;
    const cached = cache.current.get(selected.draft.id);
    if (cached) {
      setPhoto(cached);
      return;
    }
    const controller = new AbortController();
    const {signal} = controller;
    let url = '';
    async function show({ draft, original }: HistoricalPhoto) {
      const blob = reader ? await verifyOriginalBytes(original, await reader.original(original, signal))
        : await verifiedOriginal(original, await user.getIdToken(), signal);
      if (signal.aborted) return;
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (signal.aborted) return;
      if (image.naturalWidth !== draft.sourceWidth || image.naturalHeight !== draft.sourceHeight) {
        throw Error('Photo dimensions have changed.');
      }
      const urls = cache.current;
      if (urls.size >= 3) {
        const oldest = urls.keys().next().value;
        if (oldest) {
          URL.revokeObjectURL(urls.get(oldest)!.url);
          urls.delete(oldest);
        }
      }
      const flight = {id: draft.id, url, footprint: inspectCorners(image)};
      urls.set(draft.id, flight);
      setPhoto(flight);
      url = '';
    }
    void show(selected).catch(() => { if (!signal.aborted) setError('Could not verify this photo. Try opening the original.'); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [selected, user, reader]);

  const ready = selected && photo && photo.id === selected.draft.id && !error;
  const displayed = list?.find(row => row.draft.id === photo?.id);
  const pick = (next: string) => {
    if (comparison.busy) return;
    ground?.setPaper(false);
    if (!next) { change({visible:false}); onFlightChange?.(''); return; }
    setError('');
    change({id:next, visible:true, opacity:opacity || 100});
    onFlightChange?.(next);
  };
  const labels = list?.map(row => flightLabel(row.original.name)) ?? [];
  const shortList = list && list.length <= 4 && labels.every(label => label.length <= 16)
    && new Set(labels).size === list.length;
  const stillShowing = displayed && visible && !ready ? ' Showing ' + displayed.original.name + '.' : '';
  return (
    <>
      {!open && compact(error ? 'Photo unavailable' : visible && !ready ? 'Checking photo…' : visible && selected ? flightLabel(selected.original.name) : undefined)}
      {photo && displayed && visible && layer && createPortal(
        <>
          {photo.footprint && <defs><clipPath id={clipId} clipPathUnits="objectBoundingBox">
            <polygon points={photo.footprint} />
          </clipPath></defs>}
          <image clipPath={photo.footprint ? 'url(#' + clipId + ')' : undefined} href={photo.url} width={displayed.draft.sourceWidth} height={displayed.draft.sourceHeight}
          transform={'matrix(' + displayed.draft.matrix.join(' ') + ')'} opacity={opacity / 100}
          preserveAspectRatio="none" pointerEvents="none" />
        </>, layer)}
      {open && <section lang="en" aria-label="Photo history" style={{...dock,
        ...(atTop ? {top:'var(--photo-controls-top, 10px)', bottom:'auto'} : {}),
        width:'min(410px, calc(100% - 114px))', maxHeight:'max(100px, min(65%, calc(100% - var(--map-bottom-inset, 0px) - 78px)))',
        boxSizing:'border-box', overflowY:'auto', overscrollBehavior:'contain', padding:'6px 9px', lineHeight:1.3, cursor:'default'}}>
      <div style={{display:'flex', alignItems:'center', gap:6}}>
        {shortList ? <strong style={{flex:1, fontSize:15}}>Map imagery</strong> :
        <select aria-label="Choose a historical photo" disabled={!list?.length || comparison.busy}
          value={selected && visible ? id : ''} style={{flex:1,minWidth:0, fontSize: 16, background:'#fffdf5', color:'#173927', height:44, borderRadius:9, padding:'0 4px'}}
          onChange={e => pick(e.target.value)}>
          <option value="">{list || error ? 'Satellite only' : 'Loading photos…'}</option>
          {list?.map(row => <option value={row.draft.id} key={row.draft.id}>{row.original.name}</option>)}
        </select>}
        <button type="button" aria-label={atTop ? 'Move controls down' : 'Move controls up'}
          onClick={() => change({top:!atTop})} style={{width:44, height:44, fontSize:20, color:'inherit', cursor:'pointer'}}>
          {atTop ? '↓' : '↑'}
        </button>
        <button type="button" aria-label="Minimise photo controls" title="Minimise and keep the photo" onClick={minimise}
          style={{width:44,height:44,fontSize:23,color:'inherit',cursor:'pointer'}}>−</button>
      </div>
      {shortList && list.length > 0 && <div role="group" aria-label="Drone photos"
        style={{display:'flex',flexWrap:'wrap',gap:5}}>
        {list.map((row,i) => {
          const active = row.draft.id === id && visible;
          return <button key={row.draft.id} type="button" aria-pressed={active} title={row.original.name}
            disabled={comparison.busy} onClick={() => pick(row.draft.id)}
            style={{flex:'1 0 auto', padding:'0 7px', minHeight:44, borderRadius:9, border:'1px solid #ffffff80',
              color:active ? '#173927' : 'inherit', background:active ? '#ffdf9a' : 'transparent', cursor:'pointer'}}>
            {labels[i]}
          </button>;
        })}
      </div>}
      {error ? <div role="status">{error}{stillShowing}</div> :
        selected && !ready ? <div role="status">Checking original…{stillShowing}</div> : null}
      {ready && <>
        <div style={{display:'flex', alignItems:'center', gap:8, marginTop:5, flexWrap:'wrap'}}>
          {toggle}
          <span style={{fontWeight:400,fontSize:13}}>{visible ? 'Stays on when closed' : 'Photo hidden'}</span>
        </div>
        <label style={{display:'flex', alignItems:'center', gap:8, minHeight:38}}>
          Fade <input type="range" min={0} max={100} value={opacity} aria-label="Photo opacity"
            style={{flex:1,minWidth:0,accentColor:'#ffcf73',height:36}} onChange={e => change({opacity:Number(e.target.value),visible:Number(e.target.value)>0})} />
          <output>{opacity}%</output>
        </label>
        <details key={selected.draft.id} style={{fontWeight:400,fontSize:13}}>
          <summary style={{cursor:'pointer', color:'#ffdf9a'}}>Approximate fit · Review notes</summary>
          <p>{selected.draft.note}</p>
          <p>The photo moves with the map. This view does not change the saved drawing or printed plans.</p>
        </details>
      </>}
      {!reader && <ImageryChoice value={comparison} photoVisible={!!(displayed && visible)} onSatellite={() => { change({visible:false}); ground?.setPaper(false); }} />}
      {savedBase && <details style={{marginTop:8}}>
        <summary style={{cursor:'pointer',color:'#ffdf9a'}}>Change saved base</summary>
        {savedBase.hasPhoto && <button type="button" style={{minHeight:44, marginRight:12}}
          onClick={() => savedBase.onSelect('photo')}>Use calibrated photo</button>}
        <button type="button" style={{minHeight:44}} onClick={() => savedBase.onSelect('blank')}>Use blank base</button>
      </details>}
      <a style={{display:'flex', alignItems:'center', minHeight:44, color:'#ffdf9a', textDecoration:'underline'}}
        href={'/connect/imbewu?site=' + encodeURIComponent(siteId) + '#originals'}>Add photos or reports</a>
      </section>}
    </>
  );
}

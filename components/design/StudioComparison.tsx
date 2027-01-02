'use client';

import { useEffect, useRef, useState } from 'react';
import { ComparisonTileError, basemapAttribution, ESRI_ATTRIBUTION, MAPBOX_ATTRIBUTION, fetchBasemapForFrame, type BasemapProvider } from '@/lib/basemap-imagery';
import { buildSatelliteUrl, fetchImageAsDataUrl } from '@/lib/design-canvas';
import { frameKey } from '@/lib/studio-photo-history';
import type { StudioFrame } from '@/lib/studio-projection';
import { SATELLITE_NAME, savedShift, shiftedFrame, type SatelliteShifts } from '@/lib/satellite-shift';

const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
const names = SATELLITE_NAME;
const esri = !!basemapAttribution();

type ImageChoice = { key: string; provider: BasemapProvider; data: string; credit: string };

// A source comparison is just a second set of pixels. Never replace the saved
// satellite frame, rescale a drawing or send the comparison to a paid render.
export function useStudioComparison(
  session: { user: { uid: string }; siteId: string } | undefined,
  frame: StudioFrame & { satDataUrl?: string | null; satAttribution?: string },
  shifts?: SatelliteShifts,
) {
  const key = session ? JSON.stringify([session.user.uid, session.siteId, frameKey(frame), shifts]) : '';
  const [alternate, setAlternate] = useState<ImageChoice>();
  const [choseSource, setChoseSource] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  useEffect(() => {
    setAlternate(undefined);
    setChoseSource(false);
    setBusy(false);
    setError('');
    return () => { request.current++; };
  }, [key]);
  const original = frame.satDataUrl ? (frame.satAttribution === ESRI_ATTRIBUTION ? 'esri' : 'mapbox') : undefined;
  const image = key && alternate?.key === key ? alternate : undefined;
  const active = image?.provider ?? original;
  const choose = async (provider: BasemapProvider) => {
    if (!key || busy || (provider === 'esri' ? !esri : !token)) return false;
    setChoseSource(true);
    if (active === provider) { setError(''); return true; }
    const generation = ++request.current;
    setError('');
    if (provider === original) {
      setAlternate(undefined);
      return true;
    }
    setBusy(true);
    try {
      const view = shiftedFrame(frame, savedShift(shifts, provider));
      const { centerLng, centerLat, zoom, imgW, imgH } = view;
      const data = provider === 'esri'
        ? await fetchBasemapForFrame(view, '', fetchImageAsDataUrl, 'comparison')
        : await fetchImageAsDataUrl(buildSatelliteUrl(centerLng, centerLat, zoom, imgW, imgH, token));
      if (!data) throw Error();
      if (request.current === generation) setAlternate({ key, provider, data,
        credit: provider === 'esri' ? ESRI_ATTRIBUTION : MAPBOX_ATTRIBUTION });
      return request.current === generation;
    } catch (error) {
      if (request.current === generation) {
        const reason = error instanceof ComparisonTileError ? error.message : names[provider] + ' could not load this view.';
        setError(reason + ' Tap ' + names[provider] + ' to retry.');
      }
      return false;
    } finally {
      if (request.current === generation) setBusy(false);
    }
  };
  const sources: BasemapProvider[] = key ? (['esri', 'mapbox'] as const).filter(p => p === 'esri' ? esri : !!token) : [];
  return { image, active, choose, busy, error, sources,
    fallback: esri && !choseSource && original === 'mapbox' && frame.satAttribution === MAPBOX_ATTRIBUTION,
    credit: image?.credit ?? (key && original === 'mapbox' ? MAPBOX_ATTRIBUTION : undefined) };
}

export function ImageryChoice({ value, photoVisible, onSatellite }: {
  value: ReturnType<typeof useStudioComparison>; photoVisible: boolean; onSatellite(): void;
}) {
  const { active, choose, busy, error, fallback } = value;
  if (!esri && !token) return null;
  return <div style={{borderTop:'1px solid #ffffff40', paddingTop:7, marginTop:5}}>
    <div role="group" aria-label="Satellite source" style={{display:'flex', gap:6, flexWrap:'wrap', alignItems:'center'}}>
      <span>Satellite</span>
      {(['esri', 'mapbox'] as const).map(provider => (provider === 'esri' ? esri : token) &&
        <button key={provider} type="button" aria-pressed={!photoVisible && active === provider} disabled={busy}
          onClick={async () => { if (await choose(provider)) onSatellite(); }}
          style={{minHeight:44, flex:'1 0 auto', padding:'0 8px', border:'1px solid #ffffff80', borderRadius:9,
            background:!photoVisible && active === provider ? '#fffdf5' : 'transparent', color:!photoVisible && active === provider ? '#173927' : 'inherit',
            fontWeight:700, cursor:'pointer'}}>
          {names[provider]}
        </button>)}
    </div>
    <div role="status" style={{fontWeight:400, fontSize:13, marginTop:5}}>
      {busy ? 'Loading satellite image…' : error || (fallback && !photoVisible && 'Showing Mapbox. Tap Esri to retry.')}
      {!busy && <div>{active ? 'Capture date unknown. Comparison only.' : 'Waiting for satellite imagery.'}</div>}
    </div>
  </div>;
}

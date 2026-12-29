'use client';

import { useEffect, useRef, useState } from 'react';
import { ComparisonTileError, basemapAttribution, ESRI_ATTRIBUTION, fetchBasemapForFrame, type BasemapProvider } from '@/lib/basemap-imagery';
import { buildSatelliteUrl, fetchImageAsDataUrl } from '@/lib/design-canvas';
import { frameKey } from '@/lib/studio-photo-history';
import type { StudioFrame } from '@/lib/studio-projection';

const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';
const mapboxCredit = '© Mapbox © OpenStreetMap';
const names = { esri: 'Esri', mapbox: 'Mapbox' };
const esri = !!basemapAttribution();

type ImageChoice = { key: string; provider: BasemapProvider; data: string; credit: string };

// A source comparison is just a second set of pixels. Never replace the saved
// satellite frame, rescale a drawing or send the comparison to a paid render.
export function useStudioComparison(
  session: { user: { uid: string }; siteId: string } | undefined,
  frame: StudioFrame & { satDataUrl?: string | null; satAttribution?: string },
) {
  const key = session ? JSON.stringify([session.user.uid, session.siteId, frameKey(frame)]) : '';
  const [alternate, setAlternate] = useState<ImageChoice>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  useEffect(() => {
    setAlternate(undefined);
    setBusy(false);
    setError('');
    return () => { request.current++; };
  }, [key]);
  const original = frame.satDataUrl ? (frame.satAttribution === ESRI_ATTRIBUTION ? 'esri' : 'mapbox') : undefined;
  const image = key && alternate?.key === key ? alternate : undefined;
  const active = image?.provider ?? original;
  const choose = async (provider: BasemapProvider) => {
    if (!key || busy || active === provider || (provider === 'esri' ? !esri : !token)) return;
    const generation = ++request.current;
    setError('');
    if (provider === original) {
      setAlternate(undefined);
      return;
    }
    setBusy(true);
    try {
      const { centerLng, centerLat, zoom, imgW, imgH } = frame;
      const data = provider === 'esri'
        ? await fetchBasemapForFrame(frame, '', fetchImageAsDataUrl, 'comparison')
        : await fetchImageAsDataUrl(buildSatelliteUrl(centerLng, centerLat, zoom, imgW, imgH, token));
      if (!data) throw Error();
      if (request.current === generation) setAlternate({ key, provider, data,
        credit: provider === 'esri' ? ESRI_ATTRIBUTION : mapboxCredit });
    } catch (error) {
      if (request.current === generation) setError(error instanceof ComparisonTileError
        ? error.message : names[provider] + ' could not load this view. Try again later.');
    } finally {
      if (request.current === generation) setBusy(false);
    }
  };
  return { image, active, choose, busy, error,
    credit: image?.credit ?? (key && original === 'mapbox' ? mapboxCredit : undefined) };
}

export function ImageryChoice({ value }: { value: ReturnType<typeof useStudioComparison> }) {
  const { active, choose, busy, error } = value;
  if (!esri && !token) return null;
  return <div style={{borderTop:'1px solid #ffffff40', paddingTop:7, marginTop:5}}>
    <div role="group" aria-label="Satellite source" style={{display:'flex', gap:6, flexWrap:'wrap', alignItems:'center'}}>
      <span>Satellite</span>
      {(['esri', 'mapbox'] as const).map(provider => (provider === 'esri' ? esri : token) &&
        <button key={provider} type="button" aria-pressed={active === provider} disabled={busy}
          onClick={() => void choose(provider)}
          style={{minHeight:44, flex:'1 0 auto', padding:'0 8px', border:'1px solid #ffffff80', borderRadius:9,
            background:active === provider ? '#fffdf5' : 'transparent', color:active === provider ? '#173927' : 'inherit',
            fontWeight:700, cursor:'pointer'}}>
          {names[provider]}
        </button>)}
    </div>
    <div role="status" style={{fontWeight:400, fontSize:13, marginTop:5}}>
      {busy ? 'Loading satellite image…' : error ||
        (active ? 'Capture date unknown. Comparison only.' : 'Waiting for satellite imagery.')}
    </div>
  </div>;
}

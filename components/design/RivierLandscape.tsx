'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  basemapAttribution, ComparisonTileError, fetchBasemapForFrame, MAPBOX_ATTRIBUTION, type BasemapFrame,
} from '@/lib/basemap-imagery';
import { buildSatelliteUrl, fetchImageAsDataUrl } from '@/lib/design-canvas';
import { RIVIER_UITSIG_FIELDS, rivierDrawing, samplePoint } from '@/lib/rivier-uitsig-layout';
import { rivierSatelliteFrame } from '@/lib/rivier-satellite';

const esriCredit = basemapAttribution();
const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';

export const canCompareImagery = Boolean(token && esriCredit);

type AerialImage = { data: string; credit: string };
type Preview = { image?: AerialImage; error?: string };

async function loadImage(frame: BasemapFrame, alternative: boolean, previous?: Preview): Promise<Preview> {
  const { centerLng, centerLat, zoom, imgW, imgH } = frame;
  const image = previous?.image;
  let error: string | undefined;
  if (!alternative && esriCredit) {
    if (image?.credit === esriCredit) return { image };
    try {
      const data = await fetchBasemapForFrame(frame, '', fetchImageAsDataUrl, previous ? 'comparison' : 'preview');
      return { image: { data, credit: esriCredit } };
    } catch (cause) {
      error = cause instanceof ComparisonTileError ? cause.message : 'Esri could not load this view.';
    }
  }
  // An unsuccessful retry must never discard (or download again) the working
  // Mapbox frame. Only the exact same ground can be reused here.
  if (image?.credit === MAPBOX_ATTRIBUTION) return { image, error };
  if (!token) return { error };
  try {
    const url = buildSatelliteUrl(centerLng, centerLat, zoom, imgW, imgH, token);
    return { image: { data: await fetchImageAsDataUrl(url), credit: MAPBOX_ATTRIBUTION }, error };
  } catch {
    return { image, error: error ?? 'Mapbox could not load this view.' };
  }
}

// Never cache these pixels in the design, a sheet or the practice storage.
// Only retain the last in-flight request across React's double mount.
let pending: { key: string; request: ReturnType<typeof loadImage> } | undefined;
export function useRivierSatellite(drawing: BasemapFrame | null, wide = false, alternative = false) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<Preview & { key: string; extent: string }>();
  const extent = drawing ? JSON.stringify(rivierSatelliteFrame(drawing, wide)) : '';
  const key = JSON.stringify([extent, alternative, attempt]);
  const previous = result?.extent === extent ? result : undefined;
  const image = previous?.image;
  const loading = !!extent && result?.key !== key;
  useEffect(() => {
    if (!loading) return;
    let current = true;
    if (pending?.key !== key) pending = { key, request: loadImage(JSON.parse(extent), alternative, previous) };
    const { request } = pending;
    request.then(preview => { if (current) setResult({ key, extent, ...preview }); },
      () => { if (current) setResult({ key, extent, image }); }).finally(() => {
      if (pending?.request === request) pending = undefined;
    });
    return () => { current = false; };
  }, [key, extent, loading, alternative, previous, image]);
  return {
    image, loading, error: result?.key === key ? result.error : undefined,
    failed: result?.key === key && !image,
    retry: () => retry(n => n + 1),
  };
}

export default function RivierLandscape() {
  const { frame, project } = useMemo(rivierDrawing, []);
  const { image, failed } = useRivierSatellite(frame, true);
  return <div style={{ width: '100%', height: '100%', position: 'relative', background: '#304d37' }}>
    <svg aria-hidden width="100%" height="100%" viewBox="-320 -125 1600 890" preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute' }}>
      {image && <image href={image.data} x={-frame.imgW/2} y={-frame.imgH/2} width={2*frame.imgW} height={2*frame.imgH} preserveAspectRatio="none" />}
      {RIVIER_UITSIG_FIELDS.map(field => {
        const points = field.outlineM.slice(0, -1).map(p => {
          const [x,y] = project(samplePoint(p));
          return [x * frame.imgW, y * frame.imgH];
        });
        const mean = (axis: number) => points.reduce((sum, p) => sum + p[axis], 0) / points.length;
        return <g key={field.id}>
          <polygon points={points.join(' ')} fill={field.id === 'V01' ? '#f2b74c' : '#9ad668'} fillOpacity={0.28} stroke="#fff4b6" strokeWidth="3" />
          <g transform={`translate(${mean(0)} ${mean(1)}) scale(1.35)`}>
            <rect x="-40" y="-22" width="80" height="44" rx="12" fill="#102c20" />
            <text textAnchor="middle" fill="#fffdf0" fontSize="26" fontWeight="700" y="9">{field.id}</text>
          </g>
        </g>;
      })}
    </svg>
    <small style={{ position: 'absolute', right: 6, bottom: 6, padding: '2px 6px', borderRadius: 4, color: 'white', background: '#102c20df', fontSize: 11 }}>
      {image?.credit ?? (failed ? 'Field outlines · Satellite unavailable' : 'Loading satellite…')}
    </small>
  </div>;
}

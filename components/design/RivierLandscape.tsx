'use client';

import { useEffect, useMemo, useState } from 'react';
import { basemapAttribution, fetchBasemapForFrame, type BasemapFrame } from '@/lib/basemap-imagery';
import { buildSatelliteUrl, fetchImageAsDataUrl } from '@/lib/design-canvas';
import { RIVIER_UITSIG_FIELDS, rivierDrawing, samplePoint } from '@/lib/rivier-uitsig-layout';
import { rivierSatelliteFrame } from '@/lib/rivier-satellite';

const credit = basemapAttribution() || '© Mapbox © OpenStreetMap';
const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';

export const canCompareImagery = Boolean(token && basemapAttribution());

async function loadImage(frame: BasemapFrame, alternative: boolean) {
  const { centerLng, centerLat, zoom, imgW, imgH } = frame;
  const url = token ? buildSatelliteUrl(centerLng, centerLat, zoom, imgW, imgH, token) : '';
  const mapbox = (source: string) => source ? fetchImageAsDataUrl(source) : Promise.reject(new Error('Satellite unavailable'));
  if (alternative) return { data: await mapbox(url), credit: '© Mapbox © OpenStreetMap' };
  try {
    return { data: await fetchBasemapForFrame(frame, url, mapbox, true), credit };
  } catch (error) {
    if (!basemapAttribution() || !url) throw error;
    return { data: await mapbox(url), credit: '© Mapbox © OpenStreetMap' };
  }
}

// Never cache these pixels in the design, a sheet or the practice storage.
// Only retain the last in-flight request across React's double mount.
let pending: { key: string; request: ReturnType<typeof loadImage> } | undefined;
export function useRivierSatellite(drawing: BasemapFrame | null, wide = false, alternative = false) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; image?: { data: string; credit: string } }>();
  const key = drawing ? JSON.stringify([rivierSatelliteFrame(drawing, wide), alternative]) : '';
  useEffect(() => {
    if (!key) return;
    let current = true;
    if (pending?.key !== key) pending = { key, request: loadImage(JSON.parse(key)[0], alternative) };
    const { request } = pending;
    request.then(image => { if (current) setResult({ key, image }); },
      () => { if (current) setResult({ key }); }).finally(() => {
      if (pending?.request === request) pending = undefined;
    });
    return () => { current = false; };
  }, [key, attempt, alternative]);
  return {
    image: result?.key === key ? result.image : undefined,
    failed: result?.key === key && !result.image,
    retry: () => { setResult(undefined); retry(n => n + 1); },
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

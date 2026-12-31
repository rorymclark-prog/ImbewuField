'use client';
import { useState, useEffect, useMemo } from 'react';
import { fetchPhotoHistory, fitDisplay, inspectCorners, type PhotoSession } from './PhotoHistory';
import {
  flightLabel,
  studioPhotos,
  verifiedOriginal,
  type HistoricalPhoto,
} from '@/lib/studio-photo-history';
import { releaseCanvas, releaseImageSource } from '@/lib/release-canvas';
import type { CanvasFrame, DesignCanvasState } from '@/lib/design-canvas';

export type FlightChoice = { photo: HistoricalPhoto; omit: string[]; allSheets?: boolean };
type Props = {
  user: PhotoSession['user'];
  state: DesignCanvasState;
  frame: CanvasFrame;
  busy: boolean;
  prepare: (choice: FlightChoice) => void;
};

// A registered flight may cover only the property. Leave the uncovered part
// of the export as paper. It must never replace a calibrated working base.
export async function flightFrame(user: Props['user'], photo: HistoricalPhoto, frame: CanvasFrame) {
  const { draft, original } = photo;
  const blob = await verifiedOriginal(original, await user.getIdToken());
  const image = new Image();
  const url = URL.createObjectURL(blob);
  const canvas = document.createElement('canvas');
  try {
    image.src = url;
    await image.decode();
    if (image.naturalWidth !== draft.sourceWidth || image.naturalHeight !== draft.sourceHeight)
      throw Error('The flight dimensions changed.');
    const [a, b, c, d, e, f] = draft.matrix;
    if (a * d - b * c <= 0) throw Error('Review the flight alignment.');
    const density = Math.min(
      4,
      1 / Math.sqrt(a * d - b * c),
      Math.sqrt(12_000_000 / (frame.imgW * frame.imgH)),
    );
    canvas.width = Math.max(1, Math.round(frame.imgW * density));
    canvas.height = Math.max(1, Math.round(frame.imgH * density));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('The flight could not be drawn.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / frame.imgW, canvas.height / frame.imgH);
    ctx.transform(a, b, c, d, e, f);
    const footprint = inspectCorners(image);
    if (footprint) {
      ctx.beginPath();
      footprint.split(' ').forEach((pair, i) => {
        const [u, v] = pair.split(',').map(Number);
        const x = u * draft.sourceWidth,
          y = v * draft.sourceHeight;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.clip();
    }
    ctx.drawImage(image, 0, 0);
    const { underlayDataUrl: _unused, ...ground } = frame;
    return {
      ...ground,
      satDataUrl: canvas.toDataURL('image/png'),
      satAttribution:
        'Drone photo · ' +
        flightLabel(original.name) +
        ' · approximate alignment. White margins are outside photo coverage.',
    };
  } finally {
    URL.revokeObjectURL(url);
    releaseImageSource(image);
    releaseCanvas(canvas);
  }
}

export function FlightGuide({ user, state, frame, busy, prepare }: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<HistoricalPhoto[]>();
  const [id, setId] = useState('');
  const [allSheets, setAllSheets] = useState(false);
  const [omit, setOmit] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const { siteId } = state;
  // Studio recreates its frame during background sync. Keep the open list and
  // checkboxes in place unless the projection itself changes.
  const { centerLat, centerLng, zoom, imgW, imgH, mPerPx } = frame;
  const display = useMemo(
    () => ({ centerLat, centerLng, zoom, imgW, imgH, mPerPx }),
    [centerLat, centerLng, zoom, imgW, imgH, mPerPx],
  );
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    setError(false);
    setRows(undefined);
    void fetchPhotoHistory(user, siteId, signal)
      .then((data) => {
        if (signal.aborted) return;
        setRows(
          data.frame
            ? studioPhotos(siteId, data.frame, data.registrations, data.assets)
                .map((row) => fitDisplay(row, display))
                .filter((row): row is HistoricalPhoto => !!row)
            : [],
        );
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [user, siteId, display, open]);
  const selected = rows?.find((row) => row.draft.id === id);
  const optional = state.zones.filter(
    (z) =>
      z.feature &&
      z.status === 'proposed' &&
      !z.fieldBlock &&
      z.feature !== 'boundary' &&
      z.levelM == null &&
      z.measuredSlopePct == null &&
      !state.items.some((i) => i.fieldBlockId === z.id) &&
      !state.lines.some((l) => l.fieldBlockId === z.id),
  );
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)} lang="en" style={{ padding: '6px 0' }}>
      <summary style={{ cursor: 'pointer', paddingBlock: 12, fontWeight: 700 }}>
        Use a drone flight for ChatGPT
      </summary>
      <p>
        Prepare the overhead Photo Plan or the complete set from this flight. Alignment is approximate. Your saved
        background and drawing stay unchanged.
      </p>
      {error ? (
        <p role="alert">Could not load flights. Close and reopen to try again.</p>
      ) : !rows ? (
        <p role="status">Looking for aligned photos…</p>
      ) : !rows.length ? (
        <p>No aligned flights for this map.</p>
      ) : (
        <fieldset
          disabled={busy}
          style={{ padding: 10, border: '1px solid currentColor', borderRadius: 10, minWidth: 0 }}
        >
          <legend>Drone photo</legend>
          {rows.map((row, i) => (
            <label
              key={row.draft.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                minHeight: 44,
                overflowWrap: 'anywhere',
              }}
            >
              <input
                type="radio"
                name="mapFlight"
                checked={row.draft.id === id}
                onChange={() => setId(row.draft.id)}
              />
              {flightLabel(row.original.name)}{' '}
              {rows.some((other) => other !== row && other.original.id === row.original.id)
                ? ' · alignment ' + (i + 1)
                : ''}
            </label>
          ))}
          {selected && (
            <>
              <p>{selected.draft.note}</p>
              <label style={{display:'block', paddingBlock:10}}>
                <input type="checkbox" checked={allSheets} onChange={e => setAllSheets(e.currentTarget.checked)} />
                Prepare all available sheets from this flight
              </label>
              {optional.length > 0 && (
                <details>
                  <summary style={{ cursor: 'pointer', paddingBlock: 10 }}>
                    Leave proposed areas out of this copy
                  </summary>
                  {optional.map((z, i) => (
                    <label
                      key={z.id}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}
                    >
                      <input
                        type="checkbox"
                        checked={omit.includes(z.id)}
                        onChange={(e) =>
                          setOmit(e.currentTarget.checked ? [...omit, z.id] : omit.filter((x) => x !== z.id))
                        }
                      />
                      {i + 1}. {z.name || z.feature?.replace(/_/g, ' ')}
                    </label>
                  ))}
                  <p>
                    Only the selected outlines and their entries are omitted. Separate items and lines remain.
                  </p>
                </details>
              )}
              <button
                type="button"
                style={{
                  minHeight: 44,
                  width: '100%',
                  padding: 10,
                  background: '#174536',
                  color: 'white',
                  borderRadius: 8,
                }}
                onClick={() =>
                  prepare({
                    photo: selected,
                    allSheets,
                    omit: optional.filter((z) => omit.includes(z.id)).map((z) => z.id),
                  })
                }
              >
                Prepare drone plan · no AI charge
              </button>
            </>
          )}
        </fieldset>
      )}
    </details>
  );
}

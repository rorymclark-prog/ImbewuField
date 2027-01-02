/**
 * Lining a satellite picture up with the drawing.
 *
 * Satellite pictures are rarely pinned to the ground exactly, and two providers can disagree with
 * each other by several metres over the same roof. At Mzomoyethu the Esri picture sits about 4 m
 * from the Mapbox one, so a house traced over one looked wrong over the other, and an AI map
 * painted from the mismatched pair drew the building in the wrong place.
 *
 * The correction moves ONLY THE PICTURE. No point, line, area or metre in the drawing changes:
 * the same frame is simply filled from a view centred a few metres away. It is kept per provider,
 * because each one is wrong by its own amount and Studio can fall back from one to the other.
 */

/** Same names as lib/basemap-imagery. Kept free of imports so the assistant connector can share it. */
type BasemapProvider = 'esri' | 'mapbox';
type BasemapFrame = { centerLng: number; centerLat: number; zoom: number };

/**
 * How far the picture is moved on screen, in metres. Moving it is not the same as saying it is
 * right: `checkedAt` is set only when someone confirms the fit, and any later move clears it.
 * A confirmed 0, 0 means "looked at, lines up".
 */
export interface SatelliteShift { eastM: number; northM: number; checkedAt?: string }
export type SatelliteShifts = Partial<Record<BasemapProvider, SatelliteShift>>;
type Move = Pick<SatelliteShift, 'eastM' | 'northM'>;

export const SATELLITE_NAME: Readonly<Record<BasemapProvider, string>> = { esri: 'Esri', mapbox: 'Mapbox' };
/** Further out than this is a wrong site or a wrong tap, not imagery drift. */
export const MAX_SATELLITE_SHIFT_M = 30;
export const SATELLITE_SHIFT_STEP_M = 0.25;
export const NO_SHIFT: Readonly<Move> = { eastM: 0, northM: 0 };

/** Web Mercator's sphere, the one computeCanvasFrame and every tile use. */
const EARTH_M = 6378137;

export function clampShift({ eastM, northM }: Move): Move {
  const fit = (v: number) => (Number.isFinite(v)
    ? Math.round(Math.min(MAX_SATELLITE_SHIFT_M, Math.max(-MAX_SATELLITE_SHIFT_M, v)) * 100) / 100 : 0);
  return { eastM: fit(eastM), northM: fit(northM) };
}

/**
 * The saved shift, or null when this provider's picture was never moved or checked here. Use
 * shiftChecked to ask whether someone confirmed it.
 * A damaged entry reads as null. It must never stop the drawing opening, nor move a picture.
 */
export function savedShift(shifts: unknown, provider: BasemapProvider | null): SatelliteShift | null {
  if (!provider || !shifts || typeof shifts !== 'object') return null;
  const row = (shifts as Record<string, unknown>)[provider] as SatelliteShift | undefined;
  if (!row || typeof row !== 'object') return null;
  if (row.checkedAt !== undefined && typeof row.checkedAt !== 'string') return null;
  const ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_SATELLITE_SHIFT_M;
  return ok(row.eastM) && ok(row.northM) ? row : null;
}

/** True only when someone confirmed this provider's picture sits under the drawing as it is now. */
export function shiftChecked(shifts: unknown, provider: BasemapProvider | null): boolean {
  return !!savedShift(shifts, provider)?.checkedAt;
}

/** What an assistant is told. A moved picture nobody confirmed must not read as an aligned one. */
export function alignmentReport(shifts: unknown, provider: BasemapProvider): 'unchecked' | (SatelliteShift & { confirmed: boolean }) {
  const row = savedShift(shifts, provider);
  return row ? { ...row, confirmed: !!row.checkedAt } : 'unchecked';
}

/** The view to FETCH so the picture lands moved by `shift`. Moving it east means looking further west. */
export function shiftedFrame<T extends BasemapFrame>(frame: T, shift: Move | null): T {
  if (!shift || (!shift.eastM && !shift.northM)) return frame;
  const degrees = 180 / (Math.PI * EARTH_M);
  return { ...frame,
    centerLng: frame.centerLng - shift.eastM * degrees / Math.cos(frame.centerLat * Math.PI / 180),
    centerLat: frame.centerLat - shift.northM * degrees };
}

/** Frame pixels between the picture already painted and where it should sit, for a live preview. */
export function shiftPixels(frame: BasemapFrame, painted: Move, wanted: Move): [number, number] {
  const mPerPx = 2 * Math.PI * EARTH_M * Math.cos(frame.centerLat * Math.PI / 180) / (512 * 2 ** frame.zoom);
  return [(wanted.eastM - painted.eastM) / mPerPx, (painted.northM - wanted.northM) / mPerPx];
}

export function describeShift({ eastM, northM }: Move): string {
  const part = (v: number, plus: string, minus: string) => (v ? `${Math.abs(v).toFixed(1)} m ${v > 0 ? plus : minus}` : '');
  return [part(eastM, 'east', 'west'), part(northM, 'north', 'south')].filter(Boolean).join(', ') || 'not moved';
}

// Moving a saved drawing onto another map frame. Studio and the connector both do
// this when they bring back a saved version, and must land every point on the same
// ground. No browser, image or storage dependencies.
import { readMapSketchNotes } from '../functions/src/connector/map-sketch-notes';
import { makeMercatorUnprojector, type StudioFrame } from './studio-projection';

export type DesignBaseMode = 'satellite' | 'photo' | 'blank';
type Point = [number, number];
export interface Reframable {
  frame: StudioFrame;
  items: Array<{ x: number; y: number }>;
  zones: Array<{ points: Point[] }>;
  lines: Array<{ points: Point[] }>;
  baseMode?: string;
  useCustomBase?: boolean;
  customBase?: object | null;
  mapSketchNotes?: unknown;
}

/**
 * The single back-compatible answer to which ground is showing.
 *
 * `useCustomBase` was the old two-state storage contract. Do not let each caller interpret it
 * while also adding blank: old saved farms must still resolve exactly as they did before mode was
 * introduced, or a reload turns a farmer's chosen photo into a different map without asking.
 */
export function designBaseMode(
  state: Pick<Reframable, 'baseMode' | 'useCustomBase' | 'customBase'> | null | undefined,
): DesignBaseMode {
  if (state?.baseMode === 'satellite' || state?.baseMode === 'blank') return state.baseMode;
  if (state?.baseMode === 'photo') return state.customBase ? 'photo' : 'satellite';
  return state?.useCustomBase === true && state.customBase ? 'photo' : 'satellite';
}

// Re-normalises saved geometry into a freshly-recomputed frame. If the new frame is
// (within tolerance) the same as the one the state was saved with, returns state
// unchanged — this is the common case and must stay a cheap no-op.
export function migrateStateToFrame<T extends Reframable>(
  state: T,
  newFrame: StudioFrame,
  project: (lngLat: [number, number]) => [number, number],
): T {
  const f = state.frame;
  const sameFrame =
    Math.abs(f.centerLng - newFrame.centerLng) < 1e-7 &&
    Math.abs(f.centerLat - newFrame.centerLat) < 1e-7 &&
    Math.abs(f.zoom - newFrame.zoom) < 1e-6 &&
    f.imgW === newFrame.imgW &&
    f.imgH === newFrame.imgH;
  if (sameFrame) return state;

  // ON A CUSTOM BASE, GEOMETRY IS ANCHORED TO THE PHOTO, NOT TO THE EARTH. The farmer placed
  // every bed against pixels of their own drone shot, which carries no georeferencing at all —
  // so re-projecting those points through Web-Mercator because the SATELLITE frame recomputed
  // (a re-traced boundary is enough to trigger that) would slide the whole design off the
  // photo it was drawn on. The frame stamp still updates so the no-op fast path above works on
  // the next call; the points stay exactly where the farmer put them.
  if ((designBaseMode(state) === 'photo' && state.customBase) || designBaseMode(state) === 'blank') {
    return { ...state, frame: newFrame };
  }

  const unprojectOld = makeMercatorUnprojector(f.centerLng, f.centerLat, f.zoom, f.imgW, f.imgH);
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  const remap = (pt: [number, number]): [number, number] => {
    const lngLat = unprojectOld(pt);
    const [x, y] = project(lngLat);
    return [clamp01(x), clamp01(y)];
  };

  const items = state.items.map((item) => {
    const [x, y] = remap([item.x, item.y]);
    return { ...item, x, y };
  });
  const zones = state.zones.map((z) => ({ ...z, points: z.points.map(remap) }));
  const lines = state.lines.map((l) => ({ ...l, points: l.points.map(remap) }));

  const notes = readMapSketchNotes(state.mapSketchNotes);
  return { ...state, frame: newFrame, items, zones, lines,
    ...(notes.length ? { mapSketchNotes: notes.map(n => ({ ...n, points: n.points.map(remap) })) } : {}) };
}

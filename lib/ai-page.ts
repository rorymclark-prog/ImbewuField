import type { DesignCanvasState } from './design-canvas';
import type { RenderSceneRefLayers } from './render-scene';
import type { RenderSheetSpec } from './render-jobs';
import type { StudioFrame } from './studio-projection';

type Point = [number, number];
type Layer = 'items' | 'lines' | 'zones';
type Drawing = Pick<DesignCanvasState, Layer>;
export interface Landmark { layer: Layer; id: string; label: string; point?: Point }

function sameFrame(a: StudioFrame, b: StudioFrame) {
  // A fit calculated from the same metres-per-pixel can differ by one rounding step.
  return (['centerLat','centerLng','imgW','imgH','zoom','mPerPx'] as const).every(k =>
    Number.isFinite(a[k]) && Math.abs(a[k] - b[k]) <= Number.EPSILON * Math.max(1, Math.abs(a[k])) * 4);
}

function samePath(a: Point[], b: Point[]) {
  return a.length === b.length && [b, [...b].reverse()].some(path =>
    a.every(([x,y],i) => path[i][0] === x && path[i][1] === y));
}

export function baseCandidates(current: DesignCanvasState, base: DesignCanvasState, name: (id:string)=>string): Landmark[] {
  if (!current.siteId || current.siteId !== base.siteId || !sameFrame(current.frame, base.frame)) {
    throw Error('Choose a base map from this garden with the same map frame. Align other photos in Studio first.');
  }
  const ids = new Set([...current.items, ...current.lines, ...current.zones].map(x => x.id));
  const options: Landmark[] = [];
  for (const layer of ['items','lines','zones'] as const) {
    for (const row of base[layer]) {
      if (ids.has(row.id) || row.status === 'proposed') continue;
      if ('zone' in row && !row.feature) continue;
      if (row.status !== 'existing' && !('feature' in row && row.feature)) continue;
      const label = 'defId' in row ? row.label || name(row.defId)
        : row.name || ('kind' in row ? row.kind : row.feature || 'Area');
      const duplicate = 'defId' in row
        ? current.items.some(a => a.defId === row.defId && a.x === row.x && a.y === row.y)
        : 'kind' in row
          ? current.lines.some(a => a.kind === row.kind && samePath(a.points, row.points))
          : current.zones.some(a => a.feature === row.feature && samePath(a.points, row.points));
      if (!duplicate) options.push({layer, id:row.id, label,
        point: 'defId' in row ? [row.x,row.y] : row.points[0]});
    }
  }
  return options;
}

// An old tank or gate can have moved between flights. Only confirmed records
// travel to the temporary sheet. Never restore an entire drawing to borrow a tree.
export function withBaseLandmarks(current: DesignCanvasState, base: DesignCanvasState, ids: string[]) {
  const available = baseCandidates(current, base, id => id);
  const selected = new Set(ids);
  if (!ids.every(id => available.some(row => row.id === id)) ||
      [...base.items,...base.lines,...base.zones].filter(x=>selected.has(x.id)).length !== selected.size) {
    throw Error('Review your base map selection again.');
  }
  return {
    ...current,
    items: [...current.items, ...base.items.filter(x => selected.has(x.id))],
    lines: [...current.lines, ...base.lines.filter(x => selected.has(x.id))],
    zones: [...current.zones, ...base.zones.filter(x => selected.has(x.id))],
  };
}

// A garden may have only open fence lines. These are viewport hints only, never
// a surveyed boundary. Include route ends and rotated footprints on every sheet.
export function pageExtent(state: Drawing, frame: Pick<StudioFrame,'imgW'|'imgH'|'mPerPx'>,
  refs: RenderSceneRefLayers, size: (id: string) => {wM?: number; hM?: number} | undefined) {
  const w = frame.imgW * frame.mPerPx, h = frame.imgH * frame.mPerPx;
  if (!(w > 0 && h > 0)) return refs.boundary;
  const points: Point[] = [...refs.boundary, ...refs.house, ...refs.driveway];
  for (const shape of [...state.lines, ...state.zones]) for (const p of shape.points) points.push(p);
  for (const item of state.items) {
    const def = size(item.defId);
    const angle = (item.rot ?? 0) * Math.PI / 180;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const dx = item.wM ?? def?.wM ?? 0, dy = item.hM ?? def?.hM ?? 0;
    const x = (dx * c + dy * s) / (2 * w), y = (dy * c + dx * s) / (2 * h);
    points.push([item.x - x, item.y - y], [item.x + x, item.y + y]);
  }
  const clip = (n: number) => Math.min(1, Math.max(0, n));
  const valid = points.filter(([x,y]) => Number.isFinite(x) && Number.isFinite(y))
    .map(([x,y]): Point => [clip(x), clip(y)]);
  if (valid.length === 2) valid.push([valid[0][0],valid[1][1]]);
  return valid;
}

import { wholePageSettings } from './ai-render/whole-page';
export { PAGE_MARKER, assertPageContract, pageShapeChanged } from './ai-render/whole-page';

/** `image` is the exact sheet kept for comparison. `guide` is the only picture the model receives. */
export function aiPageSpec(key: string, label: string, image: string, guide: string, style: string,
  background: string, features: string[]): RenderSheetSpec {
  return {key, compositeDataUrl: image, guideDataUrl: guide, ...wholePageSettings(label, style, background, features, 'overhead', key)};
}

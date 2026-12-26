import clipping from 'polygon-clipping';
import { fieldBlockRectangleFootprint } from './bed-block';
import type { CanvasFrame, DesignCanvasState, PlacedItem } from './design-canvas';
import type { MapRefLayers } from './base-layers';
import { ELEMENTS_BY_ID } from './design-elements';
import { MAX_REVIEW_LENGTH, readComparison, reviewContent } from './garden-options';

export async function openReview(token: string, owner: string, state: DesignCanvasState) {
  const invalid = 'This review link is incomplete. Ask for a new comparison.';
  if (!token || token.length > MAX_REVIEW_LENGTH || !/^[a-zA-Z0-9_-]+$/.test(token)) throw new Error(invalid);
  let link;
  try {
    link = JSON.parse(atob(token.replace(/-/g, '+').replace(/_/g, '/')));
  } catch { throw new Error(invalid); }
  if (link?.version !== 1 || typeof link.stamp !== 'string') throw new Error(invalid);
  const request = readComparison(link.request);
  const raw = new TextEncoder().encode(reviewContent(owner, state, request));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
  const stamp = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('');
  if (stamp !== link.stamp) throw new Error('This link does not match your account or the latest plan. Check your account and ask for fresh options.');
  // An old plan may refer to a retired symbol. Refuse an incomplete preview
  // instead of losing the entire Studio to a render-time exception.
  for (const item of state.items) footprint(item, state.frame);
  return request;
}

export function footprint(item: PlacedItem, frame: Pick<CanvasFrame,'imgW'|'imgH'|'mPerPx'>) {
  const def = ELEMENTS_BY_ID[item.defId];
  const wM = item.wM ?? def?.wM, hM = item.hM ?? def?.hM;
  if (!def || !Number.isFinite(wM) || !Number.isFinite(hM) || wM <= 0 || hM <= 0)
    throw new Error('Check the item sizes in Design Studio.');
  return fieldBlockRectangleFootprint({ ...item, wM, hM }, frame);
}

// Follow the field planner's conservative rectangles, including for round
// objects. These exclusions cannot establish access, drainage or safe spacing.
export function placementProblem(plan: DesignCanvasState, moving: Set<string>, frame: CanvasFrame, refs: MapRefLayers) {
  if (refs.boundary.length < 3) return 'Trace the site boundary first, then ask for new options.';
  if (!Number.isFinite(frame.mPerPx) || frame.mPerPx <= 0 || frame.imgW !== plan.frame.imgW || frame.imgH !== plan.frame.imgH)
    return 'Check the scale and map frame before moving anything.';
  try {
    const others = plan.items.filter(i => !moving.has(i.id)).map(i => footprint(i, frame));
    const fixed = [refs.house, ...(refs.drivewayClosed ? [refs.driveway] : []),
      ...plan.zones.filter(z => ['house','driveway','patio'].includes(z.feature ?? '')).map(z => z.points)];
    for (const item of plan.items) {
      if (!moving.has(item.id)) continue;
      const ring = footprint(item, frame);
      if (ring.some(([x,y]) => x < 0 || x > 1 || y < 0 || y > 1) || clipping.difference([ring], [refs.boundary]).length)
        return 'Part of a moved item falls outside the site or map.';
      if (fixed.some(p => p.length >= 3 && clipping.intersection([ring], [p]).length))
        return 'A moved item overlaps a building or paved area.';
      if (others.some(p => clipping.intersection([ring], [p]).length))
        return 'Two item footprints overlap. Try another position.';
      others.push(ring);
    }
    return null;
  } catch { return 'Unable to check footprints. Review the map and item sizes in Design Studio.'; }
}

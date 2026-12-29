// The connector and Studio both check proposals. A review URL is untrusted
// input, never a grant of access to a site or permission to save an edit.
export type Move = { itemId: string; x: number; y: number };
export type GardenOption = { moves: Move[] };
export type Comparison = { anchorId?: string; options: GardenOption[] };
interface Point { x: number; y: number }
interface Item extends Point { id: string; status?: string; fieldBlockId?: string }
interface Layout { items: Item[]; frame: { imgW: number; imgH: number } }
export const REVIEW_PREFIX = '#garden-options=';
export const MAX_REVIEW_LENGTH = 6000;
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9:_.,-]{1,160}$/.test(id);
const inFrame = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
const exact = (obj: unknown, keys: string[]) => !!obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).every(k => keys.includes(k));

export function readComparison(input: unknown): Comparison {
  const request = input as Comparison;
  if (!exact(input, ['anchorId', 'options']) || (request.anchorId !== undefined && !validId(request.anchorId))
      || !Array.isArray(request.options) || !request.options.length || request.options.length > 3) {
    throw new Error('Provide one to three layouts and an optional reference item.');
  }
  const options = request.options.map(o => {
    if (!exact(o, ['moves']) || !Array.isArray(o.moves) || !o.moves.length || o.moves.length > 8) {
      throw new Error('Each layout can move one to eight proposed items.');
    }
    const seen = new Set<string>();
    const moves = o.moves.map(m => {
      if (!exact(m, ['itemId','x','y']) || !validId(m.itemId) || !inFrame(m.x) || !inFrame(m.y))
        throw new Error('Use an item ID and a centre within the map frame.');
      if (seen.has(m.itemId) || m.itemId === request.anchorId) throw new Error('Move each item once and keep the reference fixed.');
      seen.add(m.itemId);
      return { itemId: m.itemId, x: m.x, y: m.y };
    });
    return { moves };
  });
  const distinct = new Set(options.map(o => JSON.stringify(o.moves.map(m => JSON.stringify(m)).sort())));
  if (distinct.size !== options.length) throw new Error('Remove duplicate layouts.');
  return { anchorId: request.anchorId, options };
}

export function pixels(a: Point, b: Point, f: Layout['frame']) {
  return Math.hypot((a.x - b.x) * f.imgW, (a.y - b.y) * f.imgH);
}

export function compareLayouts<T extends Layout>(state: T, input: unknown) {
  const request = readComparison(input);
  const items = new Map(state.items.map(i => [i.id, i]));
  if (items.size !== state.items.length || ![state.frame.imgW, state.frame.imgH].every(n => Number.isFinite(n) && n > 0))
    throw new Error('Check the saved map and its item IDs in Design Studio.');
  const anchor = request.anchorId ? items.get(request.anchorId) : undefined;
  if (request.anchorId && (!anchor || !inFrame(anchor.x) || !inFrame(anchor.y))) throw new Error('Choose a reference item on this map.');
  return request.options.map(({moves}, index) => {
    const changed = new Map<string, Item>();
    const differences = moves.map(({ itemId, x, y }) => {
      const item = items.get(itemId);
      if (!item || item.status !== 'proposed' || item.fieldBlockId !== undefined || !inFrame(item.x) || !inFrame(item.y))
        throw new Error('Only standalone items explicitly marked proposed on this map can move.');
      if (item.x === x && item.y === y) throw new Error('Leave unchanged items out of the proposal.');
      changed.set(itemId, { ...item, x, y });
      const before = anchor && pixels(item, anchor, state.frame);
      const after = anchor && pixels({x,y}, anchor, state.frame);
      return { itemId, from: { x: item.x, y: item.y }, to: { x, y },
        changeToReferencePercent: before && after !== undefined ? Math.round((after / before - 1) * 100) : null };
    });
    const preview: T = { ...state, items: state.items.map(i => changed.get(i.id) ?? i) };
    return { name: 'ABC'[index], preview, differences };
  });
}

// Bind the suggested moves to this user's exact saved design, including its
// revision. A stale link must never replace a farmer's more recent work.
export function reviewContent(owner: string, state: {step?: string; rev?: number}, proposal: Comparison) {
  // Sync keeps each device on its own Studio step. A farmer opening the
  // same saved geometry on a phone may be looking at a different tab.
  const snapshot = { ...state, step: undefined, rev: state.rev ?? 0 };
  return JSON.stringify([1, owner, snapshot, readComparison(proposal)]);
}

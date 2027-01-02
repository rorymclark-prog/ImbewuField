// One command at a time from a connected assistant to the ImbewuField screen its owner has open.
//
// The connector writes a command beside the owner's other synced records. A signed-in browser
// where the owner allowed screen control claims it, acts and reports what the screen now shows.
// Commands move the view. They cannot add, move or delete anything in a drawing.
// Shared by the connector (functions/src/connector/live-app.ts) and the app, so keep it pure.
import { DESIGN_LAYER_KEYS, type DesignLayerKey } from './design-elements';

/** Both live under user_map_data/{uid}/data, which the existing rules already keep to the owner. */
export const LIVE_LINK_DOC = 'live_assistant';
export const LIVE_PICTURE_DOC = 'live_assistant_picture';
/** Opening this link asks the owner once whether assistants may move this screen. */
export const LIVE_CONTROL_HASH = '#assistant-control';
/** A Firestore document holds 1 MiB. Leave room for the rest of the record. */
export const MAX_LIVE_PICTURE = 700_000;

export const LIVE_STEPS = ['base', 'sector', 'water', 'earthworks', 'zones', 'planting', 'structures', 'review', 'glossy'] as const;
export const LIVE_BACKGROUNDS = ['photo', 'satellite', 'blank'] as const;
export const LIVE_LAYERS = DESIGN_LAYER_KEYS;
/** The layers that hold the grower's own features. The rest are map furniture and overlays. */
const FEATURE_LAYERS: readonly DesignLayerKey[] = ['water', 'earthworks', 'zones', 'planting', 'structures', 'access', 'animals', 'ground'];

export type LiveView = { fit?: true; featureIds?: string[]; x?: number; y?: number; zoom?: number };
export type LiveLayers = { show?: DesignLayerKey[]; hide?: DesignLayerKey[]; only?: DesignLayerKey[] };
export type LiveCommand = {
  /** Null only for a plain look at whatever is open. */
  siteId: string | null;
  /** Open this garden first when another page is showing. */
  open: boolean;
  step?: (typeof LIVE_STEPS)[number];
  background?: (typeof LIVE_BACKGROUNDS)[number];
  panels?: 'shown' | 'hidden';
  layers?: LiveLayers;
  select?: string[];
  view?: LiveView;
  picture?: boolean;
};
export type LiveState = {
  page: 'studio' | 'other';
  siteId: string | null;
  step: (typeof LIVE_STEPS)[number] | null;
  background: (typeof LIVE_BACKGROUNDS)[number] | null;
  /** False while the pixels are still loading, or when there is no background image. */
  imageShown: boolean;
  layers: string[];
  panels: 'shown' | 'hidden' | null;
  view: { zoom: number; x: number; y: number } | null;
  selected: string[];
  /** False when the browser tab is behind another tab or window. */
  onScreen: boolean;
};
export const LIVE_REFUSALS = ['typing', 'drawing', 'review-open', 'no-photo', 'not-ready', 'elsewhere', 'declined', 'failed'] as const;
export type LiveRefusal = (typeof LIVE_REFUSALS)[number];
export type LiveReply = { ok: boolean; reason?: LiveRefusal; missing?: string[]; picture?: boolean; state: LiveState };
/** `command` and `reply` are JSON text. Only the connector writes a command. */
export type LiveLink = {
  id: string;
  status: 'waiting' | 'claimed' | 'done' | 'expired';
  command: string;
  by: string;
  sentAt: number;
  tab?: string;
  reply?: string;
};

export function applyLiveLayers<T extends Record<DesignLayerKey, boolean>>(current: T, change: LiveLayers): T {
  const next = { ...current };
  if (change.only) for (const key of FEATURE_LAYERS) next[key] = change.only.includes(key);
  for (const key of [...(change.only ?? []), ...(change.show ?? [])]) next[key] = true;
  for (const key of change.hide ?? []) next[key] = false;
  return next;
}

type Shapes = {
  items: { id: string; x: number; y: number }[];
  zones: { id: string; points: [number, number][] }[];
  lines: { id: string; points: [number, number][] }[];
};
/** Saved points of the named features, and any ID this drawing does not have. */
export function liveFeaturePoints(state: Shapes, ids: string[]) {
  const points: [number, number][] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const item = state.items.find(row => row.id === id);
    const path = [...state.zones, ...state.lines].find(row => row.id === id);
    if (item) points.push([item.x, item.y]);
    else if (path) points.push(...path.points);
    else missing.push(id);
  }
  return { points, missing };
}

export type Transform = { k: number; tx: number; ty: number };
const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const LIVE_MAX_ZOOM = 6;
/** Centre the canvas on some drawing positions (0 to 1). Without a zoom, leave space around them. */
export function liveTransform(points: [number, number][], imgW: number, imgH: number, zoom?: number): Transform {
  const xs = points.map(p => p[0] * imgW), ys = points.map(p => p[1] * imgH);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // A single symbol has no extent. A sixth of the frame keeps its neighbours in view.
  const fitted = 0.7 * Math.min(imgW / Math.max(x1 - x0, imgW / 6), imgH / Math.max(y1 - y0, imgH / 6));
  const k = between(zoom ?? fitted, 1, LIVE_MAX_ZOOM);
  return { k, tx: imgW / 2 - (k * (x0 + x1)) / 2, ty: imgH / 2 - (k * (y0 + y1)) / 2 };
}
export function liveViewOf({ k, tx, ty }: Transform, imgW: number, imgH: number) {
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { zoom: round(k), x: round((imgW / 2 - tx) / k / imgW), y: round((imgH / 2 - ty) / k / imgH) };
}

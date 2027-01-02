'use client';

// Lets a connected assistant move the open Design Studio. Every change goes through the same
// handlers as the owner's own buttons.
import { useEffect, useRef, type RefObject } from 'react';
import type { CanvasFrame, DesignBaseMode, DesignCanvasState, WizardStep } from './design-canvas';
import type { DesignLayerState } from './design-elements';
import { itemLayerKeys, lineLayerKeys, zoneLayerKey } from './design-layer-membership';
import { applyLiveLayers, LIVE_LAYERS, liveFeaturePoints, type LiveCommand, type LiveRefusal, type LiveReply, type LiveState } from './live-assistant';
import { isEditing, registerStudio, until, wait, type LiveAnswer } from './live-assistant-client';

/** What DesignCanvas offers while it is on screen. */
export type LiveCanvas = {
  fit: () => void;
  /** No points keeps the current centre. */
  show: (points: [number, number][] | null, zoom?: number) => void;
  view: () => LiveState['view'];
  drafting: () => boolean;
  picture: () => Promise<string>;
};

export type LiveStudioView = {
  siteId: string | null;
  /** True once this garden's saved design has settled. */
  ready: boolean;
  state: DesignCanvasState | null;
  frame: CanvasFrame | null;
  background: DesignBaseMode;
  hasPhoto: boolean;
  /** True once the pixels on screen belong to the chosen background. */
  imageReady: () => boolean;
  layers: DesignLayerState;
  panels: boolean;
  selected: string[];
  /** A saved version, comparison, print or other full-screen window is open. */
  covered: boolean;
  drawing: boolean;
  unsaved: boolean;
  canvas: RefObject<LiveCanvas>;
  setStep: (step: WizardStep) => void;
  setBackground: (mode: DesignBaseMode) => void;
  setLayers: (layers: DesignLayerState) => void;
  setPanels: (shown: boolean) => void;
  select: (ids: string[]) => void;
  /** Base can open on a read-only dated map. This switches to the working drawing. */
  showWorkingDrawing: () => void;
};

export function liveStudioState(now: LiveStudioView): LiveState {
  return {
    page: 'studio', siteId: now.siteId, step: now.state?.step ?? null, background: now.state ? now.background : null,
    imageShown: now.background !== 'blank' && now.imageReady(),
    layers: LIVE_LAYERS.filter(key => now.layers[key]), panels: now.panels ? 'shown' : 'hidden',
    view: now.canvas.current?.view() ?? null, selected: now.selected.slice(0, 50),
    onScreen: document.visibilityState === 'visible',
  };
}

export function liveStudioBusy(now: LiveStudioView): LiveRefusal | null {
  if (now.covered) return 'review-open';
  if (now.drawing || now.canvas.current?.drafting()) return 'drawing';
  return now.unsaved || isEditing(document.activeElement) ? 'typing' : null;
}

/** Zooming to something hidden would show bare ground, so turn on a layer that draws it. */
function showLayersOf(design: DesignCanvasState, ids: string[], layers: DesignLayerState): DesignLayerState {
  const next = { ...layers };
  for (const keys of [
    ...design.items.filter(row => ids.includes(row.id)).map(row => itemLayerKeys(row.defId)),
    ...design.zones.filter(row => ids.includes(row.id)).map(row => [zoneLayerKey(row)]),
    ...design.lines.filter(row => ids.includes(row.id)).map(row => lineLayerKeys(row.kind)),
  ]) if (keys.length && !keys.some(key => next[key])) next[keys[0]] = true;
  return next;
}

/** A saved photo is drawn once as uploaded and again with the owner's alignment. Wait for both. */
async function imageSettled(read: () => LiveStudioView, ms: number, settleMs: number) {
  if (!await until(() => read().imageReady(), ms)) return;
  for (let shown: unknown, tries = 0; tries < 5 && shown !== read().frame?.satDataUrl; tries++) {
    shown = read().frame?.satDataUrl;
    await wait(settleMs * 2);
  }
}

export async function applyToStudio(read: () => LiveStudioView, command: LiveCommand, settleMs = 300): Promise<LiveAnswer> {
  const done = (reply: Partial<LiveReply> = {}, jpeg?: string): LiveAnswer =>
    ({ ok: !reply.reason, ...reply, ...(jpeg ? { jpeg } : {}), state: liveStudioState(read()) });
  const settle = () => wait(settleMs);
  if (!await until(() => read().ready && !!read().state && !!read().frame, 15_000)) return done({ reason: 'not-ready' });
  const moves = command.step || command.background || command.panels || command.layers || command.select || command.view;
  const refusal = moves || read().covered ? liveStudioBusy(read()) : null;
  if (refusal) return done({ reason: refusal });
  if (command.background === 'photo' && !read().hasPhoto) return done({ reason: 'no-photo' });

  const design = read().state!;
  const missing = [...new Set([
    ...liveFeaturePoints(design, command.select ?? []).missing,
    ...liveFeaturePoints(design, command.view?.featureIds ?? []).missing,
  ])];
  const needsCanvas = !!(command.select || command.view || command.picture);
  // The finished sheets have no canvas to zoom or photograph.
  const step: WizardStep | undefined = command.step ?? (needsCanvas && design.step === 'glossy' ? 'review' : undefined);
  if (step && step !== design.step) { read().setStep(step); await settle(); }
  // Base may first offer a dated, read-only map in place of the working drawing.
  if (read().state!.step !== 'glossy' && !read().canvas.current) { read().showWorkingDrawing(); await settle(); }
  if (needsCanvas && !await until(() => !!read().canvas.current, 5_000)) return done({ reason: 'not-ready' });

  if (command.background && command.background !== read().background) {
    read().setBackground(command.background);
    await settle();
    await until(() => read().background === command.background, 2_000);
    if (command.background !== 'blank') await imageSettled(read, 12_000, settleMs);
    // Studio returns to the satellite map by itself when a saved photo cannot be opened.
    if (read().background !== command.background) return done({ reason: 'failed' });
  } else if (command.picture && read().background !== 'blank') await imageSettled(read, 8_000, settleMs);

  const named = [...(command.select ?? []), ...(command.view?.featureIds ?? [])];
  if (command.layers || named.length)
    read().setLayers(showLayersOf(read().state!, named, applyLiveLayers(read().layers, command.layers ?? {})));
  if (command.panels) read().setPanels(command.panels === 'shown');
  if (command.select) read().select(command.select.filter(id => !missing.includes(id)));
  await settle();
  const { view } = command;
  if (view?.fit) read().canvas.current?.fit();
  else if (view?.featureIds) {
    const { points } = liveFeaturePoints(read().state!, view.featureIds);
    if (points.length) read().canvas.current?.show(points, view.zoom);
  } else if (view) read().canvas.current?.show(view.x !== undefined && view.y !== undefined ? [[view.x, view.y]] : null, view.zoom);
  if (view) await settle();
  const extra = missing.length ? { missing } : {};
  if (!command.picture) return done(extra);
  // Labels and images repaint after the last change.
  await settle();
  const jpeg = await read().canvas.current?.picture().catch(() => undefined);
  return done(jpeg ? extra : { ...extra, reason: 'failed' }, jpeg);
}

export function useLiveStudio(view: LiveStudioView, active: boolean): void {
  const latest = useRef(view);
  latest.current = view;
  useEffect(() => {
    if (!active) return undefined;
    const read = () => latest.current;
    return registerStudio({
      siteId: () => read().siteId,
      state: () => liveStudioState(read()),
      busy: () => liveStudioBusy(read()),
      apply: command => applyToStudio(read, command),
    });
  }, [active]);
}

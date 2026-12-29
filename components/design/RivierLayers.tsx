'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronsDown, ChevronsUp, Layers3, Map, Shapes, Sprout, Tag, X } from 'lucide-react';
import type { DesignLayerState } from '@/lib/design-elements';
import { describeRivierImageryProvenance, RIVIER_MAP_LINK } from '@/lib/rivier-satellite';
import { announceOverlay } from '@/lib/overlay-signal';
import {
  clampDesktopPanelWidth,
  DESKTOP_LAYERS_PANEL_MIN,
  stepDesktopPanelWidth,
} from '@/lib/design-panel-layout';
import styles from './RivierLayers.module.css';

const rows = [
  ['references', 'Field outlines', Map],
  ['planting', 'Beds and planting', Sprout],
  ['labels', 'Names and labels', Tag],
  ['symbols', 'Symbols', Shapes],
] as const;

export default function RivierLayers({ dock, width, maxWidth, onWidth, layers, toggle, satellite, onSatellite, failed, retry, safe, loading,
  wide, onWide, alternative, onAlternative, credit, imageryError, onAdvancedTarget }: {
  wide: boolean; onWide: (wide: boolean) => void; alternative: boolean; onAlternative?: (value: boolean) => void; credit?: string;
  dock: boolean; width: number; maxWidth: number; onWidth: (px: number) => void;
  layers: DesignLayerState; toggle: (key: keyof DesignLayerState) => void;
  satellite: boolean; onSatellite: (value: boolean) => void; failed: boolean;
  retry: () => void; safe: boolean; loading: boolean; imageryError?: string;
  onAdvancedTarget?: (element: HTMLDivElement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [start, setStart] = useState<{ x: number; width: number }>();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (dock || !open || !drawer || drawer.open) return;
    drawer.showModal();
    announceOverlay(true);
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (drawer.open) drawer.close();
      announceOverlay(false);
    };
  }, [dock, open]);

  const resize = (px: number) => onWidth(Math.min(maxWidth, clampDesktopPanelWidth('layers', px)));
  const closeDrawer = () => {
    drawerRef.current?.close();
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  const provenance = describeRivierImageryProvenance({
    satellite,
    safe,
    loading,
    failed,
    alternative,
    canCompare: Boolean(onAlternative),
    credit, imageryError,
  });
  const chooseSource = (mapbox: boolean) => {
    // The requested provider stays Esri after automatic failover. Setting the
    // same state again would leave its button stuck until a page reload.
    if (mapbox !== alternative) onAlternative?.(mapbox);
    else if (!loading && provenance.active !== (mapbox ? 'mapbox' : 'esri')) retry();
  };

  const contents = <>
      <header>
        <Layers3 size={19} aria-hidden /> Layers
        {!dock && <div className={styles.drawerActions}>
          <button type="button" aria-label={expanded ? 'Make Layers drawer shorter' : 'Make Layers drawer taller'}
            onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronsDown size={20} aria-hidden /> : <ChevronsUp size={20} aria-hidden />}
          </button>
          <button ref={closeRef} type="button" aria-label="Close map layers" onClick={closeDrawer}><X size={20} aria-hidden /></button>
        </div>}
      </header>
      <div className={styles.scroller}>
        <a className={styles.personal} href={RIVIER_MAP_LINK} target="_blank" rel="noopener noreferrer">Draw my own boundary ↗</a>
        <p>Opens the full map in a new tab. Save your own place there.</p>
        <div className={styles.switcher} role="group" aria-label="Satellite coverage">
          <button type="button" aria-pressed={wide} onClick={() => onWide(true)}>All 4 fields</button>
          <button type="button" aria-pressed={!wide} onClick={() => onWide(false)}>Field detail</button>
        </div>
        <div className={styles.switcher} role="group" aria-label="Map background">
          <button type="button" aria-pressed={satellite && !failed && !safe} disabled={safe}
            onClick={() => { if (failed) retry(); onSatellite(true); }}>Satellite</button>
          <button type="button" aria-pressed={!satellite || failed || safe} onClick={() => onSatellite(false)}>Paper</button>
        </div>
        {satellite && !safe && onAlternative && <div className={styles.switcher} role="group" aria-label="Imagery provider">
          <button type="button" aria-pressed={provenance.active === 'esri'} onClick={() => chooseSource(false)}>Esri</button>
          <button type="button" aria-pressed={provenance.active === 'mapbox'} onClick={() => chooseSource(true)}>Mapbox</button>
        </div>}
        <div className={styles.provenance} role="status" aria-live="polite">
          <strong>{provenance.providerLabel}</strong>
          {provenance.fallbackNotice && <p className={styles.fallbackNote}>{provenance.fallbackNotice}</p>}
          {provenance.captureDateNote && <p>{provenance.captureDateNote}</p>}
        </div>
        {rows.map(([key, name, Icon]) => <button key={key} type="button" className={styles.row} role="switch"
          aria-checked={layers[key]} onClick={() => toggle(key)}>
          <Icon size={18} aria-hidden />{name}<span aria-hidden />
        </button>)}
        {onAdvancedTarget && <details className={styles.advanced}>
          <summary>Advanced layer controls</summary>
          <div ref={onAdvancedTarget} />
        </details>}
        <p>Field outlines are approximate. The practice beds may differ from what you see in the satellite image.</p>
      </div>
    </>;

  return <div lang="en" className={dock ? styles.dock : styles.overlay} style={{ width: dock ? width : undefined }}>
    {!dock && <button ref={triggerRef} type="button" className={styles.trigger} aria-expanded={open} aria-haspopup="dialog"
      aria-controls="rivier-layers-panel" onClick={() => setOpen(!open)}>
      <Layers3 size={17} aria-hidden /> Layers
    </button>}
    {dock ? <aside id="rivier-layers-panel" aria-label="Map layers" className={styles.panel}>{contents}</aside>
      : open && createPortal(
        <dialog ref={drawerRef} lang="en" id="rivier-layers-panel" aria-label="Map layers" aria-modal="true"
          className={`${styles.panel} ${styles.drawer} ${expanded ? styles.expanded : ''}`}
          onCancel={event => { event.preventDefault(); closeDrawer(); }}
          onClick={event => {
            if (event.target === event.currentTarget && event.clientY < event.currentTarget.getBoundingClientRect().top) closeDrawer();
          }}>
          {contents}
        </dialog>, document.body)}
    {dock && <div className={styles.handle} role="separator" aria-label="Drag to resize the Layers panel"
      aria-orientation="vertical" aria-valuenow={width} aria-valuemin={DESKTOP_LAYERS_PANEL_MIN} aria-valuemax={maxWidth}
      tabIndex={0} onKeyDown={e => {
        const next = stepDesktopPanelWidth('layers', width, e.key, e.shiftKey);
        if (next === null) return;
        e.preventDefault();
        resize(next);
      }}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setStart({ x: e.clientX, width }); }}
      onPointerMove={e => { if (start) resize(start.width + start.x - e.clientX); }}
      onLostPointerCapture={() => setStart(undefined)} />}
  </div>;
}

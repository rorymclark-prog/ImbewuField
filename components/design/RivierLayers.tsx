'use client';

import { useState } from 'react';
import { Layers3, Map, Shapes, Sprout, Tag, X } from 'lucide-react';
import type { DesignLayerState } from '@/lib/design-elements';
import { RIVIER_MAP_LINK, RIVIER_IMAGE_NOTE } from '@/lib/rivier-satellite';
import { clampDesktopPanelWidth, DESKTOP_LAYERS_PANEL_MIN, DESKTOP_LAYERS_PANEL_MAX } from '@/lib/design-panel-layout';
import styles from './RivierLayers.module.css';

const rows = [
  ['references', 'Field outlines', Map],
  ['planting', 'Beds and planting', Sprout],
  ['labels', 'Names and labels', Tag],
  ['symbols', 'Symbols', Shapes],
] as const;

export default function RivierLayers({ dock, width, onWidth, layers, toggle, satellite, onSatellite, failed, retry, safe, loading,
  wide, onWide, alternative, onAlternative, credit }: {
  wide: boolean; onWide: (wide: boolean) => void; alternative: boolean; onAlternative?: (value: boolean) => void; credit?: string;
  dock: boolean; width: number; onWidth: (px: number) => void;
  layers: DesignLayerState; toggle: (key: keyof DesignLayerState) => void;
  satellite: boolean; onSatellite: (value: boolean) => void; failed: boolean;
  retry: () => void; safe: boolean; loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<{ x: number; width: number }>();
  const resize = (px: number) => onWidth(clampDesktopPanelWidth('layers', px));
  return <div lang="en" className={dock ? styles.dock : styles.overlay} style={{ width: dock ? width : undefined }}
    onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
    {!dock && <button type="button" className={styles.trigger} aria-expanded={open} onClick={() => setOpen(!open)}>
      <Layers3 size={17} /> Layers
    </button>}
    {(dock || open) && <aside aria-label="Map layers" className={styles.panel}>
      <header><Layers3 size={19} /> Layers
        {!dock && <button type="button" aria-label="Close map layers" onClick={() => setOpen(false)}><X size={20} /></button>}
      </header>
      <div className={styles.scroller}>
        <a className={styles.personal} href={RIVIER_MAP_LINK} target="_blank" rel="noopener noreferrer">Draw my own boundary ↗</a>
        <p>Opens the full map in a new tab. Save your own place there.</p>
        <div className={styles.switcher} role="group" aria-label="Satellite coverage">
          <button type="button" aria-pressed={wide} onClick={() => onWide(true)}>Wider view</button>
          <button type="button" aria-pressed={!wide} onClick={() => onWide(false)}>Field detail</button>
        </div>
        <div className={styles.switcher} role="group" aria-label="Map background">
          <button type="button" aria-pressed={satellite && !failed && !safe} disabled={safe}
            onClick={() => { if (failed) retry(); onSatellite(true); }}>Satellite</button>
          <button type="button" aria-pressed={!satellite || failed || safe} onClick={() => onSatellite(false)}>Paper</button>
        </div>
        {safe ? <p>Imagery is paused in safe mode.</p> : satellite && failed
          ? <p role="status">Image unavailable. Tap Satellite to retry.</p>
          : satellite && loading && <p role="status">Loading satellite…</p>}
        {satellite && !safe && <>
          {onAlternative && <div className={styles.switcher} role="group" aria-label="Imagery provider">
            <button type="button" aria-pressed={!alternative} onClick={() => { onAlternative(false); if (failed) retry(); }}>Esri</button>
            <button type="button" aria-pressed={alternative} onClick={() => { onAlternative(true); if (failed) retry(); }}>Mapbox</button>
          </div>}
          {credit && <p>{credit.includes('Mapbox')
            ? (!alternative && onAlternative ? 'Esri unavailable. Showing Mapbox. ' : '') + 'Mapbox capture date unknown.'
            : RIVIER_IMAGE_NOTE}</p>}
        </>}
        {rows.map(([key, name, Icon]) => <button key={key} type="button" className={styles.row} role="switch"
          aria-checked={layers[key]} onClick={() => toggle(key)}>
          <Icon size={18} />{name}<span aria-hidden />
        </button>)}
        <p>Field outlines are approximate. The practice beds may differ from what you see in the satellite image.</p>
      </div>
    </aside>}
    {dock && <div className={styles.handle} role="separator" aria-label="Drag to resize the Layers panel"
      aria-orientation="vertical" aria-valuenow={width} aria-valuemin={DESKTOP_LAYERS_PANEL_MIN} aria-valuemax={DESKTOP_LAYERS_PANEL_MAX}
      tabIndex={0} onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault(); resize(width + (e.key === 'ArrowLeft' ? 16 : -16));
        }
      }}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setStart({ x: e.clientX, width }); }}
      onPointerMove={e => { if (start) resize(start.width + start.x - e.clientX); }}
      onLostPointerCapture={() => setStart(undefined)} />}
  </div>;
}

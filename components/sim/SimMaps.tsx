'use client';

// The nine map switches and the panel for the map in hand. Words live in lib/sim/map-facts.ts.

import { useEffect, useRef } from 'react';
import { ArrowDown, Compass, Droplets, LayoutGrid, ListOrdered, Map as MapIcon, Shovel, Sprout, Target, Warehouse } from 'lucide-react';
import { mapFacts, MAP_STRINGS } from '@/lib/sim/map-facts';
import { MAP_COLORS, mapKeys } from '@/lib/sim/map-colors';
import type { SimMapId, SimPlan, SimScene, SimView } from '@/lib/sim/types';
import { REPORT_MAP_TYPES } from '@/lib/report-map-selection';
import type { Schedule } from './SimView3D';
import SimProfile from './SimProfile';
import { BasisTag } from './SimShared';
import styles from './Sim.module.css';

const ICONS: Record<SimMapId, typeof MapIcon> = {
  base: MapIcon, sector: Compass, zones: Target, water: Droplets, earthworks: Shovel, planting: Sprout,
  structures: Warehouse, whole: LayoutGrid, phasing: ListOrdered,
};
const WITH_PROFILE: SimMapId[] = ['base', 'water', 'earthworks'];
const dot = (map: SimMapId) => <span className={styles.dotKey} style={{ background: MAP_COLORS[map] }} aria-hidden="true" />;

export function MapToggles({ on, onToggle, onClear }: { on: SimMapId[]; onToggle(id: SimMapId): void; onClear(): void }) {
  const row = useRef<HTMLDivElement>(null);
  const latest = on[on.length - 1];
  // On a phone the row slides sideways: bring the map just switched on into sight.
  useEffect(() => {
    const el = row.current;
    const chip = latest && el?.querySelector<HTMLElement>(`[data-map="${latest}"]`);
    if (!el || !chip) return;
    const a = el.getBoundingClientRect(), b = chip.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right) el.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [latest]);
  return <div className={styles.maps} role="group" aria-label={MAP_STRINGS.group}>
    <div className={styles.mapsHead}>
      <h2 className={styles.h2}>{MAP_STRINGS.group}</h2>
      <button type="button" className={styles.button} disabled={!on.length} onClick={onClear}>{MAP_STRINGS.allOff}</button>
    </div>
    <div ref={row} className={styles.mapRow} data-testid="map-row">
      {REPORT_MAP_TYPES.map(({ key }) => {
        const Icon = ICONS[key];
        return <button key={key} type="button" data-map={key} className={styles.chip} aria-pressed={on.includes(key)} onClick={() => onToggle(key)}>
          {dot(key)}<Icon size={18} aria-hidden="true" />{MAP_STRINGS.labels[key]}
        </button>;
      })}
    </div>
  </div>;
}

export function MapPanel({ scene, plan, schedule, view, shown, note, onShow, onView }: {
  scene: SimScene; plan: SimPlan; schedule: Schedule; view: SimView; shown: SimMapId; note: string;
  onShow(id: SimMapId): void; onView(next: Partial<SimView>): void;
}) {
  const { title, text, facts, empty } = mapFacts(shown, scene, plan, view);
  const keys = mapKeys(shown, scene);
  const plantsSwitch = view.maps.some(m => ['base', 'water', 'earthworks', 'zones', 'structures'].includes(m));
  const pipes = view.maps.includes('water') && scene.objects.some(o => o.kind === 'pipe' || o.kind === 'drip');
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - row.offsetLeft - 8;
  }, [shown]);

  return <section className={styles.mapPanel} aria-label={title} data-testid="map-panel">
    {view.maps.length > 1 && <div ref={tabs} className={styles.mapTabs} role="group" aria-label={MAP_STRINGS.others}>
      {view.maps.map(id => <button key={id} type="button" className={styles.chip} aria-pressed={shown === id} onClick={() => onShow(id)}>{dot(id)}{MAP_STRINGS.labels[id]}</button>)}
    </div>}
    <h2 className={styles.h2}>{title}</h2>
    <p className={styles.explain}>{text}</p>
    {note && <p className={styles.missing} data-testid="map-note">{note}</p>}
    {(plantsSwitch || pipes) && <div className={styles.row}>
      {plantsSwitch && <button type="button" className={styles.chip} aria-pressed={view.plants} onClick={() => onView({ plants: !view.plants })}><Sprout size={18} aria-hidden="true" />{MAP_STRINGS.plants}</button>}
      {pipes && <button type="button" className={styles.chip} aria-pressed={view.irrigate} onClick={() => onView({ irrigate: !view.irrigate })}><Droplets size={18} aria-hidden="true" />{MAP_STRINGS.irrigate}</button>}
    </div>}
    {keys.length > 0 && <ul className={styles.legend} aria-label={MAP_STRINGS.legend}>
      {keys.map((k, i) => <li key={i}><span className={styles.swatch} data-shape={k.shape} style={{ color: k.color }} aria-hidden="true">{k.shape === 'arrow' && <ArrowDown size={14} />}</span>{k.label}</li>)}
    </ul>}
    {empty && <p className={styles.missing} data-testid="map-empty">{empty}</p>}
    {facts.length > 0 && <ul className={styles.facts}>
      {facts.map((f, i) => <li key={i}>{f.text} <BasisTag basis={f.basis} /></li>)}
    </ul>}
    {WITH_PROFILE.includes(shown) && <SimProfile scene={scene} view={view} schedule={schedule} />}
  </section>;
}

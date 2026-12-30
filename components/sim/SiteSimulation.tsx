'use client';

// The Simulate screen for any design: 3D view, time, sectors, work, money and a
// guided tour. It never saves edits or estimates back to the design.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloudRain, Download, Flame, Layers, Pause, Play, Sun, Wind, ChevronUp, ChevronDown } from 'lucide-react';
import { buildSimPlan, DEFAULT_PLAN_OPTIONS, type PlanOptions } from '@/lib/sim/plan';
import { buildSimTour, compass } from '@/lib/sim/tour';
import { useTourVoice } from '@/lib/sim/use-tour-voice';
import { SIM_VIEW_DEFAULTS, type Basis, type SimMapId, type SimMode, type SimPlan, type SimScene, type SimStage, type SimTour, type SimView } from '@/lib/sim/types';
import SimView3D, { type Schedule } from './SimView3D';
import SimWork, { type CrewFigures } from './SimWork';
import SimMoney from './SimMoney';
import { TourCaption, TourScript, TourStops } from './SimTourPanel';
import { BasisTag, MONTHS, clockLabel, dayLabel, monthLabel } from './SimShared';
import { exportReview } from './export-review';
import { MapPanel, MapToggles } from './SimMaps';
import { MAP_STRINGS, monthForMap, monthOfDay } from '@/lib/sim/map-facts';
import styles from './Sim.module.css';

const dayOfMonth = (month: number) => Math.round((Date.UTC(2001, month - 1, 15) - Date.UTC(2001, 0, 0)) / 86400000);
/** The month to show from a list: the wanted one if it is in season, otherwise the middle of the season. */
const seasonMonth = (months: number[], want?: number) => (want && months.includes(want) ? want : months[Math.floor(months.length / 2)]);

const MODES: Array<{ id: SimMode; label: string; Icon: typeof Sun }> = [
  { id: 'stages', label: 'Stages', Icon: Layers },
  { id: 'sun', label: 'Sun', Icon: Sun },
  { id: 'wind', label: 'Wind', Icon: Wind },
  { id: 'rain', label: 'Rain', Icon: CloudRain },
  { id: 'fire', label: 'Fire', Icon: Flame },
];
const TABS = [['work', 'Work'], ['money', 'Money'], ['tour', 'Tour'], ['note', 'About']] as const;
type Tab = (typeof TABS)[number][0];

// The time slider gives the building months more than half of its length.
const STEPS = 1000, SPLIT = 550, LAST = 360;
const toMonth = (pos: number, build: number) => (pos <= SPLIT
  ? (build * pos) / SPLIT
  : build + (LAST - build) * ((pos - SPLIT) / (STEPS - SPLIT)) ** 2);
const toPos = (month: number, build: number) => (month <= build
  ? (SPLIT * month) / build
  : SPLIT + (STEPS - SPLIT) * Math.sqrt(Math.min(1, (month - build) / (LAST - build))));

const monthList = (months: number[]) => (months.length ? `${MONTHS[months[0] - 1]} to ${MONTHS[months[months.length - 1] - 1]}` : '');

export interface SiteSimulationProps {
  scene: SimScene; plan: SimPlan; tour: SimTour;
  /** What `plan` was built with (for example the farm's crop plan), kept when the crew changes. */
  planOptions?: PlanOptions;
  /** Public demo route the service worker can reopen; not a save of private design data. */
  offlinePath?: string;
  /** Maps to show switched on when the screen opens. */
  initialMaps?: SimMapId[];
}

/** Maps that bring their own "Plants" switch, and maps that change with the season. */
const PLANT_SWITCH: SimMapId[] = ['base', 'water', 'earthworks', 'zones', 'structures'];
const SEASON_MAPS: SimMapId[] = ['water', 'planting', 'whole', 'sector'];

export default function SiteSimulation({ scene, plan: given, tour: givenTour, planOptions, offlinePath, initialMaps }: SiteSimulationProps) {
  const start: CrewFigures = { crewSize: planOptions?.crewSize ?? DEFAULT_PLAN_OPTIONS.crewSize, dayRateRand: planOptions?.dayRateRand ?? DEFAULT_PLAN_OPTIONS.dayRateRand };
  const [crew, setCrew] = useState(start);
  const changed = crew.crewSize !== start.crewSize || crew.dayRateRand !== start.dayRateRand;
  const plan = useMemo(() => (changed ? buildSimPlan(scene, { ...planOptions, ...crew }) : given), [changed, scene, planOptions, crew, given]);
  const tour = useMemo(() => (changed ? buildSimTour(scene, plan) : givenTour), [changed, scene, plan, givenTour]);

  const work = plan.stages.filter(s => s.id !== 'today');
  const buildEnd = work.length ? work[work.length - 1].startMonth - 1 + work[work.length - 1].months : 0;
  const build = Math.max(6, buildEnd);
  const schedule = useMemo<Schedule>(() => Object.fromEntries(plan.stages.filter(s => s.id !== 'today')
    .flatMap(s => s.objectIds.map(id => [id, { start: s.startMonth - 1, end: s.startMonth - 1 + s.months }]))), [plan]);

  // Opened from a map: start at a time when that map has something to show.
  const opening = initialMaps?.length ? monthForMap(initialMaps[initialMaps.length - 1], scene, schedule, 0, build) : undefined;
  const [view, setView] = useState<SimView>({ ...SIM_VIEW_DEFAULTS, maps: initialMaps ?? [], mode: 'stages', month: opening ?? 0, dayOfYear: 355, hour: 12, windId: scene.winds[0]?.id ?? null, focus: [], camera: 'overview' });
  const change = useCallback((next: Partial<SimView>) => setView(v => ({ ...v, ...next })), []);
  const [tab, setTab] = useState<Tab>('work');
  const [sheet, setSheet] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<SimStage['id'] | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const downloadReview = async () => {
    setExporting(true); setExportError(false);
    try {
      await exportReview(scene, plan, schedule, view.dayOfYear, buildEnd);
    } catch (error) {
      console.warn('A3 review could not be generated', error);
      setExportError(true);
    } finally { setExporting(false); }
  };

  const [offline, setOffline] = useState<'checking' | 'idle' | 'saving' | 'saved' | 'stale' | 'error'>('checking');
  useEffect(() => {
    if (!offlinePath) return;
    let active = true;
    let updated = false;
    let timer: number | undefined;
    const workers = navigator.serviceWorker;
    let controller = workers?.controller;
    const controllerChanged = () => {
      if (controller && workers.controller !== controller) {
        updated = true;
        window.clearTimeout(timer);
        setOffline('stale');
      }
      controller = workers.controller;
    };
    const query = async () => {
      try {
        const key = `sim-offline-pending:${offlinePath}`;
        const pending = sessionStorage.getItem(key) === '1';
        const url = new URL(offlinePath, location.origin).href;
        // A controlled navigation writes the HTML only after the worker has cached
        // its startup assets. Use the latest runtime cache, not the latest shell:
        // a failed install can leave behind a shell that never controlled this tab.
        const check = async (left: number) => {
          const cacheName = (await caches.keys()).findLast(name => name.startsWith('imbewufield-runtime-'));
          const ready = cacheName && await caches.match(url, { cacheName });
          if (!active || updated) return;
          if (!ready && left > 0) {
            setOffline('saving');
            timer = window.setTimeout(() => void check(left - 1).catch(() => { if (active && !updated) setOffline('error'); }), 350);
          } else {
            if (pending) sessionStorage.removeItem(key);
            setOffline(ready ? 'saved' : pending ? 'error' : 'idle');
          }
        };
        await check(pending ? 85 : 0);
      } catch {
        if (active && !updated) setOffline('idle');
      }
    };
    workers?.addEventListener('controllerchange', controllerChanged);
    void query();
    return () => {
      active = false;
      workers?.removeEventListener('controllerchange', controllerChanged);
      window.clearTimeout(timer);
    };
  }, [offlinePath]);
  const saveOffline = () => {
    if (!offlinePath) return;
    try {
      if (!navigator.onLine || !navigator.serviceWorker?.controller) { setOffline('error'); return; }
      sessionStorage.setItem(`sim-offline-pending:${offlinePath}`, '1');
      setOffline('saving');
      if (location.pathname === offlinePath && !location.search) location.reload();
      else location.replace(offlinePath);
    } catch { setOffline('error'); }
  };

  // Play through time.
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const every = still ? 1500 : 80;
    const timer = setInterval(() => setView(v => {
      const pos = Math.min(STEPS, toPos(v.month, build) + (still ? 100 : 4));
      return { ...v, month: toMonth(pos, build) };
    }), every);
    return () => clearInterval(timer);
  }, [running, build]);
  useEffect(() => { if (view.month >= LAST - 0.01) setRunning(false); }, [view.month]);

  // Maps over the picture.
  const [shownMap, setShownMap] = useState<SimMapId | null>(null);
  const [mapNote, setMapNote] = useState<{ map: SimMapId; text: string } | null>(opening !== undefined && initialMaps?.length ? { map: initialMaps[initialMaps.length - 1], text: MAP_STRINGS.movedTime(monthLabel(opening)) } : null);
  const [mapSaid, setMapSaid] = useState('');
  const current = shownMap && view.maps.includes(shownMap) ? shownMap : view.maps[view.maps.length - 1] ?? null;
  /** The user's own maps, kept while the tour shows its own view. */
  const kept = useRef<Pick<SimView, 'maps' | 'plants' | 'irrigate'> | null>(null);

  // Guided tour.
  const [index, setIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [script, setScript] = useState(false);
  const stop = index === null ? null : tour.stops[index] ?? null;
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => { if (playing) main.current?.scrollTo(0, 0); }, [playing, index]);

  const stopView = useCallback((i: number) => {
    const s = tour.stops[i];
    if (!s) return;
    setRunning(false);
    setActiveStage(null);
    setPicked(null);
    // A stop that names no month shows the plan once it is built.
    setView(v => ({ ...SIM_VIEW_DEFAULTS, mode: 'stages', month: buildEnd, dayOfYear: v.dayOfYear, hour: 12, windId: scene.winds[0]?.id ?? null, focus: [], camera: 'overview', ...s.view }));
  }, [tour, buildEnd, scene.winds]);

  const go = useCallback((i: number, play: boolean) => {
    if (index === null) kept.current = { maps: view.maps, plants: view.plants, irrigate: view.irrigate };
    setIndex(i);
    setFinished(false);
    setPlaying(play);
    setSheet(false);
    stopView(i);
  }, [stopView, index, view.maps, view.plants, view.irrigate]);

  const { sentences, sentence, voice, restart } = useTourVoice({
    text: stop?.say ?? '', stopKey: stop?.id ?? null, playing, voiceOn,
    onDone: () => {
      if (index === null) return;
      if (index < tour.stops.length - 1) go(index + 1, true);
      else { setPlaying(false); setFinished(true); }
    },
  });

  const toggleMap = (id: SimMapId) => {
    const adding = !view.maps.includes(id);
    const maps = adding ? [...view.maps, id] : view.maps.filter(m => m !== id);
    const next: Partial<SimView> = { maps };
    if (!maps.some(m => PLANT_SWITCH.includes(m)) || (adding && (id === 'planting' || id === 'whole'))) next.plants = true;
    if (!maps.includes('water')) next.irrigate = false;
    let note = '';
    const later = adding ? monthForMap(id, scene, schedule, view.month, build) : undefined;
    if (later !== undefined) {
      next.month = later;
      next.focus = [];
      setRunning(false);
      note = MAP_STRINGS.movedTime(monthLabel(later));
    }
    setPlaying(false);
    setMapNote(note ? { map: id, text: note } : null);
    setShownMap(adding ? id : null);
    setMapSaid(`${(adding ? MAP_STRINGS.on : MAP_STRINGS.off)(MAP_STRINGS.labels[id])} ${note}`);
    change(next);
  };
  const clearMaps = () => {
    setPlaying(false);
    setShownMap(null);
    setMapNote(null);
    setMapSaid(MAP_STRINGS.none);
    change(SIM_VIEW_DEFAULTS);
  };

  const openStage = (s: SimStage) => {
    setRunning(false);
    setPlaying(false);
    setSheet(false);
    setActiveStage(s.id);
    change({ mode: 'stages', month: s.startMonth - 1 + s.months, focus: s.objectIds, camera: { objectIds: s.objectIds } });
  };

  // Each sector opens on a date that suits it, so the picture and the date agree.
  const seasonDay = (mode: SimMode, windId: string | null): number | null => {
    if (mode === 'sun') return dayOfMonth(12);
    if (mode === 'rain') return dayOfMonth(1);
    const months = mode === 'fire' ? scene.fire?.months : mode === 'wind' ? (scene.winds.find(w => w.id === windId) ?? scene.winds[0])?.months : undefined;
    return months?.length ? dayOfMonth(seasonMonth(months, mode === 'fire' ? 8 : undefined)) : null;
  };
  const setMode = (mode: SimMode, windId = view.windId) => {
    const day = seasonDay(mode, windId);
    change({ mode, windId, ...(day ? { dayOfYear: day } : {}) });
  };
  const wind = scene.winds.find(w => w.id === view.windId) ?? scene.winds[0];
  const month = Math.round(view.month);
  const rainMonth = new Date(Date.UTC(2001, 0, view.dayOfYear)).getUTCMonth();
  const seasonMap = view.maps.some(m => SEASON_MAPS.includes(m));
  const seasonMode = view.mode === 'sun' || view.mode === 'rain' || view.mode === 'fire';
  const season = view.mode === 'sun' ? dayLabel(view.dayOfYear)
    : view.mode === 'rain' || view.mode === 'fire' || (view.mode === 'wind' && wind?.months.length) || seasonMap ? MONTHS[monthOfDay(view.dayOfYear) - 1]
      : null;
  const done = work.filter(s => s.startMonth - 1 + s.months <= view.month).length;
  const slope = `${Math.round(scene.slopePct * 10) / 10} percent`;
  const object = picked ? scene.objects.find(o => o.id === picked) : null;

  const explain: Record<SimMode, { text: string; basis: Basis[] }> = {
    stages: {
      text: month <= 0
        ? 'This is the site today, before any new work. Move the time slider or press play to watch the plan being built and grow.'
        : `${monthLabel(month)}: ${done} of ${work.length} stages of work are finished. The order comes from the design; how long it takes, and how fast plants grow, are examples.`,
      basis: ['design', 'example-assumption'],
    },
    sun: {
      text: `Shadows show where the sun stands on ${dayLabel(view.dayOfYear)} at ${clockLabel(view.hour)} by the sun. At midday it is in the ${scene.latDeg < 0 ? 'north' : 'south'}, worked out from where the site is.`,
      basis: ['computed'],
    },
    wind: wind
      ? { text: `The moving lines show the ${wind.name} blowing from the ${compass(wind.fromDeg)}${wind.months.length ? `, ${monthList(wind.months)}. Shown for ${MONTHS[rainMonth]}` : ''}. ${wind.note}`, basis: [wind.basis] }
      : { text: 'No wind direction is recorded for this site.', basis: [] },
    rain: {
      text: `Blue water shows rain running downhill into swales and ponds. ${scene.monthlyRainMm.length === 12 ? `${MONTHS[rainMonth]} gets about ${Math.round(scene.monthlyRainMm[rainMonth])} mm of rain. ` : ''}The ground is taken to fall ${compass(scene.aspectDeg)} at ${slope}; check this on site.`,
      basis: ['site-report', scene.slopeBasis],
    },
    fire: scene.fire
      ? { text: `This shows the side a fire is most likely to come from: the ${compass(scene.fire.fromDeg)}${scene.fire.months.length ? `, mostly ${monthList(scene.fire.months)}` : ''}. ${scene.fire.note}`, basis: [scene.fire.basis] }
      : { text: 'No fire direction is recorded for this site.', basis: [] },
  };

  // With a map on, the time slider and the map's key come first and the tour follows them.
  const startBar = <div className={styles.startBar}>
    <button type="button" className={`${styles.primary} ${styles.start}`} onClick={() => go(0, true)} disabled={!tour.stops.length}><Play size={20} aria-hidden="true" />Start the tour</button>
    <button type="button" className={styles.button} onClick={() => setScript(true)}>Read the words first</button>
  </div>;

  return <div className={styles.body}>
    <div ref={main} className={styles.main} data-touring={index !== null && playing} data-maps={view.maps.length > 0}>
      <div className={styles.viewWrap} data-view-frame="">
        <SimView3D scene={scene} schedule={schedule} view={view} onPick={setPicked} label={`3D picture of ${scene.name}. ${explain[view.mode].text}${view.maps.length ? ` ${MAP_STRINGS.others}: ${view.maps.map(m => MAP_STRINGS.labels[m]).join(', ')}.` : ''}`} />
        <span className={styles.badge} data-testid="time-badge" data-over-view="">{monthLabel(view.month)}{season && <span className={styles.season}>Shown for {season}</span>}</span>
        {object && <button type="button" className={styles.picked} onClick={() => setPicked(null)}>
          {object.name}: {object.existing ? 'already there' : 'new in this plan'}
        </button>}
      </div>

      <div className={styles.mapsTop}>
        <MapToggles on={view.maps} onToggle={toggleMap} onClear={clearMaps} />
        <p className="sr-only" role="status">{mapSaid}</p>
      </div>

      {index === null ? !view.maps.length && startBar : <TourCaption tour={tour} index={index} sentences={sentences} sentence={sentence} playing={playing} finished={finished} voiceOn={voiceOn} voice={voice}
          onPlay={() => { if (finished) go(0, true); else { stopView(index); setPlaying(true); } }}
          onPause={() => setPlaying(false)}
          onBack={() => go(index - 1, playing)}
          onNext={() => go(index + 1, playing)}
          onVoice={() => { setVoiceOn(v => !v); restart(); }}
          onEnd={() => { setPlaying(false); setIndex(null); change({ ...kept.current, focus: [], camera: 'overview' }); }} />}

      <div className={styles.controls}>
        <div className={styles.time}>
          <button type="button" className={styles.icon} aria-label={running ? 'Pause time' : 'Play through time'} onClick={() => {
            if (!running && view.month >= LAST - 0.01) change({ month: 0 });
            setPlaying(false);
            change({ focus: [] });
            setRunning(r => !r);
          }}>{running ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}</button>
          <label className={styles.slider}>
            <span className={styles.sliderText}><span>Time</span><output>{monthLabel(view.month)}</output></span>
            <input type="range" aria-label="Time" min={0} max={STEPS} step={1} value={Math.round(toPos(view.month, build))} aria-valuetext={monthLabel(view.month)}
              onKeyDown={e => {
                // An arrow is a month while building and a year after that.
                const way = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
                if (!way) return;
                e.preventDefault();
                const at = Math.round(view.month);
                const next = at + way * ((way > 0 ? at >= build : at > build) ? 12 : 1);
                setRunning(false); setActiveStage(null);
                change({ month: Math.max(0, Math.min(LAST, next)), focus: [] });
              }}
              onChange={e => { setRunning(false); setActiveStage(null); change({ month: toMonth(Number(e.target.value), build), focus: [] }); }} />
            <span className={styles.ends}><span>Today</span><span style={{ left: `${(SPLIT / STEPS) * 100}%` }}>{monthLabel(build)}</span><span>30 years</span></span>
          </label>
        </div>

        <div className={styles.modes} role="group" aria-label="What to look at">
          {MODES.map(({ id, label, Icon }) => <button key={id} type="button" aria-pressed={view.mode === id} onClick={() => setMode(id)}><Icon size={18} aria-hidden="true" />{label}</button>)}
        </div>

        {(seasonMode || seasonMap) && <div className={styles.pair}>
          <label className={styles.slider}>
            <span className={styles.sliderText}><span>Time of year</span><output>{dayLabel(view.dayOfYear)}</output></span>
            <input type="range" aria-label="Time of year" min={1} max={365} value={view.dayOfYear} aria-valuetext={dayLabel(view.dayOfYear)} onChange={e => change({ dayOfYear: Number(e.target.value) })} />
          </label>
          {view.mode === 'sun' && <label className={styles.slider}>
            <span className={styles.sliderText}><span>Hour of day</span><output>{clockLabel(view.hour)}</output></span>
            <input type="range" aria-label="Hour of day" min={5} max={19} step={0.25} value={view.hour} aria-valuetext={clockLabel(view.hour)} onChange={e => change({ hour: Number(e.target.value) })} />
          </label>}
        </div>}
        {view.mode === 'wind' && scene.winds.length > 0 && <div className={styles.row} role="group" aria-label="Choose the wind">
          {scene.winds.map(w => <button key={w.id} type="button" className={styles.chip} aria-pressed={wind?.id === w.id} onClick={() => setMode('wind', w.id)}>{w.name}</button>)}
        </div>}

        <p className={styles.explain} data-testid="explain">{explain[view.mode].text} {[...new Set(explain[view.mode].basis)].map(b => <BasisTag key={b} basis={b} />)}</p>

        {current && <MapPanel scene={scene} plan={plan} schedule={schedule} view={view} shown={current} note={mapNote?.map === current ? mapNote.text : ''}
          onShow={setShownMap} onView={next => { setPlaying(false); change(next); }} />}
      </div>

      {index === null && view.maps.length > 0 && startBar}

      {index === null && <div className={`${styles.startBar} ${styles.extras}`}>
          <button type="button" className={styles.button} disabled={exporting} onClick={downloadReview}><Download size={18} aria-hidden="true" />{exporting ? 'Preparing A3 review…' : 'Download A3 review PDF'}</button>
          {offlinePath && offline !== 'saved' && <button type="button" className={styles.button} disabled={offline === 'checking' || offline === 'saving'} onClick={saveOffline} title="Reloads the sample and resets its temporary controls">{offline === 'saving' ? 'Saving simulation…' : 'Save simulation for offline use'}</button>}
          {offline === 'saved' && <p role="status"><span>Simulation saved for this app version.</span> After an update, save it again before going offline.</p>}
          {offline === 'stale' && <p role="status">The app updated. Save the simulation again before going offline.</p>}
          {offline === 'error' && <p role="alert">Could not save the simulation here. Stay online and try again.</p>}
          {exportError && <p role="alert">Could not make the A3 PDF on this device. Try again in a browser with 3D support.</p>}
      </div>}
    </div>

    <aside className={styles.side} data-open={sheet}>
      <div className={styles.tabs}>
        <div role="group" aria-label="Panel">
          {TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setSheet(true); }}>{label}</button>)}
        </div>
        <button type="button" className={styles.sheetToggle} aria-expanded={sheet} aria-label={sheet ? 'Close the panel' : 'Open the panel'} onClick={() => setSheet(s => !s)}>
          {sheet ? <ChevronDown size={22} aria-hidden="true" /> : <ChevronUp size={22} aria-hidden="true" />}
        </button>
      </div>
      <div className={styles.panel}>
        {tab === 'work' && <SimWork plan={plan} crew={crew} onCrew={setCrew} activeStage={activeStage} onStage={openStage} />}
        {tab === 'money' && <SimMoney plan={plan} />}
        {tab === 'tour' && <TourStops tour={tour} index={index} onGo={i => go(i, playing)} onScript={() => setScript(true)} />}
        {tab === 'note' && <section aria-label="About this picture">
          <h2 className={styles.h2}>What this is</h2>
          <p>This is a picture of the plan, not a survey. Check levels on site before digging. Growth, harvest and money are estimates.</p>
          <p>The ground is taken to fall {compass(scene.aspectDeg)} at {slope}. <BasisTag basis={scene.slopeBasis} /></p>
        </section>}
        <p className={styles.honest}>A picture of the plan, not a survey. Check levels on site before digging. Growth, harvest and money are estimates.</p>
      </div>
    </aside>
    <TourScript tour={tour} open={script} onClose={() => setScript(false)} />
  </div>;
}

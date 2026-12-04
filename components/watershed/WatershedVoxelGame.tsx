'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bird,
  Bug,
  CloudRain,
  Compass,
  Droplets,
  Eye,
  Hand,
  Hammer,
  Layers,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Shovel,
  Snowflake,
  Sparkles,
  Sprout,
  Sun,
  Trees,
  Undo2,
  Volume2,
  VolumeX,
  Wind,
  Waves,
} from 'lucide-react';
import { useRegisterBackControl } from '@/components/BackControl';
import { useLanguage } from '@/lib/i18n';
import type { ManualLang } from '@/lib/manual';
import { announceOverlay } from '@/lib/overlay-signal';
import { createWatershedAudio, type WatershedSoundEngine } from '@/lib/watershed-audio';
import {
  applyModelWatershed,
  applyTool,
  createWatershedState,
  setWeatherMode,
  stepWatershed,
  undoWatershed,
  type WatershedLevelId,
  type WatershedState,
  type WatershedToolId,
  type WeatherMode,
} from '@/lib/watershed-voxel';
import copy from './copy.json';
import WatershedFallbackBoard from './WatershedFallbackBoard';
import type { InteractionMode, WatershedSceneHandle } from './scene';
import styles from './WatershedVoxelGame.module.css';

const TOOL_BURST_COLORS: Record<WatershedToolId, string> = {
  swale: '#60a5fa',
  gabion: '#cbd5e1',
  mulch: '#854d0e',
  windbreak: '#22c55e',
  guild: '#f59e0b',
  banana: '#84cc16',
  veggie: '#4ade80',
  earth: '#d97706',
};

const SUPPORTED_LANGS = new Set<ManualLang>(['en', 'zu', 'st', 've', 'ts']);

function resolveCopyLang(lang: string): ManualLang {
  return SUPPORTED_LANGS.has(lang as ManualLang) ? (lang as ManualLang) : 'en';
}

export default function WatershedVoxelGame({
  initialLevel = 'storm',
}: {
  initialLevel?: WatershedLevelId;
}) {
  useRegisterBackControl();
  const { lang } = useLanguage();
  const ui = copy[resolveCopyLang(lang)];

  const [state, setState] = useState<WatershedState>(() => createWatershedState(initialLevel));
  const [tool, setTool] = useState<WatershedToolId>('swale');
  const [contourLock, setContourLock] = useState(true);
  const [xray, setXray] = useState(false);
  const [mode, setMode] = useState<InteractionMode>('build');
  const [running, setRunning] = useState(true);
  const [muted, setMuted] = useState(false);
  const [picture, setPicture] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    z: number;
    elevation: number;
    water: number;
    moisture: number;
    frost: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<WatershedSceneHandle | null>(null);
  const audioRef = useRef<WatershedSoundEngine | null>(null);
  const celebratedLevelRef = useRef<string | null>(null);

  const latestRef = useRef({
    state,
    tool,
    contourLock,
    xray,
  });
  latestRef.current = { state, tool, contourLock, xray };

  // Keep global Lima chat FAB out of the bottom tool dock while in full-viewport game
  useEffect(() => {
    announceOverlay(true);
    return () => {
      announceOverlay(false);
    };
  }, []);

  useEffect(() => {
    const audio = createWatershedAudio();
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  const handleCellInteract = useCallback((x: number, z: number) => {
    const cur = latestRef.current;
    const res = applyTool(cur.state, x, z, cur.tool, { contourLock: cur.contourLock });
    if (res.changedIndices.length === 0) return;
    setState(res.state);
    sceneRef.current?.triggerBurst(res.changedIndices, TOOL_BURST_COLORS[cur.tool]);
    audioRef.current?.playTool(cur.tool, res.changedIndices.length);
  }, []);

  // Lazy-load Three.js voxel engine
  useEffect(() => {
    const controller = new AbortController();
    const target = canvasRef.current;
    if (!target) return;

    function handleLost() {
      if (!controller.signal.aborted) setPicture('fallback');
    }
    target.addEventListener('webglcontextlost', handleLost);

    async function boot() {
      try {
        const { createWatershedScene } = await import('./scene');
        if (!target || controller.signal.aborted) return;
        const handle = await createWatershedScene(target, controller.signal, {
          onHoverCell: setHoverInfo,
          onCellInteract: handleCellInteract,
        });
        if (controller.signal.aborted) {
          handle.dispose();
          return;
        }
        sceneRef.current = handle;
        const snap = latestRef.current;
        handle.syncState(snap.state, snap.tool, snap.contourLock, snap.xray);
        setPicture('ready');
      } catch {
        handleLost();
      }
    }
    void boot();

    return () => {
      controller.abort();
      target.removeEventListener('webglcontextlost', handleLost);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [handleCellInteract]);

  // Keep Three.js scene synced with React simulation state
  useEffect(() => {
    sceneRef.current?.syncState(state, tool, contourLock, xray);
    if (
      state.metrics.restorationScore >= 75 &&
      state.actionCount > 0 &&
      celebratedLevelRef.current !== `${state.levelId}-${state.tick > 0 ? 'live' : 'init'}`
    ) {
      if (celebratedLevelRef.current !== state.levelId) {
        celebratedLevelRef.current = state.levelId;
        audioRef.current?.playMilestone();
      }
    }
  }, [state, tool, contourLock, xray]);

  useEffect(() => {
    sceneRef.current?.setInteractionMode(mode);
  }, [mode]);

  // Fixed-timestep simulation loop
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setState((prev) => stepWatershed(prev, 0.25));
    }, 240);
    return () => window.clearInterval(id);
  }, [running]);

  // Keyboard hotkeys for fast desktop sculpting
  useEffect(() => {
    const toolOrder: WatershedToolId[] = [
      'swale',
      'gabion',
      'mulch',
      'windbreak',
      'guild',
      'banana',
      'veggie',
      'earth',
    ];
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const num = Number(e.key);
      if (num >= 1 && num <= toolOrder.length) {
        setTool(toolOrder[num - 1]);
      } else if (e.key === 'q' || e.key === 'Q') {
        sceneRef.current?.rotateCameraBy(-Math.PI * 0.25);
      } else if (e.key === 'e' || e.key === 'E') {
        sceneRef.current?.rotateCameraBy(Math.PI * 0.25);
      } else if (e.key === 'x' || e.key === 'X') {
        setXray((v) => !v);
      } else if (e.key === 'z' || e.key === 'Z') {
        setState((prev) => undoWatershed(prev));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function selectLevel(levelId: WatershedLevelId) {
    celebratedLevelRef.current = null;
    setState(createWatershedState(levelId));
  }

  function handleAutoBuild() {
    const built = applyModelWatershed(state.levelId);
    setState(built);
    audioRef.current?.playMilestone();
  }

  function handleWeather(nextWeather: WeatherMode) {
    setState((prev) => setWeatherMode(prev, nextWeather));
    audioRef.current?.playWeather(nextWeather);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
  }

  const tools: Array<{
    id: WatershedToolId;
    label: string;
    hint: string;
    Icon: typeof Waves;
  }> = [
    { id: 'swale', label: ui.tools.swale.name, hint: ui.tools.swale.hint, Icon: Waves },
    { id: 'gabion', label: ui.tools.gabion.name, hint: ui.tools.gabion.hint, Icon: Layers },
    { id: 'mulch', label: ui.tools.mulch.name, hint: ui.tools.mulch.hint, Icon: Shovel },
    { id: 'windbreak', label: ui.tools.windbreak.name, hint: ui.tools.windbreak.hint, Icon: Wind },
    { id: 'guild', label: ui.tools.guild.name, hint: ui.tools.guild.hint, Icon: Trees },
    { id: 'banana', label: ui.tools.banana.name, hint: ui.tools.banana.hint, Icon: Droplets },
    { id: 'veggie', label: ui.tools.veggie.name, hint: ui.tools.veggie.hint, Icon: Sprout },
    { id: 'earth', label: ui.tools.earth.name, hint: ui.tools.earth.hint, Icon: Mountain },
  ];

  const weathers: Array<{ id: WeatherMode; label: string; Icon: typeof Sun }> = [
    { id: 'sun', label: ui.weather.sun, Icon: Sun },
    { id: 'rain', label: ui.weather.rain, Icon: CloudRain },
    { id: 'frost', label: ui.weather.frost, Icon: Snowflake },
    { id: 'wind', label: ui.weather.wind, Icon: Wind },
  ];

  const activeToolDef = tools.find((item) => item.id === tool) ?? tools[0];
  const levelInfo = ui.levels[state.levelId];
  const score = state.metrics.restorationScore;

  return (
    <main
      lang={lang}
      className={styles.shell}
      data-watershed-score={score}
      data-watershed-picture={picture}
      data-watershed-level={state.levelId}
    >
      <h1 className="sr-only">{ui.title}</h1>
      {picture !== 'fallback' && (
        <canvas
          ref={canvasRef}
          className={`${styles.canvas} ${mode === 'orbit' ? styles.canvasOrbit : ''}`}
          aria-label={ui.title}
        />
      )}

      {picture === 'fallback' && (
        <WatershedFallbackBoard
          state={state}
          xray={xray}
          onCellInteract={handleCellInteract}
        />
      )}

      {/* Top HUD Bar */}
      <header className={styles.topBar}>
        <div className={styles.topGroup}>
          <Link href="/manual" className={styles.glassPill}>
            <ArrowLeft size={16} aria-hidden />
            <span>{ui.backLabel}</span>
          </Link>
          <div className={styles.levelRow} role="group" aria-label={ui.title}>
            {(['storm', 'frost', 'drought', 'sandbox'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => selectLevel(lvl)}
                className={`${styles.glassPill} ${state.levelId === lvl ? styles.glassPillActive : ''}`}
              >
                {ui.levels[lvl].name}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.topGroup}>
          <button
            type="button"
            onClick={handleAutoBuild}
            className={`${styles.glassPill} ${styles.demoButton}`}
          >
            <Sparkles size={15} aria-hidden />
            <span>{ui.autoBuild}</span>
          </button>
          <button
            type="button"
            onClick={() => setState((prev) => undoWatershed(prev))}
            disabled={state.undoStack.length === 0}
            className={styles.glassPill}
            aria-label={ui.undo}
          >
            <Undo2 size={15} aria-hidden />
            <span>{ui.undo}</span>
          </button>
          <button
            type="button"
            onClick={() => selectLevel(state.levelId)}
            className={styles.glassPill}
            aria-label={ui.reset}
          >
            <RotateCcw size={15} aria-hidden />
            <span>{ui.reset}</span>
          </button>
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className={styles.glassPill}
            aria-label={running ? ui.pauseSim : ui.playSim}
          >
            {running ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className={styles.glassPill}
            aria-label={muted ? ui.soundOff : ui.soundOn}
          >
            {muted ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
          </button>
        </div>
      </header>

      {/* Left Restoration & Ecology Metrics Card */}
      <aside className={styles.hudLeft} aria-label={ui.scoreLabel}>
        <div className={styles.scoreRow}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#EEF3EA' }}>
            {score >= 75 ? ui.targetReached : ui.scoreLabel}
          </span>
          <span className={styles.scoreBig}>{score}%</span>
        </div>
        <p className={styles.goalText}>{levelInfo.goal}</p>

        <div className={styles.meterGrid}>
          {[
            { label: ui.metrics.water, pct: state.metrics.waterHarvestPct, color: '#38bdf8' },
            { label: ui.metrics.soil, pct: state.metrics.soilHealthPct, color: '#a3e635' },
            { label: ui.metrics.shelter, pct: state.metrics.shelterPct, color: '#fbbf24' },
            { label: ui.metrics.life, pct: state.metrics.biodiversityPct, color: '#4ade80' },
          ].map((m) => (
            <div key={m.label} className={styles.meterItem}>
              <div className={styles.meterHead}>
                <span>{m.label}</span>
                <span>{m.pct}%</span>
              </div>
              <div className={styles.meterTrack}>
                <div
                  className={styles.meterFill}
                  style={{ width: `${m.pct}%`, background: m.color }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className={styles.wildlifeRow}>
          <span style={{ fontWeight: 700 }}>{ui.wildlife}:</span>
          <span className={styles.wildlifeChip}>
            <Bug size={13} aria-hidden />
            {state.metrics.bees} {ui.bees}
          </span>
          <span className={styles.wildlifeChip}>
            <Bird size={13} aria-hidden />
            {state.metrics.birds} {ui.birds}
          </span>
          <span className={styles.wildlifeChip}>
            <Droplets size={13} aria-hidden />
            {state.metrics.frogs} {ui.frogs}
          </span>
        </div>
      </aside>

      {/* Right Weather & Camera Controls */}
      <aside className={styles.hudRight} aria-label={ui.subtitle}>
        <div className={styles.weatherCard} role="group" aria-label="Weather conditions">
          {weathers.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleWeather(id)}
              aria-pressed={state.weather === id}
              className={`${styles.sideBtn} ${state.weather === id ? styles.sideBtnActive : ''}`}
            >
              <Icon size={15} aria-hidden />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className={styles.cameraCard} role="group" aria-label="Camera and sculpting helpers">
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'build' ? 'orbit' : 'build'))}
            className={`${styles.sideBtn} ${mode === 'orbit' ? styles.sideBtnActive : ''}`}
          >
            {mode === 'build' ? <Hammer size={15} aria-hidden /> : <Hand size={15} aria-hidden />}
            <span>{mode === 'build' ? ui.buildMode : ui.orbitMode}</span>
          </button>
          <button
            type="button"
            onClick={() => setXray((v) => !v)}
            aria-pressed={xray}
            className={`${styles.sideBtn} ${xray ? styles.sideBtnActive : ''}`}
          >
            <Eye size={15} aria-hidden />
            <span>{ui.xray}</span>
          </button>
          <button
            type="button"
            onClick={() => setContourLock((v) => !v)}
            aria-pressed={contourLock}
            className={`${styles.sideBtn} ${contourLock ? styles.sideBtnActive : ''}`}
          >
            <Compass size={15} aria-hidden />
            <span>{ui.contourLock}</span>
          </button>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              onClick={() => sceneRef.current?.rotateCameraBy(-Math.PI * 0.25)}
              className={styles.sideBtn}
              aria-label={ui.rotateLeft}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              <RotateCcw size={14} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => sceneRef.current?.rotateCameraBy(Math.PI * 0.25)}
              className={styles.sideBtn}
              aria-label={ui.rotateRight}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              <RotateCw size={14} aria-hidden />
            </button>
          </div>
        </div>
      </aside>

      {/* Bottom 8-Tool Sculpting Dock */}
      <footer className={styles.bottomDock}>
        <div className={styles.hoverBanner}>
          {hoverInfo
            ? `(${hoverInfo.x}, ${hoverInfo.z}) · Y=${hoverInfo.elevation} · ${Math.round(hoverInfo.moisture * 100)}% moisture`
            : `${activeToolDef.label}: ${activeToolDef.hint}`}
        </div>
        <div className={styles.toolStrip} role="toolbar" aria-label="Watershed sculpting tools">
          {tools.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTool(id);
                setMode('build');
              }}
              aria-pressed={tool === id}
              className={`${styles.toolBtn} ${tool === id ? styles.toolBtnActive : ''}`}
            >
              <Icon size={18} aria-hidden />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </footer>
    </main>
  );
}

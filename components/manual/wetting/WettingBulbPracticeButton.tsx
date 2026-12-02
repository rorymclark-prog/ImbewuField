'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Droplets, Pause, Play, X } from 'lucide-react';
import {
  computeWettingBulb,
  type IrrigationMethod,
  type SoilTextureKind,
} from '@/lib/education-labs-wave7';
import type { ManualLang } from '@/lib/manual';
import base from '../contour/ContourPractice.module.css';
import type { createWettingScene, WettingView } from './scene';
import WettingProfile from './WettingProfile';
import copy from './copy.json';
import styles from './WettingPractice.module.css';

type Copy = (typeof copy)[ManualLang];
type Scene = Awaited<ReturnType<typeof createWettingScene>>;

export default function WettingBulbPracticeButton({ lang }: { lang: ManualLang }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" ref={button} className={base.entry} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Droplets size={21} aria-hidden />
        <span><strong>{copy[lang].title}</strong><small>{copy[lang].open}</small></span>
      </button>
      {open && (
        <WettingDialog
          lang={lang}
          ui={copy[lang]}
          onClose={() => {
            setOpen(false);
            button.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

function WettingDialog({ lang, ui, onClose }: { lang: ManualLang; ui: Copy; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const headingId = useId();
  const introId = useId();

  const [soil, setSoil] = useState<SoilTextureKind>('loam');
  const [method, setMethod] = useState<IrrigationMethod>('bottle');
  const [hours, setHours] = useState(12);
  const [playing, setPlaying] = useState(false);
  const [picture, setPicture] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const latest = useRef<WettingView>({ soil, method, hours });
  latest.current = { soil, method, hours };

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const target = canvas.current;
    if (!target) return;
    function fail() {
      if (!controller.signal.aborted) setPicture('fallback');
    }
    target.addEventListener('webglcontextlost', fail);
    async function load() {
      try {
        const { createWettingScene } = await import('./scene');
        if (!target || controller.signal.aborted) return;
        const model = await createWettingScene(target, controller.signal);
        if (controller.signal.aborted) {
          model.dispose();
          return;
        }
        scene.current = model;
        model.update(latest.current);
        setPicture('ready');
      } catch {
        fail();
      }
    }
    void load();
    return () => {
      controller.abort();
      target.removeEventListener('webglcontextlost', fail);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.update(latest.current);
  }, [soil, method, hours]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const startH = hours >= 24 ? 0 : hours;
    const t0 = performance.now();
    function step(now: number) {
      const next = Math.min(24, startH + ((now - t0) / 1000) * 3.2);
      setHours(Math.round(next));
      if (next < 24) raf = requestAnimationFrame(step);
      else setPlaying(false);
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const metrics = computeWettingBulb(soil, method, hours);
  const feedback =
    metrics.status === 'surface-lost'
      ? ui.surfaceNote
      : metrics.status === 'deep-leached'
        ? ui.deepNote
        : ui.optimalNote;

  return (
    <dialog
      className={base.dialog}
      ref={dialog}
      data-wetting-practice
      lang={lang}
      aria-labelledby={headingId}
      aria-describedby={introId}
      onClose={onClose}
    >
      <header className={base.header}>
        <div><h3 id={headingId} className="font-display">{ui.title}</h3></div>
        <button type="button" className={base.close} aria-label={ui.close} onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden />
        </button>
      </header>
      <p id={introId} className={base.intro}>{ui.intro}</p>

      <div className={styles.rowGrid} role="group" aria-label={ui.scene}>
        <button type="button" aria-pressed={soil === 'sandy'} onClick={() => setSoil('sandy')}>{ui.sandy}</button>
        <button type="button" aria-pressed={soil === 'loam'} onClick={() => setSoil('loam')}>{ui.loam}</button>
        <button type="button" aria-pressed={soil === 'clay'} onClick={() => setSoil('clay')}>{ui.clay}</button>
      </div>

      <div className={styles.rowGrid} role="group" aria-label={ui.open}>
        <button type="button" aria-pressed={method === 'overhead'} onClick={() => setMethod('overhead')}>{ui.overhead}</button>
        <button type="button" aria-pressed={method === 'bottle'} onClick={() => setMethod('bottle')}>{ui.bottle}</button>
        <button type="button" aria-pressed={method === 'drip'} onClick={() => setMethod('drip')}>{ui.drip}</button>
      </div>

      <div className={styles.stage} data-look={picture}>
        <canvas ref={canvas} role="img" aria-label={ui.scene} className={styles.canvas} hidden={picture === 'fallback'} />
        {picture === 'fallback' && <WettingProfile soil={soil} method={method} hours={hours} label={ui.scene} />}
        {picture === 'loading' && <p className={styles.loading} role="status">{ui.loading}</p>}
      </div>

      <div className={styles.toolbar}>
        <button type="button" className={styles.play} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
          {playing ? ui.pause : ui.run}
        </button>
        <label className={styles.sliderWrap}>
          <span>{ui.hours}: {hours}h</span>
          <input
            type="range"
            min="2"
            max="24"
            step="1"
            value={hours}
            aria-label={ui.hours}
            onChange={(e) => {
              setPlaying(false);
              setHours(Number(e.currentTarget.value));
            }}
          />
        </label>
      </div>

      <div className={styles.reading}>
        <strong>{ui.gauge} · {metrics.widthCm} cm × {metrics.depthCm} cm · Evap loss {metrics.evapLossPct}% · Roots fed {metrics.rootReachPct}%</strong>
        <p role="status">{feedback}</p>
        {picture === 'fallback' && <p className={styles.fallback}>{ui.fallback}</p>}
      </div>
    </dialog>
  );
}

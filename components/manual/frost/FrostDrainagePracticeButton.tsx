'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play, ThermometerSnowflake, X } from 'lucide-react';
import { computeFrostDrainage, type FrostLayout } from '@/lib/education-labs-wave7';
import type { ManualLang } from '@/lib/manual';
import base from '../contour/ContourPractice.module.css';
import styles from '../wetting/WettingPractice.module.css';
import type { createFrostScene, FrostView } from './scene';
import FrostProfile from './FrostProfile';
import copy from './copy.json';

type Copy = (typeof copy)[ManualLang];
type Scene = Awaited<ReturnType<typeof createFrostScene>>;

export default function FrostDrainagePracticeButton({ lang }: { lang: ManualLang }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" ref={button} className={base.entry} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <ThermometerSnowflake size={21} aria-hidden />
        <span><strong>{copy[lang].title}</strong><small>{copy[lang].open}</small></span>
      </button>
      {open && (
        <FrostDialog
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

function FrostDialog({ lang, ui, onClose }: { lang: ManualLang; ui: Copy; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const headingId = useId();
  const introId = useId();

  const [layout, setLayout] = useState<FrostLayout>('solid-dam');
  const [hour, setHour] = useState(8);
  const [playing, setPlaying] = useState(false);
  const [picture, setPicture] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const latest = useRef<FrostView>({ layout, hour });
  latest.current = { layout, hour };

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
        const { createFrostScene } = await import('./scene');
        if (!target || controller.signal.aborted) return;
        const model = await createFrostScene(target, controller.signal);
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
  }, [layout, hour]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const h0 = hour >= 10 ? 0 : hour;
    const t0 = performance.now();
    function step(now: number) {
      const next = Math.min(10, h0 + ((now - t0) / 1000) * 1.6);
      setHour(Number(next.toFixed(1)));
      if (next < 10) raf = requestAnimationFrame(step);
      else setPlaying(false);
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const metrics = computeFrostDrainage(layout, hour);
  const feedback =
    layout === 'solid-dam' ? ui.damNote : layout === 'diversion-gap' ? ui.divertNote : ui.safeNote;

  return (
    <dialog
      className={base.dialog}
      ref={dialog}
      data-frost-practice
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
        <button type="button" aria-pressed={layout === 'unobstructed'} onClick={() => setLayout('unobstructed')}>{ui.unobstructed}</button>
        <button type="button" aria-pressed={layout === 'solid-dam'} onClick={() => setLayout('solid-dam')}>{ui.solidDam}</button>
        <button type="button" aria-pressed={layout === 'diversion-gap'} onClick={() => setLayout('diversion-gap')}>{ui.diversion}</button>
      </div>

      <div className={styles.stage} data-look={picture}>
        <canvas ref={canvas} role="img" aria-label={ui.scene} className={styles.canvas} hidden={picture === 'fallback'} />
        {picture === 'fallback' && <FrostProfile layout={layout} hour={hour} label={ui.scene} />}
        {picture === 'loading' && <p className={styles.loading} role="status">{ui.loading}</p>}
      </div>

      <div className={styles.toolbar}>
        <button type="button" className={styles.play} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
          {playing ? ui.pause : ui.run}
        </button>
        <label className={styles.sliderWrap}>
          <span>{ui.hours}: +{Math.round(hour)}h</span>
          <input
            type="range"
            min="0"
            max="10"
            step="0.5"
            value={hour}
            aria-label={ui.hours}
            onChange={(e) => {
              setPlaying(false);
              setHour(Number(e.currentTarget.value));
            }}
          />
        </label>
      </div>

      <div className={styles.reading}>
        <strong>{ui.gauge} · Orchard {metrics.orchardTempC}°C vs Valley {metrics.valleyFloorTempC}°C</strong>
        <p role="status">{feedback}</p>
        {picture === 'fallback' && <p className={styles.fallback}>{ui.fallback}</p>}
      </div>
    </dialog>
  );
}

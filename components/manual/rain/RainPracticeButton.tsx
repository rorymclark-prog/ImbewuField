'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { CloudRain, Pause, Play, RotateCcw, X } from 'lucide-react';
import { RAIN_DURATION, type RainLayout } from '@/lib/swale-practice';
import type { ManualLang } from '@/lib/manual';
import base from '../contour/ContourPractice.module.css';
import RainProfile from './RainProfile';
import type { createRainScene, RainView } from './scene';
import copy from './copy.json';
import styles from './RainPractice.module.css';

type Copy = (typeof copy)[ManualLang];
type Scene = Awaited<ReturnType<typeof createRainScene>>;

export default function RainPracticeButton({ lang }: { lang: ManualLang }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" ref={button} className={base.entry} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <CloudRain size={21} aria-hidden />
        <span><strong>{copy[lang].title}</strong><small>{copy[lang].open}</small></span>
      </button>
      {open && <RainDialog lang={lang} ui={copy[lang]} onClose={() => {
        setOpen(false);
        button.current?.focus({ preventScroll:true });
      }} />}
    </>
  );
}

function RainDialog({ lang, ui, onClose }: { lang: ManualLang; ui: Copy; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const headingId = useId();
  const introId = useId();
  const [layout, setLayout] = useState<RainLayout>('contour');
  const [section, setSection] = useState(false);
  const [picture, setPicture] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [playing, setPlaying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const time = useRef(0);
  const latest = useRef<RainView>({ layout, section, seconds });
  latest.current = { layout, section, seconds };
  const ended = seconds >= RAIN_DURATION;

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const target = canvas.current;
    if (!target) return;
    function unavailable() {
      if (!controller.signal.aborted) setPicture('fallback');
    }
    target.addEventListener('webglcontextlost', unavailable);
    async function load() {
      try {
        const { createRainScene } = await import('./scene');
        if (!target || controller.signal.aborted) return;
        const model = await createRainScene(target, controller.signal);
        if (controller.signal.aborted) {
          model.dispose();
          return;
        }
        scene.current = model;
        model.update(latest.current);
        setPicture('ready');
      } catch {
        unavailable();
      }
    }
    void load();
    return () => {
      controller.abort();
      target.removeEventListener('webglcontextlost', unavailable);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => { scene.current?.update(latest.current); }, [layout, section, seconds]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const start = performance.now() - time.current * 1000;
    function tick(now: number) {
      time.current = Math.max(0, Math.min(RAIN_DURATION, (now - start) / 1000));
      setSeconds(time.current);
      if (time.current < RAIN_DURATION) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  function seek(value: number) {
    setPlaying(false);
    time.current = value;
    setSeconds(value);
  }
  function startOrPause() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (ended) {
      time.current = 0;
      setSeconds(0);
    }
    setPlaying(true);
  }

  const feedback = seconds < .12 ? ui.idle : seconds < 2.4 ? ui.falling : seconds < 8.4
    ? layout === 'contour' ? ui.contourHold : ui.downhillFlow
    : layout === 'contour' ? ui.contourEnd : ui.downhillEnd;
  const icon = playing ? <Pause size={17} aria-hidden /> : ended ? <RotateCcw size={17} aria-hidden /> : <Play size={17} aria-hidden />;
  return (
    <dialog className={base.dialog} ref={dialog} data-rain-practice lang={lang}
      aria-labelledby={headingId} aria-describedby={introId} onClose={onClose}>
      <header className={base.header}>
        <div><h3 id={headingId} className="font-display">{ui.title}</h3></div>
        <button type="button" className={base.close} aria-label={ui.close} onClick={() => dialog.current?.close()}><X size={22} aria-hidden /></button>
      </header>
      <p id={introId} className={base.intro}>{ui.intro}</p>
      <div className={styles.layouts}>
        <button type="button" data-rain-layout="contour" aria-pressed={layout === 'contour'} onClick={() => setLayout('contour')}>{ui.contour}</button>
        <button type="button" data-rain-layout="downhill" aria-pressed={layout === 'downhill'} onClick={() => setLayout('downhill')}>{ui.downhill}</button>
      </div>
      <div className={styles.stage} data-rain-picture={picture} data-rain-view={section || picture === 'fallback' ? 'section' : 'hillside'}>
        <canvas ref={canvas} className={styles.canvas} role="img" aria-label={ui.scene} hidden={picture === 'fallback'} />
        {picture === 'loading' && <p className={styles.loading} role="status">{ui.loading}</p>}
        {picture === 'fallback' && <RainProfile layout={layout} seconds={seconds} label={ui.scene} />}
        {(section || picture === 'fallback') && <div className={styles.profileLabels} aria-hidden="true">
          <span>{ui.upslope}</span>
          <span>{ui.downslope}</span>
        </div>}
        {(section || picture === 'fallback') && layout === 'contour' && picture !== 'loading' &&
          <span className={styles.berm} aria-hidden="true">{ui.berm}</span>}
      </div>
      <div className={styles.toolbar}>
        <button type="button" className={styles.play} onClick={startOrPause} data-rain-play>
          {icon}{playing ? ui.pause : ended ? ui.replay : seconds > 0 ? ui.resume : ui.run}
        </button>
        <span className={styles.clock} aria-hidden="true">0:{String(Math.floor(seconds)).padStart(2, '0')} / 0:12</span>
        {picture !== 'fallback' && <button type="button" data-rain-section className={styles.view}
          aria-pressed={section} onClick={() => setSection(!section)}>{section ? ui.hillside : ui.section}</button>}
        <input type="range" data-rain-timeline min="0" max={RAIN_DURATION} step=".02" value={seconds}
          aria-label={ui.timeline} onChange={event => seek(Number(event.currentTarget.value))} />
      </div>
      <div className={styles.reading}>
        <strong>{ui.gauge}</strong>
        <p role="status" data-rain-result>{feedback}</p>
        {picture === 'fallback' && <p className={styles.fallback}>{ui.fallback}</p>}
      </div>
    </dialog>
  );
}

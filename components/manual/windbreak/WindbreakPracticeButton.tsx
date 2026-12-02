'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play, Wind, X } from 'lucide-react';
import { computeWindbreakState, type WindbreakLayout } from '@/lib/education-labs-wave7';
import type { ManualLang } from '@/lib/manual';
import base from '../contour/ContourPractice.module.css';
import type { createWindbreakScene, WindbreakView } from './scene';
import WindbreakProfile from './WindbreakProfile';
import copy from './copy.json';
import styles from './WindbreakPractice.module.css';

type Copy = (typeof copy)[ManualLang];
type Scene = Awaited<ReturnType<typeof createWindbreakScene>>;

export default function WindbreakPracticeButton({ lang }: { lang: ManualLang }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" ref={button} className={base.entry} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Wind size={21} aria-hidden />
        <span><strong>{copy[lang].title}</strong><small>{copy[lang].open}</small></span>
      </button>
      {open && (
        <WindbreakDialog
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

function WindbreakDialog({ lang, ui, onClose }: { lang: ManualLang; ui: Copy; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const headingId = useId();
  const introId = useId();

  const [layout, setLayout] = useState<WindbreakLayout>('porous');
  const [section, setSection] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [clock, setClock] = useState(0);
  const [picture, setPicture] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const latest = useRef<WindbreakView>({ layout, section, clock });
  latest.current = { layout, section, clock };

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
        const { createWindbreakScene } = await import('./scene');
        if (!target || controller.signal.aborted) return;
        const model = await createWindbreakScene(target, controller.signal);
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
  }, [layout, section, clock]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const t0 = performance.now() - clock * 1000;
    function step(now: number) {
      setClock((now - t0) / 1000);
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const metrics = computeWindbreakState(layout);
  const feedback = layout === 'open' ? ui.openNote : layout === 'solid' ? ui.solidNote : ui.porousNote;

  return (
    <dialog
      className={base.dialog}
      ref={dialog}
      data-windbreak-practice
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

      <div className={styles.layouts} role="group" aria-label={ui.scene}>
        <button type="button" aria-pressed={layout === 'open'} onClick={() => setLayout('open')}>{ui.openField}</button>
        <button type="button" aria-pressed={layout === 'solid'} onClick={() => setLayout('solid')}>{ui.solid}</button>
        <button type="button" aria-pressed={layout === 'porous'} onClick={() => setLayout('porous')}>{ui.porous}</button>
      </div>

      <div className={styles.stage} data-look={picture}>
        <canvas ref={canvas} role="img" aria-label={ui.scene} className={styles.canvas} hidden={picture === 'fallback'} />
        {picture === 'fallback' && <WindbreakProfile layout={layout} label={ui.scene} />}
        {picture === 'loading' && <p className={styles.loading} role="status">{ui.loading}</p>}
      </div>

      <div className={styles.toolbar}>
        <button type="button" className={styles.play} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
          {playing ? ui.pause : ui.run}
        </button>
        {picture !== 'fallback' && (
          <button type="button" className={styles.view} aria-pressed={section} onClick={() => setSection(!section)}>
            {section ? ui.fieldView : ui.section}
          </button>
        )}
      </div>

      <div className={styles.reading}>
        <strong>{ui.gauge} · Shelter {metrics.maxProtectedH}×H · Evap −{metrics.evapSavedPct}%</strong>
        <p role="status">{feedback}</p>
        {picture === 'fallback' && <p className={styles.fallback}>{ui.fallback}</p>}
      </div>
    </dialog>
  );
}

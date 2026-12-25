'use client';

// Starts the 3D engine in the browser. Its code ships with the simulation route
// so a saved page can reopen without fetching a lazy chunk.

import { useEffect, useRef, useState } from 'react';
import type { SimEngine, SimScene, SimView } from '@/lib/sim/types';
import { createSimEngine } from './engine';
import styles from './Sim.module.css';

export type Schedule = Record<string, { start: number; end: number }>;

function hasWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    (gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

export default function SimView3D({ scene, schedule, view, onPick, label }: {
  scene: SimScene; schedule: Schedule; view: SimView; onPick(id: string): void; label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<SimEngine | null>(null);
  const latest = useRef(view);
  latest.current = view;
  const pick = useRef(onPick);
  pick.current = onPick;
  const [state, setState] = useState<'loading' | 'ready' | 'no-webgl' | 'failed'>('loading');
  // Rebuild only when the stage timing really changes.
  const scheduleKey = JSON.stringify(schedule);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    setState('loading');
    if (!hasWebGl()) { setState('no-webgl'); return; }
    try {
      engine.current = createSimEngine(el, scene, {
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onPick: id => pick.current(id),
        schedule: JSON.parse(scheduleKey) as Schedule,
      });
      engine.current.setView(latest.current);
      setState('ready');
    } catch (error) {
      console.warn('3D view could not start', error);
      setState('failed');
    }
    return () => {
      engine.current?.dispose();
      engine.current = null;
    };
  }, [scene, scheduleKey]);

  useEffect(() => { engine.current?.setView(view); }, [view]);

  return <div className={styles.view} data-state={state}>
    <div ref={host} className={styles.viewHost} aria-label={label} role="group" />
    {state !== 'ready' && <p className={styles.viewMessage} role="status">
      {state === 'loading' && 'Loading the 3D view…'}
      {state === 'no-webgl' && 'This device cannot show the 3D view. The stages, money and tour words still work.'}
      {state === 'failed' && 'The 3D view could not start. The stages, money and tour words still work. Reload the page to try again.'}
    </p>}
  </div>;
}

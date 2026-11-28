'use client';

import { useEffect, useRef } from 'react';
import { BERM_OFFSET, contourCenter, DOWNHILL_EXIT, DOWNHILL_HEAD, rainAt, type RainLayout } from '@/lib/swale-practice';
import { contourWaterLevel, cutSample, EDGE, profileCrossX, SOIL_BASE, waterEdge } from './terrain-profile';
import styles from './RainPractice.module.css';

export default function RainProfile({ layout, seconds, label }: { layout: RainLayout; seconds: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef({ layout, seconds });
  view.current = { layout, seconds };

  const redraw = useRef<() => void>();
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const context = element.getContext('2d');
    if (!context) return;
    function paint() {
      if (!element || !context) return;
      const w = element.clientWidth, h = element.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(2, window.devicePixelRatio);
      if (element.width !== Math.round(w * scale) || element.height !== Math.round(h * scale)) {
        element.width = Math.round(w * scale);
        element.height = Math.round(h * scale);
      }
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, w, h);
      const { layout, seconds } = view.current;
      const data = rainAt(seconds);
      const x = (u: number) => 12 + (u + EDGE) / (2 * EDGE) * (w - 24);
      const y = (v: number) => h * (.34 - .43 * v);
      const contour = layout === 'contour';
      if (contour) {
        const stage = element.parentElement;
        stage?.style.setProperty('--berm-x', x(BERM_OFFSET) + 'px');
        stage?.style.setProperty('--berm-y', y(cutSample('contour', BERM_OFFSET)) + 'px');
      }
      function trace(from: number, to: number) {
        for (let i = 0; i <= 110; i++) {
          const u = from + i / 110 * (to - from);
          context!.lineTo(x(u), y(cutSample(layout, u)));
        }
      }
      const soil = context.createLinearGradient(0, 8, 0, h);
      soil.addColorStop(0, '#a99965');
      soil.addColorStop(.49, '#9a6e4c');
      soil.addColorStop(1, '#865b45');
      context.beginPath();
      context.moveTo(x(-EDGE), y(SOIL_BASE));
      trace(-EDGE, EDGE);
      context.lineTo(x(EDGE), y(SOIL_BASE));
      context.closePath();
      context.fillStyle = soil;
      context.fill();
      if (contour && data.pool > .015) {
        const level = contourWaterLevel(data.pool);
        const center = contourCenter(profileCrossX);
        const left = waterEdge(profileCrossX, level, -1) - center;
        const right = waterEdge(profileCrossX, level, 1) - center;
        context.beginPath();
        context.moveTo(x(left), y(level));
        trace(left, right);
        context.lineTo(x(right), y(level));
        context.closePath();
        context.fillStyle = '#4a9fa3';
        context.fill();
      } else if (!contour && data.front > .015 && seconds < 8.4) {
        const tail = Math.min(1, Math.max(0, (seconds - 4.36) / 4.05));
        const from = DOWNHILL_HEAD + tail * (DOWNHILL_EXIT - DOWNHILL_HEAD);
        const to = DOWNHILL_HEAD + data.front * (DOWNHILL_EXIT - DOWNHILL_HEAD) + .49 * data.outlet;
        if (to > from) {
          context.beginPath();
          context.moveTo(x(from), y(cutSample(layout, from)));
          trace(from, to);
          context.strokeStyle = '#459ca3';
          context.lineWidth = Math.min(7, Math.max(4, w * .018));
          context.lineCap = 'round';
          context.stroke();
        }
      }
      if (data.rainfall > .02) {
        context.strokeStyle = 'rgba(81,148,155,' + .68 * data.rainfall + ')';
        context.lineWidth = 1.7;
        context.beginPath();
        for (let i = 0; i < 27; i++) {
          const p = (i * 9.687 + seconds * 15) % Math.min(w * .48, 190);
          const drop = (i * 5.41 + seconds * 71) % (h * .24);
          context.moveTo(13 + p, 5 + drop);
          context.lineTo(10 + p, 16 + drop);
        }
        context.stroke();
      }
    }
    redraw.current = paint;
    const observer = new ResizeObserver(paint);
    observer.observe(element);
    paint();
    return () => { observer.disconnect(); redraw.current = undefined; };
  }, []);
  useEffect(() => { redraw.current?.(); }, [layout, seconds]);
  return <canvas ref={canvas} role="img" aria-label={label} className={styles.profile} />;
}

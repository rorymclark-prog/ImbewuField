'use client';

// The side view: a cut through the site. Depths, building heights and tree shapes
// are symbols; only length, fall and slope are figures.

import { useEffect, useMemo, useRef, useState } from 'react';
import { MAP_STRINGS } from '@/lib/sim/map-facts';
import { buildProfile, heightAt, type ProfileFeature, type ProfileKind } from '@/lib/sim/profile';
import { sectionLine } from '@/lib/sim/section';
import type { SimScene, SimView } from '@/lib/sim/types';
import type { Schedule } from './SimView3D';
import styles from './Sim.module.css';

const T = MAP_STRINGS.profile;
const dec = (v: number, places = 1) => String(Math.round(v * 10 ** places) / 10 ** places);
/** How deep each hollow is drawn, in pixels. A symbol, not a depth. */
const DIP: Partial<Record<ProfileKind, number>> = { swale: 10, basin: 9, pond: 16 };
const PAD = 14, TOP = 46, BOTTOM = 46;

export default function SimProfile({ scene, view, schedule }: { scene: SimScene; view: SimView; schedule: Schedule }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(240, Math.round(el.clientWidth)));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const profile = useMemo(() => buildProfile(scene, sectionLine(scene)), [scene]);
  const { lengthM, fallM, ground, contours } = profile;
  if (!lengthM) return null;

  const sx = (width - PAD * 2) / lengthM;
  const range = Math.max(...ground.map(g => g.h));
  // The tallest whole exaggeration that keeps the ground within 90 pixels.
  const times = range > 0.01 ? [20, 15, 10, 8, 5, 4, 3, 2].find(k => range * sx * k <= 90) ?? 1 : 1;
  const drop = range * sx * times;
  const height = TOP + Math.max(drop, 12) + BOTTOM;
  const X = (d: number) => PAD + d * sx;
  const Y = (h: number) => TOP + Math.max(drop, 12) - h * sx * times;
  const YAt = (d: number) => Y(heightAt(profile, d));

  const built = (f: ProfileFeature) => {
    const o = scene.objects.find(x => x.id === f.id);
    const at = schedule[f.id];
    return !o || o.existing || !at || view.month >= at.end;
  };
  const shown = profile.features.filter(f => f.kind !== 'tree' || view.plants);
  /** A hollow or block is at least a few pixels wide so it can be seen; its middle stays true. */
  const widthOf = (f: ProfileFeature): [number, number] => {
    const min = 9 / sx, extra = Math.max(0, min - (f.d1 - f.d0)) / 2;
    return [Math.max(0, f.d0 - extra), Math.min(lengthM, f.d1 + extra)];
  };
  const hollows = shown.filter(f => DIP[f.kind]).map(f => ({ f, span: widthOf(f), depth: DIP[f.kind]! }))
    .filter((h, i, all) => !all.slice(0, i).some(o => h.span[0] < o.span[1] && h.span[1] > o.span[0]));

  // The ground line, dipping where a built hollow is crossed.
  const stops = [...new Set([...ground.map(g => g.d), ...hollows.flatMap(h => h.span)])].sort((a, b) => a - b);
  const points: string[] = [];
  for (const d of stops) {
    const starts = hollows.find(h => h.span[0] === d && built(h.f));
    points.push(`${X(d)},${YAt(d)}`);
    if (starts) {
      const [d0, d1] = starts.span, q = (d1 - d0) / 4;
      points.push(`${X(d0 + q)},${YAt(d0 + q) + starts.depth}`, `${X(d1 - q)},${YAt(d1 - q) + starts.depth}`);
    }
  }
  const line = points.join(' ');
  const rain = view.mode === 'rain';
  const kinds = [...new Set(shown.map(f => f.kind))];
  const flat = Math.abs(fallM) < 0.05;
  const names = [...new Set(shown.map(f => f.name))].join(', ');
  let lastTick = -Infinity;

  return <figure className={styles.profile} data-testid="profile">
    <figcaption><h3 className={styles.h3}>{T.title}</h3></figcaption>
    <dl className={styles.figures}>
      <div><dt>{T.length}</dt><dd>{T.metres(dec(lengthM))}</dd></div>
      <div><dt>{T.fall}</dt><dd>{T.metres(dec(Math.abs(fallM), 2))}</dd></div>
      <div><dt>{T.slope}</dt><dd>{T.slopeValue(dec(Math.abs(profile.slopePct)), dec(Math.abs(profile.slopeDeg)))}</dd></div>
    </dl>
    <div ref={box} className={styles.chart}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={T.describe(dec(lengthM), dec(Math.abs(fallM), 2), dec(Math.abs(profile.slopePct)), names)}>
        <polygon className={styles.soil} points={`${line} ${X(lengthM)},${height - 22} ${X(0)},${height - 22}`} />
        {rain && hollows.filter(h => built(h.f)).map(({ f, span: [d0, d1], depth }) => {
          const q = (d1 - d0) / 4;
          // Water stands level, up to the lower lip.
          const level = Math.max(YAt(d0), YAt(d1)) + 1.5;
          const bed = Math.max(YAt(d0 + q), YAt(d1 - q)) + depth;
          const frac = (y0: number, y1: number) => Math.min(1, Math.max(0, (level - y0) / (y1 - y0 || 1)));
          const left = d0 + q * frac(YAt(d0), YAt(d0 + q) + depth), right = d1 - q * frac(YAt(d1), YAt(d1 - q) + depth);
          return level < bed && <polygon key={f.id} className={styles.water} data-testid="profile-water"
            points={`${X(left)},${level} ${X(d0 + q)},${YAt(d0 + q) + depth} ${X(d1 - q)},${YAt(d1 - q) + depth} ${X(right)},${level}`} />;
        })}
        <polyline className={styles.groundLine} points={line} />
        {hollows.filter(h => !built(h.f)).map(({ f, span: [d0, d1], depth }) => <polyline key={f.id} className={styles.planned}
          points={`${X(d0)},${YAt(d0)} ${X(d0 + (d1 - d0) / 4)},${YAt(d0 + (d1 - d0) / 4) + depth} ${X(d1 - (d1 - d0) / 4)},${YAt(d1 - (d1 - d0) / 4) + depth} ${X(d1)},${YAt(d1)}`} />)}
        {shown.filter(f => f.kind === 'building').map((f, i) => {
          const [d0, d1] = widthOf(f);
          return <polygon key={`${f.id}-${i}`} className={built(f) ? styles.block : styles.planned}
            points={`${X(d0)},${YAt(d0)} ${X(d0)},${Math.min(YAt(d0), YAt(d1)) - 22} ${X(d1)},${Math.min(YAt(d0), YAt(d1)) - 22} ${X(d1)},${YAt(d1)}`} />;
        })}
        {shown.filter(f => f.kind === 'tree').map((f, i) => {
          const d = (f.d0 + f.d1) / 2, x = X(d), y = YAt(d), r = Math.max(5, Math.min(14, ((f.d1 - f.d0) * sx) / 2));
          return <g key={`${f.id}-${i}`} className={built(f) ? styles.tree : styles.planned}>
            <line x1={x} x2={x} y1={y} y2={y - 14} />
            <circle cx={x} cy={y - 14 - r * 0.7} r={r} />
          </g>;
        })}
        {contours.map((c, i) => {
          const x = X(c.d), label = x - lastTick > 46 && x > PAD + 16 && x < width - PAD - 16;
          if (label) lastTick = x;
          return <g key={i} className={styles.tick}>
            <line x1={x} x2={x} y1={Y(c.h)} y2={height - 22} />
            {label && <text x={x} y={height - 8} textAnchor="middle">{T.contour(dec(c.h, 2))}</text>}
          </g>;
        })}
        <text x={PAD} y={14} className={styles.end}>{flat ? 'A' : T.a}</text>
        <text x={width - PAD} y={14} textAnchor="end" className={styles.end}>{flat ? 'B' : T.b}</text>
      </svg>
    </div>
    {kinds.length > 0 && <ul className={styles.legend}>
      {kinds.map(k => <li key={k}><span className={styles.profileKey} data-kind={k} aria-hidden="true" />{T.kinds[k]}</li>)}
    </ul>}
    <p className={styles.small}>
      {profile.fromContours ? T.fromContours(scene.contours!.source) : scene.slopeBasis === 'example-assumption' ? T.example : T.fromSite}{' '}
      <strong>{T.check}</strong>{' '}{times > 1 ? T.exaggerated(String(times)) : T.trueScale} {T.symbols}
    </p>
  </figure>;
}

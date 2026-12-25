'use client';

// Cash flow: money spent each period as bars below zero, and the running
// balance as a band from the low to the high estimate. One rand axis.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SimPlan } from '@/lib/sim/types';
import { rand } from './SimShared';
import styles from './Sim.module.css';

interface Row { name: string; short: string; spend: number; harvestLow: number; harvestHigh: number; balanceLow: number; balanceHigh: number }

function byYear(months: SimPlan['months']): Row[] {
  return Array.from({ length: Math.ceil(months.length / 12) }, (_, y) => {
    const part = months.slice(y * 12, y * 12 + 12);
    const last = part[part.length - 1];
    return {
      name: `Year ${y + 1}`, short: String(y + 1),
      spend: part.reduce((a, m) => a + m.spend, 0),
      harvestLow: part.reduce((a, m) => a + m.harvestLow, 0),
      harvestHigh: part.reduce((a, m) => a + m.harvestHigh, 0),
      balanceLow: last.balanceLow, balanceHigh: last.balanceHigh,
    };
  });
}

/** A round step that gives about four gridlines. */
function niceStep(span: number): number {
  const raw = span / 4 || 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(n => n * pow).find(s => s >= raw) ?? raw;
}
const axisLabel = (v: number) => (Math.abs(v) >= 1000 ? `${v < 0 ? '-' : ''}R${Math.abs(v) / 1000}k` : rand(v));

const H = 230, LEFT = 48, RIGHT = 8, TOP = 10, BOTTOM = 24;

export default function SimMoney({ plan }: { plan: SimPlan }) {
  const { months } = plan;
  const setUp = plan.stages.filter(s => s.id !== 'today').reduce((a, s) => a + s.materialCost + s.labourCost, 0);
  const end = months[months.length - 1];
  const leftOut = plan.assumptions.filter(a => /^(Left out|Not priced|No crop plan)/.test(a.text));
  const [by, setBy] = useState<'year' | 'month'>('year');
  const rows = useMemo<Row[]>(() => (by === 'year' ? byYear(months)
    : months.slice(0, 24).map(m => ({ ...m, name: `Month ${m.month}`, short: String(m.month) }))), [months, by]);
  const [picked, setPicked] = useState<number | null>(null);
  const i = Math.min(picked ?? rows.length - 1, rows.length - 1);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width) setWidth(entry.contentRect.width); });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const min = Math.min(0, ...rows.map(r => Math.min(r.balanceLow, -r.spend)));
  const max = Math.max(0, ...rows.map(r => r.balanceHigh));
  const step = niceStep(max - min);
  const lo = Math.floor(min / step) * step, hi = Math.max(step, Math.ceil(max / step) * step);
  const slot = (width - LEFT - RIGHT) / Math.max(1, rows.length);
  const x = (n: number) => LEFT + slot * (n + 0.5);
  const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (H - TOP - BOTTOM);
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, n) => lo + n * step);
  const path = (key: 'balanceLow' | 'balanceHigh') => rows.map((r, n) => `${n ? 'L' : 'M'}${x(n).toFixed(1)},${y(r[key]).toFixed(1)}`).join('');
  const band = `${path('balanceHigh')}${rows.map((_, n) => n).reverse().map(n => `L${x(n).toFixed(1)},${y(rows[n].balanceLow).toFixed(1)}`).join('')}Z`;
  const every = by === 'year' ? 1 : 3;
  const row = rows[i];

  const point = (e: PointerEvent<SVGSVGElement>) => {
    const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setPicked(Math.max(0, Math.min(rows.length - 1, Math.floor((at - LEFT) / slot))));
  };
  const key = (e: KeyboardEvent) => {
    const next = e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowRight' ? i + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    setPicked(Math.max(0, Math.min(rows.length - 1, next)));
  };

  if (!rows.length) return <p>There is no money plan yet.</p>;
  const readout = `${row.name}: spent ${rand(row.spend)}. Crop value ${rand(row.harvestLow)} to ${rand(row.harvestHigh)}. Running balance ${rand(row.balanceLow)} to ${rand(row.balanceHigh)}.`;

  return <section aria-label="Money">
    <h2 className={styles.h2}>Money in and out</h2>
    <p className={styles.small}>Estimates, not promises. Crop value counts food eaten at home as well as food sold.</p>
    {end && <dl className={styles.figures} data-testid="money-figures">
      <div><dt>Set-up cost</dt><dd>{rand(setUp)}</dd></div>
      <div><dt>Year {Math.ceil(months.length / 12)} balance, low</dt><dd>{rand(end.balanceLow)}</dd></div>
      <div><dt>Year {Math.ceil(months.length / 12)} balance, high</dt><dd>{rand(end.balanceHigh)}</dd></div>
    </dl>}
    <div className={styles.row} role="group" aria-label="Show money by">
      <button type="button" className={styles.chip} aria-pressed={by === 'year'} onClick={() => { setBy('year'); setPicked(null); }}>{Math.ceil(months.length / 12)} years</button>
      <button type="button" className={styles.chip} aria-pressed={by === 'month'} onClick={() => { setBy('month'); setPicked(0); }}>First {Math.min(24, months.length)} months</button>
    </div>
    <ul className={styles.legend}>
      <li><i className={styles.keySpend} />Money spent</li>
      <li><i className={styles.keyBand} />Running balance, low to high estimate</li>
    </ul>
    <div ref={box} className={styles.chart}>
      <svg width={width} height={H} role="slider" tabIndex={0} aria-label="Cash flow chart. Use the arrow keys to read each period."
        aria-valuemin={1} aria-valuemax={rows.length} aria-valuenow={i + 1} aria-valuetext={readout}
        onPointerMove={point} onPointerDown={point} onKeyDown={key}>
        {ticks.map(t => <g key={t}>
          <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} className={t === 0 ? styles.zero : styles.grid} />
          <text x={LEFT - 6} y={y(t) + 4} textAnchor="end">{axisLabel(t)}</text>
        </g>)}
        {rows.map((r, n) => r.spend > 0 && <rect key={r.name} className={styles.bar} x={x(n) - Math.max(2, slot - 4) / 2} y={y(0)} width={Math.max(2, slot - 4)} height={Math.max(1, y(-r.spend) - y(0))} />)}
        <path d={band} className={styles.band} />
        <path d={path('balanceHigh')} className={styles.edge} />
        <path d={path('balanceLow')} className={styles.edge} />
        <line x1={x(i)} x2={x(i)} y1={TOP} y2={H - BOTTOM} className={styles.cursor} />
        {[row.balanceLow, row.balanceHigh].map((v, n) => <circle key={n} cx={x(i)} cy={y(v)} r={4} className={styles.dot} />)}
        {rows.map((r, n) => (n % every === 0) && <text key={r.name} x={x(n)} y={H - 8} textAnchor="middle">{r.short}</text>)}
      </svg>
    </div>
    <p className={styles.small}>{by === 'year' ? 'Year' : 'Month'} along the bottom.</p>
    <p className={styles.readout} data-testid="money-readout">{readout}</p>
    {leftOut.map(a => <p key={a.text} className={styles.small} data-testid="money-left-out">{a.text}</p>)}
    <details className={styles.details}>
      <summary>Show as a table</summary>
      <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Cash flow table">
        <table>
          <thead><tr><th scope="col">{by === 'year' ? 'Year' : 'Month'}</th><th scope="col">Spent</th><th scope="col">Crop value, low to high</th><th scope="col">Balance, low to high</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.name}><th scope="row">{r.short}</th><td>{rand(r.spend)}</td><td>{rand(r.harvestLow)} to {rand(r.harvestHigh)}</td><td>{rand(r.balanceLow)} to {rand(r.balanceHigh)}</td></tr>)}</tbody>
        </table>
      </div>
    </details>
  </section>;
}

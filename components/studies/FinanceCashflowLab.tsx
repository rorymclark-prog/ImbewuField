'use client';

import { useState } from 'react';
import { ShieldCheck, Sprout, Wallet } from 'lucide-react';
import { computeFinanceCashflow, type CropMixPlan } from '@/lib/education-labs-wave5';
import styles from '@/components/course/EducationLabs.module.css';

export default function FinanceCashflowLab() {
  const [cushion, setCushion] = useState(600);
  const [mix, setMix] = useState<CropMixPlan>('quick-leafy-relay');
  const [separateCash, setSeparateCash] = useState(true);

  const state = computeFinanceCashflow(cushion, mix, separateCash);

  const minVal = Math.min(-600, state.lowestBalanceR - 80);
  const maxVal = Math.max(2200, state.endingBalanceR + 140);
  const span = maxVal - minVal;

  const xAt = (w: number) => 56 + (w / 16) * 476;
  const yAt = (r: number) => 196 - ((r - minVal) / span) * 148;
  const zeroY = yAt(0);
  const pts = state.weeklyBalanceR.map((r, w) => `${xAt(w).toFixed(1)},${yAt(r).toFixed(1)}`).join(' ');

  const verdictTone =
    state.shortfallWeeks === 0 ? styles.verdictGood : state.shortfallWeeks <= 3 ? styles.verdictWarn : styles.verdictBad;

  return (
    <section id="cashflow-cushion" className={styles.card} style={{ scrollMarginTop: 80 }} aria-label="Interactive classroom season cash-flow and hungry-gap simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive classroom model · Invented practice figures</span>
          <h3 className={`font-display ${styles.title}`}>Bridge the early-season cash valley (Weeks 0–16)</h3>
          <p className={styles.sub}>
            Seedlings, compost and twine go out in Weeks 1–3 before any harvest comes back. Test how an opening cash cushion, quick leafy relay crops, and keeping household drawings separate prevent running dry mid-season.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Crop harvest timing and cash separation">
          <button
            type="button"
            onClick={() => setMix('quick-leafy-relay')}
            aria-pressed={mix === 'quick-leafy-relay'}
            className={`${styles.chip} ${mix === 'quick-leafy-relay' ? styles.chipActive : ''}`}
          >
            <Sprout size={14} aria-hidden />
            Quick spinach/morogo from Week 5 + main crop
          </button>
          <button
            type="button"
            onClick={() => setMix('long-crop-only')}
            aria-pressed={mix === 'long-crop-only'}
            className={`${styles.chip} ${mix === 'long-crop-only' ? styles.chipActive : ''}`}
          >
            Single slow harvest only (Week 13)
          </button>
          <button
            type="button"
            onClick={() => setSeparateCash((v) => !v)}
            aria-pressed={separateCash}
            className={`${styles.chip} ${separateCash ? styles.chipActive : ''}`}
          >
            {separateCash ? <ShieldCheck size={14} aria-hidden /> : <Wallet size={14} aria-hidden />}
            {separateCash ? 'Farm tin kept separate' : 'Unrecorded household dips (-R110/2 wks)'}
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="finance-cushion-range" className={styles.sliderLabel}>
            <span>Opening farm cash cushion (classroom example)</span>
            <span className={styles.sliderVal}>R{state.openingCushionR}</span>
          </label>
          <input
            id="finance-cushion-range"
            type="range"
            min={0}
            max={1200}
            step={50}
            value={cushion}
            onChange={(e) => setCushion(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 232" className={styles.svg} role="img" aria-label="16-week running farm cash balance chart showing early expense dip and harvest recovery">
          <rect width={560} height={232} fill="#141D18" />

          {/* Shortfall danger zone below R0 */}
          <rect x={56} y={zeroY} width={476} height={Math.max(0, 204 - zeroY)} fill="rgba(224, 122, 95, 0.16)" />
          <line x1={56} y1={zeroY} x2={532} y2={zeroY} stroke="#E07A5F" strokeDasharray="5 4" strokeWidth={1.5} />
          <text x={50} y={zeroY + 4} textAnchor="end" fill="#F29E85" fontSize={12} fontFamily="monospace">
            R0
          </text>

          <text x={56} y={24} fill="#F5EFE3" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            Running farm cash tin (Weeks 0–16 · invented classroom amounts)
          </text>

          {/* Balance polyline */}
          <polyline fill="none" stroke={state.shortfallWeeks === 0 ? '#8FD694' : '#F6C945'} strokeWidth={3} points={pts} />
          {state.weeklyBalanceR.map((r, w) => (
            <circle
              key={w}
              cx={xAt(w)}
              cy={yAt(r)}
              r={w === state.lowestWeek ? 4.8 : 2.8}
              fill={r < 0 ? '#E07A5F' : '#8FD694'}
            />
          ))}

          {/* Lowest week callout */}
          <text
            x={Math.min(480, Math.max(96, xAt(state.lowestWeek)))}
            y={Math.min(194, yAt(state.lowestBalanceR) + 18)}
            textAnchor="middle"
            fill={state.lowestBalanceR < 0 ? '#F29E85' : '#F6C945'}
            fontSize={12}
            fontFamily="monospace"
          >
            Low Wk {state.lowestWeek}: R{state.lowestBalanceR}
          </text>

          {[0, 4, 8, 12, 16].map((w) => (
            <text key={w} x={xAt(w)} y={220} textAnchor="middle" fill="#D6CEB8" fontSize={12} fontFamily="monospace">
              Wk {w}
            </text>
          ))}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Lowest cash point</span>
          <span className={styles.metricValue}>
            R{state.lowestBalanceR} (Week {state.lowestWeek})
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>First sales arrive</span>
          <span className={styles.metricValue}>Week {state.firstIncomeWeek}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>End of Week 16 tin</span>
          <span className={styles.metricValue}>R{state.endingBalanceR}</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.shortfallWeeks === 0
          ? `The farm tin stays positive right through the Weeks 1–4 expense dip (lowest R${state.lowestBalanceR} in Week ${state.lowestWeek}) and finishes Week 16 at R${state.endingBalanceR} ready to fund next season's seeds.`
          : `The farm tin drops below zero for ${state.shortfallWeeks} ${state.shortfallWeeks === 1 ? 'week' : 'weeks'} (down to R${state.lowestBalanceR} in Week ${state.lowestWeek}) — even a profitable crop fails mid-season if twine, transport or seedling cash runs out before harvest.`}
      </p>
    </section>
  );
}

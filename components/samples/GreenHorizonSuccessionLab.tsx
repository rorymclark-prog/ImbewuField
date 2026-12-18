'use client';

import { useState } from 'react';
import { computeSuccessionRelay } from '@/lib/education-labs-wave7';
import styles from '@/components/course/EducationLabs.module.css';

export default function GreenHorizonSuccessionLab({ targetKgPerWeek }: { targetKgPerWeek: number }) {
  const [staggerDays, setStaggerDays] = useState(14);
  const st = computeSuccessionRelay(staggerDays, targetKgPerWeek);

  const tone =
    st.verdict === 'continuous-supply'
      ? styles.verdictGood
      : st.verdict === 'tight-overlap'
        ? styles.verdictWarn
        : styles.verdictBad;

  return (
    <section className={styles.card} aria-label="Interactive market-garden staggered sowing planner">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Standalone sowing simulation</span>
          <h3 className={`font-display ${styles.title}`}>Compare sowing dates against a {targetKgPerWeek} kg weekly target</h3>
          <p className={styles.sub}>
            The simulation uses four fictional lettuce beds and assumes 16 kg of harvest per bed. Change the sowing interval to see which weeks meet the buyer target.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Bed sowing stagger interval">
          {[
            { d: 0, label: 'All 4 beds Day 1 (glut)' },
            { d: 7, label: '7-day stagger' },
            { d: 14, label: '14-day steady relay' },
            { d: 21, label: '21-day gap' },
          ].map((p) => (
            <button
              key={p.d}
              type="button"
              className={`${styles.chip} ${staggerDays === p.d ? styles.chipActive : ''}`}
              aria-pressed={staggerDays === p.d}
              onClick={() => setStaggerDays(p.d)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg className={styles.svg} viewBox="0 0 560 205" role="img" aria-label={`16-week simulated lettuce harvest against a ${targetKgPerWeek} kg weekly buyer target`}>
          <rect width="560" height="205" fill="#162419" />
          <line x1="34" y1={165 - targetKgPerWeek * 3.8} x2="540" y2={165 - targetKgPerWeek * 3.8} stroke="#f5c86b" strokeWidth="1.5" strokeDasharray="5 4" />
          <text x="536" y={159 - targetKgPerWeek * 3.8} textAnchor="end" fill="#f5c86b" fontSize="12" fontWeight="700">
            Target: {targetKgPerWeek} kg/wk
          </text>
          {st.weeks.map((w, i) => {
            const x = 38 + i * 31;
            const h = Math.min(122, Math.round(w.harvestKg * 3.8));
            const col = w.harvestKg === 0 ? '#314434' : w.harvestKg > targetKgPerWeek * 2.1 ? '#e0b96c' : w.meetsTarget ? '#7fd196' : '#5e9670';
            return (
              <g key={w.week}>
                <rect x={x} y={165 - h} width="22" height={Math.max(4, h)} fill={col} rx="3" />
                <text x={x + 11} y="186" textAnchor="middle" fill="#cbe5c6" fontSize="12">
                  {w.week}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Weeks meeting target</span>
          <span className={styles.metricValue}>{st.steadyWeeks} / 11</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Peak single-week load</span>
          <span className={styles.metricValue}>{st.peakGlutKg} kg</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Weeks 7–12 with no harvest</span>
          <span className={styles.metricValue}>{st.zeroGapWeeks} wks</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${tone}`} role="status">
        {st.verdict === 'continuous-supply'
          ? 'The 14-day relay spreads the simulated harvest across weeks 7–14.'
          : st.verdict === 'glut-then-empty'
            ? `Sowing all four beds together produces a peak of ${st.peakGlutKg} kg in one week and leaves later weeks without a harvest.`
            : st.verdict === 'tight-overlap'
              ? `With seven days between sowings, beds overlap and produce a peak of ${st.peakGlutKg} kg in one week.`
              : 'With 21 days between sowings, some weeks have no simulated harvest.'}
      </p>
    </section>
  );
}

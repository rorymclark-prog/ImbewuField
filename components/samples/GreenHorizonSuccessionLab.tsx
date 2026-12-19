'use client';

import { useState } from 'react';
import { computeSuccessionRelay } from '@/lib/education-labs-wave7';
import styles from '@/components/course/EducationLabs.module.css';

export default function GreenHorizonSuccessionLab({ targetKgPerWeek }: { targetKgPerWeek: number }) {
  const [staggerDays, setStaggerDays] = useState(14);
  const st = computeSuccessionRelay(staggerDays, targetKgPerWeek);
  // The intro quotes the Day-1 glut from the same model the chart draws. It used to print
  // target × 4 beside "four 16 kg beds", which read as 4 × 16 = 32 and confused growers in the
  // course review (18 December 2026): each bed gives 16 kg over two weeks, 8 kg in each.
  const glut = computeSuccessionRelay(0, targetKgPerWeek);
  const glutWeeks = glut.weeks.filter((w) => w.harvestKg === glut.peakGlutKg).map((w) => w.week);
  const perBedWeeklyKg = glut.peakGlutKg / 4;
  const glutWhen = glutWeeks.length > 1
    ? `each of weeks ${glutWeeks.slice(0, -1).join(', ')} and ${glutWeeks[glutWeeks.length - 1]}`
    : `week ${glutWeeks[0]}`;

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
          <span className={styles.eyebrow}>Practice relay planner · 4 practice beds</span>
          <h3 className={`font-display ${styles.title}`}>Why staggered sowing hits the {targetKgPerWeek} kg/wk buyer box</h3>
          <p className={styles.sub}>
            Four practice lettuce beds, separate from the three beds in the Green Horizon plan. Each bed gives {perBedWeeklyKg * 2} kg over two weeks, {perBedWeeklyKg} kg a week. Sown all on Day 1, they put {glut.peakGlutKg} kg into {glutWhen}, then leave empty crates. Stagger sowing to deliver steady weekly boxes.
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
        <svg className={styles.svg} viewBox="0 0 560 205" role="img" aria-label={`16-week lettuce harvest curve against ${targetKgPerWeek} kg/wk buyer target`}>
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
          <span className={styles.metricLabel}>Harvest-window dry gaps</span>
          <span className={styles.metricValue}>{st.zeroGapWeeks} wks</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${tone}`} role="status">
        {st.verdict === 'continuous-supply'
          ? `14-day relay fills weeks 7–14 continuously at ${targetKgPerWeek} kg/wk with zero buyer shortfalls or spoilage gluts.`
          : st.verdict === 'glut-then-empty'
            ? `Harvest glut! All 4 beds mature together (${st.peakGlutKg} kg at once), overflowing cool storage and missing later weeks.`
            : st.verdict === 'tight-overlap'
              ? `7-day spacing doubles harvest during mid-season (${st.peakGlutKg} kg peak) before tailing off early.`
              : `21-day gaps leave empty weeks between beds where the buyer receives 0 kg.`}
      </p>
    </section>
  );
}

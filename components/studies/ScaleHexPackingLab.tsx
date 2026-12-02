'use client';

import { useState } from 'react';
import { computeScaleHexPacking, type PaperScaleRatio } from '@/lib/education-labs-wave7';
import styles from '@/components/course/EducationLabs.module.css';

export default function ScaleHexPackingLab() {
  const [scaleRatio, setScaleRatio] = useState<PaperScaleRatio>(50);
  const [bedLengthM, setBedLengthM] = useState(3.0);
  const [spacingCm, setSpacingCm] = useState(30);

  const st = computeScaleHexPacking(scaleRatio, bedLengthM, spacingCm);

  return (
    <section className={styles.card} aria-label="Interactive paper scale caliper and hexagonal bed packing lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Drawing scale &amp; intensive bed spacing</span>
          <h3 className={`font-display ${styles.title}`}>Paper-to-ground ruler &amp; 60° hexagonal plant packing</h3>
          <p className={styles.sub}>
            Convert a double-reach 1.2 m bed and 0.45 m access path to exact paper millimetres, then compare square 90° rows against 60° offset triangular spacing at identical plant-to-plant distance.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Architect scale ratio">
          {([50, 100, 200] as const).map((r) => (
            <button
              key={r}
              type="button"
              className={`${styles.chip} ${scaleRatio === r ? styles.chipActive : ''}`}
              aria-pressed={scaleRatio === r}
              onClick={() => setScaleRatio(r)}
            >
              1:{r} ({r === 50 ? '1 cm = 0.5 m' : r === 100 ? '1 cm = 1.0 m' : '1 cm = 2.0 m'})
            </button>
          ))}
        </div>

        <div className={styles.chips} role="group" aria-label="Crop spacing radius">
          {[20, 30, 40].map((cm) => (
            <button
              key={cm}
              type="button"
              className={`${styles.chip} ${spacingCm === cm ? styles.chipActive : ''}`}
              aria-pressed={spacingCm === cm}
              onClick={() => setSpacingCm(cm)}
            >
              {cm} cm spacing
            </button>
          ))}
        </div>

        <div className={styles.sliderWrap}>
          <div className={styles.sliderLabel}>
            <label htmlFor="scale-bed-len">Double-reach bed length (width 1.2 m + path 0.45 m)</label>
            <span className={styles.sliderVal}>{st.bedLengthM} m ({st.paperBedLenMm} mm on paper)</span>
          </div>
          <input
            id="scale-bed-len"
            className={styles.range}
            type="range"
            min={2.4}
            max={6.0}
            step={0.3}
            value={bedLengthM}
            onChange={(e) => setBedLengthM(Number(e.target.value))}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg className={styles.svg} viewBox="0 0 560 220" role="img" aria-label="Square grid vs 60-degree hexagonal plant packing inside a 1.2m market-garden bed">
          <rect width="560" height="220" fill="#162419" />
          <text x="20" y="26" fill="#f4f1ea" fontSize="13" fontWeight="700">
            Square 90° grid: {st.squareCount} plants
          </text>
          <rect x="20" y="36" width="248" height="150" rx="6" fill="#2c3e2b" stroke="#6c8d67" />
          {st.squarePositions.map((p, i) => (
            <circle
              key={`sq-${i}`}
              cx={20 + (p.xCm / (st.bedLengthM * 100)) * 248}
              cy={36 + (p.yCm / (st.bedWidthM * 100)) * 150}
              r={Math.max(4, Math.min(10, (st.spacingCm / 100) * 28))}
              fill="#8ab87f"
            />
          ))}

          <text x="292" y="26" fill="#9be3b0" fontSize="13" fontWeight="700">
            60° Offset Hex: {st.hexCount} plants (+{st.gainPct}%)
          </text>
          <rect x="292" y="36" width="248" height="150" rx="6" fill="#29432a" stroke="#9be3b0" />
          {st.hexPositions.map((p, i) => (
            <circle
              key={`hx-${i}`}
              cx={292 + (p.xCm / (st.bedLengthM * 100)) * 248}
              cy={36 + (p.yCm / (st.bedWidthM * 100)) * 150}
              r={Math.max(4, Math.min(10, (st.spacingCm / 100) * 28))}
              fill="#f5c86b"
            />
          ))}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Bed on paper at 1:{st.scaleRatio}</span>
          <span className={styles.metricValue}>{st.paperBedLenMm} × {st.paperBedWidMm} mm</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Path strip on paper (0.45 m)</span>
          <span className={styles.metricValue}>{st.paperPathWidMm} mm</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Offset 60° density gain</span>
          <span className={styles.metricValue}>+{st.gainPct}% ({st.hexCount} vs {st.squareCount})</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${styles.verdictGood}`} role="status">
        Offsetting rows by 60° (row step 0.866 × spacing) packs {st.hexCount} plants instead of {st.squareCount} at identical {st.spacingCm} cm spacing, shading weeds faster across your {st.bedLengthM} m bed.
      </p>
    </section>
  );
}

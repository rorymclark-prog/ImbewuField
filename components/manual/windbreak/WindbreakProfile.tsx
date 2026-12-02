'use client';

import { computeWindbreakState, type WindbreakLayout } from '@/lib/education-labs-wave7';
import styles from './WindbreakPractice.module.css';

export default function WindbreakProfile({ layout, label }: { layout: WindbreakLayout; label: string }) {
  const s = computeWindbreakState(layout);
  return (
    <svg viewBox="0 0 600 220" role="img" aria-label={label} className={styles.profile}>
      <rect width="600" height="220" fill="#182419" />
      <rect x="0" y="166" width="600" height="54" fill="#5e432e" />
      <rect x="78" y={layout === 'open' ? 166 : 70} width={layout === 'open' ? 0 : 18} height={layout === 'open' ? 0 : 96} fill={layout === 'solid' ? '#9e7459' : '#3d7d44'} rx="4" />
      {s.points.slice(1).map((p, idx) => {
        const x = 110 + idx * 32;
        const barH = Math.round(p.windPct * 0.72);
        const barCol = p.eddyIntensity > 0.65 ? '#e07a5f' : p.windPct <= 60 ? '#89c484' : '#e0b96c';
        return <rect key={p.hDist} x={x} y={166 - barH} width="18" height={barH} fill={barCol} rx="3" />;
      })}
      <text x="16" y="28" fill="#f4f1ea" fontSize="13" fontWeight="700">
        {layout === 'open' ? 'Open exposure: ~100% wind speed across crops' : layout === 'solid' ? 'Solid wall (0%): leeward eddy slams 2–5×H' : '50% porous trees: calm zone extends 10–12×H'}
      </text>
    </svg>
  );
}

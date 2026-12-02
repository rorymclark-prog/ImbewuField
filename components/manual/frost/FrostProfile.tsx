'use client';

import { computeFrostDrainage, type FrostLayout } from '@/lib/education-labs-wave7';
import styles from '../wetting/WettingPractice.module.css';

export default function FrostProfile({ layout, hour, label }: { layout: FrostLayout; hour: number; label: string }) {
  const f = computeFrostDrainage(layout, hour);
  const frozen = f.orchardRisk === 'dammed-frost-kill';
  return (
    <svg viewBox="0 0 600 220" role="img" aria-label={label} className={styles.profile}>
      <rect width="600" height="220" fill="#131c24" />
      <polygon points="0,70 600,185 600,220 0,220" fill="#46523e" />
      {layout === 'solid-dam' && (
        <>
          <polygon points="180,104 370,141 370,92 215,92" fill="#5da9dd" fillOpacity="0.48" />
          <rect x="370" y="96" width="16" height="45" fill="#2e5932" />
        </>
      )}
      {layout !== 'solid-dam' && (
        <polygon points="440,154 600,185 600,145 470,145" fill="#5da9dd" fillOpacity="0.48" />
      )}
      <text x="20" y="34" fill={frozen ? '#f09d6c' : '#9be3b0'} fontSize="13" fontWeight="700">
        {`Orchard belt ${f.orchardTempC}°C vs Valley floor ${f.valleyFloorTempC}°C (${frozen ? 'DAMMED FROST KILL' : 'THERMAL BELT SAFE'})`}
      </text>
    </svg>
  );
}

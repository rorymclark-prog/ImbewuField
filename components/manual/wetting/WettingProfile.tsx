'use client';

import { computeWettingBulb, type IrrigationMethod, type SoilTextureKind } from '@/lib/education-labs-wave7';
import styles from './WettingPractice.module.css';

export default function WettingProfile({
  soil,
  method,
  hours,
  label,
}: {
  soil: SoilTextureKind;
  method: IrrigationMethod;
  hours: number;
  label: string;
}) {
  const b = computeWettingBulb(soil, method, hours);
  const cy = 62 + (b.centerDepthCm / 50) * 140;
  const rx = Math.max(18, (b.widthCm / 50) * 120);
  const ry = Math.max(14, (b.depthCm / 50) * 95);
  return (
    <svg viewBox="0 0 600 220" role="img" aria-label={label} className={styles.profile}>
      <rect width="600" height="220" fill="#182419" />
      <rect x="40" y="58" width="520" height="145" fill={soil === 'sandy' ? '#b89f69' : soil === 'loam' ? '#7a583b' : '#653f2f'} rx="6" />
      <ellipse cx="300" cy={cy} rx={rx} ry={ry} fill="#3a7f91" fillOpacity="0.82" />
      <text x="52" y="34" fill="#f4f1ea" fontSize="13" fontWeight="700">
        {`${soil.toUpperCase()} · ${method.toUpperCase()} · ${b.hours}h → ${b.widthCm} cm wide × ${b.depthCm} cm deep`}
      </text>
    </svg>
  );
}

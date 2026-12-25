'use client';

import type { Basis } from '@/lib/sim/types';
import { numberLabel } from '@/lib/format-figures';
import styles from './Sim.module.css';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const BASIS_LABEL: Record<Basis, string> = {
  design: 'from the design',
  'site-report': 'from the site report',
  computed: 'computed',
  'regional-assumption': 'regional estimate',
  'example-assumption': 'example figure',
};

export function BasisTag({ basis }: { basis: Basis }) {
  return <span className={styles.tag}>{BASIS_LABEL[basis]}</span>;
}

export const rand = (v: number) => `${v < 0 ? '-' : ''}R${numberLabel(Math.abs(Math.round(v)), 0)}`;

export function monthLabel(month: number): string {
  const m = Math.round(month);
  if (m <= 0) return 'Today';
  if (m < 24) return `Month ${m}`;
  const years = m / 12;
  return `Year ${Number.isInteger(years) ? years : years.toFixed(1)}`;
}

export function dayLabel(dayOfYear: number): string {
  const d = new Date(Date.UTC(2001, 0, dayOfYear));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export const clockLabel = (hour: number) => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`;

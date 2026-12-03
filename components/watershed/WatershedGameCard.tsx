import Link from 'next/link';
import { ArrowRight, Mountain } from 'lucide-react';
import type { ManualLang } from '@/lib/manual';
import type { WatershedLevelId } from '@/lib/watershed-voxel';
import copy from './copy.json';

export default function WatershedGameCard({
  lang,
  level = 'storm',
}: {
  lang: ManualLang;
  level?: WatershedLevelId;
}) {
  const ui = copy[lang] ?? copy.en;
  const href = level === 'storm' ? '/watershed' : `/watershed?level=${level}`;

  return (
    <aside
      lang={lang}
      aria-label={ui.cardTitle}
      style={{
        margin: '16px 0 22px',
        padding: '16px 18px',
        borderRadius: 16,
        border: '1px solid var(--border-strong, #D8CBB0)',
        background: 'var(--bg-1, #FFFEFA)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Mountain size={22} color="var(--color-forest-800, #1E4D33)" aria-hidden />
        <strong style={{ fontSize: 17, color: 'var(--color-forest-800, #1E4D33)' }}>
          {ui.cardTitle}
        </strong>
      </div>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: 'var(--text-secondary, #556352)' }}>
        {ui.cardSubtitle}
      </p>
      <div>
        <Link
          href={href}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            minHeight: 44,
            padding: '10px 16px',
            borderRadius: 12,
            background: '#1F4D2B',
            color: '#FFFEFA',
            fontSize: 15,
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          <span>{ui.cardAction}</span>
          <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
    </aside>
  );
}

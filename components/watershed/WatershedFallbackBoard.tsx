'use client';

import {
  cellIndex,
  GRID_SIZE,
  type VoxelCell,
  type WatershedState,
} from '@/lib/watershed-voxel';

interface Props {
  state: WatershedState;
  xray: boolean;
  onCellInteract: (x: number, z: number) => void;
}

function cellBackground(c: VoxelCell, xray: boolean, isFrostNight: boolean): string {
  if (xray) {
    const m = Math.round(c.moisture * 100);
    return `linear-gradient(135deg, rgba(14,116,144,0.88) ${m}%, rgba(124,45,18,0.8) 100%)`;
  }
  if (c.water > 0.08) return '#0284c7';
  if (isFrostNight && c.frost > 0.45) return '#7dd3fc';
  if (c.feature === 'swale') return '#4b5563';
  if (c.feature === 'gabion') return '#6b7280';
  if (c.feature === 'homestead') return '#d97706';
  if (c.feature === 'windbreak') return '#166534';
  if (c.feature === 'guild') return '#15803d';
  if (c.feature === 'banana') return '#65a30d';
  if (c.feature === 'veggie') return '#22c55e';
  if (c.cover === 'meadow') return '#4d7c0f';
  if (c.cover === 'mulch') return '#5c3d28';
  if (c.cover === 'crust') return '#c9874c';
  return '#b5885b';
}

function cellCode(c: VoxelCell): string {
  switch (c.feature) {
    case 'swale':
      return 'S';
    case 'gabion':
      return 'G';
    case 'windbreak':
      return 'W';
    case 'guild':
      return 'F';
    case 'banana':
      return 'B';
    case 'veggie':
      return 'V';
    case 'homestead':
      return 'H';
    default:
      return String(c.elevation);
  }
}

export default function WatershedFallbackBoard({ state, xray, onCellInteract }: Props) {
  const isFrostNight = state.weather === 'frost';

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: '#16241b',
      }}
    >
      <div
        role="grid"
        aria-label="20 by 20 watershed elevation grid"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
          gap: 2,
          width: 'min(92vw, 560px)',
          aspectRatio: '1 / 1',
          background: '#0f1712',
          padding: 6,
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.16)',
        }}
      >
        {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => {
          const x = idx % GRID_SIZE;
          const z = Math.floor(idx / GRID_SIZE);
          const c = state.cells[cellIndex(x, z)];
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onCellInteract(x, z)}
              aria-label={`Cell ${x},${z} elevation ${c.elevation} ${c.feature}`}
              style={{
                border: 0,
                padding: 0,
                borderRadius: 3,
                background: cellBackground(c, xray, isFrostNight),
                color: '#FFFEFA',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
              }}
            >
              {c.feature !== 'none' ? cellCode(c) : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
}

'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import WatershedVoxelGame from '@/components/watershed/WatershedVoxelGame';
import type { WatershedLevelId } from '@/lib/watershed-voxel';

const VALID_LEVELS = new Set<WatershedLevelId>(['storm', 'frost', 'drought', 'sandbox']);

function WatershedWithParams() {
  const params = useSearchParams();
  const raw = params?.get('level') ?? 'storm';
  const level: WatershedLevelId = VALID_LEVELS.has(raw as WatershedLevelId)
    ? (raw as WatershedLevelId)
    : 'storm';
  return <WatershedVoxelGame key={level} initialLevel={level} />;
}

export default function WatershedPage() {
  return (
    <Suspense fallback={<WatershedVoxelGame initialLevel="storm" />}>
      <WatershedWithParams />
    </Suspense>
  );
}

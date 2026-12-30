'use client';
import { useMemo, useState } from 'react';
import { buildSimScene, type TracedShape } from '@/lib/sim/scene';
import type { CanvasFrame, DesignCanvasState } from '@/lib/design-canvas';
import type { MapRefLayers } from '@/lib/base-layers';
import { SIM_VIEW_DEFAULTS } from '@/lib/sim/types';
import SimView3D from '@/components/sim/SimView3D';

export default function GardenOption3D({ plan, frame, refs, name, focus, closeUp }: {
  plan: DesignCanvasState; frame: CanvasFrame; refs: MapRefLayers; name: string; focus: string[]; closeUp?: string[];
}) {
  const [picked, setPicked] = useState('');
  const scene = useMemo(() => {
    const extraShapes: TracedShape[] = [];
    for (const feature of ['boundary','house','driveway'] as const) {
      if (refs[feature].length < 3 || (feature === 'driveway' && !refs.drivewayClosed)
          || plan.zones.some(z => z.feature === feature)) continue;
      extraShapes.push({ id: 'ref-' + feature, feature, points: refs[feature] });
    }
    // The Studio frame already includes photo calibration and manual scale.
    const display = { ...plan, baseMode: 'satellite' as const, scaleFactor: undefined,
      frame: { ...plan.frame, mPerPx: frame.mPerPx } };
    return buildSimScene(display, { name, lat: frame.centerLat, lon: frame.centerLng, extraShapes });
  }, [plan, frame, refs, name]);
  return <>
    <SimView3D scene={scene} schedule={{}} onPick={setPicked} label={'3D preview of ' + name}
      view={{ ...SIM_VIEW_DEFAULTS, mode: 'stages', month: 360, dayOfYear: 355, hour: 12, windId: null,
        focus: picked ? [picked] : focus, camera: closeUp?.length ? { objectIds: closeUp } : 'overview' }} />
    <small>{scene.objects.find(o => o.id === picked)?.name ?? 'Drag to rotate. Pinch or scroll to zoom.'}</small>
  </>;
}

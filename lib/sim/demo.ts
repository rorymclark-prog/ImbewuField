// The simulation for the sample farm. Only this file knows about the sample.

import { projectorForFrame, type DesignCanvasState } from '../design-canvas';
import { buildDemoBoundaryFC, buildDemoCropPlan, buildDemoDesignCanvasState, buildDemoSavedPlace } from '../demo-farm';
import { buildSimScene, type SimSite, type TracedShape } from './scene';
import { buildSimPlan, type PlanOptions } from './plan';
import { buildSimTour } from './tour';

/**
 * NASA POWER monthly rainfall for the sample coordinates, January first, as the live
 * site report returned it (recorded in tests/biome-ground-truth.test.ts). Sums to the
 * saved place's 768 mm. Source: the live /api/location-data response of 23 September,
 * copied from the monthlyRain array in that test.
 */
export const DEMO_RAIN_SOURCE = 'NASA POWER monthly rainfall for the sample farm, from the site report of 23 September';
export const DEMO_MONTHLY_RAIN_MM = [128.7, 100.2, 84.6, 48.6, 18, 14.4, 15.5, 18.6, 38.7, 69.8, 111.9, 119];

export function demoTracedShapes(state: DesignCanvasState): TracedShape[] {
  const project = projectorForFrame(state.frame);
  const features: Record<string, TracedShape['feature']> = { 'demo-boundary': 'boundary', 'demo-house': 'house', 'demo-driveway': 'driveway' };
  return buildDemoBoundaryFC().features.flatMap(f => {
    const feature = features[String(f.id)];
    if (!feature || f.geometry.type !== 'Polygon') return [];
    return [{
      id: String(f.id), feature, status: 'existing' as const, name: String(f.properties?.name ?? ''),
      points: f.geometry.coordinates[0].slice(0, -1).map(c => project(c)),
    }];
  });
}

export function demoSite(state: DesignCanvasState): SimSite {
  const place = buildDemoSavedPlace();
  return {
    name: place.name,
    lat: place.lat,
    lon: place.lon,
    biome: place.biome,
    monthlyRainMm: DEMO_MONTHLY_RAIN_MM,
    rainSource: DEMO_RAIN_SOURCE,
    // The sample report records no slope. An example value, not surveyed.
    slope: { slopePct: 10, aspectDeg: 180, basis: 'example-assumption' },
    extraShapes: demoTracedShapes(state),
  };
}

export function buildDemoSimulation(opts: PlanOptions = {}) {
  const state = buildDemoDesignCanvasState();
  const scene = buildSimScene(state, demoSite(state));
  const plan = buildSimPlan(scene, {
    cropPlan: buildDemoCropPlan(),
    notes: [{
      text: 'The sample farm sales book will not match this estimate. Its quantities are scaled up four times to show how bookkeeping works, and are not a prediction.',
      basis: 'example-assumption',
      source: 'lib/demo-farm.ts, buildDemoFinance',
    }],
    ...opts,
  });
  const tour = buildSimTour(scene, plan);
  return { scene, plan, tour };
}

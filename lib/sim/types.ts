// Site simulation: the shapes shared by the data side (scene, stages, tour) and the 3D side.
// Pure types. Metres everywhere: x = east, z = south, origin = centre of the design frame.

import type { ReportMapType } from '../report-map-selection';

/** The nine maps the design studio generates. Each one can be switched on over the 3D view. */
export type SimMapId = ReportMapType;

/** Where a figure or sentence came from. Shown to the user; never dropped on the way to the screen. */
export type Basis = 'design' | 'site-report' | 'computed' | 'regional-assumption' | 'example-assumption';

export interface Fact { text: string; basis: Basis; source: string }

export type StageId = 'today' | 'earthworks' | 'water' | 'access' | 'structures' | 'trees' | 'beds';

interface Placed {
  id: string; name: string; stage: StageId; existing: boolean;
  /** Shape kind the engine knows how to build; 'box' is the honest fallback for anything else. */
  kind: string;
  /** The generated maps this belongs on, from lib/design-layer-membership.ts. Never guessed from the name. */
  maps: SimMapId[];
}
export interface SimPoint extends Placed { type: 'point'; defId: string; x: number; z: number; wM: number; dM: number; rotDeg: number; tree?: SimTree }
export interface SimLine extends Placed { type: 'line'; pts: Array<[number, number]>; widthM: number }
export interface SimArea extends Placed { type: 'area'; ring: Array<[number, number]>; areaM2: number; crop?: string }
export type SimObject = SimPoint | SimLine | SimArea;

export interface SimTree { matureHeightM: number; matureWidthM: number; yearsToMature: number; deciduous: boolean; form: 'round' | 'upright' | 'flat' | 'palm'; fruitMonths: number[]; fruitColor?: string; firstCropYear: number | null }

export interface SimWind { id: string; name: string; fromDeg: number; months: number[]; basis: Basis; note: string }

/** A permaculture effort zone: advice about how often a place is visited, not a thing on the ground. */
export interface SimZone { id: string; zone: number; name: string; ring: Array<[number, number]>; areaM2: number }

/** Real contour lines, when the terrain service has them. Without them the slope plane is drawn and says so. */
export interface SimContours { intervalM: number; lines: Array<{ elevM: number; pts: Array<[number, number]> }>; source: string }

export interface SimScene {
  siteId: string; name: string; latDeg: number;
  widthM: number; depthM: number;
  /** Plane through the site. aspectDeg = the way the ground faces (downhill), true bearing. */
  slopePct: number; aspectDeg: number; slopeBasis: Basis; directionUnconfirmed?: boolean;
  objects: SimObject[];
  effortZones: SimZone[];
  contours?: SimContours;
  monthlyRainMm: number[]; // Jan..Dec
  winds: SimWind[];
  fire: { fromDeg: number; months: number[]; basis: Basis; note: string } | null;
}

export interface SimStage {
  id: StageId; title: string; startMonth: number; months: number; // months since the start of work
  objectIds: string[];
  labourDays: number; materialCost: number; labourCost: number; // rand
  lines: Array<{ label: string; qty: number; unit: string; labourDays: number; cost: number }>;
}
/** One row per month since the start of work. Harvest value is a range: it is an estimate. */
export interface SimMonth { month: number; labourDays: number; spend: number; harvestLow: number; harvestHigh: number; balanceLow: number; balanceHigh: number }
export interface SimPlan { stages: SimStage[]; months: SimMonth[]; assumptions: Fact[] }

export type SimMode = 'stages' | 'sun' | 'wind' | 'rain' | 'fire';
/** What the 3D view shows. The panel and the tour both drive the view through this one object. */
export interface SimView {
  mode: SimMode;
  month: number;      // months since the start of work, 0..360; 0 = today
  dayOfYear: number;  // 1..365
  hour: number;       // 0..24 solar time
  windId: string | null;
  focus: string[];    // object ids to light up
  maps: SimMapId[];   // maps switched on over the picture; several can be on together
  plants: boolean;    // false hides every plant, so pipes and earthworks can be seen
  irrigate: boolean;  // water running through the pipes and drip lines
  camera: 'overview' | 'plan' | 'low' | { objectIds: string[] };
}

export interface TourStop { id: string; title: string; facts: Fact[]; /** Spoken text: only sentences built from facts. */ say: string; view: Partial<SimView>; missing?: string }
export interface SimTour { lang: 'en'; stops: TourStop[] }

export interface SimEngine { setView(v: SimView): void; resize(): void; snapshot(options?: { format?: 'image/png' | 'image/jpeg'; maxPixels?: number; quality?: number }): string; dispose(): void }
export const SIM_VIEW_DEFAULTS: Pick<SimView, 'maps' | 'plants' | 'irrigate'> = { maps: [], plants: true, irrigate: false };
/** components/sim/engine.ts exports: createSimEngine(host: HTMLElement, scene: SimScene, opts: { reducedMotion: boolean; onPick?(id: string): void }): SimEngine */

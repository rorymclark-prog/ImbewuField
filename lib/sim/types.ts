// Site simulation: the shapes shared by the data side (scene, stages, tour) and the 3D side.
// Pure types. Metres everywhere: x = east, z = south, origin = centre of the design frame.

/** Where a figure or sentence came from. Shown to the user; never dropped on the way to the screen. */
export type Basis = 'design' | 'site-report' | 'computed' | 'regional-assumption' | 'example-assumption';

export interface Fact { text: string; basis: Basis; source: string }

export type StageId = 'today' | 'earthworks' | 'water' | 'access' | 'structures' | 'trees' | 'beds';

interface Placed {
  id: string; name: string; stage: StageId; existing: boolean;
  /** Shape kind the engine knows how to build; 'box' is the honest fallback for anything else. */
  kind: string;
}
export interface SimPoint extends Placed { type: 'point'; defId: string; x: number; z: number; wM: number; dM: number; rotDeg: number; tree?: SimTree }
export interface SimLine extends Placed { type: 'line'; pts: Array<[number, number]>; widthM: number }
export interface SimArea extends Placed { type: 'area'; ring: Array<[number, number]>; areaM2: number; crop?: string }
export type SimObject = SimPoint | SimLine | SimArea;

export interface SimTree { matureHeightM: number; matureWidthM: number; yearsToMature: number; deciduous: boolean; form: 'round' | 'upright' | 'flat' | 'palm'; fruitMonths: number[]; fruitColor?: string; firstCropYear: number | null }

export interface SimWind { id: string; name: string; fromDeg: number; months: number[]; basis: Basis; note: string }

export interface SimScene {
  siteId: string; name: string; latDeg: number;
  widthM: number; depthM: number;
  /** Plane through the site. aspectDeg = the way the ground faces (downhill), true bearing. */
  slopePct: number; aspectDeg: number; slopeBasis: Basis;
  objects: SimObject[];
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
  camera: 'overview' | 'plan' | 'low' | { objectIds: string[] };
}

export interface TourStop { id: string; title: string; facts: Fact[]; /** Spoken text: only sentences built from facts. */ say: string; view: Partial<SimView>; missing?: string }
export interface SimTour { lang: 'en'; stops: TourStop[] }

export interface SimEngine { setView(v: SimView): void; resize(): void; snapshot(options?: { format?: 'image/png' | 'image/jpeg'; maxPixels?: number; quality?: number }): string; dispose(): void }
/** components/sim/engine.ts exports: createSimEngine(host: HTMLElement, scene: SimScene, opts: { reducedMotion: boolean; onPick?(id: string): void }): SimEngine */

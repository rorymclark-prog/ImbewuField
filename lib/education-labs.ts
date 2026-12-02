// Pure agronomic and geometric models for ImbewuField's interactive education labs (/student and /manual).
// Zero DOM, zero storage, zero network calls — deterministic functions tested in tests/education-labs.test.ts.

export type EducationLabKind =
  | 'mulch'
  | 'compost'
  | 'guild'
  | 'aframe'
  | 'zones'
  | 'sectors'
  | 'foodforest'
  | 'chickentractor'
  | 'rotationipm'
  | 'zone0energy'
  | 'soiljar'
  | 'greywater'
  | 'beeforage'
  | 'trophicweb'
  | 'seedsaving'
  | 'marketcoop'
  | 'wormfarm'
  | 'sanddam';

export function lessonLabFor(lessonId: string): EducationLabKind | null {
  switch (lessonId) {
    case 'soil-health-l1':
      return 'soiljar';
    case 'soil-health-l3':
      return 'mulch';
    case 'soil-health-l2':
      return 'compost';
    case 'vegetables-staples-l3':
    case 'plant-guilds-l1':
      return 'guild';
    case 'water-harvesting-l1':
    case 'reading-landscape-l4':
      return 'aframe';
    case 'water-harvesting-l2':
      return 'sanddam';
    case 'water-harvesting-l4':
      return 'greywater';
    case 'intro-permaculture-l1':
      return 'trophicweb';
    case 'intro-permaculture-l3':
      return 'zones';
    case 'reading-landscape-l2':
    case 'reading-landscape-l3':
      return 'sectors';
    case 'food-forest-l1':
    case 'food-forest-l3':
      return 'foodforest';
    case 'small-livestock-l1':
    case 'small-livestock-l3':
      return 'chickentractor';
    case 'small-livestock-l2':
      return 'beeforage';
    case 'vegetables-staples-l2':
    case 'vegetables-staples-l4':
    case 'plant-guilds-l2':
      return 'rotationipm';
    case 'intro-permaculture-l2':
      return 'zone0energy';
    case 'seeds-sovereignty-l1':
    case 'seeds-sovereignty-l2':
    case 'seeds-sovereignty-l3':
      return 'seedsaving';
    case 'market-community-l1':
    case 'market-community-l2':
    case 'market-community-l3':
      return 'marketcoop';
    default:
      return null;
  }
}

export interface MulchDepthSample {
  depthCm: number;
  tempC: number;
  moisturePct: number;
}

export interface MulchProfileState {
  mulchCm: number;
  hour: number;
  storm: boolean;
  airTempC: number;
  surfaceTempC: number;
  rootZoneTempC: number;
  evapMmPerDay: number;
  waterSavedPct: number;
  runoffPct: number;
  infiltrationPct: number;
  wettingDepthCm: number;
  rootStress: 'optimal' | 'warm' | 'heat-shutoff';
  samples: MulchDepthSample[];
}

export function computeMulchProfile(mulchCmInput: number, hourInput: number, storm: boolean): MulchProfileState {
  const mulchCm = Math.max(0, Math.min(12, mulchCmInput));
  const hour = Math.max(0, Math.min(23, hourInput));
  // Summer Zululand diurnal air wave: 21 °C at 05:00, 36 °C peak at 14:00 (storm clouds cool air by ~4.5 °C).
  const phase = ((hour - 14) / 24) * Math.PI * 2;
  const baseAir = 28.5 + 7.5 * Math.cos(phase);
  const airTempC = Math.round((storm ? baseAir - 4.5 : baseAir) * 10) / 10;

  // Bare crust absorbs shortwave radiation strongly; dry grass mulch insulates exponentially (k = 0.24 /cm).
  const insulation = Math.exp(-0.24 * mulchCm);
  const meanSurface = 25.0 + 7.2 * insulation - (storm ? 2.4 : 0);
  const ampSurface = (storm ? 4.5 : 18.2) * (0.16 + 0.84 * insulation);

  const dampingDepthCm = 11.5;
  const tempAt = (zCm: number) => {
    const damp = Math.exp(-zCm / dampingDepthCm);
    const lag = zCm / dampingDepthCm;
    const t = meanSurface + (24.2 - meanSurface) * (1 - damp) + ampSurface * damp * Math.cos(phase - lag);
    return Math.round(t * 10) / 10;
  };

  const surfaceTempC = tempAt(0);
  const rootZoneTempC = tempAt(10);

  // Potential bare soil evaporation ~6.8 mm/day in peak summer; 10 cm grass mulch cuts vapour loss by ~75%.
  const bareEvap = 6.8;
  const evapFactor = 0.22 + 0.78 * Math.exp(-0.26 * mulchCm);
  const evapMmPerDay = Math.round(bareEvap * evapFactor * 10) / 10;
  const waterSavedPct = Math.round((1 - evapFactor) * 100);

  // Under a 25 mm summer cloudburst, bare crust seals (62% runoff); mulch breaks drop energy (9% runoff at 10 cm).
  const runoffPct = Math.round(8 + 54 * Math.exp(-0.28 * mulchCm));
  const infiltrationPct = 100 - runoffPct;
  const wettingDepthCm = storm
    ? Math.round(6 + 20 * (1 - Math.exp(-0.26 * mulchCm)))
    : Math.round(4 + 16 * (1 - Math.exp(-0.24 * mulchCm)));

  const rootStress: MulchProfileState['rootStress'] =
    surfaceTempC >= 38 || rootZoneTempC >= 33
      ? 'heat-shutoff'
      : surfaceTempC >= 32
        ? 'warm'
        : 'optimal';

  const depths = [0, 5, 10, 15, 20, 25, 30];
  const samples: MulchDepthSample[] = depths.map((depthCm) => {
    const tempC = tempAt(depthCm);
    const baseMoist = 24 + 48 * (1 - Math.exp(-0.25 * mulchCm));
    const depthGain = depthCm <= wettingDepthCm ? 14 : Math.max(-8, 8 - (depthCm - wettingDepthCm) * 0.8);
    const moisturePct = Math.max(12, Math.min(88, Math.round(baseMoist + (storm ? depthGain : depthGain * 0.45))));
    return { depthCm, tempC, moisturePct };
  });

  return {
    mulchCm,
    hour,
    storm,
    airTempC,
    surfaceTempC,
    rootZoneTempC,
    evapMmPerDay,
    waterSavedPct,
    runoffPct,
    infiltrationPct,
    wettingDepthCm,
    rootStress,
    samples,
  };
}

export type SqueezeMoisture = 'dry' | 'ideal' | 'wet';

export interface CompostState {
  dryBrowns: number;
  manure: number;
  greens: number;
  moisture: SqueezeMoisture;
  turned: boolean;
  cnRatio: number;
  peakTempC: number;
  daysAbove55: number;
  status: 'sanitised' | 'too-carbon' | 'too-nitrogen' | 'too-dry' | 'anaerobic-wet';
  tempsByDay: number[]; // days 0..60 inclusive (61 points)
}

export function computeCompostCurve(
  dryBrownsInput: number,
  manureInput: number,
  greensInput: number,
  moisture: SqueezeMoisture,
  turned: boolean,
): CompostState {
  const dryBrowns = Math.max(0, Math.min(8, Math.round(dryBrownsInput)));
  const manure = Math.max(0, Math.min(8, Math.round(manureInput)));
  const greens = Math.max(0, Math.min(8, Math.round(greensInput)));

  // Dry matter mass weights & C/N contents per barrow:
  // Dry grass/stover: C:N = 68:1; Kraal/chicken manure: C:N = 13:1; Fresh greens: C:N = 19:1.
  const bMass = Math.max(0.2, dryBrowns * 1.35);
  const mMass = manure * 0.85;
  const gMass = greens * 0.75;
  const totalN = bMass / 68 + mMass / 13 + gMass / 19;
  const totalC = bMass + mMass + gMass;
  const cnRatio = totalN > 0.001 ? Math.round((totalC / totalN) * 10) / 10 : 68;

  // Biological activity factor peaks at C:N 25..32 and ideal squeeze-test moisture.
  const cnDist = cnRatio < 25 ? (25 - cnRatio) / 14 : cnRatio > 32 ? (cnRatio - 32) / 34 : 0;
  const cnFactor = Math.exp(-cnDist * cnDist * 1.35);
  const moistFactor = moisture === 'ideal' ? 1.0 : moisture === 'dry' ? 0.34 : 0.46;
  const massFactor = dryBrowns + manure + greens >= 3 ? 1.0 : 0.55;

  const ambient = 22;
  const maxDelta = 42.5 * cnFactor * moistFactor * massFactor;

  const tempsByDay: number[] = [];
  let peakTempC = ambient;
  let daysAbove55 = 0;

  for (let d = 0; d <= 60; d++) {
    // Primary thermophilic surge peaking around day 5–8, plus secondary aeration surges after turning at day 14 & 28.
    const primary = d <= 6 ? Math.sin((d / 6) * (Math.PI / 2)) : Math.exp(-(d - 6) / (turned ? 13 : 16));
    const turn1 = turned && d > 14 ? 0.36 * Math.exp(-(d - 16.5) * (d - 16.5) / 26) : 0;
    const turn2 = turned && d > 28 ? 0.22 * Math.exp(-(d - 30.5) * (d - 30.5) / 30) : 0;
    const raw = ambient + maxDelta * Math.min(1.03, primary + turn1 + turn2);
    const t = Math.round(raw * 10) / 10;
    tempsByDay.push(t);
    if (t > peakTempC) peakTempC = t;
    if (t >= 55) daysAbove55 += 1;
  }

  let status: CompostState['status'] = 'sanitised';
  if (moisture === 'dry') status = 'too-dry';
  else if (moisture === 'wet') status = 'anaerobic-wet';
  else if (cnRatio > 38) status = 'too-carbon';
  else if (cnRatio < 20) status = 'too-nitrogen';
  else if (daysAbove55 < 3) status = cnRatio > 32 ? 'too-carbon' : 'too-nitrogen';

  return {
    dryBrowns,
    manure,
    greens,
    moisture,
    turned,
    cnRatio,
    peakTempC,
    daysAbove55,
    status,
    tempsByDay,
  };
}

export type GuildMode = 'guild' | 'monocrop';

export interface GuildState {
  mode: GuildMode;
  day: number;
  maizeHeightCm: number;
  beanHeightCm: number;
  pumpkinCoverPct: number;
  lightCapturedPct: number;
  bareSunlitSoilPct: number;
  maizeRootCm: number;
  beanRootCm: number;
  pumpkinRootCm: number;
  noduleActive: boolean;
  nitrogenFixedKgHa: number;
}

function logistic(day: number, start: number, halfDay: number, k: number, maxVal: number): number {
  if (day <= start) return 0;
  const raw = 1 / (1 + Math.exp(-k * (day - halfDay))) - 1 / (1 + Math.exp(-k * (start - halfDay)));
  const norm = 1 - 1 / (1 + Math.exp(-k * (start - halfDay)));
  return Math.max(0, Math.min(maxVal, (raw / norm) * maxVal));
}

export function computeGuildState(mode: GuildMode, dayInput: number): GuildState {
  const day = Math.max(0, Math.min(120, Math.round(dayInput)));
  // Maize sown Day 0; climbing beans sown Day 16 once maize stem is firm; pumpkin sown Day 10.
  const maizeHeightCm = Math.round(logistic(day, 0, 48, 0.085, 205));
  const maizeRootCm = Math.round(logistic(day, 0, 44, 0.08, 102));

  const isGuild = mode === 'guild';
  const beanHeightCm = isGuild ? Math.round(logistic(day, 16, 56, 0.095, 155)) : 0;
  const beanRootCm = isGuild ? Math.round(logistic(day, 16, 50, 0.09, 54)) : 0;
  const pumpkinCoverPct = isGuild ? Math.round(logistic(day, 10, 52, 0.09, 78)) : 0;
  const pumpkinRootCm = isGuild ? Math.round(logistic(day, 10, 42, 0.09, 24)) : 0;

  const maizeLight = logistic(day, 5, 50, 0.08, 45);
  const beanLight = isGuild ? logistic(day, 22, 58, 0.09, 26) : 0;
  const pumpkinLight = isGuild ? pumpkinCoverPct * 0.44 : 0;
  const lightCapturedPct = Math.min(92, Math.round(100 * (1 - (1 - maizeLight / 100) * (1 - beanLight / 100) * (1 - pumpkinLight / 100))));
  const bareSunlitSoilPct = 100 - lightCapturedPct;

  const noduleActive = isGuild && day >= 34 && day <= 98;
  const nitrogenFixedKgHa = isGuild ? Math.round(logistic(day, 30, 66, 0.09, 58)) : 0;

  return {
    mode,
    day,
    maizeHeightCm,
    beanHeightCm,
    pumpkinCoverPct,
    lightCapturedPct,
    bareSunlitSoilPct,
    maizeRootCm,
    beanRootCm,
    pumpkinRootCm,
    noduleActive,
    nitrogenFixedKgHa,
  };
}

export interface ContourPeg {
  step: number;
  distanceM: number;
  elevationCm: number;
}

export interface ContourWalkState {
  markBiasMm: number;
  flipEachStep: boolean;
  steps: number;
  spanM: number;
  pegs: ContourPeg[];
  finalDriftCm: number;
  maxAbsDriftCm: number;
  waterBehaviour: 'level-soak' | 'slight-flow' | 'erosion-breach';
}

export function computeContourWalk(markBiasMmInput: number, flipEachStep: boolean, steps = 10): ContourWalkState {
  const markBiasMm = Math.max(0, Math.min(8, Math.round(markBiasMmInput * 2) / 2));
  const spanM = 2.0;
  // Crossbar sits at half height (~0.85 m below apex); a 1 mm mark error tilts the 2 m base by ~2.35 mm vertical!
  const stepErrorCm = (markBiasMm * 2.35) / 10;

  const pegs: ContourPeg[] = [{ step: 0, distanceM: 0, elevationCm: 0 }];
  let z = 0;
  let maxAbs = 0;
  for (let s = 1; s <= steps; s++) {
    const sign = flipEachStep ? (s % 2 === 1 ? -1 : 1) : -1;
    z = Math.round((z + sign * stepErrorCm) * 100) / 100;
    if (Math.abs(z) > maxAbs) maxAbs = Math.abs(z);
    pegs.push({ step: s, distanceM: s * spanM, elevationCm: z });
  }
  const finalDriftCm = Math.round(z * 10) / 10;
  const maxAbsDriftCm = Math.round(maxAbs * 10) / 10;
  const waterBehaviour: ContourWalkState['waterBehaviour'] =
    Math.abs(finalDriftCm) <= 1.2
      ? 'level-soak'
      : Math.abs(finalDriftCm) <= 6
        ? 'slight-flow'
        : 'erosion-breach';

  return {
    markBiasMm,
    flipEachStep,
    steps,
    spanM,
    pegs,
    finalDriftCm,
    maxAbsDriftCm,
    waterBehaviour,
  };
}

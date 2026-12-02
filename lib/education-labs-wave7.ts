// Pure deterministic physics, hydrology, agronomy and geometry models for ImbewuField Wave 7
// 3D WebGL field dioramas and interactive education labs (/manual, /student, /samples/market-garden).

export type WindbreakLayout = 'open' | 'solid' | 'porous';

export interface WindbreakProfilePoint {
  hDist: number; // multiples of tree/barrier height H (0..15)
  windPct: number; // % of ambient wind speed at crop height
  evapPct: number; // relative evapotranspiration loss (%)
  eddyIntensity: number; // 0..1 leeward turbulence risk
}

export interface WindbreakState {
  layout: WindbreakLayout;
  porosityPct: number;
  maxProtectedH: number;
  peakEddyH: number;
  evapSavedPct: number;
  cropStatus: 'wind-stressed' | 'eddy-crushed' | 'sheltered';
  points: WindbreakProfilePoint[];
}

export function computeWindbreakState(layout: WindbreakLayout): WindbreakState {
  const points: WindbreakProfilePoint[] = [];
  for (let h = 0; h <= 15; h++) {
    let windPct = 100;
    let eddyIntensity = 0.05;
    if (layout === 'solid') {
      if (h <= 1) {
        windPct = 18;
        eddyIntensity = 0.25;
      } else if (h <= 5) {
        windPct = 42 + (h - 2) * 14;
        eddyIntensity = h === 3 ? 0.96 : 0.78;
      } else {
        windPct = Math.min(100, 72 + (h - 5) * 4.5);
        eddyIntensity = Math.max(0.08, 0.55 - (h - 5) * 0.07);
      }
    } else if (layout === 'porous') {
      if (h <= 1) {
        windPct = 45;
        eddyIntensity = 0.08;
      } else if (h <= 5) {
        windPct = 32 + (h - 2) * 3;
        eddyIntensity = 0.06;
      } else if (h <= 12) {
        windPct = 42 + (h - 5) * 5.2;
        eddyIntensity = 0.09;
      } else {
        windPct = Math.min(96, 80 + (h - 12) * 5);
        eddyIntensity = 0.1;
      }
    } else {
      windPct = 98 + (h % 2) * 2;
      eddyIntensity = 0.16;
    }
    const evapPct = Math.round(windPct * (0.72 + eddyIntensity * 0.32));
    points.push({ hDist: h, windPct, evapPct, eddyIntensity });
  }

  const protectedCount = points.filter((p) => p.hDist >= 1 && p.windPct <= 75 && p.eddyIntensity < 0.45).length;
  const meanEvap = points.reduce((s, p) => s + p.evapPct, 0) / points.length;
  return {
    layout,
    porosityPct: layout === 'open' ? 100 : layout === 'solid' ? 0 : 50,
    maxProtectedH: layout === 'porous' ? 12 : layout === 'solid' ? 1 : 0,
    peakEddyH: layout === 'solid' ? 3 : 0,
    evapSavedPct: Math.max(0, Math.round(78 - meanEvap)),
    cropStatus: layout === 'porous' ? 'sheltered' : layout === 'solid' ? 'eddy-crushed' : 'wind-stressed',
    points,
  };
}

export type SoilTextureKind = 'sandy' | 'loam' | 'clay';
export type IrrigationMethod = 'overhead' | 'bottle' | 'drip';

export interface WettingBulbState {
  soil: SoilTextureKind;
  method: IrrigationMethod;
  hours: number;
  widthCm: number;
  depthCm: number;
  centerDepthCm: number;
  evapLossPct: number;
  rootReachPct: number;
  status: 'surface-lost' | 'deep-leached' | 'root-zone-optimal';
}

export function computeWettingBulb(soil: SoilTextureKind, method: IrrigationMethod, hoursInput: number): WettingBulbState {
  const hours = Math.max(0, Math.min(24, hoursInput));
  const f = Math.pow(hours / 24, 0.58);
  const soilShape =
    soil === 'sandy'
      ? { wMax: 24, dMax: 48 }
      : soil === 'loam'
        ? { wMax: 34, dMax: 36 }
        : { wMax: 44, dMax: 24 };

  if (method === 'overhead') {
    const widthCm = Math.round(52 * Math.max(0.2, f));
    const depthCm = Math.round((soil === 'sandy' ? 16 : soil === 'loam' ? 11 : 8) * Math.max(0.15, f));
    return {
      soil,
      method,
      hours,
      widthCm,
      depthCm,
      centerDepthCm: Math.round(depthCm * 0.45),
      evapLossPct: soil === 'clay' ? 46 : 38,
      rootReachPct: Math.round(Math.min(58, (depthCm / 22) * 48)),
      status: 'surface-lost',
    };
  }

  const bottleMult = method === 'bottle' ? 1.0 : 0.88;
  const centerDepthCm = method === 'bottle' ? 16 : 6;
  const widthCm = Math.round(soilShape.wMax * bottleMult * Math.max(0.18, f));
  const depthCm = Math.round(soilShape.dMax * Math.max(0.18, f));
  const evapLossPct = method === 'bottle' ? 4 : soil === 'clay' ? 14 : 10;
  const leached = soil === 'sandy' && hours >= 14;
  const rootReachPct =
    leached
      ? Math.round(62 + (soil === 'sandy' ? 6 : 12))
      : Math.round(Math.min(96, 30 + f * (soil === 'loam' ? 66 : 58)));

  return {
    soil,
    method,
    hours,
    widthCm,
    depthCm,
    centerDepthCm,
    evapLossPct,
    rootReachPct,
    status: leached ? 'deep-leached' : 'root-zone-optimal',
  };
}

export type FrostLayout = 'unobstructed' | 'solid-dam' | 'diversion-gap';

export interface FrostDrainageState {
  layout: FrostLayout;
  hour: number; // 0..10 (20:00 -> 06:00 dawn)
  orchardTempC: number;
  valleyFloorTempC: number;
  coldPoolDepthM: number;
  orchardRisk: 'thermal-belt-safe' | 'dammed-frost-kill' | 'diverted-safe';
}

export function computeFrostDrainage(layout: FrostLayout, hourInput: number): FrostDrainageState {
  const hour = Math.max(0, Math.min(10, hourInput));
  const nightFrac = hour / 10;
  const ridgeBase = 6.5 - nightFrac * 2.8;
  const floorDrop = nightFrac * 7.5;
  const valleyFloorTempC = Number((ridgeBase - 0.8 - floorDrop + 1.8).toFixed(1));

  let orchardTempC = ridgeBase - 0.9;
  let coldPoolDepthM = nightFrac * 1.4;
  if (layout === 'solid-dam') {
    // Barrier pools cold air directly behind the orchard slope row
    orchardTempC = ridgeBase - 0.6 - nightFrac * 5.2;
    coldPoolDepthM = nightFrac * 3.1;
  } else if (layout === 'diversion-gap') {
    orchardTempC = ridgeBase - 0.7;
    coldPoolDepthM = nightFrac * 1.1;
  }

  return {
    layout,
    hour,
    orchardTempC: Number(orchardTempC.toFixed(1)),
    valleyFloorTempC,
    coldPoolDepthM: Number(coldPoolDepthM.toFixed(2)),
    orchardRisk:
      layout === 'solid-dam'
        ? orchardTempC <= 0.5
          ? 'dammed-frost-kill'
          : 'thermal-belt-safe'
        : layout === 'diversion-gap'
          ? 'diverted-safe'
          : 'thermal-belt-safe',
  };
}

export type WormFeedProfile = 'balanced-scraps' | 'citrus-onion' | 'meat-dairy';

export interface WormFarmState {
  moisturePct: number;
  tempC: number;
  feed: WormFeedProfile;
  wormHealth: 'thriving' | 'stressed' | 'critical';
  scrapKgPerWeek: number;
  castingsKgPerMonth: number;
  teaQuality: 'sweet-aerobic' | 'acidic-avoid' | 'septic-compost-only';
  migrationUpPct: number;
}

export function computeWormFarmState(moistureInput: number, tempInput: number, feed: WormFeedProfile): WormFarmState {
  const moisturePct = Math.max(40, Math.min(92, Math.round(moistureInput)));
  const tempC = Math.max(6, Math.min(36, Math.round(tempInput)));

  const moistOk = moisturePct >= 62 && moisturePct <= 82;
  const tempOk = tempC >= 14 && tempC <= 26;
  const extremeHeatOrWet = tempC >= 30 || moisturePct >= 86;

  let wormHealth: WormFarmState['wormHealth'] = 'thriving';
  if (extremeHeatOrWet || feed === 'meat-dairy' || tempC <= 8 || moisturePct <= 46) {
    wormHealth = 'critical';
  } else if (!moistOk || !tempOk || feed === 'citrus-onion') {
    wormHealth = 'stressed';
  }

  const tempFactor = tempC >= 15 && tempC <= 25 ? 1.0 : Math.max(0.15, 1 - Math.abs(tempC - 20) * 0.06);
  const moistFactor = moistOk ? 1.0 : Math.max(0.2, 1 - Math.abs(moisturePct - 72) * 0.035);
  const feedFactor = feed === 'balanced-scraps' ? 1.0 : feed === 'citrus-onion' ? 0.52 : 0.25;

  const scrapKgPerWeek = Number((3.5 * tempFactor * moistFactor * feedFactor).toFixed(1));
  const castingsKgPerMonth = Number((scrapKgPerWeek * 4.2 * 0.42).toFixed(1));
  const migrationUpPct = wormHealth === 'thriving' ? 92 : wormHealth === 'stressed' ? 54 : 18;
  const teaQuality: WormFarmState['teaQuality'] =
    moisturePct >= 85 || feed === 'meat-dairy'
      ? 'septic-compost-only'
      : feed === 'citrus-onion'
        ? 'acidic-avoid'
        : 'sweet-aerobic';

  return {
    moisturePct,
    tempC,
    feed,
    wormHealth,
    scrapKgPerWeek,
    castingsKgPerMonth,
    teaQuality,
    migrationUpPct,
  };
}

export type BasinSystemType = 'open-pond' | 'sand-dam';

export interface SandDamSpillwayState {
  system: BasinSystemType;
  dryMonths: number;
  catchmentHa: number;
  spillwayWidthM: number;
  grossCapacityKL: number;
  evapLostKL: number;
  usableLeftKL: number;
  retentionPct: number;
  peakRunoffM3s: number;
  spillwayCapacityM3s: number;
  overflowRisk: 'safe-sheet' | 'wall-scour-risk';
  months: { month: number; openPct: number; sandDamPct: number }[];
}

export function computeSandDamSpillway(
  system: BasinSystemType,
  dryMonthsInput: number,
  catchmentHaInput: number,
  spillwayWidthInput: number,
): SandDamSpillwayState {
  const dryMonths = Math.max(0, Math.min(8, Math.round(dryMonthsInput)));
  const catchmentHa = Math.max(1, Math.min(20, catchmentHaInput));
  const spillwayWidthM = Math.max(1, Math.min(12, spillwayWidthInput));

  // Reference 120 kL pond vs 120 kL net pore volume behind coarse sand dam
  const grossCapacityKL = 120;
  const months: { month: number; openPct: number; sandDamPct: number }[] = [];
  for (let m = 0; m <= 8; m++) {
    // Open surface pond loses ~180 mm/month in hot dryland over 100 m² = ~18 kL/mo evap + seepage (~11% per mo)
    const openPct = Math.max(0, Math.round(100 - m * 12.2));
    // Sand dam holds pore water shielded below 35 cm sand: loses only ~2.6%/mo
    const sandDamPct = Math.max(40, Math.round(100 - m * 2.5));
    months.push({ month: m, openPct, sandDamPct });
  }

  const cur = months[dryMonths];
  const retentionPct = system === 'open-pond' ? cur.openPct : cur.sandDamPct;
  const usableLeftKL = Math.round((grossCapacityKL * retentionPct) / 100);
  const evapLostKL = grossCapacityKL - usableLeftKL;

  // Rational-method storm peak for 50 mm/hr storm, runoff C=0.25 -> ~0.35 m³/s per ha
  const peakRunoffM3s = Number((catchmentHa * 0.34).toFixed(2));
  // Broad-crested vegetated spillway at safe 0.35 m flow depth: q ≈ 1.7 * W * h^1.5 ≈ 0.35 * W m³/s
  const spillwayCapacityM3s = Number((spillwayWidthM * 0.36).toFixed(2));

  return {
    system,
    dryMonths,
    catchmentHa,
    spillwayWidthM,
    grossCapacityKL,
    evapLostKL,
    usableLeftKL,
    retentionPct,
    peakRunoffM3s,
    spillwayCapacityM3s,
    overflowRisk: spillwayCapacityM3s >= peakRunoffM3s ? 'safe-sheet' : 'wall-scour-risk',
    months,
  };
}

export interface SuccessionRelayWeek {
  week: number;
  harvestKg: number;
  activeBeds: number;
  meetsTarget: boolean;
}

export interface SuccessionRelayState {
  staggerDays: number; // 0, 7, 14, 21
  targetKgPerWeek: number;
  steadyWeeks: number;
  peakGlutKg: number;
  zeroGapWeeks: number;
  totalHarvestedKg: number;
  verdict: 'glut-then-empty' | 'tight-overlap' | 'continuous-supply' | 'too-wide-gap';
  bedWindows: { bed: string; sowDay: number; harvestStartWeek: number; harvestEndWeek: number }[];
  weeks: SuccessionRelayWeek[];
}

export function computeSuccessionRelay(staggerDaysInput: number, targetKgPerWeek = 8): SuccessionRelayState {
  const staggerDays = Math.max(0, Math.min(28, Math.round(staggerDaysInput)));
  const maturityDays = 42; // ~6 weeks head lettuce
  const harvestWindowDays = 14; // 2 weeks harvestable per bed (16 kg total => 8 kg/week)
  const beds = ['Bed A1', 'Bed A2', 'Bed A3', 'Bed A4'];

  const bedWindows = beds.map((bed, idx) => {
    const sowDay = idx * staggerDays;
    const hStart = sowDay + maturityDays;
    const hEnd = hStart + harvestWindowDays;
    return {
      bed,
      sowDay,
      harvestStartWeek: Number((hStart / 7).toFixed(1)),
      harvestEndWeek: Number((hEnd / 7).toFixed(1)),
    };
  });

  const weeks: SuccessionRelayWeek[] = [];
  for (let w = 1; w <= 16; w++) {
    const w0 = (w - 1) * 7;
    const w1 = w * 7;
    let harvestKg = 0;
    let activeBeds = 0;
    for (let idx = 0; idx < 4; idx++) {
      const h0 = idx * staggerDays + maturityDays;
      const h1 = h0 + harvestWindowDays;
      const overlapDays = Math.max(0, Math.min(w1, h1) - Math.max(w0, h0));
      if (overlapDays > 0) {
        activeBeds++;
        harvestKg += (overlapDays / 7) * 8;
      }
    }
    const rounded = Number(harvestKg.toFixed(1));
    weeks.push({ week: w, harvestKg: rounded, activeBeds, meetsTarget: rounded >= targetKgPerWeek });
  }

  const harvestWeeks = weeks.slice(5); // after initial 5-week grow-out from Day 1
  const steadyWeeks = harvestWeeks.filter((w) => w.meetsTarget).length;
  const zeroGapWeeks = weeks.filter((w) => w.week >= 7 && w.week <= 12 && w.harvestKg === 0).length;
  const peakGlutKg = Math.max(...weeks.map((w) => w.harvestKg));
  const totalHarvestedKg = Number(weeks.reduce((s, w) => s + w.harvestKg, 0).toFixed(1));

  const verdict: SuccessionRelayState['verdict'] =
    staggerDays === 0
      ? 'glut-then-empty'
      : staggerDays < 10
        ? 'tight-overlap'
        : staggerDays <= 16
          ? 'continuous-supply'
          : 'too-wide-gap';

  return {
    staggerDays,
    targetKgPerWeek,
    steadyWeeks,
    peakGlutKg,
    zeroGapWeeks,
    totalHarvestedKg,
    verdict,
    bedWindows,
    weeks,
  };
}

export type PaperScaleRatio = 50 | 100 | 200;

export interface ScaleHexPackingState {
  scaleRatio: PaperScaleRatio;
  bedLengthM: number;
  bedWidthM: number;
  pathWidthM: number;
  spacingCm: number;
  paperBedLenMm: number;
  paperBedWidMm: number;
  paperPathWidMm: number;
  squareCount: number;
  hexCount: number;
  gainPct: number;
  squarePositions: { xCm: number; yCm: number }[];
  hexPositions: { xCm: number; yCm: number }[];
}

export function computeScaleHexPacking(
  scaleRatio: PaperScaleRatio,
  bedLengthMInput: number,
  spacingCmInput: number,
): ScaleHexPackingState {
  const bedLengthM = Math.max(2.4, Math.min(6.0, Number(bedLengthMInput.toFixed(1))));
  const bedWidthM = 1.2;
  const pathWidthM = 0.45;
  const spacingCm = Math.max(15, Math.min(45, Math.round(spacingCmInput)));

  const paperBedLenMm = Number(((bedLengthM * 1000) / scaleRatio).toFixed(1));
  const paperBedWidMm = Number(((bedWidthM * 1000) / scaleRatio).toFixed(1));
  const paperPathWidMm = Number(((pathWidthM * 1000) / scaleRatio).toFixed(1));

  const lenCm = bedLengthM * 100;
  const widCm = bedWidthM * 100;
  const margin = Math.min(8, spacingCm * 0.22);

  const squarePositions: { xCm: number; yCm: number }[] = [];
  for (let y = margin; y <= widCm - margin + 0.01; y += spacingCm) {
    for (let x = margin; x <= lenCm - margin + 0.01; x += spacingCm) {
      squarePositions.push({ xCm: Math.round(x), yCm: Math.round(y) });
    }
  }

  const hexRowDy = spacingCm * Math.sin(Math.PI / 3); // 0.866 * s
  const hexPositions: { xCm: number; yCm: number }[] = [];
  let rowIdx = 0;
  for (let y = margin; y <= widCm - margin + 0.01; y += hexRowDy) {
    const offset = rowIdx % 2 === 1 ? spacingCm * 0.5 : 0;
    for (let x = margin + offset; x <= lenCm - margin + 0.01; x += spacingCm) {
      hexPositions.push({ xCm: Math.round(x), yCm: Math.round(y) });
    }
    rowIdx++;
  }

  const squareCount = squarePositions.length;
  const hexCount = hexPositions.length;
  const gainPct = squareCount > 0 ? Number((((hexCount - squareCount) / squareCount) * 100).toFixed(1)) : 0;

  return {
    scaleRatio,
    bedLengthM,
    bedWidthM,
    pathWidthM,
    spacingCm,
    paperBedLenMm,
    paperBedWidMm,
    paperPathWidMm,
    squareCount,
    hexCount,
    gainPct,
    squarePositions,
    hexPositions,
  };
}

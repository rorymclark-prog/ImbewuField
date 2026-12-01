// Pure agronomic, ecological, appropriate-technology, and classroom cash-flow models for Wave 5.
// Zero DOM, zero storage, zero network calls — deterministic functions verified in tests/education-labs.test.ts.

// ── 5A: Permaculture Zones (0–5) Footsteps & Yearly Energy Simulator ────────────────────────────

export type ZoneLayoutPreset = 'smart-zones' | 'scattered' | 'herbs-far';

export interface ZoneElement {
  id: 'herbs' | 'hens' | 'staples' | 'woodlot';
  label: string;
  visitsPerWeek: number;
  zone: 1 | 2 | 3 | 4;
}

export interface ZoneEnergyState {
  preset: ZoneLayoutPreset;
  elements: ZoneElement[];
  distanceByZoneM: Record<1 | 2 | 3 | 4, number>;
  yearlyKm: number;
  smartYearlyKm: number;
  extraKmSaved: number;
  savedPct: number;
  hoursWalkingPerYear: number;
  verdict: 'efficient' | 'moderate' | 'exhausting';
}

const ZONE_DIST_M: Record<1 | 2 | 3 | 4, number> = {
  1: 8,   // right outside kitchen door (6–12 m)
  2: 26,  // orchard & poultry ring (20–35 m)
  3: 68,  // main rainfed crop block (55–85 m)
  4: 135, // semi-managed woodlot & winter browse (110–160 m)
};

export function presetZones(preset: ZoneLayoutPreset): Record<ZoneElement['id'], 1 | 2 | 3 | 4> {
  if (preset === 'smart-zones') {
    return { herbs: 1, hens: 2, staples: 3, woodlot: 4 };
  }
  if (preset === 'herbs-far') {
    return { herbs: 3, hens: 2, staples: 1, woodlot: 4 };
  }
  return { herbs: 3, hens: 4, staples: 2, woodlot: 1 };
}

export function computeZoneEnergy(
  zones: Record<ZoneElement['id'], 1 | 2 | 3 | 4>,
  preset: ZoneLayoutPreset = 'smart-zones',
): ZoneEnergyState {
  const specs: Array<{ id: ZoneElement['id']; label: string; visitsPerWeek: number }> = [
    { id: 'herbs', label: 'Daily herbs, morogo & seedling nursery', visitsPerWeek: 18 },
    { id: 'hens', label: 'Laying hens, compost heap & fruit trees', visitsPerWeek: 11 },
    { id: 'staples', label: 'Rainfed dry maize, pumpkins & beans', visitsPerWeek: 3 },
    { id: 'woodlot', label: 'Coppice firewood & thorns', visitsPerWeek: 1 },
  ];

  const calcYearlyKm = (map: Record<ZoneElement['id'], 1 | 2 | 3 | 4>) => {
    let metresPerWeek = 0;
    for (const s of specs) {
      // Round-trip = 2 × one-way distance
      metresPerWeek += s.visitsPerWeek * 2 * ZONE_DIST_M[map[s.id]];
    }
    return Math.round(((metresPerWeek * 52) / 1000) * 10) / 10;
  };

  const elements: ZoneElement[] = specs.map((s) => ({
    ...s,
    zone: zones[s.id],
  }));

  const yearlyKm = calcYearlyKm(zones);
  const smartYearlyKm = calcYearlyKm(presetZones('smart-zones'));
  const scatteredKm = calcYearlyKm(presetZones('scattered'));
  const extraKmSaved = Math.max(0, Math.round((scatteredKm - yearlyKm) * 10) / 10);
  const savedPct = scatteredKm > 0 ? Math.max(0, Math.round(((scatteredKm - yearlyKm) / scatteredKm) * 100)) : 0;
  // Carrying water/tools slows homestead walking speed to ~3.4 km/h
  const hoursWalkingPerYear = Math.round((yearlyKm / 3.4) * 10) / 10;

  const verdict: ZoneEnergyState['verdict'] =
    yearlyKm <= smartYearlyKm * 1.15 ? 'efficient' : yearlyKm <= smartYearlyKm * 1.85 ? 'moderate' : 'exhausting';

  return {
    preset,
    elements,
    distanceByZoneM: ZONE_DIST_M,
    yearlyKm,
    smartYearlyKm,
    extraKmSaved,
    savedPct,
    hoursWalkingPerYear,
    verdict,
  };
}

// ── 5B: Southern Hemisphere Sector Lab (Sun Arc, Windbreak Permeability & Frost Drainage) ───────

export type SeasonSolstice = 'summer' | 'winter';
export type WindbreakKind = 'none' | 'solid-wall' | 'permeable-trees';

export interface SectorLabState {
  season: SeasonSolstice;
  windbreak: WindbreakKind;
  frostDiversion: boolean;
  noonSunDeg: number;
  northShadowRatio: number;
  leeWindSpeedPct: number;
  turbulenceEddy: boolean;
  shelteredLengthH: number;
  valleyMinTempC: number;
  midSlopeMinTempC: number;
  subtropicalSafe: boolean;
}

export function computeSectorState(
  season: SeasonSolstice,
  windbreak: WindbreakKind,
  frostDiversion: boolean,
): SectorLabState {
  // At 28° S (KZN / Free State / Mpumalanga transition):
  // Summer solstice noon sun = 90 - 28 + 23.4 ≈ 85°; Winter solstice noon sun = 90 - 28 - 23.4 ≈ 38.6° (to true North!).
  const noonSunDeg = season === 'summer' ? 85 : 39;
  const northShadowRatio = Math.round((1 / Math.tan((noonSunDeg * Math.PI) / 180)) * 100) / 100;

  // Windbreak aerodynamics: 40–50% porous living belt slows wind to ~32% for 12× tree height without violent eddy;
  // a solid wall drops wind right behind it then pulls a destructive downdraft eddy at 3–5× height.
  const leeWindSpeedPct = windbreak === 'permeable-trees' ? 32 : windbreak === 'solid-wall' ? 78 : 100;
  const turbulenceEddy = windbreak === 'solid-wall';
  const shelteredLengthH = windbreak === 'permeable-trees' ? 12 : windbreak === 'solid-wall' ? 3 : 0;

  // Katabatic cold air pools in the valley bottom on clear winter nights (-1.5 °C) while the mid-slope thermal belt stays +4.5 °C;
  // an angled diversion hedge/swale above the mid-slope orchard drains cold air around tender trees (+3.2 °C vs +0.4 °C).
  const valleyMinTempC = season === 'winter' ? -1.5 : 15.5;
  const midSlopeMinTempC = season === 'winter' ? (frostDiversion ? 5.2 : 1.4) : 18.2;
  const subtropicalSafe = midSlopeMinTempC >= 3.5 && !turbulenceEddy && leeWindSpeedPct <= 50;

  return {
    season,
    windbreak,
    frostDiversion,
    noonSunDeg,
    northShadowRatio,
    leeWindSpeedPct,
    turbulenceEddy,
    shelteredLengthH,
    valleyMinTempC,
    midSlopeMinTempC,
    subtropicalSafe,
  };
}

// ── 5C: Seven-Layer Subtropical Food Forest Succession (Year 1 → Year 15) ───────────────────────

export interface FoodForestState {
  year: number;
  coppiceNurses: boolean;
  canopyHeightM: number;
  pioneerNurseHeightM: number;
  shrubCoverPct: number;
  groundCoverPct: number;
  humusDepthCm: number;
  lightToUnderstoreyPct: number;
  annualYieldMix: { annualsPct: number; pioneersPct: number; perennialFruitPct: number };
  activeLayersCount: number;
}

export function computeFoodForestState(yearInput: number, coppiceNurses: boolean): FoodForestState {
  const year = Math.max(1, Math.min(15, Math.round(yearInput)));
  // Long-lived fruit/nut canopy (mango, avocado, marula, macadamia) grows steadily over 15 years
  const canopyHeightM = Math.round((0.8 + 7.4 * (1 - Math.exp(-year / 6.2))) * 10) / 10;

  // Fast nitrogen-fixing nurse trees (pigeon pea, sesbania, moringa) surge in Years 1–3;
  // if coppiced (chop-and-drop) from Year 3 onward, they stay pruned at ~2.2 m, feeding mulch & letting young fruit trees breathe!
  const rawNurse = 0.9 + 3.4 * (1 - Math.exp(-year / 1.6));
  const pioneerNurseHeightM =
    coppiceNurses && year >= 3 ? Math.round((2.1 + 0.35 * Math.sin(year)) * 10) / 10 : Math.round(Math.min(4.2, rawNurse) * 10) / 10;

  const shrubCoverPct = Math.round(18 + 56 * (1 - Math.exp(-year / 4.2)));
  const groundCoverPct = Math.round(45 + 44 * (1 - Math.exp(-year / 2.5)));

  // Chop-and-drop leaf litter builds dark sponge humus much faster
  const humusBase = 1.2 + year * (coppiceNurses ? 0.62 : 0.34);
  const humusDepthCm = Math.round(Math.min(11.5, humusBase) * 10) / 10;

  const nurseShade = coppiceNurses && year >= 3 ? 16 : Math.min(44, pioneerNurseHeightM * 10);
  const canopyShade = Math.min(54, canopyHeightM * 6.4);
  const lightToUnderstoreyPct = Math.max(22, Math.round(100 - ( canopyShade + nurseShade * 0.65 )));

  const perennialFruitPct = year < 3 ? 8 : Math.min(72, Math.round(10 + (year - 2) * 5.2 * (coppiceNurses ? 1.08 : 0.85)));
  const pioneersPct = Math.min(100 - perennialFruitPct - 10, year <= 4 ? 46 : Math.max(14, 48 - year * 2.4));
  const annualsPct = Math.max(10, 100 - perennialFruitPct - Math.round(pioneersPct));

  const activeLayersCount = year === 1 ? 4 : year <= 3 ? 6 : 7;

  return {
    year,
    coppiceNurses,
    canopyHeightM,
    pioneerNurseHeightM,
    shrubCoverPct,
    groundCoverPct,
    humusDepthCm,
    lightToUnderstoreyPct,
    annualYieldMix: {
      annualsPct,
      pioneersPct: Math.round(pioneersPct),
      perennialFruitPct,
    },
    activeLayersCount,
  };
}

// ── 5D: Rotational Chicken Tractor & 4-Paddock Fertility Loop ───────────────────────────────────

export type PoultryGrazingMode = 'rotational-tractor' | 'continuous-run';

export interface PaddockState {
  index: number;
  label: string;
  hensPresent: boolean;
  groundCoverPct: number;
  fertilityScore: number;
  pestLoadPct: number;
}

export interface ChickenTractorState {
  mode: PoultryGrazingMode;
  week: number;
  activePaddock: number;
  paddocks: PaddockState[];
  soilCompactionRisk: 'low' | 'severe';
  parasiteCycleBroken: boolean;
  feedSavedPct: number;
}

export function computeChickenTractorState(mode: PoultryGrazingMode, weekInput: number): ChickenTractorState {
  const week = Math.max(1, Math.min(8, Math.round(weekInput)));
  const activePaddock = mode === 'rotational-tractor' ? (week - 1) % 4 : 0;

  const paddocks: PaddockState[] = [0, 1, 2, 3].map((idx) => {
    if (mode === 'continuous-run') {
      if (idx === 0) {
        // Hens locked in Paddock 1 every week: grass stripped to bare dust, manure burns & leaches, pests/coccidia spike in run
        const cover = Math.max(6, 72 - week * 11);
        return {
          index: idx,
          label: `Bed ${idx + 1}`,
          hensPresent: true,
          groundCoverPct: cover,
          fertilityScore: 34, // excess raw ammonia & runoff
          pestLoadPct: Math.min(88, 24 + week * 8),
        };
      }
      // Beds 2–4 never receive weed clearing, insect foraging or manure
      return {
        index: idx,
        label: `Bed ${idx + 1}`,
        hensPresent: false,
        groundCoverPct: 62,
        fertilityScore: 38,
        pestLoadPct: 58, // cutworms & weed seedbank unchecked
      };
    }

    // Rotational 1-week tractor move, 3-week (21-day) rest & regrowth
    const weeksSinceHens = (week - 1 - idx + 8) % 4;
    const hensPresent = weeksSinceHens === 0;
    const groundCoverPct = hensPresent ? 46 : weeksSinceHens === 1 ? 68 : weeksSinceHens === 2 ? 84 : 92;
    const fertilityScore = Math.min(94, 58 + (week >= idx + 1 ? 28 : 8) + weeksSinceHens * 2);
    const pestLoadPct = hensPresent ? 14 : 18 + weeksSinceHens * 4;

    return {
      index: idx,
      label: `Bed ${idx + 1}`,
      hensPresent,
      groundCoverPct,
      fertilityScore,
      pestLoadPct,
    };
  });

  return {
    mode,
    week,
    activePaddock,
    paddocks,
    soilCompactionRisk: mode === 'rotational-tractor' ? 'low' : 'severe',
    parasiteCycleBroken: mode === 'rotational-tractor',
    feedSavedPct: mode === 'rotational-tractor' ? 32 : 8,
  };
}

// ── 5E: Four-Family Crop Rotation & Predator-Refuge Pest Balance (IPM) ──────────────────────────

export type PestControlChoice = 'predator-flowers' | 'broad-poison' | 'no-refuge';

export interface RotationIpmState {
  season: number; // 1..4
  rotateFamilies: boolean;
  pestChoice: PestControlChoice;
  beds: Array<{ bed: number; family: string; cropExample: string; soilN: number }>;
  aphidCurve: number[];    // weeks 0..10
  predatorCurve: number[]; // weeks 0..10 (ladybirds, hoverflies, parasitic wasps)
  peakAphids: number;
  economicThreshold: number;
  secondaryOutbreak: boolean;
  soilDiseaseRisk: 'low' | 'high';
}

const ROTATION_FAMILIES = [
  { family: 'Legumes (N-givers)', cropExample: 'Sugar beans & cowpeas', deltaN: +24 },
  { family: 'Brassicas (heavy leaf)', cropExample: 'Cabbage, kale & spinach', deltaN: -18 },
  { family: 'Fruiting (Solanaceae)', cropExample: 'Tomatoes & green peppers', deltaN: -12 },
  { family: 'Roots & Alliums (light)', cropExample: 'Onions, carrots & beetroot', deltaN: -4 },
];

export function computeRotationIpmState(
  seasonInput: number,
  rotateFamilies: boolean,
  pestChoice: PestControlChoice,
): RotationIpmState {
  const season = Math.max(1, Math.min(4, Math.round(seasonInput)));
  const beds = [0, 1, 2, 3].map((b) => {
    const famIdx = rotateFamilies ? (b + season - 1) % 4 : b === 0 ? 1 : b; // Bed 1 stuck in Brassicas when unrotated
    const fam = ROTATION_FAMILIES[famIdx];
    const baseN = rotateFamilies ? 74 + (fam.deltaN > 0 ? 14 : fam.deltaN * 0.4) : b === 0 ? Math.max(24, 72 - season * 13) : 64;
    return {
      bed: b + 1,
      family: fam.family,
      cropExample: fam.cropExample,
      soilN: Math.round(baseN),
    };
  });

  const economicThreshold = 55;
  const aphidCurve: number[] = [];
  const predatorCurve: number[] = [];
  const monocropBoost = rotateFamilies ? 1.0 : 1.32;

  for (let w = 0; w <= 10; w++) {
    if (pestChoice === 'predator-flowers') {
      // Flowering carrot/fennel/basil border keeps resident hoverflies & ladybirds in the bed early
      const pred = Math.round(18 + 28 * (1 - Math.exp(-w / 2.6)));
      const aph = Math.round(Math.max(8, (12 + 29 * Math.sin(Math.min(Math.PI * 0.88, w * 0.34))) * monocropBoost * 0.82));
      aphidCurve.push(aph);
      predatorCurve.push(pred);
    } else if (pestChoice === 'broad-poison') {
      // Spray at week 3 knocks down aphids AND wipes out ladybirds/wasps; surviving aphids rebound without predators!
      const aph =
        w < 3
          ? Math.round((14 + w * 14) * monocropBoost)
          : w === 3
            ? 9
            : Math.round(Math.min(98, (9 + Math.pow(w - 3, 1.85) * 7.8) * monocropBoost));
      const pred = w < 3 ? 12 + w * 4 : Math.max(2, w - 5);
      aphidCurve.push(aph);
      predatorCurve.push(pred);
    } else {
      // No poison, but bare monocrop edges mean predators arrive late
      const aph = Math.round(Math.min(92, (14 + 56 * Math.sin(Math.min(Math.PI * 0.78, w * 0.24))) * monocropBoost));
      const pred = Math.round(w < 4 ? 5 + w * 2 : 13 + (w - 4) * 4.5);
      aphidCurve.push(aph);
      predatorCurve.push(pred);
    }
  }

  const peakAphids = Math.max(...aphidCurve);
  return {
    season,
    rotateFamilies,
    pestChoice,
    beds,
    aphidCurve,
    predatorCurve,
    peakAphids,
    economicThreshold,
    secondaryOutbreak: pestChoice === 'broad-poison' && peakAphids > economicThreshold,
    soilDiseaseRisk: rotateFamilies ? 'low' : 'high',
  };
}

// ── 5F: Zone 0 Appropriate Technology: Rocket Stove & Wonder-Bag Slow Cook ──────────────────────

export type StoveMethod = 'three-stone' | 'rocket-only' | 'rocket-wonderbag';

export interface Zone0EnergyState {
  method: StoveMethod;
  hoursCooked: number; // 0.5..4.0 hours for dry samp & beans
  woodKgPerMeal: number;
  woodSavedPct: number;
  smokeIndexPct: number;
  activeFireMinutes: number;
  potTempCurveC: number[]; // every 15 mins from 0..240 min (17 samples)
  finalPotTempC: number;
  safeSimmerMaintained: boolean;
}

export function computeZone0EnergyState(method: StoveMethod, hoursInput: number): Zone0EnergyState {
  const hoursCooked = Math.max(1, Math.min(4, Math.round(hoursInput * 2) / 2));
  // Open 3-stone fire burns ~3.6 kg dry wood for a 3-hour pot of samp & beans (efficiency ~12%);
  // insulated L-tube rocket stove cuts fuel by ~48%; rocket stove (25 min boil) + Wonder Bag (insulated retention) cuts wood by ~72%!
  const baseThreeStoneKg = 1.25 * hoursCooked;
  const woodKgPerMeal =
    method === 'three-stone'
      ? Math.round(baseThreeStoneKg * 100) / 100
      : method === 'rocket-only'
        ? Math.round(baseThreeStoneKg * 0.52 * 100) / 100
        : Math.round((0.68 + hoursCooked * 0.08) * 100) / 100;

  const woodSavedPct = Math.max(0, Math.round(((baseThreeStoneKg - woodKgPerMeal) / baseThreeStoneKg) * 100));
  const smokeIndexPct = method === 'three-stone' ? 100 : method === 'rocket-only' ? 32 : 18;
  const activeFireMinutes = method === 'rocket-wonderbag' ? 25 : Math.round(hoursCooked * 60);

  // Pot temperature curve from 0 to 240 min every 15 min:
  // Safe slow-cooking protein/starch gelatinisation continues above 82 °C.
  const potTempCurveC: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const mins = i * 15;
    if (mins === 0) {
      potTempCurveC.push(22);
    } else if (mins === 15) {
      potTempCurveC.push(method === 'three-stone' ? 86 : 98);
    } else if (method === 'rocket-wonderbag') {
      // Boiled hard to 99 °C at 25 min, then sealed lid-on inside insulated cushion bag (~3.2 °C/hr cooling)
      const afterBagHrs = Math.max(0, (mins - 25) / 60);
      potTempCurveC.push(Math.round((98.5 - afterBagHrs * 3.1) * 10) / 10);
    } else {
      potTempCurveC.push(method === 'three-stone' ? 96 : 98);
    }
  }

  const sampleIdx = Math.min(16, Math.round((hoursCooked * 60) / 15));
  const finalPotTempC = potTempCurveC[sampleIdx];

  return {
    method,
    hoursCooked,
    woodKgPerMeal,
    woodSavedPct,
    smokeIndexPct,
    activeFireMinutes,
    potTempCurveC,
    finalPotTempC,
    safeSimmerMaintained: finalPotTempC >= 82,
  };
}

// ── 5G: Farm Finance Classroom Cash-Flow Cushion & Hungry-Gap Model (/student/finance) ──────────

export type CropMixPlan = 'long-crop-only' | 'quick-leafy-relay';

export interface FinanceCashflowState {
  openingCushionR: number;
  mix: CropMixPlan;
  separateHouseholdCash: boolean;
  weeklyBalanceR: number[]; // weeks 0..16 (17 points)
  lowestBalanceR: number;
  lowestWeek: number;
  endingBalanceR: number;
  shortfallWeeks: number;
  firstIncomeWeek: number;
}

export function computeFinanceCashflow(
  openingCushionInput: number,
  mix: CropMixPlan,
  separateHouseholdCash: boolean,
): FinanceCashflowState {
  const openingCushionR = Math.max(0, Math.min(1500, Math.round(openingCushionInput / 50) * 50));
  const weeklyBalanceR: number[] = [openingCushionR];
  let bal = openingCushionR;
  let lowestBalanceR = bal;
  let lowestWeek = 0;
  let shortfallWeeks = 0;

  for (let w = 1; w <= 16; w++) {
    // Classroom invented inputs: compost/seedlings in W1 (-R420), mulch/twine in W3 (-R160), transport/packaging in harvest weeks
    let out = 0;
    if (w === 1) out += 420;
    if (w === 3) out += 160;
    if (w === 6) out += 90;
    if (w === 10) out += 90;
    if (!separateHouseholdCash && w <= 8 && w % 2 === 0) {
      // Unrecorded household drawings from farm tin during early weeks (-R110 every fortnight)
      out += 110;
    }

    let income = 0;
    if (mix === 'quick-leafy-relay') {
      // Radish/baby morogo/spinach bunches bring steady cash from Week 5 onward, plus main cabbage/beans in Weeks 13–16
      if (w >= 5 && w <= 12) income += 165;
      if (w >= 13) income += 340;
    } else {
      // Single main harvest waits until Weeks 13–16
      if (w >= 13) income += 580;
    }

    bal += income - out;
    weeklyBalanceR.push(bal);
    if (bal < lowestBalanceR) {
      lowestBalanceR = bal;
      lowestWeek = w;
    }
    if (bal < 0) shortfallWeeks += 1;
  }

  return {
    openingCushionR,
    mix,
    separateHouseholdCash,
    weeklyBalanceR,
    lowestBalanceR,
    lowestWeek,
    endingBalanceR: bal,
    shortfallWeeks,
    firstIncomeWeek: mix === 'quick-leafy-relay' ? 5 : 13,
  };
}

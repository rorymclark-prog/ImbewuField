// Pure agronomic, ecological, seed-sovereignty, and cooperative-market models for Wave 6.
// Zero DOM, zero storage, zero network calls — deterministic functions verified in tests/education-labs.test.ts.

// ── 6A: Soil Jar Settling, Wet Ribbon & Water-Holding Texture Lab ───────────────────────────────

export type JarElapsedStage = 'shaken' | '1min' | '2hr' | '24hr';
export type SoilTextureClass = 'sandy' | 'sandy-loam' | 'loam' | 'clay-loam' | 'heavy-clay';

export interface SoilJarState {
  sandPct: number;
  siltPct: number;
  clayPct: number;
  humusFloat: boolean;
  elapsedStage: JarElapsedStage;
  textureClass: SoilTextureClass;
  textureLabel: string;
  sandVisiblePct: number;
  siltVisiblePct: number;
  clayVisiblePct: number;
  turbidityOpacity: number;
  ribbonLengthCm: number;
  availableWaterMmPerM: number;
  infiltrationMmPerHr: number;
}

export function computeSoilJarState(
  sandInput: number,
  siltInput: number,
  humusFloat: boolean,
  elapsedStage: JarElapsedStage,
): SoilJarState {
  const sandRaw = Math.max(10, Math.min(85, Math.round(sandInput)));
  const siltRaw = Math.max(5, Math.min(75, Math.round(siltInput)));
  // Guarantee clayPct >= 5 and sand + silt + clay === 100
  let sandPct = sandRaw;
  let siltPct = siltRaw;
  if (sandPct + siltPct > 95) {
    const excess = sandPct + siltPct - 95;
    const takeSilt = Math.min(siltPct - 5, excess);
    siltPct -= takeSilt;
    sandPct -= excess - takeSilt;
  }
  const clayPct = 100 - sandPct - siltPct;

  let textureClass: SoilTextureClass = 'loam';
  let textureLabel = 'Loam (balanced)';
  if (clayPct >= 40) {
    textureClass = 'heavy-clay';
    textureLabel = 'Clay (heavy & tight)';
  } else if (clayPct >= 27 && sandPct <= 45) {
    textureClass = 'clay-loam';
    textureLabel = 'Clay loam';
  } else if (sandPct >= 70 && clayPct < 15) {
    textureClass = 'sandy';
    textureLabel = 'Sand / loamy sand';
  } else if (sandPct >= 52 && clayPct < 22) {
    textureClass = 'sandy-loam';
    textureLabel = 'Sandy loam';
  }

  // Settling fractions:
  // 'shaken': everything in suspension;
  // '1min': sand settled to bottom;
  // '2hr': sand + silt settled;
  // '24hr': clay settled + clear water above (dark humus flakes floating at meniscus if present).
  const sandSettledFrac = elapsedStage === 'shaken' ? 0 : 1;
  const siltSettledFrac = elapsedStage === '2hr' || elapsedStage === '24hr' ? 1 : 0;
  const claySettledFrac = elapsedStage === '24hr' ? 1 : 0;

  const sandVisiblePct = Math.round(sandPct * sandSettledFrac);
  const siltVisiblePct = Math.round(siltPct * siltSettledFrac);
  const clayVisiblePct = Math.round(clayPct * claySettledFrac);

  const turbidityOpacity =
    elapsedStage === 'shaken'
      ? 0.92
      : elapsedStage === '1min'
        ? 0.65
        : elapsedStage === '2hr'
          ? 0.34
          : 0.08;

  // Wet ribbon feel test length (cm): crumbles <2 cm on sand, 2.5-4.5 cm bends cleanly on loam, >5 cm ring on clay
  const ribbonLengthCm =
    Math.round(Math.max(0.5, Math.min(7.5, clayPct * 0.115 + siltPct * 0.025 + (humusFloat ? 0.2 : 0))) * 10) / 10;

  // Plant-available water holding capacity (mm/m), peaking around silt/loam + boosted by organic matter
  const baseWater = 55 + siltPct * 1.15 + clayPct * 0.85 - Math.max(0, clayPct - 42) * 0.5;
  const availableWaterMmPerM = Math.round(Math.max(55, Math.min(205, baseWater + (humusFloat ? 24 : 0))));

  // Infiltration rate (mm/hr) drops steeply with high clay unless aggregated by organic matter
  const baseInf = 8 + Math.pow(sandPct / 100, 1.8) * 95 + (humusFloat ? 14 : 0) - clayPct * 0.14;
  const infiltrationMmPerHr = Math.round(Math.max(3, baseInf));

  return {
    sandPct,
    siltPct,
    clayPct,
    humusFloat,
    elapsedStage,
    textureClass,
    textureLabel,
    sandVisiblePct,
    siltVisiblePct,
    clayVisiblePct,
    turbidityOpacity,
    ribbonLengthCm,
    availableWaterMmPerM,
    infiltrationMmPerHr,
  };
}

// ── 6B: Greywater Mulch Basin & Detergent Safety Lab ─────────────────────────────────────────────

export type GreywaterSoapKind = 'biodegradable-ash' | 'bleach-borax';

export interface GreywaterState {
  soapKind: GreywaterSoapKind;
  dailyLitres: number;
  mulchBasinM2: number;
  hydraulicLoadLPerM2: number;
  moistureStatus: 'balanced-soak' | 'waterlogged-ponding';
  soilSafety: 'safe-biological' | 'toxic-salt-kill';
  monthlyWaterRecoveredL: number;
  bananasSupported: number;
  edibleRule: string;
}

export function computeGreywaterState(
  soapKind: GreywaterSoapKind,
  dailyLitresInput: number,
  mulchBasinM2Input: number,
): GreywaterState {
  const dailyLitres = Math.max(30, Math.min(220, Math.round(dailyLitresInput / 10) * 10));
  const mulchBasinM2 = Math.max(1.5, Math.min(8.0, Math.round(mulchBasinM2Input * 2) / 2));

  const hydraulicLoadLPerM2 = Math.round((dailyLitres / mulchBasinM2) * 10) / 10;
  // Covered woodchip/gravel mulch basins in warm climates process up to ~28 L/m²/day cleanly without ponding or odour
  const moistureStatus: GreywaterState['moistureStatus'] =
    hydraulicLoadLPerM2 <= 28 ? 'balanced-soak' : 'waterlogged-ponding';

  const soilSafety: GreywaterState['soilSafety'] =
    soapKind === 'biodegradable-ash' ? 'safe-biological' : 'toxic-salt-kill';

  const monthlyWaterRecoveredL = soilSafety === 'safe-biological' ? dailyLitres * 30 : 0;
  // Each fruiting banana stool uses ~18-22 L/day via sub-surface mulch soakage
  const bananasSupported = soilSafety === 'safe-biological' ? Math.max(1, Math.min(10, Math.floor(dailyLitres / 20))) : 0;

  return {
    soapKind,
    dailyLitres,
    mulchBasinM2,
    hydraulicLoadLPerM2,
    moistureStatus,
    soilSafety,
    monthlyWaterRecoveredL,
    bananasSupported,
    edibleRule: 'Feed tree fruit above ground (banana, pawpaw, granadilla) — never pour directly over eaten roots or leaf greens.',
  };
}

// ── 6C: Southern African Bee Forage & Winter Dearth Calendar Lab ─────────────────────────────────

export interface BeeForageState {
  month: number; // 1..12
  monthName: string;
  winterAloes: boolean;
  pesticideFree: boolean;
  waterDish: boolean;
  nectarCurve: number[]; // 12 values (0..100) for Jan..Dec
  monthNectarIndex: number;
  colonyStrengthPct: number;
  abscondingRisk: 'low' | 'high-dearth' | 'poisoned';
  fruitSetBoostPct: number;
  activeBloomLabel: string;
}

const SA_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const BASE_SUMMER_NECTAR = [84, 78, 66, 48, 22, 14, 18, 36, 72, 88, 92, 86];
const ALOE_WINTER_BOOST = [0, 0, 2, 8, 26, 36, 38, 22, 4, 0, 0, 0];

export function computeBeeForageState(
  monthInput: number,
  winterAloes: boolean,
  pesticideFree: boolean,
  waterDish: boolean,
): BeeForageState {
  const month = Math.max(1, Math.min(12, Math.round(monthInput)));

  const nectarCurve = BASE_SUMMER_NECTAR.map((base, idx) => {
    const raw = base + (winterAloes ? ALOE_WINTER_BOOST[idx] : 0) + (waterDish ? 4 : -6);
    const scaled = pesticideFree ? raw : Math.round(raw * 0.42);
    return Math.max(6, Math.min(100, scaled));
  });

  const monthNectarIndex = nectarCurve[month - 1];
  const minWinterNectar = Math.min(nectarCurve[4], nectarCurve[5], nectarCurve[6]);

  let abscondingRisk: BeeForageState['abscondingRisk'] = 'low';
  if (!pesticideFree) abscondingRisk = 'poisoned';
  else if (minWinterNectar < 30) abscondingRisk = 'high-dearth';

  const colonyStrengthPct = !pesticideFree
    ? 22
    : winterAloes
      ? waterDish
        ? Math.min(96, 68 + Math.round(monthNectarIndex * 0.28))
        : Math.min(82, 58 + Math.round(monthNectarIndex * 0.22))
      : month >= 5 && month <= 8
        ? 31
        : 54;

  // Pumpkins, granadilla & fruit trees rely heavily on early-morning bee visits for full fruit set
  const fruitSetBoostPct =
    abscondingRisk === 'low' ? (waterDish ? 58 : 44) : abscondingRisk === 'high-dearth' ? 18 : 6;

  const activeBloomLabel =
    month >= 11 || month <= 2
      ? 'Cosmos, pumpkins, sunflowers & basil'
      : month === 3 || month === 4
        ? 'Late marigolds, buckwheat & lucerne'
        : month >= 5 && month <= 7
          ? winterAloes
            ? 'Winter aloes & bolting mustard'
            : 'Winter nectar gap — hungry hive'
          : 'Vachellia thorn, citrus & peach blossom';

  return {
    month,
    monthName: SA_MONTH_NAMES[month - 1],
    winterAloes,
    pesticideFree,
    waterDish,
    nectarCurve,
    monthNectarIndex,
    colonyStrengthPct,
    abscondingRisk,
    fruitSetBoostPct,
    activeBloomLabel,
  };
}

// ── 6D: Ecological Energy Pyramid & Closed-Loop Nutrient Cycling Lab ─────────────────────────────

export type EcologyFlowMode = 'closed-permaculture' | 'linear-input';

export interface TrophicTier {
  level: 1 | 2 | 3 | 4;
  name: string;
  examples: string;
  energyKcal: number;
  widthPct: number;
}

export interface EcologyCycleState {
  mode: EcologyFlowMode;
  selectedLevel: 1 | 2 | 3 | 4;
  tiers: TrophicTier[];
  recycledNutrientsPct: number;
  leachedWastePct: number;
  boughtFertiliserKgPct: number;
  pestRegulation: 'self-regulated' | 'boom-and-bust';
}

export function computeEcologyCycleState(mode: EcologyFlowMode, selectedLevel: 1 | 2 | 3 | 4): EcologyCycleState {
  const closed = mode === 'closed-permaculture';
  // ~10% energy transfer per trophic step (Lindeman's law):
  // Diversified closed systems sustain intact predator tiers (level 3 & 4); sprayed linear farms thin out predators.
  const tiers: TrophicTier[] = [
    {
      level: 1,
      name: '1. Producers (solar plants)',
      examples: 'Maize, morogo, fruit trees, cover crops',
      energyKcal: 1000,
      widthPct: 100,
    },
    {
      level: 2,
      name: '2. Herbivores & decomposers',
      examples: 'Hens, earthworms, bees, caterpillars',
      energyKcal: closed ? 100 : 125, // monocrop outbreak without predators
      widthPct: closed ? 64 : 74,
    },
    {
      level: 3,
      name: '3. Primary predators',
      examples: 'Ladybirds, frogs, spiders, swallows',
      energyKcal: closed ? 10 : 2,
      widthPct: closed ? 38 : 14,
    },
    {
      level: 4,
      name: '4. Top predators',
      examples: 'Owls, hawks, black-shouldered kite',
      energyKcal: closed ? 1 : 0.1,
      widthPct: closed ? 18 : 6,
    },
  ];

  return {
    mode,
    selectedLevel,
    tiers,
    recycledNutrientsPct: closed ? 88 : 18,
    leachedWastePct: closed ? 12 : 82,
    boughtFertiliserKgPct: closed ? 14 : 100,
    pestRegulation: closed ? 'self-regulated' : 'boom-and-bust',
  };
}

// ── 6E: Seed-Saving Vault (Harrington's Rule, Weevil Ash & True-to-Type Genetics) ─────────────────

export type SeedVarietyKind = 'open-pollinated' | 'f1-hybrid';

export interface SeedSavingState {
  moisturePct: number; // 5..14
  tempC: number;       // 12..34
  varietyKind: SeedVarietyKind;
  woodAshGuard: boolean;
  viabilityMonths: number;
  trueToTypePct: number;
  weevilRisk: 'protected' | 'high-infestation';
  status: 'long-term-viable' | 'replant-soon' | 'f1-segregation-warn';
}

export function computeSeedSavingState(
  moistureInput: number,
  tempInput: number,
  varietyKind: SeedVarietyKind,
  woodAshGuard: boolean,
): SeedSavingState {
  const moisturePct = Math.max(5, Math.min(14, Math.round(moistureInput)));
  const tempC = Math.max(12, Math.min(34, Math.round(tempInput)));

  // Harrington's rule baseline: at ~8% moisture and ~20 °C, seed keeps ~36 months;
  // every 1% moisture drop OR 5 °C cooling roughly doubles storage life (clamped 2..96 months).
  const moistureFactor = Math.pow(2, 8 - moisturePct);
  const tempFactor = Math.pow(2, (20 - tempC) / 5);
  const rawMonths = 30 * moistureFactor * tempFactor * (woodAshGuard ? 1.0 : 0.45);
  const viabilityMonths = Math.round(Math.max(2, Math.min(96, rawMonths)));

  const trueToTypePct = varietyKind === 'open-pollinated' ? 98 : 36;
  const weevilRisk: SeedSavingState['weevilRisk'] = woodAshGuard ? 'protected' : 'high-infestation';

  let status: SeedSavingState['status'] = 'long-term-viable';
  if (varietyKind === 'f1-hybrid') status = 'f1-segregation-warn';
  else if (viabilityMonths < 14 || !woodAshGuard || moisturePct >= 11) status = 'replant-soon';

  return {
    moisturePct,
    tempC,
    varietyKind,
    woodAshGuard,
    viabilityMonths,
    trueToTypePct,
    weevilRisk,
    status,
  };
}

// ── 6F: Community Market & Staggered Co-op Relay Lab ─────────────────────────────────────────────

export type MarketChannel = 'farm-gate' | 'bakkie-hawker' | 'local-packhouse';

export interface MarketCoopState {
  channel: MarketChannel;
  coopStaggered: boolean;
  weeklyKgPerGrower: number;
  numGrowers: number;
  grossPricePerKgR: number;
  transportCostTotalR: number;
  spoilagePct: number;
  sellableKgTotal: number;
  netPerGrowerR: number;
  effectiveRandPerKg: number;
  marketCondition: 'steady-premium' | 'village-glut';
}

export function computeMarketCoopState(
  channel: MarketChannel,
  coopStaggered: boolean,
  weeklyKgInput: number,
): MarketCoopState {
  const weeklyKgPerGrower = Math.max(20, Math.min(120, Math.round(weeklyKgInput / 10) * 10));
  const numGrowers = 6;
  const rawHarvestTotalKg = weeklyKgPerGrower * numGrowers;

  // Base prices per kg across South African rural market channels
  const channelSpec: Record<MarketChannel, { price: number; soloTransport: number; spoil: number }> = {
    'farm-gate': { price: 14.0, soloTransport: 0, spoil: 6 },
    'bakkie-hawker': { price: 10.5, soloTransport: 40, spoil: 9 },
    'local-packhouse': { price: 16.5, soloTransport: 240, spoil: 4 },
  };

  const base = channelSpec[channel];
  // When 6 growers harvest the exact same week unstaggered, village supply gluts -> price drops ~38% and spoilage jumps
  const grossPricePerKgR = Math.round((coopStaggered ? base.price : base.price * 0.62) * 10) / 10;
  const spoilagePct = coopStaggered ? base.spoil : Math.min(34, base.spoil + 22);
  // Sharing one weekly transport run in a co-op splits transport efficiently vs 6 panicked trips
  const transportCostTotalR = coopStaggered ? base.soloTransport : base.soloTransport * 2;

  const sellableKgTotal = Math.round(rawHarvestTotalKg * (1 - spoilagePct / 100));
  const totalRevenue = sellableKgTotal * grossPricePerKgR;
  const netTotal = Math.max(0, totalRevenue - transportCostTotalR);
  const netPerGrowerR = Math.round(netTotal / numGrowers);
  const effectiveRandPerKg = Math.round((netTotal / rawHarvestTotalKg) * 10) / 10;

  return {
    channel,
    coopStaggered,
    weeklyKgPerGrower,
    numGrowers,
    grossPricePerKgR,
    transportCostTotalR,
    spoilagePct,
    sellableKgTotal,
    netPerGrowerR,
    effectiveRandPerKg,
    marketCondition: coopStaggered ? 'steady-premium' : 'village-glut',
  };
}

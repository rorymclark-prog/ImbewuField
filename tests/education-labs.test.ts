import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  computeCompostCurve,
  computeContourWalk,
  computeGuildState,
  computeMulchProfile,
  lessonLabFor,
} from '@/lib/education-labs';
import {
  computeChickenTractorState,
  computeFinanceCashflow,
  computeFoodForestState,
  computeRotationIpmState,
  computeSectorState,
  computeZone0EnergyState,
  computeZoneEnergy,
  presetZones,
} from '@/lib/education-labs-wave5';
import {
  computeBeeForageState,
  computeEcologyCycleState,
  computeGreywaterState,
  computeMarketCoopState,
  computeSeedSavingState,
  computeSoilJarState,
} from '@/lib/education-labs-wave6';
import {
  computeFrostDrainage,
  computeSandDamSpillway,
  computeScaleHexPacking,
  computeSuccessionRelay,
  computeWettingBulb,
  computeWindbreakState,
  computeWormFarmState,
} from '@/lib/education-labs-wave7';
import { MANUAL_LANGS, manualLabPlacements, parseManual } from '@/lib/manual';
import { LESSON_INDEX } from '@/lib/course-modules';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('mulch lab cools midday topsoil into the active root window and cuts evaporation and runoff', () => {
  const bare = computeMulchProfile(0, 14, false);
  const mulched = computeMulchProfile(10, 14, false);
  assert.ok(bare.surfaceTempC >= 46, `expected hot bare crust, got ${bare.surfaceTempC}`);
  assert.equal(bare.rootStress, 'heat-shutoff');
  assert.ok(mulched.surfaceTempC <= 30, `expected cool mulched surface, got ${mulched.surfaceTempC}`);
  assert.equal(mulched.rootStress, 'optimal');
  assert.ok(mulched.waterSavedPct >= 65);

  const stormBare = computeMulchProfile(0, 15, true);
  const stormMulch = computeMulchProfile(10, 15, true);
  assert.ok(stormMulch.infiltrationPct > stormBare.infiltrationPct + 35);
  assert.ok(stormMulch.wettingDepthCm > stormBare.wettingDepthCm + 10);
});

test('compost lab reaches 55–65 °C sanitising heat only with balanced C:N and damp-sponge moisture', () => {
  const balanced = computeCompostCurve(3, 2, 2, 'ideal', true);
  assert.ok(balanced.cnRatio >= 24 && balanced.cnRatio <= 33, `C:N ${balanced.cnRatio}`);
  assert.equal(balanced.status, 'sanitised');
  assert.ok(balanced.daysAbove55 >= 5);

  const dry = computeCompostCurve(3, 2, 2, 'dry', true);
  assert.equal(dry.status, 'too-dry');
  assert.equal(dry.daysAbove55, 0);

  const woody = computeCompostCurve(6, 0, 0, 'ideal', false);
  assert.equal(woody.status, 'too-carbon');
  assert.equal(woody.daysAbove55, 0);

  const sloppy = computeCompostCurve(0, 5, 2, 'ideal', false);
  assert.equal(sloppy.status, 'too-nitrogen');
});

test('three-sisters guild captures more PAR light and partitions three root depths with active nodulation', () => {
  const guild = computeGuildState('guild', 75);
  const mono = computeGuildState('monocrop', 75);
  assert.ok(guild.lightCapturedPct > mono.lightCapturedPct + 20);
  assert.equal(guild.noduleActive, true);
  assert.ok(guild.nitrogenFixedKgHa > 25);
  assert.ok(guild.pumpkinRootCm < guild.beanRootCm && guild.beanRootCm < guild.maizeRootCm);
});

test('A-frame flipping cancels mark bias at even steps while sliding compounds downhill error', () => {
  const flipped = computeContourWalk(4, true, 10);
  const slid = computeContourWalk(4, false, 10);
  assert.equal(flipped.finalDriftCm, 0);
  assert.equal(flipped.waterBehaviour, 'level-soak');
  assert.ok(slid.finalDriftCm < -8, `expected steep drop, got ${slid.finalDriftCm}`);
  assert.equal(slid.waterBehaviour, 'erosion-breach');
});

test('wave-5 permaculture zones, sectors, food forest, chicken tractor, IPM, Zone 0 energy and finance models satisfy physical invariants', () => {
  const smart = computeZoneEnergy(presetZones('smart-zones'), 'smart-zones');
  const scattered = computeZoneEnergy(presetZones('scattered'), 'scattered');
  assert.ok(smart.yearlyKm < scattered.yearlyKm * 0.45, `smart ${smart.yearlyKm} vs scattered ${scattered.yearlyKm}`);
  assert.equal(smart.verdict, 'efficient');
  assert.equal(scattered.verdict, 'exhausting');

  const porous = computeSectorState('winter', 'permeable-trees', true);
  const wall = computeSectorState('winter', 'solid-wall', false);
  assert.equal(porous.subtropicalSafe, true);
  assert.equal(wall.turbulenceEddy, true);
  assert.ok(porous.midSlopeMinTempC > porous.valleyMinTempC + 5);

  const coppiced = computeFoodForestState(8, true);
  const unpruned = computeFoodForestState(8, false);
  assert.ok(coppiced.humusDepthCm > unpruned.humusDepthCm);
  assert.ok(coppiced.lightToUnderstoreyPct > unpruned.lightToUnderstoreyPct);

  const tractor = computeChickenTractorState('rotational-tractor', 6);
  const locked = computeChickenTractorState('continuous-run', 6);
  assert.equal(tractor.parasiteCycleBroken, true);
  assert.equal(locked.soilCompactionRisk, 'severe');
  assert.ok(tractor.paddocks[0].groundCoverPct > locked.paddocks[0].groundCoverPct + 30);

  const flowers = computeRotationIpmState(3, true, 'predator-flowers');
  const poison = computeRotationIpmState(3, false, 'broad-poison');
  assert.ok(flowers.peakAphids <= flowers.economicThreshold);
  assert.equal(poison.secondaryOutbreak, true);

  const threeStone = computeZone0EnergyState('three-stone', 3);
  const wonderBag = computeZone0EnergyState('rocket-wonderbag', 3);
  assert.ok(wonderBag.woodSavedPct >= 65);
  assert.equal(wonderBag.safeSimmerMaintained, true);
  assert.ok(wonderBag.woodKgPerMeal < threeStone.woodKgPerMeal * 0.35);

  const relay = computeFinanceCashflow(600, 'quick-leafy-relay', true);
  const slowNoCushion = computeFinanceCashflow(200, 'long-crop-only', false);
  assert.equal(relay.shortfallWeeks, 0);
  assert.ok(slowNoCushion.shortfallWeeks > 4);
});

test('wave-6 soil jar, greywater, bee forage, trophic loop, seed vault and market co-op models satisfy physical invariants', () => {
  const sand = computeSoilJarState(78, 12, false, '24hr');
  const loam = computeSoilJarState(44, 34, true, '24hr');
  assert.equal(sand.sandPct + sand.siltPct + sand.clayPct, 100);
  assert.equal(loam.textureClass, 'loam');
  assert.ok(loam.availableWaterMmPerM > sand.availableWaterMmPerM + 40);
  assert.ok(computeSoilJarState(44, 34, true, '1min').turbidityOpacity > loam.turbidityOpacity);

  const safeGw = computeGreywaterState('biodegradable-ash', 80, 4.0);
  const toxicGw = computeGreywaterState('bleach-borax', 80, 4.0);
  assert.equal(safeGw.soilSafety, 'safe-biological');
  assert.equal(safeGw.moistureStatus, 'balanced-soak');
  assert.ok(safeGw.monthlyWaterRecoveredL >= 2000);
  assert.equal(toxicGw.soilSafety, 'toxic-salt-kill');
  assert.equal(toxicGw.bananasSupported, 0);

  const withAloes = computeBeeForageState(6, true, true, true);
  const noAloes = computeBeeForageState(6, false, true, true);
  assert.equal(withAloes.abscondingRisk, 'low');
  assert.equal(noAloes.abscondingRisk, 'high-dearth');
  assert.ok(withAloes.monthNectarIndex > noAloes.monthNectarIndex + 30);

  const closedEco = computeEcologyCycleState('closed-permaculture', 3);
  const linearEco = computeEcologyCycleState('linear-input', 3);
  assert.ok(closedEco.recycledNutrientsPct > 80);
  assert.ok(linearEco.leachedWastePct > 70);

  const goodSeed = computeSeedSavingState(7, 18, 'open-pollinated', true);
  const hybridSeed = computeSeedSavingState(7, 18, 'f1-hybrid', true);
  assert.equal(goodSeed.status, 'long-term-viable');
  assert.ok(goodSeed.viabilityMonths >= 24);
  assert.equal(hybridSeed.status, 'f1-segregation-warn');
  assert.ok(hybridSeed.trueToTypePct < 50);

  const staggered = computeMarketCoopState('local-packhouse', true, 60);
  const glut = computeMarketCoopState('local-packhouse', false, 60);
  assert.ok(staggered.netPerGrowerR > glut.netPerGrowerR * 1.5);
  assert.ok(staggered.spoilagePct < glut.spoilagePct);
});

test('wave-7 windbreak, wetting bulb, frost drainage, worm farm, sand dam, succession and hex packing satisfy physical invariants', () => {
  const porousWind = computeWindbreakState('porous');
  const solidWall = computeWindbreakState('solid');
  assert.equal(porousWind.cropStatus, 'sheltered');
  assert.ok(porousWind.maxProtectedH >= 10);
  assert.equal(solidWall.cropStatus, 'eddy-crushed');

  const clayBottle = computeWettingBulb('clay', 'bottle', 18);
  const sandBottle = computeWettingBulb('sandy', 'bottle', 18);
  assert.ok(clayBottle.widthCm > sandBottle.widthCm);
  assert.ok(sandBottle.depthCm > clayBottle.depthCm);
  assert.ok(computeWettingBulb('loam', 'overhead', 12).evapLossPct > clayBottle.evapLossPct * 3);

  const dammedFrost = computeFrostDrainage('solid-dam', 9);
  const divertedFrost = computeFrostDrainage('diversion-gap', 9);
  assert.equal(dammedFrost.orchardRisk, 'dammed-frost-kill');
  assert.equal(divertedFrost.orchardRisk, 'diverted-safe');
  assert.ok(divertedFrost.orchardTempC > dammedFrost.orchardTempC + 3);

  const goodWorms = computeWormFarmState(72, 21, 'balanced-scraps');
  const hotWorms = computeWormFarmState(72, 34, 'balanced-scraps');
  assert.equal(goodWorms.wormHealth, 'thriving');
  assert.equal(hotWorms.wormHealth, 'critical');
  assert.ok(goodWorms.castingsKgPerMonth > hotWorms.castingsKgPerMonth * 2);

  const sandDam = computeSandDamSpillway('sand-dam', 6, 4, 6);
  const openPond = computeSandDamSpillway('open-pond', 6, 4, 2);
  assert.ok(sandDam.retentionPct > openPond.retentionPct + 40);
  assert.equal(sandDam.overflowRisk, 'safe-sheet');
  assert.equal(openPond.overflowRisk, 'wall-scour-risk');

  const steady = computeSuccessionRelay(14, 8);
  const glutDay1 = computeSuccessionRelay(0, 8);
  assert.equal(steady.verdict, 'continuous-supply');
  assert.equal(steady.zeroGapWeeks, 0);
  assert.ok(glutDay1.peakGlutKg >= 30);

  const pack = computeScaleHexPacking(50, 3.0, 30);
  assert.equal(pack.paperBedLenMm, 60);
  assert.equal(pack.paperBedWidMm, 24);
  assert.ok(pack.hexCount > pack.squareCount);
  assert.ok(pack.gainPct >= 10);
});

test('education labs resolve to real course lessons and place cleanly across all translated Manual editions', () => {
  for (const id of [
    'soil-health-l1',
    'soil-health-l2',
    'soil-health-l3',
    'vegetables-staples-l2',
    'vegetables-staples-l3',
    'vegetables-staples-l4',
    'plant-guilds-l1',
    'plant-guilds-l2',
    'water-harvesting-l1',
    'water-harvesting-l2',
    'water-harvesting-l4',
    'reading-landscape-l2',
    'reading-landscape-l3',
    'reading-landscape-l4',
    'intro-permaculture-l1',
    'intro-permaculture-l2',
    'intro-permaculture-l3',
    'food-forest-l1',
    'food-forest-l3',
    'small-livestock-l1',
    'small-livestock-l2',
    'small-livestock-l3',
    'seeds-sovereignty-l1',
    'seeds-sovereignty-l2',
    'seeds-sovereignty-l3',
    'market-community-l1',
    'market-community-l2',
    'market-community-l3',
  ]) {
    assert.ok(LESSON_INDEX.has(id), `missing lesson ${id}`);
    assert.ok(lessonLabFor(id) !== null);
  }

  for (const lang of MANUAL_LANGS) {
    for (const [slug, expected] of [
      ['01-what-is-permaculture', ['trophicweb']],
      ['02-planning-your-farm', ['zones']],
      ['03-sector-planning', ['sectors']],
      ['04-vegetable-and-staple-crops', ['guild']],
      ['05-animal-systems', ['chickentractor', 'beeforage']],
      ['06-tree-systems', ['foodforest']],
      ['07-earthworks-and-water', ['sanddam', 'aframe', 'greywater']],
      ['08-soil', ['soiljar', 'mulch', 'compost', 'wormfarm']],
      ['09-balanced-ecology', ['trophicweb']],
      ['10-natural-pest-control', ['rotationipm']],
      ['11-home-and-appropriate-technology', ['zone0energy']],
    ] as const) {
      const p = path.join(ROOT, 'content', 'manual', lang, `${slug}.md`);
      if (!existsSync(p)) continue;
      const blocks = parseManual(readFileSync(p, 'utf8')).filter((b) => b.type !== 'h1');
      const placements = manualLabPlacements(slug, blocks);
      assert.deepEqual(placements.map((x) => x.kind), expected, `${lang}/${slug}`);
    }
  }
});

test('the market-garden relay card quotes the glut its own chart draws, and does not borrow Green Horizon bed names', () => {
  // Course review, 18 December 2026: the card said "four 16 kg beds ... floods week 7 with 32 kg"
  // and labelled them A1–A4. Growers read 4 × 16 = 32, and Green Horizon has three beds, A1 and A2 among them.
  const glut = computeSuccessionRelay(0, 8);
  assert.equal(glut.peakGlutKg, 32);
  assert.deepEqual(glut.weeks.filter((w) => w.harvestKg === glut.peakGlutKg).map((w) => w.week), [7, 8]);
  // 16 kg over two weeks per bed means 8 kg a week; four beds together give the peak.
  assert.equal(glut.weeks.reduce((sum, w) => sum + w.harvestKg, 0), 4 * 16);
  const card = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../components/samples/GreenHorizonSuccessionLab.tsx'), 'utf8');
  assert.doesNotMatch(card, /Beds A1–A4/);
  assert.doesNotMatch(card, /targetKgPerWeek \* 4/, 'the glut comes from the model, not the buyer target');
  assert.match(card, /computeSuccessionRelay\(0, targetKgPerWeek\)/);
  assert.match(card, /separate from the three beds in the Green Horizon plan/);
});

'use client';

import { useState } from 'react';
import { CloudRain, Flame, Layers, Minus, Plus, RotateCcw, Sprout, Sun, Triangle } from 'lucide-react';
import {
  computeCompostCurve,
  computeContourWalk,
  computeGuildState,
  computeMulchProfile,
  lessonLabFor,
  type EducationLabKind,
  type GuildMode,
  type SqueezeMoisture,
} from '@/lib/education-labs';
import styles from './EducationLabs.module.css';
import {
  ChickenTractorLab,
  FoodForestSuccessionLab,
  RotationIpmLab,
  SectorSunWindFrostLab,
  Zone0RocketWonderLab,
  ZonesEnergyLab,
} from './EducationLabsWave5';
import {
  BeeForageCalendarLab,
  EcologyClosedLoopLab,
  GreywaterMulchBasinLab,
  MarketCoopRelayLab,
  SeedSavingVaultLab,
  SoilJarTextureLab,
} from './EducationLabsWave6';
import {
  PondSandDamSpillwayLab,
  WormFarmReactorLab,
} from './EducationLabsWave7';

export { lessonLabFor, type EducationLabKind };

export default function EducationLab({ kind }: { kind: EducationLabKind }) {
  switch (kind) {
    case 'mulch':
      return <MulchSoilLab />;
    case 'compost':
      return <CompostPileLab />;
    case 'guild':
      return <GuildCanopyRootLab />;
    case 'aframe':
      return <AFrameContourLab />;
    case 'zones':
      return <ZonesEnergyLab />;
    case 'sectors':
      return <SectorSunWindFrostLab />;
    case 'foodforest':
      return <FoodForestSuccessionLab />;
    case 'chickentractor':
      return <ChickenTractorLab />;
    case 'rotationipm':
      return <RotationIpmLab />;
    case 'zone0energy':
      return <Zone0RocketWonderLab />;
    case 'soiljar':
      return <SoilJarTextureLab />;
    case 'greywater':
      return <GreywaterMulchBasinLab />;
    case 'beeforage':
      return <BeeForageCalendarLab />;
    case 'trophicweb':
      return <EcologyClosedLoopLab />;
    case 'seedsaving':
      return <SeedSavingVaultLab />;
    case 'marketcoop':
      return <MarketCoopRelayLab />;
    case 'wormfarm':
      return <WormFarmReactorLab />;
    case 'sanddam':
      return <PondSandDamSpillwayLab />;
  }
}

// ── 1A: Mulch vs Bare Soil Lab ──────────────────────────────────────────────────────────────────

export function MulchSoilLab() {
  const [mulchCm, setMulchCm] = useState(8);
  const [hour, setHour] = useState(14);
  const [storm, setStorm] = useState(false);

  const state = computeMulchProfile(mulchCm, hour, storm);
  const bareRef = computeMulchProfile(0, hour, storm);

  // SVG coordinate helpers: left half = physical soil cutaway (x: 16..272), right half = T(z) profile (x: 304..544)
  const soilTopY = 86;
  const soilBotY = 236; // 30 cm depth -> 5 px per cm
  const mulchPx = mulchCm * 3.2;
  const tempX = (t: number) => 308 + ((Math.max(16, Math.min(54, t)) - 16) / 38) * 224;
  const depthY = (zCm: number) => soilTopY + (zCm / 30) * (soilBotY - soilTopY);

  const curvePts = state.samples.map((s) => `${tempX(s.tempC).toFixed(1)},${depthY(s.depthCm).toFixed(1)}`).join(' ');
  const barePts = bareRef.samples.map((s) => `${tempX(s.tempC).toFixed(1)},${depthY(s.depthCm).toFixed(1)}`).join(' ');
  const wetY = depthY(Math.min(30, state.wettingDepthCm));

  const verdictTone =
    state.rootStress === 'optimal'
      ? styles.verdictGood
      : state.rootStress === 'warm'
        ? styles.verdictWarn
        : styles.verdictBad;

  return (
    <section className={styles.card} aria-label="Interactive mulch and soil profile simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Soil blanket</span>
          <h3 className={`font-display ${styles.title}`}>Mulch vs bare crust: root heat and rain soak</h3>
          <p className={styles.sub}>
            Scrub dry grass mulch thickness and time of day, or trigger a summer cloudburst to compare surface baking and infiltration down to 30 cm.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Mulch thickness presets">
          {[
            { cm: 0, label: '0 cm · Bare crust' },
            { cm: 2, label: '2 cm · Thin scatter' },
            { cm: 5, label: '5 cm · Light blanket' },
            { cm: 10, label: '10 cm · Deep grass mulch' },
          ].map((preset) => (
            <button
              key={preset.cm}
              type="button"
              onClick={() => setMulchCm(preset.cm)}
              aria-pressed={mulchCm === preset.cm}
              className={`${styles.chip} ${mulchCm === preset.cm ? styles.chipActive : ''}`}
            >
              <Layers size={14} aria-hidden />
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setStorm((v) => !v)}
            aria-pressed={storm}
            className={`${styles.chip} ${storm ? styles.chipActive : ''}`}
          >
            {storm ? <CloudRain size={14} aria-hidden /> : <Sun size={14} aria-hidden />}
            {storm ? 'Cloudburst active (25 mm)' : 'Test summer cloudburst'}
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="mulch-cm-range" className={styles.sliderLabel}>
            <span>Dry grass mulch depth</span>
            <span className={styles.sliderVal}>{mulchCm} cm</span>
          </label>
          <input
            id="mulch-cm-range"
            type="range"
            min={0}
            max={12}
            step={1}
            value={mulchCm}
            onChange={(e) => setMulchCm(Number(e.target.value))}
            className={styles.range}
          />
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="mulch-hour-range" className={styles.sliderLabel}>
            <span>Time of day (air {state.airTempC.toFixed(1)} °C)</span>
            <span className={styles.sliderVal}>{String(hour).padStart(2, '0')}:00</span>
          </label>
          <input
            id="mulch-hour-range"
            type="range"
            min={5}
            max={22}
            step={1}
            value={hour}
            onChange={(e) => setHour(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 262" className={styles.svg} role="img" aria-label="Cross-section of soil moisture and temperature from 0 to 30 cm depth">
          {/* Sky band */}
          <rect x={0} y={0} width={560} height={soilTopY} fill={storm ? '#1E2D38' : '#243326'} />
          {/* Soil horizons */}
          <rect x={16} y={soilTopY} width={256} height={50} fill="#4A3525" />
          <rect x={16} y={soilTopY + 50} width={256} height={50} fill="#3E2C1E" />
          <rect x={16} y={soilTopY + 100} width={256} height={50} fill="#332317" />

          {/* Moisture wetting front overlay */}
          <rect
            x={16}
            y={soilTopY}
            width={256}
            height={Math.max(8, wetY - soilTopY)}
            fill="#4FA3D1"
            fillOpacity={0.22 + (mulchCm / 12) * 0.16}
          />
          <line x1={16} y1={wetY} x2={272} y2={wetY} stroke="#7CC6EE" strokeWidth={1.5} strokeDasharray="5 4" />
          <text x={24} y={Math.min(soilBotY - 6, wetY - 5)} fill="#CBEAFF" fontSize={10.5} fontWeight={600}>
            Moist front · {state.wettingDepthCm} cm
          </text>

          {/* Mulch blanket */}
          {mulchCm > 0 ? (
            <g>
              <rect x={16} y={soilTopY - mulchPx} width={256} height={mulchPx} rx={3} fill="#B89348" fillOpacity={0.9} />
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <line
                  key={i}
                  x1={24 + i * 36}
                  y1={soilTopY - mulchPx + 3}
                  x2={52 + i * 34}
                  y2={soilTopY - 2}
                  stroke="#EBD39A"
                  strokeWidth={1.3}
                  strokeOpacity={0.75}
                />
              ))}
              <text x={24} y={soilTopY - mulchPx - 6} fill="#F5EFE0" fontSize={11} fontWeight={700}>
                {mulchCm} cm straw blanket
              </text>
            </g>
          ) : (
            <g>
              <line x1={16} y1={soilTopY} x2={272} y2={soilTopY} stroke="#E07A5F" strokeWidth={3} />
              <text x={24} y={soilTopY - 7} fill="#FFD0C2" fontSize={11} fontWeight={700}>
                Exposed crust · seals under rain
              </text>
            </g>
          )}

          {/* Weather arrows: storm drops & runoff vs solar/evaporation */}
          {storm ? (
            <g>
              {[52, 98, 144, 190, 236].map((x, idx) => (
                <line key={idx} x1={x} y1={14} x2={x - 8} y2={soilTopY - mulchPx - 4} stroke="#8FD4FF" strokeWidth={1.6} strokeDasharray="6 4" />
              ))}
              {state.runoffPct > 25 && (
                <g>
                  <path d={`M 180 ${soilTopY - 3} L 266 ${soilTopY - 3}`} stroke="#F29E74" strokeWidth={2.4} />
                  <text x={176} y={24} fill="#FFD0C2" fontSize={10.5} fontWeight={700}>
                    Runoff loss {state.runoffPct}%
                  </text>
                </g>
              )}
            </g>
          ) : (
            <g>
              <circle cx={244} cy={26} r={11} fill="#F2C14E" />
              {[62, 118, 174].map((x, idx) => (
                <path
                  key={idx}
                  d={`M ${x} ${soilTopY - mulchPx - 2} Q ${x - 5} ${soilTopY - mulchPx - 16} ${x + 3} ${soilTopY - mulchPx - 28}`}
                  fill="none"
                  stroke="#F4B28B"
                  strokeWidth={mulchCm === 0 ? 2.2 : 1.1}
                  strokeOpacity={mulchCm === 0 ? 0.9 : 0.45}
                />
              ))}
            </g>
          )}

          {/* Feeder root silhouette */}
          <path
            d={`M 136 ${soilTopY - mulchPx - 14} L 136 ${soilTopY + 86} M 136 ${soilTopY + 22} L 106 ${soilTopY + 42} M 136 ${soilTopY + 28} L 168 ${soilTopY + 48} M 136 ${soilTopY + 54} L 114 ${soilTopY + 74} M 136 ${soilTopY + 58} L 160 ${soilTopY + 78}`}
            stroke={state.rootStress === 'heat-shutoff' ? '#E58F73' : '#9EE37D'}
            strokeWidth={2.2}
            fill="none"
            strokeLinecap="round"
          />

          {/* Depth ticks */}
          {[0, 10, 20, 30].map((z) => (
            <text key={z} x={276} y={depthY(z) + 4} fill="#D6CEB8" fontSize={10} fontFamily="monospace">
              {z}cm
            </text>
          ))}

          {/* Right chart: Soil temperature profile T(z) */}
          <rect x={308} y={soilTopY} width={224} height={soilBotY - soilTopY} fill="#141C14" stroke="#354634" />
          {/* Microbial & feeder-root active comfort window: 18..32 °C */}
          <rect
            x={tempX(18)}
            y={soilTopY}
            width={tempX(32) - tempX(18)}
            height={soilBotY - soilTopY}
            fill="#6CBF68"
            fillOpacity={0.16}
          />
          <line x1={tempX(35)} y1={soilTopY} x2={tempX(35)} y2={soilBotY} stroke="#E07A5F" strokeWidth={1.2} strokeDasharray="3 3" />
          <text x={312} y={soilTopY - 22} fill="#F5EFE0" fontSize={11} fontWeight={700}>
            Soil temperature by depth (°C)
          </text>
          <text x={tempX(20)} y={soilTopY - 7} fill="#AEE8A4" fontSize={9.5}>
            Root zone 18–32°
          </text>
          <text x={tempX(35) + 3} y={soilTopY - 7} fill="#FFBBA8" fontSize={9.5}>
            35°+ stress
          </text>

          {/* Reference bare-crust curve when mulched */}
          {mulchCm > 0 && (
            <polyline fill="none" stroke="#E07A5F" strokeOpacity={0.55} strokeWidth={1.6} strokeDasharray="4 3" points={barePts} />
          )}
          {/* Active temperature profile curve */}
          <polyline fill="none" stroke="#F2C14E" strokeWidth={2.8} points={curvePts} />
          {state.samples.map((s) => (
            <circle key={s.depthCm} cx={tempX(s.tempC)} cy={depthY(s.depthCm)} r={3} fill="#F2C14E" />
          ))}

          {[20, 30, 40, 50].map((t) => (
            <text key={t} x={tempX(t)} y={soilBotY + 15} textAnchor="middle" fill="#D6CEB8" fontSize={10} fontFamily="monospace">
              {t}°
            </text>
          ))}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Soil surface (0 cm)</span>
          <span className={styles.metricValue}>{state.surfaceTempC.toFixed(1)} °C</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Feeder roots (10 cm)</span>
          <span className={styles.metricValue}>{state.rootZoneTempC.toFixed(1)} °C</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Evaporation loss</span>
          <span className={styles.metricValue}>
            {state.evapMmPerDay.toFixed(1)} mm/d ({state.waterSavedPct}% saved)
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Storm rain soaked in</span>
          <span className={styles.metricValue}>{state.infiltrationPct}% into bed</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.rootStress === 'heat-shutoff'
          ? `Topsoil reaches ${state.surfaceTempC.toFixed(1)} °C — feeder roots shut down above 35 °C and bare soil loses ${state.evapMmPerDay.toFixed(1)} mm of water a day. Add 7–10 cm of dry grass mulch, kept 3–5 cm clear of plant stems.`
          : state.rootStress === 'warm'
            ? `Thin cover softens the peak to ${state.surfaceTempC.toFixed(1)} °C, but building the blanket to 8–10 cm saves ${computeMulchProfile(10, hour, storm).waterSavedPct}% of daily evaporation and stops storm crusting.`
            : `Root zone holds steady at ${state.rootZoneTempC.toFixed(1)} °C inside the 18–32 °C biological window, saving ${state.waterSavedPct}% of evaporative loss and soaking ${state.infiltrationPct}% of storm rain into the bed.`}
      </p>
    </section>
  );
}

// ── 1B: Thermophilic Compost Pile Lab ───────────────────────────────────────────────────────────

export function CompostPileLab() {
  const [dryBrowns, setDryBrowns] = useState(3);
  const [manure, setManure] = useState(2);
  const [greens, setGreens] = useState(2);
  const [moisture, setMoisture] = useState<SqueezeMoisture>('ideal');
  const [turned, setTurned] = useState(true);

  const state = computeCompostCurve(dryBrowns, manure, greens, moisture, turned);

  // Chart coordinates: x: 42..536 (day 0..60), y: 24..198 (temp 15..72 °C)
  const dayX = (d: number) => 42 + (d / 60) * 494;
  const tempY = (t: number) => 198 - ((t - 15) / 57) * 174;
  const poly = state.tempsByDay.map((t, d) => `${dayX(d).toFixed(1)},${tempY(t).toFixed(1)}`).join(' ');

  const verdictTone =
    state.status === 'sanitised'
      ? styles.verdictGood
      : state.status === 'too-carbon' || state.status === 'too-dry'
        ? styles.verdictWarn
        : styles.verdictBad;

  return (
    <section className={styles.card} aria-label="Interactive hot compost C:N and temperature simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Hot compost</span>
          <h3 className={`font-display ${styles.title}`}>Balance browns, manure and water for a 55–65 °C heap</h3>
          <p className={styles.sub}>
            Adjust barrow loads of dry carbon, manure and green chop, test the squeeze moisture, and see the 60-day core heat curve.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.stepperGroup}>
          {[
            { label: 'Dry grass & stalks', hint: 'Carbon (C:N ~68:1)', val: dryBrowns, set: setDryBrowns },
            { label: 'Kraal or chicken manure', hint: 'Nitrogen (C:N ~13:1)', val: manure, set: setManure },
            { label: 'Green chop & scraps', hint: 'Nitrogen (C:N ~19:1)', val: greens, set: setGreens },
          ].map((item) => (
            <div key={item.label} className={styles.stepperCard}>
              <div className={styles.stepperMeta}>
                <span className={styles.stepperName}>{item.label}</span>
                <span className={styles.stepperHint}>{item.hint}</span>
              </div>
              <div className={styles.stepperBtns}>
                <button
                  type="button"
                  aria-label={`Fewer barrows of ${item.label}`}
                  disabled={item.val <= 0}
                  onClick={() => item.set(Math.max(0, item.val - 1))}
                  className={styles.stepBtn}
                >
                  <Minus size={15} aria-hidden />
                </button>
                <span className={styles.stepCount}>{item.val}</span>
                <button
                  type="button"
                  aria-label={`More barrows of ${item.label}`}
                  disabled={item.val >= 8}
                  onClick={() => item.set(Math.min(8, item.val + 1))}
                  className={styles.stepBtn}
                >
                  <Plus size={15} aria-hidden />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className={styles.controlRow}>
          <div className={styles.chips} role="group" aria-label="Hand squeeze moisture test">
            {[
              { id: 'dry' as const, label: 'Crumbles dry (<40%)' },
              { id: 'ideal' as const, label: 'Damp sponge · 1–2 drops' },
              { id: 'wet' as const, label: 'Dripping wet (>68%)' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMoisture(m.id)}
                aria-pressed={moisture === m.id}
                className={`${styles.chip} ${moisture === m.id ? styles.chipActive : ''}`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setTurned((v) => !v)}
            aria-pressed={turned}
            className={`${styles.chip} ${turned ? styles.chipActive : ''}`}
          >
            <Flame size={14} aria-hidden />
            {turned ? 'Turned at day 14 & 28' : 'Unturned heap'}
          </button>
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 226" className={styles.svg} role="img" aria-label="60-day compost core temperature curve showing the 55 to 65 degree sanitising band">
          <rect x={0} y={0} width={560} height={226} fill="#182118" />
          {/* 55..65 °C weed-seed and pathogen kill zone */}
          <rect
            x={42}
            y={tempY(65)}
            width={494}
            height={tempY(55) - tempY(65)}
            fill="#E59A3C"
            fillOpacity={0.22}
          />
          <line x1={42} y1={tempY(55)} x2={536} y2={tempY(55)} stroke="#F2C14E" strokeWidth={1.2} strokeDasharray="5 4" />
          <text x={48} y={tempY(65) + 13} fill="#FFE3A3" fontSize={10.5} fontWeight={700}>
            55–65 °C weed-seed & pathogen kill window
          </text>

          {/* Grid lines & Y labels */}
          {[20, 35, 50, 65].map((t) => (
            <g key={t}>
              <line x1={42} y1={tempY(t)} x2={536} y2={tempY(t)} stroke="#324232" strokeWidth={1} />
              <text x={36} y={tempY(t) + 4} textAnchor="end" fill="#D6CEB8" fontSize={10} fontFamily="monospace">
                {t}°
              </text>
            </g>
          ))}

          {/* Turn markers */}
          {turned &&
            [14, 28].map((d) => (
              <g key={d}>
                <line x1={dayX(d)} y1={24} x2={dayX(d)} y2={198} stroke="#8ECAE6" strokeWidth={1.1} strokeDasharray="3 3" />
                <text x={dayX(d) + 4} y={191} fill="#BFE6FA" fontSize={9.5}>
                  Turn d{d}
                </text>
              </g>
            ))}

          {/* Temperature curve */}
          <polyline fill="none" stroke="#F4A261" strokeWidth={3} strokeLinejoin="round" points={poly} />

          {/* X-axis day ticks */}
          {[0, 10, 20, 30, 40, 50, 60].map((d) => (
            <text key={d} x={dayX(d)} y={215} textAnchor="middle" fill="#D6CEB8" fontSize={10} fontFamily="monospace">
              Day {d}
            </text>
          ))}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Pile C:N balance</span>
          <span className={styles.metricValue}>{state.cnRatio.toFixed(0)} : 1 (aim 25–32)</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Peak core heat</span>
          <span className={styles.metricValue}>{state.peakTempC.toFixed(1)} °C</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Days at 55 °C+</span>
          <span className={styles.metricValue}>{state.daysAbove55} days</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.status === 'sanitised' &&
          `Balanced thermophilic heap (${state.cnRatio.toFixed(0)}:1 C:N). Core holds 55 °C+ for ${state.daysAbove55} days — killing weed seeds and disease organisms before cooling into dark, earthy humus.`}
        {state.status === 'too-dry' &&
          `Heap is too dry (<40% moisture): microbes go dormant at ${state.peakTempC.toFixed(1)} °C. Water each layer as you build until a squeezed handful feels like a damp sponge and yields 1–2 drops.`}
        {state.status === 'anaerobic-wet' &&
          `Waterlogged heap fills air pores with water, starving aerobic microbes (${state.peakTempC.toFixed(1)} °C peak) and causing sour, anaerobic rot. Turn the pile and mix in dry grass or maize stalks.`}
        {state.status === 'too-carbon' &&
          `High carbon (${state.cnRatio.toFixed(0)}:1 C:N) — microbes run short of nitrogen, peaking at ${state.peakTempC.toFixed(1)} °C. Add kraal/poultry manure or green chop to reach ~28:1.`}
        {state.status === 'too-nitrogen' &&
          `Excess nitrogen (${state.cnRatio.toFixed(0)}:1 C:N) — nitrogen vents off as ammonia smell and the pile slumps without structure. Layer more dry grass, leaves or chopped stalks.`}
      </p>
    </section>
  );
}

// ── 1C: Maize–Bean–Pumpkin Guild Lab ────────────────────────────────────────────────────────────

export function GuildCanopyRootLab() {
  const [mode, setMode] = useState<GuildMode>('guild');
  const [day, setDay] = useState(72);

  const state = computeGuildState(mode, day);
  const groundY = 138;
  const cmUp = (cm: number) => groundY - (cm / 220) * 116;
  const cmDown = (cm: number) => groundY + (cm / 115) * 102;

  return (
    <section className={styles.card} aria-label="Interactive maize, bean and pumpkin guild stratification lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Staple intercropping</span>
          <h3 className={`font-display ${styles.title}`}>Three-sisters guild: three leaf layers and three root zones</h3>
          <p className={styles.sub}>
            Scrub from sowing to harvest (day 0–120) and switch between monocrop maize and a maize–bean–pumpkin guild.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Cropping layout">
          <button
            type="button"
            onClick={() => setMode('guild')}
            aria-pressed={mode === 'guild'}
            className={`${styles.chip} ${mode === 'guild' ? styles.chipActive : ''}`}
          >
            <Sprout size={14} aria-hidden />
            Maize + climbing bean + pumpkin guild
          </button>
          <button
            type="button"
            onClick={() => setMode('monocrop')}
            aria-pressed={mode === 'monocrop'}
            className={`${styles.chip} ${mode === 'monocrop' ? styles.chipActive : ''}`}
          >
            Maize monocrop only
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="guild-day-range" className={styles.sliderLabel}>
            <span>Season progress (maize sown day 0 · pumpkin day 10 · beans day 16)</span>
            <span className={styles.sliderVal}>Day {day}</span>
          </label>
          <input
            id="guild-day-range"
            type="range"
            min={0}
            max={120}
            step={2}
            value={day}
            onChange={(e) => setDay(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 256" className={styles.svg} role="img" aria-label="Above-ground canopy light capture and below-ground root depth stratification">
          {/* Sky & soil horizons */}
          <rect x={0} y={0} width={560} height={groundY} fill="#203126" />
          <rect x={0} y={groundY} width={560} height={30} fill="#4B3726" />
          <rect x={0} y={groundY + 30} width={560} height={42} fill="#3B2A1C" />
          <rect x={0} y={groundY + 72} width={560} height={46} fill="#2D1F15" />
          <line x1={0} y1={groundY} x2={560} y2={groundY} stroke="#B89348" strokeWidth={2} />

          {/* Depth scale */}
          <text x={12} y={22} fill="#F5EFE0" fontSize={10.5} fontWeight={700}>
            Canopy light captured: {state.lightCapturedPct}%
          </text>
          <text x={12} y={groundY + 16} fill="#D6CEB8" fontSize={9.5} fontFamily="monospace">
            0–25 cm · Shallow feeder mat
          </text>
          <text x={12} y={groundY + 52} fill="#D6CEB8" fontSize={9.5} fontFamily="monospace">
            25–60 cm · Legume nodule zone
          </text>
          <text x={12} y={groundY + 94} fill="#D6CEB8" fontSize={9.5} fontFamily="monospace">
            60–110 cm · Deep maize sinkers
          </text>

          {/* Sun rays */}
          {[95, 195, 295, 395, 485].map((x, idx) => (
            <line
              key={idx}
              x1={x - 12}
              y1={6}
              x2={x}
              y2={groundY - 3}
              stroke="#F2C14E"
              strokeWidth={1.2}
              strokeOpacity={mode === 'monocrop' && idx % 2 === 1 ? 0.68 : 0.22}
              strokeDasharray="4 4"
            />
          ))}

          {/* Two maize stations at x=190 and x=390 */}
          {[190, 390].map((mx) => {
            const topY = cmUp(state.maizeHeightCm);
            const rBotY = cmDown(state.maizeRootCm);
            const bTopY = cmUp(state.beanHeightCm);
            const bRootY = cmDown(state.beanRootCm);
            return (
              <g key={mx}>
                {/* Maize deep root cone */}
                {state.maizeRootCm > 2 && (
                  <path
                    d={`M ${mx} ${groundY} L ${mx - 20} ${Math.min(rBotY, groundY + 46)} M ${mx} ${groundY} L ${mx + 20} ${Math.min(rBotY, groundY + 46)} M ${mx} ${groundY} L ${mx - 8} ${rBotY} M ${mx} ${groundY} L ${mx + 9} ${rBotY}`}
                    stroke="#D9BC82"
                    strokeWidth={1.8}
                    fill="none"
                  />
                )}
                {/* Maize stalk & arching leaves */}
                {state.maizeHeightCm > 4 && (
                  <g>
                    <line x1={mx} y1={groundY} x2={mx} y2={topY} stroke="#8FD16A" strokeWidth={4} strokeLinecap="round" />
                    {state.maizeHeightCm > 45 && (
                      <path
                        d={`M ${mx} ${topY + 18} Q ${mx - 34} ${topY + 8} ${mx - 48} ${topY + 28} M ${mx} ${topY + 24} Q ${mx + 34} ${topY + 14} ${mx + 48} ${topY + 34} M ${mx} ${topY + 42} Q ${mx - 30} ${topY + 34} ${mx - 42} ${topY + 52}`}
                        stroke="#8FD16A"
                        strokeWidth={2.6}
                        fill="none"
                      />
                    )}
                  </g>
                )}

                {/* Climbing bean vine + lateral roots + pink Rhizobium nodules */}
                {mode === 'guild' && state.beanHeightCm > 3 && (
                  <g>
                    <path
                      d={`M ${mx + 14} ${groundY} C ${mx - 10} ${groundY - (groundY - bTopY) * 0.35}, ${mx + 12} ${groundY - (groundY - bTopY) * 0.7}, ${mx - 5} ${bTopY}`}
                      stroke="#5EC488"
                      strokeWidth={2.2}
                      fill="none"
                    />
                    <path
                      d={`M ${mx + 14} ${groundY} L ${mx + 36} ${bRootY} M ${mx + 14} ${groundY} L ${mx - 4} ${bRootY * 0.96}`}
                      stroke="#A9D8B8"
                      strokeWidth={1.5}
                      fill="none"
                    />
                    {state.noduleActive &&
                      [0.45, 0.7, 0.88].map((f, ni) => (
                        <circle
                          key={ni}
                          cx={mx + 14 + (ni - 0.5) * 14}
                          cy={groundY + (bRootY - groundY) * f}
                          r={3.3}
                          fill="#F497A9"
                        />
                      ))}
                  </g>
                )}
              </g>
            );
          })}

          {/* Pumpkin living-mulch ground cover & shallow fibrous roots across the inter-row */}
          {mode === 'guild' && state.pumpkinCoverPct > 4 && (
            <g>
              <line
                x1={290 - state.pumpkinCoverPct * 1.9}
                y1={groundY - 4}
                x2={290 + state.pumpkinCoverPct * 1.9}
                y2={groundY - 4}
                stroke="#63B85A"
                strokeWidth={3}
              />
              {[-110, -68, -24, 22, 66, 112]
                .filter((dx) => Math.abs(dx) <= state.pumpkinCoverPct * 1.8)
                .map((dx, pi) => (
                  <ellipse key={pi} cx={290 + dx} cy={groundY - 10} rx={15} ry={7} fill="#52A449" />
                ))}
              <path
                d={`M 290 ${groundY} L 245 ${cmDown(state.pumpkinRootCm)} M 290 ${groundY} L 335 ${cmDown(state.pumpkinRootCm)} M 290 ${groundY} L 290 ${cmDown(state.pumpkinRootCm)}`}
                stroke="#B8E09A"
                strokeWidth={1.4}
                fill="none"
              />
            </g>
          )}

          {mode === 'monocrop' && day >= 25 && (
            <text x={290} y={groundY - 10} textAnchor="middle" fill="#FFBBA8" fontSize={10.5} fontWeight={700}>
              Sunlit bare inter-row ({state.bareSunlitSoilPct}% unshaded)
            </text>
          )}
          {state.noduleActive && (
            <text x={546} y={groundY + 52} textAnchor="end" fill="#FFC4D0" fontSize={10} fontWeight={700}>
              Active N nodules
            </text>
          )}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Maize / bean height</span>
          <span className={styles.metricValue}>
            {state.maizeHeightCm} cm / {mode === 'guild' ? `${state.beanHeightCm} cm` : '—'}
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Ground shaded</span>
          <span className={styles.metricValue}>{state.lightCapturedPct}% PAR</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Root tiers used</span>
          <span className={styles.metricValue}>
            {mode === 'guild' ? `24 / 54 / ${state.maizeRootCm} cm` : `${state.maizeRootCm} cm single tier`}
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Symbiotic bean N</span>
          <span className={styles.metricValue}>{mode === 'guild' ? `~${state.nitrogenFixedKgHa} kg/ha` : '0 kg/ha'}</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${mode === 'guild' ? styles.verdictGood : styles.verdictWarn}`}>
        {mode === 'guild'
          ? `Maize sown 2 weeks early gives climbing beans a living trellis; pumpkin leaves shade ${state.pumpkinCoverPct}% of the bed floor against weeds and evaporation while roots feed in three separate soil depths.`
          : `Single-tier maize leaves ${state.bareSunlitSoilPct}% of sunlight hitting bare soil between rows — driving weed germination and moisture loss while drawing nitrogen from one depth without legume replacement.`}
      </p>
    </section>
  );
}

// ── 1D: A-Frame Contour Level Calibration & Walk Lab ────────────────────────────────────────────

export function AFrameContourLab() {
  const [calibStep, setCalibStep] = useState<1 | 2 | 3>(1);
  const [flipEachStep, setFlipEachStep] = useState(true);
  const [markBiasMm, setMarkBiasMm] = useState(3.5);

  const walk = computeContourWalk(markBiasMm, flipEachStep, 10);

  // Peg chart coords: x from 260..538 (0..20 m), y centre true level = 128, 1 cm = 4.2 px
  const pegX = (step: number) => 262 + (step / 10) * 274;
  const pegY = (elevCm: number) => Math.max(44, Math.min(216, 128 - elevCm * 4.2));
  const walkPts = walk.pegs.map((p) => `${pegX(p.step).toFixed(1)},${pegY(p.elevationCm).toFixed(1)}`).join(' ');

  // Left panel: A-frame calibration geometry on 6° sloped patch
  const m1Offset = -11;
  const m2Offset = 11;
  const plumbX = calibStep === 1 ? 122 + m1Offset : calibStep === 2 ? 122 + m2Offset : 122;

  const verdictTone =
    walk.waterBehaviour === 'level-soak'
      ? styles.verdictGood
      : walk.waterBehaviour === 'slight-flow'
        ? styles.verdictWarn
        : styles.verdictBad;

  return (
    <section className={styles.card} aria-label="Interactive A-frame calibration and hillside contour pegging simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Contour surveying</span>
          <h3 className={`font-display ${styles.title}`}>Calibrate an A-frame and walk 20 m of true contour</h3>
          <p className={styles.sub}>
            First find true level on sloped ground in two flips, then test why flipping legs end-over-end cancels out small mark errors along a swale.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.controlRow}>
          <div className={styles.chips} role="group" aria-label="A-frame calibration steps">
            <button
              type="button"
              onClick={() => setCalibStep(1)}
              aria-pressed={calibStep === 1}
              className={`${styles.chip} ${calibStep === 1 ? styles.chipActive : ''}`}
            >
              <Triangle size={14} aria-hidden />
              1. Mark first hang
            </button>
            <button
              type="button"
              onClick={() => setCalibStep(2)}
              aria-pressed={calibStep === 2}
              className={`${styles.chip} ${calibStep === 2 ? styles.chipActive : ''}`}
            >
              <RotateCcw size={14} aria-hidden />
              2. Swap legs 180°
            </button>
            <button
              type="button"
              onClick={() => setCalibStep(3)}
              aria-pressed={calibStep === 3}
              className={`${styles.chip} ${calibStep === 3 ? styles.chipActive : ''}`}
            >
              3. Cut midpoint notch
            </button>
          </div>
        </div>

        <div className={styles.controlRow}>
          <div className={styles.chips} role="group" aria-label="Hillside pegging method">
            <button
              type="button"
              onClick={() => setFlipEachStep(true)}
              aria-pressed={flipEachStep}
              className={`${styles.chip} ${flipEachStep ? styles.chipActive : ''}`}
            >
              Flip legs end-over-end (A–B then B–A)
            </button>
            <button
              type="button"
              onClick={() => setFlipEachStep(false)}
              aria-pressed={!flipEachStep}
              className={`${styles.chip} ${!flipEachStep ? styles.chipActive : ''}`}
            >
              Slide without flipping (error compounds)
            </button>
          </div>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="aframe-bias-range" className={styles.sliderLabel}>
            <span>Crossbar mark or reading bias</span>
            <span className={styles.sliderVal}>{markBiasMm.toFixed(1)} mm off centre</span>
          </label>
          <input
            id="aframe-bias-range"
            type="range"
            min={0}
            max={8}
            step={0.5}
            value={markBiasMm}
            onChange={(e) => setMarkBiasMm(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 242" className={styles.svg} role="img" aria-label="A-frame plumb calibration and 10-step hillside contour elevation profile">
          <rect x={0} y={0} width={560} height={242} fill="#182118" />

          {/* Left panel: A-frame calibration on sloped ground */}
          <text x={18} y={22} fill="#F5EFE0" fontSize={11} fontWeight={700}>
            Calibration ({calibStep === 3 ? 'level ground' : '6° test slope'})
          </text>
          <line
            x1={26}
            y1={calibStep === 3 ? 196 : calibStep === 1 ? 186 : 204}
            x2={218}
            y2={calibStep === 3 ? 196 : calibStep === 1 ? 204 : 186}
            stroke="#8E7352"
            strokeWidth={3}
          />
          {/* Pegs */}
          <rect x={54} y={182} width={5} height={18} fill="#F2C14E" />
          <rect x={185} y={182} width={5} height={18} fill="#F2C14E" />
          {/* A-frame poles */}
          <line x1={122} y1={52} x2={56} y2={192} stroke="#D9BC82" strokeWidth={4} strokeLinecap="round" />
          <line x1={122} y1={52} x2={188} y2={192} stroke="#B89348" strokeWidth={4} strokeLinecap="round" />
          {/* Crossbar */}
          <line x1={76} y1={142} x2={168} y2={142} stroke="#C9A96E" strokeWidth={4} />
          {/* Marks M1, M2 and true centre */}
          <line x1={122 + m1Offset} y1={136} x2={122 + m1Offset} y2={148} stroke="#8ECAE6" strokeWidth={2} />
          {calibStep >= 2 && (
            <line x1={122 + m2Offset} y1={136} x2={122 + m2Offset} y2={148} stroke="#8ECAE6" strokeWidth={2} />
          )}
          {calibStep === 3 && (
            <line x1={122} y1={133} x2={122} y2={151} stroke="#7AE582" strokeWidth={2.8} />
          )}
          {/* Plumb cord & stone */}
          <line x1={122} y1={52} x2={plumbX} y2={166} stroke="#F5EFE0" strokeWidth={1.5} />
          <circle cx={plumbX} cy={170} r={5.5} fill="#E07A5F" />
          <text x={50} y={222} fill="#D6CEB8" fontSize={10}>
            {calibStep === 1
              ? 'Step 1: Pencil mark 1 where cord crosses bar'
              : calibStep === 2
                ? 'Step 2: Swap legs on same pegs → mark 2'
                : 'Step 3: Halfway between marks = true level'}
          </text>

          {/* Divider */}
          <line x1={238} y1={16} x2={238} y2={226} stroke="#324232" strokeWidth={1} />

          {/* Right panel: 20 m contour walk (10 steps of 2 m) */}
          <text x={254} y={22} fill="#F5EFE0" fontSize={11} fontWeight={700}>
            10-step swale line across 20 m ({flipEachStep ? 'flipped each step' : 'not flipped'})
          </text>
          {/* True level reference line */}
          <line x1={258} y1={128} x2={542} y2={128} stroke="#7AE582" strokeWidth={1.3} strokeDasharray="5 4" />
          <text x={542} y={122} textAnchor="end" fill="#AEE8A4" fontSize={9.5}>
            True level (0 cm)
          </text>

          {/* Walked peg elevation polyline */}
          <polyline
            fill="none"
            stroke={walk.waterBehaviour === 'erosion-breach' ? '#E07A5F' : '#F2C14E'}
            strokeWidth={2.6}
            points={walkPts}
          />
          {walk.pegs.map((p) => (
            <circle
              key={p.step}
              cx={pegX(p.step)}
              cy={pegY(p.elevationCm)}
              r={3.2}
              fill={walk.waterBehaviour === 'erosion-breach' ? '#E07A5F' : '#F2C14E'}
            />
          ))}

          <text x={262} y={224} fill="#D6CEB8" fontSize={10} fontFamily="monospace">
            0 m start
          </text>
          <text x={400} y={224} textAnchor="middle" fill="#D6CEB8" fontSize={10} fontFamily="monospace">
            10 m
          </text>
          <text x={538} y={224} textAnchor="end" fill="#D6CEB8" fontSize={10} fontFamily="monospace">
            20 m ({walk.finalDriftCm > 0 ? '+' : ''}
            {walk.finalDriftCm.toFixed(1)} cm)
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Mark bias</span>
          <span className={styles.metricValue}>{markBiasMm.toFixed(1)} mm</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>End drift at 20 m</span>
          <span className={styles.metricValue}>
            {walk.finalDriftCm > 0 ? '+' : ''}
            {walk.finalDriftCm.toFixed(1)} cm
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Swale water behaviour</span>
          <span className={styles.metricValue}>
            {walk.waterBehaviour === 'level-soak'
              ? 'Spreads & soaks evenly'
              : walk.waterBehaviour === 'slight-flow'
                ? 'Pools toward one end'
                : 'Runs & breaches berm'}
          </span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {flipEachStep
          ? `Flipping the A-frame end-over-end turns a ${markBiasMm.toFixed(1)} mm mark error into tiny alternating zig-zags that cancel out to ${walk.finalDriftCm.toFixed(1)} cm at 20 m — storm water sits level and soaks in.`
          : `Without flipping, a ${markBiasMm.toFixed(1)} mm mark error tilts every 2 m step the same way, dropping ${Math.abs(walk.finalDriftCm).toFixed(1)} cm over 20 m — turning your swale into a drain that scours and breaches at the low end.`}
      </p>
    </section>
  );
}

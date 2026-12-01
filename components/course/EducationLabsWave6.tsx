'use client';

import { useState } from 'react';
import {
  Droplets,
  FlaskConical,
  Flower2,
  Layers,
  PackageCheck,
  Recycle,
  ShieldAlert,
  Sprout,
  Store,
  Thermometer,
} from 'lucide-react';
import {
  computeBeeForageState,
  computeEcologyCycleState,
  computeGreywaterState,
  computeMarketCoopState,
  computeSeedSavingState,
  computeSoilJarState,
  type EcologyFlowMode,
  type GreywaterSoapKind,
  type JarElapsedStage,
  type MarketChannel,
  type SeedVarietyKind,
} from '@/lib/education-labs-wave6';
import styles from './EducationLabs.module.css';

// ── 6A: Soil Jar Settling, Wet Ribbon & Water-Holding Texture Lab ───────────────────────────────

export function SoilJarTextureLab() {
  const [sandPct, setSandPct] = useState(44);
  const [siltPct, setSiltPct] = useState(34);
  const [humusFloat, setHumusFloat] = useState(true);
  const [elapsedStage, setElapsedStage] = useState<JarElapsedStage>('24hr');

  const state = computeSoilJarState(sandPct, siltPct, humusFloat, elapsedStage);

  const applySample = (sand: number, silt: number, humus: boolean) => {
    setSandPct(sand);
    setSiltPct(silt);
    setHumusFloat(humus);
    setElapsedStage('24hr');
  };

  // Jar column geometry: interior x: 46..166, y: 40..204 (164 px total column: bottom 110 px sediment, top 54 px water)
  const jarTop = 44;
  const jarBot = 204;
  const sedMaxH = 114;
  const sandH = (state.sandVisiblePct / 100) * sedMaxH;
  const siltH = (state.siltVisiblePct / 100) * sedMaxH;
  const clayH = (state.clayVisiblePct / 100) * sedMaxH;

  const sandY = jarBot - sandH;
  const siltY = sandY - siltH;
  const clayY = siltY - clayH;

  const ribbonPx = Math.min(188, state.ribbonLengthCm * 26);

  return (
    <section className={styles.card} aria-label="Interactive soil jar settling and ribbon texture lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Soil jar &amp; ribbon test</span>
          <h3 className={`font-display ${styles.title}`}>Shaken soil jar test: sand, silt, clay &amp; water-holding sponge</h3>
          <p className={styles.sub}>
            Pick a soil sample or adjust sand and silt shares, step through settling time (1 min → 2 hr → 24 hr), and see the wet-ribbon length and root water bank.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Soil sample presets">
          <button
            type="button"
            onClick={() => applySample(78, 12, false)}
            aria-pressed={state.textureClass === 'sandy' && !humusFloat}
            className={`${styles.chip} ${state.textureClass === 'sandy' && !humusFloat ? styles.chipActive : ''}`}
          >
            Course sand (low water bank)
          </button>
          <button
            type="button"
            onClick={() => applySample(44, 34, true)}
            aria-pressed={state.textureClass === 'loam' && humusFloat}
            className={`${styles.chip} ${state.textureClass === 'loam' && humusFloat ? styles.chipActive : ''}`}
          >
            <Layers size={14} aria-hidden />
            Balanced garden loam
          </button>
          <button
            type="button"
            onClick={() => applySample(20, 26, false)}
            aria-pressed={state.textureClass === 'heavy-clay'}
            className={`${styles.chip} ${state.textureClass === 'heavy-clay' ? styles.chipActive : ''}`}
          >
            Heavy valley clay
          </button>
          <button
            type="button"
            onClick={() => setHumusFloat((v) => !v)}
            aria-pressed={humusFloat}
            className={`${styles.chip} ${humusFloat ? styles.chipActive : ''}`}
          >
            <Sprout size={14} aria-hidden />
            {humusFloat ? 'Compost humus: Rich' : 'Compost humus: Low'}
          </button>
        </div>

        <div className={styles.chips} role="group" aria-label="Jar settling time stages">
          {(
            [
              { id: 'shaken', label: 'Just shaken' },
              { id: '1min', label: '1 min (sand drops)' },
              { id: '2hr', label: '2 hrs (silt drops)' },
              { id: '24hr', label: '24 hrs (clay clear)' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setElapsedStage(st.id)}
              aria-pressed={elapsedStage === st.id}
              className={`${styles.chip} ${elapsedStage === st.id ? styles.chipActive : ''}`}
            >
              <FlaskConical size={14} aria-hidden />
              {st.label}
            </button>
          ))}
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="jar-sand-range" className={styles.sliderLabel}>
            <span>Sand share (1-min bottom layer)</span>
            <span className={styles.sliderVal}>
              {state.sandPct}% sand · {state.siltPct}% silt · {state.clayPct}% clay
            </span>
          </label>
          <input
            id="jar-sand-range"
            type="range"
            min={12}
            max={82}
            step={2}
            value={sandPct}
            onChange={(e) => setSandPct(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 238" className={styles.svg} role="img" aria-label="Soil glass jar showing sand, silt and clay settling bands plus wet soil ribbon test">
          <rect width={560} height={238} fill="#141E16" />

          {/* Left: Glass jar cylinder */}
          <rect x={44} y={jarTop} width={120} height={jarBot - jarTop} rx={12} fill="#1B2A26" stroke="#8CA89A" strokeWidth={2} />
          <rect x={60} y={32} width={88} height={14} rx={4} fill="#5C4D3C" stroke="#D6CEB8" strokeWidth={1.2} />

          {/* Suspended muddy water opacity */}
          <rect
            x={46}
            y={jarTop + 4}
            width={116}
            height={jarBot - jarTop - 6}
            rx={10}
            fill="#8D6E48"
            fillOpacity={state.turbidityOpacity}
          />

          {/* Floating organic humus at meniscus once settling starts */}
          {humusFloat && elapsedStage !== 'shaken' && (
            <g>
              <rect x={48} y={jarTop + 14} width={112} height={7} rx={3} fill="#2A1D12" stroke="#6E5238" strokeWidth={1} />
              <text x={180} y={jarTop + 21} fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
                Floating dark humus
              </text>
            </g>
          )}

          {/* Settled Sand, Silt & Clay bands */}
          {clayH > 0.5 && <rect x={46} y={clayY} width={116} height={clayH} fill="#B67652" />}
          {siltH > 0.5 && <rect x={46} y={siltY} width={116} height={siltH} fill="#9C8458" />}
          {sandH > 0.5 && <rect x={46} y={sandY} width={116} height={sandH} rx={3} fill="#DFBE7D" />}

          {/* Labels beside jar */}
          <text x={180} y={Math.max(92, clayY + clayH / 2 + 4)} fill="#F29E85" fontSize={12} fontFamily="sans-serif">
            Clay (24 hr): {state.clayVisiblePct}%
          </text>
          <text x={180} y={Math.max(134, siltY + siltH / 2 + 4)} fill="#E2CFA0" fontSize={12} fontFamily="sans-serif">
            Silt (2 hr): {state.siltVisiblePct}%
          </text>
          <text x={180} y={Math.max(176, sandY + sandH / 2 + 4)} fill="#F2C14E" fontSize={12} fontFamily="sans-serif">
            Sand (1 min): {state.sandVisiblePct}%
          </text>

          {/* Right: Wet Ribbon Test & Moisture Bars */}
          <text x={324} y={36} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Wet squeeze ribbon length
          </text>
          <rect x={324} y={50} width={210} height={18} rx={9} fill="#233227" />
          <rect x={324} y={50} width={ribbonPx} height={18} rx={9} fill={state.ribbonLengthCm > 5 ? '#E07A5F' : state.ribbonLengthCm >= 2.2 ? '#8FD694' : '#F2C14E'} />
          <text x={324} y={88} fill="#E7E0CE" fontSize={12} fontFamily="monospace">
            {state.ribbonLengthCm.toFixed(1)} cm ribbon — {state.textureLabel}
          </text>

          <text x={324} y={128} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Plant-available water store
          </text>
          <rect x={324} y={140} width={210} height={14} rx={7} fill="#233227" />
          <rect x={324} y={140} width={Math.min(210, (state.availableWaterMmPerM / 210) * 210)} height={14} rx={7} fill="#76C7E8" />
          <text x={324} y={173} fill="#9EC5E5" fontSize={12} fontFamily="monospace">
            {state.availableWaterMmPerM} mm per metre root depth
          </text>

          <text x={324} y={206} fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            Drainage soak rate: {state.infiltrationMmPerHr} mm/hr
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Texture class</span>
          <span className={styles.metricValue}>{state.textureLabel}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Wet ribbon feel</span>
          <span className={styles.metricValue}>{state.ribbonLengthCm.toFixed(1)} cm</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Available soil water</span>
          <span className={styles.metricValue}>{state.availableWaterMmPerM} mm/m</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${state.textureClass === 'loam' || humusFloat ? styles.verdictGood : styles.verdictWarn}`}>
        {elapsedStage !== '24hr'
          ? 'Wait a full 24 hours for microscopic clay platelets to settle out so the true silt-to-clay division is visible — then rub wet soil between thumb and finger to confirm the ribbon.'
          : state.textureClass === 'sandy'
            ? `Gritty sand drains fast (${state.infiltrationMmPerHr} mm/hr) but holds only ${state.availableWaterMmPerM} mm/m of water. Dark compost humus + surface mulch turns sand into a dark holding sponge.`
            : state.textureClass === 'heavy-clay'
              ? `Sticky clay forms a ${state.ribbonLengthCm.toFixed(1)} cm ribbon and drains slowly (${state.infiltrationMmPerHr} mm/hr). Coarse woody mulch, gypsum/compost and raised beds open air channels without digging.`
              : `Balanced ${state.sandPct}/${state.siltPct}/${state.clayPct} loam holds ${state.availableWaterMmPerM} mm/m while still draining cleanly (${state.infiltrationMmPerHr} mm/hr).`}
      </p>
    </section>
  );
}

// ── 6B: Greywater Mulch Basin & Detergent Safety Lab ─────────────────────────────────────────────

export function GreywaterMulchBasinLab() {
  const [soapKind, setSoapKind] = useState<GreywaterSoapKind>('biodegradable-ash');
  const [dailyLitres, setDailyLitres] = useState(80);
  const [mulchBasinM2, setMulchBasinM2] = useState(4.0);

  const state = computeGreywaterState(soapKind, dailyLitres, mulchBasinM2);
  const safe = state.soilSafety === 'safe-biological' && state.moistureStatus === 'balanced-soak';
  const verdictTone =
    state.soilSafety === 'toxic-salt-kill' ? styles.verdictBad : safe ? styles.verdictGood : styles.verdictWarn;

  return (
    <section className={styles.card} aria-label="Interactive homestead greywater mulch basin simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Safe greywater reuse</span>
          <h3 className={`font-display ${styles.title}`}>Washing water to fruit-tree mulch basin: trap, biofilter &amp; soap check</h3>
          <p className={styles.sub}>
            Size a sunken woodchip basin for daily bathing and laundry water, check soap chemistry, and confirm how many banana and pawpaw stools stay watered safely.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Soap and detergent choice">
          <button
            type="button"
            onClick={() => setSoapKind('biodegradable-ash')}
            aria-pressed={soapKind === 'biodegradable-ash'}
            className={`${styles.chip} ${soapKind === 'biodegradable-ash' ? styles.chipActive : ''}`}
          >
            <Droplets size={14} aria-hidden />
            Low-sodium biodegradable soap / wash water
          </button>
          <button
            type="button"
            onClick={() => setSoapKind('bleach-borax')}
            aria-pressed={soapKind === 'bleach-borax'}
            className={`${styles.chip} ${soapKind === 'bleach-borax' ? styles.chipActive : ''}`}
          >
            <ShieldAlert size={14} aria-hidden />
            Bleach, borax or harsh powder
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="gw-litres-range" className={styles.sliderLabel}>
            <span>Daily household greywater flow</span>
            <span className={styles.sliderVal}>{state.dailyLitres} L / day</span>
          </label>
          <input
            id="gw-litres-range"
            type="range"
            min={40}
            max={200}
            step={10}
            value={dailyLitres}
            onChange={(e) => setDailyLitres(Number(e.target.value))}
            className={styles.range}
          />
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="gw-basin-range" className={styles.sliderLabel}>
            <span>Woodchip &amp; banana mulch basin area</span>
            <span className={styles.sliderVal}>
              {state.mulchBasinM2.toFixed(1)} m² ({state.hydraulicLoadLPerM2} L/m²/day)
            </span>
          </label>
          <input
            id="gw-basin-range"
            type="range"
            min={1.5}
            max={8.0}
            step={0.5}
            value={mulchBasinM2}
            onChange={(e) => setMulchBasinM2(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 228" className={styles.svg} role="img" aria-label="Cross-section from kitchen drum grease trap into buried gravel biofilter and banana mulch basin">
          <rect width={560} height={154} fill="#141F1A" />
          <rect y={154} width={560} height={74} fill="#362619" />

          {/* Step 1: Surge & grease drum */}
          <rect x={24} y={96} width={72} height={66} rx={6} fill="#3B4D54" stroke="#9EC5E5" strokeWidth={1.6} />
          <text x={60} y={84} textAnchor="middle" fill="#F5EFE3" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            1. Grease trap
          </text>
          <text x={60} y={134} textAnchor="middle" fill="#9EC5E5" fontSize={12} fontFamily="monospace">
            {state.dailyLitres}L/d
          </text>

          {/* Pipe to mulch basin */}
          <line x1={96} y1={134} x2={182} y2={152} stroke={state.soilSafety === 'safe-biological' ? '#76C7E8' : '#E07A5F'} strokeWidth={6} strokeLinecap="round" />

          {/* Step 2: Covered coarse woodchip & gravel basin */}
          <path d="M 180 154 L 200 188 L 410 188 L 430 154 Z" fill={state.soilSafety === 'safe-biological' ? '#58442C' : '#6A3228'} stroke="#D6CEB8" strokeWidth={1.4} />
          <text x={305} y={175} textAnchor="middle" fill="#F5EFE3" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            2. Buried mulch sponge ({state.hydraulicLoadLPerM2} L/m²/d)
          </text>

          {state.moistureStatus === 'waterlogged-ponding' && (
            <ellipse cx={305} cy={154} rx={92} ry={6} fill="rgba(224, 122, 95, 0.72)" />
          )}

          {/* Step 3: Banana stool & pawpaw feeding outside edges (above ground fruit) */}
          <g>
            <rect x={456} y={76} width={10} height={80} fill="#6E8B42" />
            <ellipse cx={444} cy={70} rx={32} ry={12} transform="rotate(-18 444 70)" fill={state.soilSafety === 'safe-biological' ? '#74B868' : '#967252'} />
            <ellipse cx={476} cy={72} rx={32} ry={12} transform="rotate(16 476 72)" fill={state.soilSafety === 'safe-biological' ? '#8FD694' : '#967252'} />
            <text x={460} y={40} textAnchor="middle" fill="#A8D88A" fontSize={12} fontWeight={700} fontFamily="sans-serif">
              3. Banana / pawpaw
            </text>
          </g>

          <text x={24} y={214} fill="#E9D8A6" fontSize={12} fontFamily="sans-serif">
            Never pond on soil surface or pour onto raw lettuce, spinach, carrots or onions.
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Basin loading rate</span>
          <span className={styles.metricValue}>
            {state.hydraulicLoadLPerM2} L/m²/day ({state.moistureStatus === 'balanced-soak' ? 'aerated' : 'ponding!'})
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Dry-season water saved</span>
          <span className={styles.metricValue}>{state.monthlyWaterRecoveredL.toLocaleString('en-GB')} L/mo</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Fruit stools watered</span>
          <span className={styles.metricValue}>{state.bananasSupported} banana/pawpaw stools</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.soilSafety === 'toxic-salt-kill'
          ? 'Chlorine bleach, borax and harsh laundry salts burn soil microbes and seal clay pores — switch to low-sodium biodegradable soap before piping bath/rinse water into the banana basin.'
          : state.moistureStatus === 'waterlogged-ponding'
            ? `At ${state.hydraulicLoadLPerM2} L/m²/day, the basin stays saturated and smells sour. Widen the woodchip mulch trench past ${(state.dailyLitres / 26).toFixed(1)} m² so oxygen reaches microbes.`
            : `Cleanly routed through a kitchen grease trap and distributed under dry woodchips, ${state.dailyLitres} L/day waters ${state.bananasSupported} heavy-feeding fruit stools through dry winters.`}
      </p>
    </section>
  );
}

// ── 6C: Southern African Bee Forage & Winter Dearth Calendar Lab ─────────────────────────────────

export function BeeForageCalendarLab() {
  const [month, setMonth] = useState(6);
  const [winterAloes, setWinterAloes] = useState(true);
  const [pesticideFree, setPesticideFree] = useState(true);
  const [waterDish, setWaterDish] = useState(true);

  const state = computeBeeForageState(month, winterAloes, pesticideFree, waterDish);
  const verdictTone =
    state.abscondingRisk === 'poisoned'
      ? styles.verdictBad
      : state.abscondingRisk === 'high-dearth'
        ? styles.verdictWarn
        : styles.verdictGood;

  return (
    <section className={styles.card} aria-label="Interactive Southern African bee forage calendar and winter dearth simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Honeybees &amp; pollination</span>
          <h3 className={`font-display ${styles.title}`}>Year-round bee forage: bridging May–July winter dearth with aloes</h3>
          <p className={styles.sub}>
            Scrub across the 12 months and toggle winter-flowering aloes, shallow pebble water dishes, and chemical spray to see hive strength and pumpkin/fruit pollination.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Bee forage habitat controls">
          <button
            type="button"
            onClick={() => setWinterAloes((v) => !v)}
            aria-pressed={winterAloes}
            className={`${styles.chip} ${winterAloes ? styles.chipActive : ''}`}
          >
            <Flower2 size={14} aria-hidden />
            {winterAloes ? 'Winter aloes (May–Jul): Planted' : 'No winter nectar plants'}
          </button>
          <button
            type="button"
            onClick={() => setWaterDish((v) => !v)}
            aria-pressed={waterDish}
            className={`${styles.chip} ${waterDish ? styles.chipActive : ''}`}
          >
            <Droplets size={14} aria-hidden />
            {waterDish ? 'Pebble water dish: Filled' : 'No landing water dish'}
          </button>
          <button
            type="button"
            onClick={() => setPesticideFree((v) => !v)}
            aria-pressed={pesticideFree}
            className={`${styles.chip} ${pesticideFree ? styles.chipActive : ''}`}
          >
            {pesticideFree ? 'Spray-free flowering beds' : 'Insecticide sprayed in bloom'}
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="bee-month-range" className={styles.sliderLabel}>
            <span>Inspect month of the year</span>
            <span className={styles.sliderVal}>
              {state.monthName} · {state.activeBloomLabel}
            </span>
          </label>
          <input
            id="bee-month-range"
            type="range"
            min={1}
            max={12}
            step={1}
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 228" className={styles.svg} role="img" aria-label="Twelve-month nectar flow bar chart showing summer peak and winter aloe dearth bridge">
          <rect width={560} height={228} fill="#161D15" />

          <text x={24} y={26} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Monthly nectar &amp; pollen score (starvation dearth below 30)
          </text>

          {/* Starvation dearth floor line at score 30 */}
          <line x1={24} y1={144} x2={536} y2={144} stroke="#E07A5F" strokeDasharray="5 4" strokeWidth={1.3} />
          <text x={534} y={138} textAnchor="end" fill="#F29E85" fontSize={12} fontFamily="monospace">
            Dearth threshold (30)
          </text>

          {state.nectarCurve.map((val, idx) => {
            const bx = 28 + idx * 42;
            const barH = Math.max(8, (val / 100) * 140);
            const by = 186 - barH;
            const isSel = idx + 1 === state.month;
            const isWinter = idx >= 4 && idx <= 6;
            const fill = !pesticideFree ? '#C85A32' : val < 30 ? '#E07A5F' : isWinter ? '#F2C14E' : '#8FD694';
            return (
              <g key={idx}>
                <rect
                  x={bx}
                  y={by}
                  width={30}
                  height={barH}
                  rx={4}
                  fill={fill}
                  fillOpacity={isSel ? 1 : 0.72}
                  stroke={isSel ? '#FFFFFF' : 'none'}
                  strokeWidth={2}
                />
                <text x={bx + 15} y={206} textAnchor="middle" fill={isSel ? '#F2C14E' : '#D6CEB8'} fontSize={12} fontFamily="monospace">
                  {['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'][idx]}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>{state.monthName} nectar flow</span>
          <span className={styles.metricValue}>{state.monthNectarIndex} / 100</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Colony brood strength</span>
          <span className={styles.metricValue}>{state.colonyStrengthPct}%</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Pumpkin &amp; fruit set gain</span>
          <span className={styles.metricValue}>+{state.fruitSetBoostPct}% yield</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.abscondingRisk === 'poisoned'
          ? 'Systemic insecticides on open blossom wipe out foraging bees within hours and leave pumpkin, pawpaw and fruit blossoms unpollinated.'
          : state.abscondingRisk === 'high-dearth'
            ? 'Nectar collapses in May–July below 30, causing colonies to abscond just before spring fruit trees bloom. Plant hardy winter-flowering aloes along fence lines.'
            : 'Winter aloes and a shallow pebble water dish carry strong foraging colonies right through winter dry spells, lifting spring orchard and pumpkin fruit set by up to +58%.'}
      </p>
    </section>
  );
}

// ── 6D: Ecological Energy Pyramid & Closed-Loop Nutrient Cycling Lab ─────────────────────────────

export function EcologyClosedLoopLab() {
  const [mode, setMode] = useState<EcologyFlowMode>('closed-permaculture');
  const [selectedLevel, setSelectedLevel] = useState<1 | 2 | 3 | 4>(3);

  const state = computeEcologyCycleState(mode, selectedLevel);
  const activeTier = state.tiers.find((t) => t.level === selectedLevel) ?? state.tiers[0];

  return (
    <section className={styles.card} aria-label="Interactive ecological energy pyramid and closed-loop nutrient lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Ecological pyramid &amp; Share</span>
          <h3 className={`font-display ${styles.title}`}>Produce no waste: 10% trophic pyramid &amp; closed nutrient loop</h3>
          <p className={styles.sub}>
            Switch between a closed permaculture farm loop and a linear external-input farm, then tap any pyramid tier to inspect energy transfer (1,000 → 100 → 10 → 1 kcal).
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Farm ecological loop design">
          <button
            type="button"
            onClick={() => setMode('closed-permaculture')}
            aria-pressed={mode === 'closed-permaculture'}
            className={`${styles.chip} ${mode === 'closed-permaculture' ? styles.chipActive : ''}`}
          >
            <Recycle size={14} aria-hidden />
            Closed-loop farm (compost, manure, predators)
          </button>
          <button
            type="button"
            onClick={() => setMode('linear-input')}
            aria-pressed={mode === 'linear-input'}
            className={`${styles.chip} ${mode === 'linear-input' ? styles.chipActive : ''}`}
          >
            Linear plough &amp; spray farm (nutrients wash out)
          </button>
        </div>

        <div className={styles.chips} role="group" aria-label="Inspect trophic tier">
          {state.tiers.map((tier) => (
            <button
              key={tier.level}
              type="button"
              onClick={() => setSelectedLevel(tier.level)}
              aria-pressed={selectedLevel === tier.level}
              className={`${styles.chip} ${selectedLevel === tier.level ? styles.chipActive : ''}`}
            >
              Tier {tier.level}: {tier.energyKcal} kcal
            </button>
          ))}
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 228" className={styles.svg} role="img" aria-label="Four-tier ecological energy pyramid next to closed-loop recycling meter">
          <rect width={560} height={228} fill="#141E16" />

          <text x={20} y={24} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            10% Energy Pyramid (tap tiers above)
          </text>

          {/* Pyramid stacked top-down (Tier 4 at top -> Tier 1 at base) */}
          {[...state.tiers].reverse().map((tier, idx) => {
            const barW = Math.max(24, (tier.widthPct / 100) * 240);
            const x = 148 - barW / 2;
            const y = 44 + idx * 42;
            const isSel = tier.level === selectedLevel;
            const cols: Record<number, string> = { 4: '#F2C14E', 3: '#9EC5E5', 2: '#78B67D', 1: '#4D8B55' };
            return (
              <g key={tier.level}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={34}
                  rx={6}
                  fill={cols[tier.level]}
                  stroke={isSel ? '#FFFFFF' : '#141E16'}
                  strokeWidth={isSel ? 2.4 : 1}
                />
                <text x={148} y={y + 21} textAnchor="middle" fill="#111A13" fontSize={12} fontWeight={700} fontFamily="monospace">
                  T{tier.level}: {tier.energyKcal} kcal
                </text>
              </g>
            );
          })}

          {/* Right side: Closed-loop return vs nutrient leak */}
          <text x={312} y={24} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Soil &amp; organic matter fate
          </text>

          <text x={312} y={62} fill="#8FD694" fontSize={12} fontFamily="sans-serif">
            Returned to beds &amp; livestock: {state.recycledNutrientsPct}%
          </text>
          <rect x={312} y={70} width={224} height={14} rx={7} fill="#233227" />
          <rect x={312} y={70} width={(state.recycledNutrientsPct / 100) * 224} height={14} rx={7} fill="#8FD694" />

          <text x={312} y={114} fill="#F29E85" fontSize={12} fontFamily="sans-serif">
            Burned, dumped or washed away: {state.leachedWastePct}%
          </text>
          <rect x={312} y={122} width={224} height={14} rx={7} fill="#233227" />
          <rect x={312} y={122} width={(state.leachedWastePct / 100) * 224} height={14} rx={7} fill="#E07A5F" />

          <text x={312} y={172} fill="#F2C14E" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            {activeTier.name}
          </text>
          <text x={312} y={192} fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
            {activeTier.examples}
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Nutrients recycled on-site</span>
          <span className={styles.metricValue}>{state.recycledNutrientsPct}% retained</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>External fertiliser need</span>
          <span className={styles.metricValue}>{state.boughtFertiliserKgPct}% of baseline</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Predator stability</span>
          <span className={styles.metricValue}>{state.pestRegulation === 'self-regulated' ? 'Balanced tiers 1–4' : 'Predators wiped'}</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${mode === 'closed-permaculture' ? styles.verdictGood : styles.verdictBad}`}>
        {mode === 'closed-permaculture'
          ? 'Every tier takes roughly 10% of the energy below it — keeping rich habitats and zero poison preserves Tiers 3 and 4 (frogs, ladybirds, owls) while cycling 88% of fertility back to the soil.'
          : 'When broad-spectrum sprays wipe out predators and stalks are burned, 82% of fertility leaks off-farm and herbivore pests erupt unchecked without Tiers 3–4.'}
      </p>
    </section>
  );
}

// ── 6E: Seed-Saving Vault (Harrington's Rule, Ash Weevil Guard & Genetics) ──────────────────────

export function SeedSavingVaultLab() {
  const [moisturePct, setMoisturePct] = useState(7);
  const [tempC, setTempC] = useState(18);
  const [varietyKind, setVarietyKind] = useState<SeedVarietyKind>('open-pollinated');
  const [woodAshGuard, setWoodAshGuard] = useState(true);

  const state = computeSeedSavingState(moisturePct, tempC, varietyKind, woodAshGuard);
  const verdictTone =
    state.status === 'long-term-viable'
      ? styles.verdictGood
      : state.status === 'f1-segregation-warn'
        ? styles.verdictBad
        : styles.verdictWarn;

  return (
    <section className={styles.card} aria-label="Interactive seed-saving drying, weevil ash and genetics lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Seed sovereignty</span>
          <h3 className={`font-display ${styles.title}`}>Save healthy seed: moisture, cool jar storage, wood ash &amp; genetics</h3>
          <p className={styles.sub}>
            Test Harrington&apos;s drying rule (each 1% drier and 5 °C cooler doubles seed life), mix sieved wood ash against bean weevils, and compare open-pollinated landraces vs F1 hybrids.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Seed genetics and weevil guard">
          <button
            type="button"
            onClick={() => setVarietyKind('open-pollinated')}
            aria-pressed={varietyKind === 'open-pollinated'}
            className={`${styles.chip} ${varietyKind === 'open-pollinated' ? styles.chipActive : ''}`}
          >
            <PackageCheck size={14} aria-hidden />
            Open-pollinated / heirloom seed
          </button>
          <button
            type="button"
            onClick={() => setVarietyKind('f1-hybrid')}
            aria-pressed={varietyKind === 'f1-hybrid'}
            className={`${styles.chip} ${varietyKind === 'f1-hybrid' ? styles.chipActive : ''}`}
          >
            <ShieldAlert size={14} aria-hidden />
            Bought F1 hybrid packet seed
          </button>
          <button
            type="button"
            onClick={() => setWoodAshGuard((v) => !v)}
            aria-pressed={woodAshGuard}
            className={`${styles.chip} ${woodAshGuard ? styles.chipActive : ''}`}
          >
            {woodAshGuard ? 'Wood ash + airtight glass jar' : 'No ash, open sack'}
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="seed-moist-range" className={styles.sliderLabel}>
            <span>Seed moisture after shade drying</span>
            <span className={styles.sliderVal}>{state.moisturePct}% (snaps crisp &lt; 8%)</span>
          </label>
          <input
            id="seed-moist-range"
            type="range"
            min={5}
            max={14}
            step={1}
            value={moisturePct}
            onChange={(e) => setMoisturePct(Number(e.target.value))}
            className={styles.range}
          />
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="seed-temp-range" className={styles.sliderLabel}>
            <span>Storage cupboard temperature</span>
            <span className={styles.sliderVal}>{state.tempC} °C</span>
          </label>
          <input
            id="seed-temp-range"
            type="range"
            min={12}
            max={34}
            step={1}
            value={tempC}
            onChange={(e) => setTempC(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 220" className={styles.svg} role="img" aria-label="Seed storage life barometer and next-season harvest uniformity gauge">
          <rect width={560} height={220} fill="#161D15" />

          <text x={24} y={32} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Harrington&apos;s storage longevity ({state.moisturePct}% moisture · {state.tempC} °C)
          </text>
          <rect x={24} y={46} width={512} height={20} rx={10} fill="#243226" />
          <rect
            x={24}
            y={46}
            width={Math.max(12, (state.viabilityMonths / 96) * 512)}
            height={20}
            rx={10}
            fill={state.viabilityMonths >= 24 ? '#8FD694' : state.viabilityMonths >= 12 ? '#F2C14E' : '#E07A5F'}
          />
          <text x={24} y={88} fill="#E7E0CE" fontSize={12.5} fontFamily="monospace">
            Expected strong germination: {state.viabilityMonths} months
          </text>

          <text x={24} y={132} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Next season&apos;s harvest true-to-type rate
          </text>
          <rect x={24} y={146} width={512} height={18} rx={9} fill="#243226" />
          <rect
            x={24}
            y={146}
            width={(state.trueToTypePct / 100) * 512}
            height={18}
            rx={9}
            fill={varietyKind === 'open-pollinated' ? '#8FD694' : '#E07A5F'}
          />
          <text x={24} y={188} fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
            {varietyKind === 'open-pollinated'
              ? '98% true-to-type: select seed from your healthiest, early-bearing plants.'
              : '36% erratic F2 offspring: saved F1 hybrid seed splits into mixed poor traits.'}
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Germination shelf life</span>
          <span className={styles.metricValue}>{state.viabilityMonths} months</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>True-to-type traits</span>
          <span className={styles.metricValue}>{state.trueToTypePct}%</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Weevil &amp; mould protection</span>
          <span className={styles.metricValue}>{state.weevilRisk === 'protected' ? 'Protected (ash/sealed)' : 'Exposed to weevils!'}</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {varietyKind === 'f1-hybrid'
          ? 'Do not save seed from F1 hybrid packets — their grandchildren (F2) segregate into uneven, weaker plants. Save open-pollinated maize, pumpkins, cowpeas and morogo instead.'
          : state.viabilityMonths < 14
            ? 'Warm or damp storage slashes seed life down to a few months and breeds mould. Shade-dry until crisp (< 8% moisture), toss beans in fine cold wood ash, and seal in dry glass out of direct sun.'
            : `Crisp shade-dried open-pollinated seed coated with cold wood ash stays ${state.viabilityMonths} months viable in a cool cupboard — freeing the homestead from buying fresh packets each spring.`}
      </p>
    </section>
  );
}

// ── 6F: Community Market & Staggered Co-op Relay Lab ─────────────────────────────────────────────

export function MarketCoopRelayLab() {
  const [channel, setChannel] = useState<MarketChannel>('local-packhouse');
  const [coopStaggered, setCoopStaggered] = useState(true);
  const [weeklyKg, setWeeklyKg] = useState(60);

  const state = computeMarketCoopState(channel, coopStaggered, weeklyKg);

  return (
    <section className={styles.card} aria-label="Interactive community cooperative staggered harvest and sales simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Community food network</span>
          <h3 className={`font-display ${styles.title}`}>Coordinated 6-grower co-op relay vs same-week village glut</h3>
          <p className={styles.sub}>
            Compare six neighbouring growers planting simultaneously and flooding one market week against staggering sowings two weeks apart and sharing one transport run.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Coordination and sales channel">
          <button
            type="button"
            onClick={() => setCoopStaggered((v) => !v)}
            aria-pressed={coopStaggered}
            className={`${styles.chip} ${coopStaggered ? styles.chipActive : ''}`}
          >
            <Store size={14} aria-hidden />
            {coopStaggered ? '2-week staggered co-op relay: ON' : 'All 6 harvest same week (glut!)'}
          </button>
          {(
            [
              { id: 'farm-gate', label: 'Farm-gate bunches' },
              { id: 'bakkie-hawker', label: 'Bakkie buyer' },
              { id: 'local-packhouse', label: 'Shared town stall / school' },
            ] as const
          ).map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannel(ch.id)}
              aria-pressed={channel === ch.id}
              className={`${styles.chip} ${channel === ch.id ? styles.chipActive : ''}`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="coop-kg-range" className={styles.sliderLabel}>
            <span>Weekly harvest per grower (6 growers in cluster)</span>
            <span className={styles.sliderVal}>
              {state.weeklyKgPerGrower} kg each · {state.sellableKgTotal} kg sold total
            </span>
          </label>
          <input
            id="coop-kg-range"
            type="range"
            min={20}
            max={120}
            step={10}
            value={weeklyKg}
            onChange={(e) => setWeeklyKg(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 220" className={styles.svg} role="img" aria-label="6-grower delivery calendar showing steady weekly relay versus single-week gluts">
          <rect width={560} height={220} fill="#141D18" />

          <text x={24} y={26} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            6-grower cluster harvest schedule &amp; net return per grower
          </text>

          {[0, 1, 2, 3, 4, 5].map((gIdx) => {
            const y = 46 + gIdx * 24;
            const slotX = coopStaggered ? 120 + gIdx * 62 : 120;
            const slotW = coopStaggered ? 56 : 96;
            return (
              <g key={gIdx}>
                <text x={24} y={y + 14} fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
                  Grower {gIdx + 1}
                </text>
                <rect x={120} y={y + 2} width={380} height={16} rx={4} fill="#1F2D24" />
                <rect
                  x={slotX}
                  y={y + 2}
                  width={slotW}
                  height={16}
                  rx={4}
                  fill={coopStaggered ? '#8FD694' : '#E07A5F'}
                />
              </g>
            );
          })}

          <text x={24} y={205} fill={coopStaggered ? '#8FD694' : '#F29E85'} fontSize={12} fontFamily="monospace">
            {coopStaggered
              ? `Steady supply: R${state.grossPricePerKgR.toFixed(1)}/kg · ${state.spoilagePct}% spoil · R${state.netPerGrowerR} net/grower`
              : `Flooded Week 1: price drops to R${state.grossPricePerKgR.toFixed(1)}/kg · ${state.spoilagePct}% rots · R${state.netPerGrowerR} net`}
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Price realised</span>
          <span className={styles.metricValue}>R{state.grossPricePerKgR.toFixed(2)} / kg</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Unsold spoilage</span>
          <span className={styles.metricValue}>{state.spoilagePct}% lost</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Net take-home / grower</span>
          <span className={styles.metricValue}>R{state.netPerGrowerR}</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${coopStaggered ? styles.verdictGood : styles.verdictBad}`}>
        {coopStaggered
          ? `Staggering planting dates across six neighbours keeps fresh produce arriving every week, holds R${state.grossPricePerKgR.toFixed(2)}/kg instead of crashing prices, and splits R${state.transportCostTotalR} transport cleanly.`
          : `When all six gardens harvest spinach or cabbage the same week, local buyers cut prices to R${state.grossPricePerKgR.toFixed(2)}/kg and ${state.spoilagePct}% wilts unsold.`}
      </p>
    </section>
  );
}

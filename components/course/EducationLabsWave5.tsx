'use client';

import { useState } from 'react';
import { Compass, Flame, Footprints, RefreshCw, ShieldCheck, Snowflake, Sprout, Sun, Trees, Wind } from 'lucide-react';
import {
  computeChickenTractorState,
  computeFoodForestState,
  computeRotationIpmState,
  computeSectorState,
  computeZone0EnergyState,
  computeZoneEnergy,
  presetZones,
  type PestControlChoice,
  type PoultryGrazingMode,
  type SeasonSolstice,
  type StoveMethod,
  type WindbreakKind,
  type ZoneElement,
  type ZoneLayoutPreset,
} from '@/lib/education-labs-wave5';
import styles from './EducationLabs.module.css';

// ── 5A: Permaculture Zones (0–5) Footsteps & Daily Energy Simulator ────────────────────────────

export function ZonesEnergyLab() {
  const [preset, setPreset] = useState<ZoneLayoutPreset>('smart-zones');
  const [zones, setZones] = useState<Record<ZoneElement['id'], 1 | 2 | 3 | 4>>(() => presetZones('smart-zones'));

  const applyPreset = (next: ZoneLayoutPreset) => {
    setPreset(next);
    setZones(presetZones(next));
  };

  const cycleZone = (id: ZoneElement['id']) => {
    setPreset('herbs-far');
    setZones((prev) => ({
      ...prev,
      [id]: ((prev[id] % 4) + 1) as 1 | 2 | 3 | 4,
    }));
  };

  const state = computeZoneEnergy(zones, preset);
  const cx = 152;
  const cy = 128;
  const ringRadii: Record<1 | 2 | 3 | 4, number> = { 1: 30, 2: 56, 3: 84, 4: 110 };
  const angles: Record<ZoneElement['id'], number> = {
    herbs: -0.65,
    hens: 0.65,
    staples: 2.35,
    woodlot: -2.4,
  };
  const colours: Record<ZoneElement['id'], string> = {
    herbs: '#8FD694',
    hens: '#F2C14E',
    staples: '#E6A15C',
    woodlot: '#9EC5E5',
  };

  const verdictTone =
    state.verdict === 'efficient' ? styles.verdictGood : state.verdict === 'moderate' ? styles.verdictWarn : styles.verdictBad;

  return (
    <section className={styles.card} aria-label="Interactive permaculture zones footsteps and energy simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Zone planning</span>
          <h3 className={`font-display ${styles.title}`}>Place daily crops near the kitchen door: footsteps per year</h3>
          <p className={styles.sub}>
            Compare smart permaculture zones against a scattered yard, or tap any farm element to move it between Zones 1–4 and watch yearly walking distance change.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Zone layout presets">
          <button
            type="button"
            onClick={() => applyPreset('smart-zones')}
            aria-pressed={preset === 'smart-zones'}
            className={`${styles.chip} ${preset === 'smart-zones' ? styles.chipActive : ''}`}
          >
            <Footprints size={14} aria-hidden />
            Smart zones (by visit frequency)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('herbs-far')}
            aria-pressed={preset === 'herbs-far'}
            className={`${styles.chip} ${preset === 'herbs-far' ? styles.chipActive : ''}`}
          >
            Daily herbs far away (Zone 3)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('scattered')}
            aria-pressed={preset === 'scattered'}
            className={`${styles.chip} ${preset === 'scattered' ? styles.chipActive : ''}`}
          >
            Scattered homestead
          </button>
        </div>

        <div className={styles.chips} role="group" aria-label="Tap to cycle each element across Zones 1 to 4">
          {state.elements.map((el) => (
            <button
              key={el.id}
              type="button"
              onClick={() => cycleZone(el.id)}
              className={styles.chip}
            >
              {el.id === 'herbs' ? 'Herbs & nursery' : el.id === 'hens' ? 'Hens & compost' : el.id === 'staples' ? 'Dry maize & beans' : 'Firewood trees'}: Zone {el.zone}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 256" className={styles.svg} role="img" aria-label="Concentric permaculture zones 0 to 5 with footpath traffic lines and annual walking bars">
          <rect width={560} height={256} fill="#141E16" />

          {/* Zone 5 outer wild bushveld context */}
          <text x={18} y={20} fill="#A9B8A4" fontSize={12} fontFamily="sans-serif">
            Zone 5: Wild bushveld (seed &amp; predator refuge)
          </text>

          {/* Concentric rings Zone 4 -> Zone 1 */}
          {[4, 3, 2, 1].map((z) => {
            const r = ringRadii[z as 1 | 2 | 3 | 4];
            const fills: Record<number, string> = {
              4: 'rgba(84, 114, 88, 0.16)',
              3: 'rgba(116, 152, 92, 0.18)',
              2: 'rgba(154, 188, 104, 0.20)',
              1: 'rgba(196, 224, 132, 0.24)',
            };
            return (
              <g key={z}>
                <circle cx={cx} cy={cy + 8} r={r} fill={fills[z]} stroke="#526B56" strokeWidth={1.1} strokeDasharray={z === 4 ? '4 3' : undefined} />
                <text x={cx + r - 18} y={cy + 12} fill="#D6CEB8" fontSize={12} fontFamily="monospace">
                  Z{z}
                </text>
              </g>
            );
          })}

          {/* Footpath spokes weighted by visitsPerWeek */}
          {state.elements.map((el) => {
            const r = ringRadii[el.zone];
            const ang = angles[el.id];
            const ex = cx + Math.cos(ang) * r;
            const ey = cy + 8 + Math.sin(ang) * r;
            const strokeW = Math.max(1.6, el.visitsPerWeek * 0.28);
            return (
              <g key={el.id}>
                <line
                  x1={cx}
                  y1={cy + 8}
                  x2={ex}
                  y2={ey}
                  stroke={colours[el.id]}
                  strokeWidth={strokeW}
                  strokeOpacity={0.85}
                  strokeDasharray="5 3"
                />
                <circle cx={ex} cy={ey} r={9} fill={colours[el.id]} stroke="#141E16" strokeWidth={2} />
              </g>
            );
          })}

          {/* Zone 0 kitchen centre */}
          <circle cx={cx} cy={cy + 8} r={13} fill="#F5EFE3" stroke="#23442B" strokeWidth={2.5} />
          <text x={cx} y={cy + 12} textAnchor="middle" fill="#141E16" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            Z0
          </text>

          {/* Right side: breakdown of trips and annual km */}
          <text x={294} y={36} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Round-trips from kitchen (per year)
          </text>
          {state.elements.map((el, idx) => {
            const y = 62 + idx * 44;
            const distM = state.distanceByZoneM[el.zone];
            const elemKm = Math.round(((el.visitsPerWeek * 2 * distM * 52) / 1000) * 10) / 10;
            const barW = Math.min(230, Math.max(8, elemKm * 1.65));
            return (
              <g key={el.id}>
                <text x={294} y={y} fill="#E7E0CE" fontSize={12} fontFamily="sans-serif">
                  Z{el.zone} · {el.visitsPerWeek}x/wk ({distM} m) — {elemKm.toFixed(1)} km/yr
                </text>
                <rect x={294} y={y + 6} width={236} height={12} rx={6} fill="#253328" />
                <rect x={294} y={y + 6} width={barW} height={12} rx={6} fill={colours[el.id]} />
              </g>
            );
          })}

          <text x={294} y={240} fill="#F2C14E" fontSize={12} fontFamily="monospace">
            Smart: {state.smartYearlyKm.toFixed(1)} km · Current: {state.yearlyKm.toFixed(1)} km
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Walking per year</span>
          <span className={styles.metricValue}>{state.yearlyKm.toFixed(1)} km / yr</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Carrying &amp; path time</span>
          <span className={styles.metricValue}>{state.hoursWalkingPerYear.toFixed(0)} hrs / yr</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Saved vs scattered</span>
          <span className={styles.metricValue}>{state.savedPct}% fewer steps</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.verdict === 'efficient'
          ? `High-visit morogo, herbs and seedlings sit 8 m from the kitchen door (${state.yearlyKm.toFixed(1)} km/yr total), so greywater, kitchen scraps and pest checks happen naturally every day.`
          : `Putting a daily-visit bed out in Zone 3 or 4 swells walking to ${state.yearlyKm.toFixed(1)} km/yr (${state.hoursWalkingPerYear.toFixed(0)} hours of carrying buckets) — beds placed too far from the kitchen get neglected first in dry spells.`}
      </p>
    </section>
  );
}

// ── 5B: Southern Hemisphere Sector Lab (Sun, Windbreak & Frost Hollow) ──────────────────────────

export function SectorSunWindFrostLab() {
  const [season, setSeason] = useState<SeasonSolstice>('winter');
  const [windbreak, setWindbreak] = useState<WindbreakKind>('permeable-trees');
  const [frostDiversion, setFrostDiversion] = useState(true);

  const state = computeSectorState(season, windbreak, frostDiversion);
  const sunRad = (state.noonSunDeg * Math.PI) / 180;
  const sunX = 148 - Math.cos(sunRad) * 92; // North is to the LEFT of the north-facing slope
  const sunY = 146 - Math.sin(sunRad) * 92;

  const verdictTone = state.subtropicalSafe ? styles.verdictGood : state.turbulenceEddy ? styles.verdictBad : styles.verdictWarn;

  return (
    <section className={styles.card} aria-label="Interactive Southern Hemisphere sector sun, windbreak and frost drainage lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Sector forces (28° S)</span>
          <h3 className={`font-display ${styles.title}`}>Winter north sun, porous windbreaks and night frost drainage</h3>
          <p className={styles.sub}>
            Switch summer vs winter sun in Southern Africa, compare a solid wall against a 45% porous tree windbreak, and divert cold night air around mid-slope trees.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Solstice and sector controls">
          <button
            type="button"
            onClick={() => setSeason('winter')}
            aria-pressed={season === 'winter'}
            className={`${styles.chip} ${season === 'winter' ? styles.chipActive : ''}`}
          >
            <Snowflake size={14} aria-hidden />
            Winter solstice (39° N sun + night frost)
          </button>
          <button
            type="button"
            onClick={() => setSeason('summer')}
            aria-pressed={season === 'summer'}
            className={`${styles.chip} ${season === 'summer' ? styles.chipActive : ''}`}
          >
            <Sun size={14} aria-hidden />
            Summer solstice (85° high sun)
          </button>
        </div>

        <div className={styles.chips} role="group" aria-label="Windbreak type">
          <button
            type="button"
            onClick={() => setWindbreak('permeable-trees')}
            aria-pressed={windbreak === 'permeable-trees'}
            className={`${styles.chip} ${windbreak === 'permeable-trees' ? styles.chipActive : ''}`}
          >
            <Trees size={14} aria-hidden />
            45% porous living windbreak
          </button>
          <button
            type="button"
            onClick={() => setWindbreak('solid-wall')}
            aria-pressed={windbreak === 'solid-wall'}
            className={`${styles.chip} ${windbreak === 'solid-wall' ? styles.chipActive : ''}`}
          >
            Solid wall (creates downdraft eddy)
          </button>
          <button
            type="button"
            onClick={() => setWindbreak('none')}
            aria-pressed={windbreak === 'none'}
            className={`${styles.chip} ${windbreak === 'none' ? styles.chipActive : ''}`}
          >
            <Wind size={14} aria-hidden />
            No windbreak
          </button>
          <button
            type="button"
            onClick={() => setFrostDiversion((v) => !v)}
            aria-pressed={frostDiversion}
            className={`${styles.chip} ${frostDiversion ? styles.chipActive : ''}`}
          >
            <Compass size={14} aria-hidden />
            {frostDiversion ? 'Frost diversion hedge: ON' : 'Frost diversion hedge: OFF'}
          </button>
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 252" className={styles.svg} role="img" aria-label="North-facing Southern Hemisphere slope showing noon sun angle, windbreak airflow and frost pocket">
          <rect width={560} height={252} fill="#121C22" />

          {/* Compass orientation banner */}
          <text x={18} y={24} fill="#F2C14E" fontSize={12} fontWeight={700} fontFamily="monospace">
            ← NORTH (warm winter aspect · {state.noonSunDeg}° noon sun)
          </text>
          <text x={542} y={24} textAnchor="end" fill="#9EC5E5" fontSize={12} fontFamily="monospace">
            UPSLOPE SOUTH →
          </text>

          {/* Sloping hillside polygon rising from left (valley floor x=20,y=214) to right ridge (x=540,y=118) */}
          <polygon points="0,218 140,214 560,118 560,252 0,252" fill="#2A3A28" />
          <polyline points="0,218 140,214 560,118" fill="none" stroke="#7FA96B" strokeWidth={2.2} />

          {/* Valley frost pool in winter */}
          {season === 'winter' && (
            <g>
              <ellipse cx={82} cy={208} rx={66} ry={14} fill="rgba(135, 198, 245, 0.28)" />
              <text x={82} y={238} textAnchor="middle" fill="#9EC5E5" fontSize={12} fontFamily="monospace">
                Frost hollow ({state.valleyMinTempC} °C)
              </text>
              {/* Cold air katabatic arrows flowing downhill from right ridge */}
              <path
                d={frostDiversion ? 'M 490 124 Q 400 144 356 146 Q 332 132 290 168 L 135 202' : 'M 490 124 L 135 204'}
                fill="none"
                stroke="#87C6F5"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            </g>
          )}

          {/* Sun & rays hitting mid-slope beds */}
          <circle cx={sunX} cy={Math.max(40, sunY)} r={13} fill="#F6C945" />
          <line x1={sunX} y1={Math.max(40, sunY)} x2={265} y2={184} stroke="#F6C945" strokeOpacity={0.65} strokeWidth={1.8} strokeDasharray="4 3" />
          <line x1={sunX} y1={Math.max(40, sunY)} x2={330} y2={170} stroke="#F6C945" strokeOpacity={0.65} strokeWidth={1.8} strokeDasharray="4 3" />

          {/* Mid-slope thermal belt orchard & vegetable beds */}
          <rect x={238} y={176} width={96} height={10} rx={4} transform="rotate(-12.5 286 181)" fill="#8FD694" />
          <circle cx={296} cy={160} r={15} fill="#4D8B55" />
          <rect x={294} y={172} width={4} height={10} fill="#8C6239" />
          <text x={286} y={208} textAnchor="middle" fill="#E9E2D0" fontSize={12} fontFamily="sans-serif">
            Thermal-belt beds ({state.midSlopeMinTempC.toFixed(1)} °C min)
          </text>

          {/* Frost diversion hedge upslope of orchard */}
          {frostDiversion && (
            <g>
              <ellipse cx={366} cy={152} rx={12} ry={9} fill="#6CA965" stroke="#D6CEB8" strokeWidth={1} />
              <text x={366} y={136} textAnchor="middle" fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
                Diversion hedge
              </text>
            </g>
          )}

          {/* Upslope windbreak at x = 445 */}
          {windbreak === 'permeable-trees' && (
            <g>
              <rect x={444} y={116} width={5} height={28} fill="#7C5836" />
              <ellipse cx={446} cy={104} rx={18} ry={22} fill="#3F7E4C" stroke="#8FD694" strokeWidth={1.2} />
              <path d="M 548 96 C 490 96, 440 106, 220 142" fill="none" stroke="#A8D88A" strokeWidth={2} strokeDasharray="7 4" />
              <text x={446} y={74} textAnchor="middle" fill="#A8D88A" fontSize={12} fontFamily="sans-serif">
                Calm 12×H leeward zone
              </text>
            </g>
          )}
          {windbreak === 'solid-wall' && (
            <g>
              <rect x={442} y={108} width={9} height={36} fill="#B87D5B" stroke="#F5EFE3" strokeWidth={1} />
              {/* Violent leeward roller eddy */}
              <path d="M 548 96 Q 465 82 444 104 Q 412 72 384 148 Q 410 162 426 132" fill="none" stroke="#E07A5F" strokeWidth={2.4} />
              <text x={418} y={74} textAnchor="middle" fill="#F29E85" fontSize={12} fontFamily="sans-serif">
                Turbulent leeward eddy!
              </text>
            </g>
          )}
          {windbreak === 'none' && (
            <path d="M 548 100 L 200 176" fill="none" stroke="#E07A5F" strokeWidth={2.4} strokeDasharray="8 4" />
          )}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Noon sun (north)</span>
          <span className={styles.metricValue}>{state.noonSunDeg}° ({state.northShadowRatio}× shadow)</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Wind at beds</span>
          <span className={styles.metricValue}>{state.leeWindSpeedPct}% ({state.shelteredLengthH}×H shelter)</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Mid-slope vs valley</span>
          <span className={styles.metricValue}>
            {state.midSlopeMinTempC.toFixed(1)} °C vs {state.valleyMinTempC.toFixed(1)} °C
          </span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.turbulenceEddy
          ? 'A solid brick or corrugated wall forces wind over the top into a low-pressure suction eddy that snaps stems 3–5× downwind. Filter wind through a 40–50% porous multi-row tree belt instead.'
          : state.subtropicalSafe
            ? `North-facing mid-slope beds catch the ${state.noonSunDeg}° sun while the porous windbreak cuts wind to ${state.leeWindSpeedPct}% across 12 tree heights and the angled hedge drains night frost safely past bananas and avocados.`
            : 'Cold night air flows downhill like water and pools in the valley floor (-1.5 °C). Keep frost-tender trees on the mid-slope thermal belt with an angled diversion hedge above them.'}
      </p>
    </section>
  );
}

// ── 5C: Seven-Layer Subtropical Food Forest Succession (Year 1 → Year 15) ───────────────────────

export function FoodForestSuccessionLab() {
  const [year, setYear] = useState(5);
  const [coppiceNurses, setCoppiceNurses] = useState(true);

  const state = computeFoodForestState(year, coppiceNurses);
  const groundY = 192;
  const canopyR = 12 + state.canopyHeightM * 4.4;
  const canopyTopY = groundY - state.canopyHeightM * 14;
  const nurseH = state.pioneerNurseHeightM * 14;

  return (
    <section className={styles.card} aria-label="Interactive seven-layer food forest succession simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Food forest succession</span>
          <h3 className={`font-display ${styles.title}`}>Seven forest layers &amp; chop-and-drop nurse pruning (Years 1–15)</h3>
          <p className={styles.sub}>
            Scrub from planting day to Year 15 and toggle Year-3 chop-and-drop pruning on fast legume nurse trees to watch light, humus depth, and fruit harvests evolve.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Pioneer nurse management">
          <button
            type="button"
            onClick={() => setCoppiceNurses(true)}
            aria-pressed={coppiceNurses}
            className={`${styles.chip} ${coppiceNurses ? styles.chipActive : ''}`}
          >
            <Sprout size={14} aria-hidden />
            Chop-and-drop pigeon pea nurses (from Year 3)
          </button>
          <button
            type="button"
            onClick={() => setCoppiceNurses(false)}
            aria-pressed={!coppiceNurses}
            className={`${styles.chip} ${!coppiceNurses ? styles.chipActive : ''}`}
          >
            Leave nurse trees unpruned
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="ff-year-range" className={styles.sliderLabel}>
            <span>Food forest age</span>
            <span className={styles.sliderVal}>Year {state.year} · {state.activeLayersCount} of 7 layers bearing</span>
          </label>
          <input
            id="ff-year-range"
            type="range"
            min={1}
            max={15}
            step={1}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 252" className={styles.svg} role="img" aria-label="Seven-layer food forest profile from tall canopy down to root tubers and humus">
          <rect width={560} height={groundY} fill="#142019" />
          <rect y={groundY} width={560} height={252 - groundY} fill="#362518" />
          {/* Dark topsoil humus layer growing thicker */}
          <rect y={groundY} width={560} height={Math.max(4, state.humusDepthCm * 2.2)} fill="#1D140D" />

          <text x={16} y={24} fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            Year {state.year} · Canopy {state.canopyHeightM.toFixed(1)} m · Humus {state.humusDepthCm.toFixed(1)} cm
          </text>

          {/* Layer 1: High canopy fruit/nut tree (Mango / Marula / Avocado) */}
          <rect x={168} y={canopyTopY + 14} width={8} height={groundY - canopyTopY - 14} fill="#7B5636" />
          <circle cx={172} cy={canopyTopY + 12} r={canopyR} fill="#3D7D47" />
          {/* Layer 7: Climber vine (granadilla / chayote) spiralling trunk from Year 3 */}
          {state.year >= 3 && (
            <path
              d={`M 166 ${groundY} Q 182 ${groundY - 22} 168 ${groundY - 44} Q 180 ${groundY - 62} 172 ${Math.max(canopyTopY + 20, groundY - 82)}`}
              fill="none"
              stroke="#B5E48C"
              strokeWidth={2.4}
            />
          )}

          {/* Layer 2: Pioneer legume nurse (Pigeon pea / Sesbania) + Low banana */}
          {[92, 256].map((nx) => (
            <g key={nx}>
              <rect x={nx - 2} y={groundY - nurseH} width={4} height={nurseH} fill="#8C6B48" />
              <ellipse cx={nx} cy={groundY - nurseH} rx={18} ry={12} fill={coppiceNurses && state.year >= 3 ? '#76B065' : '#4E8248'} />
            </g>
          ))}
          {coppiceNurses && state.year >= 3 && (
            <rect x={68} y={groundY - 5} width={216} height={5} rx={2} fill="#C89F5D" />
          )}

          {/* Layer 3 & 4: Shrubs (kei-apple/berry) + herbaceous comfrey/lemongrass */}
          <ellipse cx={130} cy={groundY - 14} rx={15} ry={13} fill="#5FA35E" />
          <ellipse cx={216} cy={groundY - 12} rx={14} ry={11} fill="#6AB569" />

          {/* Layer 5 & 6: Groundcover sweet potato + underground madumbi/ginger tubers */}
          <rect x={44} y={groundY - 4} width={250} height={4} rx={2} fill="#95D5B2" />
          <ellipse cx={128} cy={groundY + 16} rx={8} ry={5} fill="#DDA15E" />
          <ellipse cx={214} cy={groundY + 18} rx={9} ry={5} fill="#DDA15E" />
          <text x={44} y={236} fill="#E9D8A6" fontSize={12} fontFamily="sans-serif">
            6. Roots &amp; tubers (madumbi, ginger) + dark fungal mulch sponge
          </text>

          {/* Right side: 7-layer legend & harvest shift */}
          <text x={332} y={44} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
            Harvest share by forest stage
          </text>
          {[
            { label: 'Annual veg & groundcover', pct: state.annualYieldMix.annualsPct, col: '#95D5B2' },
            { label: 'Pioneer pods & papaya/banana', pct: state.annualYieldMix.pioneersPct, col: '#F2C14E' },
            { label: 'Long-lived fruit & nut canopy', pct: state.annualYieldMix.perennialFruitPct, col: '#6AB569' },
          ].map((row, idx) => {
            const y = 70 + idx * 42;
            return (
              <g key={row.label}>
                <text x={332} y={y} fill="#E7E0CE" fontSize={12} fontFamily="sans-serif">
                  {row.label}: {row.pct}%
                </text>
                <rect x={332} y={y + 6} width={206} height={12} rx={6} fill="#223328" />
                <rect x={332} y={y + 6} width={Math.max(6, row.pct * 2.06)} height={12} rx={6} fill={row.col} />
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Fruit canopy height</span>
          <span className={styles.metricValue}>{state.canopyHeightM.toFixed(1)} m</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Topsoil humus built</span>
          <span className={styles.metricValue}>{state.humusDepthCm.toFixed(1)} cm</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Understorey light</span>
          <span className={styles.metricValue}>{state.lightToUnderstoreyPct}% filtered sun</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${coppiceNurses ? styles.verdictGood : styles.verdictWarn}`}>
        {coppiceNurses
          ? `Pigeon peas shelter young mango and avocado seedlings in Years 1–2, then get chopped and dropped as nitrogen mulch from Year 3 — building ${state.humusDepthCm.toFixed(1)} cm of forest humus while opening ${state.lightToUnderstoreyPct}% light to shrubs and herbs.`
          : 'Without pruning fast pioneer nurse trees after Year 3, they overcrowd young fruit canopies and shade out understorey herbs while building humus more slowly.'}
      </p>
    </section>
  );
}

// ── 5D: Rotational Chicken Tractor & 4-Bed Fertility Loop ───────────────────────────────────────

export function ChickenTractorLab() {
  const [mode, setMode] = useState<PoultryGrazingMode>('rotational-tractor');
  const [week, setWeek] = useState(4);

  const state = computeChickenTractorState(mode, week);

  return (
    <section className={styles.card} aria-label="Interactive rotational chicken tractor and 4-bed fertility simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Small livestock loops</span>
          <h3 className={`font-display ${styles.title}`}>Timed chicken tractor moves vs locked bare run (Weeks 1–8)</h3>
          <p className={styles.sub}>
            Step week by week to compare moving a mobile hen tractor across four beds (7 days grazing, 21 days rest) against leaving hens on one patch continuously.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Chicken grazing management">
          <button
            type="button"
            onClick={() => setMode('rotational-tractor')}
            aria-pressed={mode === 'rotational-tractor'}
            className={`${styles.chip} ${mode === 'rotational-tractor' ? styles.chipActive : ''}`}
          >
            <RefreshCw size={14} aria-hidden />
            4-bed chicken tractor (move weekly)
          </button>
          <button
            type="button"
            onClick={() => setMode('continuous-run')}
            aria-pressed={mode === 'continuous-run'}
            className={`${styles.chip} ${mode === 'continuous-run' ? styles.chipActive : ''}`}
          >
            Locked in one stationary run
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="tractor-week-range" className={styles.sliderLabel}>
            <span>Rotation week</span>
            <span className={styles.sliderVal}>Week {state.week} · Hens on Bed {state.activePaddock + 1}</span>
          </label>
          <input
            id="tractor-week-range"
            type="range"
            min={1}
            max={8}
            step={1}
            value={week}
            onChange={(e) => setWeek(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 232" className={styles.svg} role="img" aria-label="Four garden beds showing chicken tractor position, green cover regrowth, fertility and pest load">
          <rect width={560} height={232} fill="#162018" />
          {state.paddocks.map((pad, idx) => {
            const x = 18 + idx * 134;
            const y = 26;
            const w = 122;
            const h = 166;
            const greenAlpha = Math.max(0.12, pad.groundCoverPct / 100);
            return (
              <g key={pad.index}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={10}
                  fill={`rgba(94, 168, 98, ${greenAlpha.toFixed(2)})`}
                  stroke={pad.hensPresent ? '#F2C14E' : '#4A624E'}
                  strokeWidth={pad.hensPresent ? 2.6 : 1.2}
                />
                <text x={x + 10} y={y + 22} fill="#F5EFE3" fontSize={12.5} fontWeight={700} fontFamily="sans-serif">
                  {pad.label}
                </text>
                <text x={x + 10} y={y + 42} fill="#E6DEC8" fontSize={12} fontFamily="monospace">
                  Cover: {pad.groundCoverPct}%
                </text>
                <text x={x + 10} y={y + 60} fill="#B5E48C" fontSize={12} fontFamily="monospace">
                  Fertility: {pad.fertilityScore}
                </text>
                <text x={x + 10} y={y + 78} fill={pad.pestLoadPct > 50 ? '#F29E85' : '#9EC5E5'} fontSize={12} fontFamily="monospace">
                  Pests: {pad.pestLoadPct}%
                </text>

                {pad.hensPresent ? (
                  <g>
                    <rect x={x + 14} y={y + 102} width={94} height={46} rx={8} fill="rgba(20, 30, 22, 0.82)" stroke="#F2C14E" strokeWidth={1.5} />
                    <text x={x + 61} y={y + 123} textAnchor="middle" fill="#F2C14E" fontSize={12} fontWeight={700} fontFamily="sans-serif">
                      Hens scratching
                    </text>
                    <text x={x + 61} y={y + 140} textAnchor="middle" fill="#F5EFE3" fontSize={12} fontFamily="sans-serif">
                      +manure · -grubs
                    </text>
                  </g>
                ) : (
                  <text x={x + 61} y={y + 132} textAnchor="middle" fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
                    {mode === 'rotational-tractor' ? 'Resting & regrowing' : 'Unvisited bed'}
                  </text>
                )}
              </g>
            );
          })}
          <text x={18} y={214} fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
            Move hens before cover drops below 40% — 21-day rest regrows roots &amp; breaks parasites.
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Soil compaction</span>
          <span className={styles.metricValue}>{state.soilCompactionRisk === 'low' ? 'Low (aerated)' : 'Severe hardpan'}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Parasite &amp; pest break</span>
          <span className={styles.metricValue}>{state.parasiteCycleBroken ? '21-day rest breaks cycle' : 'High build-up'}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Bought feed offset</span>
          <span className={styles.metricValue}>~{state.feedSavedPct}% from greens/bugs</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${mode === 'rotational-tractor' ? styles.verdictGood : styles.verdictBad}`}>
        {mode === 'rotational-tractor'
          ? 'Moving the tractor weekly turns hens into fertility workers: they eat cutworms and weed seeds, spread phosphorus-rich manure across all four beds, and leave three beds resting in lush regrowth.'
          : 'Keeping hens on one patch strips every blade down to bare dust, builds coccidia and pests in the run, and leaves your other three vegetable beds without insect control or manure.'}
      </p>
    </section>
  );
}

// ── 5E: Four-Family Crop Rotation & Predator-Refuge IPM Lab ─────────────────────────────────────

export function RotationIpmLab() {
  const [season, setSeason] = useState(2);
  const [rotateFamilies, setRotateFamilies] = useState(true);
  const [pestChoice, setPestChoice] = useState<PestControlChoice>('predator-flowers');

  const state = computeRotationIpmState(season, rotateFamilies, pestChoice);

  const chartX = (w: number) => 292 + (w / 10) * 244;
  const chartY = (v: number) => 198 - (Math.min(100, v) / 100) * 144;
  const aphidPts = state.aphidCurve.map((v, w) => `${chartX(w).toFixed(1)},${chartY(v).toFixed(1)}`).join(' ');
  const predPts = state.predatorCurve.map((v, w) => `${chartX(w).toFixed(1)},${chartY(v).toFixed(1)}`).join(' ');
  const threshY = chartY(state.economicThreshold);

  const verdictTone =
    state.secondaryOutbreak || !rotateFamilies ? styles.verdictBad : pestChoice === 'predator-flowers' ? styles.verdictGood : styles.verdictWarn;

  return (
    <section className={styles.card} aria-label="Interactive four-family crop rotation and natural predator pest balance simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Rotation &amp; natural predators</span>
          <h3 className={`font-display ${styles.title}`}>Four-family bed rotation &amp; why poison sprays trigger pest rebound</h3>
          <p className={styles.sub}>
            Spin the 4-season crop-family wheel on the left, and compare flowering predator borders against broad-spectrum poison spray over a 10-week season on the right.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Rotation and pest management choices">
          <button
            type="button"
            onClick={() => setRotateFamilies((v) => !v)}
            aria-pressed={rotateFamilies}
            className={`${styles.chip} ${rotateFamilies ? styles.chipActive : ''}`}
          >
            <RefreshCw size={14} aria-hidden />
            {rotateFamilies ? '4-family rotation: ON' : 'Repeated cabbage monocrop'}
          </button>
          <button
            type="button"
            onClick={() => setPestChoice('predator-flowers')}
            aria-pressed={pestChoice === 'predator-flowers'}
            className={`${styles.chip} ${pestChoice === 'predator-flowers' ? styles.chipActive : ''}`}
          >
            <ShieldCheck size={14} aria-hidden />
            Flowering umbel &amp; basil border
          </button>
          <button
            type="button"
            onClick={() => setPestChoice('broad-poison')}
            aria-pressed={pestChoice === 'broad-poison'}
            className={`${styles.chip} ${pestChoice === 'broad-poison' ? styles.chipActive : ''}`}
          >
            Broad-spectrum poison (Week 3)
          </button>
          <button
            type="button"
            onClick={() => setPestChoice('no-refuge')}
            aria-pressed={pestChoice === 'no-refuge'}
            className={`${styles.chip} ${pestChoice === 'no-refuge' ? styles.chipActive : ''}`}
          >
            No poison, bare edges
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="rot-season-range" className={styles.sliderLabel}>
            <span>Step through 4 planting seasons</span>
            <span className={styles.sliderVal}>Season {state.season} of 4</span>
          </label>
          <input
            id="rot-season-range"
            type="range"
            min={1}
            max={4}
            step={1}
            value={season}
            onChange={(e) => setSeason(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 242" className={styles.svg} role="img" aria-label="Four-bed family rotation cards and 10-week aphid versus ladybird population curves">
          <rect width={560} height={242} fill="#141E17" />

          {/* Left half: 4 beds in Season 1..4 */}
          <text x={16} y={24} fill="#F5EFE3" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            Season {state.season} bed families
          </text>
          {state.beds.map((b, i) => {
            const bx = 16;
            const by = 36 + i * 48;
            return (
              <g key={b.bed}>
                <rect x={bx} y={by} width={248} height={42} rx={8} fill="#203024" stroke="#45614B" strokeWidth={1} />
                <text x={bx + 10} y={by + 17} fill="#F2C14E" fontSize={12} fontWeight={700} fontFamily="sans-serif">
                  Bed {b.bed}: {b.family}
                </text>
                <text x={bx + 10} y={by + 34} fill="#D6CEB8" fontSize={12} fontFamily="sans-serif">
                  {b.cropExample} · N {b.soilN}%
                </text>
              </g>
            );
          })}

          {/* Right half: 10-week Aphid vs Beneficial Predator population curves */}
          <text x={292} y={24} fill="#F5EFE3" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            Pests (coral) vs ladybirds/wasps (green)
          </text>
          <rect x={292} y={48} width={244} height={150} fill="#101812" stroke="#344939" strokeWidth={1} />
          <line x1={292} y1={threshY} x2={536} y2={threshY} stroke="#F2C14E" strokeDasharray="4 3" strokeWidth={1.3} />
          <text x={532} y={threshY - 5} textAnchor="end" fill="#F2C14E" fontSize={12} fontFamily="monospace">
            Damage threshold
          </text>

          <polyline fill="none" stroke="#8FD694" strokeWidth={2.5} points={predPts} />
          <polyline fill="none" stroke="#E07A5F" strokeWidth={2.8} points={aphidPts} />

          <text x={292} y={218} fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            Wk 0
          </text>
          <text x={414} y={218} textAnchor="middle" fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            Wk 5
          </text>
          <text x={536} y={218} textAnchor="end" fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            Wk 10
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Peak pest pressure</span>
          <span className={styles.metricValue}>
            {state.peakAphids} ({state.peakAphids <= state.economicThreshold ? 'below threshold' : 'crop damage!'})
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Root &amp; leaf disease risk</span>
          <span className={styles.metricValue}>{state.soilDiseaseRisk === 'low' ? 'Low (4-yr break)' : 'High (clubroot/blight)'}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Predator rebound</span>
          <span className={styles.metricValue}>{pestChoice === 'broad-poison' ? 'Wiped out at Wk 3' : 'Active resident patrol'}</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${verdictTone}`}>
        {state.secondaryOutbreak
          ? 'Spraying broad-spectrum poison in Week 3 briefly knocks down aphids, but kills slow-breeding ladybirds and parasitic wasps — letting surviving aphids explode to 98 with zero natural enemies.'
          : !rotateFamilies
            ? 'Planting cabbage in Bed 1 season after season drains soil nitrogen to 24% and multiplies soil-borne clubroot and diamond-back moth pupae. Follow legumes with brassicas, fruiting crops, then roots.'
            : 'Rotating four crop families breaks soil pest cycles and restores nitrogen with beans, while flowering dill, carrot umbels and basil keep ladybirds on station before aphids peak.'}
      </p>
    </section>
  );
}

// ── 5F: Zone 0 Rocket Stove Draft & Wonder-Bag Slow-Cook Lab ────────────────────────────────────

export function Zone0RocketWonderLab() {
  const [method, setMethod] = useState<StoveMethod>('rocket-wonderbag');
  const [hours, setHours] = useState(3);

  const state = computeZone0EnergyState(method, hours);
  const maxSamples = Math.round((state.hoursCooked * 60) / 15);
  const tempX = (i: number) => 286 + (i / 16) * 250;
  const tempY = (c: number) => 198 - ((Math.max(20, Math.min(102, c)) - 20) / 82) * 144;
  const curvePts = state.potTempCurveC
    .slice(0, maxSamples + 1)
    .map((c, i) => `${tempX(i).toFixed(1)},${tempY(c).toFixed(1)}`)
    .join(' ');
  const simmerY = tempY(82);

  return (
    <section className={styles.card} aria-label="Interactive Zone 0 rocket stove and Wonder Bag heat-retention cooking simulator">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Zone 0 kitchen energy</span>
          <h3 className={`font-display ${styles.title}`}>Rocket stove draft &amp; Wonder-Bag slow cooking (samp &amp; beans)</h3>
          <p className={styles.sub}>
            Compare an open three-stone fire against an insulated L-tube rocket stove and a heat-retention Wonder Bag over a 1–4 hour slow cook.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Cooking stove and insulation method">
          <button
            type="button"
            onClick={() => setMethod('rocket-wonderbag')}
            aria-pressed={method === 'rocket-wonderbag'}
            className={`${styles.chip} ${method === 'rocket-wonderbag' ? styles.chipActive : ''}`}
          >
            <Flame size={14} aria-hidden />
            Rocket boil (25 min) + Wonder Bag
          </button>
          <button
            type="button"
            onClick={() => setMethod('rocket-only')}
            aria-pressed={method === 'rocket-only'}
            className={`${styles.chip} ${method === 'rocket-only' ? styles.chipActive : ''}`}
          >
            Insulated rocket stove only
          </button>
          <button
            type="button"
            onClick={() => setMethod('three-stone')}
            aria-pressed={method === 'three-stone'}
            className={`${styles.chip} ${method === 'three-stone' ? styles.chipActive : ''}`}
          >
            Open 3-stone fire
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <label htmlFor="zone0-hours-range" className={styles.sliderLabel}>
            <span>Total simmering time needed</span>
            <span className={styles.sliderVal}>{state.hoursCooked.toFixed(1)} hours</span>
          </label>
          <input
            id="zone0-hours-range"
            type="range"
            min={1}
            max={4}
            step={0.5}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className={styles.range}
          />
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg viewBox="0 0 560 238" className={styles.svg} role="img" aria-label="Cross-section of cooking thermal draft and 4-hour pot temperature curve">
          <rect width={560} height={238} fill="#181A16" />

          {/* Left panel: thermal cutaway */}
          <text x={18} y={24} fill="#F5EFE3" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            {method === 'three-stone'
              ? 'Open 3-stone fire (heat escapes sideways)'
              : method === 'rocket-only'
                ? 'Insulated L-chimney (clean secondary burn)'
                : '25-min rocket boil → sealed insulated bag'}
          </text>

          {method === 'three-stone' && (
            <g>
              <circle cx={68} cy={178} r={16} fill="#6E6A63" />
              <circle cx={176} cy={178} r={16} fill="#6E6A63" />
              <rect x={82} y={112} width={80} height={46} rx={6} fill="#3E4C59" stroke="#D6CEB8" strokeWidth={1.5} />
              {/* Escaping heat & grey smoke plumes */}
              <path d="M 102 178 Q 62 140 44 92" fill="none" stroke="#E07A5F" strokeWidth={2.5} strokeDasharray="5 3" />
              <path d="M 142 178 Q 186 140 206 92" fill="none" stroke="#A8A29E" strokeWidth={3} strokeDasharray="4 4" />
              <text x={122} y={214} textAnchor="middle" fill="#F29E85" fontSize={12} fontFamily="sans-serif">
                ~85% of wood heat lost to wind &amp; smoke
              </text>
            </g>
          )}

          {method === 'rocket-only' && (
            <g>
              {/* Insulated outer drum + L-shaped combustion tunnel */}
              <rect x={68} y={108} width={108} height={86} rx={8} fill="#7C5836" stroke="#D6CEB8" strokeWidth={1.4} />
              <path d="M 52 168 L 128 168 L 128 108" fill="none" stroke="#F6C945" strokeWidth={14} strokeLinecap="round" />
              <rect x={88} y={66} width={76} height={42} rx={6} fill="#3E4C59" stroke="#F5EFE3" strokeWidth={1.5} />
              <text x={124} y={214} textAnchor="middle" fill="#A8D88A" fontSize={12} fontFamily="sans-serif">
                Pumice/ash insulation focuses draft under pot
              </text>
            </g>
          )}

          {method === 'rocket-wonderbag' && (
            <g>
              {/* Cushioned fabric Wonder Bag enveloping lidded pot */}
              <ellipse cx={128} cy={146} rx={78} ry={46} fill="#52796F" stroke="#B5E48C" strokeWidth={2} />
              <ellipse cx={128} cy={146} rx={52} ry={30} fill="#354F52" />
              <rect x={94} y={122} width={68} height={42} rx={6} fill="#2F3E46" stroke="#F6C945" strokeWidth={1.8} />
              <text x={128} y={147} textAnchor="middle" fill="#F6C945" fontSize={12.5} fontWeight={700} fontFamily="monospace">
                {state.finalPotTempC.toFixed(0)} °C
              </text>
              <text x={128} y={214} textAnchor="middle" fill="#B5E48C" fontSize={12} fontFamily="sans-serif">
                Zero fire after 25 min · never burns bottom!
              </text>
            </g>
          )}

          {/* Right panel: Pot temperature curve over 4 hours */}
          <text x={286} y={24} fill="#F5EFE3" fontSize={12} fontWeight={700} fontFamily="sans-serif">
            Pot core temperature (0–4 hours)
          </text>
          <rect x={286} y={48} width={250} height={150} fill="#111410" stroke="#394437" strokeWidth={1} />
          <line x1={286} y1={simmerY} x2={536} y2={simmerY} stroke="#8FD694" strokeDasharray="4 3" strokeWidth={1.2} />
          <text x={532} y={simmerY + 14} textAnchor="end" fill="#8FD694" fontSize={12} fontFamily="monospace">
            82 °C slow-cook floor
          </text>
          <polyline fill="none" stroke="#F6C945" strokeWidth={2.8} points={curvePts} />

          <text x={286} y={216} fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            0h
          </text>
          <text x={411} y={216} textAnchor="middle" fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            2h
          </text>
          <text x={536} y={216} textAnchor="end" fill="#D6CEB8" fontSize={12} fontFamily="monospace">
            4h
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Dry firewood used</span>
          <span className={styles.metricValue}>
            {state.woodKgPerMeal.toFixed(2)} kg ({state.woodSavedPct}% saved)
          </span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Active fire tending</span>
          <span className={styles.metricValue}>{state.activeFireMinutes} mins</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Indoor smoke load</span>
          <span className={styles.metricValue}>{state.smokeIndexPct}% of open fire</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${method === 'three-stone' ? styles.verdictBad : styles.verdictGood}`}>
        {method === 'rocket-wonderbag'
          ? `Boiling samp and beans for 25 minutes on a rocket stove then sealing the pot inside a Wonder Bag finishes cooking at ${state.finalPotTempC.toFixed(0)} °C (well above the 82 °C cooking floor), saving ${state.woodSavedPct}% of firewood and freeing hours of kitchen tending.`
          : method === 'rocket-only'
            ? `An insulated L-tube rocket chimney burns sticks cleanly at the tips and cuts wood use by ${state.woodSavedPct}%, though adding a Wonder Bag saves another ~25% on long bean stews.`
            : `An open three-stone fire burns ${state.woodKgPerMeal.toFixed(1)} kg of wood for one pot and fills Zone 0 with smoke — insulating the firebox and retaining heat in a Wonder Bag is the fastest energy win on the homestead.`}
      </p>
    </section>
  );
}

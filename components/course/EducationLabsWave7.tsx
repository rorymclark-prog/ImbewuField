'use client';

import { useState } from 'react';
import {
  computeSandDamSpillway,
  computeWormFarmState,
  type BasinSystemType,
  type WormFeedProfile,
} from '@/lib/education-labs-wave7';
import styles from './EducationLabs.module.css';

// ── Worm Farm Multi-Tray Reactor Lab (08-soil) ─────────────────────────────────────────────────

export function WormFarmReactorLab() {
  const [moisturePct, setMoisturePct] = useState(72);
  const [tempC, setTempC] = useState(21);
  const [feed, setFeed] = useState<WormFeedProfile>('balanced-scraps');

  const st = computeWormFarmState(moisturePct, tempC, feed);
  const tone =
    st.wormHealth === 'thriving'
      ? styles.verdictGood
      : st.wormHealth === 'stressed'
        ? styles.verdictWarn
        : styles.verdictBad;

  return (
    <section className={styles.card} aria-label="Interactive worm farm reactor lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive field lab · Vermicompost stack</span>
          <h3 className={`font-display ${styles.title}`}>Red wiggler tower: moisture, shade &amp; migration</h3>
          <p className={styles.sub}>
            Adjust bedding dampness, bin shade temperature, and kitchen scraps to keep Eisenia fetida climbing up into fresh feed while draining sweet castings tea below.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.sliderWrap}>
          <div className={styles.sliderLabel}>
            <label htmlFor="worm-moisture">Bedding moisture (wrung-sponge test)</label>
            <span className={styles.sliderVal}>{st.moisturePct}%</span>
          </div>
          <input
            id="worm-moisture"
            className={styles.range}
            type="range"
            min={40}
            max={92}
            step={2}
            value={moisturePct}
            onChange={(e) => setMoisturePct(Number(e.target.value))}
          />
        </div>

        <div className={styles.sliderWrap}>
          <div className={styles.sliderLabel}>
            <label htmlFor="worm-temp">Bin core temperature (shade vs sun)</label>
            <span className={styles.sliderVal}>{st.tempC} °C</span>
          </div>
          <input
            id="worm-temp"
            className={styles.range}
            type="range"
            min={6}
            max={36}
            step={1}
            value={tempC}
            onChange={(e) => setTempC(Number(e.target.value))}
          />
        </div>

        <div className={styles.chips} role="group" aria-label="Feed mix profile">
          {(
            [
              ['balanced-scraps', 'Peels + damp cardboard'],
              ['citrus-onion', 'Excess citrus & onion'],
              ['meat-dairy', 'Meat & dairy (anaerobic)'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`${styles.chip} ${feed === id ? styles.chipActive : ''}`}
              aria-pressed={feed === id}
              onClick={() => setFeed(id)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg className={styles.svg} viewBox="0 0 560 220" role="img" aria-label="Three-tray stacked worm farm cutaway">
          <rect width="560" height="220" fill="#162419" />
          {/* Top active feeding tray */}
          <rect x="64" y="34" width="230" height="52" rx="6" fill={st.wormHealth === 'thriving' ? '#3d6338' : '#5e5034'} stroke="#a6c496" />
          <text x="179" y="57" textAnchor="middle" fill="#f4f1ea" fontSize="13" fontWeight="700">
            Tray 3: Fresh scraps + worms ({st.migrationUpPct}%)
          </text>
          <text x="179" y="75" textAnchor="middle" fill="#cbe5c6" fontSize="12">
            Cover with wet hessian blanket
          </text>

          {/* Middle finished castings tray */}
          <rect x="64" y="94" width="230" height="48" rx="6" fill="#3b2c20" stroke="#9b8362" />
          <text x="179" y="122" textAnchor="middle" fill="#f4f1ea" fontSize="13" fontWeight="700">
            Tray 2: Pure castings ({st.castingsKgPerMonth} kg/mo)
          </text>

          {/* Bottom liquid sump tray */}
          <rect x="64" y="150" width="230" height="44" rx="6" fill="#233742" stroke="#7aaec2" />
          <text x="179" y="176" textAnchor="middle" fill="#f4f1ea" fontSize="13" fontWeight="700">
            Tray 1: Worm tea sump (dilute 1:10)
          </text>

          {/* Summary panel */}
          <rect x="322" y="34" width="214" height="160" rx="8" fill="#1d2f22" stroke="#486b4d" />
          <text x="340" y="64" fill="#9be3b0" fontSize="13" fontWeight="700">
            Health: {st.wormHealth.toUpperCase()}
          </text>
          <text x="340" y="94" fill="#f4f1ea" fontSize="13">
            Scraps eaten: {st.scrapKgPerWeek} kg/wk
          </text>
          <text x="340" y="124" fill="#f4f1ea" fontSize="13">
            Castings yield: {st.castingsKgPerMonth} kg/mo
          </text>
          <text x="340" y="154" fill={st.teaQuality === 'sweet-aerobic' ? '#f5c86b' : '#f09d6c'} fontSize="12">
            Tea: {st.teaQuality === 'sweet-aerobic' ? 'Sweet aerobic (1:10 water)' : st.teaQuality === 'acidic-avoid' ? 'Acidic — pause feed' : 'Foul — compost heap only'}
          </text>
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Weekly scraps turned</span>
          <span className={styles.metricValue}>{st.scrapKgPerWeek} kg</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Monthly castings</span>
          <span className={styles.metricValue}>{st.castingsKgPerMonth} kg</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Upward migration</span>
          <span className={styles.metricValue}>{st.migrationUpPct}%</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${tone}`} role="status">
        {st.wormHealth === 'thriving'
          ? 'Optimal 15–25 °C shade and wrung-sponge moisture: worms consume half their weight daily and leave clean castings behind.'
          : st.wormHealth === 'stressed'
            ? 'Worms are slowing down: adjust shade/moisture or balance acidic citrus with torn damp cardboard.'
            : 'Critical danger: extreme heat (>30 °C), stagnant flooding, or meat/dairy will kill worms — flood-drain immediately and cool with deep shade.'}
      </p>
    </section>
  );
}

// ── Ponds, Sand Dams & Vegetated Spillway Lab (07-earthworks & water-harvesting-l2) ─────────────

export function PondSandDamSpillwayLab() {
  const [system, setSystem] = useState<BasinSystemType>('sand-dam');
  const [dryMonths, setDryMonths] = useState(5);
  const [catchmentHa, setCatchmentHa] = useState(4);
  const [spillwayWidthM, setSpillwayWidthM] = useState(4);

  const st = computeSandDamSpillway(system, dryMonths, catchmentHa, spillwayWidthM);
  const tone = st.overflowRisk === 'safe-sheet' && st.retentionPct >= 60 ? styles.verdictGood : st.overflowRisk === 'wall-scour-risk' ? styles.verdictBad : styles.verdictWarn;

  return (
    <section className={styles.card} aria-label="Interactive pond evaporation vs sand dam and spillway lab">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Interactive hydrology lab · Storage &amp; overflow</span>
          <h3 className={`font-display ${styles.title}`}>Sand dam vs open pond &amp; level spillway sizing</h3>
          <p className={styles.sub}>
            Compare dry-season water kept open to sun vs stored safely in coarse river sand pores (~30–40%), and size a wide grassy spillway so storm floods never top the dam wall.
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.chips} role="group" aria-label="Storage structure type">
          <button
            type="button"
            className={`${styles.chip} ${system === 'open-pond' ? styles.chipActive : ''}`}
            aria-pressed={system === 'open-pond'}
            onClick={() => setSystem('open-pond')}
          >
            Open clay pond (120 kL)
          </button>
          <button
            type="button"
            className={`${styles.chip} ${system === 'sand-dam' ? styles.chipActive : ''}`}
            aria-pressed={system === 'sand-dam'}
            onClick={() => setSystem('sand-dam')}
          >
            Subsurface sand dam (120 kL pores)
          </button>
        </div>

        <div className={styles.sliderWrap}>
          <div className={styles.sliderLabel}>
            <label htmlFor="sd-months">Dry season elapsed</label>
            <span className={styles.sliderVal}>{st.dryMonths} months</span>
          </div>
          <input
            id="sd-months"
            className={styles.range}
            type="range"
            min={0}
            max={8}
            step={1}
            value={dryMonths}
            onChange={(e) => setDryMonths(Number(e.target.value))}
          />
        </div>

        <div className={styles.sliderWrap}>
          <div className={styles.sliderLabel}>
            <label htmlFor="sd-spill">Vegetated spillway width (catchment {st.catchmentHa} ha)</label>
            <span className={styles.sliderVal}>{st.spillwayWidthM} m</span>
          </div>
          <input
            id="sd-spill"
            className={styles.range}
            type="range"
            min={1}
            max={10}
            step={1}
            value={spillwayWidthM}
            onChange={(e) => setSpillwayWidthM(Number(e.target.value))}
          />
        </div>

        <div className={styles.chips} role="group" aria-label="Catchment storm area presets">
          {[2, 4, 8].map((ha) => (
            <button
              key={ha}
              type="button"
              className={`${styles.chip} ${catchmentHa === ha ? styles.chipActive : ''}`}
              aria-pressed={catchmentHa === ha}
              onClick={() => setCatchmentHa(ha)}
            >
              {ha} ha catchment ({(ha * 0.34).toFixed(1)} m³/s peak)
            </button>
          ))}
        </div>
      </div>

      <div className={styles.svgWrap}>
        <svg className={styles.svg} viewBox="0 0 560 215" role="img" aria-label="Dry season water retention comparison between open pond and sand dam">
          <rect width="560" height="215" fill="#162419" />
          <text x="20" y="28" fill="#f4f1ea" fontSize="13" fontWeight="700">
            Dry-season storage remaining (Month {st.dryMonths} of 8)
          </text>
          {st.months.map((m) => {
            const x = 32 + m.month * 56;
            const sandH = Math.round(m.sandDamPct * 1.15);
            const openH = Math.round(m.openPct * 1.15);
            const cur = m.month === st.dryMonths;
            return (
              <g key={m.month}>
                <rect x={x} y={170 - sandH} width="18" height={sandH} fill={system === 'sand-dam' ? '#63b7c2' : '#3a666d'} rx="3" />
                <rect x={x + 20} y={170 - openH} width="18" height={openH} fill={system === 'open-pond' ? '#e0b96c' : '#6c5a37'} rx="3" />
                {cur && <rect x={x - 3} y="46" width="44" height="128" fill="none" stroke="#ffffff" strokeWidth="1.5" rx="4" />}
                <text x={x + 19} y="192" textAnchor="middle" fill={cur ? '#ffffff' : '#cbe5c6'} fontSize="12">
                  M{m.month}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Water kept at month {st.dryMonths}</span>
          <span className={styles.metricValue}>{st.usableLeftKL} kL ({st.retentionPct}%)</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Evaporation loss</span>
          <span className={styles.metricValue}>{st.evapLostKL} kL</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>Spillway vs peak flow</span>
          <span className={styles.metricValue}>{st.spillwayCapacityM3s} / {st.peakRunoffM3s} m³/s</span>
        </div>
      </div>

      <p className={`${styles.verdict} ${tone}`} role="status">
        {st.overflowRisk === 'wall-scour-risk'
          ? `Spillway too narrow (${st.spillwayCapacityM3s} m³/s < ${st.peakRunoffM3s} m³/s storm peak)! Widen the grassed level sill to avoid wall scour.`
          : system === 'sand-dam'
            ? `Safe spillway capacity. Coarse sand shields ${st.usableLeftKL} kL below the surface evaporation lid with zero mosquito breeding.`
            : `Safe spillway, but open sun loses ${st.evapLostKL} kL by month ${st.dryMonths}; shade trees and deeper bowls reduce losses.`}
      </p>
    </section>
  );
}

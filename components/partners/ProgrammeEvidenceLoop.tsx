'use client';

import { useState } from 'react';
import { CheckCircle2, CloudOff, FileText, MapPin, Sprout, Users, Wifi } from 'lucide-react';

interface StageSpec {
  step: number;
  title: string;
  actor: string;
  offlineBehaviour: string;
  syncedEvidence: string;
}

const STAGES: StageSpec[] = [
  {
    step: 1,
    title: 'Satellite parcel & contour baseline',
    actor: 'Grower + facilitator on ground',
    offlineBehaviour: 'Boundary coordinates, slope & area cached locally on the device after mapping.',
    syncedEvidence: 'Geo-referenced site polygon (m² / ha), elevation & catchment profile.',
  },
  {
    step: 2,
    title: 'Zoned 197-species & seasonal plan',
    actor: 'Grower in Design Studio',
    offlineBehaviour: 'Beds, water tanks & seasonal sowing windows edited offline without losing work.',
    syncedEvidence: 'Dated bed-by-bed crop schedule & species water-need inventory.',
  },
  {
    step: 3,
    title: 'Homestead harvest, sale & slip log',
    actor: 'Grower at kitchen / garden gate',
    offlineBehaviour: 'Kilograms harvested, cash sales & photo slips queue safely in device storage at 0 signal.',
    syncedEvidence: 'Timestamped production & income ledger isolated per grower account.',
  },
  {
    step: 4,
    title: 'Mentor field visit & coaching check',
    actor: 'Field mentor / extension officer',
    offlineBehaviour: 'Visit notes, survival counts & course progress recorded on-site, synced back in town.',
    syncedEvidence: 'Reviewed field observations paired with grower self-records.',
  },
  {
    step: 5,
    title: 'Cohort MEL & branded funder report',
    actor: 'NGO coordinator & funder',
    offlineBehaviour: 'Queued homestead records reconcile automatically as soon as any signal returns.',
    syncedEvidence: 'Cohort progress dashboard + downloadable PDF evidence pack.',
  },
];

export default function ProgrammeEvidenceLoop() {
  const [activeStep, setActiveStep] = useState(3);
  const [offlineMode, setOfflineMode] = useState(true);

  const current = STAGES[activeStep - 1];

  return (
    <section
      id="programme-evidence-loop"
      className="px-5 sm:px-8 lg:px-10 py-14 sm:py-16 border-b"
      style={{ borderColor: 'var(--border)', background: 'var(--bg-0)', scrollMarginTop: 72 }}
      aria-label="Interactive field-to-funder offline evidence pipeline"
    >
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="block text-[13px] font-sans font-semibold uppercase tracking-[0.14em] text-[var(--color-forest-800)]">
              How field evidence travels
            </span>
            <h2 className="mt-2 font-display font-semibold text-[26px] sm:text-[32px] leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
              From a zero-signal homestead to a verified funder pack
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Select any stage below and toggle homestead signal to inspect how grower logs stay safe offline and reconcile into programme reporting.
            </p>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Connectivity state">
            <button
              type="button"
              onClick={() => setOfflineMode(true)}
              aria-pressed={offlineMode}
              className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 min-h-[44px] text-[13px] font-sans font-semibold border cursor-pointer transition-colors"
              style={{
                borderColor: offlineMode ? 'var(--color-forest-800)' : 'var(--border)',
                background: offlineMode ? 'var(--bg-1)' : 'var(--bg-0)',
                color: offlineMode ? 'var(--color-forest-800)' : 'var(--text-primary)',
              }}
            >
              <CloudOff size={15} aria-hidden />
              Homestead offline (0 signal)
            </button>
            <button
              type="button"
              onClick={() => setOfflineMode(false)}
              aria-pressed={!offlineMode}
              className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 min-h-[44px] text-[13px] font-sans font-semibold border cursor-pointer transition-colors"
              style={{
                borderColor: !offlineMode ? 'var(--color-forest-800)' : 'var(--border)',
                background: !offlineMode ? 'var(--bg-1)' : 'var(--bg-0)',
                color: !offlineMode ? 'var(--color-forest-800)' : 'var(--text-primary)',
              }}
            >
              <Wifi size={15} aria-hidden />
              Back in town (synced)
            </button>
          </div>
        </div>

        {/* Interactive 5-node SVG pipeline */}
        <div
          className="mt-7 rounded-2xl overflow-hidden border"
          style={{ borderColor: 'var(--border)', background: '#131E17' }}
        >
          <svg
            viewBox="0 0 880 186"
            className="block w-full h-auto"
            role="img"
            aria-label="Five-stage programme evidence pipeline showing offline device queue and town sync"
          >
            <rect width={880} height={186} fill="#131E17" />

            {/* Connecting pipeline segments */}
            {[0, 1, 2, 3].map((idx) => {
              const x1 = 108 + idx * 166;
              const x2 = 108 + (idx + 1) * 166;
              const queuedGap = offlineMode && idx === 2;
              return (
                <g key={idx}>
                  <line
                    x1={x1 + 26}
                    y1={84}
                    x2={x2 - 26}
                    y2={84}
                    stroke={queuedGap ? '#F2C14E' : '#8FD694'}
                    strokeWidth={3}
                    strokeDasharray={queuedGap ? '7 6' : undefined}
                  />
                  {queuedGap && (
                    <text x={(x1 + x2) / 2} y={62} textAnchor="middle" fill="#F2C14E" fontSize={12} fontFamily="monospace">
                      Queued on phone
                    </text>
                  )}
                  {!offlineMode && idx === 2 && (
                    <text x={(x1 + x2) / 2} y={62} textAnchor="middle" fill="#8FD694" fontSize={12} fontFamily="monospace">
                      Synced on 4G/Wi-Fi
                    </text>
                  )}
                </g>
              );
            })}

            {/* Five stage nodes */}
            {STAGES.map((st, idx) => {
              const isSelected = st.step === activeStep;
              const labels = ['1. Parcel', '2. Plan', '3. Harvest', '4. Mentor', '5. Funder PDF'];
              const xPos = 108 + idx * 166;
              return (
                <g
                  key={st.step}
                  onClick={() => setActiveStep(st.step)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={xPos}
                    cy={84}
                    r={isSelected ? 27 : 22}
                    fill={isSelected ? '#2A5C38' : '#1E2E23'}
                    stroke={isSelected ? '#F2C14E' : '#6C9A76'}
                    strokeWidth={isSelected ? 3 : 1.8}
                  />
                  <text
                    x={xPos}
                    y={89}
                    textAnchor="middle"
                    fill="#F5EFE3"
                    fontSize={14}
                    fontWeight={700}
                    fontFamily="sans-serif"
                  >
                    0{st.step}
                  </text>
                  <text
                    x={xPos}
                    y={132}
                    textAnchor="middle"
                    fill={isSelected ? '#F2C14E' : '#D6CEB8'}
                    fontSize={12.5}
                    fontWeight={isSelected ? 700 : 500}
                    fontFamily="sans-serif"
                  >
                    {labels[idx]}
                  </text>
                </g>
              );
            })}

            <text x={440} y={168} textAnchor="middle" fill="#D6CEB8" fontSize={12.5} fontFamily="sans-serif">
              {offlineMode
                ? 'Zero-signal mode: stages 1–3 write straight to on-device storage; nothing blocks a grower in the field.'
                : 'Connected mode: queued field logs, photos and mentor checks sync into cohort dashboards and PDF packs.'}
            </text>
          </svg>
        </div>

        {/* Stage selector buttons + active inspection card */}
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Select pipeline stage">
          {STAGES.map((st) => {
            const Icon = st.step === 1 ? MapPin : st.step === 2 ? Sprout : st.step === 3 ? CheckCircle2 : st.step === 4 ? Users : FileText;
            const active = st.step === activeStep;
            return (
              <button
                key={st.step}
                type="button"
                onClick={() => setActiveStep(st.step)}
                aria-pressed={active}
                className="inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 min-h-[44px] text-[13px] font-sans font-semibold border cursor-pointer transition-colors"
                style={{
                  borderColor: active ? 'var(--color-forest-800)' : 'var(--border)',
                  background: active ? 'var(--bg-1)' : 'var(--bg-0)',
                  color: active ? 'var(--color-forest-800)' : 'var(--text-primary)',
                }}
              >
                <Icon size={15} aria-hidden />
                {st.step}. {st.title}
              </button>
            );
          })}
        </div>

        <div
          className="mt-4 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4 border"
          style={{ background: 'var(--bg-1)', borderColor: 'var(--border)' }}
        >
          <div>
            <div className="text-[12px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Stage {current.step} · Who acts
            </div>
            <div className="mt-1 font-display font-semibold text-[16px] text-[var(--text-primary)]">{current.title}</div>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)]">{current.actor}</p>
          </div>
          <div>
            <div className="text-[12px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              On a homestead with no signal
            </div>
            <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-primary)]">{current.offlineBehaviour}</p>
          </div>
          <div>
            <div className="text-[12px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Verified programme output
            </div>
            <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-primary)]">{current.syncedEvidence}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

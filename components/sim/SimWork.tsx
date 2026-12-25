'use client';

import { useEffect, useState } from 'react';
import type { SimPlan, SimStage, StageId } from '@/lib/sim/types';
import { BasisTag, monthLabel, rand } from './SimShared';
import styles from './Sim.module.css';

export interface CrewFigures { crewSize: number; dayRateRand: number }

/** Commits a whole number when the officer stops typing, so the plan is not rebuilt per key. */
function NumberField({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit(v: number): void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  useEffect(() => {
    const v = Math.round(Number(text));
    if (v === value || !(v >= min && v <= max)) return;
    const t = setTimeout(() => onCommit(v), 600);
    return () => clearTimeout(t);
  }, [text, value, min, max, onCommit]);
  return <label className={styles.field}>{label}
    <input type="number" inputMode="numeric" min={min} max={max} value={text} onChange={e => setText(e.target.value)} onBlur={() => setText(String(value))} />
  </label>;
}

const duration = (s: SimStage) => `${s.months} ${s.months === 1 ? 'month' : 'months'}`;

export default function SimWork({ plan, crew, onCrew, activeStage, onStage }: {
  plan: SimPlan; crew: CrewFigures; onCrew(next: CrewFigures): void; activeStage: StageId | null; onStage(stage: SimStage): void;
}) {
  const work = plan.stages.filter(s => s.id !== 'today');
  const days = work.reduce((a, s) => a + s.labourDays, 0);
  const material = work.reduce((a, s) => a + s.materialCost, 0);
  const labour = work.reduce((a, s) => a + s.labourCost, 0);
  return <section aria-label="Stages of work">
    <fieldset className={styles.example}>
      <legend>Example figures. Put in your own.</legend>
      <NumberField label="People working" value={crew.crewSize} min={1} max={50} onCommit={crewSize => onCrew({ ...crew, crewSize })} />
      <NumberField label="Pay per day (rand)" value={crew.dayRateRand} min={0} max={5000} onCommit={dayRateRand => onCrew({ ...crew, dayRateRand })} />
    </fieldset>
    {!work.length && <p>Nothing new is drawn yet, so there is no work to plan.</p>}
    <ol className={styles.stages}>
      {work.map(s => <li key={s.id}>
        <button type="button" className={styles.stage} aria-pressed={activeStage === s.id} onClick={() => onStage(s)}>
          <strong>{s.title}</strong>
          <span>Starts {s.startMonth === 1 ? 'in month 1' : `in month ${s.startMonth}`}, takes {duration(s)}</span>
          <dl>
            <div><dt>Days of work</dt><dd>{s.labourDays}</dd></div>
            <div><dt>Materials</dt><dd>{rand(s.materialCost)}</dd></div>
            <div><dt>Wages</dt><dd>{rand(s.labourCost)}</dd></div>
          </dl>
        </button>
        {activeStage === s.id && <ul className={styles.lines}>
          {s.lines.map(l => <li key={l.label}><span>{l.label}: {l.qty} {l.unit}</span><span>{l.labourDays} days, {rand(l.cost)}</span></li>)}
        </ul>}
      </li>)}
    </ol>
    {work.length > 0 && <p className={styles.total} data-testid="work-total">
      In all: {Math.round(days * 10) / 10} days of work, materials {rand(material)}, wages {rand(labour)}. Work ends around {monthLabel(work[work.length - 1].startMonth - 1 + work[work.length - 1].months).toLowerCase()}.
    </p>}
    <details className={styles.details}>
      <summary>How these figures are worked out</summary>
      <ul className={styles.facts}>{plan.assumptions.map(a => <li key={a.text}>{a.text} <BasisTag basis={a.basis} /></li>)}</ul>
    </details>
  </section>;
}

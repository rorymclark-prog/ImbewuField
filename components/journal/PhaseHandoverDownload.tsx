'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { isJournalDate, JOURNAL_CATEGORIES } from '@/lib/field-journal';
import { downloadFile } from '@/lib/file-delivery';
import { buildPhaseHandoverHtml } from '@/lib/international/projects/phase-handover';
import type { PhaseWorkPhase, PhaseWorkReview } from '@/lib/phase-work-review';
import styles from './PhaseObservationPicker.module.css';

const dateField = 'min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-1)] p-2';
const changed = 'The saved phase or journal changed. Reopen the phase to check current records.';

export default function PhaseHandoverDownload({ phase, review, isCurrent }: {
  phase: PhaseWorkPhase;
  review: PhaseWorkReview;
  isCurrent: () => boolean;
}) {
  const id = useId();
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef<object | null>(null);
  useEffect(() => () => { operation.current = null; }, []);

  const validPeriod = isJournalDate(periodStart) && isJournalDate(periodEnd) && periodStart <= periodEnd;
  const candidates = validPeriod ? phase.features.flatMap(feature =>
    feature.observations.filter(entry => entry.observedOn >= periodStart && entry.observedOn <= periodEnd)
      .map(entry => ({ entry, featureLabel: feature.label }))) : [];

  function invalidateDownload() {
    operation.current = null;
    setBusy(false);
    setMessage('');
  }

  function updateDate(setter: (value: string) => void, value: string) {
    invalidateDownload();
    setter(value);
    setSelected(new Set());
  }

  function toggle(id: string, checked: boolean) {
    invalidateDownload();
    setSelected(previous => {
      const next = new Set(previous);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  }

  async function download() {
    if (!validPeriod || operation.current) return;
    if (!isCurrent()) { setMessage(changed); return; }
    const fresh = review.read(phase.phaseKey);
    if (!fresh || !isCurrent()) { setMessage(changed); return; }
    const html = buildPhaseHandoverHtml({
      siteName: review.siteName, sample: review.sample, phase: fresh,
      periodStart, periodEnd, selectedRecordIds: [...selected],
    });
    if (!html) { setMessage('Check the dates and selected observations before downloading.'); return; }

    const token = {};
    operation.current = token;
    const current = () => operation.current === token && isCurrent();
    setBusy(true);
    setMessage('');
    try {
      const filename = review.sample ? 'DEMO-phase-handover.html' : 'phase-handover.html';
      const result = await downloadFile(new Blob([html], { type: 'text/html;charset=utf-8' }), filename, current, current);
      if (operation.current === token) {
        setMessage(result === 'downloaded' ? 'Printable handover downloaded.' : changed);
      }
    } catch {
      if (operation.current === token) setMessage('The handover could not be downloaded. Try again.');
    } finally {
      if (operation.current === token) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  return <details className="rounded-lg border border-[var(--border)] px-3">
    <summary className="min-h-11 cursor-pointer py-2 font-semibold">Print phase handover</summary>
    <form className="grid gap-3 pb-3" aria-label="Phase handover"
      onSubmit={event => { event.preventDefault(); void download(); }}>
      <p>Choose the dates and observation references. The handover includes mapped work and the references you select.</p>
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>First reporting day
            <input className={dateField} type="date" required value={periodStart}
              onChange={event => updateDate(setPeriodStart, event.target.value)} />
          </label>
          <label>Last reporting day
            <input className={dateField} type="date" required value={periodEnd}
              onChange={event => updateDate(setPeriodEnd, event.target.value)} />
          </label>
        </div>
        {periodStart && periodEnd && !validPeriod && <p role="status">Choose an ordered reporting period.</p>}
        {validPeriod && (candidates.length ? (
          <div className="grid gap-2" role="group" aria-label="Observations to include">
            {candidates.map(({ entry, featureLabel }, index) => {
              const optionId = `${id}-${index}`;
              return <div key={entry.recordId} className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
                <input id={optionId} type="checkbox" checked={selected.has(entry.recordId)}
                  onChange={event => toggle(entry.recordId, event.target.checked)} />
                <label htmlFor={optionId}>
                  {featureLabel} · {entry.observedOn} · {JOURNAL_CATEGORIES.find(category => category.key === entry.category)?.label ?? 'Observation'} · Ref {entry.recordId}
                </label>
              </div>;
            })}
          </div>
        ) : <p>No checked observations fall within these dates.</p>)}
        {validPeriod && <p>{selected.size} selected {selected.size === 1 ? 'observation' : 'observations'}.</p>}
        <div className={styles.actions}>
          <button type="submit" disabled={!validPeriod || busy}>Download printable handover</button>
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}

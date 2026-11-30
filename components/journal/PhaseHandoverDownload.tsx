'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { readPhaseHandoverCosts } from '@/lib/db/phase-handover-costs';
import { isJournalDate, JOURNAL_CATEGORIES } from '@/lib/field-journal';
import { downloadFile } from '@/lib/file-delivery';
import { randCentsLabel } from '@/lib/format-figures';
import { phaseCostCategoryLabel, phaseHandoverCostsMatch, selectedPhaseHandoverCosts, type PhaseCostSource } from '@/lib/international/projects/phase-handover-costs';
import { buildPhaseHandoverHtml } from '@/lib/international/projects/phase-handover';
import type { PhaseWorkPhase, PhaseWorkReview } from '@/lib/phase-work-review';
import styles from './PhaseObservationPicker.module.css';

const dateField = 'min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-1)] p-2';
const changed = 'The saved phase or journal changed. Reopen the phase to check current records.';
const changedCosts = 'The selected costs could not be verified. Check expenses again before including them.';

export default function PhaseHandoverDownload({ phase, review, isCurrent }: {
  phase: PhaseWorkPhase;
  review: PhaseWorkReview;
  isCurrent: () => boolean;
}) {
  const id = useId();
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [costs, setCosts] = useState<PhaseCostSource | null>(null);
  const [selectedCosts, setSelectedCosts] = useState<ReadonlySet<string>>(new Set());
  const [confirmedCosts, setConfirmedCosts] = useState(false);
  const [checkingCosts, setCheckingCosts] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef<object | null>(null);
  const costRead = useRef<object | null>(null);
  useEffect(() => () => { operation.current = null; costRead.current = null; }, []);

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
    resetCosts();
    setter(value);
    setSelected(new Set());
  }

  function resetCosts() {
    costRead.current = null;
    setCheckingCosts(false);
    setCosts(null);
    setSelectedCosts(new Set());
    setConfirmedCosts(false);
  }

  function toggle(set: typeof setSelected, id: string, checked: boolean) {
    invalidateDownload();
    set(previous => {
      const next = new Set(previous);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  }

  async function checkCosts() {
    if (!validPeriod || costRead.current || operation.current) return;
    if (!isCurrent()) { setMessage(changed); return; }
    invalidateDownload();
    resetCosts();
    const token = {};
    costRead.current = token;
    setCheckingCosts(true);
    const current = () => costRead.current === token && isCurrent();
    const source = await readPhaseHandoverCosts(periodStart, periodEnd, review.sample, current);
    if (costRead.current !== token) return;
    costRead.current = null;
    setCheckingCosts(false);
    if (!isCurrent()) { setMessage(changed); return; }
    setCosts(source);
  }

  async function download() {
    if (!validPeriod || operation.current || (selectedCosts.size > 0 && !confirmedCosts)) return;
    if (!isCurrent()) { setMessage(changed); return; }
    const costSelection = selectedCosts.size ? selectedPhaseHandoverCosts(costs, selectedCosts) : [];
    if (!costSelection) {
      resetCosts();
      setMessage(changedCosts);
      return;
    }

    const token = {};
    operation.current = token;
    const current = () => operation.current === token && isCurrent();
    setBusy(true);
    setMessage('');
    let costsChanged = false;
    const checkDelivery = async () => {
      if (!current()) return false;
      if (!costSelection.length) return true;
      const latest = await readPhaseHandoverCosts(periodStart, periodEnd, review.sample, current);
      if (!current()) return false;
      costsChanged = !phaseHandoverCostsMatch(costSelection, latest);
      return !costsChanged;
    };
    try {
      const fresh = review.read(phase.phaseKey);
      if (!fresh || !current()) { setMessage(changed); return; }
      const html = buildPhaseHandoverHtml({
        siteName: review.siteName, sample: review.sample, phase: fresh,
        periodStart, periodEnd, selectedRecordIds: [...selected],
        costReferences: costSelection,
        costsChecked: costs?.status === 'ready',
      });
      if (!html) { setMessage('Check the dates and selected records before downloading.'); return; }
      const filename = review.sample ? 'DEMO-phase-handover.html' : 'phase-handover.html';
      const result = await downloadFile(new Blob([html], { type: 'text/html;charset=utf-8' }), filename, checkDelivery, current);
      if (operation.current === token) {
        if (costsChanged) resetCosts();
        setMessage(result === 'downloaded' ? 'Printable handover downloaded.' : costsChanged ? changedCosts : changed);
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
                  onChange={event => toggle(setSelected, entry.recordId, event.target.checked)} />
                <label htmlFor={optionId}>
                  {featureLabel} · {entry.observedOn} · {JOURNAL_CATEGORIES.find(category => category.key === entry.category)?.label ?? 'Observation'} · Ref {entry.recordId}
                </label>
              </div>;
            })}
          </div>
        ) : <p>No checked observations fall within these dates.</p>)}
        {validPeriod && <p>{selected.size} selected {selected.size === 1 ? 'observation' : 'observations'}.</p>}
        {validPeriod && <div className="grid gap-2 rounded-lg border border-[var(--border)] p-3">
          <h4 className="font-semibold">Costs to include</h4>
          <p>Optional. Choose costs you can confirm belong to this site and phase.</p>
          <div className={styles.actions}>
            <button type="button" disabled={checkingCosts} onClick={() => void checkCosts()}>
              {costs ? 'Check expenses again' : 'Check expenses for these dates'}
            </button>
          </div>
          {checkingCosts && <p role="status">Checking your expense records…</p>}
          {costs?.status === 'held' && <p role="status">Cost evidence unavailable. You can still download the handover.</p>}
          {costs?.status === 'ready' && <>
            {costs.options.length ? <div className="grid gap-2" role="group" aria-label="Expenses to include">
              {costs.options.map((cost, index) => (
                <div key={cost.recordId} className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
                  <input id={`${id}-cost-${index}`} type="checkbox" checked={selectedCosts.has(cost.recordId)} onChange={event => {
                    toggle(setSelectedCosts, cost.recordId, event.target.checked);
                    setConfirmedCosts(false);
                  }} />
                  <label htmlFor={`${id}-cost-${index}`}>
                    {cost.item} · {cost.spentOn} · {phaseCostCategoryLabel(cost.category)} · {randCentsLabel(cost.amount)} · Ref {cost.recordId}
                  </label>
                </div>
              ))}
            </div> : <p>No expenses are available to select for these dates.</p>}
            {costs.hasHeldRows && <p>Some expenses could not be checked and are unavailable to select.</p>}
            {selectedCosts.size > 0 && <div className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
              <input id={`${id}-cost-confirm`} type="checkbox" checked={confirmedCosts} onChange={event => {
                invalidateDownload();
                setConfirmedCosts(event.target.checked);
              }} />
              <label htmlFor={`${id}-cost-confirm`}>I confirm the selected costs belong to {review.siteName}, phase {phase.title}.</label>
            </div>}
          </>}
        </div>}
        <div className={styles.actions}>
          <button type="submit" disabled={!validPeriod || busy || (selectedCosts.size > 0 && !confirmedCosts)}>Download printable handover</button>
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}

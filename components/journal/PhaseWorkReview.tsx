'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { DESIGN_CANVAS_CHANGED_EVENT } from '@/lib/design-canvas';
import { JOURNAL_CATEGORIES, JOURNAL_CHANGED_EVENT } from '@/lib/field-journal';
import { JOURNAL_STORAGE_EVENT } from '@/lib/journal-storage';
import { phaseJournalSites, type PhaseJournalDraft } from '@/lib/phase-journal-source';
import { openPhaseWorkReview, type PhaseObservationReference } from '@/lib/phase-work-review';
import { SAMPLE_MODE_EVENT } from '@/lib/sample-mode';
import PhaseHandoverDownload from './PhaseHandoverDownload';
import styles from './PhaseObservationPicker.module.css';

type Review = NonNullable<ReturnType<typeof openPhaseWorkReview>>;
type Phase = NonNullable<ReturnType<Review['read']>>;

interface Selection {
  placeId: string;
  review: Review | null;
  phase: Phase | null;
  changed: boolean;
}

const emptySelection: Selection = { placeId: '', review: null, phase: null, changed: false };
const sourceEvents = [
  DESIGN_CANVAS_CHANGED_EVENT,
  JOURNAL_CHANGED_EVENT,
  JOURNAL_STORAGE_EVENT,
  SAMPLE_MODE_EVENT,
  'permamap-places-changed',
  'focus',
  'storage',
] as const;

interface ReviewProps {
  onRecord: (draft: PhaseJournalDraft, reference?: PhaseObservationReference) => void;
}

function ReviewPanel({ onRecord }: ReviewProps) {
  const headingId = useId();
  const [sites, setSites] = useState<ReturnType<typeof phaseJournalSites> | null>(null);
  const [selection, setSelection] = useState<Selection>(emptySelection);
  const current = useRef<{ placeId: string; review: Review; phaseKey: string } | null>(null);

  const release = useCallback(() => {
    const previous = current.current;
    current.current = null;
    previous?.review.release();
  }, []);

  useEffect(() => {
    function refresh(event?: Event) {
      const nextSites = phaseJournalSites();
      const active = current.current;
      const hasSite = (id: string) => nextSites.some(site => site.id === id);
      // The same workspace can start a new session, and held journal evidence
      // can become available without a readable journal in the original review.
      const sourceChanged = event?.type === SAMPLE_MODE_EVENT
        || event?.type === JOURNAL_CHANGED_EVENT || event?.type === JOURNAL_STORAGE_EVENT
        || (active !== null && (!hasSite(active.placeId) || !active.review.isCurrent()));
      if (sourceChanged) release();
      setSites(nextSites);
      setSelection(previous => {
        if (previous.placeId && (sourceChanged || !hasSite(previous.placeId))) {
          return { ...emptySelection, changed: true };
        }
        return previous;
      });
    }
    refresh();
    for (const event of sourceEvents) window.addEventListener(event, refresh);
    return () => {
      for (const event of sourceEvents) window.removeEventListener(event, refresh);
      release();
    };
  }, [release]);

  function withdraw() {
    release();
    setSites(phaseJournalSites());
    setSelection({ ...emptySelection, changed: true });
  }

  function chooseSite(placeId: string) {
    release();
    const review = placeId ? openPhaseWorkReview(placeId) : null;
    if (review && !review.isCurrent()) {
      review.release();
      withdraw();
      return;
    }
    if (review) current.current = { placeId, review, phaseKey: '' };
    setSelection({ placeId, review, phase: null, changed: false });
  }

  function choosePhase(key: string) {
    const { placeId, review } = selection;
    if (!review || current.current?.review !== review || !review.isCurrent()) {
      withdraw();
      return;
    }
    const phase = key ? review.read(key) : null;
    if ((key && !phase) || current.current?.review !== review || !review.isCurrent()) {
      withdraw();
      return;
    }
    current.current.phaseKey = key;
    setSelection({ placeId, review, phase, changed: false });
  }

  function record(featureId: string, recordId?: string) {
    const { review, phase } = selection;
    const active = current.current;
    if (!phase || phase.evidence !== 'checked' || !review || active?.review !== review || active.phaseKey !== phase.phaseKey) return;
    const reference = recordId === undefined ? undefined : review.readObservation(phase.phaseKey, featureId, recordId);
    if (reference === null) { withdraw(); return; }
    const draft = review.prepareObservation(phase.phaseKey, featureId);
    if (!draft) { withdraw(); return; }
    onRecord(draft, reference);
  }

  const { changed, phase, placeId, review } = selection;
  return (
    <section aria-labelledby={headingId} className={styles.picker} lang="en">
      <h2 id={headingId} className="font-semibold">Phase work review</h2>
      <p>Compare features in a saved design with their dated journal observations.</p>
      {sites === null ? <p role="status">Checking saved sites…</p> : sites.length ? (
        <label>Saved site
          <select value={placeId} onChange={event => chooseSite(event.target.value)}>
            <option value="">Choose a site</option>
            {sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select>
        </label>
      ) : <p>Save a mapped design in Design Studio to review its phases.</p>}
      {changed && <p role="status">The saved site, design or journal changed. Choose the site again to review current work.</p>}
      {placeId && !review && <p role="status">The saved design could not be checked for this site.</p>}
      {review?.sample && <p>This review uses the sample workspace.</p>}
      {review?.hasAmbiguousNames && <p>Features with indistinguishable names are held. Give them distinct names in Design Studio.</p>}
      {review && !review.phases.length && <p>No checked planned features are available for this design.</p>}
      {!!review?.phases.length && <label>Design phase
        <select value={phase?.phaseKey ?? ''} onChange={event => choosePhase(event.target.value)}>
          <option value="">Choose a phase</option>
          {review.phases.map(candidate => <option key={candidate.key} value={candidate.key}>{candidate.title}</option>)}
        </select>
      </label>}
      {phase && <div className="grid gap-2 border-t border-[var(--border)] pt-3">
        <h3 className="text-sm font-semibold">{phase.title}</h3>
        <p>{phase.features.length} planned {phase.features.length === 1 ? 'feature' : 'features'} in {review?.siteName}.</p>
        <p>Completion and outcomes are unconfirmed in this review.</p>
        {phase.evidence === 'held' ? (
          <p role="status">Journal evidence is unavailable for this phase. Check the journal storage status, then reopen the site.</p>
        ) : phase.heldCount > 0 && (
          <p role="status">{phase.heldCount} linked journal {phase.heldCount === 1 ? 'record needs' : 'records need'} review.</p>
        )}
        {phase.hasUncheckedReferences && (
          <p role="status">Some journal phase references could not be checked or assigned to a design phase.</p>
        )}
        {review && phase.evidence === 'checked' && (
          <PhaseHandoverDownload key={phase.phaseKey} phase={phase} review={review}
            isCurrent={() => current.current?.review === review && current.current.phaseKey === phase.phaseKey && review.isCurrent()} />
        )}
        <ul className="m-0 grid list-none gap-2 p-0" aria-label="Planned features and journal observations">
          {phase.features.map(feature => (
            <li key={feature.id} className="min-w-0 rounded-lg border border-[var(--border)] px-3 py-2 [overflow-wrap:anywhere]">
              <strong className="block text-sm">{feature.label}</strong>
              {phase.evidence === 'checked' && (feature.observations.length ? (
                <ul className="m-0 mt-1 grid list-none gap-1 p-0 text-sm text-[var(--text-secondary)]" aria-label={`Recorded observations for ${feature.label}`}>
                  {feature.observations.map(observation => (
                    <li key={observation.recordId}>
                      <div className="flex flex-wrap gap-x-2">
                        <time dateTime={observation.observedOn}>{observation.observedOn}</time>
                        <span>{JOURNAL_CATEGORIES.find(category => category.key === observation.category)?.label ?? 'Observation'}</span>
                        <span>Ref {observation.recordId}</span>
                      </div>
                      <button type="button" className="min-h-11 underline"
                        aria-label={`Follow up ${feature.label} observation from ${observation.observedOn}, ref ${observation.recordId}`}
                        onClick={() => record(feature.id, observation.recordId)}>Follow up observation</button>
                    </li>
                  ))}
                </ul>
              ) : <p>No checked observations.</p>)}
              {phase.evidence === 'checked' && (
                <button type="button" aria-label={`Record observation for ${feature.label}`}
                  className="mt-2 min-h-11 rounded-lg border border-[var(--border)] px-3 py-2"
                  onClick={() => record(feature.id)}>Record observation</button>
              )}
            </li>
          ))}
        </ul>
      </div>}
    </section>
  );
}

export default function PhaseWorkReview({ onRecord }: ReviewProps) {
  const { user, loading } = useAuth();
  return loading ? null : <ReviewPanel key={user ? `uid:${user.uid}` : 'guest'} onRecord={onRecord} />;
}

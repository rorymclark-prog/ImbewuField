import { inspectJournalPhaseLink, isJournalDate, type JournalEntry } from './field-journal';
import { captureGrowerReportJournal } from './grower-progress-report';
import {
  confirmPhaseJournalFeature, currentPhaseJournalLink, phaseJournalSourceIsCurrent,
  releasePhaseJournalDraft, releasePhaseJournalSource, reviewPhaseJournalSource,
  type PhaseJournalDraft, type PhaseJournalFeature, type PhaseJournalSource,
} from './phase-journal-source';
import { isSampleMode } from './sample-mode';

interface PhaseWorkObservation {
  readonly recordId: string;
  readonly observedOn: string;
  readonly category: string;
}

export interface PhaseObservationReference {
  readonly recordId: string;
  readonly observedOn: string;
  readonly title: string;
  readonly notes: string;
  isCurrent(): boolean;
}

export interface PhaseWorkPhase {
  readonly phaseKey: string;
  readonly title: string;
  readonly evidence: 'checked' | 'held';
  readonly heldCount: number;
  readonly hasUncheckedReferences: boolean;
  readonly features: readonly (PhaseJournalFeature & { readonly observations: readonly PhaseWorkObservation[] })[];
}

export interface PhaseWorkReview {
  readonly siteName: string;
  readonly sample: boolean;
  readonly hasAmbiguousNames: boolean;
  readonly phases: readonly { key: string; title: string }[];
  read(phaseKey: string): PhaseWorkPhase | null;
  readObservation(phaseKey: string, featureId: string, recordId: string): PhaseObservationReference | null;
  prepareObservation(phaseKey: string, featureId: string): PhaseJournalDraft | null;
  isCurrent(): boolean;
  release(): void;
}

function projectPhase(
  source: PhaseJournalSource,
  placeId: string,
  phase: PhaseJournalSource['phases'][number],
  entries: readonly JournalEntry[] | null,
): PhaseWorkPhase {
  const counts = new Map<string, number>();
  const features = new Map(phase.features.map(feature => [feature.id, feature]));
  const observations = new Map<string, PhaseWorkObservation[]>();
  for (const entry of entries ?? []) counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
  let heldCount = 0;
  let hasUncheckedReferences = false;
  for (const entry of entries ?? []) {
    const inspection = inspectJournalPhaseLink(entry);
    // A malformed or newer link has no verified scope. Disclose the gap
    // without attaching it to this site, phase or a specific feature.
    if (inspection.status === 'held') hasUncheckedReferences = true;
    if (inspection.status !== 'recorded') continue;
    const { link } = inspection;
    if (link.siteId !== source.siteId || link.placeId !== placeId || link.phaseKey !== phase.key) continue;
    const feature = features.get(link.featureId);
    if (counts.get(entry.id) !== 1 || feature?.kind !== link.featureKind || !isJournalDate(entry.date)) {
      heldCount++;
      continue;
    }
    const records = observations.get(feature.id) ?? [];
    records.push({ recordId: entry.id, observedOn: entry.date, category: entry.category });
    observations.set(feature.id, records);
  }
  return {
    phaseKey: phase.key, title: phase.title, evidence: entries === null ? 'held' : 'checked',
    heldCount, hasUncheckedReferences,
    features: phase.features.map(feature => ({
      ...feature,
      observations: (observations.get(feature.id) ?? []).sort((a, b) =>
        b.observedOn.localeCompare(a.observedOn) || a.recordId.localeCompare(b.recordId)),
    })),
  };
}

/** Private, read-only view of the chosen design and journal. A note proves it
 * was recorded, not that the mapped work is complete. */
export function openPhaseWorkReview(placeId: string): PhaseWorkReview | null {
  const sample = isSampleMode();
  const source = reviewPhaseJournalSource(placeId);
  if (!source) return null;
  const journal = captureGrowerReportJournal(sample);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    journal?.release();
    releasePhaseJournalSource(source);
  };
  const isCurrent = () => {
    if (!released && isSampleMode() === sample && phaseJournalSourceIsCurrent(source)
      && (journal?.isCurrent() ?? true)) return true;
    release();
    return false;
  };
  if (!isCurrent()) return null;
  const read = (phaseKey: string): PhaseWorkPhase | null => {
    if (!isCurrent()) return null;
    const phase = source.phases.find(candidate => candidate.key === phaseKey);
    if (!phase) return null;
    const view = projectPhase(source, placeId, phase, journal?.rows ?? null);
    return isCurrent() ? view : null;
  };
  return {
    siteName: source.siteName, sample, hasAmbiguousNames: source.hasAmbiguousNames,
    phases: source.phases.map(({ key, title }) => ({ key, title })),
    read,
    readObservation(phaseKey, featureId, recordId) {
      const feature = read(phaseKey)?.features.find(row => row.id === featureId);
      if (!feature?.observations.some(row => row.recordId === recordId)) return null;
      const entry = journal?.rows?.find(row => row.id === recordId);
      return entry && isCurrent() ? {
        recordId: entry.id, observedOn: entry.date, title: entry.title, notes: entry.notes, isCurrent,
      } : null;
    },
    prepareObservation(phaseKey, featureId) {
      if (!isCurrent() || !journal?.rows) return null;
      // A write draft has its own one-use source. Cancelling it can leave the
      // checked review open, and it cannot borrow authority from the view.
      const writeSource = reviewPhaseJournalSource(placeId);
      if (!writeSource) return null;
      try {
        const draft = confirmPhaseJournalFeature(writeSource, phaseKey, featureId);
        if (!draft || (isCurrent() && currentPhaseJournalLink(draft))) return draft;
        releasePhaseJournalDraft(draft);
        return null;
      } finally { releasePhaseJournalSource(writeSource); }
    },
    isCurrent, release,
  };
}

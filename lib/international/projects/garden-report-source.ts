import { captureGardenCycleHarvest } from '@/lib/db/cycle-harvest';
import { inspectJournalGrowerLink, type GrowerJournalLink } from '@/lib/field-journal';
import { captureGrowerReportJournal } from '@/lib/grower-progress-report';
import { checkGrowerOperationsCurrent, isGrowerOperationsCurrent, type GrowerOperationsSources } from '@/lib/international/grower-operations-source';
import { fingerprintFulfilmentSource } from '@/lib/international/buyer-fulfilment-source';
import type { CheckedFulfilmentSource } from '@/lib/international/buyer-fulfilment';
import { growerPlanningScopeKey, isGrowerUtcDate } from '@/lib/international/grower-planning';
import { isSampleMode } from '@/lib/sample-mode';
import { loadPlaces } from '@/lib/saved-places';
import { buildGrowerBoardTasks, type BoardTask } from '@/lib/task-board';
import { resolveGrowerJournalLink } from '@/lib/task-record-link';
import { reportableGardenSites, type GardenHarvestSource, type GardenNoteSource, type GardenReportRecords, type GardenReportSite } from './garden-report';

export interface GardenLinkedHarvest {
  readonly record: GardenHarvestSource;
  readonly link: GrowerJournalLink;
  readonly cropKey: string;
}

export interface GardenHarvestDay {
  readonly rows: readonly GardenLinkedHarvest[];
  readonly incomplete: boolean;
}

export interface GardenReportRead {
  records: GardenReportRecords;
  notesHeld: boolean;
  isCurrent: () => boolean;
  checkCurrent: () => Promise<boolean>;
  release: () => void;
  readLinkedHarvestSources: () => Promise<readonly CheckedFulfilmentSource[] | null>;
  readLinkedHarvestDetail: (recordId: string) => Promise<GardenLinkedHarvest | null>;
  readLinkedHarvestDay: (day: string) => Promise<GardenHarvestDay | null>;
}

export function gardenReportSites(source: GrowerOperationsSources): GardenReportSite[] {
  if (source.status !== 'ready' || !isGrowerOperationsCurrent(source)) return [];
  const currentScopes = new Set(source.contexts.flatMap(({ scope }) => scope?.kind === 'mapped-site' ? [scope.siteId] : []));
  return reportableGardenSites(loadPlaces(), currentScopes);
}

type JournalRead = NonNullable<ReturnType<typeof captureGrowerReportJournal>>;

function readGardenNotes(journal: JournalRead, tasks: readonly BoardTask[]): GardenNoteSource[] {
  const taskKeys = new Set(tasks.flatMap(task => task.growerJournalLink ? [JSON.stringify(task.growerJournalLink)] : []));
  const ids = new Map<string, number>();
  for (const row of journal.rows ?? []) ids.set(row.id, (ids.get(row.id) ?? 0) + 1);
  return (journal.rows ?? []).flatMap(entry => {
    const linked = inspectJournalGrowerLink(entry);
    if (ids.get(entry.id) !== 1 || linked.status !== 'linked' || !taskKeys.has(JSON.stringify(linked.link))
      || entry.nurserySowing !== undefined || entry.nurseryProgress !== undefined || entry.nurseryFieldPlanting !== undefined
      || !entry.notes.trim() || !Number.isFinite(entry.createdAt) || entry.createdAt <= 0 || entry.createdAt > 8.64e15) return [];
    const recordedOn = new Date(entry.createdAt).toISOString().slice(0, 10);
    return [{ recordId: entry.id, observedOn: entry.date, recordedOn, text: entry.notes }];
  });
}

/** A local draft can see only fresh, exact links from the chosen mapped site. */
export async function openGardenReport(
  source: GrowerOperationsSources, siteId: string, viewCurrent: () => boolean,
): Promise<GardenReportRead | null> {
  const sample = isSampleMode();
  const current = () => viewCurrent() && isSampleMode() === sample && isGrowerOperationsCurrent(source);
  if (source.status !== 'ready' || !current()) return null;
  const site = gardenReportSites(source).find(place => place.id === siteId);
  if (!site || !await checkGrowerOperationsCurrent(source, { isCurrent: current }) || !current()) return null;
  const tasks = buildGrowerBoardTasks(source.book.plantings, source.contexts, new Date(), new Set()).tasks
    .filter(task => task.growerJournalLink?.scope.kind === 'mapped-site' && task.growerJournalLink.scope.siteId === siteId);
  const checks = await Promise.all(tasks.filter(task => task.growerEventKind === 'first-pick').map(async task => {
    const resolved = resolveGrowerJournalLink(source.book.plantings, source.contexts, task.growerJournalLink);
    return resolved.status === 'ready' ? {
      link: resolved.link, cropKey: resolved.cropKey,
      read: await captureGardenCycleHarvest(resolved.link, resolved.cropKey, current),
    } : null;
  }));
  if (!current()) return null;
  const referencedScope = growerPlanningScopeKey({ kind: 'mapped-site', siteId });
  const incomplete = source.heldSources.some(item => !item.scopeKey || item.scopeKey === referencedScope)
    || checks.some(check => check?.read.evidence.status !== 'ready' || check.read.evidence.incomplete);
  const linkedHarvest = checks.flatMap(check => check?.read.evidence.status === 'ready'
    ? check.read.evidence.rows.map(record => ({ record, link: check.link, cropKey: check.cropKey })) : []);
  const harvest = linkedHarvest.map(({ record }) => record);
  const journal = captureGrowerReportJournal(sample);
  const notesHeld = !journal?.rows;
  const notes = journal ? readGardenNotes(journal, tasks) : [];
  const isCurrent = () => current() && checks.every(check => check?.read.isCurrent() ?? true)
    && (!journal || journal.isCurrent()) && current();
  const checkCurrent = async () => isCurrent() && await checkGrowerOperationsCurrent(source, { isCurrent })
    && (await Promise.all(checks.map(check => check?.read.checkCurrent() ?? true))).every(Boolean)
    && isCurrent();
  return {
    records: { siteId, siteLabel: site.label, sample, harvest, notes, incomplete }, notesHeld,
    isCurrent,
    checkCurrent,
    async readLinkedHarvestDetail(recordId) {
      if (!isCurrent()) return null;
      const matches = linkedHarvest.filter(({ record }) => record.recordId === recordId);
      try { return matches.length === 1 && await checkCurrent() ? matches[0] : null; }
      catch { return null; }
    },
    async readLinkedHarvestDay(day) {
      try {
        if (!isGrowerUtcDate(day) || !await checkCurrent()) return null;
        const counts = new Map<string, number>();
        for (const { record } of linkedHarvest) counts.set(record.recordId, (counts.get(record.recordId) ?? 0) + 1);
        const selected = linkedHarvest.filter(({ record }) => record.observedOn === day);
        const rows = selected.filter(({ record }) => counts.get(record.recordId) === 1);
        return { rows, incomplete: incomplete || rows.length !== selected.length };
      } catch { return null; }
    },
    async readLinkedHarvestSources() {
      if (!isCurrent()) return null;
      try {
        const sources = await Promise.all(checks.flatMap(check => check?.read.evidence.status === 'ready'
          ? check.read.evidence.rows.map(row => fingerprintFulfilmentSource({
            kind: 'harvest', id: row.recordId, canonicalId: row.recordId, siteId,
            cropKey: check.cropKey, sourceOn: row.observedOn, unit: row.unit, quantity: row.quantity,
          }, [check.link.plantingId, row.recordedOn])) : []));
        return isCurrent() ? Object.freeze(sources) : null;
      } catch { return null; }
    },
    release() { journal?.release(); },
  };
}

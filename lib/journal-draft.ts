import type { JournalEntryInput } from './field-journal';
import type { TaskJournalDraft } from './task-record-link';

type Draft = Pick<JournalEntryInput, 'date' | 'title' | 'notes' | 'category' | 'bedId' | 'bedLabel' | 'cropName' | 'photos'>;

export interface JournalDraftSnapshot {
  key: string;
  raw?: string | null;
  entry?: Draft;
}

export function readJournalDraft(owner: string | null, site: string | null, task?: TaskJournalDraft): JournalDraftSnapshot {
  const scope = task
    ? [owner, site, task.cropKey, task.action, task.bedId ?? null,
      task.taskId ? ['id', task.taskId] : ['legacy-link', task.title]]
    : [owner, site];
  const key = `imbewu:journal-draft:v1:${JSON.stringify(scope)}`;
  try {
    const raw = window.localStorage.getItem(key);
    try {
      const entry = raw ? JSON.parse(raw) as Draft : undefined;
      if (entry && typeof entry.date === 'string' && typeof entry.title === 'string' && typeof entry.notes === 'string'
          && typeof entry.category === 'string'
          && [entry.bedId, entry.bedLabel, entry.cropName].every((value) => value == null || typeof value === 'string')
          && Array.isArray(entry.photos) && entry.photos.every((photo) => typeof photo === 'string')) {
        return { key, raw, entry };
      }
    } catch { /* An unreadable draft can be replaced by a new note. */ }
    return { key, raw };
  } catch {
    return { key };
  }
}

export function journalDraftState(snapshot: JournalDraftSnapshot): 'current' | 'conflict' | 'unavailable' {
  try {
    const stored = window.localStorage.getItem(snapshot.key);
    if (snapshot.raw === undefined) return 'unavailable';
    return stored === snapshot.raw ? 'current' : 'conflict';
  } catch {
    return 'unavailable';
  }
}

export function writeJournalDraft(snapshot: JournalDraftSnapshot, entry: Draft | null) {
  const state = journalDraftState(snapshot);
  if (state !== 'current') return state;
  try {
    const raw = entry ? JSON.stringify(entry) : null;
    if (raw === null) window.localStorage.removeItem(snapshot.key);
    else window.localStorage.setItem(snapshot.key, raw);
    snapshot.raw = raw;
    return 'current';
  } catch {
    return 'unavailable';
  }
}

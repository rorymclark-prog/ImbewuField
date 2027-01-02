// Editing a saved version: the drawing on screen belongs to that version, so
// every change is written back to it and never to the working drawing.
import { normaliseCanvasState, revOf, type DesignCanvasState } from './design-canvas';
import type { VersionEntry } from './design-versions';

export type VersionSaveStatus = { kind: 'saved' | 'saving' } | { kind: 'failed'; message: string };

export function createVersionSaver(
  entry: VersionEntry,
  state: DesignCanvasState,
  write: (entry: VersionEntry, state: DesignCanvasState) => Promise<VersionEntry>,
) {
  let held = entry;
  let latest = state;
  let unsaved = false;
  let running = false;
  let status: VersionSaveStatus = { kind: 'saved' };
  let listener: (status: VersionSaveStatus) => void = () => {};
  const report = (next: VersionSaveStatus) => { status = next; listener(next); };

  // One write at a time. Edits made during a write are sent together afterwards.
  async function flush() {
    if (running || !unsaved) return;
    running = true;
    report({ kind: 'saving' });
    try {
      while (unsaved) {
        unsaved = false;
        held = await write(held, latest);
      }
      report({ kind: 'saved' });
    } catch (e) {
      unsaved = true;
      report({ kind: 'failed', message: e instanceof Error ? e.message : 'Could not save this version.' });
    } finally {
      running = false;
    }
  }

  return {
    entry: () => held,
    state: () => latest,
    status: () => status,
    pending: () => unsaved || running,
    /** An edit. Returns the stamped copy the editor must keep, or null if it is not a valid drawing. */
    save(next: DesignCanvasState): DesignCanvasState | null {
      const clean = normaliseCanvasState(next, held.siteId);
      if (!clean) return null;
      latest = { ...clean, updatedAt: new Date().toISOString(), rev: revOf(clean) + 1 };
      unsaved = true;
      void flush();
      return latest;
    },
    /** Moving between steps is not an edit. */
    keep(next: DesignCanvasState) { latest = next; },
    retry: flush,
    listen(next: (status: VersionSaveStatus) => void) {
      listener = next;
      next(status);
      return () => { listener = () => {}; };
    },
  };
}

export type VersionSaver = ReturnType<typeof createVersionSaver>;

export function versionEditUrl(href: string, versionId: string | null): string {
  const url = new URL(href);
  for (const key of ['versionId', 'flight', 'editVersion']) url.searchParams.delete(key);
  if (versionId) url.searchParams.set('editVersion', versionId);
  return url.pathname + url.search + url.hash;
}

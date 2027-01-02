import { rawJsonIsLossless } from './lossless-json';

// One small index per garden, one private document per drawing. The normal
// design sync and crop planner must never mistake an option for a second farm.
export type VersionEntry = {
  id: string; siteId: string; placeId: string; name: string; createdAt: string;
  revision: string; rev: number; sourceRevision: string; author: 'studio' | 'assistant';
  items: number; zones: number; lines: number;
};
const hex = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id);
const count = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;
const fields = ['id','siteId','placeId','name','createdAt','revision','rev','sourceRevision','author','items','zones','lines'] as const;
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('This design version could not be verified. Your working design is unchanged.');
}

export function versionIndexKey(siteId: string) {
  check(typeof siteId === 'string' && siteId.length > 0 && siteId.length <= 160);
  return 'design_versions_' + encodeURIComponent(siteId);
}
export function versionKey(id: string) {
  check(hex(id));
  return 'design_version_' + id;
}
function validate(entry: VersionEntry, siteId: string, placeId: string) {
  check(entry && typeof entry === 'object' && fields.length === Object.keys(entry).length &&
    fields.every(k => Object.prototype.hasOwnProperty.call(entry,k)) &&
    siteId && entry.siteId === siteId && typeof placeId === 'string' && placeId && entry.placeId === placeId &&
    hex(entry.id) && hex(entry.revision) && hex(entry.sourceRevision) &&
    typeof entry.name === 'string' && entry.name.trim() === entry.name && entry.name.length > 0 &&
    entry.name.length <= 64 && !/[\u0000-\u001f\u007f-\u009f]/.test(entry.name) &&
    typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt)) &&
    (entry.author === 'studio' || entry.author === 'assistant') &&
    [entry.rev,entry.items,entry.zones,entry.lines].every(count));
}

export function readVersionIndex(raw: unknown, siteId: string, placeId: string): VersionEntry[] {
  if (raw === undefined) return [];
  const doc = raw as { entries: VersionEntry[] };
  check(doc && Array.isArray(doc.entries));
  const seen = new Set<string>();
  for (const entry of doc.entries) {
    validate(entry,siteId,placeId);
    check(!seen.has(entry.id));
    seen.add(entry.id);
  }
  return doc.entries;
}

// Bind the whole entry, not just its label. Both the browser and the connector
// additionally check the digest of the original JSON bytes before opening.
export function readVersion(raw: unknown, entry: VersionEntry): string {
  const doc = raw as { entry: VersionEntry; canvasJson: string };
  validate(entry,entry.siteId,entry.placeId);
  check(doc && doc.entry && fields.every(k => entry[k] === doc.entry[k]) && rawJsonIsLossless(doc.canvasJson));
  const state = JSON.parse(doc.canvasJson);
  check(state && state.siteId === entry.siteId && (state.rev ?? 0) === entry.rev && state.frame &&
    (['items','zones','lines'] as const).every(k => Array.isArray(state[k]) && state[k].length === entry[k]));
  return doc.canvasJson;
}

export function addVersion(entries: VersionEntry[], entry: VersionEntry, canvasJson: string) {
  const version = { entry, canvasJson };
  readVersion(version,entry);
  const index = { entries: [entry, ...entries] };
  readVersionIndex(index, entry.siteId, entry.placeId);
  // Keep the entire history or fail before writing either document. No eviction.
  if ([index,version].some(doc => new TextEncoder().encode(JSON.stringify(doc)).length > 900_000))
    throw Error('This design or its history is too large to save. No versions were removed.');
  return { index, version };
}

/** An edit made inside a saved version replaces that version. Its name, date,
 * author, source and place in the history stay as they were. */
export function replaceVersion(entries: VersionEntry[], entry: VersionEntry, canvasJson: string) {
  const version = { entry, canvasJson };
  readVersion(version,entry);
  check(entries.filter(row => row.id === entry.id).length === 1);
  const index = { entries: entries.map(row => row.id === entry.id ? entry : row) };
  readVersionIndex(index, entry.siteId, entry.placeId);
  if ([index,version].some(doc => new TextEncoder().encode(JSON.stringify(doc)).length > 900_000))
    throw Error('This design is too large to save. The saved version is unchanged.');
  return { index, version };
}

// A later survey can call a garden "existing" even if it wasn't there on the
// original flight. Only an explicitly dated Base Map can supply that history.
export function datedBaseMap(entries: readonly VersionEntry[], siteId: string) {
  const bases = entries.filter(entry => entry.siteId === siteId && /^(?:19|20)\d{2} base map(?:$|\s+[-–—])/i.test(entry.name))
    .sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const entry = bases[0];
  return entry ? { entry, year: entry.name.slice(0,4) } : null;
}

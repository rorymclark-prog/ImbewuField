// A garden deleted from an assistant takes its drawing and survey with it. Those
// two documents have no tombstones of their own, and every device pushes its
// local copy on the next sync, so without this list a phone that was switched
// off during the deletion would quietly bring the garden's work back.
//
// Written only by the connector, in the same transaction as the deletion. Kept in
// its own document because older app versions replace the drawing and survey
// documents whole and would wipe a field they do not know.
export const DELETED_SITES_DOC = 'deleted_sites';

/** siteId, or the saved place id that legacy surveys use, to the deletion time in ms. */
export type DeletedSites = Record<string, number>;

export function readDeletedSites(data: unknown): DeletedSites {
  const sites = data && typeof data === 'object' ? (data as { sites?: unknown }).sites : null;
  if (!sites || typeof sites !== 'object' || Array.isArray(sites)) return {};
  return Object.fromEntries(Object.entries(sites).filter((entry): entry is [string, number] =>
    typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0));
}

/** True only for a copy last edited before the deletion. Work saved afterwards is a deliberate
 * new start at the same pin and always survives. */
export function deletedAfterEdit(deleted: DeletedSites, id: string | undefined, editedAt: number): boolean {
  return !!id && Object.prototype.hasOwnProperty.call(deleted, id)
    && deleted[id] > (Number.isFinite(editedAt) ? editedAt : 0);
}

export function withoutDeletedSites<T>(copies: Record<string, T>, deleted: DeletedSites, editedAt: (copy: T) => number): Record<string, T> {
  return Object.fromEntries(Object.entries(copies).filter(([id, copy]) => !deletedAfterEdit(deleted, id, editedAt(copy))));
}

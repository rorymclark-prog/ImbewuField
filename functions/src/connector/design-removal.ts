import { BED_DEF_IDS } from '../../../lib/design-bed-footprint';
import { ELEMENTS_BY_ID } from '../../../lib/design-elements';
import { readMapSketchNotes } from './map-sketch-notes';
import { readDrainage } from './roof-drainage';
import { fail } from './policy';

// Everything a grower can put on a drawing has to be removable from a chat too.
// Otherwise one stale proposal stays in every sheet until somebody opens Studio.
export const removable = ['items', 'zones', 'lines', 'notes', 'water_records'] as const;
export type Section = typeof removable[number];
type Row = Record<string, any>;
type Drawing = { items: Row[]; zones: Row[]; lines: Row[]; mapSketchNotes?: unknown; roofDrainage?: unknown };
export type Removal = { section: Section; featureId: string };

const plain = (value: unknown) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/_/g, ' ').trim().slice(0, 120) : '';
function label(section: Section, row: Row) {
  if (section === 'items') {
    const card = typeof row.defId === 'string' && Object.hasOwn(ELEMENTS_BY_ID, row.defId) ? ELEMENTS_BY_ID[row.defId] : undefined;
    return plain(row.label) || card?.name || 'Uncatalogued item';
  }
  if (section === 'zones') return plain(row.name) || plain(row.feature) || `Zone ${row.zone} area`;
  if (section === 'lines') return plain(row.name) || plain(row.kind) || 'Line';
  return plain(section === 'notes' ? row.text : row.roof) || (section === 'notes' ? 'Pen note' : 'Water record');
}

// The same features the crop planner offers as growing ground.
export const growingGround = (section: Section, row: Row) => section === 'zones'
  ? row.feature === 'staple_garden' || row.fieldBlock !== undefined
  : section === 'items' && (row.fieldBlockId !== undefined || (BED_DEF_IDS as readonly unknown[]).includes(row.defId));

/** Takes the chosen features out of `state` and says exactly what went with them. */
export function removeFeatures(state: Drawing, chosen: Removal[], copy: boolean) {
  const notes = readMapSketchNotes(state.mapSketchNotes);
  const water = readDrainage(state.roofDrainage);
  const source = (section: Section): Row[] => {
    if (section === 'notes') {
      // Filtering a partly readable list would drop the unreadable notes as well.
      if (state.mapSketchNotes !== undefined && (!Array.isArray(state.mapSketchNotes) || notes.length !== state.mapSketchNotes.length))
        fail('Check unreadable Pen notes in Studio first.', 409);
      return notes;
    }
    if (section === 'water_records') return water ?? fail('Unreadable water records. The originals have been preserved.', 409);
    return state[section];
  };
  const gone = Object.fromEntries(removable.map(section => [section, new Set<string>()])) as Record<Section, Set<string>>;
  const changes: Row[] = [];
  let cropCheck = false;
  for (const { section, featureId } of chosen) {
    const matches = source(section).filter(row => row.id === featureId);
    if (matches.length !== 1 || gone[section].has(featureId))
      fail('Choose each saved feature once, with the section and ID from the current drawing. Nothing was deleted.', 409);
    const row = matches[0];
    gone[section].add(featureId);
    cropCheck ||= growingGround(section, row);
    changes.push({
      id: featureId, section, label: label(section, row),
      ...(section === 'items' ? { defId: row.defId } : section === 'zones' ? { zone: row.zone, feature: row.feature ?? null }
        : section === 'lines' ? { kind: row.kind } : {}),
      ...(section === 'notes' || section === 'water_records' ? {} : { status: row.status ?? 'unknown' }),
    });
  }

  // Studio removes a field's generated beds and paths with it. Left behind they
  // would point at a field that no longer exists and could not be rebuilt.
  const generated = { beds: 0, paths: 0 };
  for (const row of state.items) if (gone.zones.has(row.fieldBlockId) && !gone.items.has(row.id)) {
    gone.items.add(row.id);
    generated.beds++;
  }
  for (const row of state.lines) if (gone.zones.has(row.fieldBlockId) && !gone.lines.has(row.id)) {
    gone.lines.add(row.id);
    generated.paths++;
  }
  const keep = (section: Section) => (row: Row) => !gone[section].has(row.id);
  for (const section of ['items', 'zones', 'lines'] as const) state[section] = state[section].filter(keep(section));
  if (gone.notes.size) state.mapSketchNotes = notes.filter(keep('notes'));
  if (gone.water_records.size) state.roofDrainage = water!.filter(keep('water_records'));

  const remaining = { items: state.items.length, zones: state.zones.length, lines: state.lines.length };
  // Device sync never lets an empty drawing replace a populated one, so this
  // deletion would be reported as saved and then undone by the next device.
  if (!copy && gone.items.size + gone.zones.size + gone.lines.size > 0 && !Object.values(remaining).some(Boolean))
    fail('This would empty the drawing, and a synced device would put the features back. Keep at least one feature, or clear it in Studio.', 409);

  // A water record is evidence about the roof. It outlives the symbol it was linked to.
  const unlinked = (water ?? []).filter(row => !gone.water_records.has(row.id) &&
    (row.roofId !== undefined && gone.zones.has(row.roofId) || row.tankId !== undefined && gone.items.has(row.tankId)));
  const warnings = [
    ...(changes.some(row => row.status === 'existing') ? ['Includes features recorded as existing on the ground. Confirm each one by name.'] : []),
    ...(changes.some(row => row.feature === 'boundary') ? ['Deletes the garden boundary drawn in Studio. This has no effect on a legal parcel.'] : []),
    ...(cropCheck ? ['Crop Planner sowings are stored on the grower’s device and cannot be checked here. Ask whether any sowing uses this ground before saving.'] : []),
    ...(unlinked.length ? [`${unlinked.length} water record${unlinked.length === 1 ? '' : 's'} linked to a deleted roof or tank will stay, with a link to check.`] : []),
    ...(!water ? ['The water records are unreadable, so links to a roof or tank could not be checked.'] : []),
  ];
  return { changes, summary: { alsoRemoved: generated, remaining, warnings } };
}

export function backupName(changes: Row[]) {
  const what = changes.length === 1 ? String(changes[0].label) : `${changes.length} features`;
  // A version name is limited to 64 characters. Drop whole ones, never half an emoji.
  const name = [...('Before deleting ' + what)];
  while (name.join('').length > 64) name.pop();
  return name.join('').trim();
}

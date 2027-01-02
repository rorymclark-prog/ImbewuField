import { z } from 'zod';
import { fail } from './policy';

type Row = Record<string, any>;
type Drawing = { zones: Row[]; lines: Row[] };

// Traced orchards and cultivated areas can have crop/species names. Only built
// fabric is renameable from a chat, on the working drawing and on a saved copy.
const builtAreas = ['house', 'patio', 'driveway', 'boundary', 'terrace_bank'];
export function checkRenameable(section: string, row: Row) {
  if (section === 'items') fail('Item labels can carry species names. Rename them in the app after checking the catalogue.');
  if (section === 'zones' && !builtAreas.includes(row.feature)) fail('Rename planted areas in the app after checking their species.');
}

export const featureNames = z.array(z.object({
  section: z.enum(['zones', 'lines']),
  featureId: z.string().min(1).max(160),
  label: z.string().refine(value => !/[\u0000-\u001f\u007f-\u009f]/u.test(value), 'Use a label without control characters.')
    .trim().min(1).max(160),
}).strict()).min(1).max(12);

/** Changes names only. Shape, status, measurements and evidence stay as recorded. */
export function renameFeatures(state: Drawing, names: z.infer<typeof featureNames>) {
  const seen = new Set<string>();
  return names.map(({ section, featureId, label }) => {
    const matches = state[section].filter(row => row.id === featureId);
    const key = section + ':' + featureId;
    if (matches.length !== 1 || seen.has(key))
      fail('Choose each saved area or line once, with the section and ID from this version.', 409);
    seen.add(key);
    const row = matches[0];
    checkRenameable(section, row);
    const before = row.name ?? null;
    if (before === label) fail('This label is unchanged.');
    row.name = label;
    return { id: featureId, section, before, after: label, geometryUnchanged: true };
  });
}

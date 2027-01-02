import polygonClipping from 'polygon-clipping';
import { z } from 'zod';
import {
  bedBlockFootprintM, bedBlockPaths, fieldBlockRectangleFootprint, layoutBedBlock,
  MAX_BED_COUNT, MAX_BED_DIM_M, MAX_PATH_M, MIN_BED_DIM_M, type BedBlockSpec,
} from '../../../lib/bed-grid-layout';
import { ELEMENTS_BY_ID } from '../../../lib/design-elements';
import type { StudioFrame } from '../../../lib/studio-projection';
import { fail } from './policy';

type Row = Record<string, any>;
type Pair = [number, number];
type Drawing = { frame: StudioFrame; items: Row[]; zones: Row[]; lines: Row[] };

// Long beds with straight sides. A keyhole bed or herb spiral has no length to line up.
export const gridBeds = ['veg_bed', 'raised_bed'] as const;
const size = z.number().min(MIN_BED_DIM_M).max(MAX_BED_DIM_M);

/** `at` stays the connector's own point schema, so a lon/lat start works too. */
export const bedGrid = <T extends z.ZodTypeAny>(point: T) => z.object({
  at: point.describe('Where the block goes. See atIs.'),
  atIs: z.enum(['centre', 'first_corner']).default('centre')
    .describe('centre puts the middle of the whole block there. first_corner puts the near corner of bed 1 there, as in Studio, and later beds step 90° clockwise from angleDeg.'),
  angleDeg: z.number().min(0).lt(360)
    .describe('Direction the bed length runs on the drawing, clockwise from right. 0 runs right, 90 runs down. An item with rot 335 has its length at 65.'),
  bedLengthM: size,
  bedWidthM: size,
  pathWidthM: z.number().min(0).max(MAX_PATH_M).describe('Path between two beds. 0 makes the beds touch.'),
  count: z.number().int().min(1).max(MAX_BED_COUNT).optional().describe('Number of new beds. Omit with lineUpItemIds.'),
  bed: z.enum(gridBeds).default('veg_bed').describe('Symbol for new beds.'),
  status: z.enum(['existing', 'proposed']).default('proposed').describe('For new beds and paths. Use existing only for beds confirmed on the ground.'),
  drawPaths: z.boolean().optional().describe('Draw the paths between the beds. Default true for new beds, false when lining up.'),
  lineUpItemIds: z.array(z.string().min(1).max(160)).min(1).max(MAX_BED_COUNT).optional()
    .describe('Line up these beds already on the drawing instead of adding any. Use exact IDs from get_design positions, in any order.'),
}).strict();
type Grid = Omit<z.infer<ReturnType<typeof bedGrid>>, 'at'>;

const metres = (n: number) => Math.round(n * 100) / 100;

/** Lays out the block with Studio's own geometry. Returns what the caller must add. */
export function placeBedGrid(state: Drawing, grid: Grid, at: Pair) {
  const { frame } = state;
  const ids = grid.lineUpItemIds;
  if (!ids === (grid.count === undefined)) fail('Give count for new beds, or lineUpItemIds for beds already drawn. Not both.');
  const spec: BedBlockSpec = { bedLengthM: grid.bedLengthM, bedWidthM: grid.bedWidthM, pathWidthM: grid.pathWidthM, count: ids?.length ?? grid.count! };
  const lay = (corner: Pair) => layoutBedBlock(spec, corner, grid.angleDeg, frame.mPerPx, frame.imgW, frame.imgH);
  let corner = at;
  if (grid.atIs === 'centre') {
    // The block's middle is halfway between its first and last bed.
    const trial = lay(at), last = trial[trial.length - 1];
    corner = [2 * at[0] - (trial[0].x + last.x) / 2, 2 * at[1] - (trial[0].y + last.y) / 2];
  }
  const beds = lay(corner);
  const rings = beds.map(bed => fieldBlockRectangleFootprint(bed, frame));
  if (rings.some(ring => ring.some(p => p.some(n => !(n >= 0 && n <= 1)))))
    fail('Part of this block falls outside the map. Check the position, direction and size. Nothing was placed.');

  const chosen = new Set(ids);
  const old = (ids ?? []).map(id => {
    const row = state.items.find(item => item.id === id);
    if (!row || chosen.size !== ids!.length) fail('Choose each saved bed once, with its ID from the current drawing.', 409);
    if (!gridBeds.some(id => id === row!.defId)) fail('Only vegetable beds and raised beds can be lined up.');
    if (row!.fieldBlockId !== undefined) fail('A bed inside a field block follows its field. Change the field in Studio.', 409);
    return row!;
  });
  // Keep the order they have on the ground, so bed 3 is still bed 3 to the grower.
  const a = grid.angleDeg * Math.PI / 180;
  const across = (row: Row) => -Math.sin(a) * row.x * frame.imgW + Math.cos(a) * row.y * frame.imgH;
  old.sort((one, two) => across(one) - across(two));
  const shape = (row: Row) => ({ x: row.x, y: row.y, wM: row.wM ?? null, hM: row.hM ?? null, rot: row.rot ?? 0 });
  const moved = old.flatMap((row, i) => {
    const { rot, ...place } = beds[i];
    const before = shape(row);
    Object.assign(row, place);
    if (rot === undefined) delete row.rot; else row.rot = rot;
    const after = shape(row);
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return [{ id: row.id, defId: row.defId, status: row.status ?? 'unknown', before, after,
      movedM: metres(Math.hypot((after.x - before.x) * frame.imgW, (after.y - before.y) * frame.imgH) * frame.mPerPx) }];
  });
  if (ids && !moved.length) fail('These beds are already lined up like this.');

  const area = (ring: Pair[]) => Math.abs(ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0)) / 2 * frame.imgW * frame.imgH * frame.mPerPx ** 2;
  const hits = (ring: Pair[]) => rings.some(bed => polygonClipping.intersection([bed], [ring]).some(poly => area(poly[0] as Pair[]) > 0.1));
  const isBed = (row: Row) => gridBeds.some(id => id === row.defId);
  const onBeds = state.items.filter(row => isBed(row) && !chosen.has(row.id) && hits(fieldBlockRectangleFootprint({
    x: row.x, y: row.y, rot: row.rot, wM: row.wM ?? ELEMENTS_BY_ID[row.defId].wM, hM: row.hM ?? ELEMENTS_BY_ID[row.defId].hM }, frame))).length;
  const onBuilt = state.zones.filter(row => ['house', 'patio', 'driveway'].includes(row.feature) && hits(row.points)).length;
  const sizes = moved.some(({ before, after }) => before.wM !== after.wM || before.hM !== after.hM);
  const warnings = [
    ...(onBeds ? [`The block covers ${onBeds} other bed${onBeds === 1 ? '' : 's'} on the drawing. Ask whether these are the same beds.`] : []),
    ...(onBuilt ? ['The block covers a building or paved area.'] : []),
    ...(moved.some(row => row.status === 'existing') ? ['Moves beds recorded as existing on the ground. Check the layout with the grower before saving.'] : []),
    ...(moved.length ? ['Planted areas, paths and drip lines stay where they are. Check they still match the beds.'] : []),
    ...(sizes ? ['Bed sizes change. Crop Planner sowings are stored on the grower’s device and cannot be checked here. Ask before saving.'] : []),
  ];
  const paths = grid.drawPaths ?? !ids ? bedBlockPaths(spec, corner, grid.angleDeg, frame.mPerPx, frame.imgW, frame.imgH) : [];
  const { alongM, acrossM } = bedBlockFootprintM(spec);
  return {
    items: ids ? [] : beds.map(({ rot, ...bed }) => ({ ...bed, ...(rot === undefined ? {} : { rot }), defId: grid.bed, status: grid.status })),
    lines: paths.map(points => ({ kind: 'bedpath', status: grid.status, points })),
    moved,
    summary: { block: { beds: beds.length, lengthM: metres(alongM), acrossM: metres(acrossM), paths: paths.length }, warnings },
  };
}

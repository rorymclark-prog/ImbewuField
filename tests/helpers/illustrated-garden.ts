import type { DesignCanvasState } from '../../lib/design-canvas.ts';
import type { RenderSceneInput } from '../../lib/render-scene.ts';

// An invented garden with something on all nine sheets: two buildings, a step between terraces,
// open fence runs, swales of two widths, and several plants whose names share initials.
// No real site, measurement or record is in here.
type Point = [number, number];
const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const row = (defId: string, status: 'existing' | 'proposed', points: Point[], size = {}) =>
  points.map(([x, y], i) => ({ id: `${defId}-${status}-${i}`, defId, x, y, status, ...size }));

export const house = box(0.3, 0.24, 0.13, 0.1);
export const boundary: Point[] = [[0.18, 0.16], [0.8, 0.14], [0.84, 0.82], [0.2, 0.86]];
export const driveway: Point[] = [[0.18, 0.3], [0.24, 0.3], [0.3, 0.3]];

export function illustratedGarden(): RenderSceneInput {
  const frame = { imgW: 960, imgH: 640, centerLat: -27.7, centerLng: 31.9, zoom: 19, mPerPx: 0.1, satDataUrl: null };
  const state = {
    siteId: 'invented-garden', frame, step: 'review', updatedAt: '2027-01-01T00:00:00.000Z', rev: 1,
    items: [
      ...row('jojo_2500', 'existing', [[0.45, 0.25]]), ...row('jojo_2500', 'proposed', [[0.45, 0.31]]),
      ...row('tap_point', 'proposed', [[0.47, 0.36]]),
      ...row('veg_bed', 'proposed', [[0.3, 0.46], [0.34, 0.46], [0.38, 0.46], [0.42, 0.46]], { wM: 1.2, hM: 6 }),
      ...row('compost_bay', 'proposed', [[0.53, 0.3]]),
      ...row('tree_mango', 'existing', [[0.7, 0.24]]),
      ...row('tree_mango', 'proposed', [[0.28, 0.72], [0.34, 0.74]]),
      ...row('tree_avocado', 'proposed', [[0.42, 0.74], [0.5, 0.74]]),
      ...row('tree_natal_plum', 'proposed', [[0.58, 0.74], [0.63, 0.72], [0.68, 0.73]]),
      ...row('tree_moringa', 'proposed', [[0.74, 0.5], [0.74, 0.58], [0.74, 0.66], [0.75, 0.74]]),
      ...row('tree_basin', 'proposed', [[0.28, 0.72]]),
    ],
    lines: [
      { id: 'f1', kind: 'fence', status: 'existing', points: [[0.18, 0.16], [0.8, 0.14], [0.84, 0.82]] },
      { id: 'f2', kind: 'fence', status: 'existing', points: [[0.2, 0.86], [0.18, 0.4]] },
      { id: 'f3', kind: 'fence', status: 'proposed', points: [[0.26, 0.4], [0.46, 0.4], [0.46, 0.54]] },
      { id: 's1', kind: 'swale', status: 'proposed', widthM: 1.5, points: [[0.24, 0.62], [0.45, 0.64], [0.68, 0.61]] },
      { id: 's2', kind: 'swale', status: 'existing', points: [[0.26, 0.8], [0.5, 0.81]] },
      { id: 'p1', kind: 'pipe', status: 'proposed', points: [[0.45, 0.31], [0.47, 0.36]] },
      { id: 'd1', kind: 'drip', status: 'proposed', points: [[0.3, 0.43], [0.3, 0.5]] },
      { id: 'g1', kind: 'greywater', status: 'proposed', points: [[0.43, 0.34], [0.42, 0.74]] },
      { id: 'w1', kind: 'windbreak', status: 'proposed', points: [[0.78, 0.2], [0.8, 0.5]] },
      { id: 't1', kind: 'path', status: 'proposed', points: [[0.36, 0.34], [0.36, 0.4], [0.5, 0.56]] },
    ],
    zones: [
      { id: 'z0', zone: 0, points: box(0.28, 0.22, 0.2, 0.15) },
      { id: 'z1', zone: 1, points: box(0.26, 0.39, 0.22, 0.17) },
      { id: 'z3', zone: 3, points: box(0.24, 0.68, 0.5, 0.1) },
      { id: 'h1', zone: 0, feature: 'house', name: 'Classroom', status: 'existing', points: house },
      { id: 'h2', zone: 0, feature: 'house', name: 'Store room', status: 'existing', points: box(0.56, 0.24, 0.05, 0.05) },
      { id: 'a1', zone: 1, feature: 'patio', name: 'Play court', status: 'existing', levelM: 0.5, points: box(0.48, 0.22, 0.06, 0.05) },
      { id: 'a2', zone: 3, feature: 'orchard', status: 'proposed', points: box(0.24, 0.68, 0.5, 0.1) },
      { id: 'a3', zone: 2, feature: 'staple_garden', status: 'proposed', points: box(0.52, 0.42, 0.14, 0.12) },
    ],
  } as unknown as DesignCanvasState;
  return {
    state, frame, refLayers: { boundary, house, driveway }, placeName: 'Sample Crèche', labelMode: 'codes',
    site: {
      lat: -27.7, lng: 31.9, rainfallMm: 820, monthlyRainfallMm: [120, 110, 95, 50, 25, 12, 12, 20, 45, 85, 115, 131],
      elevation: { slopeDeg: 4.2, slopePct: 7.3, aspectDeg: 110, aspectLabel: 'E', elevation: 120, directionConfidence: 'confirmed' },
      climate: { windSpeed: 3.1, minTemp: 6, maxTemp: 31 },
    },
    underlay: 'plain', outputScale: 2, renderRecipe: 'r9', planVersion: 'v1', cacheSuffix: '',
  } as unknown as RenderSceneInput;
}

import { pageExtent } from '../ai-page';
import { statusOf, type DesignCanvasState } from '../design-canvas';
import { buildingMapLabel, ELEMENTS_BY_ID, GROUND_FEATURES, ZONE_DEFS } from '../design-elements';
import { fenceDrawing, halfOpenGate, polygonAreaCentroid, type FenceGate } from '../boundary-geometry';
import { zoneBadgePositions } from '../canvas-labels';
import {
  exactSheetElementLegendGroups,
  exactSheetElementRegister,
  exactSheetLineLegendGroups,
  exactSheetLineRegister,
  exactSheetZoneLegendGroups,
  EXACT_DRIVEWAY_LEGEND_TEXT,
  existingSiteGroundRings,
  existingSiteItems,
  groundContentRingsForSheet,
  possibleTreePits,
  recordedFences,
  type ExactPlanSheetKey,
} from '../glossy-filters';
import { authoritativeHouseFootprints, sameFootprint } from '../house-footprints';
import { overlandFlowLegendText, terrainFallVector } from '../overland-flow';
import { buildPhasePlan, phasePinPosition } from '../phasing';
import { codedLegendText, plantCodesForSheet } from '../plant-codes';
import { bearingToUnitVector, deriveSectorModel } from '../sector';
import { presentSectorCartography, seasonalSunArcRadii, sectorEvidenceSummary, sectorKeyText } from '../sector-cartography';
import { countedLegendText } from '../sheet-legend-layout';
import { offsetPolyline, swaleBankSide } from '../swale-sides';
import { deriveWaterSystem, waterTerrainFlowArrows, WATER_REFERENCE_NOTES } from '../water-system';
import { ALREADY_THERE, OPEN_GROUND, SHADE_NET, wholePageSettings } from './whole-page';
import { calculateBoundaryPresentationLayout, photoComparisonPlacement } from '../reference-presentation';
import { releaseCanvas, releaseImageSource } from '../release-canvas';
import {
  decodeRenderSceneSnapshot,
  type PreparedRenderSceneSnapshot,
  type RenderSceneInput,
} from '../render-scene';

type Point = [number, number];
export interface GuideMark {
  points: Point[];
  close: boolean;
  ink: string;
  proposed: boolean;
  /** Orientation only. Drawn faintly and never given a key entry. */
  muted?: boolean;
  /** A bed, filled solid green. Nine narrow outlines side by side could not be told from the soil
   * between them, and the painter drew seven. Green, so a solid pale bar is not read as a slab. */
  fill?: string;
  arrow?: boolean;
  /** Analysis is the subject of the Sector sheet, so its rays must outweigh the site outlines. */
  bold?: boolean;
  /** Plant code, zone number, phase number or sector number, lettered once beside its mark. */
  tag?: string;
  /** The tag's settled place on the exact sheet. Never averaged from the outline or nudged again. */
  at?: Point;
}
type GuideScene = Pick<RenderSceneInput, 'frame' | 'refLayers' | 'outputScale' | 'placeName'> &
  Partial<Pick<RenderSceneInput, 'site' | 'labelMode'>> & {
    state: Pick<DesignCanvasState, 'items' | 'lines' | 'zones'>;
  };
export interface GuideOptions {
  /** 0 keeps every bend to a tenth of a percent. Higher steps shorten positions, never entries. */
  detail?: 0 | 1 | 2;
  /** The exact Zones key can carry a site's own name for Zone 0. */
  zoneZero?: string;
}

const inks = {
  swale: '#ffae38',
  fence: '#efccff',
  pipe: '#56ddff',
  drip: '#56ddff',
  greywater: '#56ddff',
  windbreak: '#b8ee73',
  path: '#fff6b8',
  bedpath: '#fff6b8',
};
const PALE = '#ffffff';
const LINE_NAMES = {
  swale: 'Swale',
  fence: 'Fence',
  pipe: 'Buried water pipe',
  drip: 'Drip line',
  greywater: 'Greywater line',
  windbreak: 'Windbreak hedge',
  path: 'Path',
  bedpath: 'Bed path',
};
// The exact Zones sheet spaces its number discs by this radius, in map pixels.
const ZONE_BADGE_RADIUS = 20;

const mean = (points: Point[]): Point => [
  points.reduce((sum, p) => sum + p[0], 0) / points.length,
  points.reduce((sum, p) => sum + p[1], 0) / points.length,
];

// Giving the illustrator the finished sheet made it reproduce the technical key,
// editor symbols and metre-wide solid swales. Use the same camera and footprints
// as Studio, with thin temporary construction lines and a separate text inventory.
// Only Whole design had this guide. The other eight sheets were traced from the
// finished drawing, which is how a photo with pasted trees and misread codes was sold.
export function planGuide(
  scene: GuideScene,
  width: number,
  height: number,
  key: ExactPlanSheetKey = 'all',
  options: GuideOptions = {},
) {
  const { state, frame, refLayers: refs, outputScale: scale, placeName } = scene;
  const detail = options.detail ?? 0;
  const extent = pageExtent(state, frame, refs, (id) => ELEMENTS_BY_ID[id]);
  const crop = calculateBoundaryPresentationLayout(extent, frame, scale) ?? {
    cropX: 0,
    cropY: 0,
    cropWidth: 1,
    cropHeight: 1,
    imgW: frame.imgW,
    imgH: frame.imgH,
  };
  const mapW = crop.imgW * scale,
    mapH = crop.imgH * scale;
  const panel = photoComparisonPlacement(key, { width: mapW, height: mapH }, width, height);
  if (!panel)
    throw Error('Map and guide frames disagree. Check the exact sheet before preparing a guide.');
  const project = ([x, y]: Point): Point => [
    ((x - crop.cropX) * mapW) / crop.cropWidth,
    ((y - crop.cropY) * mapH) / crop.cropHeight,
  ];
  const anchor = (p: Point, digits = detail ? 0 : 1) =>
    ((100 * p[0]) / mapW).toFixed(digits) + ',' + ((100 * p[1]) / mapH).toFixed(digits);
  const run = (points: Point[], bends: boolean) =>
    bends && detail < 2 ? points.map((p) => anchor(p)).join(' to ')
      : anchor(points[0]) + ' to ' + anchor(points[points.length - 1]);
  const px = mapW / (frame.imgW * frame.mPerPx * crop.cropWidth);
  const footprint = (item: DesignCanvasState['items'][number], defId = item.defId): Point[] => {
    const def = ELEMENTS_BY_ID[defId];
    const own = defId === item.defId;
    const [x, y] = project([item.x, item.y]);
    const rx = (((own ? item.wM : undefined) ?? def?.wM ?? 0) * px) / 2,
      ry = (((own ? item.hM : undefined) ?? def?.hM ?? 0) * px) / 2;
    const a = ((item.rot ?? 0) * Math.PI) / 180;
    const outline =
      def?.shape === 'circle'
        ? Array.from({ length: 20 }, (_, i) => [Math.cos((i * Math.PI) / 10), Math.sin((i * Math.PI) / 10)])
        : [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ];
    return outline.map(
      ([u, v]): Point => [
        x + rx * u * Math.cos(a) - ry * v * Math.sin(a),
        y + rx * u * Math.sin(a) + ry * v * Math.cos(a),
      ],
    );
  };
  const isNet = (defId: string) => defId === 'shade_house' || defId === 'shade_sail';
  // A net over the beds is marked by its posts. Its full outline lay across the bed outlines, and the
  // painter drew a small tunnel beside a garden with too few beds.
  const posts = (item: DesignCanvasState['items'][number]): Point[] => {
    const ring = footprint(item);
    return ring.length > 4 ? ring.filter((_, i) => i % (ring.length / 4) === 0) : ring;
  };
  const itemInk = (defId: string) => {
    const category = ELEMENTS_BY_ID[defId]?.category;
    return category === 'water' ? inks.pipe : category === 'growing' ? inks.windbreak : PALE;
  };
  // Derived marks are laid out on the sheet's own cropped frame. Working from the
  // uncropped drawing put the water sheet's flow arrows on a different grid.
  const fit = ([x, y]: Point): Point => [(x - crop.cropX) / crop.cropWidth, (y - crop.cropY) / crop.cropHeight];
  const sheetFrame = { imgW: crop.imgW, imgH: crop.imgH, mPerPx: (frame.mPerPx * frame.imgW * crop.cropWidth) / crop.imgW };
  const sheetState = {
    items: state.items.map((i) => { const [x, y] = fit([i.x, i.y]); return { ...i, x, y }; }),
    lines: state.lines.map((l) => ({ ...l, points: l.points.map(fit) })),
    // A number the grower dragged is saved as a distance on the whole drawing, so it scales with the crop.
    zones: state.zones.map((z) => ({ ...z, points: z.points.map(fit),
      labelDx: z.labelDx == null ? undefined : z.labelDx / crop.cropWidth,
      labelDy: z.labelDy == null ? undefined : z.labelDy / crop.cropHeight })),
  };
  const sheetRefs = { ...refs, boundary: refs.boundary.map(fit), house: refs.house.map(fit), driveway: refs.driveway.map(fit) };
  const onMap = ([x, y]: Point): Point => [x * mapW, y * mapH];
  const marks: GuideMark[] = [];
  const draw = (mark: GuideMark) => {
    if (mark.points.length) marks.push(mark);
  };
  const building = buildingMapLabel(placeName);
  type ItemMark = Omit<GuideMark, 'points' | 'close' | 'fill'>;
  /** Each leaf stands at its open angle in the gap the fence leaves for it. */
  const drawGate = (gate: Pick<FenceGate, 'x' | 'y' | 'widthM' | 'rot'>, mark: ItemMark) => {
    const [x, y] = project([gate.x, gate.y]), a = (gate.rot * Math.PI) / 180;
    for (const leaf of halfOpenGate(gate.widthM, mapW / 90 / px).leaves)
      draw({ ...mark, tag: undefined, close: false, points: leaf.map(([u, v]): Point =>
        [x + (u * Math.cos(a) - v * Math.sin(a)) * px, y + (u * Math.sin(a) + v * Math.cos(a)) * px]) });
  };
  /** Fences as they stand: closed where they were traced in pieces, and cut at each gate. */
  const standing = (lines: DesignCanvasState['lines']) => fenceDrawing(
    lines.filter((l) => l.kind === 'fence' && l.points.length >= 2).map((l) => ({ points: l.points, status: statusOf(l) })),
    state.items.filter((i) => i.defId === 'gate')
      .map((i) => ({ x: i.x, y: i.y, wM: i.wM ?? ELEMENTS_BY_ID.gate?.wM, rot: i.rot, status: statusOf(i) })), frame);
  const gatePlace = (g: Pick<FenceGate, 'x' | 'y' | 'widthM'>) => `${g.widthM >= 3 ? 'two leaves' : 'one leaf'} standing half open at ${anchor(project([g.x, g.y]))}`;
  /** Where an item stands. A gate also says how it stands, so it is never painted as a bar. */
  const itemPlace = (i: DesignCanvasState['items'][number]) => i.defId === 'gate'
    ? gatePlace({ x: i.x, y: i.y, widthM: i.wM ?? ELEMENTS_BY_ID.gate?.wM ?? 3 }) : anchor(project([i.x, i.y]));
  const fall = terrainFallVector(scene.site?.elevation);
  /** The soil from a swale lies on its downhill side. A thin second line shows the painter which. */
  const bank = (line: DesignCanvasState['lines'][number], mark: Pick<GuideMark, 'proposed' | 'muted'>) => {
    if (line.kind !== 'swale' || line.points.length < 2 || !fall) return '';
    const points = line.points.map(project), a = points[0], b = points[points.length - 1];
    const side = swaleBankSide(a[0], a[1], b[0], b[1], fall);
    if (!side) return '';
    const width = line.widthM && line.widthM > 0 ? line.widthM : 1.5;
    draw({ ...mark, points: offsetPolyline(points, side * Math.max(width * px, mapW / 200)), close: false, ink: inks.swale, muted: true });
    const nx = -(b[1] - a[1]) * side, ny = (b[0] - a[0]) * side;
    const way = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    const turn = Math.round(Math.atan2(nx, -ny) / (Math.PI / 4));
    return ` bank on its ${way[(turn + 8) % 8]} side`;
  };
  const drawItem = (item: DesignCanvasState['items'][number], mark: ItemMark) => {
    if (item.defId === 'gate') {
      drawGate({ x: item.x, y: item.y, widthM: item.wM ?? ELEMENTS_BY_ID.gate?.wM ?? 3, rot: item.rot ?? 0 }, { ...mark, ink: inks.fence });
      return;
    }
    if (!isNet(item.defId)) {
      draw({ points: footprint(item), close: true, ...mark, ...(/_bed$/.test(item.defId) ? { fill: inks.windbreak } : {}) });
      return;
    }
    const r = Math.max(3, mapW / 300);
    for (const [x, y] of posts(item))
      draw({ ...mark, tag: undefined, close: true,
        points: Array.from({ length: 12 }, (_, i): Point =>
          [x + r * Math.cos((i * Math.PI) / 6), y + r * Math.sin((i * Math.PI) / 6)]) });
  };
  /** Beds this sheet draws whose centre lies under the net. */
  const covered = (net: DesignCanvasState['items'][number]) => {
    const ring = posts(net);
    return marks.filter((m) => {
      if (!m.fill) return false;
      const [x, y] = mean(m.points);
      let inside = false;
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const [ax, ay] = ring[a], [bx, by] = ring[b];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
      return inside;
    }).length;
  };
  const done = (features: string[]) => {
    if (placeName) features.unshift('Site ' + placeName.slice(0, 100));
    const roofs = authoritativeHouseFootprints(state, refs).map((ring) => ring.map(project));
    return { crop, mapW, mapH, mapX: panel.x, mapY: panel.y ?? 0, marks, roofs, features };
  };

  // Bare paving can show in the photo as a pale slab. Only the Site sheet keyed it, so the painter
  // met an unexplained grey rectangle beside the crèche and gave it a metal roof.
  const openGround = () => state.zones
    .filter((z) => (z.feature === 'patio' || z.feature === 'cleared') && statusOf(z) === 'existing' &&
      z.points.length >= 3)
    .map((z) => {
      const points = z.points.map(project);
      if (!marks.some((m) => String(m.points) === String(points)))
        draw({ points, close: true, ink: PALE, proposed: false, muted: true });
      const name = (z.name || GROUND_FEATURES[z.feature!].label).slice(0, 100);
      return `Context: ${OPEN_GROUND}${name} | ${run([...points, points[0]], true)}`;
    });

  // A net on poles looks like a flat grey roof from above, and the painter gave one metal sheeting.
  const shadeNets = () => state.items
    .filter((i) => {
      const def = ELEMENTS_BY_ID[i.defId];
      return isNet(i.defId) && def &&
        (key === 'all' || key === 'implementation' || (key === 'base' && statusOf(i) === 'existing') ||
          exactSheetElementRegister(def, key) === 'content');
    })
    .map((i) => {
      const beds = covered(i);
      return `Context: ${SHADE_NET}${(i.label || ELEMENTS_BY_ID[i.defId]!.name).slice(0, 80)} | ` +
        ['corner posts', ...posts(i).map((p) => anchor(p)),
          ...(beds ? [`stretched over the ${beds} bed${beds === 1 ? '' : 's'} beneath`] : [])].join(' / ');
    });

  if (key === 'all') {
    const groups = new Map<string, string[]>();
    function mark(name: string, points: Point[], close: boolean, ink: string, proposed = false,
      item?: DesignCanvasState['items'][number], note = '') {
      if (!points.length) return;
      const label = (proposed ? 'Proposed ' : 'Existing ') + name.trim().slice(0, 80);
      const locations = groups.get(label) ?? [];
      // Two endpoints made every closed pond fence look like a single dot and
      // lost the gap between adjacent open runs. Keep each fence path separate.
      locations.push((item ? itemPlace(item) : close ? anchor(mean(points)) : run(points, name === 'fence')) + note);
      groups.set(label, locations);
      if (item) drawItem(item, { ink, proposed });
      else draw({ points, close, ink, proposed });
    }
    mark('Site boundary', refs.boundary.map(project), true, PALE);
    if (!state.zones.some((z) => z.feature === 'house'))
      mark(building, refs.house.map(project), true, PALE);
    if (!state.zones.some((z) => z.feature === 'driveway'))
      mark('Driveway', refs.driveway.map(project), !!refs.drivewayClosed, PALE);
    for (const z of state.zones) {
      if (!z.feature || (z.feature === 'boundary' && refs.boundary.length)) continue;
      const name =
        z.name || (z.feature === 'house' ? building : (GROUND_FEATURES[z.feature]?.label ?? z.feature));
      mark(name, z.points.map(project), true, PALE, statusOf(z) === 'proposed');
    }
    for (const line of state.lines) if (line.kind !== 'fence')
      mark(line.kind, line.points.map(project), false, inks[line.kind], statusOf(line) === 'proposed', undefined,
        bank(line, { proposed: statusOf(line) === 'proposed' }));
    const fences = standing(state.lines);
    for (const { points, status } of fences.runs)
      mark('fence', points.map(project), false, inks.fence, status === 'proposed');
    const unplaced = fences.gates.filter((g) => g.inferred);
    for (const gate of unplaced) drawGate(gate, { ink: inks.fence, proposed: gate.status === 'proposed' });
    if (unplaced.length) groups.set('Gate, check on site', unplaced.map(gatePlace));
    for (const item of state.items)
      mark(item.label || ELEMENTS_BY_ID[item.defId]?.name || item.defId, footprint(item), true,
        itemInk(item.defId), statusOf(item) === 'proposed', item);
    const listed = [...groups].map(
      ([label, locations]) => label + ' (' + locations.length + ') ' + locations.join(' / '),
    );
    return done([...listed, ...openGround(), ...shadeNets()]);
  }

  // The remaining sheets each have one subject. The same membership and naming
  // rules as the exact key decide what is named here, so neither can list a mark,
  // code or count that the other lacks.
  const full = state as DesignCanvasState;
  const features: string[] = [];
  const entry = (text: string, where: string[] = []) =>
    features.push('Key: ' + text + (where.length ? ' | ' + where.join(' / ') : ''));
  const context = (text: string, where: string[] = []) =>
    features.push('Context: ' + text + (where.length ? ' | ' + where.join(' / ') : ''));
  const say = (text: string | undefined) => {
    for (const row of (text ?? '').split('\n')) if (row.trim()) features.push('Text: ' + row.trim());
  };
  const houses = authoritativeHouseFootprints(state, refs).map((ring) => ({
    ring,
    name: state.zones.find((z) => z.feature === 'house' && z.points.length >= 3 && sameFootprint(z.points, ring))
      ?.name?.trim() || building,
  }));
  // The exact sheet letters a terrace's level on the map and leaves it out of the key.
  const level = (z: { levelM?: number }) =>
    z.levelM == null ? '' : ` level ${z.levelM >= 0 ? '+' : ''}${z.levelM.toFixed(1)} m`;
  const quiet = key === 'implementation';

  const mainRoof = refs.house.map(project);
  function ground(rings: DesignCanvasState['zones'], roof?: string) {
    const named = new Map<string, string[]>();
    // Several roofs can be wings of one building. They share one key entry.
    if (roof) named.set(roof, [anchor(mean(mainRoof))]);
    for (const z of rings) {
      const points = z.points.map(project);
      const text = ((z.feature === 'house' ? z.name?.trim() || building
        : z.name ?? GROUND_FEATURES[z.feature!].label)).slice(0, 100);
      named.set(text, [...(named.get(text) ?? []), anchor(mean(points)) + level(z)]);
      draw({ points, close: true, ink: PALE, proposed: statusOf(z) === 'proposed' });
    }
    for (const [text, where] of named) entry(text, where);
  }
  // The key splits swales by the width the grower gave, so their positions must split the same way.
  const statedWidth = (l: { widthM?: number }) =>
    Number.isFinite(l.widthM) && l.widthM! > 0 ? ` — ${l.widthM} m wide` : '';
  /** A gate-sized gap with no gate placed in it is keyed as a question for the next visit. */
  const gatesToCheck = (gates: FenceGate[], mark: Pick<GuideMark, 'muted'> = {}) => {
    const rows = gates.filter((g) => g.inferred);
    for (const gate of rows) drawGate(gate, { ...mark, ink: inks.fence, proposed: gate.status === 'proposed' });
    if (rows.length) (quiet ? context : entry)('Gate — check on site', rows.map(gatePlace));
  };
  function lines(sheet: ExactPlanSheetKey) {
    const fences = standing(state.lines);
    let gatesKeyed = false;
    for (const group of exactSheetLineLegendGroups(state, sheet)) {
      const rows = state.lines.filter((l) => l.kind === group.lineKind && l.points.length >= 2 &&
        (!group.status || statusOf(l) === group.status) &&
        (l.kind !== 'swale' || (statedWidth(l) ? group.text.endsWith(statedWidth(l)) : !/ m wide$/.test(group.text))));
      const built = rows.filter((l) => statusOf(l) === 'existing').length;
      const runs = group.lineKind === 'fence' ? fences.runs.filter((r) => !group.status || r.status === group.status) : null;
      const bends = group.lineKind === 'fence' || group.lineKind === 'swale';
      // The exact key has one row for the kind, so what already stands is a drawing direction.
      entry(countedLegendText(group.text, group.count),
        [...(!group.status && built ? [`${built} of ${rows.length} already there`] : []),
          ...(runs ? runs.map((r) => run(r.points.map(project), true))
            : rows.map((l) => run(l.points.map(project), bends) + bank(l, { proposed: statusOf(l) === 'proposed' })))]);
      for (const l of runs ?? rows)
        draw({ points: l.points.map(project), close: false, ink: inks[group.lineKind!],
          proposed: (runs ? l.status : statusOf(l as typeof rows[number])) === 'proposed' });
      if (group.lineKind === 'fence' && !gatesKeyed) {
        gatesKeyed = true;
        gatesToCheck(fences.gates);
      }
    }
  }
  function elements(sheet: ExactPlanSheetKey) {
    const groups = exactSheetElementLegendGroups(full, sheet);
    const codes = (scene.labelMode ?? 'codes') === 'codes'
      ? plantCodesForSheet(groups.map((g) => g.defId)) : new Map<string, string>();
    for (const group of groups) {
      const code = codes.get(group.defId);
      const rows = state.items.filter((i) => {
        const def = ELEMENTS_BY_ID[i.defId];
        return def?.name === group.text && statusOf(i) === group.status &&
          exactSheetElementRegister(def, sheet) === 'content';
      });
      entry(codedLegendText(code, countedLegendText(group.text, group.count, group.status)),
        rows.map(itemPlace));
      for (const i of rows)
        drawItem(i, { ink: itemInk(i.defId), proposed: group.status === 'proposed', ...(code ? { tag: code } : {}) });
    }
  }

  /** The beds the Water sheet shows quietly under its drip rows. They are listed too, because the
   * painter draws only what the list records. */
  function contextBeds() {
    const groups = new Map<string, { name: string; status: ReturnType<typeof statusOf>; at: string[] }>();
    for (const i of state.items) {
      const def = ELEMENTS_BY_ID[i.defId];
      if (!def || exactSheetElementRegister(def, 'water') !== 'context') continue;
      const status = statusOf(i);
      drawItem(i, { ink: PALE, proposed: status === 'proposed', muted: true });
      const group = groups.get(def.name + status) ?? { name: def.name, status, at: [] };
      group.at.push(anchor(project([i.x, i.y])));
      groups.set(def.name + status, group);
    }
    for (const { name, status, at } of groups.values())
      context(status === 'existing' ? `${ALREADY_THERE}${name} ×${at.length}` : `${name} ×${at.length}`, at);
  }

  // Site outlines come first so the subject always reads on top of them.
  draw({ points: refs.boundary.map(project), close: true, ink: PALE, proposed: false });
  if (key !== 'base' && key !== 'structures') for (const { ring, name } of houses) {
    const points = ring.map(project);
    draw({ points, close: true, ink: PALE, proposed: false, muted: true });
    context(name + ' roof', [anchor(mean(points))]);
  }
  if (refs.driveway.length >= 2)
    draw({ points: refs.driveway.map(project), close: !!refs.drivewayClosed, ink: PALE, proposed: false,
      muted: key !== 'base' && key !== 'structures' });

  if (key === 'base') {
    const roof = refs.house.length >= 3;
    if (roof) draw({ points: mainRoof, close: true, ink: PALE, proposed: false });
    ground(existingSiteGroundRings(state, refs), roof ? houses[0].name : undefined);
    const placed = new Map<string, DesignCanvasState['items']>();
    for (const item of existingSiteItems(state)) {
      const def = ELEMENTS_BY_ID[item.defId];
      if (!def) continue;
      const text = (item.label ?? def.name).slice(0, 80);
      const row = JSON.stringify([def.id, text]);
      placed.set(row, [...(placed.get(row) ?? []), item]);
      drawItem(item, { ink: itemInk(item.defId), proposed: false });
    }
    for (const [row, items] of placed)
      entry(`${JSON.parse(row)[1]} ×${items.length}`, items.map(itemPlace));
  } else if (key === 'zones') {
    // The average of a bent strip's corners can land in the building it wraps. Settle every number
    // together, on the cropped sheet, with the placement the exact Zones sheet uses.
    const zones = sheetState.zones.filter((z) => !z.feature && z.points.length >= 3);
    const badges = zoneBadgePositions(zones, ZONE_BADGE_RADIUS / mapW);
    for (const group of exactSheetZoneLegendGroups(state, key)) {
      const { color } = ZONE_DEFS[group.zone];
      const rings = zones.filter((z) => z.zone === group.zone)
        .map((z) => ({ points: z.points.map(onMap), at: onMap(badges.get(z.id)!) }));
      // Colours are painting directions. Words before the bar are lettered in the key as they stand.
      // Whole percentages could round a number out of a narrow strip, so these keep their decimal.
      entry(group.zone === 0 && options.zoneZero ? options.zoneZero : group.text,
        ['wash ' + color, ...rings.map(({ at }) => anchor(at, 1))]);
      for (const { points, at } of rings)
        draw({ points, close: true, ink: color, proposed: false, tag: String(group.zone), at });
    }
  } else if (key === 'sector') {
    sector();
  } else if (key === 'implementation') {
    for (const z of state.zones) {
      if (!z.feature || z.feature === 'boundary' || z.feature === 'house' || z.points.length < 3) continue;
      draw({ points: z.points.map(project), close: true, ink: PALE, proposed: statusOf(z) === 'proposed', muted: true });
    }
    for (const l of state.lines) if (l.kind !== 'fence')
      draw({ points: l.points.map(project), close: false, ink: inks[l.kind], proposed: statusOf(l) === 'proposed', muted: true });
    const fences = standing(state.lines);
    for (const { points, status } of fences.runs)
      draw({ points: points.map(project), close: false, ink: inks.fence, proposed: status === 'proposed', muted: true });
    gatesToCheck(fences.gates, { muted: true });
    for (const i of state.items)
      drawItem(i, { ink: itemInk(i.defId), proposed: statusOf(i) === 'proposed', muted: true });
    context('faint outlines show the saved design. Paint them softly beneath the phase pins.');
    // This sheet keys only phases, so the painter was never told what stands or how many. It called
    // built swales proposed and read the pond's circle as a fifth tank.
    const built = new Map<string, string[]>();
    const stands = (name: string, where: string) => built.set(name, [...(built.get(name) ?? []), where]);
    for (const i of state.items)
      if (statusOf(i) === 'existing') stands(ELEMENTS_BY_ID[i.defId]?.name ?? i.defId, itemPlace(i));
    for (const l of state.lines)
      if (statusOf(l) === 'existing' && l.points.length >= 2) stands(LINE_NAMES[l.kind], run(l.points.map(project), false) + bank(l, { proposed: false }));
    for (const [name, where] of built)
      context(`${ALREADY_THERE}${name} ×${where.length}` +
        (/pond/i.test(name) ? ', open water in the ground, not a tank' : ''), where);
    const plan = buildPhasePlan(full, refs, scene.site);
    for (const phase of plan.phases) {
      // Measured on the cropped sheet, as the exact schedule does. Its fallback for a garden with no
      // boundary is a fixed place on that sheet, which cropping a second time pushed off the photo.
      const at = onMap(phasePinPosition(phase, sheetState, sheetRefs));
      const r = Math.max(8, mapW * 0.012);
      draw({
        points: Array.from({ length: 20 }, (_, i): Point =>
          [at[0] + r * Math.cos((i * Math.PI) / 10), at[1] + r * Math.sin((i * Math.PI) / 10)]),
        close: true, ink: phase.colour, proposed: false, bold: true, tag: String(phase.n),
      });
      entry(`${phase.n} · ${phase.title} · ${phase.weekRange} · ${phase.holdPoint}`, [`pin ${phase.colour}`, anchor(at, 1)]);
    }
    if (plan.criticalOrder.length)
      say('Critical order: ' + plan.criticalOrder.map((step, i) => `${i + 1}. ${step}`).join(' '));
    for (const rule of plan.siteRules) say('Site rule: ' + rule);
  } else {
    if (key === 'structures' && refs.house.length >= 3) {
      draw({ points: mainRoof, close: true, ink: PALE, proposed: false });
      context(houses[0].name + ' roof', [anchor(mean(mainRoof))]);
    }
    ground(groundContentRingsForSheet(state, refs, key));
    if (key === 'earthworks') {
      const derived = new Set(possibleTreePits(sheetState, sheetFrame).map((i) => i.id));
      const pits = state.items.filter((i) => derived.has(i.id));
      if (pits.length)
        entry(countedLegendText('Possible tree pit · verify', pits.length), pits.map((i) => anchor(project([i.x, i.y]))));
      for (const i of pits)
        draw({ points: footprint(i, 'tree_basin'), close: true, ink: inks.swale, proposed: true });
    }
    elements(key);
    lines(key);
    if (key === 'water') {
      contextBeds();
      const arrows = waterTerrainFlowArrows(sheetState, sheetFrame, sheetRefs, scene.site);
      const elevation = scene.site?.elevation;
      if (arrows.length && elevation)
        entry(overlandFlowLegendText(elevation.slopeDeg, elevation.aspectLabel) +
          ` | ${arrows.length} small arrows as traced`);
      for (const { from, to } of arrows)
        draw({ points: [from, to].map(onMap), close: false, ink: inks.pipe, proposed: false, arrow: true });
      const budget = deriveWaterSystem({ ...full, frame }, refs, {
        rainfallMm: scene.site?.rainfallMm,
        monthlyRainfallMm: scene.site?.monthlyRainfallMm,
      });
      const facts = [...budget.storageFacts, ...budget.storageNotes];
      if (facts.length) say('WATER BUDGET');
      for (const fact of facts) say(fact);
      say(WATER_REFERENCE_NOTES);
    }
  }

  // Every sheet except Structures keys the recorded fence apart from its own subject.
  if (key !== 'structures') {
    const { runs, gates } = standing(quiet ? [] : recordedFences(state));
    const muted = key !== 'base';
    for (const { points } of runs) draw({ points: points.map(project), close: false, ink: inks.fence, proposed: false, muted });
    if (runs.length) entry('Existing fence', runs.map(({ points }) => run(points.map(project), true)));
    gatesToCheck(gates, { muted });
    // The Site sheet already lists its placed gates. Elsewhere they come with the fence.
    const placed = muted ? gates.filter((g) => !g.inferred) : [];
    for (const gate of placed) drawGate(gate, { ink: inks.fence, proposed: gate.status === 'proposed', muted });
    if (placed.length) context('gate in the fence', placed.map(gatePlace));
  }
  if (refs.boundary.length >= 3 && key !== 'sector') (quiet ? context : entry)('Property boundary');
  if (refs.driveway.length >= 2)
    (quiet || key === 'sector' ? context : entry)(EXACT_DRIVEWAY_LEGEND_TEXT, [anchor(mean(refs.driveway.map(project)))]);
  features.push(...openGround(), ...shadeNets());
  return done(features);

  function sector() {
    // Same centre rule as the exact sheet. Arrows are diagrams about the plot,
    // so the ring only has to enclose it and stay inside the map panel.
    const centre: Point = refs.boundary.length >= 3 ? polygonAreaCentroid(refs.boundary)
      : refs.house.length >= 3 ? mean(refs.house) : [0.5, 0.5];
    const from = refs.boundary.length >= 3 ? mean(refs.boundary) : centre;
    const fromLabels = new Map<string, string>();
    const model = deriveSectorModel(scene.site, frame.centerLat, frame.centerLng,
      // Measure this on the sheet's cropped frame, as the exact sheet does. The whole drawing's own
      // proportions turned a west-north-west driveway into a north-west one.
      refs.driveway.length >= 2 ? { siteCentroid: fit(from), drivewayPoints: refs.driveway.map(fit) } : null);
    for (const wind of model.namedWind) fromLabels.set('wind:' + wind.id, wind.fromLabel);
    if (model.fire) fromLabels.set('fire', model.fire.fromLabel);
    if (model.driveway) fromLabels.set('driveway', model.driveway.fromLabel);
    const [cx, cy] = project(centre);
    const reach = mapW * 0.055;
    const room = Math.max(24, Math.min(cx, mapW - cx, cy, mapH - cy) - mapW * 0.035 - reach);
    const ring = refs.boundary.map(project);
    const plot = ring.length ? Math.max(...ring.map(([x, y]) => Math.hypot(x - cx, y - cy))) : mapH * 0.22;
    const radius = Math.min(room, plot + mapW * 0.02);
    const at = (bearing: number, r: number): Point => {
      const [x, y] = bearingToUnitVector(bearing);
      return [cx + x * r, cy + y * r];
    };
    const arcs = seasonalSunArcRadii(radius, reach, mapW * 0.01);
    let n = 0;
    for (const row of presentSectorCartography(model)) {
      // The finished exact sheet keys neither of these two.
      if (row.kind === 'midday-sun' || row.kind === 'water') continue;
      const tag = String(++n);
      const regional = row.provenance === 'regional-assumption';
      if (row.kind === 'summer-sun' || row.kind === 'winter-sun') {
        const path = model.solar[row.kind === 'summer-sun' ? 'summer' : 'winter'];
        const [rise, set] = row.bearings;
        // Sweep through the side of the sky that holds the midday sun.
        const end = path.noonSide === 'S' ? set : set - 360;
        const r = row.kind === 'summer-sun' ? arcs.summerR : arcs.winterR;
        draw({ points: Array.from({ length: 41 }, (_, i) => at(rise + ((end - rise) * i) / 40, r)),
          close: false, ink: row.style.color, proposed: false, arrow: true, bold: true, tag });
        entry(`${tag}. ${row.label}`, [`arc from bearing ${Math.round(rise)}° to ${Math.round(set)}°`]);
        continue;
      }
      const [bearing] = row.bearings;
      if (row.kind === 'frost') {
        draw({ points: [[cx, cy], at(bearing, radius * 0.85)], close: false, ink: row.style.color, proposed: true, arrow: true, bold: true, tag });
        entry(`${tag}. ${row.label}`, [`drains toward bearing ${Math.round(bearing)}°`]);
        continue;
      }
      draw({ points: [at(bearing, radius + reach), at(bearing, radius * (row.kind === 'fire' ? 0.75 : 0.55))],
        close: false, ink: row.style.color, proposed: regional, arrow: true, bold: true, tag });
      entry(`${tag}. ${sectorKeyText(row.key, fromLabels.get(row.key) ?? '')}`,
        [`arrow comes in from bearing ${Math.round(bearing)}°`]);
    }
    if (refs.boundary.length >= 3) entry(`${n + 1}. Site boundary`);
    const site = scene.site;
    const figures = [
      site?.elevation && `Slope ${site.elevation.slopeDeg.toFixed(1)}° (${site.elevation.slopePct.toFixed(0)}%)` +
        (site.elevation.slopeDeg > 0.5 ? ` facing ${site.elevation.aspectLabel}` : ''),
      site?.climate?.windSpeed != null && `mean wind ${site.climate.windSpeed.toFixed(1)} m/s`,
      site?.climate?.minTemp != null && `minimum ${site.climate.minTemp.toFixed(0)}°C`,
      site?.rainfallMm != null && `rain ${Math.round(site.rainfallMm)} mm a year`,
    ].filter(Boolean);
    if (figures.length) say(figures.join(' · '));
    say('Sun paths calculated from latitude. Bearings from true north.');
    say(model.namedWind.length || model.fire
      ? 'Wind and fire show regional patterns. Check directions on site.'
      : 'Regional wind and fire evidence unavailable.');
    const { missingEvidence } = sectorEvidenceSummary(model);
    if (missingEvidence.length) say('Missing: ' + missingEvidence.join(', ') + '.');
    say(model.water ? 'Slope is a regional estimate. Local accuracy unverified.' : 'Local terrain evidence unavailable.');
    context('contour lines and terrace levels stay on the separate exact sheet. Do not draw contours.');
  }
}

/** Shorten positions only as far as the page's instruction limit needs. An entry is never dropped:
 * a list that still does not fit stops here, while preparation is free. */
export function fitPlanGuide(
  scene: GuideScene & { underlay?: RenderSceneInput['underlay'] },
  width: number,
  height: number,
  key: ExactPlanSheetKey,
  page: { label: string; style: string; background: string; view?: 'overhead' | 'oblique'; credit?: string },
  options: Omit<GuideOptions, 'detail'> = {},
) {
  let tooLong: unknown;
  for (const detail of [0, 1, 2] as const) {
    const plan = planGuide(scene, width, height, key, { ...options, detail });
    if (page.credit && scene.underlay !== 'plain') plan.features.push((key === 'all' ? 'Source ' : 'Text: Source ') + page.credit.slice(0, 250));
    try {
      wholePageSettings(page.label, page.style, page.background, plan.features, page.view, key);
      return plan;
    } catch (error) {
      tooLong = error;
    }
  }
  throw tooLong;
}

/** The painter copies whatever it can see. On 2 January 2027 a grey patch in the satellite picture
 * came back as a metal-roofed building although the words forbade one, and softening the picture
 * only left a grey blob and dark blobs to copy. So it gets the site's own soil colour and no shapes,
 * with the real picture kept inside the recorded roofs. */
export function drawPlainGround(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  from: [number, number, number, number],
  mapW: number,
  mapH: number,
  roofs: Point[][],
) {
  const sample = document.createElement('canvas');
  try {
    sample.width = sample.height = 48;
    const pen = sample.getContext('2d');
    if (!pen) throw Error('Guide canvas unavailable.');
    pen.drawImage(source, ...from, 0, 0, 48, 48);
    const { data } = pen.getImageData(0, 0, 48, 48);
    // The middle value, so a pale roof or a dark clump of trees cannot tint the whole page.
    const soil = [0, 1, 2].map((channel) =>
      data.filter((_, i) => i % 4 === channel).sort()[(48 * 48) >> 1]);
    ctx.save();
    ctx.fillStyle = `rgb(${soil.join(',')})`;
    ctx.fillRect(0, 0, mapW, mapH);
    for (const roof of roofs) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(...roof[0]);
      for (const point of roof.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(source, ...from, 0, 0, mapW, mapH);
      ctx.restore();
    }
    ctx.restore();
  } finally {
    releaseCanvas(sample);
  }
}

export async function makeIllustrationGuide(
  frozen: PreparedRenderSceneSnapshot,
  width: number,
  height: number,
  key: ExactPlanSheetKey,
  page: Parameters<typeof fitPlanGuide>[4],
  options: Omit<GuideOptions, 'detail'> = {},
) {
  const scene = await decodeRenderSceneSnapshot(
    frozen.sceneJson,
    frozen.designRevision,
    frozen.sourceDataUrl,
  );
  const { crop, mapW, mapH, mapX, mapY, marks, roofs, features } = fitPlanGuide(scene, width, height, key, page, options);
  const aerial = scene.underlay === 'plain' ? null : scene.frame.satDataUrl;
  if (scene.underlay !== 'plain' && !aerial) throw Error('The selected photo is unavailable.');
  const source = aerial ? new Image() : null;
  const canvas = document.createElement('canvas');
  try {
    if (source && aerial) {
      source.src = aerial;
      await source.decode();
    }
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Guide canvas unavailable.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    // Move the entire panel together. Inventory coordinates stay relative to the aerial.
    ctx.translate(mapX, mapY);
    if (source) {
      const w = source.naturalWidth,
        h = source.naturalHeight;
      const from: [number, number, number, number] =
        [crop.cropX * w, crop.cropY * h, crop.cropWidth * w, crop.cropHeight * h];
      // A grower's own drone photo is sharp enough to be read for what it is, so it goes as it is.
      if (scene.underlay === 'satellite') drawPlainGround(ctx, source, from, mapW, mapH, roofs);
      else ctx.drawImage(source, ...from, 0, 0, mapW, mapH);
    }
    drawGuideMarks(ctx, marks, mapW, mapH, !!source, key === 'all' ? 1 : 1.5);
    return { image: canvas.toDataURL('image/png'), features };
  } finally {
    if (source) releaseImageSource(source);
    releaseCanvas(canvas);
  }
}

// Thin lines only. Anything that looks finished gets copied into the artwork.
export function drawGuideMarks(ctx: CanvasRenderingContext2D, marks: GuideMark[], mapW: number, mapH: number, aerial: boolean, weight: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, mapW, mapH);
  ctx.clip();
  ctx.lineJoin = 'round';
  const hair = Math.max(1, mapW / 850);
  const tags: { text: string; at: Point; settled: boolean }[] = [];
  for (const { points, close, ink, proposed, muted, fill, arrow, bold, tag, at } of marks) {
    const pen = hair * (bold ? 2.5 : muted ? 1 : weight);
    ctx.globalAlpha = muted ? 0.5 : 1;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const p of points.slice(1)) ctx.lineTo(...p);
    if (close) ctx.closePath();
    const last = points[points.length - 1], before = points[points.length - 2];
    if (arrow && before) {
      const a = Math.atan2(last[1] - before[1], last[0] - before[0]);
      for (const turn of [-2.6, 2.6]) {
        ctx.moveTo(...last);
        ctx.lineTo(last[0] + Math.cos(a + turn) * pen * 9, last[1] + Math.sin(a + turn) * pen * 9);
      }
    }
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.setLineDash(proposed ? [pen * 4, pen * 2] : []);
    // Pale ink needs its dark edge on white paper even more than on an aerial.
    ctx.strokeStyle = aerial ? '#18251c99' : '#18251c';
    ctx.lineWidth = pen * (aerial ? 2 : 2.4);
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = pen;
    ctx.stroke();
    if (tag) tags.push({ text: tag, at: at ?? (close ? mean(points) : points[0]), settled: !!at });
  }
  // A pin can stand on the map's edge. Its number must not be cut in half.
  ctx.restore();
  ctx.lineJoin = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = Math.round(Math.max(11, mapW / 85));
  ctx.font = `700 ${size}px sans-serif`;
  ctx.lineWidth = hair * 4;
  const placed: Point[] = [];
  for (const { text, at: [x, y], settled } of tags) {
    // A tree planted in its own basin has two codes on one spot. Stack them so both can be read.
    const at: Point = [x, y];
    while (!settled && placed.some((p) => Math.abs(p[0] - at[0]) < size * 1.6 && Math.abs(p[1] - at[1]) < size * 1.1)) at[1] += size * 1.2;
    placed.push(at);
    ctx.strokeStyle = '#fff';
    ctx.strokeText(text, ...at);
    ctx.fillStyle = '#18251c';
    ctx.fillText(text, ...at);
  }
}

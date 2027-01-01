import { pageExtent } from '../ai-page';
import { statusOf, type DesignCanvasState } from '../design-canvas';
import { buildingMapLabel, ELEMENTS_BY_ID, GROUND_FEATURES } from '../design-elements';
import { calculateBoundaryPresentationLayout, photoComparisonPlacement } from '../reference-presentation';
import { releaseCanvas, releaseImageSource } from '../release-canvas';
import {
  decodeRenderSceneSnapshot,
  type PreparedRenderSceneSnapshot,
  type RenderSceneInput,
} from '../render-scene';

// Giving the illustrator the finished sheet made it reproduce the technical key,
// editor symbols and metre-wide solid swales. Use the same camera and footprints
// as Studio, with thin temporary construction lines and a separate text inventory.
export function planGuide(
  scene: Pick<RenderSceneInput, 'frame' | 'refLayers' | 'outputScale' | 'placeName'> & {
    state: Pick<DesignCanvasState, 'items' | 'lines' | 'zones'>;
  },
  width: number,
  height: number,
) {
  const { state, frame, refLayers: refs, outputScale: scale, placeName } = scene;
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
  const panel = photoComparisonPlacement('all', { width: mapW, height: mapH }, width, height);
  if (!panel)
    throw Error('Map and guide frames disagree. Check the exact sheet before preparing a guide.');
  type Point = [number, number];
  const project = ([x, y]: Point): Point => [
    ((x - crop.cropX) * mapW) / crop.cropWidth,
    ((y - crop.cropY) * mapH) / crop.cropHeight,
  ];
  const marks: { points: Point[]; close: boolean; ink: string; proposed: boolean }[] = [];
  const groups = new Map<string, string[]>();
  function mark(name: string, points: Point[], close: boolean, ink: string, proposed = false) {
    if (!points.length) return;
    const label = (proposed ? 'Proposed ' : 'Existing ') + name.trim().slice(0, 80);
    const anchor = (p: Point) => ((100 * p[0]) / mapW).toFixed(1) + ',' + ((100 * p[1]) / mapH).toFixed(1);
    const locations = groups.get(label) ?? [];
    const center: Point = [0, 0];
    for (const [x, y] of points) {
      center[0] += x / points.length;
      center[1] += y / points.length;
    }
    // Two endpoints made every closed pond fence look like a single dot and
    // lost the gap between adjacent open runs. Keep each fence path separate.
    locations.push(close ? anchor(center) : name === 'fence' ? points.map(anchor).join(' to ')
      : anchor(points[0]) + ' to ' + anchor(points[points.length - 1]));
    groups.set(label, locations);
    marks.push({ points, close, ink, proposed });
  }
  const building = buildingMapLabel(placeName);
  mark('Site boundary', refs.boundary.map(project), true, '#ffffff');
  if (!state.zones.some((z) => z.feature === 'house'))
    mark(building, refs.house.map(project), true, '#ffffff');
  if (!state.zones.some((z) => z.feature === 'driveway'))
    mark('Driveway', refs.driveway.map(project), !!refs.drivewayClosed, '#ffffff');
  for (const z of state.zones) {
    if (!z.feature || (z.feature === 'boundary' && refs.boundary.length)) continue;
    const name =
      z.name || (z.feature === 'house' ? building : (GROUND_FEATURES[z.feature]?.label ?? z.feature));
    mark(name, z.points.map(project), true, '#ffffff', statusOf(z) === 'proposed');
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
  for (const line of state.lines) {
    mark(line.kind, line.points.map(project), false, inks[line.kind], statusOf(line) === 'proposed');
  }
  const px = mapW / (frame.imgW * frame.mPerPx * crop.cropWidth);
  for (const item of state.items) {
    const def = ELEMENTS_BY_ID[item.defId];
    const [x, y] = project([item.x, item.y]);
    const rx = ((item.wM ?? def?.wM ?? 0) * px) / 2,
      ry = ((item.hM ?? def?.hM ?? 0) * px) / 2;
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
    const points = outline.map(
      ([u, v]): Point => [
        x + rx * u * Math.cos(a) - ry * v * Math.sin(a),
        y + rx * u * Math.sin(a) + ry * v * Math.cos(a),
      ],
    );
    mark(
      item.label || def?.name || item.defId,
      points,
      true,
      def?.category === 'water' ? inks.pipe : def?.category === 'growing' ? inks.windbreak : '#ffffff',
      statusOf(item) === 'proposed',
    );
  }
  const features = [...groups].map(
    ([label, locations]) => label + ' (' + locations.length + ') ' + locations.join(' / '),
  );
  if (placeName) features.unshift('Site ' + placeName.slice(0, 100));
  return { crop, mapW, mapH, mapX: panel.x, mapY: panel.y ?? 0, marks, features };
}

export async function makeIllustrationGuide(
  frozen: PreparedRenderSceneSnapshot,
  width: number,
  height: number,
) {
  const scene = await decodeRenderSceneSnapshot(
    frozen.sceneJson,
    frozen.designRevision,
    frozen.sourceDataUrl,
  );
  const { crop, mapW, mapH, mapX, mapY, marks, features } = planGuide(scene, width, height);
  if (!scene.frame.satDataUrl) throw Error('The selected photo is unavailable.');
  const source = new Image();
  const canvas = document.createElement('canvas');
  try {
    source.src = scene.frame.satDataUrl;
    await source.decode();
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Guide canvas unavailable.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    // Move the entire panel together. Inventory coordinates stay relative to the aerial.
    ctx.translate(mapX, mapY);
    const w = source.naturalWidth,
      h = source.naturalHeight;
    ctx.drawImage(
      source,
      crop.cropX * w,
      crop.cropY * h,
      crop.cropWidth * w,
      crop.cropHeight * h,
      0,
      0,
      mapW,
      mapH,
    );
    ctx.beginPath();
    ctx.rect(0, 0, mapW, mapH);
    ctx.clip();
    ctx.lineJoin = 'round';
    const pen = Math.max(1, mapW / 850);
    for (const { points, close, ink, proposed } of marks) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const p of points.slice(1)) ctx.lineTo(...p);
      if (close) ctx.closePath();
      ctx.setLineDash(proposed ? [pen * 4, pen * 2] : []);
      ctx.strokeStyle = '#18251c99';
      ctx.lineWidth = pen * 2;
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = pen;
      ctx.stroke();
    }
    return { image: canvas.toDataURL('image/png'), features };
  } finally {
    releaseImageSource(source);
    releaseCanvas(canvas);
  }
}

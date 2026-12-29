import { BED_DEF_IDS } from './design-bed-footprint';
import { ELEMENTS_BY_ID } from './design-elements';
import { dripLinesForBeds, type BedDripFrame } from './bed-drip';
import { pointInRing, segIntersectT } from './overland-flow';

type Pt = [number, number];
type Feature = Record<string, any>;
type Drawing = {
  frame: BedDripFrame;
  items: Feature[];
  lines: Feature[];
  zones: Feature[];
};

// The connector validates the frame, unique IDs and normalised points before
// entry. References name the saved rows so no ad-hoc title or note can become
// an instruction, and two identical bed symbols remain distinguishable.
export function reviewDesignLayout({ frame, items, lines, zones }: Drawing) {
  const edges = [...lines,...zones].reduce((n, row) => n + row.points.length, 0);
  const size = items.length + lines.length + zones.length;
  // Bound pairwise intersection work and response size even on imported KML.
  if (size > 350 || edges > 2000 || [...items,...lines,...zones].some(f => f.id.length > 128))
    return { available:false, reason:'Large drawing. Inspect paged items, lines and zones directly. No spatial checks ran.' };

  const status = (r: Feature) => r.status === 'existing' || r.status === 'proposed' ? r.status : 'unknown';
  const ref = (row: Feature) => row.id as string;
  const drip = lines.filter(l => l.kind === 'drip');
  const pipes = lines.filter(l => l.kind === 'pipe');
  const paths = lines.filter(l => l.kind === 'path' || l.kind === 'bedpath');
  const beds = items.filter(i => (BED_DEF_IDS as readonly string[]).includes(i.defId));
  const houses = zones.filter(z => z.feature === 'house');
  const plots = zones.filter(z => z.feature === 'veg_garden');
  const summary = (rows: Feature[]) => ({
    existing: rows.filter(r => status(r) === 'existing').length,
    proposed: rows.filter(r => status(r) === 'proposed').length,
    unknown: rows.filter(r => status(r) === 'unknown').length,
  });
  const point = (r: Feature): Pt => [r.x, r.y];
  const contains = (ring: Feature, p: Pt) => pointInRing(p, ring.points);
  const hit = (a: Pt[], b: Pt[], closeB = false) => {
    for (let i=1; i<a.length; i++) {
      for (let j=closeB ? 0 : 1; j<b.length; j++)
        if (segIntersectT(a[i-1], a[i], b[(j+b.length-1)%b.length], b[j]) !== null) return true;
    }
    return false;
  };
  const inOrAcross = (path: Feature, ring: Feature) =>
    contains(ring, path.points[0]) || hit(path.points, ring.points, true);

  const bedChecks = beds.map(item => {
    const def = ELEMENTS_BY_ID[item.defId];
    if (!def) return { id:ref(item), status:status(item), check:'unknown-footprint' };
    const bed = { id: ref(item), x:item.x, y:item.y, rot:item.rot ?? 0,
      wM:item.wM ?? def.wM, hM:item.hM ?? def.hM, round:def.shape !== 'rect' };
    const plottedIn = plots.filter(z => contains(z, point(item))).map(ref);
    const base = { id:bed.id, status:status(item), plotIds:plottedIn };
    if (![bed.rot, bed.wM, bed.hM].every(Number.isFinite) || !(bed.wM > 0 && bed.hM > 0))
      return { ...base, check:'unknown-footprint' };
    // Use exactly Studio's existing lateral test. A tank nearby, a count
    // match or even a line touching a corner cannot establish coverage.
    const reason = dripLinesForBeds([bed], [], frame).skipped[0]?.reason;
    if (reason) return { ...base, check:'manual-review', reason };
    const matches = drip.filter(l => dripLinesForBeds([bed], [{points:l.points}], frame)
      .skipped.some(s => s.reason === 'already_watered'));
    return { ...base, check:matches.length ? 'line-overlaps-symbol' : 'no-matching-line',
      drip:matches.map(l => ({ id:ref(l), status:status(l) })) };
  });

  // Produce a shortlist of landmarks to check at either end of each walk.
  // Distances rank objects in the actual frame aspect, never in unit-square
  // or latitude/longitude space. No threshold implies a door or connection.
  const endpoint = (p: Pt) => {
    let best = Infinity;
    let closest: Feature | undefined;
    for (const i of items) {
      const distance = Math.hypot((p[0]-i.x)*frame.imgW,(p[1]-i.y)*frame.imgH);
      if (distance < best) { best=distance; closest=i; }
    }
    return { point:p, nearestItemId:closest ? ref(closest) : null,
      inBuilding:houses.some(h => contains(h,p)), inGrowingPlot:plots.some(z => contains(z,p)) };
  };
  const walks = paths.map(p => ({
    id:ref(p), status:status(p), start:endpoint(p.points[0]), end:endpoint(p.points[p.points.length-1]),
    buildingIds:houses.filter(h => inOrAcross(p,h)).map(ref),
    plotIds:plots.filter(z => inOrAcross(p,z)).map(ref),
    crossingIds:lines.filter(l => l!==p && hit(p.points,l.points)).map(ref),
  }));
  const swales = lines.filter(l => l.kind === 'swale');
  const earthworkOverlaps = zones.flatMap(zone => {
    const swaleIds = swales.filter(s => inOrAcross(s, zone)).map(ref);
    return swaleIds.length ? [{ zoneId:ref(zone), swaleIds }] : [];
  });
  const nestedPlots = plots.flatMap(plot => {
    const within = plots.filter(outer => outer !== plot &&
      plot.points.every((p:Pt) => contains(outer,p)) &&
      !hit([...plot.points,plot.points[0]],outer.points,true));
    return within.length ? [{ id:ref(plot), inside:within.map(ref) }] : [];
  });
  // Dense overlaps can be quadratic even with a small row count.
  const result = {
    available:true, symbols:summary(items), areas:summary(zones), lines:summary(lines),
    dripLines:summary(drip), pipeLines:summary(pipes), bedChecks, nestedPlots, walks, earthworkOverlaps,
    interpretation:[
      'Join IDs to items, lines and zones on this revision only. Use status and source notes. Drawn records can be historical.',
      'Nested vegetable plots and bed centres can represent the same space. Do not sum overlapping areas or count strips as additional beds.',
      'Line overlap uses the Studio bed symbol test and may use catalogue dimensions. A proposed line is not installed irrigation. Verify supply, route and performance separately.',
      'Swale overlaps identify areas to inspect before planting or digging. They do not establish contour, gradient or flow direction.',
      'Walks use drawn centre lines. Crossings include nonparallel touches, exclude collinear overlaps and do not prove a gate, door, clearance or usable access. Nearest is a reference only.',
    ],
  };
  if (JSON.stringify(result).length > 45000)
    return {available:false, reason:'Too many overlaps to list. Use paged drawing sections and inspect individual routes.'};
  return result;
}

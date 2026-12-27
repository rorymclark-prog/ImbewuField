import type { Transaction } from 'firebase-admin/firestore';
import type { StudioFrame } from '../../../lib/studio-projection';
import { fail, hash } from './policy';
import type { ConnectorStorage } from './storage';

type Point = [number, number];
type Row = Record<string, any>;
type Drawing = { frame: StudioFrame; items: Row[]; lines: Row[]; zones: Row[] };

// Only an untouched first drawing, expressly described as a sketch at creation.
// No subsequent survey, manual edit or measurement can be swept up by a rotation.
export async function alignSketch(
  store: ConnectorStorage,
  tx: Transaction,
  uid: string,
  state: Drawing,
  input: Row,
  changes: Row[]
) {
  const { siteId, registrationId, expectedRevision, anchors } = input;
  // A grower returning in a different chat will not have the original retry key.
  // Match the exact prior receipt under the signed-in owner, never a site name.
  const receipts = await tx.get(
    store.db
      .collection('assistant_receipts')
      .where('uid', '==', uid)
      .where('operation', '==', 'create_design')
      .where('result.siteId', '==', siteId)
      .where('result.revision', '==', expectedRevision)
      .limit(1)
  );
  const receipt = receipts.docs[0]?.data();
  if (
    !receipt ||
    !(receipt.expiresAt > Date.now()) ||
    receipt.uid !== uid ||
    receipt.operation !== 'create_design' ||
    receipt.result?.siteId !== siteId ||
    receipt.result?.revision !== expectedRevision ||
    receipt.result?.rev !== 1 ||
    !receipt.result.saved
  ) {
    fail('No matching first sketch receipt. Review the current drawing in Studio.', 409);
  }
  const rows = [...state.items, ...state.zones, ...state.lines];
  if (
    !rows.length ||
    rows.length > 50 ||
    rows.some(
      (r) =>
        !/^mcp_[0-9a-f]{24}$/.test(r.id) ||
        !/^(diagram for review, not a survey|illustrative sketch)\b/i.test(r.sourceNote ?? '') ||
        ['wM', 'hM', 'widthM', 'rot', 'fieldBlockId', 'speciesId'].some((k) => k in r)
    ) ||
    state.zones.some((r) => r.feature !== 'veg_garden' || r.status !== 'proposed') ||
    state.lines.some((r) => !['path', 'bedpath'].includes(r.kind) || r.status !== 'proposed')
  ) {
    fail(
      'Only an explicitly illustrative first sketch with unmeasured symbols, proposed vegetable areas and paths is eligible.'
    );
  }
  const photo = (await tx.get(store.ref('registrations', registrationId))).data();
  if (
    !photo ||
    photo.id !== registrationId ||
    photo.uid !== uid ||
    photo.siteId !== siteId ||
    photo.purpose !== 'historical-site-evidence' ||
    photo.status !== 'needs-visual-review' ||
    photo.frameFingerprint !== hash(JSON.stringify(state.frame)) ||
    !Array.isArray(photo.matrix) ||
    photo.matrix.length !== 6 ||
    !photo.matrix.every(Number.isFinite)
  ) {
    fail('Review a registered photograph of this garden in the same frame first.', 409);
  }
  const asset = (await tx.get(store.ref('assets', photo.assetId))).data();
  if (!asset || asset.uid !== uid || asset.siteId !== siteId || asset.sha256 !== photo.sourceSha256) {
    fail('Original photo no longer matches this registration.', 409);
  }
  const { imgW: w, imgH: h } = state.frame;
  const [a, b, c, d, e, f] = photo.matrix;
  const match = (anchor: { itemId: string; pixel: Point }) => {
    const row = state.items.find((r) => r.id === anchor.itemId);
    const [x, y] = anchor.pixel;
    if (
      !row ||
      row.status !== 'existing' ||
      !(x >= 0 && x < photo.sourceWidth && y >= 0 && y < photo.sourceHeight)
    )
      fail('Use two different, visible existing symbol centres and original image pixels.');
    return { from: [row.x * w, row.y * h], to: [a * x + c * y + e, b * x + d * y + f] };
  };
  const p = match(anchors[0]),
    q = match(anchors[1]);
  const dx = q.from[0] - p.from[0],
    dy = q.from[1] - p.from[1];
  const du = q.to[0] - p.to[0],
    dv = q.to[1] - p.to[1];
  const denom = dx * dx + dy * dy;
  if (denom < 1 || du * du + dv * dv < 1) fail('Use distinct landmarks at least one display pixel apart.');
  // A single translation, rotation and uniform scale preserves every angle
  // and every proportion, including on a non-square Studio canvas.
  const u = (dx * du + dy * dv) / denom,
    v = (dx * dv - dy * du) / denom;
  function place([x, y]: Point): Point {
    const mx = x * w - p.from[0],
      my = y * h - p.from[1];
    const next: Point = [(p.to[0] + u * mx - v * my) / w, (p.to[1] + v * mx + u * my) / h];
    if (!next.every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
      fail('The sketch would leave the frame. Nothing was clipped.');
    return next;
  }
  for (const row of rows) {
    const before = row.points ? { points: row.points } : { x: row.x, y: row.y };
    const [x, y] = row.points ? [0, 0] : place([row.x, row.y]);
    const after = row.points ? { points: row.points.map(place) } : { x, y };
    const sourceNote = input.source + '\nOriginal sketch: ' + row.sourceNote;
    changes.push({ id: row.id, status: row.status, before, after, sourceNote });
    Object.assign(row, after, { sourceNote });
  }
  return {
    registrationId,
    anchors,
    scale: Math.hypot(u, v),
    clockwiseDegrees: (Math.atan2(v, u) * 180) / Math.PI,
    warning:
      'Approximate photo match. Two centres define the fit. Check a third landmark. The sketch changes scale and position. Never use it to set out works.',
  };
}

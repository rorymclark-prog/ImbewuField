import { designBaseMode, migrateStateToFrame, type Reframable } from './design-reframe';
import { projectorForFrame } from './studio-projection';
import type { SatelliteShifts } from './satellite-shift';

// A history entry is a source, never the next sync clock. Route the result
// through the editor's ordinary allocation, undo and persistence checks.
/** Callers check the drawing first. The connector does so with frameFor. */
export type Restorable = Reframable & {
  siteId: string; scaleFactor?: number; blankMPerPx?: number; rev?: number; step: string; updatedAt: string;
  satelliteShift?: SatelliteShifts;
};
export function versionForEditing<T extends Restorable>(current: T, snapshot: T): T {
  const mode = designBaseMode(current);
  // A photo kept on file while the satellite is showing places nothing, and each
  // copy names its own photo, so it may differ. It travels with the copy.
  const samePhoto = mode === 'satellite' ||
    JSON.stringify(current.customBase ?? null) === JSON.stringify(snapshot.customBase ?? null);
  if (current.siteId !== snapshot.siteId || mode !== designBaseMode(snapshot) ||
      (current.scaleFactor ?? 1) !== (snapshot.scaleFactor ?? 1) || !samePhoto ||
      current.blankMPerPx !== snapshot.blankMPerPx)
    throw Error('This copy uses a different garden, background or scale. Check the original map before editing.');
  const f = current.frame, old = snapshot.frame;
  const same = (['imgW','imgH','centerLat','centerLng','zoom','mPerPx'] as const).every(k => f[k] === old[k]);
  let fitted = snapshot;
  if (!same) {
    if (mode !== 'satellite') throw Error('This drawing needs its original photo or paper frame.');
    // A clipped point can look convincing but changes the measured ground.
    // Refuse the copy instead of letting the viewport clamp it to an edge.
    const project = projectorForFrame(f);
    fitted = migrateStateToFrame(snapshot, f, point => {
      const pair = project(point);
      if (!pair.every(n => Number.isFinite(n) && n >= 0 && n <= 1))
        throw Error('Part of this version falls outside the current map. Use the original map extent.');
      return pair;
    });
    if (fitted === snapshot) throw Error('The saved scale has changed. Check the original map.');
  }
  // Say "no photo" outright, as removing one does, so a merge cannot carry the old one over.
  // Lining up the satellite describes the picture, not this copy. An older copy must not undo it.
  const satelliteShift = { ...fitted.satelliteShift, ...current.satelliteShift };
  return { ...fitted, ...(Object.keys(satelliteShift).length ? { satelliteShift } : {}), customBase: fitted.customBase ?? null, rev: current.rev, step: current.step, updatedAt: current.updatedAt };
}

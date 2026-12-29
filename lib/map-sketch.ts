import {
  MAX_MAP_SKETCH_NOTES, MAX_MAP_SKETCH_POINTS, readMapSketchNotes, type MapSketchNote,
} from '../functions/src/connector/map-sketch-notes';
import type { DesignCanvasState } from './design-canvas';

export * from '../functions/src/connector/map-sketch-notes';

type Point = [number, number];

// Keep bends rather than every Nth event. A pencil can produce hundreds of
// stationary samples, and the number of events depends on the device.
export function finishSketch(points: Point[], width: number, height: number): Point[] {
  if (points.length < 2 || !(width > 0 && height > 0) ||
    !points.every(p => p.every(n => n >= 0 && n <= 1))) return [];
  const last = points.length - 1;
  const [x0, y0] = points[0];
  if (!points.some(([x,y]) => Math.hypot((x-x0)*width, (y-y0)*height) >= 1)) return [];
  const indices = [0, last];
  while (indices.length < MAX_MAP_SKETCH_POINTS) {
    let best = 0.6, at = 0, insert = 0;
    for (let j = 1; j < indices.length; j++) {
      const start = indices[j-1], end = indices[j];
      const [x,y] = points[start], [u,v] = points[end];
      const dx = (u-x)*width, dy = (v-y)*height;
      const length2 = dx*dx + dy*dy;
      for (let i = start+1; i < end; i++) {
        const px = (points[i][0]-x)*width, py = (points[i][1]-y)*height;
        const t = length2 ? Math.min(1, Math.max(0, (px*dx+py*dy)/length2)) : 0;
        const distance = Math.hypot(px-t*dx, py-t*dy);
        if (distance > best) { best = distance; at = i; insert = j; }
      }
    }
    if (!insert) break;
    indices.splice(insert, 0, at);
  }
  return indices.map(i => points[i]);
}

export function changeMapNote(state: DesignCanvasState, source: DesignCanvasState,
  id: string, note: MapSketchNote | null): DesignCanvasState {
  if (state.siteId !== source.siteId || state.rev !== source.rev || state.updatedAt !== source.updatedAt ||
      JSON.stringify(state.frame) !== JSON.stringify(source.frame) ||
      JSON.stringify(state.mapSketchNotes) !== JSON.stringify(source.mapSketchNotes))
    throw Error('This drawing changed. Check the latest map before saving a note.');
  const notes = readMapSketchNotes(state.mapSketchNotes);
  if (state.mapSketchNotes !== undefined && (!Array.isArray(state.mapSketchNotes) || notes.length !== state.mapSketchNotes.length))
    throw Error('The saved notes could not be read. They have been left untouched.');
  const index = notes.findIndex(n => n.id === id);
  if (note === null) {
    if (index < 0) throw Error('This note is no longer here.');
    notes.splice(index, 1);
  } else {
    if (note.id !== id || !readMapSketchNotes([note]).length) throw Error('Trace a line and describe it before saving.');
    if (index >= 0) notes[index] = note;
    else if (notes.length < MAX_MAP_SKETCH_NOTES) notes.push(note);
    else throw Error('This drawing has reached its note limit. Remove an old note before adding another.');
  }
  return { ...state, mapSketchNotes: notes };
}

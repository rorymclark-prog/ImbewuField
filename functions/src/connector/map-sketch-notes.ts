export const MAX_MAP_SKETCH_NOTES = 20;
export const MAX_MAP_SKETCH_POINTS = 80;
export const MAX_MAP_SKETCH_TEXT_LENGTH = 500;

export type MapSketchNote = { id: string; points: [number, number][]; text: string };

const validCoordinate = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1;

function validPoints(value: unknown): value is MapSketchNote['points'] {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_MAP_SKETCH_POINTS) return false;
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2 || !validCoordinate(point[0]) || !validCoordinate(point[1]))
      return false;
  }
  return true;
}

export function readMapSketchNotes(raw: unknown): MapSketchNote[] {
  // An invalid field must not make the drawing unreadable or expose a partial
  // set whose missing strokes and labels the reader could misinterpret.
  if (!Array.isArray(raw) || raw.length > MAX_MAP_SKETCH_NOTES) return [];
  const ids = new Set<string>();
  const notes: MapSketchNote[] = [];
  for (const note of raw) {
    if (typeof note !== 'object' || !note || Array.isArray(note) || Object.keys(note).length !== 3 ||
        !['id', 'points', 'text'].every(key => Object.hasOwn(note, key))) return [];
    const { id, points, text } = note;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || ids.has(id) || !validPoints(points) ||
        typeof text !== 'string' || !text.trim().length || text.length > MAX_MAP_SKETCH_TEXT_LENGTH) return [];
    ids.add(id);
    notes.push({ id, points, text });
  }
  return notes;
}

// A readable tag keeps older Studio clients and immutable versions compatible.
// Marks never count as infrastructure, measurements or survey observations.
export const analysisTopics = ['dust','noise','traffic','privacy','wildlife','smoke','fire','wind','runoff','overflow','catchment','shade'] as const;
export type AnalysisTopic = typeof analysisTopics[number];
export const markShapes = ['line','arrow','area'] as const;
export type MarkShape = typeof markShapes[number];
export type AnalysisLayer = 'sector' | 'water' | 'shade';
export function layerForTopic(topic: AnalysisTopic): AnalysisLayer {
  if (topic === 'shade') return 'shade';
  if (topic === 'runoff' || topic === 'overflow' || topic === 'catchment') return 'water';
  return 'sector';
}

export function taggedText(topic: AnalysisTopic, shape: MarkShape, label: string) {
  return '[Check ' + topic + ' ' + shape + '] ' + label.trim();
}

export function analysisMark(note: MapSketchNote) {
  const match = /^\[Check ([a-z]+) ([a-z]+)\] ([\s\S]+)$/.exec(note.text);
  const topic = analysisTopics.find(value => value === match?.[1]);
  const shape = markShapes.find(value => value === match?.[2]);
  if (!match || !topic || !shape || !match[3].trim() || (shape === 'area' && note.points.length < 3)) return null;
  return { id:note.id, layer:layerForTopic(topic), topic, shape, label:match[3].trim(), points:note.points };
}

export function analysisLink(origin: string, place: {lat:number; lon:number}, layers: (AnalysisLayer|'contours')[], versionId?: string) {
  const url = new URL('/design', origin);
  url.searchParams.set('lat', String(place.lat));
  url.searchParams.set('lon', String(place.lon));
  if (versionId) url.searchParams.set('versionId', versionId);
  url.searchParams.set('analysis', [...new Set(layers)].join(','));
  return url.href;
}

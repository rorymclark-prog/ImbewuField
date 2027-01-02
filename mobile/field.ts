export type Point = { lat: number; lon: number };
export type Farm = { id: string; name: string };
export type Entry = {
  id: string;
  farm: Farm | null;
  time: number;
  category: keyof typeof categories;
  note: string;
  gps: Point | null;
  jpeg: string | null;
};
export type Row = Entry & { sent: boolean };
export const categories = {
  other: 'Observation',
  planting: 'Planting',
  harvest: 'Harvest',
  weather: 'Weather',
  pest: 'Pest / disease',
  maintenance: 'Maintenance',
  training: 'Visitor / training',
};

const record = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
const named = (v: unknown): v is Farm =>
  record(v) && typeof v.id === 'string' && !!v.id.trim() && typeof v.name === 'string' && !!v.name.trim();
const validPoint = (v: unknown): v is Point =>
  record(v) &&
  typeof v.lat === 'number' &&
  Math.abs(v.lat) <= 90 &&
  typeof v.lon === 'number' &&
  Math.abs(v.lon) <= 180;

// Mirrors mergePlaces on the web. A deleted farm must never reappear just
// because this phone cached an old copy. Past notes keep their original label.
export function readFarms(doc: unknown): Farm[] {
  if (doc == null) return [];
  if (!record(doc) || !Array.isArray(doc.places)) throw Error('Invalid farm list');
  const deleted = doc.deleted ?? {};
  if (!record(deleted)) throw Error('Invalid deletion list');
  const farms = new Map<string, Farm & { revision: number }>();
  for (const p of doc.places) {
    if (!record(p)) continue;
    const { updatedAt, savedAt } = p;
    if (!named(p) || !validPoint(p)) continue;
    const time = updatedAt ?? Date.parse(String(savedAt));
    const revision = typeof time === 'number' && Number.isFinite(time) && time >= 0 ? time : 0;
    const removed = deleted[p.id];
    if (typeof removed === 'number' && removed > revision) continue;
    if ((farms.get(p.id)?.revision ?? -1) <= revision) farms.set(p.id, { id: p.id, name: p.name, revision });
  }
  return [...farms.values()].map(({ id, name }) => ({ id, name }));
}

export const prefix = 'mobile_note_v1_';
export const photoLimit = 400000;
export function parseEntry(v: unknown): Entry {
  if (
    !record(v) ||
    typeof v.id !== 'string' ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v.id) ||
    typeof v.time !== 'number' ||
    !Number.isSafeInteger(v.time) ||
    v.time <= 0 ||
    !Number.isFinite(new Date(v.time).valueOf()) ||
    typeof v.category !== 'string' ||
    !Object.hasOwn(categories, v.category) ||
    typeof v.note !== 'string' ||
    v.note.length > 2000 ||
    !(v.note.trim() || v.jpeg) ||
    !(
      v.jpeg === null ||
      (typeof v.jpeg === 'string' &&
        v.jpeg.length <= photoLimit &&
        v.jpeg.startsWith('/9j/') &&
        /^[a-zA-Z0-9+/]+={0,2}$/.test(v.jpeg))
    ) ||
    !(v.gps === null || validPoint(v.gps)) ||
    !(v.farm === null || named(v.farm))
  )
    throw Error('Invalid field entry');
  return {
    id: v.id,
    time: v.time,
    category: v.category as Entry['category'],
    note: v.note,
    farm: v.farm && { id: v.farm.id, name: v.farm.name },
    jpeg: v.jpeg,
    gps: v.gps && { lat: v.gps.lat, lon: v.gps.lon },
  };
}

export function sameEntry(x: Entry, y: Entry) {
  return JSON.stringify(parseEntry(x)) === JSON.stringify(parseEntry(y));
}

export interface SyncPort {
  pending(): Entry[];
  push(entry: Entry): Promise<void>;
  delivered(entry: Entry): void;
  farms(): Promise<Farm[]>;
  replaceFarms(list: Farm[]): void;
  pull(): AsyncIterable<{ key: string; data: unknown; ack?: () => void }>;
  receive(entry: Entry): void;
}

// Acknowledgements follow a committed write. If the connection drops after
// commit, the same id is replayed, never a second journal entry.
export async function synchronise(port: SyncPort, current: () => boolean) {
  let failed = false;
  for (const entry of port.pending()) {
    if (!current()) return;
    try {
      await port.push(entry);
      if (!current()) return;
      port.delivered(entry);
    } catch {
      failed = true;
      break;
    }
  }
  if (!current()) return;
  const farms = await port.farms();
  if (!current()) return;
  port.replaceFarms(farms);
  for await (const doc of port.pull()) {
    if (!current()) return;
    try {
      const entry = parseEntry(doc.data);
      if (doc.key !== prefix + entry.id) throw Error('Wrong entry key');
      port.receive(entry);
      doc.ack?.();
    } catch {
      failed = true;
    }
  }
  if (failed) throw Error('Some field records could not be reconciled');
}

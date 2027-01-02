import { parseEntry, sameEntry, type Entry, type Farm, type Row } from './field.ts';

// Keep the SQL independent of the platform so restart and account boundaries
// can also be exercised against a real SQLite database in the test suite.
type Cursor = { seconds: number; nanoseconds: number; id: string };
type Value = string | number;
export interface SQL {
  run(sql: string, ...args: Value[]): void;
  rows<T>(sql: string, ...args: Value[]): T[];
}

export function openJournal(sql: SQL, owner: string) {
  if (!owner) throw Error('Missing journal owner');
  sql.run(
    'CREATE TABLE IF NOT EXISTS notes (owner TEXT, id TEXT, stamp INTEGER NOT NULL, payload TEXT NOT NULL, sent INTEGER NOT NULL, PRIMARY KEY(owner,id))',
  );
  sql.run('CREATE TABLE IF NOT EXISTS places (owner TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  sql.run('CREATE TABLE IF NOT EXISTS cursors (owner TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  function cursor(): Cursor | undefined {
    const row = sql.rows<{ payload: string }>('SELECT payload FROM cursors WHERE owner=?', owner)[0];
    return row ? JSON.parse(row.payload) : undefined;
  }
  function save(raw: Entry, sent = false) {
    const entry = parseEntry(raw);
    const old = sql.rows<{ payload: string }>(
      'SELECT payload FROM notes WHERE owner=? AND id=?',
      owner,
      entry.id,
    )[0];
    if (old) {
      if (!sameEntry(JSON.parse(old.payload), entry)) throw Error('Conflicting field records');
      if (sent) delivered(entry);
      return;
    }
    // A single row includes the compressed photo. A crash can't leave a note
    // referring to a missing temporary camera file.
    sql.run(
      'INSERT INTO notes(owner,id,stamp,payload,sent) VALUES (?,?,?,?,?)',
      owner,
      entry.id,
      entry.time,
      JSON.stringify(entry),
      Number(sent),
    );
  }
  function delivered(entry: Entry) {
    sql.run(
      'UPDATE notes SET sent=1 WHERE owner=? AND id=? AND payload=?',
      owner,
      entry.id,
      JSON.stringify(parseEntry(entry)),
    );
  }
  function read(onlyPending = false, count = 20): Row[] {
    const query =
      'SELECT payload,sent FROM notes WHERE owner=?' +
      (onlyPending ? ' AND sent=0' : '') +
      ' ORDER BY stamp DESC,id DESC LIMIT ?';
    return sql
      .rows<{ payload: string; sent: number }>(query, owner, count)
      .map((row) => ({ ...parseEntry(JSON.parse(row.payload)), sent: row.sent === 1 }));
  }
  function total(pending = false) {
    return sql.rows<{ n: number }>(
      'SELECT COUNT(*) AS n FROM notes WHERE owner=?' + (pending ? ' AND sent=0' : ''),
      owner,
    )[0].n;
  }
  function farms(): Farm[] {
    const row = sql.rows<{ payload: string }>('SELECT payload FROM places WHERE owner=?', owner)[0];
    return row ? JSON.parse(row.payload) : [];
  }
  return {
    save,
    delivered,
    read,
    total,
    farms,
    cursor,
    advance: (position: Cursor) =>
      sql.run('INSERT OR REPLACE INTO cursors(owner,payload) VALUES (?,?)', owner, JSON.stringify(position)),
    pending: () => read(true, 10).map(parseEntry),
    receive: (entry: Entry) => save(entry, true),
    replaceFarms: (items: Farm[]) =>
      sql.run('INSERT OR REPLACE INTO places(owner,payload) VALUES (?,?)', owner, JSON.stringify(items)),
  };
}
export type Journal = ReturnType<typeof openJournal>;

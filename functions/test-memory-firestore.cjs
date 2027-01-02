const assert = require('node:assert/strict');

// Real Firestore refuses a list directly inside a list. Without this, map quotes
// passed here while every one of them failed against the real database.
function storable(value, inList = false) {
  if (Array.isArray(value)) {
    assert.ok(!inList, 'Firestore cannot store a list inside a list');
    for (const entry of value) storable(entry, true);
  } else if (value && typeof value === 'object') for (const entry of Object.values(value)) storable(entry);
  return structuredClone(value);
}

class MemoryFirestore {
  constructor() {
    this.documents = new Map();
    this.nextId = 0;
    this.pending = Promise.resolve();
  }

  collection(path) {
    return { doc: (id = 'auto-' + this.nextId++) => this.doc(`${path}/${id}`) };
  }

  doc(path) {
    const id = path.split('/').at(-1);
    return {
      path,
      id,
      get: async () => this.snapshot(path),
      set: async value => this.documents.set(path, storable(value)),
      update: async fields => this.update(path, fields),
    };
  }

  snapshot(path) {
    const value = this.documents.get(path);
    return { exists: value !== undefined, data: () => structuredClone(value) };
  }

  update(path, fields) {
    assert.ok(this.documents.has(path), `Missing document ${path}`);
    this.documents.set(path, { ...this.documents.get(path), ...storable(fields) });
  }

  runTransaction(work) {
    // Serialize transactions like a retry after a competing claim commits.
    const result = this.pending.then(async () => {
      const commits = [];
      const read = ref => {
        assert.equal(commits.length, 0, 'Firestore transactions must read before writing');
        return this.snapshot(ref.path);
      };
      const value = await work({
        get: async ref => read(ref),
        getAll: async (...refs) => refs.filter(ref => ref.path).map(read),
        create: (ref, fields) => commits.push(() => {
          assert.ok(!this.documents.has(ref.path), 'Duplicate document ' + ref.path);
          this.documents.set(ref.path, storable(fields));
        }),
        set: (ref, fields) => commits.push(() => this.documents.set(ref.path, storable(fields))),
        update: (ref, fields) => commits.push(() => this.update(ref.path, fields)),
      });
      for (const commit of commits) commit();
      return value;
    });
    this.pending = result.catch(() => {});
    return result;
  }
}

module.exports = { MemoryFirestore };

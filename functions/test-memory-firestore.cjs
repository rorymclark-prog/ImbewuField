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
    return { doc: (id = 'auto-' + this.nextId++) => this.doc(`${path}/${id}`), ...this.query(path, [], Infinity) };
  }

  query(path, filters, limit) {
    return {
      where: (field, op, value) => {
        assert.equal(op, '==', 'Only equality filters are modelled');
        return this.query(path, [...filters, [field, value]], limit);
      },
      limit: count => this.query(path, filters, count),
      get: async () => this.matching(path, filters, limit),
      matching: () => this.matching(path, filters, limit),
    };
  }

  matching(path, filters, limit) {
    const docs = [...this.documents.keys()]
      .filter(key => key.startsWith(path + '/') && !key.slice(path.length + 1).includes('/'))
      .filter(key => filters.every(([field, value]) => this.documents.get(key)[field] === value))
      .slice(0, limit).map(key => this.snapshot(key));
    return { docs, size: docs.length };
  }

  doc(path) {
    const id = path.split('/').at(-1);
    return {
      path,
      id,
      get: async () => this.snapshot(path),
      set: async value => this.documents.set(path, storable(value)),
      delete: async () => { this.documents.delete(path); },
      update: async fields => this.update(path, fields),
    };
  }

  snapshot(path) {
    const value = this.documents.get(path);
    return { id: path.split('/').at(-1), ref: this.doc(path), exists: value !== undefined, data: () => structuredClone(value) };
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
        return ref.matching ? ref.matching() : this.snapshot(ref.path);
      };
      const value = await work({
        get: async ref => read(ref),
        getAll: async (...refs) => refs.filter(ref => ref.path).map(read),
        create: (ref, fields) => commits.push(() => {
          assert.ok(!this.documents.has(ref.path), 'Duplicate document ' + ref.path);
          this.documents.set(ref.path, storable(fields));
        }),
        set: (ref, fields, options) => commits.push(() => this.documents.set(ref.path,
          storable(options?.merge ? { ...this.documents.get(ref.path), ...fields } : fields))),
        delete: ref => commits.push(() => this.documents.delete(ref.path)),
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

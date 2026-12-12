// Tiny IndexedDB layer. Stores:
//   items  - closet pieces            (keyPath id)
//   drafts - photos waiting in review (keyPath id)
//   images - image blobs              (keyPath id) { id, blob }
//   meta   - settings and caches      (keyPath key) { key, value }
const DB_NAME = 'closet-app';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction aborted'));
  }));
}

const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

export const db = {
  all: (store) => tx(store, 'readonly', (s) => wrap(s.getAll())),
  get: (store, id) => tx(store, 'readonly', (s) => wrap(s.get(id))),
  put: (store, value) => tx(store, 'readwrite', (s) => { s.put(value); }),
  putMany: (store, values) => tx(store, 'readwrite', (s) => { values.forEach((v) => s.put(v)); }),
  del: (store, id) => tx(store, 'readwrite', (s) => { s.delete(id); }),
  delMany: (store, ids) => tx(store, 'readwrite', (s) => { ids.forEach((id) => id && s.delete(id)); }),
  clear: (store) => tx(store, 'readwrite', (s) => { s.clear(); }),
  async getMeta(key, fallback = null) {
    const r = await this.get('meta', key);
    return r ? r.value : fallback;
  },
  setMeta: (key, value) => tx('meta', 'readwrite', (s) => { s.put({ key, value }); }),
  async getImage(id) {
    const r = await this.get('images', id);
    return r ? r.blob : null;
  },
  putImage: (id, blob) => tx('images', 'readwrite', (s) => { s.put({ id, blob }); })
};

export function uid(prefix = 'p') {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

// All data lives in one IndexedDB record on the phone. Small, simple, easy to back up.
const DB = "gymlog", STORE = "kv", KEY = "state";

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function tx(mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req.result);
    t.onerror = () => rej(t.error);
  }));
}

export const load = () => tx("readonly", s => s.get(KEY));
export const save = state => tx("readwrite", s => s.put(state, KEY));

// Ask the browser not to evict our data. Installed home-screen apps on iOS are already exempt.
export async function persist() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}
export async function persisted() {
  try { return navigator.storage?.persisted ? await navigator.storage.persisted() : false; } catch { return false; }
}

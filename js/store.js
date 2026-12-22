// Speicher: alles liegt lokal in IndexedDB auf dem Gerät.
const KINDS = ['songs', 'folders', 'sets', 'kv'];
let db;
const mem = { songs: new Map(), folders: new Map(), sets: new Map() };
const listeners = new Set();

export const DEFAULTS = {
  german: false, theme: 'auto', color: 'red', mode: 'page', cols: 'auto', size: 'fit', repeats: 'full',
  numbers: false, simple: false, diagrams: false, left: false, lastBackup: 0, dirty: 0, seeded: false,
};
export const settings = { ...DEFAULTS };

const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function open() {
  const o = indexedDB.open('chords', 1);
  o.onupgradeneeded = () => KINDS.forEach(k => o.result.createObjectStore(k, { keyPath: 'id' }));
  db = await req(o);
  db.onversionchange = () => db.close();
  for (const k of ['songs', 'folders', 'sets']) {
    for (const x of await req(db.transaction(k).objectStore(k).getAll())) mem[k].set(x.id, x);
  }
  const s = await req(db.transaction('kv').objectStore('kv').get('settings'));
  Object.assign(settings, s?.value || {});
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

export const all = kind => [...mem[kind].values()];
export const get = (kind, id) => mem[kind].get(id);

function write(kind, fn) {
  return new Promise((ok, no) => {
    const t = db.transaction(kind, 'readwrite');
    fn(t.objectStore(kind));
    t.oncomplete = ok;
    t.onerror = t.onabort = () => no(t.error);
  });
}

function changed() {
  settings.dirty++;
  saveSettings();
  listeners.forEach(f => f());
}
export const onChange = f => { listeners.add(f); return () => listeners.delete(f); };

export let onError = () => {};
export const setErrorHandler = f => (onError = f);

export async function put(kind, obj, { touch = true } = {}) {
  if (!obj.id) obj.id = uid();
  if (!obj.created) obj.created = Date.now();
  if (touch) obj.updated = Date.now();
  mem[kind].set(obj.id, obj);
  try { await write(kind, s => s.put(obj)); } catch (e) { onError(e); }
  changed();
  return obj;
}

export async function putMany(kind, list) {
  for (const o of list) mem[kind].set(o.id, o);
  try { await write(kind, s => list.forEach(o => s.put(o))); } catch (e) { onError(e); }
  changed();
}

export async function remove(kind, id) {
  mem[kind].delete(id);
  try { await write(kind, s => s.delete(id)); } catch (e) { onError(e); }
  changed();
}

export async function saveSettings(patch) {
  if (patch) Object.assign(settings, patch);
  try { await write('kv', s => s.put({ id: 'settings', value: { ...settings } })); } catch (e) { onError(e); }
}

// ---------- Sicherung ----------

export function backup(only) {
  const songs = only?.songs || all('songs'), sets = only?.sets || all('sets');
  return JSON.stringify({ app: 'chords', version: 1, date: new Date().toISOString(), folders: only ? [] : all('folders'), songs, sets }, null, 1);
}

const str = (v, d = '') => (typeof v === 'string' ? v : d);

/** Liest eine Sicherung ein. Neuere Fassungen auf dem Gerät bleiben erhalten. */
export async function restore(json) {
  const data = JSON.parse(json);
  if (data?.app !== 'chords' || !Array.isArray(data.songs)) throw new Error('Das ist keine Sicherung dieser App.');
  const n = { songs: 0, sets: 0, folders: 0 };
  for (const kind of ['folders', 'songs', 'sets']) {
    const list = (Array.isArray(data[kind]) ? data[kind] : []).filter(x => x && typeof x.id === 'string');
    const fresh = list.filter(x => {
      if (kind === 'songs') { if (typeof x.text !== 'string') return false; x.title = str(x.title, 'Ohne Titel'); x.artist = str(x.artist); }
      else x.name = str(x.name, 'Ohne Namen');
      if (kind === 'sets' && !Array.isArray(x.items)) x.items = [];
      const old = mem[kind].get(x.id);
      return !old || (x.updated || 0) > (old.updated || 0);
    });
    n[kind] = fresh.length;
    if (fresh.length) await putMany(kind, fresh);
  }
  return n;
}

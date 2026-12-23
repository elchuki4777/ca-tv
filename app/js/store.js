/** Lo que se guarda en el celular: las listas en IndexedDB; cuenta, favoritos y avances en localStorage. */
let db;
const open = () => (db ||= new Promise((ok, no) => {
  const r = indexedDB.open('huskytv', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { db = null; no(r.error); };
}));
const run = async (mode, fn) => {
  const d = await open();
  return new Promise((ok, no) => {
    const r = fn(d.transaction('kv', mode).objectStore('kv'));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
};
// Sin espacio o en modo privado la app sigue: solo vuelve a pedir las listas
export const load = (key) => run('readonly', (s) => s.get(key)).catch(() => undefined);
export const save = (key, data) => run('readwrite', (s) => s.put({ at: Date.now(), data }, key)).catch(() => {});
export const wipe = () => run('readwrite', (s) => s.clear()).catch(() => {});

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio */ } };

export const getSession = () => read('session', null);
export const setSession = (s) => (s ? write('session', s) : localStorage.removeItem('session'));

export const favs = () => read('favs', []);
export function toggleFav(id) {
  const l = favs(), on = !l.includes(id);
  write('favs', on ? [id, ...l] : l.filter((x) => x !== id));
  return on;
}
export const recents = () => read('recents', []);
export const addRecent = (id) => write('recents', [id, ...recents().filter((x) => x !== id)].slice(0, 12));

// Películas y series empezadas, y en qué segundo se quedó cada una
const same = (a, b) => a.kind === b.kind && a.id === b.id;
export const watching = (kind) => read('watching', []).filter((w) => !kind || w.t.kind === kind);
export const lastEpisode = (title) => read('watching', []).find((w) => same(w.t, title))?.ep || '';
export const progress = (key) => read('pos', {})[key] || { s: 0, pct: 0, done: false };
const setProgress = (key, v) => { const p = read('pos', {}); p[key] = v; write('pos', p); };
const put = (title, ep) => write('watching', [{ t: title, ep }, ...read('watching', []).filter((w) => !same(w.t, title))].slice(0, 20));

export function saveProgress(title, key, ep, at, total) {
  // Faltando 2 minutos (los créditos) ya cuenta como vista
  if (total > 0 && at > total - Math.min(120, total / 10)) return finish(title, key, ep, false);
  if (at < 15) return;
  setProgress(key, { s: Math.floor(at), pct: total > 0 ? Math.round((at * 100) / total) : 0, done: false });
  put(title, ep);
}
export function finish(title, key, ep, last) {
  setProgress(key, { s: 0, pct: 100, done: true });
  if (last || title.kind === 'movie') write('watching', read('watching', []).filter((w) => !same(w.t, title)));
  else put(title, ep);
}

/** Idioma que se escogió para una película o serie. */
export const voice = (id) => read('voices', {})[id] || '';
export const setVoice = (id, key) => { const { [id]: _, ...rest } = read('voices', {}); write('voices', Object.fromEntries([...Object.entries(rest).slice(-200), [id, key]])); };

// Ajustes de este celular: la calidad que se prefiere (vacío: automática) y si la imagen llena la pantalla
export const quality = () => read('quality', '');
export const setQuality = (v) => write('quality', v);
export const fit = () => read('fit', '');
export const setFit = (v) => write('fit', v);

// Multivista: los últimos canales que se vieron juntos, y si van todos del mismo tamaño
export const multi = () => read('multi', []);
export const setMulti = (ids) => write('multi', ids);
export const multiEven = () => read('multiEven', false);
export const setMultiEven = (v) => write('multiEven', v);
/** Un aviso que solo hace falta ver la primera vez. */
export function first(name) { const l = read('seen', []); if (l.includes(name)) return false; write('seen', [...l, name]); return true; }

export async function clearAll() {
  for (const k of ['session', 'favs', 'recents', 'watching', 'pos', 'voices', 'multi']) localStorage.removeItem(k);
  await wipe();
}

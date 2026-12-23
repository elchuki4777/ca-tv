import { SERVERS } from './config.js';
import { t, lang, locale } from './i18n.js';
import { countryOf, englishFirst, englishCats } from './classify.js';
import * as store from './store.js';
import { join, pack } from './group.js';

/** Error con un mensaje listo para mostrar. [code]: wrong, account, down u offline. */
export class AppError extends Error { constructor(code, message) { super(message); this.code = code; } }

let session = store.getSession(); // { user, pass, server, account }
export const current = () => session;
const enc = encodeURIComponent;

async function request(server, query, ms = 30000, read = (r) => r.json()) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(server + query, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (r.status === 401) throw new AppError('wrong', t('e_wrong'));
    if (!r.ok) throw new AppError('down', t('e_down'));
    return await read(r);
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw navigator.onLine === false ? new AppError('offline', t('e_offline')) : new AppError('down', t('e_down'));
  } finally { clearTimeout(timer); }
}
const path = (s, action = '') => `/player_api.php?username=${enc(s.user)}&password=${enc(s.pass)}${action && `&action=${action}`}`;

/** Pide un dato con la cuenta. Si la dirección no responde prueba las otras y se queda con la que sirva. */
async function call(action, { ms, read, file } = {}) {
  let error;
  for (const server of [session.server, ...SERVERS.filter((x) => x !== session.server)]) {
    try {
      const data = await request(server, file ? file(session) : path(session, action), ms, read);
      if (server !== session.server) { session = { ...session, server }; store.setSession(session); }
      return data;
    } catch (e) { error = e; if (e.code !== 'down') throw e; }
  }
  throw error;
}

function check(data) {
  const u = data?.user_info;
  if (!u) throw new AppError('down', t('e_down'));
  if (Number(u.auth) !== 1) throw new AppError('wrong', t('e_wrong'));
  const exp = Number(u.exp_date) * 1000 || 0, status = String(u.status || 'Active').toLowerCase();
  if (status === 'expired' || (exp && exp < Date.now())) throw new AppError('account', exp ? t('e_expired_on', date(exp)) : t('e_expired'));
  if (status !== 'active') throw new AppError('account', t('e_blocked'));
  return { exp, max: String(u.max_connections || ''), formats: u.allowed_output_formats || [] };
}
export const date = (ms) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

export async function signIn(user, pass) {
  let error;
  for (const server of SERVERS) {
    try {
      const account = check(await request(server, path({ user, pass }), 12000));
      if (session?.user !== user) await store.clearAll();
      session = { user, pass, server, account };
      store.setSession(session);
      forget();
      return session;
    } catch (e) { error = e; if (e.code !== 'down') throw e; }
  }
  throw error;
}

/** Revisa la cuenta al abrir la app. Lanza el error si venció o cambió la contraseña. */
export async function recheck() {
  const account = check(await call('', { ms: 12000 }));
  session = { ...session, account };
  store.setSession(session);
}
/** La cuenta venció o cambió: vuelve a pedir la contraseña sin borrar favoritos ni avances. */
export function lock(message) { session = { ...session, pass: '', locked: message }; store.setSession(session); forget(); }
export async function signOut() { session = null; forget(); await store.clearAll(); }

// ---------- Listas ----------

const memory = new Map(), pending = new Map(), joined = new Map();
export const forget = () => { memory.clear(); pending.clear(); joined.clear(); };
export async function refreshAll() { forget(); await store.wipe(); }

/** Memoria, luego lo guardado en el celular si es reciente, y al final el servidor. [fits]: si lo guardado sirve todavía. */
function list(key, hours, fetcher, fits = () => true) {
  if (memory.has(key)) return Promise.resolve(memory.get(key));
  if (!pending.has(key)) {
    const who = session.user;
    const job = (async () => {
      let saved = await store.load(`${who}|${key}`);
      if (saved && !fits(saved.data)) saved = null; // lo guardó una versión anterior de la app
      let data = saved && Date.now() - saved.at < hours * 3600e3 ? saved.data : null;
      if (!data) {
        try { data = await fetcher(); } catch (e) { if (!saved || e.code === 'wrong' || e.code === 'account') throw e; data = saved.data; } // sin internet sirve lo guardado
        if (data.length && session?.user === who) store.save(`${who}|${key}`, data);
      }
      memory.set(key, data);
      return data;
    })();
    pending.set(key, job);
    job.catch(() => {}).finally(() => pending.delete(key));
  }
  return pending.get(key);
}

const text = (v) => { if (Array.isArray(v)) v = v[0]; return v == null || typeof v === 'object' ? '' : String(v).trim().replace(/^null$/, ''); };
const first = (o, ...names) => { for (const n of names) { const s = text(o?.[n]); if (s) return s; } return ''; };
const array = (d) => (Array.isArray(d) ? d : d && typeof d === 'object' ? Object.values(d) : []);
// En una página segura el navegador no carga imágenes http: se piden por https y, si no hay, sale el dibujo
const image = (u) => (/^https?:\/\//i.test(u) ? (location.protocol === 'https:' ? u.replace(/^http:/i, 'https:') : u) : '');

/** Canales: id, n (nombre), l (logo), c (categoría), e (guía) y p (país). */
export async function channels() {
  const all = await list('live', 6, async () => {
    const make = (id, n, l, c, e) => ({ id: String(id), n: n || `Canal ${id}`, l: image(l), c, e, p: countryOf(e, c, n) });
    let out = [];
    try {
      const [cats, data] = await Promise.all([call('get_live_categories').catch(() => []), call('get_live_streams', { ms: 60000 })]);
      const names = new Map(array(cats).map((c) => [text(c.category_id), text(c.category_name)]));
      out = array(data).filter((c) => c?.stream_id).map((c) => make(c.stream_id, text(c.name), text(c.stream_icon), names.get(text(c.category_id)) || 'Sin categoría', text(c.epg_channel_id)));
    } catch (e) { if (e.code !== 'down') throw e; }
    return out.length ? out : playlist(make);
  });
  return lang === 'en' ? (memory.get('live:en') || (memory.set('live:en', englishFirst(all)), memory.get('live:en'))) : all;
}

/** Hay servidores que no dan la lista por la API: los mismos canales, leyendo la lista de la cuenta línea por línea. */
async function playlist(make) {
  const out = [];
  let info = '', skipped = 0, rest = '';
  const line = (s) => {
    s = s.trim();
    if (s.startsWith('#EXTINF')) { info = s; return true; }
    if (!s || s[0] === '#' || !info) return true;
    if (/\/(movie|series)\/|\.(mp4|mkv|avi|mov|m4v)(\?|$)/i.test(s)) skipped++;
    else {
      skipped = 0;
      const at = (k) => (new RegExp(`${k}="([^"]*)"`).exec(info) || [, ''])[1].trim();
      const id = (/\/(\d+)(?:\.\w+)?(?:\?.*)?$/.exec(s) || [])[1];
      if (id) out.push(make(id, info.slice(info.lastIndexOf('",') + 2).trim() || at('tvg-name'), at('tvg-logo'), at('group-title') || 'Sin categoría', at('tvg-id')));
    }
    info = '';
    return !(skipped > 8000 && out.length); // los canales van primero: ya solo quedan películas
  };
  await call('', {
    ms: 90000, file: (s) => `/get.php?username=${enc(s.user)}&password=${enc(s.pass)}&type=m3u_plus&output=ts`,
    read: async (r) => {
      const reader = r.body.getReader(), dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        const parts = (rest + (value ? dec.decode(value, { stream: true }) : '')).split('\n');
        rest = done ? '' : parts.pop();
        if (!parts.every(line) || done) { if (!done) reader.cancel(); return; }
      }
    },
  });
  return out;
}

export const liveUrl = (id) => `${session.server}/live/${enc(session.user)}/${enc(session.pass)}/${id}.m3u8`;
export const vodUrl = (kind, id, ext) => `${session.server}/${kind === 'movie' ? 'movie' : 'series'}/${enc(session.user)}/${enc(session.pass)}/${id}.${ext || 'mp4'}`;

/** Lo que pasa ahora y después en un canal. */
export async function guide(id) {
  const d = await call(`get_short_epg&stream_id=${enc(id)}&limit=6`, { ms: 12000 });
  const plain = (b) => { try { return new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))).trim(); } catch { return b || ''; } };
  return array(d?.epg_listings).map((p) => ({ title: plain(p.title), text: plain(p.description), from: Number(p.start_timestamp) * 1000, to: Number(p.stop_timestamp) * 1000 }))
    .filter((p) => p.title && p.to > Date.now()).sort((a, b) => a.from - b.from);
}

export async function vodCategories(kind) {
  const cats = await list(`cats:${kind}`, 24, async () => array(await call(kind === 'movie' ? 'get_vod_categories' : 'get_series_categories')).map((c) => ({ id: text(c.category_id), name: text(c.category_name) || 'Sin categoría' })));
  return lang === 'en' ? englishCats(cats) : cats;
}

const year = (d, name) => (/\b(19|20)\d{2}\b/.exec(d) || [])[0] || (/\(((?:19|20)\d{2})\)/.exec(name) || [])[1] || '';
const title = (kind, o) => {
  const name = first(o, 'name', 'title');
  return {
    kind, id: first(o, 'stream_id', 'series_id'), name: name || t('untitled'), poster: image(first(o, 'stream_icon', 'cover')), year: year(first(o, 'releaseDate', 'release_date', 'releasedate', 'year'), name),
    score: Number(first(o, 'rating')) || 0, ext: first(o, 'container_extension') || 'mp4', genre: first(o, 'genre'), cat: first(o, 'category_id'),
    ...(Number(first(o, 'tmdb', 'tmdb_id')) > 0 && { tmdb: first(o, 'tmdb', 'tmdb_id') }), // con este número el título en inglés sale exacto
  };
};

/** Lo que manda el servidor de una categoría, tal cual; [category] vacío = todo el catálogo. */
function rows(kind, category) {
  const action = (kind === 'movie' ? 'get_vod_streams' : 'get_series') + (category ? `&category_id=${enc(category)}` : '');
  return list(`list:${kind}:${category}`, 6, async () => array(await call(action, { ms: 60000 }))
    .filter((o) => !category || !text(o.category_id) || text(o.category_id) === category) // hay servidores que mandan todo
    .map((o) => title(kind, o)).filter((x) => x.id).slice(0, 60000), (l) => !l.length || 'cat' in l[0]);
}

/**
 * Películas o series de una categoría, sin repetidas: cada una trae sus copias en [copies]. [category] vacío = todo el
 * catálogo. Cuando ya se tiene todo, de ahí se toman las copias que están en otras categorías.
 */
export async function titles(kind, category) {
  const [list, cats] = await Promise.all([rows(kind, category), vodCategories(kind).catch(() => [])]);
  const key = `${kind}:${category}`, all = category ? joined.get(`${kind}:`) : null, old = joined.get(key);
  if (old?.from === list && old.all === all) return old.list;
  const names = new Map(cats.map((c) => [c.id, c.name])), known = all ? list.map((x) => all.by.get(x.id)).filter(Boolean) : [];
  const out = { from: list, all, list: [...new Set(known), ...join(kind, all ? list.filter((x) => !all.by.has(x.id)) : list, names).map((l) => pack(l, names))] };
  if (!category) out.by = new Map(out.list.flatMap((x) => x.copies.map((c) => [c.id, x])));
  joined.set(key, out);
  return out.list;
}
/** La película con todas sus copias, si ya se tiene el catálogo completo. */
export const familyNow = (kind, id) => joined.get(`${kind}:`)?.by.get(id) || null;
export const family = (kind, id) => titles(kind, '').then(() => familyNow(kind, id));

const duration = (d) => {
  const p = d.split(':').map(Number);
  if (p.length !== 3 || p.some(isNaN)) return d;
  return p[0] ? `${p[0]} h${p[1] ? ` ${p[1]} min` : ''}` : p[1] ? `${p[1]} min` : '';
};

/** Los episodios de una serie, en orden. */
function episodesOf(root, series, copy) {
  const eps = [], node = root?.episodes || {};
  const seasons = Array.isArray(node) ? node.map((l, k) => [k + 1, l]) : Object.entries(node);
  for (const [k, l] of seasons) array(l).forEach((e, n) => {
    const id = first(e, 'id');
    if (!id) return;
    const number = Number(first(e, 'episode_num')) || n + 1, ext = first(e, 'container_extension') || 'mp4', raw = first(e, 'title');
    eps.push({ id, season: Number(first(e, 'season')) || Number(k) || 1, number, name: episodeName(series, raw, number), ext, image: image(first(e.info, 'movie_image', 'cover_big')), duration: duration(first(e.info, 'duration')), copies: [{ id, ext, hint: copy?.hint || '', low: copy?.low || 0 }] });
  });
  return eps;
}

/**
 * Ficha completa; en las series, con sus episodios. [known]: el título con sus copias. Si la serie está dos veces (con
 * otro nombre o en otro idioma) sus episodios se juntan: cada uno queda con todas sus copias.
 */
export async function details(kind, id, known) {
  const ask = (n) => call(kind === 'movie' ? `get_vod_info&vod_id=${enc(n)}` : `get_series_info&series_id=${enc(n)}`);
  const copies = known?.copies || [], others = copies.filter((c) => c.id !== id).slice(0, 4);
  const [root, ...more] = await Promise.all([ask(id), ...(kind === 'series' ? others.map((c) => ask(c.id).catch(() => null)) : [])]);
  let i = root?.info && !Array.isArray(root.info) ? root.info : {};
  // Hay copias que vienen sin descripción: se toma la de otra
  if (kind === 'movie' && !first(i, 'plot', 'description') && others.length) { const o = (await ask(others[0].id).catch(() => null))?.info; if (o && !Array.isArray(o)) i = { ...o, ...Object.fromEntries(Object.entries(i).filter(([, v]) => text(v))) }; }
  const base = known || title(kind, { ...i, ...root?.movie_data, stream_id: id }), mins = Number(first(i, 'episode_run_time'));
  const tt = {
    ...base, poster: base.poster || image(first(i, 'movie_image', 'cover_big', 'cover')), year: base.year || year(first(i, 'releasedate', 'release_date', 'releaseDate'), base.name),
    score: base.score || Number(first(i, 'rating')) || 0, ext: first(root?.movie_data, 'container_extension') || base.ext, genre: first(i, 'genre') || base.genre,
    original: first(i, 'o_name', 'original_name'), ...(Number(first(i, 'tmdb_id', 'tmdb')) > 0 && { tmdb: first(i, 'tmdb_id', 'tmdb') }),
  };
  const eps = new Map();
  [root, ...more].forEach((r, n) => {
    for (const e of episodesOf(r, base.name, copies.find((c) => c.id === (n ? others[n - 1].id : id)))) {
      const k = `${e.season}/${e.number}`, old = eps.get(k);
      if (!old) eps.set(k, e); else if (n) { old.copies.push(...e.copies); old.image ||= e.image; old.duration ||= e.duration; } else eps.set(`${k}/${e.id}`, e); // la misma lista puede traer dos con el mismo número
    }
  });
  return {
    title: tt, plot: first(i, 'plot', 'description'), backdrop: image(first(i, 'backdrop_path')) || tt.poster, duration: duration(first(i, 'duration')) || (mins ? `${mins} min` : ''),
    age: first(i, 'mpaa_rating', 'age'), cast: first(i, 'cast', 'actors'), director: first(i, 'director'), episodes: [...eps.values()].sort((a, b) => a.season - b.season || a.number - b.number),
  };
}

/** "Serie - S01E03 - El robo" y "Serie_S01E03_El robo" -> "El robo". Si no trae nombre propio: "Episodio 3". */
function episodeName(series, raw, number) {
  let s = raw.replace(/_+/g, ' ');
  const code = /(?<![a-z0-9])[ST]\d{1,3}\s*[·.x-]?\s*E\d{1,4}(?!\d)/i.exec(s);
  if (code) s = s.slice(code.index + code[0].length);
  if (s.toLowerCase().startsWith(series.toLowerCase())) s = s.slice(series.length);
  s = s.replace(/^[\s\-–:.|]+|[\s\-–:.|]+$/g, '');
  return !s || /^\d+$/.test(s) || /^(episodio|cap[ií]tulo|cap\.?)\s*\d{1,4}$/i.test(s) ? t('episode', number) : s;
}

/** Con la app en inglés: título, portada, descripción y buscador en inglés. El servidor solo los manda en español,
    así que se piden a TMDB (themoviedb.org). Sin clave, o si TMDB no contesta, queda lo del servidor. */
import { lang } from './i18n.js';
import { fold } from './classify.js';
import { clean, norm, flat } from './names.js';
import * as store from './store.js';

// La clave va en un archivo aparte: la app de la tele lee el mismo, y se puede cambiar sin tocar las apps
let api = 'https://api.themoviedb.org/3', img = 'https://image.tmdb.org/t/p/', key = '', bad = false, quiet = 0;
let found = {}; // "movie|que paso ayer|2009" -> { i: id, t: título, p: portada, y: año }, o { no: fecha } si no está
let setup = null;
const ready = () => (setup ||= Promise.all([fetch('titulos.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null), store.load('en')]).then(([c, saved]) => {
  found = { ...saved?.data, ...found };
  if (c?.key) { key = c.key; api = c.api || api; img = c.img || img; } else if (!c) setup = null; // sin internet se vuelve a intentar
  loaded = true;
}));
let loaded = false;
export const active = () => lang === 'en' && !bad && (!loaded || !!key);
export const credited = () => active() && !!key;
if (lang === 'en') ready();

// ---------- Nombres ----------
/** Cómo se llama un resultado de TMDB; "It (Eso)" cuenta por los dos nombres. */
const called = (...titles) => titles.filter(Boolean).flatMap((x) => [norm(x), ...[...x.matchAll(/\(([^()]{2,})\)/g)].map((m) => norm(m[1]))]);

// "Romance en Verona (Love in the Villa) (2022)": hay nombres que ya traen el título original
const NOT_A_TITLE = /latino|castellano|español|subtitul|\bsub\b|\bdual\b|\bcam\b|\bts\b|\bhd\b|\b4k\b|\b3d\b|imax|fps|remaster|versi[oó]n|extendida|director|parte|temporada|audio|en vivo|especial|^[^\p{L}]*$/iu;
const inside = (name) => { const m = /^.+?\s\(([^()]{2,})\)(\s*\((?:19|20)\d{2}\).*)$/.exec(name); return m && !NOT_A_TITLE.test(m[1]) ? [m[1].trim(), m[2]] : null; };
const withYear = (title, x, y = x.year) => title + (/\((19|20)\d{2}\)/.test(x.name) && y ? ` (${y})` : '');
/** Sin TMDB: el título original, si el servidor lo manda. */
const own = (x) => (x.original && /[a-z]/i.test(x.original) ? withYear(x.original, x) : inside(x.name)?.join('') || x.name);

const keys = new WeakMap();
const keyOf = (x) => { if (!keys.has(x)) keys.set(x, x.tmdb ? `${x.kind}|#${x.tmdb}` : `${x.kind}|${flat(norm(x.name))}|${x.year}`); return keys.get(x); };
const get = (x) => { const e = found[keyOf(x)]; return e?.no && Date.now() - e.no > 7 * 864e5 ? null : e; };
let timer = 0;
const put = (x, e) => { found[keyOf(x)] = e || { no: Date.now() }; clearTimeout(timer); timer = setTimeout(() => store.save('en', found), 1500); };

/** El título como se muestra en inglés; [src] es el del servidor. */
const dress = (x, e) => (e?.t ? { ...x, name: withYear(e.t, x, x.year || e.y), poster: e.p ? `${img}w342${e.p}` : x.poster, tm: e.i, src: x } : { ...x, name: own(x), src: x });
/** Lo que ya se sabe, o null si primero hay que preguntar. En español, el título tal cual. */
export const view = (x) => (lang !== 'en' ? x : !active() || get(x) || Date.now() < quiet ? dress(x, get(x)) : null);

// ---------- TMDB ----------
let running = 0, fails = 0, rest = 20000; // si falla varias veces seguidas se deja descansar, cada vez más
const line = [];
/** De a 8 pedidos y unos 35 por segundo: TMDB corta a quien pregunta más. Lo último que se pidió va primero: es lo que está en pantalla. */
const turn = () => new Promise((go) => { line.push(go); next(); });
let slot = 0, booked = 0;
const next = () => {
  while (running < 8 && line.length > booked) {
    running++; booked++;
    const wait = Math.max(0, slot - Date.now());
    slot = Date.now() + wait + 28;
    setTimeout(() => { booked--; line.pop()(); }, wait);
  }
};

async function ask(path, params) {
  await turn();
  const stop = new AbortController(), timeout = setTimeout(() => stop.abort(), 8000);
  try {
    const go = () => fetch(`${api}${path}?${new URLSearchParams({ ...params, api_key: key })}`, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    let r = await go().catch(() => null);
    if (!r || r.status === 429 || r.status > 499) { await new Promise((ok) => setTimeout(ok, r?.status === 429 ? 1500 : 300)); r = await go(); }
    if (r.status === 404) return null;
    if (r.status === 401) bad = true;
    if (!r.ok) throw new Error(`TMDB ${r.status}`);
    const out = await r.json();
    fails = 0; rest = 20000;
    return out;
  } catch (e) { if (++fails > 3) { fails = 0; quiet = Date.now() + rest; rest = Math.min(rest * 3, 600000); } throw e; } finally { clearTimeout(timeout); running--; next(); }
}
const type = (kind) => (kind === 'movie' ? 'movie' : 'tv');
const entry = (r) => ({ i: r.id, t: r.title || r.name || '', o: r.original_title || r.original_name || '', p: r.poster_path || '', y: (r.release_date || r.first_air_date || '').slice(0, 4), v: r.vote_count || 0 });
const query = async (kind, name, year, language, page = 1) => ((await ask(`/search/${type(kind)}`, { query: name, language, page, ...(year && { [kind === 'movie' ? 'year' : 'first_air_date_year']: year }) }))?.results || []).map(entry);
const slim = ({ i, t, p, y }) => ({ i, t, p, y });
const near = (a, b) => !a || !b || Math.abs(a - b) <= 1;

/** Busca un título del servidor en TMDB y comprueba que sea el mismo: por su nombre en español y su año. */
async function identify(x) {
  if (x.tmdb) { const r = await ask(`/${type(x.kind)}/${x.tmdb}`, { language: 'en-US' }); if (r) return entry(r); }
  const mine = norm(x.name), names = new Set([mine, norm(inside(x.name)?.[0] || x.name)].map(flat)), words = mine.split(' ');
  const all = (a, b) => a.every((w) => b.includes(w));
  // 3: se llama igual. 2: uno de los nombres contiene al otro. 1: solo coinciden las palabras que encontró TMDB
  const rank = (titles, year) => (titles.some((n) => names.has(flat(n))) ? 3 : titles.some((n) => all(words, n.split(' ')) || (year && all(n.split(' '), words))) ? 2 : 1);
  const name = clean(x.name), short = name.replace(/[\s,:–-]+(parte\s+)?(\d{1,2}|[ivx]+)$/i, ''), single = name.replace(/(\p{L}{3})s(?!\p{L})/gu, '$1');
  let best = null;
  for (const [text, year] of [x.year && [name, x.year], [name, ''], short && short !== name && [short, x.year], x.year && single !== name && [single, x.year]].filter(Boolean)) {
    const list = (await query(x.kind, text, year, 'en-US')).filter((r) => year || near(r.y, x.year));
    if (!list.length) continue;
    const known = new Map(list.map((r) => [r.i, called(r.t, r.o)]));
    for (const l of ['es-MX', 'es-ES']) if (!list.some((r) => r.v >= 100 && rank(known.get(r.i), year) === 3)) for (const r of await query(x.kind, text, year, l)) known.get(r.i)?.push(...called(r.t));
    list.forEach((r, i) => {
      const n = rank(known.get(r.i), year), score = n + Math.min(1.2, r.v / 500);
      if (n === 1 && (i || !year || (text !== name && text !== single))) return;
      if (n === 2 && !year && (x.year || r.v < 100)) return;
      if (!best || score > best.score) best = { score, r };
    });
    if (best?.score >= 3) break;
  }
  return best?.r;
}

const asking = new Map();
const within = (job, ms) => Promise.race([job, new Promise((ok) => setTimeout(ok, ms))]); // la app no espera a TMDB más que esto
/** El título en inglés, preguntando si hace falta. Nunca falla: si no se pudo, queda el del servidor. */
export async function want(x) {
  const now = view(x);
  if (now) return now;
  await ready();
  if (view(x)) return view(x);
  const k = keyOf(x);
  if (!asking.has(k)) asking.set(k, identify(x).then((e) => put(x, e && slim(e))).catch(() => {}).finally(() => asking.delete(k)));
  await within(asking.get(k), 3500);
  return dress(x, get(x));
}
/** Con internet lento la respuesta puede llegar cuando ya se mostró el título en español: entonces se cambia. */
export const late = (x) => asking.get(keyOf(x))?.then(() => dress(x, get(x)));

/** Ficha en inglés: título, portada y descripción. */
export async function details(d) {
  if (lang !== 'en') return d;
  const x = d.title, title = await want(x);
  let plot = '';
  if (title.tm && active()) try { plot = (await within(ask(`/${type(x.kind)}/${title.tm}`, { language: 'en-US' }), 3000))?.overview || ''; } catch { /* queda la del servidor */ }
  return { ...d, title, plot: plot || d.plot, backdrop: d.backdrop === x.poster ? title.poster : d.backdrop };
}

/** Nombres en inglés de los episodios de una temporada: número -> nombre. */
export async function episodes(title, season) {
  if (!title.tm || !active()) return null;
  try { return new Map(((await ask(`/tv/${title.tm}/season/${season}`, { language: 'en-US' }))?.episodes || []).filter((e) => e.name).map((e) => [e.episode_number, e.name])); } catch { return null; }
}

// ---------- Buscar ----------
const indexes = new WeakMap();
const stems = (n) => n.split(' ').map((w) => (w.length > 4 ? w.replace(/s$/, '') : w)); // "rápidos" y "rápido"
const push = (map, key, x) => { const l = map.get(key); if (l) l.push(x); else map.set(key, [x]); };
/** El catálogo por nombre, por número de TMDB y por palabra. Se arma la primera vez que se busca. */
function indexOf(all) {
  if (!indexes.has(all)) {
    const index = { names: new Map(), ids: new Map(), words: new Map(), norms: new Map() };
    for (const x of all) {
      const n = norm(x.name);
      index.norms.set(x, n);
      for (const name of new Set([n, ...(x.also || []).map(norm)].map(flat))) push(index.names, name, x);
      if (x.tmdb) push(index.ids, String(x.tmdb), x);
      for (const w of new Set(stems(n))) if (w.length > 3) push(index.words, w, x);
    }
    indexes.set(all, index);
  }
  return indexes.get(all);
}

const LATIN = new Set(['MX', 'ES', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'UY', 'PY', 'BO', 'CR', 'PA', 'GT', 'HN', 'SV', 'NI', 'DO', 'CU', 'PR', 'US']);
const aliases = new Map();
/** Todos los nombres que tiene un título en México, España y Latinoamérica. */
function alias(kind, r) {
  const k = kind + r.i;
  if (!aliases.has(k)) aliases.set(k, ask(`/${type(kind)}/${r.i}`, { language: 'es-MX', append_to_response: 'alternative_titles' })
    .then((d) => called(d?.title || d?.name, ...(d?.alternative_titles?.titles || d?.alternative_titles?.results || []).filter((o) => LATIN.has(o.iso_3166_1)).map((o) => o.title)))
    .catch(() => { aliases.delete(k); return []; }));
  return aliases.get(k);
}

/** Los dos títulos del servidor que más se parecen: al menos la mitad de las palabras y casi el mismo año. */
function similar(index, names, year) {
  const scores = new Map();
  for (const n of names) {
    const set = new Set(stems(n));
    for (const w of set) for (const x of index.words.get(w) || []) {
      if (x.year && year && Math.abs(x.year - year) > 2) continue;
      const mine = stems(index.norms.get(x)), score = mine.filter((v) => set.has(v)).length / mine.length;
      if (score >= 0.5 && score > (scores.get(x) || 0)) scores.set(x, score);
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([x]) => x);
}

/** Dos títulos que en inglés resultaron ser el mismo. Si su año o su calificación no cuadran, TMDB confundió uno de los dos. */
const same = (a, b) => a.tm === b.tm && (!a.year || !b.year || near(a.year, b.year)) && (!(a.score > 0) || !(b.score > 0) || Math.abs(a.score - b.score) <= 0.35);
/** Otros títulos del catálogo que son esta misma película con otro nombre. */
export function twins(x, all) {
  const e = active() && get(x);
  if (!e?.i) return [];
  const { names } = indexOf(all), mine = dress(x, e), out = new Set();
  for (const [k, v] of Object.entries(found)) {
    const [kind, name, year] = k.split('|');
    if (v.i === e.i && kind === x.kind) for (const y of names.get(name) || []) if (y.id !== x.id && (year == null || y.year === year) && same(mine, dress(y, v))) out.add(y);
  }
  return [...out];
}

let searches = 0;
/** Busca por el título en inglés: "the hangover" encuentra "¿Qué pasó ayer?", y "que paso ayer" ya no.
    [show] recibe lo primero que se encontró, mientras se revisa lo demás. */
export async function search(kind, text, all, show) {
  const mine = ++searches;
  await ready();
  const joined = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ''), q = fold(text), words = q.split(/\s+/);
  const fits = (name) => { const f = fold(name), j = joined(f); return words.every((w) => f.includes(w) || (joined(w) && j.includes(joined(w)))); }; // "spiderman" también es "Spider-Man"
  const hits = new Map(), add = (x) => hits.has(x) || hits.set(x, dress(x, get(x)));
  const sorted = () => {
    const out = [];
    for (const x of [...hits.values()].sort((a, b) => fold(b.name).startsWith(q) - fold(a.name).startsWith(q))) if (!x.tm || !out.some((y) => same(x, y))) out.push(x);
    return out;
  };
  const left = [], taken = [], maybe = [];
  let index = null, take = null, more = false;
  if (active()) try {
    index = indexOf(all);
    take = (r, names) => {
      const same = index.ids.get(String(r.i)) || [...new Set(names.map(flat))].flatMap((n) => index.names.get(n) || []).filter((x) => near(x.year, r.y));
      for (const x of same) { if (!get(x)?.t) put(x, slim(r)); if (get(x).i === r.i) add(x); }
      return same.length;
    };
    const [en, ...es] = await Promise.all(['en-US', 'es-MX', 'es-ES'].map((l) => query(kind, text, '', l)));
    more = en.length === 20;
    for (const r of en.filter((o) => fits(o.t))) (take(r, called(r.t, r.o, ...es.map((l) => l.find((o) => o.i === r.i)?.t))) ? taken : left).push(r);
  } catch { /* sin TMDB: por el nombre que se muestra */ }
  for (const x of all) {
    const e = active() && get(x);
    if (e || !active()) { if (fits(dress(x, e).name)) add(x); } else if (fits(x.name)) maybe.push([` ${norm(x.name)} `.includes(` ${q} `), x]);
  }
  if (hits.size && mine === searches) show?.(sorted());
  const check = async (x, ok) => { if (mine === searches && !hits.has(x)) { await want(x); if (get(x) ? ok(x) : !active() || Date.now() < quiet) add(x); } };
  const others = async () => {
    // Con una palabra corta, las más famosas pueden venir después: "fast" da "The Fast and the Furious" en la página 3
    const pages = more && mine === searches ? await Promise.all([2, 3, 4, 5].map((p) => query(kind, text, '', 'en-US', p).catch(() => []))) : [];
    for (const r of pages.flat().filter((o) => fits(o.t))) (take(r, called(r.t, r.o)) ? taken : left).push(r);
    // El servidor puede llamarla de otra forma, o tenerla dos veces (el nombre de México y el de España): se revisan todos sus nombres
    const top = (list, n) => list.filter((r) => r.v > 2).sort((a, b) => b.v - a.v).slice(0, n);
    await Promise.all([...top(taken, 6), ...top(left, 12)].map(async (r) => {
      const names = mine === searches ? await alias(kind, r) : [];
      take(r, names);
      for (const x of similar(index, names, r.y)) await check(x, () => get(x).i === r.i);
    }));
  };
  await within(Promise.all([
    others(),
    // Coinciden por el nombre en español: solo se quedan las que en inglés también. Primero las de la palabra completa
    ...maybe.sort((a, b) => b[0] - a[0]).slice(0, 50).map(([, x]) => check(x, () => fits(dress(x, get(x)).name))),
  ]), 7000);
  return sorted();
}

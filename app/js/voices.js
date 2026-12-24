/**
 * Los idiomas y las calidades de una película o episodio: junta los de todas sus copias y dice cuál copia tocar.
 * Para saberlos se leen solo las etiquetas de cada archivo (peek.js), uno a la vez y sin prisa: el servidor
 * deja de contestar un rato a quien pide mucho. Lo leído se guarda en el celular.
 */
import { t, lang } from './i18n.js';
import * as store from './store.js';
import { peek } from './peek.js';
import { ways } from './audios.js';

// ---------- Nombre de cada audio ----------
const LATIN = /latin|l4t1n|m[eé]xic|americ|(?<![a-z])lat(?![a-z])|es-?419|es-?mx/i, SPAIN = /castellano|castilian|españa|spain|europe|peninsular|(?<![a-z])cast?(?![a-z])|(?<![a-z])es-es(?![a-z])/i;
const SPANISH = /español|espanol|spanish/i, ENGLISH = /ingl[eé]s|english/i, EXTRA = /descripti|audio ?desc|descripci[oó]n|comentario|commentary/i;
const SITES = /\S*(gdrive|www\.|\.com|\.net|\.org|\.site|\.lol)\S*/gi; // "Castellano WWW.GDRIVELatinoHD.SITE" es castellano
const OURS = /latin|l4t1n|megadrive|pelisenhd|pocosmegas|cinemania|peliculasg/i; // páginas que solo comparten doblaje latino
const BLANK = /^(und|mul|mis|zxx|qaa)$/;

function codeOf(label, tag) {
  const es = label.search(SPANISH), en = label.search(ENGLISH), region = LATIN.test(label) || SPAIN.test(label);
  if (es >= 0 || en >= 0) return es >= 0 && (en < 0 || es < en) ? 'es' : 'en';
  let code = '';
  // "lat" es latín, pero aquí lo usan para "latino". Y lo que sale de YouTube dice "eng" aunque no lo sea
  if (tag === 'lat') return 'es';
  if (tag && !/google inc/i.test(label)) try { code = new Intl.Locale(tag).language; } catch { /* código raro */ }
  if (BLANK.test(code)) code = '';
  return region && (!code || code === 'en') ? 'es' : code;
}

/**
 * Nombre claro de cada audio y cuál conviene: el del idioma de la app, y en español el latino antes que el de España.
 * [tracks]: { name, lang, codec }. [hint]: lo que se espera de la copia por su categoría; group.js explica cada uno.
 */
export function describe(tracks, hint = '') {
  const list = tracks.map((x, i) => {
    const label = x.name || '', own = label.replace(SITES, ' '), tag = (x.lang || '').toLowerCase().replace('_', '-'), code = codeOf(own, tag);
    const region = code !== 'es' ? '' : tag === 'lat' || LATIN.test(own) ? 'latin' : tag === 'es-es' || SPAIN.test(own) ? 'spain' : /^es-/.test(tag) ? 'latin' : '';
    return { ...x, i, code, region, ours: OURS.test(label), says: ENGLISH.test(own), sub: false, guess: false, extra: EXTRA.test(label) };
  });
  const main = list.filter((x) => !x.extra), blank = main.find((x) => !x.code), lone = main.length === 1 && main[0], original = hint === 'sub' || hint === 'orig';
  // Una telenovela con un solo audio que dice "eng" está en español: así las marca la tele de Estados Unidos
  if (lone && lone.code === 'en' && !lone.says && (hint === 'native' || hint === 'spain')) { lone.code = 'es'; lone.guess = true; }
  // Un audio que no dice su idioma, en una copia sin otro en español
  if (blank && !original && !main.some((x) => x.code === 'es')) { blank.code = hint === 'en' ? 'en' : 'es'; blank.guess = true; }
  const es = main.filter((x) => x.code === 'es'), plain = es.filter((x) => !x.region);
  if (hint === 'sub') for (const x of main) { if (x.region) continue; if (x.code === 'es') x.code = ''; x.sub = true; }
  else if (hint === 'en' && es.length === 1 && plain.length) { plain[0].code = 'en'; plain[0].guess = true; }
  else if (plain.length === 1 && es.length > 1) plain[0].region = es.some((x) => x.region === 'latin') ? 'spain' : 'latin';
  // Dos que solo dicen "español": este servidor pone primero el latino y luego el de España
  else if (plain.length > 1 && plain.length === es.length && plain[0].codec === plain[1].codec) { plain[0].region = 'latin'; plain[1].region = 'spain'; for (const x of plain) x.guess = true; }
  else for (const x of plain) { x.region = hint === 'spain' ? 'spain' : hint || x.ours ? 'latin' : ''; x.guess = true; }
  if (hint === 'orig') for (const x of main) if (!x.code) x.sub = true;
  const times = new Map();
  for (const x of list) {
    let name = '';
    if (x.code) try { name = new Intl.DisplayNames([lang], { type: 'language' }).of(x.code); } catch { /* código raro */ }
    name = name && name !== x.code ? name[0].toUpperCase() + name.slice(1) : x.sub ? t('original') : t('audio_n', x.i + 1);
    if (x.region) name += ` (${t(x.region)})`; else if (x.sub) name += ` (${t('subbed')})`;
    x.key = `${x.code || (x.sub ? 'orig' : `n${x.i}`)}${x.region && `-${x.region}`}${x.sub ? '-sub' : ''}`;
    x.points = (x.code === lang ? 20 : 0) + (x.code === 'es' ? { latin: 4, spain: 0 }[x.region] ?? 2 : x.code === 'en' ? 1 : 0) + (x.sub ? (lang === 'es' ? 1.5 : -1) : 0) - (x.guess ? 0.2 : 0) - (x.extra ? 40 : 0);
    // Dos en español que se llaman igual pueden ser doblajes distintos: se dejan los dos
    const n = (times.get(x.key) || 0) + 1;
    times.set(x.key, n);
    if (n > 1 && x.code === 'es') { x.key += `-${n}`; name += ` ${n}`; x.points -= n; }
    x.name = name;
  }
  return list;
}

// ---------- Calidad de la imagen ----------
// Nombre, desde qué tamaño (lado largo o lado corto) y qué tanto conviene en automático (0 es lo mejor). El 4K se queda
// atrás a propósito: en un celular se ve igual que 1080p, pesa cuatro veces más y se traba con cualquier internet
const SIZES = [['4K', 3000, 1600, 2.2], ['1440p', 2200, 1300, 0.4], ['1080p', 1700, 900, 0], ['720p', 1100, 620, 1.2], ['480p', 700, 400, 2.6], ['360p', 1, 1, 3.5]];
export const QUALITIES = SIZES.map((x) => x[0]);
/** Cómo se llama la calidad de una imagen de [w] por [h]; vacío si no se sabe. */
export const sharp = ([w, h] = [0, 0]) => (SIZES.find((x) => Math.max(w, h) >= x[1] || Math.min(w, h) >= x[2]) || [''])[0];
/** Qué tan lejos queda la calidad [q] de la que se quiere. Si no hay justo esa, gana la más parecida. */
function gap(q, want) {
  const i = QUALITIES.indexOf(q);
  if (!want) return i < 0 ? 1 : SIZES[i][3];
  const d = i - QUALITIES.indexOf(want);
  return i < 0 ? 4 : Math.abs(d) * 3 + (d < 0 ? 0.5 : 0);
}

// ---------- Leer las copias ----------
let read = null, timer = 0, free = 0, asked = 0; // free: desde cuándo se le puede volver a pedir algo al servidor; asked: cuándo se le pidió
const saved = () => (read ||= store.load('labels').then((s) => new Map(s?.data || [])));
const remember = async (key, info) => {
  const m = await saved();
  m.set(key, info);
  clearTimeout(timer);
  timer = setTimeout(() => store.save('labels', [...m].slice(-5000)), 1500);
};
export const forget = () => { read = null; };
/** Se están leyendo idiomas ahora mismo, o se acaban de leer. */
export const reading = () => Date.now() - asked < 6000;
const COST = { direct: 0, parts: 1, recode: 1.6, tracks: 2, none: 100 };

/**
 * [id]: con qué nombre se recuerda el idioma escogido. [files]: { key, url, ext, hint, low }; low: 0 normal, y más
 * alto mientras peor sea la copia (4K muy pesada, recortada, grabada en el cine).
 */
export function voices(id, files) {
  const watchers = new Set(), all = [];
  let running = false, stop = null, options = null, refused = 0, vague = null; // vague: "Español" sin decir de dónde, cuando ya hay un latino
  let cap = '', made = ''; // cap: el internet no alcanzó, así que esta se queda en esa calidad; made: con cuál se hizo la lista
  const chosen = () => store.voice(id); // se lee cada vez: en una serie pudo escogerse en otro episodio
  const wanted = () => store.quality() || cap;

  const tell = () => { options = null; watchers.forEach((fn) => fn(self)); };
  /** El servidor no deja ver nada: la cuenta está abierta en otro equipo, o ya no sirve. Esperar no lo arregla. */
  const denied = () => refused > 1 || (refused > 0 && !all.some((f) => !f.info && !f.tries));
  const enough = () => { const o = self.current; return !!o && (chosen() ? o.key === chosen() : o.points > (lang === 'es' ? 23 : 19)) && o.sources[0].how !== 'none'; };
  /** El idioma ya está, y con una imagen que no hace falta mejorar. */
  const settled = () => enough() && gap(self.current.sources[0].q, wanted()) < 0.5;

  function build() {
    const by = new Map();
    for (const f of all) {
      if (!f.info || f.info.gone) continue;
      const tracks = f.info.tracks.length ? f.info.tracks : [{ name: '', lang: '', codec: '' }];
      for (const x of describe(tracks, f.hint)) {
        if (x.extra) continue;
        const o = by.get(x.key) || { key: x.key, name: x.name, points: -99, sources: [] };
        o.points = Math.max(o.points, x.points);
        const how = ways(f.info, x.i), q = sharp(f.info.size) || (f.low === 1 ? '4K' : '');
        const worse = f.low > 1 ? f.low * 10 : f.low && q !== '4K' ? 0.4 : 0; // recortada o grabada en el cine: solo si no hay otra
        for (const w of how.length ? how : ['none']) o.sources.push({ file: f, index: x.i, count: tracks.length, how: w, q, cost: COST[w] + gap(q, made) + worse + (x.guess ? 0.5 : 0) });
        by.set(x.key, o);
      }
    }
    const works = (o) => o && o.sources[0].how !== 'none';
    for (const o of by.values()) { o.sources.sort((a, b) => a.cost - b.cost); if (!works(o)) o.points -= 21; }
    vague = null;
    if (works(by.get('es-latin')) && chosen() !== 'es') { vague = by.get('es') || null; by.delete('es'); } // "Español" a secas ya no dice nada nuevo
    return [...by.values()].sort((a, b) => b.points - a.points);
  }
  // Primero las que más seguro traen el idioma de la app, y las que se leen con un solo pedido
  const order = (f) => (f.low === 1 && wanted() === '4K' ? 0 : f.low * 10) + ({ es: { latin: 0, native: 0, '': 3, orig: 4, spain: 6, sub: 7, en: 8 }, en: { en: 0, sub: 1, '': 2, latin: 3, orig: 4, spain: 5, native: 6 } }[lang][f.hint] ?? 4) + (/mkv/i.test(f.ext) ? (lang === 'en' ? -2 : 1) : 0);

  const next = (list) => list.sort((a, b) => (a.no || 0) - (b.no || 0) || order(a) - order(b))[0]; // las que ya negó, al final

  async function scan() {
    if (running) return;
    running = true;
    const mine = (stop = new AbortController());
    tell();
    const m = await saved();
    for (;;) {
      let fresh = false;
      for (const f of all) if (!f.info && m.has(f.key)) { f.info = m.get(f.key); fresh = true; }
      if (fresh) tell();
      const f = next(all.filter((x) => !x.info && !x.skip));
      if (!f || mine.signal.aborted) break;
      if (free > Date.now()) { await new Promise((ok) => setTimeout(ok, Math.min(500, free - Date.now()))); continue; }
      free = Date.now() + 60e3; // uno a la vez, aunque haya dos pantallas pidiendo
      asked = Date.now();
      try {
        const { box, video, size, tracks } = await peek(f.url, mine.signal);
        f.info = { box, video, size, tracks };
        remember(f.key, f.info);
        free = Date.now() + 350;
        refused = 0;
      } catch (e) {
        free = Date.now() + 350;
        if (mine.signal.aborted) break;
        f.tries = (f.tries || 0) + 1;
        if (e.unknown) { f.info = { box: '', video: '', tracks: [] }; remember(f.key, f.info); } // otro formato: AVI y parecidos
        else if (e.status === 404) f.info = { gone: true, tracks: [] };
        else if (e.status === 401 || e.status === 403) { refused++; f.no = (f.no || 0) + 1; free = Date.now() + 700; f.skip = f.tries > 3; }
        else if (e.status) { free = Date.now() + (f.tries > 1 ? 12000 : 5000); f.skip = f.tries > 3; } // está ocupado: se le deja descansar
        else f.skip = f.tries > 1;
      }
      tell();
    }
    if (stop === mine) { running = false; tell(); }
  }

  const self = {
    id,
    get options() {
      if (made !== wanted()) { made = wanted(); options = null; }
      return (options ||= build());
    },
    /** El que escogió la persona o, si no, el que más conviene. */
    get current() { const key = chosen(); return self.options.find((o) => o.key === key) || self.options[0] || null; },
    get busy() { return running; },
    /** Las calidades en que se puede ver el idioma escogido, la mejor primero. */
    get qualities() { const all = self.current?.sources.filter((s) => s.how !== 'none') || []; return QUALITIES.filter((q) => all.some((s) => s.q === q)); },
    /** Las calidades que solo hay en otro idioma: { q, key, name }. */
    get elsewhere() {
      const here = self.qualities, rest = [...self.options, vague].filter((o) => o && o !== self.current);
      return QUALITIES.flatMap((q) => { const o = !here.includes(q) && rest.find((x) => x.sources.some((s) => s.how !== 'none' && s.q === q)); return o ? [{ q, key: o.key, name: o.name }] : []; });
    },
    /** Quedaron copias que el servidor no dejó revisar. */
    get unread() { return all.some((f) => !f.info); },
    /** El servidor dice que no mientras se está viendo algo: la cuenta solo deja una conexión. */
    get refused() { return running && refused > 0; },
    /** El internet no alcanza para [q]: se baja a la que sigue, solo en esta película. Devuelve cuál, o nada si no hay menos. */
    ease(q) {
      const less = QUALITIES.slice(QUALITIES.indexOf(q) + 1).find((x) => self.qualities.includes(x));
      if (!q || !less || store.quality()) return '';
      cap = less;
      tell();
      return less;
    },
    /** Ninguna de sus copias se puede ver en este equipo: son archivos viejos, para VLC. */
    get outside() { return !running && self.options.length > 0 && self.options.every((o) => o.sources[0].how === 'none'); },
    get left() { return all.filter((f) => !f.info && !f.skip).length; },
    pick(key) { store.setVoice(id, key); tell(); },
    /** Con qué calidad se prefieren ver las películas; vacío, la automática. */
    prefer(q) { cap = ''; store.setQuality(q); tell(); },
    /** Suma copias. De una que ya estaba, toma lo que dice su categoría si no se sabía: se entró directo, sin la lista. */
    add(list) {
      let fresh = false;
      for (const f of list) {
        const old = all.find((x) => x.key === f.key);
        if (old && (old.hint || !f.hint)) continue;
        if (old) Object.assign(old, { hint: f.hint, low: f.low }); else all.push(f);
        fresh = true;
      }
      if (fresh) tell();
      return fresh;
    },
    scan,
    changed: tell,
    /** Le da otra oportunidad a las copias que no contestaron. */
    again() { for (const f of all) if (!f.info) { f.skip = false; f.tries = f.no = 0; } },
    /** Deja de leer: mientras se ve una película, la conexión es para ella. */
    pause() { stop?.abort(); stop = null; if (running) { running = false; tell(); } },
    watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    /** Espera a saber qué copia conviene; si tarda, con lo que se sepa. */
    async ready(ms = 9000) {
      if (settled()) return;
      refused = 0;
      scan();
      await new Promise((ok) => {
        let soon = 0;
        const done = () => { clearTimeout(limit); clearTimeout(soon); off(); ok(); }, limit = setTimeout(done, ms);
        const look = () => {
          if (settled() || !running || denied()) done();
          else if (enough()) soon ||= setTimeout(done, 2500); // ya está el idioma: se busca un poco más una copia con mejor imagen
        };
        const off = self.watch(look);
        look();
      });
    },
    /** La mejor forma de tocar el idioma escogido, sin las que ya fallaron. [one]: con una sola conexión, si se puede. */
    source(bad, one) {
      const o = self.current, name = (s) => `${s.file.key}/${s.index}/${s.how}`;
      const can = o?.sources.filter((x) => x.how !== 'none' && !bad.has(name(x))) || [], split = (x) => x.how === 'parts' || x.how === 'recode';
      const s = (one && can.find((x) => x.file === can[0].file && x.index === can[0].index && split(x))) || can[0];
      if (s) return { ...s, id: name(s), voice: o };
      // De ninguna se sabe nada (el servidor no contestó): se toca la primera como venga
      const f = !o && next(all.filter((x) => !/avi|wmv|flv/i.test(x.ext) && !bad.has(`${x.key}/0/direct`)));
      return f ? { file: f, index: 0, count: 1, how: 'direct', id: `${f.key}/0/direct`, voice: null } : null;
    },
    /** Una copia para abrirla en otra app. */
    get link() { return (self.current?.sources[0].file || all[0])?.url || ''; },
  };
  self.add(files);
  return self;
}

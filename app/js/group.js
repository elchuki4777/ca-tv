/**
 * El servidor manda la misma película varias veces: una por categoría, por calidad o por idioma. Aquí se juntan en una
 * sola, con todas sus copias adentro. Dos copias son la misma película si tienen el mismo número, el mismo nombre y año,
 * o la misma portada de TMDB (cada portada es de una sola película, aunque el servidor le ponga otro nombre).
 */
import { fold } from './classify.js';
import { norm, flat, START } from './names.js';

const LOOSE = /deport|\bwwe\b|\bufc\b|\bbox(eo|ing)?\b|karaoke/i; // ahí el nombre completo es lo que las distingue
const EVENT = /\bufc\b|\bwwe\b|\baew\b|\bvs\b|prelim|smackdown|wrestlemania|fight night/i;
const art = (url) => (/image\.tmdb\.org\/t\/p\/[^/]+\/([^/?]+)\.\w+/i.exec(url) || [])[1] || '';
const numbers = (n) => n.match(/(?<![\p{L}\p{N}])\d{1,2}(?![\p{L}\p{N}])/gu) || [];
const inside = (a, b) => a.every((x) => b.includes(x));
const push = (m, k, i) => { const l = m.get(k); if (l) l.push(i); else m.set(k, [i]); };

/** Va juntando renglones en grupos, sin mezclar los que por su año se vea que son cosas distintas. */
function groups(rows, years = rows.map((x) => +x.year || 0)) {
  const up = Int32Array.from(rows, (_, i) => i), from = Int32Array.from(years, (y) => y || 9999), to = Int32Array.from(years);
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  return {
    top,
    dated: (i) => to[top(i)] > 0,
    tie(a, b, sure = false) {
      a = top(a); b = top(b);
      if (a === b) return true;
      const first = Math.min(from[a], from[b]), last = Math.max(to[a], to[b]);
      if (!sure && last - first > 1) return false;
      if (a > b) [a, b] = [b, a];
      up[b] = a; from[a] = first; to[a] = last;
      return true;
    },
    all() { const out = new Map(); rows.forEach((x, i) => push(out, top(i), x)); return [...out.values()]; },
  };
}

/** [rows]: títulos como los manda el servidor; [cats]: número de categoría -> nombre. Devuelve grupos de renglones. */
export function join(kind, rows, cats) {
  return (kind === 'series' ? joinSeries : joinMovies)(rows, cats);
}

/**
 * Las series traen su número de TMDB: con el mismo número son la misma, aunque se llamen distinto. Salvo que su nombre
 * diga otro año: "Bleach (2004)" y "Bleach: Thousand-Year Blood War (2022)" traen el mismo.
 */
function joinSeries(rows) {
  const years = rows.map((x) => +(/\(((?:19|20)\d{2})\)/.exec(x.name) || [])[1] || 0), { tie, all } = groups(rows, years);
  const ids = new Map(), heads = new Map(), called = rows.map((x) => norm(x.name));
  // "Digimon Adventure" y "Digimon Adventure tri": sin año que lo aclare, la del nombre más largo es otra
  const longer = (a, b) => a.startsWith(`${b} `) || b.startsWith(`${a} `);
  rows.forEach((x, i) => {
    if (ids.has(x.id)) return tie(ids.get(x.id), i, true);
    ids.set(x.id, i);
    for (const k of [x.tmdb && `#${x.tmdb}`, `${flat(called[i])}|${x.year}`]) if (k) {
      const l = heads.get(k) || [], fits = (h) => !x.tmdb || !rows[h].tmdb || (x.tmdb === rows[h].tmdb && ((years[i] && years[h]) || !longer(called[i], called[h])));
      heads.set(k, l);
      if (!l.some((h) => fits(h) && tie(h, i))) l.push(i);
    }
  });
  return all();
}

function joinMovies(rows, cats) {
  const { top, tie, dated, all } = groups(rows);
  const loose = new Map([...cats].map(([id, name]) => [id, LOOSE.test(name)]));
  const ids = new Map(), names = new Map(), arts = new Map(), pic = rows.map((x) => art(x.poster)), called = [];
  // La calificación también es de TMDB: la misma película trae casi la misma, a veces redondeada (6.264 y 6.3)
  const apart = (a, b) => (rows[a].score > 0 && rows[b].score > 0 ? Math.abs(rows[a].score - rows[b].score) : rows[a].score > 0 || rows[b].score > 0 ? 9 : 0);
  // Dos películas distintas pueden llamarse igual y ser del mismo año: ni la portada ni la calificación coinciden
  const other = (a, b) => pic[a] !== pic[b] && rows[a].score > 0 && rows[b].score > 0 && apart(a, b) > 0.8;

  rows.forEach((x, i) => {
    for (const k of [x.id, x.tmdb && `#${x.tmdb}`]) if (k) { if (ids.has(k)) tie(ids.get(k), i, true); else ids.set(k, i); }
    const whole = loose.get(x.cat);
    called[i] = whole ? '' : norm(x.name);
    push(names, whole ? `=${fold(x.name).trim()}` : flat(called[i]), i);
    if (pic[i] && !whole && !EVENT.test(x.name)) push(arts, pic[i], i);
  });
  const heads = new Map(); // de cada nombre, una por película distinta
  for (const [name, l] of names) {
    const h = [];
    for (const i of l) if (rows[i].year && !h.some((k) => rows[k].year === rows[i].year && (top(k) === top(i) || !other(k, i)) && tie(k, i))) h.push(i);
    heads.set(name, h);
  }
  for (const l of arts.values()) for (let k = 1; k < l.length; k++) {
    const a = numbers(called[l[0]]), b = numbers(called[l[k]]);
    if (inside(a, b) || inside(b, a)) tie(l[0], l[k]);
  }
  // Sin año hay que fijarse más: "Venganza" puede ser la de 2008 o la de 2026. Solo cuenta la que tenga la misma calificación
  for (const [name, l] of names) {
    const blank = [], sure = heads.get(name);
    for (const i of l) if (!rows[i].year) {
      if (!dated(i)) {
        const like = sure.map((h) => [rows[i].score > 0 ? apart(h, i) : 9, h]).sort((a, b) => a[0] - b[0]);
        if (like.length && like[0][0] <= (like.length > 1 ? 0.02 : 0.05) && !(like[1]?.[0] <= 0.05) && tie(like[0][1], i)) continue;
      }
      if (!blank.some((k) => apart(k, i) <= 0.05 && tie(k, i))) blank.push(i);
    }
  }
  return all();
}

// ---------- Lo que dicen el nombre y la categoría de cada copia ----------
const TAG = /\s*[[(]\s*(4k|uhd|f?hd|full hd|\d{3,4}p|\d\d ?fps|\d{3,4} ?x ?\d{3,4}( ?\d\d ?fps)?|cam|hdts|ts|sub(t|titulad[oa]s?)?|lat(ino)?|dual|(audio )?castellano)\.?\s*[\])]/gi;
const END = /[\s–|-]+(subt?\.?|subtitulad[oa]|cam no final|no final)$/i, SAYS = ['latin', '', 'orig', 'native', 'sub', 'spain'];
const tidy = (name) => name.replace(START, '').replace(/^(\S+)\s+(?=\1\s)/, '').replace(TAG, '').replace(END, '').replace(/\s+/g, ' ').replace(/[\s–|-]+$/, '').trim() || name;

const STREAMING = /amazon|prime video|\bhbo\b|\bmax\b|netflix|disney|paramount|apple/i; // sus archivos sí dicen de dónde es el español
const NATIVE = /novelas?(?! turca)|cine (latino|mexicano|argentino)|caracol|\brcn\b|\bvix\b|televisa|chilen|mexican|colombian|argentin/i; // hecho en español
/**
 * Qué idioma se espera de una copia que no lo dice, por su nombre y su categoría. spain: lo de España, que viene aparte;
 * sub: en su idioma original aunque diga otra cosa; orig: original, si no dice nada; native: hecha en español latino;
 * latin: doblada al latino. Vacío: no se sabe.
 */
function hintOf(name, cat) {
  if (/castellano|\besp\b|español[ea]s|españa|\brtve\b|movistar/i.test(cat) || /castellano/i.test(name)) return 'spain';
  if (/subtitulad|\bvose?\b/i.test(cat) || /\bsub(t|titulad[oa]s?)?\.?\s*[\])]?$/i.test(name)) return 'sub';
  if (/\blatino\b/i.test(name)) return 'latin';
  return NATIVE.test(cat) ? 'native' : /dorama|anime/i.test(cat) ? 'orig' : STREAMING.test(cat) ? '' : 'latin';
}
/** 0 es una copia normal. Más alto, peor: 4K muy pesada, recortada para verla parado, o grabada en el cine. */
const lowOf = (name, cat) => (/no final|\bcam\b|\bhdts\b/i.test(`${name} ${cat}`) ? 3 : /[[(]\s*\d{3,4} ?x ?\d{3,4}/i.test(name) ? 2 : /\b4k\b|60 ?fps/i.test(`${name} ${cat}`) ? 1 : 0);

/** Qué tan español se ve un nombre: entre "Nine Perfect Strangers" y "Nueve perfectos desconocidos", el segundo. */
function lean(name) {
  if (!/[a-z]/i.test(name)) return -1;
  const w = name.toLowerCase().match(/\p{L}{2,}/gu) || [];
  const n = w.reduce((s, x) => s + (/th|sh|ck|gh|ph|ee|oo|w|k|[bcdfgjmptvy]$|ing$/.test(x) ? -1 : /([aeoáéíóú]s?|ad|[cs]ión|[aeo][lr]|un)$/.test(x) ? 1 : 0), 0);
  return n / (w.length || 1) + (/[áéíóúñ¿¡]/i.test(name) ? 0.5 : 0);
}

/** Un grupo de copias como un solo título: el nombre que más se repite, sin etiquetas, y sus copias en [copies]. */
export function pack(list, cats) {
  const votes = new Map(), copies = new Map();
  for (const x of list) {
    const cat = cats.get(x.cat) || '', hint = hintOf(x.name, cat), low = lowOf(x.name, cat), c = copies.get(x.id);
    const name = tidy(x.name), key = fold(name), v = votes.get(key) || { name, x, n: 0.4 * lean(name) };
    v.n += hint === 'spain' ? 0.5 : x.year ? 1.5 : 1; // en España muchas se llaman distinto: gana el nombre de acá
    if ((!v.x.poster && x.poster) || (!v.x.year && x.year)) v.x = x;
    votes.set(key, v);
    // La misma copia puede estar en varias categorías: vale la que más dice
    if (!c) copies.set(x.id, { id: x.id, ext: x.ext, hint, low }); else { if (SAYS.indexOf(hint) > SAYS.indexOf(c.hint)) c.hint = hint; c.low = Math.max(c.low, low); }
  }
  const best = [...votes.values()].reduce((a, b) => (b.n > a.n ? b : a)), year = best.x.year || list.find((x) => x.year)?.year || '';
  const also = [...votes.values()].filter((v) => v !== best).map((v) => v.name); // sus otros nombres, para el buscador
  const more = (key) => best.x[key] || list.find((x) => x[key])?.[key] || best.x[key];
  return { ...best.x, name: year && !/\((19|20)\d{2}\)/.test(best.name) && list.length > 1 ? `${best.name} (${year})` : best.name, year, poster: more('poster'), score: more('score'), copies: [...copies.values()], ...(also.length && { also }) };
}

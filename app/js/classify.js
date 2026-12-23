/** Ordena los canales por país y tema. Las mismas reglas de la app de la TV. */
const NFL = /\bNFL\b|red ?zone|american football|f[uú]tbol americano|gridiron/i;
const F1 = /\bF1\b|f[oó]rmula 1|motogp/i;
const THEMES = {
  sports: /deport|\bsports?\b|\bespn|\bdazn|\bbein|f[uú]tbol|football|soccer|\bnfl\b|\bnba\b|\bmlb\b|\bnhl\b|\bufc\b|\bwwe\b|\bbox(eo|ing)?\b|\bf1\b|f[oó]rmula|\bligas?\b|\bppv\b|tenis|tennis|\bgolf\b/i,
  nfl: NFL, f1: F1, news: /noticia|\bnews\b|informativ/i,
};
const COLLEGE_GAME = /\bncaa\W{0,3}(foot ?ball|f[uú]tbol|fb)|\bncaaf\b|\bcfb\b|\bcfp\b|college\W{0,3}(foot ?ball|gameday)|(f[uú]tbol|football) (americano )?(colegial|universitario)/i;
const COLLEGE_NET = /\bespn ?u\b|\bsec (network|net|plus)\b|\bsecn\b|\bacc (network|net|extra)\b|\bbig ?(ten|10|12)\b|\bpac.?12\b|longhorn network/i;
const COLLEGE_CAT = /\bncaa|\bcollege\b|colegial|universitari/i;
const OTHER_SPORT = /basket|b[aá]squet|\bncaa ?[bmw]b\b|\bncaa[bmw]\b|\bcbb\b|\bnba\b|march madness|baseball|b[eé]isbol|softball|hockey|soccer|volley|v[oó]lei|lacrosse|wrestling|lucha|tennis|tenis|\bgolf\b|gymnast|gimnasia|swim|\btrack\b|water ?polo|rowing|\bnfl\b/i;

/** Recuerda el resultado por categoría: se repite en miles de canales. */
const perCat = (fn) => { const m = new Map(); return (c) => { if (!m.has(c)) m.set(c, fn(c)); return m.get(c); }; };

/** Canales de un tema: sports, nfl, college, f1 o news. */
export function inTheme(theme, list) {
  if (theme === 'college') {
    const ok = perCat((c) => COLLEGE_GAME.test(c) || (COLLEGE_CAT.test(c) && !OTHER_SPORT.test(c)));
    const all = list.filter((c) => COLLEGE_GAME.test(c.n) || COLLEGE_NET.test(c.n) || (ok(c.c) && !OTHER_SPORT.test(c.n)));
    return [...all.filter((c) => COLLEGE_GAME.test(c.n)), ...all.filter((c) => !COLLEGE_GAME.test(c.n))]; // primero los partidos
  }
  const rule = THEMES[theme];
  if (!rule) return list;
  const byName = theme === 'nfl' || theme === 'f1';
  const ok = perCat((c) => rule.test(c));
  const out = list.filter((c) => ok(c.c) || (byName && rule.test(c.n)));
  return theme === 'nfl' ? out.filter((c) => !COLLEGE_GAME.test(c.n)) : out;
}

const ISO = new Set('ad ae af ag al am ao ar at au az ba bb bd be bg bh bo br bs by bz ca cd ch ci cl cm cn co cr cu cy cz de dk do dz ec ee eg es et fi fr gb ge gh gr gt gy hk hn hr ht hu id ie il in iq ir is it jm jo jp ke kh kr kw kz lb lk lt lu lv ly ma md me mg mk mt mx my ng ni nl no np nz om pa pe ph pk pl pr ps pt py qa ro rs ru sa sd se sg si sk sn so sr sv sy th tn tr tt tw tz ua ug uk us uy uz ve vn ye za'.split(' '));
const COUNTRY_WORDS = [
  [/m[eé]xico|\bmex\b/i, 'mx'], [/\busa\b|estados unidos|united states/i, 'us'], [/espa[ñn]a|\besp\b|\bspain\b/i, 'es'], [/argentina|\barg\b/i, 'ar'], [/colombia/i, 'co'], [/\bchile\b/i, 'cl'],
  [/\bper[uú](?![\p{L}])/iu, 'pe'], [/venezuela/i, 've'], [/ecuador/i, 'ec'], [/bolivia/i, 'bo'], [/paraguay/i, 'py'], [/uruguay/i, 'uy'], [/costa rica/i, 'cr'], [/panam[aá]/i, 'pa'], [/guatemala/i, 'gt'],
  [/honduras/i, 'hn'], [/el salvador/i, 'sv'], [/nicaragua/i, 'ni'], [/dominican/i, 'do'], [/puerto rico/i, 'pr'], [/\bcuba\b/i, 'cu'], [/brasil|brazil/i, 'br'], [/canad[aá]/i, 'ca'],
  [/united kingdom|reino unido/i, 'gb'], [/portugal/i, 'pt'], [/francia|france/i, 'fr'], [/italia|italy/i, 'it'], [/alemania|germany/i, 'de'],
];
const wordCountry = perCat((g) => (COUNTRY_WORDS.find(([re]) => re.test(g)) || [, ''])[1]);

/** País: por su guía ("Azteca7.mx"), por el prefijo ("MX | …") o por el nombre de la categoría. */
export function countryOf(epg, group, name) {
  const e = (/\.([a-z]{2})(@.*)?$/i.exec(epg) || [])[1]?.toLowerCase();
  if (ISO.has(e)) return e;
  for (const s of [name, group]) {
    const p = (/^\W*([A-Z]{2})\s*[|:\-\]]/.exec(s) || [])[1]?.toLowerCase();
    if (ISO.has(p)) return p;
  }
  return wordCountry(group);
}

const ENGLISH = new Set(['us', 'gb', 'uk', 'ca', 'au', 'nz', 'ie']);
const SPANISH = /\buniverso\b|telemundo|univisi[oó]n|unim[aá]s|galavisi[oó]n|pasiones|novelas?\b|\bazteca|\btudn\b|estrella ?tv|deportes|noticias|español|en espanol|latin[oa]?\b|\bcine\b|\bcanal\b|las estrellas|televisa|telefe|caracol|\bmundo\b|\bvix\b|hispan|[ñ¿¡]/i;
const EVENT = /solo eventos?|event only|\bppv\b|events? *\d+/i;

/** Con la app en inglés, los canales en inglés van primero (los de "solo eventos" no: casi siempre están en negro). */
export function englishFirst(list) {
  const first = (c) => ENGLISH.has(c.p) && !SPANISH.test(c.c) && !SPANISH.test(c.n) && !EVENT.test(c.n) && !EVENT.test(c.c);
  return [...list.filter(first), ...list.filter((c) => !first(c))];
}

const MADE_IN_SPANISH = /cine (latino|mexicano|español)|novela|chilen|español|mexican|colombian|argentin|caracol|televisa|vix/i;
const ENGLISH_AUDIO = /subtitul|\benglish\b|ingl[eé]s|\bVOSE?\b/i;
export function englishCats(cats) {
  const es = cats.filter((c) => MADE_IN_SPANISH.test(c.name)), rest = cats.filter((c) => !es.includes(c));
  const en = rest.filter((c) => ENGLISH_AUDIO.test(c.name)), normal = rest.filter((c) => !en.includes(c));
  return [...normal.slice(0, 3), ...en, ...normal.slice(3), ...es];
}

/** Para buscar sin importar acentos ni mayúsculas. */
export const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** "ESPN Deportes" -> "ED": lo que sale cuando un canal no trae logo. */
export const initials = (n) => (n.replace(/^\W*[A-Z]{2}\s*[|:\-\]]\s*/, '').match(/[\p{L}\d]+/gu) || ['TV']).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

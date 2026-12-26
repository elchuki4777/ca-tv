import { VERSION, PHONE, WHATSAPP } from './config.js';
import { t, cat, lang, langChoice, setLang, countryName, flag, locale } from './i18n.js';
import { icon } from './icons.js';
import { inTheme, fold } from './classify.js';
import * as api from './api.js';
import * as store from './store.js';
import * as english from './english.js';
import { h, button, rich, picture, lazy, toast, sheet, picker, loading, empty, problem, bones, clock } from './ui.js';
import { IOS, ANDROID, PC, wide, desk } from './device.js';
import { createPlayer, voiceSheet } from './player.js';
import { voices, forget, reading, QUALITIES } from './voices.js';
import { navidad } from './navidad.js';

const root = document.getElementById('app');
const whatsapp = (text) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
const enc = encodeURIComponent;
const go = (hash) => { location.hash = hash; };
// Cambia la pantalla sin sumar un paso a "regresar". Sin location.replace: Safari le deja el número de la
// pantalla anterior y la app creía que no había cambiado nada
const swap = (hash) => { if (location.hash !== hash) { history.replaceState({ i: at }, '', hash); render(); } };
const back = () => (at > 0 ? history.back() : swap('#/'));
const fail = (e) => { if (e.code === 'wrong' || e.code === 'account') { api.lock(e.message); render(); return true; } return false; };

/** Corre [job] y pinta lo que devuelva; mientras, [wait]; si falla, el aviso con Reintentar. */
async function fill(box, job, wait = loading()) {
  box.replaceChildren(...[wait].flat());
  try {
    const out = await job();
    if (out != null) box.replaceChildren(...[out].flat(Infinity).filter(Boolean));
  } catch (e) {
    if (!e.code) console.error(e);
    if (!fail(e)) box.replaceChildren(problem(e, () => fill(box, job, wait)));
  }
}
const seen = (el, fn) => new IntersectionObserver((e, io) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: '350px' }).observe(el);

// ---------- Instalar ----------
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let askInstall = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); askInstall = e; });
addEventListener('appinstalled', () => { askInstall = null; document.querySelectorAll('.install').forEach((x) => x.remove()); });

const step = (n, text, name, extra) => h('li', null, h('span', { class: 'num' }, n), h('p', null, rich(text), extra && h('small', null, extra)), name && h('span', { class: 'hint' }, icon(name)));
async function install() {
  if (askInstall && !IOS) { askInstall.prompt(); await askInstall.userChoice; askInstall = null; return; }
  const steps = IOS ? [step(1, t('i_ios1'), 'share', t('i_ios1b')), step(2, t('i_ios2'), 'plusbox'), step(3, t('i_ios3'), 'check')]
    : ANDROID ? [step(1, t('i_and1'), 'dots'), step(2, t('i_and2'), 'plusbox'), step(3, t('i_and3'), 'check')] : PC ? [step(1, t('i_pc1'), 'dots'), step(2, t('i_pc2'), 'check')] : null;
  sheet(t('i_title'), h('p', { class: 'lead' }, t('i_text')), steps ? h('ol', { class: 'steps' }, steps) : h('p', { class: 'lead' }, t('i_pc')));
}
const installBanner = () => !standalone() && h('button', { type: 'button', class: 'install', onclick: install }, h('img', { src: 'img/icon-192.png', alt: '', width: 40, height: 40 }), h('span', null, t('i_banner')), h('b', null, t('i_short')));

/** El iPhone no deja que una app instalada siga en cuadrito al salir de ella: aquí se dice cómo verla en Safari, que sí puede. */
function outside() {
  const copy = async () => { try { await navigator.clipboard.writeText(location.href.split('#')[0]); toast(t('copied')); } catch { toast(location.href.split('#')[0]); } };
  sheet(t('pip'), h('p', { class: 'lead' }, t('o_text')), h('ol', { class: 'steps' }, step(1, t('o_1'), 'copy'), step(2, t('o_2'), 'pip'), step(3, t('o_3'), 'out')),
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', onclick: copy }, icon('copy'), t('copy_link'))), h('p', { class: 'lead hintline' }, t('o_icon')));
}

// ---------- Piezas ----------
const topbar = (title, ...actions) => h('header', { class: 'top' }, h('h1', null, title), actions);
const backbar = (title, ...actions) => h('header', { class: 'top slim' }, button('ib', 'arrow_back', t('back'), back), h('h1', null, title), actions);
const link = (cls, name, label, href) => h('a', { class: cls, href, 'aria-label': label }, icon(name));
/** Una fila que corre de lado. Con el ratón no se puede jalar: en la computadora lleva una flecha en cada orilla. */
function strip(items) {
  const line = h('div', { class: 'rail' }, items);
  if (!PC) return line;
  const turn = (d) => line.scrollBy({ left: d * line.clientWidth * 0.85, behavior: 'smooth' }), box = h('div', { class: 'rail-box' }, line, button('turn before', 'left', t('row_left'), () => turn(-1)), button('turn after', 'right', t('row_right'), () => turn(1)));
  const edges = () => { box.classList.toggle('first', line.scrollLeft < 8); box.classList.toggle('last', line.scrollLeft + line.clientWidth > line.scrollWidth - 8); };
  line.addEventListener('scroll', edges, { passive: true });
  box.addEventListener('pointerenter', edges);
  return box;
}
const shelf = (title, href, ...items) => h('section', { class: 'shelf' }, h('div', { class: 'shelf-top' }, h('h2', null, title), href && h('a', { href }, t('see_all'), icon('right'))), strip(items));
const place = (c) => [c.p && flag(c.p), cat(c.c) === 'Sin categoría' ? t('other_cat') : cat(c.c)].filter(Boolean).join(' ');

function star(id, cls = 'ib') {
  const on = store.favs().includes(id);
  const b = h('button', { type: 'button', class: `${cls} star`, 'aria-pressed': String(on), 'aria-label': t(on ? 'del_fav' : 'add_fav'), onclick: () => {
    const now = store.toggleFav(id);
    toast(t(now ? 'fav_added' : 'fav_removed'));
    document.querySelectorAll(`.star[data-id="${id}"]`).forEach((x) => { x.setAttribute('aria-pressed', String(now)); x.setAttribute('aria-label', t(now ? 'del_fav' : 'add_fav')); x.replaceChildren(icon(now ? 'star' : 'staro')); });
  } }, icon(on ? 'star' : 'staro'));
  b.dataset.id = id;
  return b;
}
const row = (c, onpick) => h('div', { class: 'row' }, h('a', { href: `#/channel/${c.id}`, onclick: onpick && ((e) => onpick(e, c)) }, picture(c.l, c.n, 'logo'), h('span', { class: 'row-n' }, h('strong', null, c.n), h('small', null, place(c)))), star(c.id));
const chip = (c, onpick) => h('a', { class: 'chan', href: `#/channel/${c.id}`, onclick: onpick }, picture(c.l, c.n, 'logo'), h('span', null, c.n));
const plain = (name) => name.replace(/\s*\((19|20)\d{2}\)\s*$/, '');
function poster(x, w) {
  const src = x.src || x, a = h('a', { class: 'poster', href: `#/${x.kind === 'movie' ? 'movie' : 'serie'}/${enc(x.id)}`, onclick: () => known.set(`${x.kind}:${x.id}`, src) });
  const paint = (v) => {
    a.replaceChildren(...[picture(v.poster, v.name, 'cover'), w && h('span', { class: 'prog' }, h('i', { style: `width:${w.pct}%` })), h('span', { class: 'poster-n' }, w?.ep ? w.ep : v.name)].filter(Boolean));
    // En inglés puede resultar que ya estaba en esta fila con otro nombre
    if (!v.tm || w) return;
    a.dataset.tm = `${v.tm}|${v.year}`;
    for (const b of a.parentElement?.querySelectorAll(`[data-tm="${a.dataset.tm}"]`) || []) if (b !== a) { a.remove(); break; }
  };
  const now = x.src ? x : english.view(x);
  // En inglés, el título y la portada se piden cuando se van a ver
  if (now) paint(now); else { a.append(...bones(1, 'cover'), h('span', { class: 'poster-n' }, '\u00a0')); seen(a, async () => { paint(await english.want(x)); const v = await english.late(x); if (v) paint(v); }); }
  return a;
}

// ---------- Entrar ----------
function login() {
  const s = api.current();
  const user = h('input', { id: 'u', name: 'username', type: 'text', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next', value: s?.user || '' });
  const pass = h('input', { id: 'p', name: 'password', type: 'password', autocomplete: 'current-password', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go' });
  const error = h('p', { class: 'error', role: 'alert' }, s?.locked || '');
  const eye = button('ib eye', 'eye', t('show_pass'), () => {
    const hide = pass.type === 'text';
    pass.type = hide ? 'password' : 'text';
    eye.setAttribute('aria-pressed', String(!hide));
    eye.setAttribute('aria-label', t(hide ? 'show_pass' : 'hide_pass'));
  });
  const send = h('button', { type: 'submit', class: 'btn full' }, t('enter'));
  const form = h('form', { class: 'login-form', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const u = user.value.trim(), p = pass.value.trim();
    error.textContent = '';
    if (!u || !p) { error.textContent = t('need_both'); (u ? pass : user).focus(); return; }
    send.disabled = true;
    send.replaceChildren(h('span', { class: 'ring small' }), t('entering'));
    try {
      await api.signIn(u, p);
      document.activeElement?.blur();
      kept.clear();
      history.replaceState({ i: at }, '', '#/');
      render();
    } catch (err) {
      error.textContent = err.message;
      send.disabled = false;
      send.replaceChildren(t('enter'));
    }
  } }, h('label', { for: 'u' }, t('user')), user, h('label', { for: 'p' }, t('pass')), h('div', { class: 'secret' }, pass, eye), error, send);
  const other = lang === 'es' ? 'en' : 'es';
  return { bare: true, title: t('sign_in'), el: h('div', { class: 'login' }, h('div', { class: 'rays' }),
    h('button', { type: 'button', class: 'lang', lang: other, onclick: () => { setLang(other); render(); } }, icon('language'), other === 'en' ? 'English' : 'Español'),
    h('img', { class: 'logo', src: 'img/logo_husky_tv.webp', alt: 'Husky TV', width: 846, height: 231 }), h('h1', null, t('sign_in')), form,
    h('p', { class: 'ask' }, t('no_account'), ' ', h('a', { href: whatsapp(t('wa_account')), target: '_blank', rel: 'noopener' }, t('ask_account'))), installBanner()) };
}

// ---------- Inicio ----------
const TILES = ['sports', 'nfl', 'college', 'f1', 'news', 'favorites'];
const themeName = (k) => ({ nfl: 'NFL', f1: 'F1' })[k] || t(k);
const tile = (k, href, cls = '') => h('a', { class: `tile ${cls}`, href, style: `background-image:url(img/cat_${k}.webp)` }, h('img', { src: `img/ico_${k}.webp`, alt: '', width: 192, height: 192 }), h('strong', null, themeName(k)));

/** Lo empezado, sin repetir un título que se vio de dos copias distintas. */
const started = (kind) => { const seen = new Set(); return store.watching(kind).filter((w) => { const k = api.familyNow(w.t.kind, w.t.id) || `${w.t.kind}:${w.t.id}`; return !seen.has(k) && seen.add(k); }); };

/** Aviso de que la cuenta está por vencer: desde 7 días antes, y el último día con la hora. Los días se cuentan como en la TV. */
function expiry() {
  const exp = api.current()?.account?.exp, left = exp - Date.now(), days = Math.ceil(left / 864e5);
  if (!exp || days > 7) return null;
  const day = new Date(exp).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }), hour = new Date(exp).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  const [title, text] = left <= 0 ? [t('n_expired'), day] : days > 1 ? [t('n_days', days), t('n_on', day)]
    : [t(new Date(exp).toDateString() === new Date().toDateString() ? 'n_today' : 'n_tomorrow'), hour];
  return h('a', { class: 'expiry', href: '#/profile' }, icon('schedule'), h('span', null, h('b', null, title), h('small', null, text)), icon('right', 'dimmed'));
}

function home() {
  const going = h('div'), chans = h('div'), due = h('div');
  const warn = () => due.replaceChildren(...[expiry()].filter(Boolean));
  const show = () => {
    warn();
    const w = started();
    going.replaceChildren(...(w.length ? [shelf(t('watching'), '', w.map((x) => {
      const p = store.progress(x.ep ? `e:${x.ep.id}` : `m:${x.t.id}`);
      return poster(x.t, { pct: p.pct, ep: x.ep && `T${x.ep.season} · E${x.ep.number}` });
    }))] : []));
    const favs = store.favs(), rec = store.recents();
    if (!favs.length && !rec.length) return chans.replaceChildren();
    api.channels().then((all) => {
      const by = new Map(all.map((c) => [c.id, c])), pick = (ids) => ids.map((i) => by.get(i)).filter(Boolean);
      const f = pick(favs), r = pick(rec);
      chans.replaceChildren(...[r.length && shelf(t('recents'), '', r.map((c) => chip(c, () => setQueue(t('recents'), r)))), f.length && shelf(t('favorites'), '#/live/favorites', f.slice(0, 20).map((c) => chip(c, () => setQueue(t('favorites'), f))))].filter(Boolean));
    }).catch(fail);
  };
  show();
  return { keep: true, show, warn, title: t('home'), el: h('div', { class: 'home' },
    h('header', { class: 'hero' }, h('img', { class: 'logo', src: 'img/logo_husky_tv.webp', alt: 'Husky TV', width: 846, height: 231 }), link('ib', 'search', t('search'), '#/search/live')),
    due, installBanner(), going, h('section', { class: 'tiles' }, tile('live_tv', '#/live', 'w2'), tile('movies', '#/movies'), tile('series', '#/series'), TILES.map((k) => tile(k, `#/live/${k}`, 'w1'))), chans) };
}

// ---------- El cuadrito: el video sigue a un lado mientras se busca otra cosa ----------
let aside = null; // la pantalla de ese video: sigue viva, para volver a ella tal como estaba
let calm = false; // leer idiomas cortó lo que se veía en el cuadrito: no se leen más mientras siga ahí
const shut = () => { const a = aside; aside = null; calm = false; a?.close(); };
/** Botones que comparten los canales, las películas y los episodios. [me]: su pantalla. */
const common = (me) => ({
  onback: back,
  onsmall: (inside) => { me.shrink = true; back(); if (inside && IOS && standalone() && store.first('mini')) toast(t('mini_tip')); },
  onbig: () => go(me.hash),
  onclose: () => { shut(); page.redo?.(); },
  oncut: () => { if (aside === me && reading()) { calm = true; page.quiet?.(); } },
});
/** Al salir de un video se cierra, menos si se hizo chiquito o si se está viendo en otra ventana. */
function leave(me) {
  const stay = me.shrink || me.player?.away;
  me.shrink = false;
  if (!stay) return me.close();
  aside = me;
  me.player.small(true);
}

// ---------- TV en vivo ----------
let queue = { title: '', items: [] }; // la lista de la que se viene, para cambiar de canal
const setQueue = (title, items) => { queue = { title, items }; };

const tune = { theme: '', category: '', country: '' }; // en la computadora, lo escogido en la lista: sigue así al regresar

/** La lista de canales. [side]: va a un lado del video, en la computadora: { pick(canal), now() } */
function live(theme = '', side = null) {
  const f = side ? Object.assign(tune, theme === null ? {} : { theme, category: '', country: '' }) : { theme, category: '', country: '' };
  const kinds = ['', 'favorites', ...TILES.filter((x) => x !== 'favorites')];
  const body = h('div'), chips = h('nav', { class: 'chips', 'aria-label': t('channels') }, kinds.map((k) => h('a', { href: k ? `#/live/${k}` : '#/live', 'aria-current': k === f.theme ? 'page' : null, onclick: (e) => {
    e.preventDefault();
    if (!side) return swap(k ? `#/live/${k}` : '#/live');
    Object.assign(f, { theme: k, category: '', country: '' });
    [...chips.children].forEach((x, i) => (kinds[i] === k ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
    redraw();
  } }, k ? themeName(k) : t('all'))));
  const filters = h('div', { class: 'filters' });
  let typing = 0;
  const needle = side && h('input', { type: 'search', placeholder: t('search_channel'), 'aria-label': t('search_channel'), autocomplete: 'off', spellcheck: 'false', oninput: () => { clearTimeout(typing); typing = setTimeout(redraw, 180); } });
  const redraw = () => { if (side) body.closest('.lista')?.scrollTo(0, 0); else scrollTo(0, 0); fill(body, draw, []); };
  const draw = async () => {
    const all = await api.channels();
    const favs = store.favs();
    const base = f.theme === 'favorites' ? favs.map((id) => all.find((c) => c.id === id)).filter(Boolean) : inTheme(f.theme, all);
    const count = (list, key) => { const m = new Map(); for (const c of list) if (c[key]) m.set(c[key], (m.get(c[key]) || 0) + 1); return m; };
    const byCat = base.filter((c) => !f.country || c.p === f.country), byCountry = base.filter((c) => !f.category || c.c === f.category);
    const words = needle ? fold(needle.value.trim()).split(/\s+/) : [], items = byCat.filter((c) => (!f.category || c.c === f.category) && words.every((w) => fold(c.n).includes(w)));
    const select = (label, value, text, options, pick) => h('button', { type: 'button', class: `select ${value ? 'on' : ''}`, onclick: () => picker(label, options(), value, pick) }, h('span', null, value ? text : label), icon('down'));
    filters.replaceChildren(...(base.length > 15 ? [
      select(t('category'), f.category, cat(f.category), () => [{ value: '', label: t('all_f') }, ...[...count(byCat, 'c')].map(([v, n]) => ({ value: v, label: cat(v), count: n }))], (v) => { f.category = v; redraw(); }),
      select(t('country'), f.country, f.country && `${flag(f.country)} ${countryName(f.country)}`, () => [{ value: '', label: t('all') }, ...[...count(byCountry, 'p')].sort((a, b) => b[1] - a[1]).map(([v, n]) => ({ value: v, label: countryName(v), mark: flag(v), count: n }))], (v) => { f.country = v; redraw(); }),
    ] : []), h('small', null, t('n_channels', items.length.toLocaleString())));
    if (!items.length) return empty(needle?.value.trim() ? t('no_results', needle.value.trim()) : t(f.theme === 'favorites' ? 'no_favs' : 'no_channels'));
    const name = f.category ? cat(f.category) : f.country ? countryName(f.country) : f.theme ? themeName(f.theme) : t('live_tv');
    return lazy(h('div', { class: 'rows' }), items, (c) => {
      if (!side) return row(c, () => setQueue(name, items));
      const r = row(c, (e) => { e.preventDefault(); setQueue(name, items); side.pick(c); });
      r.dataset.id = c.id;
      r.classList.toggle('now', c.id === side.now());
      return r;
    });
  };
  fill(body, draw, [loading(t('loading_channels'))]);
  const drawn = () => store.favs().join();
  let was = drawn();
  return { keep: true, tab: 'live', title: t('live_tv'), show: () => { if (f.theme === 'favorites' && was !== drawn()) { was = drawn(); fill(body, draw, []); } },
    el: h('div', null, h('div', { class: 'stick' }, topbar(t('live_tv'), !side && link('ib', 'search', t('search_channel'), '#/search/live')), needle && h('label', { class: 'find' }, icon('search'), needle), chips), filters, body) };
}

/** Un canal. En la computadora también es la pantalla de TV en vivo ([id] vacío): la lista a un lado y el video al otro. */
function channel(id, theme = null) {
  const two = desk();
  if (!two || id) shut();
  let now = null, items = [], timer = 0, gone = false;
  const pane = h('div', { class: 'chan-info' }), more = h('div', { class: two ? 'lista' : '' }), hole = h('div', { class: 'hole' });
  const move = (d) => { const i = items.findIndex((c) => c.id === now?.id); if (items.length > 1) select(items[(i + d + items.length) % items.length]); };
  const me = { full: true, desk: two, tab: 'live', title: t('live_tv'), hash: `#/channel/${id}`, show: () => now && guide(now, pane.querySelector('.epg')), hide: () => leave(me), close: () => { gone = true; clearTimeout(timer); me.player?.destroy(); me.player = null; },
    el: two ? h('div', { class: 'watch two' }, more, h('div', { class: 'screen' }, hole, pane)) : h('div', { class: 'watch' }, hole, h('div', { class: 'below' }, pane, more)) };
  const start = () => { if (aside && aside !== me) shut(); return (me.player ||= createPlayer({ live: true, onnext: () => move(1), onprev: () => move(-1), ...common(me) })); };
  if (id) start(); else { hole.append(h('div', { class: 'state' }, icon('live_tv'), h('p', null, t('pick_channel')))); pane.append(h('p', { class: 'dim' }, rich(t('keys')))); }

  function select(c) {
    now = c;
    me.hash = `#/channel/${c.id}`;
    if (page === me) history.replaceState(history.state, '', me.hash);
    store.addRecent(c.id);
    hole.replaceChildren();
    start().open({ url: api.liveUrl(c.id), title: c.n, sub: '', art: c.l });
    const epg = h('div', { class: 'epg' });
    pane.replaceChildren(h('div', { class: 'chan-top' }, picture(c.l, c.n, 'logo'), h('div', null, h('h1', null, c.n), h('p', null, place(c))), star(c.id)), epg);
    more.querySelectorAll('.row').forEach((r) => r.classList.toggle('now', r.dataset.id === c.id));
    guide(c, epg);
  }
  async function guide(c, box) {
    clearTimeout(timer);
    let list = [];
    try { list = await api.guide(c.id); } catch { /* la programación es un extra: sin ella el canal se ve igual */ }
    if (now !== c || !box.isConnected) return;
    const hour = (ms) => new Date(ms).toLocaleTimeString(lang === 'es' ? 'es-MX' : 'en-US', { hour: 'numeric', minute: '2-digit' });
    if (!list.length) return box.replaceChildren(h('p', { class: 'dim' }, t('no_guide')));
    const on = list[0].from <= Date.now() ? list[0] : null;
    box.replaceChildren(...[on && h('div', { class: 'now-on' }, h('small', null, `${t('now')} · ${hour(on.from)} – ${hour(on.to)}`), h('strong', null, on.title), h('span', { class: 'prog' }, h('i', { style: `width:${Math.min(100, ((Date.now() - on.from) * 100) / (on.to - on.from))}%` }))),
      ...list.slice(on ? 1 : 0, two ? 6 : on ? 3 : 2).map((p) => h('p', { class: 'next-on' }, h('small', null, hour(p.from)), p.title))].filter(Boolean));
    timer = setTimeout(() => guide(c, box), Math.min(20 * 60e3, Math.max(60e3, (on ? on.to : list[0].from) - Date.now() + 5000)));
  }
  const beside = () => live(theme, { pick: (c) => { items = queue.items; if (c !== now) select(c); }, now: () => now?.id }).el;
  if (two && !id) more.append(beside()); else fill(more, async () => {
    const all = await api.channels(), c = all.find((x) => x.id === id);
    if (gone) return null;
    if (!c) return empty(t('no_channels'), h('a', { class: 'btn', href: '#/live' }, t('live_tv')));
    if (!queue.items.some((x) => x.id === id)) setQueue(cat(c.c), all.filter((x) => x.c === c.c));
    items = queue.items;
    now = c;
    if (two) {
      // Si el canal no sale en lo que estaba escogido, se enseña su categoría
      if (!(tune.category ? tune.category === c.c : tune.theme && tune.theme !== 'favorites' && inTheme(tune.theme, [c]).length)) Object.assign(tune, { theme: '', category: c.c, country: '' });
      select(c);
      return beside();
    }
    // La lista empieza cerca del canal elegido
    const i = Math.max(0, items.findIndex((x) => x.id === id) - 2), near = [...items.slice(i), ...items.slice(0, i)];
    const list = lazy(h('div', { class: 'rows' }), near, (x) => { const r = row(x, (e) => { e.preventDefault(); if (x !== now) { select(x); scrollTo({ top: 0, behavior: 'smooth' }); } }); r.dataset.id = x.id; r.classList.toggle('now', x.id === now?.id); return r; });
    select(c);
    return [h('h2', { class: 'more-in' }, t('more_in', queue.title)), list];
  });
  return me;
}

// ---------- Películas y series ----------
const known = new Map(), sheets = new Map(); // lo que ya se sabe de cada título, para abrir su ficha al instante
const within = (job, ms) => Promise.race([job, new Promise((ok) => setTimeout(ok, ms))]);
const info = (kind, id) => {
  const k = `${kind}:${id}`;
  if (!sheets.has(k)) {
    // Una serie se abre con todas sus copias, para que cada episodio tenga sus idiomas
    const copies = api.familyNow(kind, id) || (kind === 'series' && within(api.family(kind, id).catch(() => null), 5000));
    const p = Promise.resolve(copies).then((all) => api.details(kind, id, all || known.get(k))).then(english.details);
    p.catch(() => sheets.delete(k));
    sheets.set(k, p);
  }
  return sheets.get(k);
};
// Todas las copias comparten el avance: vale el número con el que ya se había guardado
const idsOf = (x) => [x.id, ...(x.copies || []).map((c) => c.id)];
const homeOf = (x) => idsOf(x).find((i) => (x.kind === 'movie' && store.progress(`m:${i}`).pct) || store.watching(x.kind).some((w) => w.t.id === i)) || x.id;
const epOf = (e) => idsOf(e).find((i) => store.progress(`e:${i}`).pct) || e.id;
const findEp = (d, id) => d.episodes.find((e) => idsOf(e).includes(id));
const lastEp = (d) => findEp(d, store.lastEpisode({ kind: 'series', id: homeOf(d.title) })?.id);
const talks = new Map(); // los idiomas de cada película o episodio, mientras la app está abierta
const files = (kind, list) => list.map((c) => ({ key: `${kind}:${c.id}`, ext: c.ext, hint: c.hint || '', low: c.low || 0, get url() { return api.vodUrl(kind, c.id, c.ext); } }));
function talk(kind, x, ep) {
  const k = ep ? `e:${ep.id}` : `m:${x.id}`;
  if (!talks.has(k)) talks.set(k, voices(ep ? `s:${homeOf(x)}` : `m:${homeOf(x)}`, files(kind, (ep || x).copies || [ep || x])));
  return talks.get(k);
}
/** Suma las copias que están en otras categorías o con otro nombre. */
async function gather(x) {
  try {
    const all = await api.titles('movie', ''), own = api.familyNow('movie', x.id);
    if (own) talk('movie', x).add(files('movie', [own, ...english.twins(own, all)].flatMap((y) => y.copies)));
  } catch { /* con las que ya se conocen basta */ }
}
function voiceButton(v) {
  // Si es la que va en el cuadrito, ahí mismo cambia de idioma
  const name = h('b'), b = h('button', { type: 'button', class: 'voice', onclick: () => voiceSheet(v, () => aside?.speech?.id === v.id && aside.player.change()) }, icon('language'), h('span', null, t('language')), name, icon('down'));
  const old = h('p', { class: 'lead hintline', hidden: true }, t('old_file'));
  const paint = () => {
    if (name.textContent && !b.isConnected) return off();
    old.hidden = !v.outside;
    const o = v.current, n = v.options.length;
    name.replaceChildren(...(o ? [o.name, n > 1 && h('small', null, `+${n - 1}`)] : [v.busy ? t('voices_soon') : t('see_voices')]).filter(Boolean));
  };
  const off = v.watch(paint);
  paint();
  return [b, old];
}
const kindOf = (section) => (section === 'series' ? 'series' : 'movie');

function catalog(section) {
  const kind = kindOf(section), body = h('div'), going = h('div');
  const show = () => {
    const w = started(kind);
    going.replaceChildren(...(w.length ? [shelf(t('watching'), '', w.map((x) => poster(x.t, { pct: store.progress(x.ep ? `e:${x.ep.id}` : `m:${x.t.id}`).pct, ep: x.ep && `T${x.ep.season} · E${x.ep.number}` })))] : []));
  };
  const all = button('ib', 'filter', t('categories'), async () => { try { picker(t('categories'), (await api.vodCategories(kind)).map((c) => ({ value: c.id, label: cat(c.name) })), '', (v) => go(`#/${section}/${enc(v)}`)); } catch (e) { if (!fail(e)) toast(e.message); } });
  fill(body, async () => {
    const cats = await api.vodCategories(kind);
    if (!cats.length) return empty(t('no_titles'));
    return lazy(h('div'), cats, (c) => {
      const rail = shelf(cat(c.name), `#/${section}/${enc(c.id)}`, bones(4, 'cover'));
      seen(rail, async () => {
        const strip = rail.querySelector('.rail');
        const pull = async () => {
          try {
            const list = await api.titles(kind, c.id);
            if (!list.length) return rail.remove();
            strip.replaceChildren(...list.slice(0, 18).map((x) => poster(x)));
          } catch (e) { if (!fail(e)) strip.replaceChildren(h('button', { type: 'button', class: 'btn ghost', onclick: () => { strip.replaceChildren(...bones(4, 'cover')); pull(); } }, icon('refresh'), t('retry'))); }
        };
        pull();
      });
      return rail;
    }, 6);
  }).then(() => { if (body.isConnected) setTimeout(() => api.titles(kind, '').catch(() => {}), 2500); }); // el catálogo completo, para tener listas las copias de cada película
  show();
  return { keep: true, show, tab: section, title: t(section), el: h('div', null, h('div', { class: 'stick' }, topbar(t(section), all, link('ib', 'search', t(kind === 'movie' ? 'search_movie' : 'search_series'), `#/search/${section}`))), going, body) };
}

function category(section, id) {
  const kind = kindOf(section), body = h('div'), bar = backbar('');
  api.vodCategories(kind).then((c) => { bar.querySelector('h1').textContent = cat(c.find((x) => x.id === id)?.name || t(section)); }).catch(() => {});
  fill(body, async () => {
    const list = await api.titles(kind, id);
    return list.length ? lazy(h('div', { class: 'grid' }), list, (x) => poster(x), 48) : empty(t('no_titles'));
  }, [h('div', { class: 'grid' }, bones(12, 'cover'))]);
  return { keep: true, tab: section, title: t(section), el: h('div', null, h('div', { class: 'stick' }, bar), body) };
}

function detail(kind, id) {
  const box = h('div', { class: 'detail' });
  let speech = null, here = true, redo = null;
  /** Los idiomas se buscan con la ficha ya abierta, y no se sigue si la persona ya se fue. */
  const listen = async (v, x, home) => {
    speech = v;
    const more = kind === 'movie' ? gather(x) : null, go = () => here && speech === v && !calm && v.scan();
    await within(more, 700);
    go();
    await more;
    go();
    const all = more && here && api.familyNow('movie', x.id);
    if (all && homeOf(all) !== home) show(); // ya la había empezado a ver de otra copia
  };
  const draw = (d) => {
    const x = d.title, last = kind === 'series' ? lastEp(d) : null;
    const play = (hash, over) => { startOver = !!over; go(hash); };
    const acts = h('div', { class: 'acts' });
    let v = null, home = '';
    redo = () => {
      if (kind === 'movie') {
        v ||= talk('movie', x);
        home = homeOf(api.familyNow('movie', id) || x);
        const p = store.progress(`m:${home}`), hash = `#/play/movie/${enc(id)}`;
        acts.replaceChildren(h('button', { type: 'button', class: 'btn', onclick: () => play(hash) }, icon('play_arrow'), p.s ? t('resume', clock(p.s)) : t('play')));
        if (p.s) acts.append(h('button', { type: 'button', class: 'btn ghost', onclick: () => play(hash, true) }, t('from_start')));
      } else if (d.episodes.length) {
        // Sigue en el último que vio; si ya lo terminó, en el siguiente
        const last = lastEp(d);
        let ep = last || d.episodes[0];
        if (last && store.progress(`e:${epOf(last)}`).done) ep = d.episodes[d.episodes.indexOf(last) + 1] || last;
        v ||= talk('series', x, ep);
        acts.replaceChildren(h('button', { type: 'button', class: 'btn', onclick: () => play(`#/play/series/${enc(id)}/${enc(ep.id)}`) }, icon('play_arrow'), `${t(last ? 'watching' : 'play')} · T${ep.season} E${ep.number}`));
      }
    };
    redo();
    const mark = h('span', { hidden: true }, h('span', { class: 'age' }));
    if (v) {
      let off = null;
      const paint = () => {
        if (off && !mark.isConnected) return off();
        const q = v.current?.sources[0].q;
        mark.hidden = !q;
        mark.firstChild.textContent = q || '';
      };
      paint();
      off = v.watch(paint);
    }
    const plot = h('p', { class: 'plot' }, d.plot || t('no_plot')), facts = [[t('cast'), d.cast], [t('director'), d.director]].filter((f) => f[1]);
    if (d.plot.length > 220) { plot.classList.add('cut'); plot.addEventListener('click', () => plot.classList.toggle('cut')); }
    const out = [h('div', { class: 'art' }, d.backdrop && h('img', { src: d.backdrop, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() })), h('div', { class: 'detail-top' }, picture(x.poster, x.name, 'cover'), h('div', null, h('h1', null, plain(x.name)),
      h('p', { class: 'meta' }, [x.year, d.duration, x.score > 0 && h('span', { class: 'score' }, icon('star'), x.score.toFixed(1)), d.age && h('span', { class: 'age' }, d.age)].filter(Boolean).map((m) => h('span', null, m)), mark), x.genre && h('p', { class: 'dim' }, x.genre.split(/\s*[,/|]\s*/).filter(Boolean).map(cat).join(', ')))),
    acts, v && voiceButton(v), plot, kind === 'series' && (d.episodes.length ? episodes(d, last, play) : empty(t('no_eps'))), facts.length && h('dl', null, facts.map(([k, v]) => [h('dt', null, k), h('dd', null, v)]))];
    if (v) listen(v, x, home);
    return out;
  };
  const show = () => { here = true; return fill(box, async () => draw(await info(kind, id)), box.childElementCount ? [...box.children] : [loading()]); };
  show();
  return { keep: true, show, redo: () => redo?.(), quiet: () => speech?.pause(), hide: () => { here = false; speech?.pause(); }, tab: kind === 'movie' ? 'movies' : 'series', over: true, title: (known.has(`${kind}:${id}`) && english.view(known.get(`${kind}:${id}`))?.name) || t(kind === 'movie' ? 'movies' : 'series'), el: h('div', null, button('pb float', 'arrow_back', t('back'), back), box) };
}

function episodes(d, last, play) {
  const seasons = [...new Set(d.episodes.map((e) => e.season))], list = h('div', { class: 'eps' }), chips = h('div', { class: 'chips' });
  const names = new Map();
  const show = async (s) => {
    chips.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(seasons[i] === s)));
    list.replaceChildren();
    if (english.active() && !names.has(s)) {
      list.append(...bones(3, 'wide'));
      names.set(s, 0);
      const en = await english.episodes(d.title, s);
      if (en) for (const e of d.episodes) if (e.season === s) e.name = en.get(e.number) || e.name;
      if (chips.querySelector('[aria-pressed=true]') !== chips.children[seasons.indexOf(s)]) return; // ya escogió otra temporada
      list.replaceChildren();
    }
    lazy(list, d.episodes.filter((e) => e.season === s), (e) => {
      const p = store.progress(`e:${epOf(e)}`);
      return h('button', { type: 'button', class: `ep ${e === last ? 'now' : ''}`, onclick: () => play(`#/play/series/${enc(d.title.id)}/${enc(e.id)}`) },
        h('span', { class: 'ep-pic' }, picture(e.image || d.backdrop, d.title.name, 'wide'), icon('play_arrow', 'go'), p.pct > 0 && h('span', { class: 'prog' }, h('i', { style: `width:${p.pct}%` }))),
        h('span', { class: 'ep-n' }, h('strong', null, `${e.number}. ${e.name}`), h('small', null, [e.duration, p.done && t('seen')].filter(Boolean).join(' · '))));
    }, 30);
  };
  chips.append(...seasons.map((s) => h('button', { type: 'button', onclick: () => show(s) }, t('season', s))));
  show(last?.season ?? seasons[0]);
  return h('section', null, chips, list);
}

// ---------- Ver una película o un episodio ----------
let startOver = false;
function watch(kind, id, epId) {
  shut();
  let gone = false;
  const over = startOver, box = h('div', { class: 'cinema' }), hash = (ep) => `#/play/${kind}/${enc(id)}${ep ? `/${enc(ep)}` : ''}`;
  startOver = false;
  const me = { full: true, dark: true, title: t(kind === 'movie' ? 'movies' : 'series'), hash: hash(epId), hide: () => leave(me), close: () => { gone = true; me.player?.destroy(); }, el: h('div', null, button('pb float', 'arrow_back', t('back'), back), box) };
  fill(box, async () => {
    const d = await info(kind, id);
    if (gone) return null;
    const x = d.title, ep = kind === 'series' ? findEp(d, epId) : null;
    if (kind === 'series' && !ep) return empty(t('no_eps'), h('button', { type: 'button', class: 'btn', onclick: back }, t('back')));
    if (kind === 'movie' && !api.familyNow('movie', id)) await within(gather(x), 6000); // se entró directo
    if (gone) return null;
    const own = x.src || x, base = homeOf(api.familyNow(kind, id) || x), speech = talk(kind, x, ep);
    const next = ep && d.episodes[d.episodes.indexOf(ep) + 1], key = ep ? `e:${epOf(ep)}` : `m:${base}`, mark = ep && { id: epOf(ep), season: ep.season, number: ep.number };
    const slim = { kind, id: base, name: own.name, poster: own.poster, year: x.year, score: x.score, ext: x.ext, genre: x.genre };
    // En el cuadrito, el episodio que sigue empieza ahí mismo
    const forward = () => { if (page === me) swap(hash(next.id)); else { aside = watch(kind, id, next.id); page.redo?.(); } };
    const player = me.player = createPlayer({ live: false, onnext: next && forward, ...common(me),
      ontime: (s, total) => store.saveProgress(slim, key, mark, s, total),
      onended: () => { store.finish(slim, key, mark, !next); if (next) forward(); else if (page === me) back(); else { shut(); page.redo?.(); } } });
    if (aside === me) player.small(true);
    me.speech = speech;
    const p = store.progress(key);
    setTimeout(() => !gone && player.open({ voices: speech, title: plain(x.name), sub: ep ? `T${ep.season} · E${ep.number} · ${ep.name}` : x.year, art: x.poster, start: over ? 0 : p.s }));
    return [];
  });
  return me;
}

// ---------- Buscar ----------
const typed = { text: '' };
function search(scope = 'live') {
  const body = h('div'), label = t({ live: 'search_channel', movies: 'search_movie', series: 'search_series' }[scope]);
  const input = h('input', { type: 'search', placeholder: label, 'aria-label': label, value: typed.text, enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
  let timer = 0, turn = 0;
  const folded = new WeakMap(), key = (x) => { if (!folded.has(x)) folded.set(x, [x.n || x.name, ...(x.also || [])].map(fold).join('\n')); return folded.get(x); };
  const run = async () => {
    const q = fold(input.value.trim()), mine = ++turn;
    typed.text = input.value;
    if (q.length < 2) return body.replaceChildren(empty(t('type_to_search')));
    await fill(body, async () => {
      const list = await (scope === 'live' ? api.channels() : api.titles(kindOf(scope), ''));
      if (mine !== turn) return null;
      if (scope !== 'live' && lang === 'en') {
        let shown = 0;
        const grid = (hits) => { shown = hits.length; return lazy(h('div', { class: 'grid' }), hits, (x) => poster(x), 48); };
        const hits = await english.search(kindOf(scope), input.value.trim(), list, (some) => { if (mine === turn) body.replaceChildren(grid(some)); });
        return mine !== turn || (shown && shown === hits.length) ? null : hits.length ? grid(hits) : empty(t('no_results', input.value.trim()));
      }
      const words = q.split(/\s+/), hits = list.filter((x) => words.every((w) => key(x).includes(w)));
      const starts = (x) => `\n${key(x)}`.includes(`\n${q}`);
      hits.sort((a, b) => starts(b) - starts(a)); // primero lo que empieza así
      if (!hits.length) return empty(t('no_results', input.value.trim()));
      return scope === 'live' ? lazy(h('div', { class: 'rows' }), hits, (c) => row(c, () => setQueue(t('search'), hits))) : lazy(h('div', { class: 'grid' }), hits, (x) => poster(x), 48);
    }, body.querySelector('.rows,.grid') ? [...body.children] : [loading()]);
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 220); });
  run();
  return { keep: true, title: t('search'), ready: () => !typed.text && input.focus(), el: h('div', null, h('div', { class: 'stick' },
    h('form', { class: 'searchbar', role: 'search', onsubmit: (e) => { e.preventDefault(); input.blur(); run(); } }, button('ib', 'arrow_back', t('back'), back), h('label', { class: 'find' }, icon('search'), input)),
    h('nav', { class: 'chips', 'aria-label': t('search') }, [['live', 'channels'], ['movies', 'movies'], ['series', 'series']].map(([k, n]) => h('a', { href: `#/search/${k}`, 'aria-current': k === scope ? 'page' : null, onclick: (e) => { e.preventDefault(); swap(`#/search/${k}`); } }, t(n))))), body) };
}

// ---------- Perfil ----------
function profile() {
  const s = api.current(), a = s.account || {};
  const line = (k, v) => h('div', { class: 'fact' }, h('span', null, k), h('b', null, v));
  const item = (name, text, act, value) => h(typeof act === 'string' ? 'a' : 'button', { class: 'item', ...(typeof act === 'string' ? { href: act, target: '_blank', rel: 'noopener' } : { type: 'button', onclick: act }) }, icon(name), h('span', null, text), value && h('small', null, value), icon('right', 'dimmed'));
  const language = () => picker(t('language'), [{ value: '', label: t('automatic') }, { value: 'es', label: 'Español' }, { value: 'en', label: 'English' }], langChoice(), (v) => { setLang(v); kept.clear(); sheets.clear(); talks.clear(); if (aside) aside.stale = true; render(); });
  const quality = () => picker(t('quality_of'), [{ value: '', label: t('q_auto') }, ...QUALITIES.filter((q) => !/^(1440|360)/.test(q)).map((q) => ({ value: q, label: q }))], store.quality(), (v) => {
    store.setQuality(v);
    if (aside?.speech) aside.player.regrade(); // la del cuadrito cambia ahí mismo
    render();
  });
  const out = () => {
    const d = sheet(t('sign_out_q'), h('p', { class: 'lead' }, t('sign_out_text')), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', onclick: async () => { d.close(); shut(); await api.signOut(); kept.clear(); sheets.clear(); known.clear(); talks.clear(); forget(); setQueue('', []); typed.text = ''; history.replaceState({ i: at }, '', '#/'); render(); } }, t('sign_out')), h('button', { type: 'button', class: 'btn ghost', onclick: () => d.close() }, t('cancel'))));
  };
  return { tab: 'profile', title: t('profile'), el: h('div', null, h('div', { class: 'stick' }, topbar(t('profile'))),
    h('section', { class: 'card' }, h('div', { class: 'who' }, h('span', { class: 'face' }, icon('person')), h('div', null, h('strong', null, s.user), h('span', { class: 'live-dot' }, t('active')))), line(t('expires'), a.exp ? api.date(a.exp) : t('never')), a.max && a.max !== '0' && line(t('devices'), a.max)),
    h('section', { class: 'items' }, item('language', t('language'), language, lang === 'es' ? 'Español' : 'English'), item('hd', t('quality_of'), quality, store.quality() || t('q_auto')),
      IOS && standalone() && item('pip', t('pip'), outside), item('refresh', t('refresh'), async () => { await api.refreshAll(); kept.clear(); sheets.clear(); talks.clear(); forget(); toast(t('refreshed')); }),
      !standalone() && item(PC ? 'screen' : 'phone', t('install'), install), item('chat', t('help'), whatsapp(t('wa_help')), PHONE), item('logout', t('sign_out'), out)),
    h('p', { class: 'ver' }, `Husky TV · ${t('version', VERSION)}`), english.credited() && h('p', { class: 'ver' }, 'English titles and posters from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.')) };
}

// ---------- Navegación ----------
const kept = new Map(); // las pantallas anteriores siguen vivas: al regresar quedan donde estaban
let page = null, at = 0;

function build() {
  const [a = '', b, c, d] = location.hash.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (a === 'live') return desk() ? channel('', b || '') : live(b);
  if (a === 'channel' && b) return channel(b);
  if (a === 'movies' || a === 'series') return b ? category(a, b) : catalog(a);
  if (a === 'movie' && b) return detail('movie', b);
  if (a === 'serie' && b) return detail('series', b);
  if (a === 'play' && c) return watch(b === 'movie' ? 'movie' : 'series', c, d);
  if (a === 'search') return search(['live', 'movies', 'series'].includes(b) ? b : 'live');
  if (a === 'profile') return profile();
  return home();
}

const tabs = document.getElementById('tabs');
function drawTabs(on) {
  tabs.replaceChildren(...[['home', 'home', '#/'], ['live', 'live_tv', '#/live'], ['movies', 'movie', '#/movies'], ['series', 'video_library', '#/series'], ['profile', 'person', '#/profile']]
    .map(([k, i, href]) => h('a', { href, 'aria-current': k === on ? 'page' : null, onclick: (e) => { if (k === 'live' && page.desk) return e.preventDefault(); if (location.hash === href || (k === 'home' && !location.hash)) { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); } } }, icon(i), h('span', null, t(k)))));
}

function render(fresh = true) {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  const signed = api.current() && !api.current().locked, old = page;
  if (old) { old.y = scrollY; old.hide?.(); old.el.remove(); }
  if (fresh) kept.delete(at);
  if (!signed) shut();
  // De vuelta al video del cuadrito: es la misma pantalla, y el video ni se entera
  const big = aside && !aside.stale && !startOver && aside.hash === location.hash ? aside : null;
  if (big) aside = null;
  page = big || (signed && kept.get(at)) || (signed ? build() : login());
  const again = big || (kept.has(at) && kept.get(at) === page);
  if (page.keep) kept.set(at, page);
  document.getElementById('boot')?.remove();
  root.append(page.el);
  big?.player.small(false);
  if (again) page.show?.();
  document.title = `${page.title} · Husky TV`;
  document.body.className = page.bare ? 'bare' : page.full ? `full ${page.dark ? 'dark' : ''} ${page.desk ? 'desk' : ''}` : page.over ? 'over' : '';
  navidad(page);
  tabs.hidden = !!(page.bare || (page.full && !page.desk));
  if (!tabs.hidden) drawTabs(page.tab || (page.title === t('home') ? 'home' : ''));
  scrollTo(0, again ? page.y : 0);
  page.ready?.();
}

addEventListener('hashchange', () => {
  const i = history.state?.i;
  if (page) page.y = scrollY;
  if (i == null) {
    // Pantalla nueva: lo que había "adelante" ya no existe
    for (const k of kept.keys()) if (k > at) kept.delete(k);
    at++;
    history.replaceState({ i: at }, '');
    render();
  } else { at = i; render(false); }
});
if (history.state?.i != null) at = history.state.i; else history.replaceState({ i: 0 }, '');
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
document.documentElement.lang = lang;
render();
// La letra se pide después de pintar: si Google tarda, la app abre igual
document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,100..118,400..900;1,100..118,400..900&display=swap' }));

// Al hacer la ventana más ancha o más angosta cambia la vista; lo que se está viendo no se corta
if (PC) wide.addEventListener('change', () => { kept.clear(); if (!page.player && !aside) render(); });

// La cuenta se revisa al abrir y al volver a la app: si venció, se avisa
let checked = 0;
async function recheck() {
  if (!api.current() || api.current().locked || Date.now() - checked < 30 * 60e3) return;
  checked = Date.now();
  try { await api.recheck(); page.warn?.(); } catch (e) { fail(e); }
}
recheck();
document.addEventListener('visibilitychange', () => !document.hidden && recheck());

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

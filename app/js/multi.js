/**
 * Multivista: hasta 4 canales en vivo a la vez, uno grande con sonido y los demás a un lado. Aquí está la charola donde
 * se van juntando y la pantalla donde se ven. Cada canal cuenta como un equipo conectado en la cuenta.
 */
import { HLS_URL, HLS_HASH, WHATSAPP } from './config.js';
import { t } from './i18n.js';
import { icon } from './icons.js';
import { h, button, picture, script, sheet, toast, loading, empty, problem } from './ui.js';
import * as api from './api.js';
import * as store from './store.js';
import { APPLE } from './player.js';

const MAX = 4, GAP = 4;
let nav = null; // go(hash), back() y list(): lo pone main.js
export const setup = (n) => { nav = n; };

// Los 4 videos son siempre los mismos: el iPhone solo deja sonar a los que ya recibieron un toque de la persona
const videos = Array.from({ length: MAX }, () => { const v = h('video', { playsinline: true, 'webkit-playsinline': true, preload: 'auto' }); v.muted = true; return v; });
const arm = () => videos.forEach((v) => !v.hasAttribute('src') && v.load());

// ---------- Escoger los canales ----------
let on = false, here = false, forced = false, picked = []; // se está escogiendo; se ve una lista de canales; sin hacer caso del límite; los canales, el primero va en grande
const allowed = () => Number(api.current()?.account?.max) || MAX;
const limit = () => (forced ? MAX : Math.min(MAX, allowed()));
export const picking = () => on;

/** La cuenta no da para tantos canales: lo explica y ofrece pedir más. [then]: qué sigue si de todos modos se quiere probar. */
function ask(then) {
  const n = allowed(), d = sheet(n > 1 ? t('m_limit_n', n) : t('m_limit_1'), h('p', { class: 'lead' }, t('m_limit')), h('div', { class: 'acts' },
    h('a', { class: 'btn', href: `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(t('wa_more'))}`, target: '_blank', rel: 'noopener' }, icon('chat'), t('m_ask')),
    h('button', { type: 'button', class: 'btn ghost', onclick: () => { forced = true; d.close(); then(); } }, t('m_try'))));
}

/** Empieza a escoger. [list]: los que ya van puestos. */
export function open(list = []) {
  const begin = () => { on = true; picked = list.slice(0, MAX); nav.list(); draw(); };
  if (limit() < 2) ask(begin); else begin();
}
export function quit() { on = false; picked = []; draw(); }
/** [yes]: la pantalla de ahora es una lista de canales. */
export function show(yes) { here = yes; draw(); }

export function toggle(c) {
  const i = picked.findIndex((x) => x.id === c.id), add = () => { picked.push(c); draw(); };
  if (i >= 0) { picked.splice(i, 1); draw(); } else if (picked.length >= MAX) toast(t('m_full', MAX)); else if (picked.length >= limit()) ask(add); else add();
}
/** Le pone a un canal de la lista su número, si ya se escogió. */
export function tag(row) {
  const n = on ? picked.findIndex((c) => c.id === row.dataset.ch) + 1 : 0;
  row.classList.toggle('sel', n > 0);
  row.querySelector('.pick').replaceChildren(n ? String(n) : icon('plus'));
}

const tray = h('section', { id: 'tray', hidden: true });
document.body.append(tray);
const slot = (c, i, n, max) => (c
  ? h('button', { type: 'button', class: 'slot', 'aria-label': t('m_remove', c.n), onclick: () => toggle(c) }, picture(c.l, c.n, 'logo'), h('i', null, i + 1), icon('close', 'sx'))
  : i >= max ? h('button', { type: 'button', class: 'slot lock', 'aria-label': t('m_ask'), onclick: () => ask(draw) }, icon('lock'))
    : h('span', { class: `slot ${i === n ? 'next' : ''}`, 'aria-hidden': 'true' }, i === n ? icon('plus') : i + 1));

function draw() {
  const yes = on && here, n = picked.length, max = limit();
  tray.hidden = !yes;
  document.documentElement.classList.toggle('escoge', yes);
  document.querySelectorAll('.row[data-ch]').forEach(tag);
  if (!yes) return;
  const last = n ? [] : store.multi();
  tray.setAttribute('aria-label', t('multi'));
  tray.replaceChildren(
    h('div', { class: 'tray-top' }, h('strong', null, t('multi')), h('span', { role: 'status' }, n > 1 ? t('m_count', n, max) : t(n ? 'm_one' : max > 2 ? 'm_pick' : 'm_two', max)),
      last.length > 1 && h('button', { type: 'button', class: 'again', onclick: () => repeat(last) }, icon('refresh'), t('m_last')), button('ib', 'close', t('cancel'), quit)),
    h('div', { class: 'tray-in' }, h('div', { class: 'slots' }, Array.from({ length: MAX }, (_, i) => slot(picked[i], i, n, max))),
      h('button', { type: 'button', class: 'btn', disabled: n < 2, onclick: watch }, icon('play_arrow'), t('m_go'))));
}
async function repeat(ids) {
  const all = await api.channels().catch(() => []);
  if (!on || picked.length) return;
  picked = ids.map((id) => all.find((c) => c.id === id)).filter(Boolean).slice(0, limit());
  draw();
}
function watch() {
  arm();
  on = false;
  nav.go(`#/multi/${picked.map((c) => c.id).join(',')}`);
}

// ---------- Acomodo ----------
/** Dónde va cada canal en un espacio de [W] por [H]; el primero es el grande. [even]: todos iguales. side: el ancho del video, con su nombre a un lado. */
export function plan(n, W, H, even) {
  const wide = W > H * 1.15, fit = (w, hh) => Math.min(w, (hh * 16) / 9), out = [], put = (x, y, w, more) => out.push({ x, y, w, h: (w * 9) / 16, ...more }), k = n - 1;
  if (even || n < 2) {
    const cols = wide && n > 1 ? 2 : 1, rows = Math.ceil(n / cols), w = fit((W - GAP * (cols - 1)) / cols, (H - GAP * (rows - 1)) / rows), hh = (w * 9) / 16, top = wide ? (H - rows * hh - GAP * (rows - 1)) / 2 : 0;
    for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), across = Math.min(cols, n - r * cols); put((W - across * w - GAP * (across - 1)) / 2 + (i % cols) * (w + GAP), top + r * (hh + GAP), w); }
  } else if (wide) { // el grande a la izquierda y los demás en una columna
    const sh = Math.min((H - GAP * (k - 1)) / k, H / [2.2, 2.5, 3][k - 1]), sw = (sh * 16) / 9, mw = fit(W - sw - GAP, H), x = (W - mw - GAP - sw) / 2, top = (H - k * sh - GAP * (k - 1)) / 2;
    put(x, (H - (mw * 9) / 16) / 2, mw);
    for (let i = 0; i < k; i++) put(x + mw + GAP, top + i * (sh + GAP), sw);
  } else { // celular parado: el grande arriba y los demás en renglones, con su nombre
    const mw = fit(W, H * 0.6), top = (mw * 9) / 16 + 2 * GAP, w = Math.min(W * 0.54, (((H - top - GAP * (k - 1)) / k) * 16) / 9);
    put((W - mw) / 2, 0, mw);
    for (let i = 0; i < k; i++) out.push({ x: 0, y: top + i * ((w * 9) / 16 + GAP), w: W, h: (w * 9) / 16, side: w });
  }
  return out;
}

// ---------- Verlos juntos ----------
/** La pantalla con los canales. [ids]: el primero va en grande y es el que suena. */
export function view(ids) {
  const off = new AbortController(), short = matchMedia('(orientation: landscape) and (max-height: 540px)');
  let tiles = [], order = [], gone = false, quiet = false, even = store.multiEven(), fade = 0, epg = 0, noes = []; // noes: los cortes de uno mientras los demás seguían bien
  const box = h('div', { class: 'mtiles' }, loading());
  const tool = (name, label, act) => h('button', { type: 'button', class: 'pb wide', onclick: act }, icon(name), h('span', null, label));
  const loud = tool('audio', t('m_mute'), () => { quiet = !quiet; sound(); reveal(); }), shape = tool('grid', '', () => { even = !even; store.setMultiEven(even); place(); reveal(); });
  const full = document.body.requestFullscreen && tool('full', t('full'), async () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    try { await el.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* el celular no deja girar */ }
  });
  const el = h('div', { class: 'multi on' }, h('div', { class: 'mbar' }, button('pb', 'arrow_back', t('back'), nav.back), h('strong', null, t('multi'))), box,
    h('div', { class: 'mtools tools' }, loud, shape, tool('swap', t('m_edit'), () => open(order.map((i) => tiles[i].c))), full));

  const face = (b, name, label) => { b.firstChild.replaceWith(icon(name)); b.lastChild.textContent = label; };
  /** Los botones salen al tocar y se van solos; con el celular parado hay lugar y se quedan. */
  function reveal() { el.classList.add('on'); clearTimeout(fade); fade = setTimeout(() => el.classList.remove('on'), 4000); }
  const front = () => tiles[order[0]], over = () => tiles.length > allowed();

  function place() {
    if (!tiles.length || !box.clientWidth) return;
    const spots = plan(tiles.length, box.clientWidth, box.clientHeight, even);
    order.forEach((i, k) => {
      const s = spots[k], e = tiles[i].el;
      for (const [p, v] of [['left', s.x], ['top', s.y], ['width', s.w], ['height', s.h]]) e.style[p] = `${v}px`;
      e.style.setProperty('--vw', s.side ? `${s.side}px` : '100%');
      e.classList.toggle('side', !!s.side);
      e.classList.toggle('main', !k);
    });
    el.classList.toggle('even', even);
    shape.hidden = tiles.length < 2;
    face(shape, even ? 'multi' : 'grid', t(even ? 'm_big' : 'm_even'));
  }
  /** Suena solo el grande. Primero se callan los demás: el iPhone no deja que suenen dos. */
  function sound() {
    for (const x of tiles) if (x !== front() || quiet) x.v.muted = true;
    if (!quiet && front()) front().v.muted = false;
    for (const x of tiles) x.el.classList.toggle('loud', x === front() && !quiet);
    face(loud, quiet ? 'mute' : 'audio', t(quiet ? 'm_unmute' : 'm_mute'));
  }
  const save = () => { const list = order.map((i) => tiles[i].c.id), hash = `#/multi/${list.join(',')}`; store.setMulti(list); history.replaceState(history.state, '', hash); };

  function press(x) {
    if (x === front()) {
      if (x.v.paused && x.v.hasAttribute('src')) x.v.play().catch(() => {});
      return short.matches && el.classList.contains('on') ? el.classList.remove('on') : reveal();
    }
    const k = order.indexOf(tiles.indexOf(x));
    [order[0], order[k]] = [order[k], order[0]];
    place();
    sound();
    save();
    reveal();
  }
  function remove(x) {
    x.stop();
    const i = tiles.indexOf(x);
    tiles.splice(i, 1);
    order = order.filter((n) => n !== i).map((n) => (n > i ? n - 1 : n));
    x.el.remove();
    if (tiles.length < 2) { const id = tiles[0].c.id; return nav.swap(`#/channel/${id}`); } // queda uno: ya es un canal normal
    place();
    sound();
    save();
  }

  function tile(c, v) {
    let hls = null, tries = 0, turn = 0, timer = 0, last = -1, moved = 0, steady = 0, live = false; // live: debe estar corriendo
    const note = h('div', { class: 'mnote', role: 'status' }), now = h('small');
    const hit = h('button', { type: 'button', class: 'mhit', 'aria-label': c.n, onclick: () => press(x) });
    const x = { c, v, now, start, stop, watch, fine: () => live && !v.paused && steady > 0 && Date.now() - moved < 3000, el: h('div', { class: 'mv wait' }, h('div', { class: 'mbox' }, v, h('span', { class: 'ring' }), h('span', { class: 'mname' }, icon('audio'), h('b', null, c.n))), hit,
      h('div', { class: 'minfo' }, h('strong', null, c.n), now), note, button('pb mx', 'close', t('m_remove', c.n), () => remove(x))) };
    const hear = (names, fn) => names.split(' ').forEach((n) => v.addEventListener(n, () => live && fn(), { signal: off.signal }));

    function stop() {
      turn++;
      live = false;
      clearTimeout(timer);
      hls?.destroy();
      hls = null;
      if (v.hasAttribute('src')) { v.removeAttribute('src'); v.load(); } // suelta la conexión
    }
    async function start() {
      stop();
      const mine = turn, url = api.liveUrl(c.id);
      x.el.classList.remove('bad');
      x.el.classList.add('wait');
      note.replaceChildren();
      moved = Date.now(); last = -1; steady = 0; live = true;
      if (APPLE) v.src = url;
      else {
        let Hls;
        try { Hls = await script(HLS_URL, HLS_HASH, 'Hls'); } catch { if (mine === turn) lost(0); return; }
        if (mine !== turn) return;
        // Son varios a la vez: cada uno guarda poco, y los chicos piden la calidad que les cabe
        hls = new Hls({ startPosition: -1, backBufferLength: 0, maxBufferLength: 12, maxMaxBufferLength: 20, maxBufferSize: 16e6, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 10, capLevelToPlayerSize: true, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 2, fragLoadingMaxRetry: 3 });
        let fixes = 0;
        hls.on(Hls.Events.ERROR, (_, d) => {
          if (!d.fatal || mine !== turn) return;
          if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !/codec/i.test(d.details) && fixes++ < 2) { hls.recoverMediaError(); return void v.play().catch(() => {}); }
          if (d.type === Hls.ErrorTypes.MEDIA_ERROR) return give(-1);
          lost(d.response?.code ?? 0);
        });
        hls.loadSource(url);
        hls.attachMedia(v);
      }
      play();
    }
    const play = () => v.play().catch((e) => {
      if (e.name !== 'NotAllowedError' || v.muted) return;
      quiet = true; // el celular no dejó que sonara sin un toque: arranca en silencio y el botón de sonido lo pone
      sound();
      v.play().catch(() => {});
    });
    async function lost(status) {
      const mine = turn;
      if (!status) {
        const ctl = new AbortController(), limit = setTimeout(() => ctl.abort(), 7000);
        try { status = (await fetch(api.liveUrl(c.id), { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })).status; } catch { status = 0; } finally { clearTimeout(limit); ctl.abort(); }
        if (mine !== turn) return;
        if (status < 300) status = 0;
      }
      const no = status === 401 || status === 403;
      if (tiles.some((y) => y !== x && y.fine())) noes.push({ at: Date.now(), x });
      noes = noes.filter((n) => Date.now() - n.at < 180e3);
      // Hay servidores que para abrir un canal cierran otro: si se insistiera, se cortarían entre ellos sin parar
      if (noes.length > 3 && new Set(noes.map((n) => n.x)).size > 1) return give(403);
      if (tries >= (over() ? (no ? 0 : 1) : no || status === 404 ? 1 : 4)) return give(status);
      x.el.classList.add('wait');
      timer = setTimeout(start, [1200, 2500, 5000, 8000][tries++]);
    }
    function give(status) {
      stop();
      const no = status === 401 || status === 403, again = () => { tries = 0; noes = []; start(); };
      x.el.classList.remove('wait');
      x.el.classList.add('bad');
      note.replaceChildren(h('p', null, t(no ? 'm_refused' : status === -1 ? 'm_format' : status === 429 || status > 499 ? 'm_busy' : navigator.onLine === false ? 'm_offline' : 'm_dead')),
        h('button', { type: 'button', class: 'btn small', onclick: no && over() ? () => ask(again) : again }, t(no && over() ? 'm_why' : 'retry')));
    }
    /** Cada segundo: si la imagen no se mueve, se vuelve a abrir. */
    function watch() {
      if (!live || document.hidden) return;
      if (v.currentTime !== last) { last = v.currentTime; moved = Date.now(); if (++steady === (over() ? 180 : 20)) tries = 0; } else if (Date.now() - moved > 14000) { moved = Date.now(); lost(0); }
    }
    hear('playing', () => x.el.classList.remove('wait'));
    hear('waiting', () => x.el.classList.add('wait'));
    hear('error', () => APPLE && v.error && lost(0));
    hear('ended', () => lost(0));
    hear('pause', () => v.muted && setTimeout(() => live && !document.hidden && v.paused && v.play().catch(() => {}), 300)); // aquí nadie los pausa: fue el celular
    return x;
  }

  /** Lo que pasa ahora en cada canal. Es un extra: se pide al final y con calma. */
  async function programs() {
    for (const x of [...tiles]) {
      if (gone) return;
      try { const [p] = await api.guide(x.c.id); x.now.textContent = p && p.from <= Date.now() ? p.title : ''; } catch { /* sin programación se ve igual */ }
    }
    epg = setTimeout(programs, 5 * 60e3);
  }

  async function fill() {
    let all;
    try { all = await api.channels(); } catch (e) { if (!gone) box.replaceChildren(problem(e, () => { box.replaceChildren(loading()); fill(); })); return; }
    if (gone) return;
    const list = [...new Set(ids)].map((id) => all.find((c) => c.id === id)).filter(Boolean).slice(0, MAX);
    if (!list.length) return box.replaceChildren(empty(t('no_channels'), h('a', { class: 'btn', href: '#/live' }, t('live_tv'))));
    tiles = list.map((c, i) => tile(c, videos[i]));
    order = tiles.map((_, i) => i);
    box.replaceChildren(...tiles.map((x) => x.el));
    place();
    sound();
    save();
    reveal();
    // De uno en uno, y primero el grande: así el servidor no recibe todo de golpe
    [...tiles].forEach((x, i) => setTimeout(() => !gone && tiles.includes(x) && x.start(), i * 350));
    epg = setTimeout(programs, 3000);
  }
  const look = new ResizeObserver(place), clock = setInterval(() => tiles.forEach((x) => x.watch()), 1000);
  look.observe(box);
  document.addEventListener('visibilitychange', () => tiles.forEach((x, i) => (document.hidden ? x.stop() : setTimeout(() => !gone && !document.hidden && x.start(), i * 350))), { signal: off.signal });
  addEventListener('online', () => tiles.forEach((x) => x.el.classList.contains('bad') && x.start()), { signal: off.signal });
  document.addEventListener('fullscreenchange', () => { if (full) face(full, document.fullscreenElement ? 'small' : 'full', t(document.fullscreenElement ? 'm_exit' : 'full')); if (!document.fullscreenElement) try { screen.orientation?.unlock?.(); } catch { /* sin soporte */ } }, { signal: off.signal });
  el.addEventListener('mousemove', reveal);
  fill();

  return { full: true, dark: true, tab: 'live', title: t('multi'), el, hide() {
    gone = true;
    off.abort();
    look.disconnect();
    for (const x of [fade, epg]) clearTimeout(x);
    clearInterval(clock);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    tiles.forEach((x) => x.stop());
    for (const v of videos) { v.muted = true; v.remove(); }
  } };
}

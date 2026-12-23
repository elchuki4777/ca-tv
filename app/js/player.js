/** El reproductor. iPhone usa el suyo (HLS nativo); Android usa hls.js, que se descarga solo la primera vez. */
import { HLS_URL, HLS_HASH, VERSION } from './config.js';
import { t } from './i18n.js';
import { icon } from './icons.js';
import { h, button, script, sheet, clock } from './ui.js';
import { openFile } from './audios.js';
import { describe } from './voices.js';

const ua = navigator.userAgent;
export const IOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const ANDROID = /Android/.test(ua);
const APPLE = IOS || /^Apple/.test(navigator.vendor);
const SYSTEM = `${IOS ? `iOS ${(/OS (\d+[_.]\d+)/.exec(ua) || /Version\/(\d+\.\d+)/.exec(ua) || [])[1]?.replace('_', '.') || '?'}` : ANDROID ? `Android ${(/Android (\d+)/.exec(ua) || [])[1] || '?'}` : 'PC'} · ${VERSION}`;

// Un solo <video> para toda la app: el iPhone deja arrancar solo al que la persona ya tocó una vez
const video = h('video', { playsinline: true, 'webkit-playsinline': true, 'x-webkit-airplay': 'allow', preload: 'auto' });
// El primer toque en la app le da ese permiso: así la película arranca sola aunque antes haya que buscar el idioma
addEventListener('click', () => !video.hasAttribute('src') && video.load(), { capture: true, once: true });

const hlsLib = () => script(HLS_URL, HLS_HASH, 'Hls');

/** Lista de idiomas de una película; se va llenando conforme se leen sus copias. */
export function voiceSheet(voices, onpick = () => {}) {
  const list = h('div', { class: 'opts' }), foot = h('p', { class: 'lead hintline' }), d = sheet(t('language'), list, foot);
  const draw = () => {
    if (!d.isConnected) return off();
    const all = voices.options, now = voices.current;
    list.replaceChildren(...all.map((x) => h('button', { type: 'button', class: 'opt', 'aria-pressed': String(x === now), onclick: () => { d.close(); voices.pick(x.key); onpick(x); } },
      h('span', { class: 'opt-n' }, x.name, x.sources[0].how === 'none' && h('small', null, t('in_vlc'))), icon('check', 'tick'))),
    ...(voices.busy ? [h('p', { class: 'opt wait', role: 'status' }, h('span', { class: 'ring small' }), t('more_voices'))] : []));
    foot.textContent = voices.busy ? '' : !all.length ? t('no_voices') : all.length === 1 ? t('one_voice') : '';
  };
  const off = voices.watch(draw);
  draw();
  voices.scan();
}

const vlcLink = (url) => (ANDROID
  ? `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=${url.split(':')[0]};package=org.videolan.vlc;type=video/*;end`
  : `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}`);

/**
 * live, onback, ontime(segundo, total), onended, onnext, onprev.
 * Devuelve { el, open({ url o voices, title, sub, art, start }), destroy() }: un canal trae su dirección (url), y una
 * película o episodio trae sus idiomas (voices), que dicen qué copia tocar y cómo.
 */
export function createPlayer(o) {
  let item = null, hls = null, tries = 0, fixes = 0, turn = 0, timer = 0, hideTimer = 0, from = 0;
  let src = null, file = null, blend = null, trace = []; // la copia que suena; abierta por partes; y qué falló, para el aviso
  const bad = new Set(); // formas de tocarla que este equipo no pudo
  let asleep = false, picked = false, dragging = false, moved = 0, last = -1, steady = 0, pausedAt = 0, saved = 0;
  const off = new AbortController();
  const on = (target, names, fn) => names.split(' ').forEach((n) => target.addEventListener(n, fn, { signal: off.signal }));

  // ---------- Pantalla ----------
  const title = h('strong'), sub = h('span'), spin = h('div', { class: 'ring big' }), note = h('p', { class: 'note', role: 'status' }), msg = h('div', { class: 'pmsg', role: 'alert' });
  const ten = (name, by) => { const b = button('pb', name, t(name), () => seek(by)); b.append(h('i', { 'aria-hidden': 'true' }, '10')); return b; };
  const play = button('pb main', 'pause', t('pause'), () => (video.paused ? resume() : video.pause()));
  const bar = h('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, 'aria-label': t('position') }), time = h('span', { class: 'time' });
  const audio = h('button', { type: 'button', class: 'pb wide', hidden: true, onclick: pickAudio }, icon('language'), h('span', null, t('language')));
  const fs = button('pb', 'full', t('full'), full);
  const pip = button('pb', 'pip', t('pip'), floating), air = button('pb', 'airplay', t('airplay'), () => video.webkitShowPlaybackTargetPicker());
  pip.hidden = !(document.pictureInPictureEnabled || video.webkitSupportsPresentationMode?.('picture-in-picture'));
  air.hidden = true;
  const mute = h('a', { class: 'btn small nosound', hidden: true });
  const el = h('div', { class: `player ${o.live ? 'is-live' : 'is-vod'} on` }, video, h('div', { class: 'tap', onclick: tap }), spin, note,
    h('div', { class: 'ptop' }, button('pb', 'arrow_back', t('back'), o.onback), h('div', { class: 'pname' }, title, sub), air, pip),
    h('div', { class: 'pmid' }, o.live
      ? [button('pb', 'left', t('prev_ch'), o.onprev), play, button('pb', 'right', t('next_ch'), o.onnext)]
      : [ten('back10', -10), play, ten('fwd10', 10)]),
    h('div', { class: 'pbot' }, o.live ? h('span', { class: 'onair' }, t('live')) : [bar, time], h('span', { class: 'gap' }), !o.live && o.onnext && h('button', { type: 'button', class: 'pb wide', onclick: o.onnext }, t('next_ep'), icon('right')), audio, fs), mute, msg);

  function show(ms = 3500) {
    el.classList.add('on');
    clearTimeout(hideTimer);
    if (!video.paused) hideTimer = setTimeout(() => !dragging && el.classList.remove('on'), ms);
  }
  let tapped = 0;
  function tap(e) {
    // Dos toques seguidos a un lado: 10 segundos
    const now = Date.now(), box = el.getBoundingClientRect(), side = (e.clientX - box.left) / box.width;
    if (!o.live && now - tapped < 300 && (side < 0.35 || side > 0.65)) { tapped = now; seek(side < 0.5 ? -10 : 10); return show(); }
    tapped = now;
    if (el.classList.contains('on') && !video.paused) { clearTimeout(hideTimer); el.classList.remove('on'); } else show();
  }
  const busy = (yes, text = '') => { spin.hidden = !yes; note.textContent = text; el.classList.toggle('busy', yes); };

  // ---------- Arranque y cortes ----------
  function open(next) {
    close(); item = next; tries = 0; fixes = 0; from = next.start || 0; picked = false; asleep = false; saved = 0; src = null; trace = []; bad.clear();
    title.textContent = next.title; sub.textContent = next.sub || '';
    audio.hidden = o.live; mute.hidden = true;
    msg.replaceChildren();
    el.classList.remove('bad');
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: next.title, artist: next.sub || 'Husky TV', artwork: next.art ? [{ src: next.art }] : [] });
    start();
    show(5000);
  }

  function stop() {
    turn++;
    clearTimeout(timer);
    hls?.destroy();
    hls = null;
    blend?.stop();
    blend = null;
    file?.rest();
    if (video.hasAttribute('src')) { video.removeAttribute('src'); video.load(); } // corta la conexión: la cuenta tiene un límite
  }
  const close = () => { file?.rest(); file = null; };

  function start() {
    stop();
    busy(true, tries ? t('reconnecting') : '');
    last = -1; moved = Date.now(); steady = 0;
    return o.live ? startLive(turn) : startMovie(turn);
  }

  const split = (s) => s.how === 'parts' || s.how === 'recode';
  /** Película o episodio: la copia que trae el idioma escogido, de la mejor forma que pueda este equipo. */
  async function startMovie(mine) {
    const v = item.voices, say = (text, ms) => setTimeout(() => mine === turn && busy(true, text), ms);
    const looking = say(t('finding_voice'), 1500);
    await v.ready();
    clearTimeout(looking);
    if (mine !== turn) return;
    v.pause(); // la conexión es para la película
    const next = v.source(bad), again = next && file && src?.file === next.file;
    if (!next) return give('format');
    src = next;
    if (!split(src)) { close(); video.src = src.file.url; return go(); }
    const slow = say(t('preparing'), 4000);
    try {
      if (!again) { close(); const f = await openFile(src.file.url, 25000); if (mine !== turn) return f.rest(); file = f; }
      if (!file.mixable || !file.tracks[src.index]?.ok) throw new Error('sin partes');
    } catch (e) { if (mine === turn) failed(e); return; } finally { clearTimeout(slow); }
    blend = file.mix(video, src.index, from, (e) => mine === turn && failed(e));
    go();
  }

  async function startLive(mine) {
    if (APPLE) { video.src = item.url; return go(); }
    let Hls;
    try { Hls = await hlsLib(); } catch { if (mine === turn) lost(0); return; }
    if (mine !== turn) return;
    if (!Hls.isSupported()) return give('format');
    hls = new Hls({ startPosition: -1, backBufferLength: 30, maxBufferLength: 20, maxMaxBufferLength: 60, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 12, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 3, fragLoadingMaxRetry: 4 });
    hls.on(Hls.Events.ERROR, (_, d) => {
      if (!d.fatal || mine !== turn) return;
      if (/codec/i.test(d.details)) return explain();
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && fixes++ < 3) { if (fixes > 1) hls.swapAudioCodec(); hls.recoverMediaError(); return go(); }
      lost(d.response?.code ?? 0);
    });
    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, tracks);
    hls.loadSource(item.url);
    hls.attachMedia(video);
    go();
  }

  function go() {
    video.play().catch((e) => {
      if (e.name !== 'NotAllowedError') return;
      busy(false, t('tap_play'));
      show();
    });
  }
  function resume() {
    if (el.classList.contains('bad')) return;
    // Un canal pausado mucho rato se quedó atrás: vuelve a entrar en lo que va ahora
    if (o.live && pausedAt && Date.now() - pausedAt > 25000) { tries = 0; start(); } else go();
  }

  /** Qué contesta el servidor por este video; 0 = nada. */
  async function check(url) {
    const ctl = new AbortController(), limit = setTimeout(() => ctl.abort(), 8000);
    try { return (await fetch(url, { ...(!o.live && { headers: { Range: 'bytes=0-1' } }), signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })).status; } catch { return 0; } finally { clearTimeout(limit); ctl.abort(); }
  }

  /** No se pudo abrir la película. Si el servidor sí la da, es que este equipo no la abre así: se prueba de otra forma o con otra copia. */
  async function failed(error) {
    const mine = turn, now = src, info = now.file.info;
    if (video.currentTime > 1) from = video.currentTime;
    const why = error?.message || (video.error ? `error ${video.error.code}` : '');
    busy(true, tries ? t('reconnecting') : '');
    const status = await check(now.file.url);
    if (mine !== turn) return;
    trace.push([info?.box || now.file.ext, info?.video, info?.tracks[now.index]?.codec, now.how, why.replace(/https?:\S+/g, '').slice(0, 60), status].filter((x) => x || x === 0).join(' '));
    if (status === 404) { now.file.info = { gone: true, tracks: [] }; item.voices.changed(); return start(); }
    if (status < 200 || status > 299) return lost(status);
    bad.add(now.id);
    start();
  }

  /** Se cortó: espera un poco más cada vez y, si no vuelve, explica por qué. */
  function lost(status) {
    clearTimeout(timer);
    const max = !o.live ? 3 : status === 404 ? 1 : status === 403 || status === 401 ? 2 : 5;
    if (tries >= max) return explain(status);
    if (!o.live && video.currentTime > 1) from = video.currentTime;
    busy(true, t('reconnecting'));
    timer = setTimeout(start, (status === 429 ? [3000, 6000, 12000] : [1000, 2000, 3000, 5000, 8000])[tries++]);
  }
  async function explain(status) {
    const mine = turn;
    if (!status) status = await check(o.live ? item.url : src?.file.url || item.voices.link);
    if (mine !== turn) return;
    give(status === 401 || status === 403 ? 'refused' : status === 429 || status > 499 ? 'busy' : status >= 200 && status < 300 ? 'format' : navigator.onLine === false ? 'offline' : 'down', status);
  }
  function give(why, status) {
    stop();
    busy(false);
    const url = o.live ? item.url : item.voices.link, vlc = why === 'format' || (why === 'down' && status === 0);
    const more = why === 'format' && !o.live && item.voices.options.some((x) => x !== item.voices.current && x.sources[0].how !== 'none');
    el.classList.add('bad', 'on');
    msg.replaceChildren(h('p', null, t({ refused: 'v_refused', busy: 'v_busy', format: 'v_format', offline: 'e_offline' }[why] || (o.live ? 'v_live' : 'v_movie'))),
      h('div', { class: 'acts' },
        why !== 'format' && h('button', { type: 'button', class: 'btn', onclick: () => open({ ...item, start: from }) }, icon('refresh'), t('retry')),
        more && h('button', { type: 'button', class: 'btn', onclick: pickAudio }, icon('language'), t('other_voice')),
        vlc && (IOS || ANDROID) && h('a', { class: why === 'format' && !more ? 'btn' : 'btn ghost', href: vlcLink(url) }, icon('play_arrow'), t('open_vlc')),
        vlc && IOS && h('a', { class: 'btn ghost', href: 'https://apps.apple.com/app/id650377962', target: '_blank', rel: 'noopener' }, t('get_vlc'))),
      !o.live && h('small', { class: 'trace' }, [...new Set(trace)].slice(-3).concat(SYSTEM).join(' · ')));
  }

  // ---------- Eventos del video ----------
  on(video, 'loadedmetadata', () => { if (!o.live && !blend && from > 0) video.currentTime = from; aim(); });
  on(video, 'playing', () => { busy(false); o.live ? tracks() : aim(); show(); });
  on(video, 'waiting seeking', () => video.hasAttribute('src') && !video.paused && busy(true));
  on(video, 'seeked canplay', () => video.paused && busy(false, note.textContent));
  on(video, 'play pause', () => {
    play.replaceChildren(icon(video.paused ? 'play_arrow' : 'pause'));
    play.setAttribute('aria-label', t(video.paused ? 'play' : 'pause'));
    pausedAt = video.paused ? Date.now() : 0;
    video.paused ? keep() : 0;
    show();
  });
  on(video, 'ended', () => (o.live ? lost(0) : (keep(), o.onended?.())));
  on(video, 'error', () => {
    if (!video.hasAttribute('src') || hls || !video.error) return;
    if (o.live || steady > 10) lost(0); else failed(); // si ya iba bien, solo se cortó
  });
  on(video, 'timeupdate', () => {
    if (video.currentTime !== last) { last = video.currentTime; moved = Date.now(); }
    if (!o.live && !dragging) paint(video.currentTime);
    if (Math.abs(video.currentTime - saved) > 5) keep();
  });
  on(video, 'enterpictureinpicture leavepictureinpicture', () => el.classList.toggle('floating', !!document.pictureInPictureElement));
  on(video, 'webkitplaybacktargetavailabilitychanged', (e) => { air.hidden = e.availability !== 'available'; });

  if (video.audioTracks?.addEventListener) for (const n of ['addtrack', 'change']) video.audioTracks.addEventListener(n, () => item && !video.paused && (o.live ? tracks() : aim()), { signal: off.signal }); // Safari los avisa después de empezar
  const watch = setInterval(() => {
    if (!item || asleep || video.paused || el.classList.contains('bad') || !video.hasAttribute('src')) return;
    const still = Date.now() - moved;
    if (still < 2000) {
      if (o.live && !picked && steady > 1) tracks();
      if (++steady === 20) tries = fixes = 0; // ya va bien: los próximos cortes empiezan de cero
      // Safari no dejó cambiar el audio de esta copia: se prueba de otra forma
      if (steady === 4 && src?.how === 'tracks' && (video.audioTracks?.length || 0) < 2) { bad.add(src.id); from = video.currentTime; return start(); }
      // Chrome puede mostrar la imagen y no abrir el sonido (AC3): se busca otra copia, o se ofrece VLC
      if (steady === 6 && video.webkitAudioDecodedByteCount === 0 && video.webkitVideoDecodedByteCount > 0 && ANDROID && !video.muted) {
        if (!o.live) { bad.add(src.id); if (item.voices.source(bad)) { from = video.currentTime; return start(); } }
        mute.replaceChildren(t('no_sound'));
        mute.href = vlcLink(o.live ? item.url : src.file.url);
        mute.hidden = false;
      }
    } else if (still > (o.live ? 12000 : 25000)) { moved = Date.now(); lost(0); }
  }, 1000);

  function keep() {
    if (o.live || !video.duration || !isFinite(video.duration) || !video.currentTime) return;
    saved = video.currentTime;
    o.ontime?.(video.currentTime, video.duration);
  }
  function seek(by) {
    if (!isFinite(video.duration)) return;
    video.currentTime = Math.min(video.duration - 1, Math.max(0, video.currentTime + by));
    paint(video.currentTime);
    show();
  }
  function paint(at) {
    const total = isFinite(video.duration) ? video.duration : 0, k = total ? at / total : 0;
    bar.value = Math.round(k * 1000);
    bar.style.setProperty('--k', `${k * 100}%`);
    bar.setAttribute('aria-valuetext', clock(at));
    time.textContent = total ? `${clock(at)} / ${clock(total)}` : '';
  }
  on(bar, 'input', () => { dragging = true; show(); paint((bar.value / 1000) * (video.duration || 0)); });
  on(bar, 'change', () => { dragging = false; if (isFinite(video.duration)) video.currentTime = (bar.value / 1000) * video.duration; show(); });
  on(el, 'mousemove', () => show());

  // ---------- Idioma, pantalla completa y ventana flotante ----------
  /** Safari puede empezar con otro de los audios del archivo (escoge por el idioma del iPhone): se pone el que se pidió. */
  function aim() {
    const own = [...(video.audioTracks || [])];
    if (o.live || blend || !src || own.length < 2 || own.length !== src.count || own[src.index].enabled) return;
    for (const x of own) x.enabled = x === own[src.index];
  }
  /** Se escogió otro idioma: sigue en el mismo segundo, con el audio de esta copia o con otra. */
  function change() {
    bad.clear();
    trace = [];
    tries = 0;
    const next = item.voices.source(bad);
    if (next && src && next.file === src.file && !el.classList.contains('bad')) {
      if (next.index === src.index) return;
      if (blend && split(next)) { blend.pick(next.index); src = next; return; }
      if (!blend && (video.audioTracks?.length || 0) === next.count) { src = next; return aim(); }
    }
    if (video.currentTime > 1) from = video.currentTime;
    msg.replaceChildren();
    el.classList.remove('bad');
    start();
  }
  // Canales: los audios los dice la transmisión
  function list() {
    if (hls) return hls.audioTracks.map((a, i) => ({ name: a.name, lang: a.lang, on: hls.audioTrack === i, pick: () => { hls.audioTrack = i; } }));
    const own = [...(video.audioTracks || [])];
    return own.map((a) => ({ name: a.label, lang: a.language, on: a.enabled, pick: () => { for (const x of own) x.enabled = x === a; } }));
  }
  function tracks() {
    const all = describe(list());
    audio.hidden = all.length < 2;
    if (picked || all.length < 2) return;
    picked = true;
    const now = all.find((x) => x.on), best = all.reduce((a, b) => (b.points > a.points ? b : a));
    if (best !== now && (!now || best.points > now.points)) best.pick();
  }
  function pickAudio() {
    if (!o.live) return voiceSheet(item.voices, change);
    const d = sheet(t('language'), h('div', { class: 'opts' }, describe(list()).map((x) => h('button', { type: 'button', class: 'opt', 'aria-pressed': String(x.on), onclick: () => { d.close(); picked = true; if (!x.on) x.pick(); } }, h('span', { class: 'opt-n' }, x.name), icon('check', 'tick')))));
  }
  async function full() {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (!el.requestFullscreen) return video.webkitEnterFullscreen?.(); // iPhone: solo el video puede llenar la pantalla
    try { await el.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* el celular no deja girar */ }
  }
  on(document, 'fullscreenchange', () => {
    fs.replaceChildren(icon(document.fullscreenElement ? 'small' : 'full'));
    if (!document.fullscreenElement) try { screen.orientation?.unlock?.(); } catch { /* sin soporte */ }
  });
  async function floating() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (video.requestPictureInPicture) await video.requestPictureInPicture();
      else video.webkitSetPresentationMode('picture-in-picture');
    } catch { /* aún no carga el video */ }
  }
  const outside = () => document.pictureInPictureElement || video.webkitPresentationMode === 'picture-in-picture' || video.webkitCurrentPlaybackTargetIsWireless;

  // Al salir de la app se suelta el canal: si no, la cuenta sigue contando un equipo conectado
  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      if (outside()) return;
      keep();
      if (!o.live) return video.pause();
      if (item && !el.classList.contains('bad')) { asleep = true; stop(); }
    } else if (asleep) { asleep = false; tries = 0; start(); }
  });
  on(window, 'pagehide', keep);
  on(window, 'online', () => { if (item && (el.classList.contains('bad') || tries)) open({ ...item, start: from }); });
  if (!o.live) on(document, 'keydown', (e) => { if (e.target.matches('input,button,a')) return; if (e.key === 'ArrowLeft') seek(-10); if (e.key === 'ArrowRight') seek(10); });
  on(document, 'keydown', (e) => { if (e.key === ' ' && !e.target.matches('input,button,a')) { e.preventDefault(); video.paused ? resume() : video.pause(); } });
  if ('mediaSession' in navigator) for (const [name, fn] of [['play', resume], ['pause', () => video.pause()], ['nexttrack', o.onnext || null], ['previoustrack', o.onprev || null]]) try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* sin soporte */ }

  return {
    el, open,
    destroy() {
      keep();
      off.abort();
      clearInterval(watch);
      clearTimeout(hideTimer);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
      stop();
      close();
      video.remove();
    },
  };
}

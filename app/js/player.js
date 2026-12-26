/** El reproductor. iPhone usa el suyo (HLS nativo); Android usa hls.js, que se descarga solo la primera vez. */
import { HLS_URL, HLS_HASH, VERSION } from './config.js';
import { IOS, ANDROID, PC } from './device.js';
import { t } from './i18n.js';
import { icon } from './icons.js';
import { h, button, script, sheet, clock, toast } from './ui.js';
import * as store from './store.js';
import { openFile } from './audios.js';
import { scenes } from './scenes.js';
import { describe, sharp, QUALITIES } from './voices.js';

const ua = navigator.userAgent;
const APPLE = IOS || /^Apple/.test(navigator.vendor);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const SYSTEM = `${IOS ? `iOS ${(/OS (\d+[_.]\d+)/.exec(ua) || /Version\/(\d+\.\d+)/.exec(ua) || [])[1]?.replace('_', '.') || '?'}` : ANDROID ? `Android ${(/Android (\d+)/.exec(ua) || [])[1] || '?'}` : 'PC'} · ${VERSION}`;

// Un solo <video> para toda la app: el iPhone deja arrancar solo al que la persona ya tocó una vez
const video = h('video', { playsinline: true, 'webkit-playsinline': true, 'x-webkit-airplay': 'allow', preload: 'auto' });
if (PC) { const { v, off } = store.volume(); video.volume = v; video.muted = off; }
// Al salir de la app, el iPhone pausa el video pero no a un <audio>: ahí sigue sonando lo que se estaba viendo
const sound = IOS && h('audio', { preload: 'auto' });
// El primer toque en la app les da ese permiso: así la película arranca sola aunque antes haya que buscar el idioma
addEventListener('click', () => [video, sound].forEach((m) => m && !m.hasAttribute('src') && m.load()), { capture: true, once: true });
// Y viven fuera de las pantallas: al pasar de una a otra no se mueven de lugar, que en el iPhone los cortaría
const stage = h('div', { id: 'stage' }, sound);
document.body.append(stage);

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
  voices.again();
  voices.scan();
  return d;
}

/** Calidades de una película. [now]: la que se está viendo. Lo que se escoge vale también para las demás. */
export function qualitySheet(voices, now, onpick = () => {}) {
  const list = h('div', { class: 'opts' }), foot = h('p', { class: 'lead hintline' }), d = sheet(t('quality'), list, foot);
  const draw = () => {
    if (!d.isConnected) return off();
    const all = voices.qualities, want = store.quality(), playing = now(), on = want && (playing || want);
    const others = all.length ? voices.elsewhere : [];
    const row = (key, name, text, voice) => h('button', { type: 'button', class: 'opt', 'aria-pressed': String(key === on && !voice), onclick: () => { d.close(); if (voice) voices.pick(voice); voices.prefer(key); onpick(); } }, h('span', { class: 'opt-n' }, name, h('small', null, text)), icon('check', 'tick'));
    list.replaceChildren(...(all.length ? [row('', t('q_auto'), !want && playing ? t('q_now', playing) : t('q_best')), ...QUALITIES.flatMap((q) => { const o = others.find((x) => x.q === q); return all.includes(q) ? [row(q, q, t(`q_${q}`))] : o ? [row(q, q, t('q_in', o.name), o.key)] : []; })] : []),
      ...(voices.busy ? [h('p', { class: 'opt wait', role: 'status' }, h('span', { class: 'ring small' }), t('more_q'))] : []));
    foot.textContent = voices.busy ? '' : !all.length ? t('q_none') : voices.unread ? t('q_left') : all.length + others.length === 1 ? t('q_one', all[0]) : t('q_all');
  };
  const off = voices.watch(draw);
  draw();
  voices.again();
  voices.scan();
  return d;
}

// La cuenta deja una sola conexión, y el celular abre otra por su cuenta al adelantar o cambiar de copia: si el servidor se la
// niega, de ahí en adelante las películas se tocan por partes, que solo usan una
let alone = false;

const vlcLink = (url) => (ANDROID
  ? `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=${url.split(':')[0]};package=org.videolan.vlc;type=video/*;end`
  : `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}`);

/**
 * live, onback, ontime(segundo, total), onended, onnext, onprev; onsmall (hacerlo chiquito), onbig (volver a grande),
 * onclose (cerrar el cuadrito) y oncut (se cortó).
 * open({ url o voices, title, sub, art, start }): un canal trae su dirección (url), y una película o episodio trae sus
 * idiomas (voices), que dicen qué copia tocar y cómo. small(sí o no): el mismo video, en un cuadrito a un lado.
 */
export function createPlayer(o) {
  let item = null, hls = null, tries = 0, fixes = 0, turn = 0, timer = 0, hideTimer = 0, from = 0;
  let src = null, file = null, blend = null, trace = []; // la copia que suena; abierta por partes; y qué falló, para el aviso
  const bad = new Set(); // formas de tocarla que este equipo no pudo
  let asleep = false, picked = false, dragging = false, moved = 0, last = -1, steady = 0, pausedAt = 0, saved = 0;
  let emptied = 0, backAt = 0; // cuándo se le quitó el video de adentro, y cuándo volvió la app a la pantalla
  let media = sound && document.hidden ? sound : video; // lo que está sonando: el video o, fuera de la app en el iPhone, solo su sonido
  let wants = false, held = false, chosen = ''; // va andando; lo pausó la persona, así que no arranca solo; el audio del canal que se venía oyendo
  let film = null, goal = 0, jumped = 0, stuck = 0, grown = 0, had = 0; // cuándo llegó algo más de película, y cuánto había; las escenas de esta copia, a dónde va la barra, cuándo se brincó y cuántos segundos se ha trabado
  const off = new AbortController();
  const on = (target, names, fn) => names.split(' ').forEach((n) => target.addEventListener(n, fn, { signal: off.signal }));
  /** Avisos de lo que está sonando; los del otro no cuentan. */
  const hear = (names, fn) => [video, sound].forEach((m) => m && on(m, names, () => m === media && fn()));

  // ---------- Pantalla ----------
  const title = h('strong'), sub = h('span'), spin = h('div', { class: 'ring big' }), note = h('p', { class: 'note', role: 'status' }), msg = h('div', { class: 'pmsg', role: 'alert' });
  const ten = (name, by) => { const b = button('pb', name, t(name), () => seek(by)); b.append(h('i', { 'aria-hidden': 'true' }, '10')); return b; };
  const toggle = () => (media.paused ? resume() : halt()), play = button('pb main', 'pause', t('pause'), toggle), play2 = button('pb pp', 'pause', t('pause'), toggle);
  const time = h('span', { class: 'time' }), end = h('span', { class: 'time' }), shot = h('span', { class: 'shot' }), when = h('b');
  const bar = h('div', { class: 'pbar', role: 'slider', tabindex: 0, 'aria-label': t('position'), 'aria-valuemin': 0, onpointerdown: take, onpointermove: carry, onpointerup: leave, onpointercancel: leave }, h('i'), h('div', { class: 'scene' }, shot, when), PC && h('b', { class: 'tip' }));
  const tool = (name, label, act, hidden = false) => h('button', { type: 'button', class: 'pb wide', hidden, onclick: act }, icon(name), h('span', null, label));
  const audio = tool('language', t('language'), pickAudio, true), grade = tool('hd', t('quality'), pickGrade, true), fit = tool('fit', t('fill'), () => { store.setFit(filled ? 'whole' : 'fill'); size(); }, true);
  // Instalada en el iPhone ya llena la pantalla: ahí ese botón solo abriría el reproductor del iPhone, sin idiomas ni calidad
  const fs = o.live ? button(document.body.requestFullscreen ? 'pb' : 'pb upright', 'full', t('full'), full) : tool('full', t('full'), full, !document.body.requestFullscreen && (installed || !video.webkitEnterFullscreen));
  const air = button('pb', 'airplay', t('airplay'), () => video.webkitShowPlaybackTargetPicker());
  air.hidden = true;
  // Volumen, solo en la computadora
  const hush = () => { video.muted = !video.muted; if (!video.muted && !video.volume) video.volume = 0.5; };
  const louder = (by) => { video.muted = false; video.volume = Math.min(1, Math.max(0, Math.round((video.volume + by) * 20) / 20)); };
  const level = PC && h('input', { type: 'range', min: 0, max: 1, step: 0.02, 'aria-label': t('volume'), oninput: () => { video.muted = false; video.volume = Number(level.value); }, onchange: () => level.blur() });
  const horn = PC && button('pb', 'audio', t('mute'), hush), volume = PC && h('div', { class: 'volume' }, horn, level);
  function loud() {
    const v = video.muted ? 0 : video.volume;
    level.value = v;
    level.style.setProperty('--v', `${v * 100}%`);
    horn.replaceChildren(icon(v ? 'audio' : 'hush'));
    horn.title = t(v ? 'mute' : 'unmute');
    horn.setAttribute('aria-label', horn.title);
  }
  if (PC) { loud(); on(video, 'volumechange', () => { loud(); store.setVolume(video.volume, video.muted); }); }
  const mute = h('a', { class: 'btn small nosound', hidden: true });
  const el = h('div', { class: `player ${o.live ? 'is-live' : 'is-vod'} on` }, video, h('div', { class: 'tap', onclick: tap, ondblclick: () => PC && full(), onpointerdown: hold, onpointermove: drag, onpointerup: drop, onpointercancel: drop, ontouchmove: tight }), spin, note,
    h('div', { class: 'ptop' }, button('pb', 'arrow_back', t('back'), o.onback), h('div', { class: 'pname' }, title, sub), air, button('pb', 'pip', t('mini'), shrink)),
    h('div', { class: 'pmid' }, o.live
      ? [button('pb', 'left', t('prev_ch'), o.onprev), play, button('pb', 'right', t('next_ch'), o.onnext)]
      : [ten('back10', -10), play, ten('fwd10', 10)]),
    h('div', { class: 'pbot' }, o.live ? [h('span', { class: 'onair' }, t('live')), volume, h('span', { class: 'gap' }), fit, audio, fs] : [time, bar, end, h('div', { class: 'tools' }, volume, audio, grade, fit, fs, o.onnext && tool('next', t('next_ep'), o.onnext))]), mute, msg,
    h('div', { class: 'pmini' }, h('button', { type: 'button', class: 'grow', 'aria-label': t('grow'), onclick: () => !slid && o.onbig(), onpointerdown: hold, onpointermove: drag, onpointerup: drop, onpointercancel: drop, ontouchmove: tight }), play2, button('pb px', 'close', t('close'), o.onclose)));
  stage.append(el);

  function show(ms = 3500) {
    el.classList.add('on');
    clearTimeout(hideTimer);
    if (!video.paused) hideTimer = setTimeout(() => !dragging && el.classList.remove('on'), ms);
  }
  let tapped = 0;
  function tap(e) {
    if (slid) return;
    if (PC) { toggle(); return show(); } // un clic pausa; dos, pantalla completa
    // Dos toques seguidos a un lado: 10 segundos
    const now = Date.now(), box = el.getBoundingClientRect(), side = (e.clientX - box.left) / box.width;
    if (!o.live && now - tapped < 300 && (side < 0.35 || side > 0.65)) { tapped = now; seek(side < 0.5 ? -10 : 10); return show(); }
    tapped = now;
    if (el.classList.contains('on') && !video.paused) { clearTimeout(hideTimer); el.classList.remove('on'); } else show();
  }
  const busy = (yes, text = '') => { spin.hidden = !yes; note.textContent = text; el.classList.toggle('busy', yes); };

  // ---------- Arranque y cortes ----------
  function open(next) {
    close(); item = next; tries = 0; fixes = 0; from = next.start || 0; picked = false; asleep = false; saved = 0; stuck = 0; src = null; trace = []; bad.clear(); wants = true; held = false; pausedAt = 0; chosen = '';
    next.voices?.again();
    title.textContent = next.title; sub.textContent = next.sub || '';
    audio.hidden = grade.hidden = o.live; mute.hidden = true;
    msg.replaceChildren();
    el.classList.remove('bad');
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: next.title, artist: next.sub || 'Husky TV', artwork: next.art ? [{ src: next.art }] : [] });
    start();
    show(5000);
  }

  /** Corta la conexión: la cuenta tiene un límite. */
  const empty = (m) => { if (m && m.hasAttribute('src')) { m.removeAttribute('src'); m.load(); } };
  /** [again]: enseguida se abre otra vez. En la ventana flotante, o fuera de la app, no se deja vacío ni un momento: el celular lo daría por terminado. */
  function stop(again) {
    const keepOpen = again && !hls && ((!blend && inWindow()) || media === sound);
    turn++;
    clearTimeout(soon);
    goto = null;
    emptied = Date.now();
    clearTimeout(timer);
    hls?.destroy();
    hls = null;
    blend?.stop();
    blend = null;
    file?.rest();
    if (!keepOpen) { empty(video); empty(sound); }
  }
  const close = () => { file?.rest(); file = null; };

  function start() {
    stop(true);
    busy(true, tries ? t('reconnecting') : '');
    last = -1; moved = jumped = Date.now(); steady = 0;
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
    const next = v.source(bad, alone), again = next && file && src?.file === next.file;
    if (!next) return give('format');
    src = next;
    if (film && film.url !== src.file.url) { film.close(); film = null; }
    if (!split(src)) { close(); media.src = src.file.url; return go(); }
    const slow = say(t('preparing'), 4000);
    try {
      if (!again) { close(); const f = await openFile(src.file.url, 25000); if (mine !== turn) return f.rest(); file = f; }
      if (!file.mixable || !file.tracks[src.index]?.ok) throw new Error('sin partes');
    } catch (e) { if (mine === turn) failed(e); return; } finally { clearTimeout(slow); }
    blend = file.mix(media, src.index, from, (e) => mine === turn && failed(e));
    go();
  }

  async function startLive(mine) {
    if (APPLE) { media.src = item.url; return go(); }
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
    const ask = () => { wants = false; busy(false, t('tap_play')); show(); if (media === sound) empty(sound); }; // si afuera no lo dejan sonar, no gasta la conexión
    if (held) return ask();
    const mine = media;
    mine.play().catch((e) => e.name === 'NotAllowedError' && mine === media && ask());
  }
  function halt() { held = true; media.pause(); }
  function resume() {
    if (el.classList.contains('bad')) return;
    held = false;
    // Un canal pausado mucho rato se quedó atrás: vuelve a entrar en lo que va ahora
    if ((o.live && pausedAt && Date.now() - pausedAt > 25000) || (media === sound && !sound.hasAttribute('src'))) { tries = 0; start(); } else go();
  }

  /** Qué contesta el servidor por este video; 0 = nada. */
  async function check(url) {
    const ctl = new AbortController(), limit = setTimeout(() => ctl.abort(), 8000);
    try { return (await fetch(url, { ...(!o.live && { headers: { Range: 'bytes=0-1' } }), signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })).status; } catch { return 0; } finally { clearTimeout(limit); ctl.abort(); }
  }

  /** No se pudo abrir la película. Si el servidor sí la da, es que este equipo no la abre así: se prueba de otra forma o con otra copia. */
  async function failed(error) {
    const mine = turn, now = src, info = now.file.info;
    film?.blame();
    if (media.currentTime > 1) from = media.currentTime;
    const why = error?.message || (media.error ? `error ${media.error.code}` : '');
    busy(true, tries ? t('reconnecting') : '');
    if (error?.cut) return lost(0); // se fue el internet: la copia no tiene la culpa
    const status = error?.status || (await check(now.file.url));
    if (mine !== turn) return;
    trace.push([info?.box || now.file.ext, info?.video, info?.tracks[now.index]?.codec, now.how, why.replace(/https?:\S+/g, '').slice(0, 60), status].filter((x) => x || x === 0).join(' '));
    if (status === 404) { now.file.info = { gone: true, tracks: [] }; item.voices.changed(); return start(); }
    if (status === 401 || status === 403) {
      if (error?.status) return explain(status); // por partes ya se insistió varias veces
      const other = !alone && item.voices.source(bad, true);
      if (other && split(other)) { alone = true; timer = setTimeout(start, 500); return; }
    }
    if (status < 200 || status > 299) return lost(status);
    bad.add(now.id);
    start();
  }

  /** Se cortó: espera un poco más cada vez y, si no vuelve, explica por qué. */
  function lost(status) {
    clearTimeout(timer);
    o.oncut?.();
    film?.blame();
    const max = !o.live ? 3 : status === 404 ? 1 : status === 403 || status === 401 ? 2 : 5;
    if (tries >= max) return explain(status);
    if (!o.live && media.currentTime > 1) from = media.currentTime;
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
    const text = t({ refused: 'v_refused', busy: 'v_busy', format: 'v_format', offline: 'e_offline' }[why] || (o.live ? 'v_live' : 'v_movie')), cut = text.indexOf('. ') + 1 || text.length;
    el.classList.add('bad', 'on');
    msg.replaceChildren(h('p', null, text.slice(0, cut), h('span', null, text.slice(cut))), // en el cuadrito solo cabe la primera frase
      h('div', { class: 'acts' },
        why !== 'format' && h('button', { type: 'button', class: 'btn', onclick: () => open({ ...item, start: from }) }, icon('refresh'), t('retry')),
        more && h('button', { type: 'button', class: 'btn', onclick: pickAudio }, icon('language'), t('other_voice')),
        vlc && (IOS || ANDROID) && h('a', { class: why === 'format' && !more ? 'btn' : 'btn ghost', href: vlcLink(url) }, icon('play_arrow'), t('open_vlc')),
        vlc && IOS && h('a', { class: 'btn ghost', href: 'https://apps.apple.com/app/id650377962', target: '_blank', rel: 'noopener' }, t('get_vlc'))),
      h('small', { class: 'trace', hidden: o.live }, [...new Set(trace)].slice(-3).concat(SYSTEM).join(' · ')));
  }

  // ---------- Eventos del video ----------
  hear('loadedmetadata', () => { if (!o.live && !blend && from > 0) media.currentTime = from; aim(); });
  on(video, 'loadedmetadata resize', () => {
    if (!video.videoWidth) return;
    el.style.setProperty('--ar', video.videoWidth / video.videoHeight);
    size();
    // Las etiquetas de esta copia no decían su tamaño: ya se sabe
    if (src?.file.info && !sharp(src.file.info.size)) { src.file.info.size = [video.videoWidth, video.videoHeight]; item.voices.changed(); }
  });
  on(window, 'resize', size);
  hear('playing', () => { busy(false); o.live ? tracks() : aim(); show(); });
  hear('waiting seeking', () => media.hasAttribute('src') && !media.paused && busy(true));
  // Si la parte ya estaba bajada, el iPhone no avisa que siguió ("playing"): basta con que ya tenga con qué seguir
  hear('seeked canplay', () => (media.paused ? busy(false, note.textContent) : !media.seeking && media.readyState > 2 && busy(false)));
  hear('play pause', () => {
    for (const b of [play, play2]) { b.replaceChildren(icon(media.paused ? 'play_arrow' : 'pause')); b.title = t(media.paused ? 'play' : 'pause'); b.setAttribute('aria-label', b.title); }
    wants = !media.paused;
    if (wants) held = false;
    pausedAt = wants ? 0 : Date.now();
    if (!wants) keep();
    show();
  });
  hear('ended', () => (o.live ? lost(0) : (keep(), o.onended?.())));
  hear('error', () => {
    if (!media.hasAttribute('src') || hls || !media.error) return;
    if (!o.live) return steady > 10 ? lost(0) : failed(); // si ya iba bien, solo se cortó
    // El iPhone no dice por qué falló un canal: se pregunta, para no insistir medio minuto con uno que no transmite
    const mine = turn;
    check(item.url).then((s) => mine === turn && lost(s > 299 ? s : 0));
  });
  hear('timeupdate', () => {
    if (media.currentTime !== last) {
      const step = media.currentTime - last;
      if (last >= 0 && step > 0 && step < 2 && !media.seeking && !media.paused && el.classList.contains('busy')) busy(false); // va andando: el círculo sobra
      last = media.currentTime; moved = Date.now();
    }
    if (!o.live && !dragging && goto == null) paint(media.currentTime);
    if (Math.abs(media.currentTime - saved) > 5) keep();
  });
  on(video, 'enterpictureinpicture leavepictureinpicture webkitpresentationmodechanged', () => {
    const was = el.classList.contains('floating'), now = !!inWindow();
    el.classList.toggle('floating', now);
    if (!was || now || !mini) return;
    // Se cerró porque la app volvió a abrir el video (un corte), no porque la persona quisiera
    if (Date.now() - emptied < 2500) { if (document.hidden) rest(); } else setTimeout(landed, 400);
  });
  on(video, 'webkitplaybacktargetavailabilitychanged', (e) => { air.hidden = e.availability !== 'available'; });

  for (const m of [video, sound]) if (m && m.audioTracks?.addEventListener) on(m.audioTracks, 'addtrack change', () => m === media && item && !m.paused && (o.live ? tracks() : aim())); // Safari los avisa después de empezar
  const watch = setInterval(() => {
    if (!item || asleep || media.paused || el.classList.contains('bad') || !media.hasAttribute('src')) return;
    const still = Date.now() - moved, got = ahead();
    if (got > had + 0.05 || still < 2000) grown = Date.now();
    had = got;
    const quiet = blend ? file?.quiet ?? 0 : Date.now() - grown; // cuánto lleva el servidor sin mandar nada
    if (still < 2000) {
      if (o.live && !picked && steady > 1) tracks();
      if (++steady === 20) tries = fixes = 0; // ya va bien: los próximos cortes empiezan de cero
      // Con internet lento, leer el índice de las escenas trabaría la película: se espera a tener de sobra ya bajado
      if (steady > 8 && !film && !o.live && media === video && !navigator.connection?.saveData && ahead() > 25) shots().warm();
      // Safari no dejó cambiar el audio de esta copia: se prueba de otra forma
      if (steady === 4 && media === video && src?.how === 'tracks' && (video.audioTracks?.length || 0) < 2) { bad.add(src.id); from = video.currentTime; return start(); }
      // Chrome puede mostrar la imagen y no abrir el sonido (AC3): se busca otra copia, o se ofrece VLC
      if (steady === 6 && video.webkitAudioDecodedByteCount === 0 && video.webkitVideoDecodedByteCount > 0 && (ANDROID || PC) && !video.muted) {
        if (!o.live) { bad.add(src.id); if (item.voices.source(bad)) { from = video.currentTime; return start(); } }
        mute.replaceChildren(t('no_sound'));
        if (!PC) mute.href = vlcLink(o.live ? item.url : src.file.url);
        mute.hidden = false;
      }
    } else if (still > (o.live ? 12000 : quiet > 12000 ? 12000 : blend ? 60000 : 25000)) { moved = Date.now(); lost(0); }
    // Se traba a cada rato y no es por haber brincado a otra parte: el internet no alcanza para esta calidad
    else if (!o.live && steady > 3 && Date.now() - jumped > 10000 && ++stuck > 11) {
      stuck = 0;
      const less = item.voices.ease(src?.q);
      if (less) { toast(t('q_slow', less)); change(); }
    }
  }, 1000);

  /** Cuántos segundos de película ya están bajados por delante. */
  function ahead() {
    const b = media.buffered, at = media.currentTime;
    for (let i = 0; i < b.length; i++) if (at >= b.start(i) - 0.5 && at <= b.end(i)) return b.end(i) - at;
    return 0;
  }
  function keep() {
    if (o.live || !media.duration || !isFinite(media.duration) || !media.currentTime) return;
    saved = media.currentTime;
    o.ontime?.(media.currentTime, media.duration);
  }
  // Varios toques seguidos de +10: el primero brinca, y los demás se juntan en un solo brinco para no pedirle de más al servidor
  let goto = null, soon = 0;
  function seek(by) {
    if (!isFinite(video.duration)) return;
    const to = Math.min(video.duration - 1, Math.max(0, (goto ?? video.currentTime) + by));
    clearTimeout(soon);
    if (goto == null && Date.now() - jumped > 700) jump(to);
    else { goto = to; paint(to); soon = setTimeout(() => jump(to), 350); }
    show();
  }
  function jump(to) {
    clearTimeout(soon);
    goto = null;
    jumped = grown = Date.now();
    video.currentTime = Math.min(video.duration - 1, Math.max(0, to));
    paint(video.currentTime);
  }
  function paint(at) {
    const total = isFinite(video.duration) ? video.duration : 0, k = total ? at / total : 0;
    el.style.setProperty('--k', `${k * 100}%`);
    for (const [name, v] of [['valuemax', Math.round(total)], ['valuenow', Math.round(at)], ['valuetext', clock(at)]]) bar.setAttribute(`aria-${name}`, v);
    el.classList.toggle('long', total >= 3600);
    time.textContent = total ? clock(at) : '';
    end.textContent = total ? clock(total) : '';
  }
  on(el, 'mousemove', () => show());

  // ---------- La barra: se toca o se arrastra en cualquier parte, y arriba sale la escena de ese momento ----------
  const shots = () => (film ||= scenes(src.file.url, () => dragging && scene()));
  function scene() {
    when.textContent = clock(goal);
    const got = src && shots().look(goal);
    shot.hidden = !film?.works && !got;
    if (got && shot.firstChild !== got.el) shot.replaceChildren(got.el);
    shot.classList.toggle('far', !got || got.far);
  }
  function take(e) {
    if (!e.isPrimary || e.button || !video.duration || !isFinite(video.duration)) return;
    bar.setPointerCapture(e.pointerId);
    dragging = true;
    shot.replaceChildren();
    el.classList.add('scrub');
    carry(e);
  }
  function carry(e) {
    if (!dragging) return hint(e);
    const box = bar.getBoundingClientRect();
    goal = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * video.duration;
    paint(goal);
    scene();
  }
  /** Con el ratón encima de la barra se dice la hora de ese punto. */
  function hint(e) {
    if (!PC || !isFinite(video.duration)) return;
    const box = bar.getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    bar.style.setProperty('--h', `${k * 100}%`);
    bar.lastChild.textContent = clock(k * video.duration);
  }
  function leave(e) {
    if (!dragging) return;
    dragging = false;
    film?.rest();
    el.classList.remove('scrub');
    if (e.type === 'pointerup') jump(goal); else paint(video.currentTime);
    show();
  }

  // ---------- Tamaño: la imagen completa, o llenando la pantalla del celular ----------
  let filled = false;
  /** Llenar recorta la orilla. Si nadie ha escogido, se llena solo cuando casi no se pierde nada, como en las películas anchas. */
  function size() {
    const a = video.videoWidth / video.videoHeight, b = el.clientWidth / el.clientHeight, cut = 1 - Math.min(a / b, b / a);
    const able = !mini && el.clientWidth > el.clientHeight && cut > 0.015;
    filled = able && (store.fit() || (cut < 0.12 ? 'fill' : 'whole')) === 'fill';
    video.classList.toggle('fill', filled);
    fit.hidden = !able;
    fit.lastChild.textContent = t(filled ? 'whole' : 'fill');
  }

  // ---------- Idioma, pantalla completa y ventana flotante ----------
  /** Safari puede empezar con otro de los audios del archivo (escoge por el idioma del iPhone): se pone el que se pidió. */
  function aim() {
    const own = [...(media.audioTracks || [])];
    if (o.live || blend || !src || own.length < 2 || own.length !== src.count || own[src.index].enabled) return;
    for (const x of own) x.enabled = x === own[src.index];
  }
  /** Se escogió otro idioma: sigue en el mismo segundo, con el audio de esta copia o con otra. */
  function change() {
    bad.clear();
    trace = [];
    tries = 0;
    held = false;
    const next = item.voices.source(bad, alone);
    if (next && src && next.file === src.file && !el.classList.contains('bad')) {
      if (next.index === src.index) return;
      if (blend && split(next)) { blend.pick(next.index); src = next; return; }
      if (!blend && (media.audioTracks?.length || 0) === next.count) { src = next; return aim(); }
    }
    if (media.currentTime > 1) from = media.currentTime;
    msg.replaceChildren();
    el.classList.remove('bad');
    start();
  }
  /** Se escogió otra calidad fuera del reproductor: primero se busca la copia que la tenga. */
  async function regrade() {
    const mine = turn;
    await item.voices.ready();
    if (mine !== turn) return;
    item.voices.pause();
    change();
  }
  // Canales: los audios los dice la transmisión
  function list() {
    if (hls) return hls.audioTracks.map((a, i) => ({ name: a.name, lang: a.lang, on: hls.audioTrack === i, pick: () => { hls.audioTrack = i; } }));
    const own = [...(media.audioTracks || [])];
    return own.map((a) => ({ name: a.label, lang: a.language, on: a.enabled, pick: () => { for (const x of own) x.enabled = x === a; } }));
  }
  function tracks() {
    const all = describe(list());
    audio.hidden = all.length < 2;
    if (picked || all.length < 2) return;
    picked = true;
    const now = all.find((x) => x.on), same = all.find((x) => x.name === chosen), best = same || all.reduce((a, b) => (b.points > a.points ? b : a));
    if (best !== now && (!now || same || best.points > now.points)) best.pick();
  }
  /** La calidad de lo que se está viendo. */
  const gradeNow = () => sharp(src?.file.info?.size) || src?.q || '';
  function pickGrade() { lend(qualitySheet(item.voices, gradeNow, change)); }
  /**
   * Con la lista [d] abierta se leen las copias que falten. Si la cuenta solo deja una conexión, la película se la presta
   * un momento; si no, diría que solo hay una calidad. Al terminar sigue en el mismo segundo.
   */
  function lend(d) {
    const v = item.voices, parts = blend && file;
    let mine = 0, limit = 0;
    const back = () => {
      if (!mine) return;
      const same = mine === turn;
      mine = 0;
      clearTimeout(limit);
      if (parts) return parts.lend(false);
      if (same) start();
    };
    const off = v.watch(() => {
      if (!v.busy) { back(); if (!d.open) off(); return; }
      if (mine || !v.refused || !d.open || el.classList.contains('bad')) return;
      if (parts) parts.lend(true);
      else { if (media.currentTime > 1) from = media.currentTime; stop(); busy(true); }
      mine = turn;
      limit = setTimeout(() => { v.pause(); back(); }, 12000);
    });
    d.addEventListener('close', () => { off(); if (mine) v.pause(); back(); });
  }
  function pickAudio() {
    if (!o.live) return lend(voiceSheet(item.voices, change));
    const d = sheet(t('language'), h('div', { class: 'opts' }, describe(list()).map((x) => h('button', { type: 'button', class: 'opt', 'aria-pressed': String(x.on), onclick: () => { d.close(); picked = true; if (!x.on) x.pick(); } }, h('span', { class: 'opt-n' }, x.name), icon('check', 'tick')))));
  }
  async function full() {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (!el.requestFullscreen) return video.webkitEnterFullscreen?.(); // iPhone: solo el video puede llenar la pantalla
    try { await el.requestFullscreen({ navigationUI: 'hide' }); if (!PC) await screen.orientation?.lock?.('landscape'); } catch { /* el celular no deja girar */ }
  }
  on(document, 'fullscreenchange', () => {
    fs.firstChild.replaceWith(icon(document.fullscreenElement ? 'small' : 'full'));
    if (!document.fullscreenElement) try { screen.orientation?.unlock?.(); } catch { /* sin soporte */ }
  });
  const inWindow = () => document.pictureInPictureElement || video.webkitPresentationMode === 'picture-in-picture';
  // Con la app instalada en el iPhone, Safari dice que sí hay ventana flotante pero no la abre: solo esta pregunta no miente, y ya con el video cargado
  const floats = () => (video.webkitSupportsPresentationMode ? video.webkitSupportsPresentationMode('picture-in-picture') : !!document.pictureInPictureEnabled);
  /** Chiquito: en la ventana flotante del celular, que sigue aunque se salga de la app. Si no tiene, en el cuadrito de aquí. */
  async function shrink() {
    if (floats() && !inWindow() && !el.classList.contains('bad')) {
      const asked = (async () => (video.requestPictureInPicture ? video.requestPictureInPicture() : video.webkitSetPresentationMode('picture-in-picture')))();
      await Promise.race([asked.catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))]); // si todavía no carga el video, queda el cuadrito
    }
    o.onsmall(!floats());
  }
  /** Se cerró la ventana flotante. Su X y su botón de agrandar avisan igual: lo que los separa es si la app volvió a la pantalla. */
  function landed(tries = 4) {
    if (!mini || inWindow()) return;
    if (document.hidden) { if (tries) setTimeout(() => landed(tries - 1), 250); else o.onclose(); return; } // la cerró estando afuera
    if (Date.now() - backAt < 4000) { o.onbig(); held = false; return go(); } // vino a verlo en grande
    // Estaba en la app: queda el cuadrito de aquí en pausa, por si lo quería agrandar. Si no lo toca, se quita solo
    halt();
    setTimeout(() => mini && video.paused && !inWindow() && o.onclose(), 8000);
  }
  const outside = () => inWindow() || video.webkitCurrentPlaybackTargetIsWireless;

  // ---------- El cuadrito ----------
  let mini = false, grab = null, slid = false, flight = null; // slid: el dedo arrastró, así que ese toque no cuenta como toque
  /** Lleva la imagen desde donde estaba ([was]) hasta donde quedó. */
  function fly(was) {
    const now = el.getBoundingClientRect(), fit = (r) => Math.min(r.width / 16, r.height / 9), k = fit(was) / fit(now), mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
    if (!(k > 0 && k < 99) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const [x, y] = mid(was), [x2, y2] = mid(now);
    flight = el.animate([{ transform: `translate(${x - x2}px, ${y - y2}px) scale(${k})` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .3, 1)' });
  }
  function small(yes) {
    if (mini === yes) return;
    const was = el.getBoundingClientRect(), whole = document.fullscreenElement;
    if (whole) document.exitFullscreen().catch(() => {});
    mini = yes;
    el.style.translate = '';
    el.classList.toggle('mini', yes);
    document.documentElement.classList.toggle('con-mini', yes);
    size();
    if (item && !whole && !inWindow()) fly(was);
    if (yes) return;
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); else if (inWindow()) video.webkitSetPresentationMode('inline');
    show();
  }
  /** Al soltarlo queda pegado al lado más cercano, a la altura donde se dejó; ahí sale también la próxima vez. */
  function place(was) {
    const set = (k, v) => stage.style.setProperty(k, v), top = () => el.getBoundingClientRect().top;
    set('--x', was.left + was.width / 2 > innerWidth / 2 ? 1 : 0);
    set('--y', 1);
    const high = top();
    set('--y', 0);
    const low = top();
    if (low > high) set('--y', Math.min(1, Math.max(0, (low - was.top) / (low - high))));
  }
  // El cuadrito se arrastra a donde no estorbe; en grande, jalar el video hacia abajo lo hace chiquito
  function hold(e) {
    slid = false;
    if (PC && !mini) return; // con el ratón, jalar el video no lo hace chiquito
    if (!e.isPrimary || e.button || (!mini && e.clientY < 40)) return; // desde la orilla de arriba se jala la cortina del celular
    flight?.finish();
    grab = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function drag(e) {
    if (!grab) return;
    const x = e.clientX - grab.x, y = e.clientY - grab.y;
    if (!slid && Math.hypot(x, y) < 10) return;
    slid = true;
    el.style.translate = mini ? `${x}px ${y}px` : `0 ${Math.max(0, y) / 2}px`;
  }
  // El celular no lo toma como un deslizón suyo: si no, se comería el toque que sigue
  function tight(e) { if (grab && slid && e.cancelable) e.preventDefault(); }
  function drop(e) {
    if (!grab) return;
    const x = e.clientX - grab.x, y = e.clientY - grab.y, was = el.getBoundingClientRect();
    grab = null;
    if (!slid) return;
    if (!mini && e.type === 'pointerup' && y > 90 && y > 2 * Math.abs(x)) return shrink();
    el.style.translate = '';
    if (mini) place(was);
    fly(was);
  }

  // ---------- Al salir de la app y al volver ----------
  // Si no va a seguir sonando, se suelta el canal: la cuenta seguiría contando un equipo conectado
  function rest() {
    keep();
    if (!o.live) return video.pause();
    if (item && !el.classList.contains('bad')) { asleep = true; stop(); }
  }
  /** ¿Se estaba viendo? El iPhone pausa el video por su cuenta un instante antes de avisar que se salió de la app. */
  const going = () => !!item && !held && !video.ended && !el.classList.contains('bad') && (wants || !video.paused || Date.now() - pausedAt < 1500);
  /** Pasa lo que se está oyendo de un lado a otro ([to]: el video o solo su sonido), en el mismo segundo y con el mismo audio. */
  async function pass(to) {
    const old = media;
    if (o.live) { chosen = (picked && describe(list()).find((x) => x.on)?.name) || ''; picked = false; } else { keep(); if (old.currentTime > 1) from = old.currentTime; }
    media = to; tries = fixes = pausedAt = 0; wants = !held;
    msg.replaceChildren();
    el.classList.remove('bad');
    // El iPhone solo deja arrancar el sonido estando afuera si viene de algo que ya sonaba: por eso el video se suelta después
    await start();
    if (media === to) empty(old);
  }
  const quit = (was) => (was && sound ? pass(sound) : rest());
  on(document, 'visibilitychange', () => {
    if (!document.hidden) {
      backAt = Date.now();
      if (media === sound) {
        if (!item) { media = video; return; }
        held = !o.live && pausedAt > 0; // lo pausó estando afuera: lo encuentra en pausa
        pass(video);
      } else if (asleep) { asleep = held = false; tries = 0; start(); }
      return;
    }
    if (outside()) return;
    const was = going();
    // El iPhone en pantalla completa pasa solo el video a su ventanita al salir de la app, pero lo avisa un momento después
    if (video.webkitDisplayingFullscreen) setTimeout(() => document.hidden && !outside() && quit(was), 1200); else quit(was);
  });
  on(window, 'pagehide', keep);
  on(window, 'online', () => { if (item && (el.classList.contains('bad') || tries)) open({ ...item, start: from }); });
  /** El teclado de la computadora. */
  function keys(e) {
    if (mini || e.ctrlKey || e.metaKey || e.altKey || !(e.target instanceof Element) || document.querySelector('dialog[open]') || e.target.closest('input:not([type=range])')) return;
    const press = e.target.closest('button, a'), list = e.target.closest('.lista'), key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ((press && key === ' ') || (list && /^( |ArrowUp|ArrowDown)$/.test(key))) return; // ahí el teclado ya sirve para otra cosa
    const act = { ' ': toggle, k: toggle, f: full, m: hush, ArrowUp: () => louder(0.05), ArrowDown: () => louder(-0.05), ArrowLeft: () => (o.live ? o.onprev() : seek(-10)), ArrowRight: () => (o.live ? o.onnext() : seek(10)) }[key];
    if (!act) return;
    e.preventDefault();
    if (e.repeat && /^( |k|f|m)$/.test(key)) return;
    act();
    show();
  }
  if (PC) on(document, 'keydown', keys);
  if (!PC && !o.live) on(document, 'keydown', (e) => { if (mini || e.target.matches('input,button,a')) return; if (e.key === 'ArrowLeft') seek(-10); if (e.key === 'ArrowRight') seek(10); });
  if (!PC) on(document, 'keydown', (e) => { if (e.key === ' ' && !mini && !e.target.matches('input,button,a')) { e.preventDefault(); toggle(); } });
  if ('mediaSession' in navigator) for (const [name, fn] of [['play', resume], ['pause', halt], ['nexttrack', o.onnext || null], ['previoustrack', o.onprev || null]]) try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* sin soporte */ }

  return {
    open, small, change, regrade,
    /** Se está viendo en otra ventana o en la tele: salir de la pantalla no debe cortarlo. */
    get away() { return !!outside() && !video.ended; },
    destroy() {
      keep();
      off.abort();
      clearInterval(watch);
      clearTimeout(hideTimer);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
      stop();
      close();
      film?.close();
      if (mini) document.documentElement.classList.remove('con-mini');
      video.remove();
      el.remove();
    },
  };
}

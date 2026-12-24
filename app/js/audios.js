/**
 * Abre una película por partes: dice qué audios trae y deja tocar cualquiera. El navegador solo toca el primero.
 * Va leyendo el archivo del servidor, separa la imagen y el audio escogido, y se los pasa al reproductor sin
 * convertir nada (misma calidad). Solo si el navegador no abre ese sonido (Dolby en Android) lo convierte antes.
 */
import { MEDIA_URL, MEDIA_HASH, DOLBY_URL, DOLBY_HASH } from './config.js';
import { script } from './ui.js';
import { stream } from './stream.js';

const Source = window.ManagedMediaSource || window.MediaSource; // el iPhone tiene el suyo (iOS 17.1 en adelante)
const AHEAD = 30, BEHIND = 20;
export const canMix = !!Source;
const mime = (kind, codec) => `${kind}/mp4; codecs="${codec}"`;
const plays = (kind, codec) => !!codec && !!Source && Source.isTypeSupported(mime(kind, codec));
/** Sonido que el navegador no abre, pero que aquí se puede convertir a Opus. */
const converts = (codec) => /^(ac-3|ec-3|mp3|mp4a\.6[9b]|flac|vorbis|opus)/i.test(codec || '') && 'AudioEncoder' in window && plays('audio', 'opus');

// Cómo se llama cada formato en las etiquetas del archivo y cómo hay que preguntarlo al navegador
const VIDEO = [[/^(avc|V_MPEG4\/ISO\/AVC)/, 'avc1.640028'], [/^hev/, 'hev1.1.6.L120.90'], [/^(hvc|dvh|V_MPEGH)/, 'hvc1.1.6.L120.90'], [/^(vp09|V_VP9)/, 'vp09.00.40.08'], [/^(av01|V_AV1)/, 'av01.0.08M.08'], [/^(mp4v|V_MPEG4\/ISO)/, 'mp4v.20.9']];
const AUDIO = [[/^(mp4a|A_AAC)/, 'mp4a.40.2'], [/^(ac-3|A_AC3)/, 'ac-3'], [/^(ec-3|A_EAC3)/, 'ec-3'], [/^(\.mp3|A_MPEG)/, 'mp3'], [/^(Opus|A_OPUS)/, 'opus'], [/^(fLaC|A_FLAC)/, 'flac'], [/^(dts|A_DTS)/i, 'dtsc'], [/^(mlpa|A_TRUEHD)/, 'mlpa'], [/^A_VORBIS/, 'vorbis']];
const nameIn = (list, codec) => (list.find(([re]) => re.test(codec || '')) || [])[1] || '';
const tag = document.createElement('video'), APPLE = /^Apple/.test(navigator.vendor);

/**
 * De qué formas puede tocar este equipo el audio [i] de un archivo, la mejor primero. direct: como viene. parts: por
 * partes, con esta página separando el audio. recode: por partes, convirtiéndolo. tracks: como viene, y Safari cambia
 * el audio. Vacío: aquí no se puede.
 */
export function ways({ box, video, tracks }, i) {
  if (!box) return [];
  const v = nameIn(VIDEO, video), a = nameIn(AUDIO, tracks[i]?.codec), out = [];
  const type = APPLE || box === 'mp4' ? 'video/mp4' : 'video/x-matroska';
  const whole = (box === 'mp4' || !APPLE) && (!v || !!tag.canPlayType(`${type}; codecs="${[v, a].filter(Boolean).join(', ')}"`));
  if (whole && i === 0) out.push('direct');
  if (plays('video', v.replace('hev1', 'hvc1')) && (plays('audio', a) || converts(a))) out.push(plays('audio', a) ? 'parts' : 'recode');
  if (whole && i > 0 && APPLE) out.push('tracks');
  return out;
}

/**
 * Nombres de las pistas de un MP4 ("Spanish [Latin American]", "Castellano"…). Es lo único que distingue el latino
 * del español de España: los dos dicen solo "spa". Se leen de los datos que ya van pasando, sin pedir nada más.
 */
function mp4Names() {
  const names = new Map(), LEAVES = ['tkhd', 'hdlr', 'elng', 'udta'], text = new TextDecoder();
  let want = 0, have = 0, need = 8, leaf = '', part = new Uint8Array(16), moovEnd = Infinity, trackEnd = 0, track = 0, done = false;
  const int = (at) => new DataView(part.buffer).getUint32(at), type = (at) => String.fromCharCode(...part.subarray(at, at + 4));
  const next = (at) => { leaf = ''; have = 0; need = 8; want = at; };
  const add = (from, to) => { const s = text.decode(part.subarray(from, to)).replace(/[\x00-\x1f]/g, '').trim(); if (track && s) names.set(track, `${names.get(track) || ''} ${s}`.trim()); };
  const header = () => {
    let size = int(0);
    if (size === 1 && need === 8) { need = 16; return; } // tamaño de 64 bits
    if (need === 16) size = int(8) * 2 ** 32 + int(12);
    const kind = type(4), start = want - have, left = size - have;
    if (left < 0 || start >= moovEnd || !/^[ -~]{4}$/.test(kind)) { done = true; return; }
    if (kind === 'moov') { moovEnd = start + size; next(want); } else if (kind === 'trak') { trackEnd = start + size; track = 0; next(want); } else if (kind === 'mdia') next(want);
    else if (start < trackEnd && LEAVES.includes(kind) && left > 0 && left < 65536) { leaf = kind; have = 0; need = left; if (part.length < need) part = new Uint8Array(need); } else next(start + size);
  };
  const body = () => {
    if (leaf === 'tkhd' && need >= 24) track = int(part[0] === 1 ? 20 : 12);
    if (leaf === 'hdlr' && need > 24) add(24, need);
    if (leaf === 'elng' && need > 4) add(4, need);
    if (leaf === 'udta') for (let p = 0; p + 8 <= need;) { const size = int(p); if (size < 8 || p + size > need) break; if (type(p + 4) === 'name') add(p + 8, p + size); p += size; }
    next(want);
  };
  return { names, feed(at, bytes) {
    const end = at + bytes.length;
    while (!done && want >= at && want < end) {
      const from = want - at, n = Math.min(need - have, end - want);
      part.set(bytes.subarray(from, from + n), have);
      have += n; want += n;
      if (have === need) leaf ? body() : header();
    }
  } };
}

/** Lee el encabezado del archivo. Lanza un error si no se puede (entonces se reproduce como siempre). */
export async function openFile(url, limit = 7000) {
  const M = await script(MEDIA_URL, MEDIA_HASH, 'Mediabunny');
  const mp4 = mp4Names();
  let now = null;
  /** Abre el archivo; si ya estaba abierto, usa el mismo. */
  const get = () => (now ||= (async () => {
    const pipe = stream(url, (at, bytes) => mp4.feed(at, bytes));
    const input = new M.Input({ formats: [M.MP4, M.QTFF, M.MATROSKA, M.WEBM], source: new M.CustomSource({ getSize: pipe.size, read: pipe.read, dispose: pipe.close, prefetchProfile: 'none', maxCacheSize: 8 << 20, handleUnhandledError() {} }) });
    get.pipe = pipe;
    get.input = input;
    return { input, video: await input.getPrimaryVideoTrack(), audio: await input.getAudioTracks() };
  })());
  /** Suelta la conexión: la cuenta tiene un límite. Si hace falta, se vuelve a abrir sola. */
  const rest = () => { get.input?.dispose(); get.input = get.pipe = now = null; };
  let timer;
  try {
    const read = async () => {
      const { video, audio } = await get();
      const tracks = await Promise.all(audio.map(async (a) => { const codec = await a.getCodecParameterString().catch(() => null); return { name: (await a.getName()) || mp4.names.get(a.id) || '', lang: await a.getLanguageCode(), codec, ok: plays('audio', codec) || converts(codec) }; }));
      // Por partes siempre sale como "hvc1", que es el único HEVC que abre el iPhone
      const codec = video && (await video.getCodecParameterString().catch(() => null))?.replace(/^hev1/, 'hvc1');
      return { tracks, mixable: plays('video', codec), rest, get quiet() { return get.pipe?.quiet ?? 0; }, lend: (yes) => get.pipe?.lend(yes), mix: (el, index, start, onfail) => mix(M, get, codec, tracks, el, index, start, onfail) };
    };
    return await Promise.race([read(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('tardó')), limit); })]);
  } catch (e) { rest(); throw e; } finally { clearTimeout(timer); }
}

/** Opus solo trabaja a 48000 por segundo: lo que viene a 44100 se pasa a eso, sin brincos entre un pedazo y otro. */
function resampler() {
  let rest = new Float32Array(0), from = 1; // lo que sobró del pedazo anterior, y desde dónde sigue
  return (data, rate, at) => {
    const all = new Float32Array(rest.length + data.length), step = rate / 48000;
    all.set(rest);
    all.set(data, rest.length);
    const count = Math.max(0, Math.ceil((all.length / 2 - 2 - from) / step)), out = new Float32Array(count * 2), start = at + (from - rest.length / 2) / rate;
    for (let i = 0; i < count; i++) {
      const p = from + i * step, k = Math.floor(p), f = p - k;
      for (let c = 0; c < 2; c++) {
        const w = all[k * 2 - 2 + c], x = all[k * 2 + c], y = all[k * 2 + 2 + c], z = all[k * 2 + 4 + c];
        out[i * 2 + c] = x + 0.5 * f * (y - w + f * (2 * w - 5 * x + 4 * y - z + f * (3 * (x - y) + z - w)));
      }
    }
    const next = from + count * step, keep = Math.floor(next) - 1;
    rest = all.slice(keep * 2);
    from = next - keep;
    return [out, start];
  };
}

/** De 5.1 a dos canales, sin que se pierdan los diálogos, que van en el canal del centro. [even]: lo deja a 48000. */
function stereo(M, s, even) {
  const n = s.numberOfFrames, ch = s.numberOfChannels, from = new Float32Array(n * ch), to = new Float32Array(n * 2);
  s.copyTo(from, { format: 'f32', planeIndex: 0 });
  const mid = ch === 3 || ch > 4 ? 2 : -1, back = ch > 5 ? 4 : ch === 5 ? 3 : ch === 4 ? 2 : -1, fit = (v) => Math.max(-1, Math.min(1, v)), k = ch > 2 ? 0.7 : 1;
  for (let i = 0, j = 0; i < n; i++, j += ch) {
    const c = mid < 0 ? 0 : from[j + mid] * 0.8, l = back < 0 ? 0 : from[j + back] * 0.6, r = back < 0 ? 0 : from[j + back + 1] * 0.6;
    to[i * 2] = fit((from[j] + c + l) * k);
    to[i * 2 + 1] = fit(((ch > 1 ? from[j + 1] : from[j]) + c + r) * k);
  }
  const [data, timestamp] = s.sampleRate === 48000 ? [to, s.timestamp] : even(to, s.sampleRate, s.timestamp);
  return data.length ? new M.AudioSample({ data, format: 'f32', numberOfChannels: 2, sampleRate: 48000, timestamp }) : null;
}

function mix(M, get, videoCodec, tracks, el, index, start, onfail) {
  const off = new AbortController(), source = new Source(), url = URL.createObjectURL(source);
  const sound = (i) => (plays('audio', tracks[i].codec) ? tracks[i].codec : 'opus'); // cómo llega al reproductor
  let dead = false, parts = [], audio = [], naps = [];
  /** Una espera que se corta si se brinca a otro lado. */
  const nap = (ms) => new Promise((ok) => { const id = setTimeout(ok, ms); naps.push(() => { clearTimeout(id); ok(); }); if (naps.length > 50) naps = naps.slice(-20); });
  const broken = (e) => { if (!dead) { console.warn('audio', e); onfail(e); } };
  const has = (k, t) => { const b = k.buffer.buffered; for (let i = 0; i < b.length; i++) if (t >= b.start(i) - 0.1 && t < b.end(i) - 0.05) return b.end(i); return 0; };

  const change = async (k, fn) => {
    if (k.buffer.updating) await new Promise((r) => k.buffer.addEventListener('updateend', r, { once: true }));
    if (dead) return;
    const done = new Promise((ok, no) => { k.buffer.addEventListener('updateend', ok, { once: true }); k.buffer.addEventListener('error', () => no(new Error('no se pudo leer')), { once: true }); });
    fn();
    await done;
  };
  /** Hasta dónde se puede borrar lo ya visto. El borrado llega hasta la siguiente imagen completa: tiene que ser una que ya pasó. */
  const past = (k, keep) => (k.kind === 'audio' ? el.currentTime - keep : (k.keys.filter((t) => t < el.currentTime - keep).at(-1) ?? 0) - 0.01);
  async function append(k, data, stop) {
    for (let tries = 0; !stop(); tries++) {
      const b = k.buffer.buffered, old = past(k, k.room ? 1 : BEHIND);
      if (b.length && old - b.start(0) > (k.room ? 0.5 : 10)) { await change(k, () => k.buffer.remove(0, old)); if (stop()) return; }
      try { return await change(k, () => k.buffer.appendBuffer(data)); } catch (e) {
        if (e.name !== 'QuotaExceededError' || tries > 120) throw e;
        // Se llenó la memoria del celular (pasa en 1080p y 4K): se borra lo ya visto y se guarda menos por adelantado
        if (!k.room) { k.room = Math.max(5, (has(k, el.currentTime) - el.currentTime) * 0.7); continue; }
        await nap(500);
      }
    }
  }

  /** Los paquetes de una pista tal como vienen, desde [at]. */
  async function copied(k, at) {
    const sink = new M.EncodedPacketSink(k.track), codec = await k.track.getCodec();
    const first = (k.kind === 'video' ? await sink.getKeyPacket(at) : await sink.getPacket(at)) || (await sink.getFirstPacket());
    if (!first) return null;
    const lane = k.kind === 'video' ? new M.EncodedVideoPacketSource(codec) : new M.EncodedAudioPacketSource(codec);
    let meta = { decoderConfig: await k.track.getDecoderConfig() };
    return { lane, items: sink.packets(first), put: async (p) => { if (k.kind === 'video' && p.type === 'key') k.keys.push(p.timestamp); await lane.add(p.timestamp < 0 ? p.clone({ timestamp: 0 }) : p, meta); meta = undefined; } };
  }
  /** El sonido convertido a Opus de dos canales. */
  async function converted(k, at) {
    if (/ac3/.test(await k.track.getCodec())) (await script(DOLBY_URL, DOLBY_HASH, 'MediabunnyAc3')).registerAc3Decoder();
    const lane = new M.AudioSampleSource({ codec: 'opus', bitrate: 160000 }), even = resampler();
    return { lane, items: new M.AudioSampleSink(k.track).samples(at), put: async (s) => { const two = stereo(M, s, even); s.close(); if (two) { await lane.add(two); two.close(); } } };
  }

  /** Lleva una pista desde [at] hasta el final, sin adelantarse más de medio minuto. */
  async function pump(k, at, mine) {
    const stop = () => dead || k.run !== mine, ready = [];
    const got = await (k.recode ? converted : copied)(k, at);
    if (!got || stop()) return;
    const { lane, items, put } = got;
    let head = [];
    const format = new M.Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 1, onFtyp: (d) => head.push(d.slice()), onMoov: (d) => { head.push(d.slice()); ready.push(head); head = []; }, onMoof: (d) => { head = [d.slice()]; }, onMdat: (d) => { head.push(d.slice()); ready.push(head); head = []; } });
    const out = new M.Output({ format, target: new M.NullTarget() });
    if (k.kind === 'video') out.addVideoTrack(lane); else out.addAudioTrack(lane);
    await out.start();
    const flush = async () => { while (ready.length && !stop()) await append(k, await new Blob(ready.shift()).arrayBuffer(), stop); };
    for await (const p of items) {
      if (stop() || (p.timestamp < 0 && k.kind === 'audio')) { p.close?.(); if (stop()) break; continue; }
      const now = p.timestamp;
      await put(p);
      if (!ready.length) continue;
      await flush();
      while (!stop() && ((has(k, el.currentTime) || now) - el.currentTime > (k.room || AHEAD) || (source.streaming === false && has(k, el.currentTime) - el.currentTime > 8))) await nap(400);
    }
    if (stop()) return out.cancel().catch(() => {});
    await out.finalize();
    await flush();
    k.end = true;
    if (parts.every((x) => x.end) && source.readyState === 'open' && !parts.some((x) => x.buffer.updating)) source.endOfStream();
  }

  /** Se va a otra parte: se suelta lo que se estaba bajando y esperando. */
  function leap() { get.pipe?.leap(); for (const wake of naps.splice(0)) wake(); }
  function restart(k, at) {
    const mine = ++k.run, before = k.job;
    k.end = false;
    k.keys = [];
    k.job = (async () => {
      await before;
      if (dead || k.run !== mine) return;
      if (k.next) { k.buffer.changeType(k.next); k.next = ''; }
      if (k.buffer.buffered.length) await change(k, () => k.buffer.remove(0, Infinity));
      await pump(k, at, mine);
    })().catch((e) => { if (k.run === mine) broken(e); });
  }

  source.addEventListener('sourceopen', async () => {
    try {
      URL.revokeObjectURL(url);
      const { input, video, audio: all } = await get();
      audio = all;
      const total = (await input.getDurationFromMetadata()) || (await input.computeDuration());
      if (dead || source.readyState !== 'open') return;
      source.duration = total;
      const part = (kind, track, codec, recode = false) => ({ kind, track, recode, buffer: source.addSourceBuffer(mime(kind, codec)), run: 0, job: Promise.resolve(), end: false, next: '', keys: [], room: 0 }); // room: cuántos segundos caben por adelantado, si se llenó la memoria
      parts = [part('audio', audio[index], sound(index), sound(index) !== tracks[index].codec)];
      if (el.tagName === 'VIDEO') parts.unshift(part('video', video, videoCodec)); // en un <audio> solo va el sonido
      if (start > 0) el.currentTime = start;
      parts.forEach((k) => restart(k, start));
      el.addEventListener('seeking', () => { const t = el.currentTime; if (parts.every((k) => has(k, t))) return; leap(); parts.forEach((k) => restart(k, t)); }, { signal: off.signal });
    } catch (e) { broken(e); }
  }, { once: true });
  if (window.ManagedMediaSource) el.disableRemotePlayback = true; // el iPhone lo exige para este modo
  el.src = url;

  return {
    get index() { return index; },
    /** Cambia el audio sin mover la película. */
    pick(i) {
      if (i === index || !parts.length) return;
      const k = parts.at(-1);
      if (sound(i) !== sound(index)) k.next = mime('audio', sound(i));
      index = i;
      k.track = audio[i];
      k.recode = sound(i) !== tracks[i].codec;
      restart(k, el.currentTime);
    },
    stop() { dead = true; leap(); off.abort(); el.disableRemotePlayback = false; },
  };
}

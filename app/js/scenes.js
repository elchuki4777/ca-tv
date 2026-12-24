/**
 * La escena de cada momento de una película, para el cuadrito que sale al adelantar. Del archivo se lee solo el pedazo
 * donde está esa imagen, una a la vez, y se guarda mientras dure la película. Si el celular no puede, sale solo la hora.
 */
import { MEDIA_URL, MEDIA_HASH } from './config.js';
import { script, h } from './ui.js';
import { reader, ebml } from './peek.js';

const WIDE = 320, KEEP = 90, REST = 350; // tamaño de la imagen, cuántas se guardan y cuánto se deja descansar al servidor entre una y otra
const AHEAD = 256 << 10, MOST = 6 << 20, CLUSTER = 0x1f43b675;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const never = (text) => Object.assign(new Error(text), { never: true }); // aquí no se va a poder, aunque se insista

/** Cuánto mide el archivo: se pregunta como si se fuera a bajar entero, y se corta en cuanto contesta. */
async function sizeOf(url, signal) {
  const stop = new AbortController(), quit = () => stop.abort();
  signal.addEventListener('abort', quit, { once: true });
  try {
    const r = await fetch(url, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }), size = Number(r.headers.get('content-length'));
    if (r.status !== 200) throw Object.assign(new Error('servidor'), { status: r.status });
    if (!size) throw never('sin tamaño');
    return size;
  } finally { stop.abort(); signal.removeEventListener('abort', quit); }
}

/** Una imagen completa de la pista [track], que no depende de las de antes. */
function whole(b, x, track) {
  if (x.id === 0xa3) return (b[x.body] & 0x7f) === track && b[x.body + 3] > 127;
  if (x.id !== 0xa0) return false;
  let own = false, alone = true;
  for (let p = x.body; p < x.body + x.size;) {
    const y = ebml(b, p);
    if (!y) break;
    if (y.id === 0xa1) own = (b[y.body] & 0x7f) === track;
    if (y.id === 0xfb) alone = false;
    p = y.body + y.size;
  }
  return own && alone;
}
/**
 * Un MKV viene en bloques de varios segundos (varios MB), y de cada uno solo hace falta su primera imagen completa. Se
 * lee hasta ahí, y lo demás se entrega en blanco, marcado como espacio vacío.
 */
async function firstOf(file, start, from, to, track) {
  let b = await file.at(start, AHEAD), p = ebml(b, 0).body, seen = false;
  for (;;) {
    const x = ebml(b, p), end = x ? x.body + x.size : b.length + 1;
    if (start + end > to || end > MOST || (seen && end > b.length)) break;
    if (end > b.length) { const had = b.length; b = await file.at(start, end, 2 * had); if (b.length <= had) break; continue; }
    seen ||= whole(b, x, track);
    p = end;
  }
  const out = new Uint8Array(to - from), used = start + p - from;
  if (used < 0 || out.length - used < 9) return (await file.at(from, to - from)).slice(0, to - from);
  out.set(b.subarray(from - start, p));
  let left = out.length - used - 9;
  out[used] = 0xec;
  out[used + 1] = 1;
  for (let i = 8; i > 1; i--) { out[used + i] = left % 256; left = Math.floor(left / 256); }
  return out;
}

/** [onimage]: se llama cada vez que llega una imagen nueva. */
export function scenes(url, onimage) {
  const stop = new AbortController(), shots = []; // { at, el }: qué segundo es y su imagen
  let trip = new AbortController(); // lo que se está leyendo ahora: se corta al soltar la barra
  stop.signal.addEventListener('abort', () => trip.abort());
  let film = null, input = null, want = null, busy = false, fails = 0, nap = 0, asked = 0; // asked: cuándo se le pidió algo al servidor

  let ready = false; // ya se tiene el índice del archivo
  const open = () => (film ||= (async () => {
    ready = false;
    if (!('VideoDecoder' in window)) throw never('sin imágenes');
    const M = await script(MEDIA_URL, MEDIA_HASH, 'Mediabunny'), file = reader(url, () => trip.signal), groups = [];
    let track = null;
    const read = async (from, to) => {
      const size = to - from;
      asked = Date.now();
      if (size < 4096) {
        const b = await file.at(from, size, AHEAD);
        if (ebml(b, 0)?.id === CLUSTER && !groups.includes(from)) groups.push(from);
        return b.slice(0, size);
      }
      const group = size > AHEAD && groups.find((g) => from >= g && from - g <= 16);
      return typeof group === 'number' ? firstOf(file, group, from, to, track?.id) : (await file.at(from, size)).slice(0, size);
    };
    input?.dispose();
    input = new M.Input({ formats: [M.MP4, M.QTFF, M.MATROSKA, M.WEBM], source: new M.CustomSource({ getSize: () => sizeOf(url, trip.signal), read, prefetchProfile: 'none', maxCacheSize: 24 << 20, handleUnhandledError() {} }) });
    track = await input.getPrimaryVideoTrack();
    const setup = await track.getDecoderConfig();
    if (!(await VideoDecoder.isConfigSupported(setup)).supported) throw never('sin imágenes');
    ready = true;
    return { sink: new M.EncodedPacketSink(track), setup };
  })().catch((e) => { film = null; trouble(e); throw e; }));
  function trouble(e) {
    if (/brinc|abort/i.test(`${e.name} ${e.message}`)) return; // se cortó a propósito
    fails = e.never ? 9 : fails + (e.status === 403 ? 2 : 1);
    if (e.status) nap = Date.now() + (e.status === 429 ? 15000 : 4000); // el servidor está ocupado, o no deja abrir otra conexión
  }

  async function draw(packet, setup) {
    let frame = null;
    const decoder = new VideoDecoder({ output: (f) => { frame?.close(); frame = f; }, error() {} });
    try {
      decoder.configure(setup);
      decoder.decode(packet.toEncodedVideoChunk());
      await decoder.flush();
      const el = h('canvas', { width: WIDE, height: Math.round((WIDE * frame.displayHeight) / frame.displayWidth) });
      el.getContext('2d').drawImage(frame, 0, 0, el.width, el.height);
      return el;
    } finally { frame?.close(); if (decoder.state !== 'closed') decoder.close(); }
  }

  const works = () => fails < 4 && !stop.signal.aborted;
  async function run() {
    if (busy) return;
    busy = true;
    while (want != null && works() && Date.now() > nap) {
      const at = want;
      want = null;
      try {
        const { sink, setup } = await open(), { timestamp } = (await sink.getKeyPacket(at, { metadataOnly: true })) || (await sink.getFirstKeyPacket({ metadataOnly: true }));
        if (shots.some((x) => x.at === timestamp)) continue;
        const el = await draw(await sink.getKeyPacket(timestamp + 0.001), setup);
        shots.push({ at: timestamp, el });
        if (shots.length > KEEP) shots.shift();
        fails = 0;
      } catch (e) { if (film) trouble(e); }
      if (!stop.signal.aborted) onimage();
      await wait(REST);
    }
    busy = false;
  }

  return {
    url,
    /** Falso si aquí no se pueden sacar imágenes. */
    get works() { return works(); },
    /** Se cortó la película: si hace poco se leyeron escenas pudo ser por eso, y esta sigue sin ellas. */
    blame() { if (Date.now() - asked < 45000) fails = 9; },
    /** Deja listo el índice del archivo, para que la primera escena salga rápido. */
    warm() { open().catch(() => {}); },
    /** La imagen guardada más cercana a [t], y pide la exacta. [far]: esa todavía no es de ahí. */
    look(t) {
      want = t;
      run();
      let best = null;
      const off = (x) => Math.abs(t - x.at - 3);
      for (const x of shots) if (!best || off(x) < off(best)) best = x;
      return best && { el: best.el, far: off(best) > 20 };
    },
    /** Se soltó la barra: la conexión y el internet son para la película. */
    rest() { want = null; if (busy || !ready) { trip.abort(); trip = new AbortController(); } },
    close() { want = null; stop.abort(); input?.dispose(); },
  };
}

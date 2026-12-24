/**
 * Dice qué audios trae una película, y de qué tamaño es su imagen, sin abrirla: lee solo las etiquetas del archivo (unos cuantos KB) y suelta la
 * conexión, porque la cuenta tiene un límite de equipos. Entiende MP4 y MKV por lo que traen adentro, no por su nombre:
 * hay archivos .mp4 que en realidad son MKV. De los demás formatos no dice nada.
 */
const HEAD = 96 << 10, PIECE = 12 << 10, TAIL = 1 << 10;
const latin = new TextDecoder();
const fourcc = (b, at) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

/** [cut]: con qué se corta, o quién lo dice en cada pedido. Lee pedazos del archivo. El servidor manda a otra dirección: desde el segundo pedazo se pide directo ahí. */
export function reader(url, cut) {
  let direct = url, kept = null, trips = 0;
  const pull = async (from, size) => {
    const r = await fetch(direct, { headers: { Range: `bytes=${from}-${from + size - 1}` }, signal: typeof cut === 'function' ? cut() : cut, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status });
    trips++;
    direct = r.url || direct;
    if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
    // Hay servidores que ignoran el pedazo y mandan todo: sirve mientras sea el principio
    const out = new Uint8Array(from + size), body = r.body.getReader();
    let have = 0;
    while (have < out.length) { const { done, value } = await body.read(); if (done) break; out.set(value.subarray(0, out.length - have), have); have += value.length; }
    body.cancel().catch(() => {});
    return out.subarray(from, Math.min(have, out.length));
  };
  return {
    get trips() { return trips; },
    /** Los bytes desde [from]; al menos [size], salvo que el archivo se acabe. */
    async at(from, size, ask = size) {
      if (!kept || from < kept.from || from + size > kept.from + kept.bytes.length) kept = { from, bytes: await pull(from, Math.max(size, ask)) };
      return kept.bytes.subarray(from - kept.from);
    },
  };
}

// ---------- MP4 ----------
const NAMED = /espa|latin|castel|ingl|engl|spanish/i; // con esto ya se sabe: no hace falta pedir más
const CODE = (v) => String.fromCharCode(((v >> 10) & 31) + 96, ((v >> 5) & 31) + 96, (v & 31) + 96);
function boxAt(b, at) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (at + 8 > b.length) return null;
  let size = v.getUint32(at), head = 8;
  if (size === 1) { if (at + 16 > b.length) return null; size = v.getUint32(at + 8) * 2 ** 32 + v.getUint32(at + 12); head = 16; }
  return { type: fourcc(b, at + 4), size, head };
}

async function mp4(file) {
  let at = 0, moov = null;
  for (let i = 0; i < 40 && !moov; i++) {
    const x = boxAt(await file.at(at, 16, i ? PIECE : HEAD), 0);
    if (!x || !/^[ -~]{4}$/.test(x.type)) break;
    if (x.type === 'moov') moov = { from: at + x.head, to: at + x.size };
    else if (!x.size) break;
    at += x.size;
  }
  if (!moov) throw new Error('sin índice');
  const out = { video: '', size: [0, 0], tracks: [] };
  for (at = moov.from; at + 8 < moov.to;) {
    const b = await file.at(at, 16, PIECE), x = boxAt(b, 0);
    if (!x || x.size < 8) break;
    if (x.type === 'trak') {
      const track = { kind: '', lang: '', name: '', codec: '' }, end = at + x.size;
      const walk = (bytes, from, to) => {
        for (let p = from; p + 8 <= Math.min(to, bytes.length);) {
          const y = boxAt(bytes, p);
          if (!y || y.size < y.head) return;
          const a = p + y.head, z = Math.min(p + y.size, bytes.length), v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          if (['mdia', 'minf', 'stbl', 'udta'].includes(y.type)) walk(bytes, a, z);
          else if (y.type === 'tkhd' && y.size > 90 && p + y.size <= bytes.length) track.size = [v.getUint16(z - 8), v.getUint16(z - 4)];
          else if (y.type === 'mdhd' && a + 24 <= z) { const c = v.getUint16(a + (bytes[a] === 1 ? 32 : 20)); track.lang = c > 0x400 && c !== 0x7fff ? CODE(c) : ''; }
          else if (y.type === 'elng' && z > a + 4) track.lang = latin.decode(bytes.subarray(a + 4, z)).replace(/\0.*$/s, '') || track.lang;
          else if (y.type === 'hdlr' && a + 12 <= z) { track.kind = fourcc(bytes, a + 8); if (z > a + 24) track.name = latin.decode(bytes.subarray(a + 24, z)); }
          else if (y.type === 'name' && z > a) track.name = `${track.name} ${latin.decode(bytes.subarray(a, z))}`;
          else if (y.type === 'stsd' && a + 16 <= z) track.codec = fourcc(bytes, a + 12);
          p += y.size;
        }
      };
      walk(await file.at(at, Math.min(x.size, 2048), PIECE), x.head, x.size);
      // El nombre puede venir al final de la pista, que es donde empieza la siguiente: se piden juntas
      if (track.kind === 'vide' || (track.kind === 'soun' && !(end + 8 >= moov.to && NAMED.test(track.name)))) {
        const from = Math.max(at, end - TAIL), tail = await file.at(from, Math.min(TAIL, x.size), TAIL + PIECE);
        if (track.kind === 'soun' && from > at + 2048) for (let p = Math.min(TAIL, tail.length) - 8; p >= 0; p--) if (fourcc(tail, p + 4) === 'udta' && boxAt(tail, p).size === end - from - p) { walk(tail, p, end - from); break; }
      }
      if (track.kind === 'vide' && !out.video) { out.video = track.codec; out.size = track.size || out.size; }
      if (track.kind === 'soun') out.tracks.push(track);
    }
    at += x.size;
  }
  return out;
}

// ---------- MKV ----------
export function ebml(b, at) {
  let n = 1, first = b[at];
  if (!first) return null;
  while (n < 5 && !(first & (0x80 >> (n - 1)))) n++;
  let id = 0;
  for (let i = 0; i < n; i++) id = id * 256 + b[at + i];
  const s = at + n;
  let m = 1;
  first = b[s];
  if (!first) return null;
  while (m < 9 && !(first & (0x80 >> (m - 1)))) m++;
  let size = first & (0xff >> m), open = size === (0xff >> m);
  for (let i = 1; i < m; i++) { size = size * 256 + b[s + i]; open &&= b[s + i] === 255; }
  return s + m > b.length ? null : { id, size: open ? Infinity : size, body: s + m };
}
const number = (b, from, to) => { let v = 0; for (let i = from; i < to; i++) v = v * 256 + b[i]; return v; };

async function mkv(file) {
  let b = await file.at(0, 64, HEAD);
  const top = ebml(b, 0), seg = top && ebml(b, top.body + top.size);
  if (!seg || seg.id !== 0x18538067) throw new Error('sin índice');
  let at = seg.body, seek = 0;
  for (let i = 0; i < 60; i++) {
    b = await file.at(at, 32, i ? PIECE : HEAD);
    const x = ebml(b, 0);
    if (!x) break;
    if (x.id === 0x1654ae6b) return tracksOf((await file.at(at, x.body + x.size)).subarray(x.body, x.body + x.size));
    if (x.id === 0x114d9b74 && x.size < 65536) {
      b = await file.at(at, x.body + x.size);
      for (let p = x.body; p < x.body + x.size;) { // SeekHead: dice dónde están las pistas
        const s = ebml(b, p);
        if (!s) break;
        let id = 0, where = 0;
        if (s.id === 0x4dbb) for (let q = s.body; q < s.body + s.size;) { const y = ebml(b, q); if (!y) break; if (y.id === 0x53ab) id = number(b, y.body, y.body + y.size); if (y.id === 0x53ac) where = number(b, y.body, y.body + y.size); q = y.body + y.size; }
        if (id === 0x1654ae6b) seek = seg.body + where;
        p = s.body + s.size;
      }
    }
    if (x.id === 0x1f43b675 || x.size === Infinity) { if (!seek || seek === at) break; at = seek; seek = 0; continue; } // ya empezó el video
    at += x.body + x.size;
  }
  throw new Error('sin pistas');
}
function tracksOf(b) {
  const out = { video: '', size: [0, 0], tracks: [] };
  for (let p = 0; p < b.length;) {
    const e = ebml(b, p);
    if (!e) break;
    if (e.id === 0xae) {
      const track = { kind: 0, lang: 'eng', name: '', codec: '' };
      let tag = '';
      for (let q = e.body; q < e.body + e.size;) {
        const x = ebml(b, q);
        if (!x) break;
        const a = x.body, z = a + x.size, words = () => latin.decode(b.subarray(a, z)).replace(/\0+$/, '');
        if (x.id === 0x83) track.kind = number(b, a, z);
        else if (x.id === 0x22b59c) track.lang = words();
        else if (x.id === 0x22b59d) tag = words();
        else if (x.id === 0x536e) track.name = words();
        else if (x.id === 0x86) track.codec = words();
        else if (x.id === 0xe0) { track.size = [0, 0]; for (let r = a; r < z;) { const y = ebml(b, r); if (!y) break; if (y.id === 0xb0 || y.id === 0xba) track.size[y.id === 0xb0 ? 0 : 1] = number(b, y.body, y.body + y.size); r = y.body + y.size; } }
        q = z;
      }
      if (tag) track.lang = tag;
      if (track.kind === 1 && !out.video) { out.video = track.codec; out.size = track.size || out.size; }
      if (track.kind === 2) out.tracks.push(track);
    }
    p = e.body + e.size;
  }
  return out;
}

/** { box: mp4 o mkv, video, size: [ancho, alto], tracks: [{ lang, name, codec }] }. Lanza un error si no se pudo; error.status si el servidor dijo que no,
    error.unknown si es otro formato. */
export async function peek(url, signal, limit = 12000) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), limit), file = reader(url, stop.signal), quit = () => stop.abort();
  signal?.addEventListener('abort', quit);
  try {
    const b = await file.at(0, 16, HEAD);
    const box = ['ftyp', 'moov', 'mdat', 'free', 'wide', 'skip'].includes(fourcc(b, 4)) ? 'mp4' : number(b, 0, 4) === 0x1a45dfa3 ? 'mkv' : '';
    if (!box) throw Object.assign(new Error('otro formato'), { unknown: true });
    const out = await (box === 'mp4' ? mp4 : mkv)(file);
    const tidy = (s) => s.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
    return { box, video: out.video, size: out.size, trips: file.trips, tracks: out.tracks.map(({ lang, name, codec }) => ({ lang: tidy(lang), name: tidy(name), codec: tidy(codec) })) };
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', quit); stop.abort(); }
}

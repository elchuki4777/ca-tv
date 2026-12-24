/**
 * Baja un archivo con una sola conexión, para irlo tocando por partes. Lo que sigue se va guardando. Al brincar a otro
 * lado se suelta en ese momento lo que se estaba bajando: si no, primero terminaría lo de atrás y el círculo tardaría
 * muchos segundos. Si el servidor está ocupado o se corta, insiste desde donde iba.
 */
const PAGE = 64 << 10, PAGES = 640, LEAD = 8 << 20, NEAR = 768 << 10; // 40 MB guardados, 8 por adelantado; hasta NEAR no vale la pena pedir de nuevo
const BUSY = [2000, 4000, 6000, 8000, 8000], CUT = [300, 700, 1500, 3000, 5000];

/** [onbytes](desde, bytes): todo lo que va llegando. */
export function stream(url, onbytes = () => {}) {
  const pages = new Map(), waiting = []; // pedazos guardados, y quién espera cuáles bytes
  let size = 0, direct = url, run = null, need = 0, tries = 0, timer = 0, tick = 0, dead = false, lent = false, flips = 0, fed = Date.now(), wake = () => {};

  const whole = (i) => (size ? Math.min(PAGE, size - i * PAGE) : PAGE);
  /** El primer byte que falta entre [a] y [b]; b si ya está todo. */
  function gap(a, b) {
    for (let i = Math.floor(a / PAGE); i * PAGE < b; i++) {
      const n = pages.get(i)?.n || 0;
      if (n < whole(i) && i * PAGE + n < b) return i * PAGE + n;
    }
    return b;
  }
  function copy(a, b) {
    const out = new Uint8Array(b - a);
    for (let i = Math.floor(a / PAGE); i * PAGE < b; i++) {
      const p = pages.get(i), at = i * PAGE, from = Math.max(a, at);
      p.used = ++tick;
      out.set(p.data.subarray(from - at, Math.min(b - at, p.n)), from - a);
    }
    return out;
  }
  function keep(at, bytes) {
    for (let k = 0, m; k < bytes.length; k += m) {
      const i = Math.floor((at + k) / PAGE), off = at + k - i * PAGE;
      m = Math.min(PAGE - off, bytes.length - k);
      let p = pages.get(i);
      if (!p && !off) pages.set(i, p = { data: new Uint8Array(PAGE), n: 0, used: 0 });
      if (!p) continue;
      p.used = ++tick;
      if (off <= p.n && off + m > p.n) { p.data.set(bytes.subarray(k, k + m), off); p.n = off + m; }
    }
    while (pages.size > PAGES) {
      let old = null;
      for (const [i, p] of pages) if (old === null || p.used < pages.get(old).used) old = i;
      pages.delete(old);
    }
  }

  /** Entrega lo que ya llegó, y ve si la conexión va para donde hace falta. */
  function serve() {
    for (let i = 0; i < waiting.length;) {
      const w = waiting[i];
      if (gap(w.a, w.b) < w.b) { i++; continue; }
      waiting.splice(i, 1);
      w.ok(copy(w.a, w.b));
    }
    steer();
  }
  function steer() {
    if (dead || lent || timer || !waiting.length) return;
    const at = gap(waiting[0].a, waiting[0].b); // el que lleva más tiempo esperando
    // En algunos archivos la imagen y el sonido de un mismo momento vienen separados: en vez de ir y venir, se baja todo de corrido
    if (run && at >= run.pos && (run.whole || at - run.pos <= (flips > 2 ? LEAD : NEAR))) return wake();
    if (run && Math.abs(at - run.pos) < LEAD) flips++;
    go(at);
  }
  const drop = () => { const old = run; run = null; old?.ctl.abort(); wake(); };

  async function go(at) {
    drop();
    const me = run = { ctl: new AbortController(), pos: at, whole: false };
    try {
      // Desde el principio se pide completo, sin "Range": hay navegadores que con eso preguntan antes al servidor, y él dice que no
      const r = await fetch(direct, { signal: me.ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', ...(at > 0 && { headers: { Range: `bytes=${at}-` } }) });
      if (run !== me) return;
      if (!r.ok || !r.body) throw Object.assign(new Error(`servidor ${r.status}`), { status: r.status });
      direct = r.url || direct; // el servidor manda a otra dirección: lo que sigue se pide directo ahí
      if (r.status === 200) { me.pos = 0; me.whole = at > 0; size ||= Number(r.headers.get('content-length')); } // hay servidores que mandan todo aunque se pida un pedazo
      if (!size) throw Object.assign(new Error('sin tamaño'), { never: true });
      const body = r.body.getReader();
      for (;;) {
        // Con suficiente por delante se deja de leer: el servidor espera
        while (run === me && !waiting.length && (me.pos > need + LEAD || need > me.pos + LEAD)) await new Promise((ok) => { wake = ok; });
        if (run !== me) return;
        const { done, value } = await body.read();
        if (run !== me) return;
        if (done) {
          if (me.pos < size) throw new Error('se cortó');
          run = null;
          return serve();
        }
        fed = Date.now();
        tries = 0;
        onbytes(me.pos, value);
        keep(me.pos, value);
        me.pos += value.length;
        serve();
      }
    } catch (e) {
      if (run !== me) return;
      me.ctl.abort();
      run = null;
      again(e);
    }
  }
  function again(e) {
    direct = url; // la otra dirección pudo dejar de servir
    if (!waiting.length) return; // nadie lo espera: se vuelve a pedir cuando haga falta
    if (e.never || e.status === 404 || e.status === 410 || tries >= CUT.length) { tries = 0; if (!e.status && !e.never) e.cut = true; for (const w of waiting.splice(0)) w.no(e); return; }
    timer = setTimeout(() => { timer = 0; steer(); }, (e.status === 429 || e.status > 499 ? BUSY : CUT)[tries++]);
  }

  const read = (a, b) => {
    if (dead) return Promise.reject(new Error('cerrado'));
    need = b;
    if (gap(a, b) === b) { wake(); return copy(a, b); }
    return new Promise((ok, no) => { waiting.push({ a, b, ok, no }); steer(); });
  };
  return {
    read,
    size: async () => { if (!size) await read(0, 1); return size; },
    /** Hace cuánto llegó algo del servidor. */
    get quiet() { return Date.now() - fed; },
    /** Se brincó a otro lado: lo que se estaba esperando ya no hace falta. */
    leap() {
      lent = false;
      flips = 0;
      fed = Date.now();
      tries = 0;
      drop();
      for (const w of waiting.splice(0)) w.no(new Error('se brincó'));
    },
    /** Suelta la conexión un momento, para que otro la use, y luego sigue donde iba. */
    lend(yes) { if (lent === yes) return; lent = yes; fed = Date.now(); if (yes) drop(); else steer(); },
    close() { dead = true; clearTimeout(timer); drop(); for (const w of waiting.splice(0)) w.no(new Error('cerrado')); pages.clear(); },
  };
}

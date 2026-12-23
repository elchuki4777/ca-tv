/** Piezas que usan todas las pantallas. Lo que manda el servidor entra siempre como texto, nunca como HTML. */
import { icon } from './icons.js';
import { t } from './i18n.js';
import { fold, initials } from './classify.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return el;
}

const scripts = new Map();
/** Librería de fuera, una sola vez y solo cuando hace falta. [hash]: si el archivo no es el esperado, no corre. */
export const script = (src, integrity, name) => {
  if (!scripts.has(src)) scripts.set(src, (async () => {
    // Se baja como datos y no con <script src>: hay archivos .cjs que el servidor no marca como script
    const r = await fetch(src, { integrity, credentials: 'omit' });
    if (!r.ok) throw new Error(name);
    const url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'text/javascript' }));
    try {
      await new Promise((ok, no) => { const s = h('script', { src: url }); s.onload = ok; s.onerror = () => no(new Error(name)); document.head.append(s); });
    } finally { URL.revokeObjectURL(url); }
    return window[name];
  })().catch((e) => { scripts.delete(src); throw e; }));
  return scripts.get(src);
};

export const button = (cls, name, label, onclick) => h('button', { type: 'button', class: cls, 'aria-label': label, title: label, onclick }, icon(name));

/** Texto nuestro con <b>negritas</b>. */
export const rich = (s) => s.split(/<b>(.*?)<\/b>/).map((x, i) => (i % 2 ? h('b', null, x) : x));

/** Imagen del servidor. Si falta o no carga, quedan las iniciales. */
export function picture(url, name, cls = '') {
  const box = h('span', { class: `pic ${cls}` }, h('span', { class: 'ini', 'aria-hidden': 'true' }, initials(name)));
  if (url) {
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.onload = () => box.classList.add('ok');
    img.onerror = () => img.remove();
    img.src = url;
    box.append(img);
  }
  return box;
}

/** Listas de miles: pinta de a poco conforme se baja. */
export function lazy(box, items, render, size = 40) {
  let n = 0;
  const end = h('i', { class: 'end' });
  const io = new IntersectionObserver((e) => {
    if (!e.some((x) => x.isIntersecting)) return;
    more();
    io.unobserve(end);
    if (n < items.length) io.observe(end); // si aún se ve el final, vuelve a avisar
  }, { rootMargin: '900px' });
  const more = () => {
    end.before(...items.slice(n, (n += size)).map(render));
    if (n >= items.length) end.remove();
  };
  box.append(end);
  more();
  if (n < items.length) io.observe(end);
  return box;
}

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2600);
}

/** Panel que sube desde abajo. */
export function sheet(title, ...body) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title },
    h('div', { class: 'sheet-in' }, h('div', { class: 'sheet-top' }, h('h2', null, title), button('ib', 'close', t('close'), () => d.close())), h('div', { class: 'sheet-body' }, body)));
  d.addEventListener('click', (e) => e.target === d && d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

/** Elegir una opción de una lista: { value, label, count, mark }. */
export function picker(title, options, current, onpick) {
  const list = h('div', { class: 'opts' });
  const draw = (q) => {
    const f = fold(q);
    list.replaceChildren();
    lazy(list, options.filter((o) => !f || fold(o.label).includes(f)), (o) => h('button', { type: 'button', class: 'opt', 'aria-pressed': String(o.value === current), onclick: () => { d.close(); if (o.value !== current) onpick(o.value); } },
      o.mark && h('span', { class: 'mark', 'aria-hidden': 'true' }, o.mark), h('span', { class: 'opt-n' }, o.label), o.count != null && h('small', null, o.count.toLocaleString()), icon('check', 'tick')), 60);
  };
  const find = options.length > 14 && h('label', { class: 'find' }, icon('search'), h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), enterkeyhint: 'search', autocomplete: 'off', oninput: (e) => draw(e.target.value.trim()) }));
  const d = sheet(title, find, list);
  draw('');
  // Sin abrir el teclado: el primer foco va al panel
  d.querySelector('.sheet-body').scrollTop = 0;
  return d;
}

export const loading = (text = t('loading')) => h('div', { class: 'state', role: 'status' }, h('span', { class: 'ring' }), h('p', null, text));
export const empty = (text, ...more) => h('div', { class: 'state' }, h('p', null, text), more);
export const problem = (error, retry) => h('div', { class: 'state', role: 'alert' }, h('p', null, error.message), h('button', { type: 'button', class: 'btn', onclick: retry }, icon('refresh'), t('retry')));
export const bones = (n, cls) => Array.from({ length: n }, () => h('span', { class: `bone ${cls}`, 'aria-hidden': 'true' }));

export const clock = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};

/**
 * Decoración de Navidad: nieve que cae, nieve amontonada en las categorías, el husky con gorro (parpadea y mueve el
 * gorro), "¡Felices fiestas!" y el icono.
 * Todo está aquí, en navidad.css, en navidad.webmanifest y en img/navidad-*. Para quitarla ya: ENCENDIDA = false.
 * Sola se apaga al terminar el día HASTA.
 */
import { lang } from './i18n.js';
import { h } from './ui.js';

const ENCENDIDA = true;
const HASTA = [2027, 1, 6]; // año, mes, día: el último en que se ve, según el reloj del celular
const ICONO = true; // el icono con gorro, para quien instale la app en estas fechas (se le queda hasta que la reinstale)

const active = () => ENCENDIDA && Date.now() < new Date(HASTA[0], HASTA[1] - 1, HASTA[2] + 1).getTime();
const alone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// El celular toma el icono al instalar. En la app ya instalada no se cambia nada: Android le preguntaría a la persona
if (ICONO && active() && !alone()) {
  for (const [rel, href] of [['icon', 'img/navidad-icon-192.png'], ['apple-touch-icon', 'img/navidad-apple-touch-icon.png'], ['manifest', 'navidad.webmanifest']]) document.querySelector(`link[rel=${rel}]`)?.setAttribute('href', href);
}

/** Viste la pantalla que se acaba de abrir, o le quita la decoración si ya pasó la fecha. */
export function navidad(page) {
  const on = active(), hero = page.el.querySelector('.hero');
  document.documentElement.classList.toggle('navidad', on);
  if (page.el.dataset.navidad !== String(on)) {
    page.el.dataset.navidad = on;
    page.el.querySelectorAll('img.logo').forEach((x) => { x.src = on ? 'img/navidad-logo.webp' : 'img/logo_husky_tv.webp'; x.height = on ? 265 : 231; });
    page.el.querySelectorAll('.install img').forEach((x) => { x.src = on && ICONO ? 'img/navidad-icon-192.png' : 'img/icon-192.png'; });
    page.el.querySelectorAll('.navidad-pieza').forEach((x) => x.remove());
    if (on && hero) {
      const en = lang === 'en';
      hero.prepend(h('canvas', { class: 'navidad-pieza navidad-husky', width: WIDE, height: TALL, 'aria-hidden': 'true' }),
        h('img', { class: 'navidad-pieza navidad-letras', src: `img/navidad-${en ? 'en' : 'es'}.webp`, alt: en ? 'Happy Holidays' : '¡Felices fiestas!', width: 775, height: 208 }));
      page.el.querySelector('.tiles')?.addEventListener('pointerdown', (e) => { const tile = e.target.closest('.tile'); if (tile) shake(tile); }, { passive: true });
    }
  }
  // Solo donde no hay video ni listas largas: Inicio, Perfil y la entrada
  play(on && !!(hero || page.bare || page.tab === 'profile'), on ? page.el.querySelector('.navidad-husky') : null);
}

// ---------- El reloj: mueve la nieve y al husky, 30 veces por segundo ----------
const still = matchMedia('(prefers-reduced-motion: reduce)');
let frame = 0, last = 0, clock = 0, husky = null, debut = true;

function play(on, dog) {
  cancelAnimationFrame(frame);
  husky = dog;
  if (box) box.hidden = !on;
  if (!on || (!box && !snow())) return;
  box.classList.toggle('delante', !!husky);
  fit();
  last = 0;
  clock = 1.5;
  soon = 3.5;
  bits.length = 0;
  if (husky) ready().then(() => {
    // La primera vez el gorro le cae en la cabeza; después ya lo trae puesto
    if (debut && !still.matches) clock = -1.4;
    debut = false;
    if (husky) paint(husky, still.matches ? null : clock);
  });
  if (!still.matches) frame = requestAnimationFrame(tick);
}

function tick(now) {
  frame = requestAnimationFrame(tick);
  if (now - last < (clock < 1 ? 12 : 29)) return;
  const s = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  fall(s);
  clock += s;
  if (husky && clock > soon) {
    // De rato en rato se le cae tantita nieve a una de las categorías que se están viendo
    soon = clock + 3 + Math.random() * 3;
    const seen = [...document.querySelectorAll('.home .tile')].filter((x) => { const r = x.getBoundingClientRect(); return r.top > 0 && r.top < innerHeight - 100; });
    if (seen.length) shake(seen[Math.floor(Math.random() * seen.length)]);
  }
  if (husky && scrollY < husky.offsetHeight + 60) paint(husky, clock);
}

// ---------- La nieve que cae: un lienzo que no recibe toques. En Inicio va entre las fotos y las letras; si no, al fondo ----------
let box = null, pen = null, flakes = [], W = 0, H = 0;
let bits = [], life = 0, soon = 0; // la nieve que se cae de una categoría

function snow() {
  const c = h('canvas', { id: 'nieve', 'aria-hidden': 'true' });
  pen = c.getContext('2d');
  if (!pen) return null;
  document.body.prepend(c);
  addEventListener('resize', () => !box.hidden && fit());
  return (box = c);
}

function fit() {
  const w = box.clientWidth, t = box.clientHeight, k = Math.min(devicePixelRatio || 1, 1.5);
  if (w === W && t === H) return;
  [W, H] = [w, t];
  box.width = w * k;
  box.height = t * k;
  pen.setTransform(k, 0, 0, k, 0, 0);
  pen.fillStyle = '#fff';
  const n = Math.round(Math.min(90, Math.max(28, (w * t) / 7500)));
  flakes = Array.from({ length: n }, () => {
    const near = Math.random() ** 2; // pocos copos grandes, muchos chiquitos
    return { x: Math.random() * w, y: Math.random() * t, r: 0.9 + near * 2.3, v: 13 + near * 27, a: 0.3 + near * 0.5, sway: 5 + Math.random() * 13, at: Math.random() * 6.3, turn: 0.3 + Math.random() * 0.5 };
  });
  fall(0);
}

function fall(s) {
  pen.clearRect(0, 0, W, H);
  for (const f of flakes) {
    f.at += f.turn * s;
    f.y += f.v * s;
    if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
    pen.globalAlpha = f.a;
    pen.beginPath();
    pen.arc(f.x + Math.sin(f.at) * f.sway, f.y, f.r, 0, 6.3);
    pen.fill();
  }
  if (!bits.length) return;
  life -= s / 1.1;
  if (life <= 0) { bits.length = 0; return; }
  pen.globalAlpha = Math.min(0.92, life * 1.5);
  pen.beginPath();
  for (const b of bits) {
    b.vy += 150 * s;
    b.x += b.vx * s;
    b.y += b.vy * s;
    pen.moveTo(b.x + b.r, b.y);
    pen.arc(b.x, b.y, b.r, 0, 6.3);
  }
  pen.fill();
}

/** Se sacude la nieve de una categoría: al tocarla, y de vez en cuando sola. */
function shake(tile) {
  if (still.matches || !box || box.hidden) return;
  const r = tile.getBoundingClientRect(), n = Math.round(12 + r.width / 20);
  bits = Array.from({ length: n }, () => ({ x: r.left + Math.random() * r.width, y: r.top + 3 + Math.random() * 12, vx: (Math.random() - 0.5) * 30, vy: Math.random() * 36, r: 0.8 + Math.random() * 1.2 }));
  life = 1;
}

// ---------- El husky ----------
// Medidas en unidades del dibujo: 1870 x 1749 (620 x 580 puntos), desde (-405, -260). En el lienzo sobra lugar a la derecha
// para la bolita, y ROOM puntos arriba para que el gorro caiga desde la orilla de la pantalla
const ROOM = 270, WIDE = 680, TALL = 580 + ROOM, K = 620 / 1870, X = 405, Y = 260 + ROOM / K;
// Cada ojo: centro, giro, medio ancho y cuánto abarca hacia arriba y hacia abajo
const EYES = [[628, 913, 0.471, 98, 46, 48], [1036, 948, -0.663, 74, 30, 38]];
// Las piezas del gorro en su hoja [x, y, ancho, alto] y a dónde van
const CLOTH = [0, 0, 1014, 836, 466, -262], BAND = [0, 842, 748, 276, 428, 400], BALL = [750, 842, 264, 264];
const pics = ['husky', 'gorro'].map(() => new Image());
let loaded = null;
const ready = () => (loaded ||= Promise.all(pics.map((i, n) => { i.src = `img/navidad-${['husky', 'gorro'][n]}.webp`; return i.decode().catch(() => {}); })));

const blink = (x) => (x < 0 || x > 0.27 ? 0 : x < 0.08 ? x / 0.08 : x < 0.14 ? 1 : 1 - (x - 0.14) / 0.13);
const ring = (x) => (x < 0 ? 0 : Math.exp(-2.2 * x) * Math.sin(9 * x)); // se mece y se va calmando
/** Cómo está el husky en el segundo [t]: párpados, brillo de los ojos, cuánto se mece el gorro y qué tan arriba está. */
function pose(t) {
  if (t == null) return { lid: 0, glow: 0, sway: 0, up: 0 };
  const c = Math.max(0, t) % 11, hit = t + 0.62; // cada 11 segundos cierra los ojos un rato y los abre encendidos
  return {
    lid: t < 0 ? 1 : c < 0.14 ? 1 - c / 0.14 : c > 9.6 ? Math.min(1, (c - 9.6) / 0.3) : Math.max(blink(c - 3.2), blink(c - 6.1), blink(c - 6.45)),
    glow: t < 0 ? 0 : Math.min(1, c / 0.08) * Math.exp(-2.4 * c),
    sway: 0.8 * Math.sin(t * 1.75) + 0.2 * Math.sin(t * 2.7 + 1) + 1.6 * ((t < 0 ? 0 : ring(c)) + ring(hit)),
    up: t < -1.1 ? 1 : hit < 0 ? 1 - ((t + 1.1) / 0.48) ** 2 : 0.09 * Math.abs(Math.sin(hit * 12)) * Math.exp(-6 * hit),
  };
}

export function paint(canvas, t) {
  const c = canvas.getContext('2d'), [dog, sheet] = pics;
  if (!c || !dog.naturalWidth || !sheet.naturalWidth) return;
  const { lid, glow, sway, up } = pose(t), k = sheet.naturalWidth / 1014, lift = Math.round(up * (330 + ROOM));
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, WIDE, TALL);
  c.drawImage(dog, 0, ROOM);
  c.setTransform(K, 0, 0, K, X * K, Y * K);
  for (const [x, y, turn, w, above, below] of EYES) {
    if (lid > 0) {
      // El párpado baja desde la ceja, y abajo lleva su orilla negra
      const edge = 2 * (lid * (above + below) - above), skin = c.createLinearGradient(0, -above, 0, below);
      ['#121316', '#474a52', '#7b7f89'].forEach((color, i) => skin.addColorStop(i / 2, color));
      c.save();
      c.translate(x, y);
      c.rotate(turn);
      c.fillStyle = skin;
      c.beginPath(); c.moveTo(-w, 0); c.quadraticCurveTo(0, -2 * above, w, 0); c.quadraticCurveTo(0, edge, -w, 0); c.fill();
      c.fillStyle = '#000';
      c.beginPath(); c.moveTo(-w - 8, -4); c.quadraticCurveTo(0, edge - 32, w + 8, -2); c.quadraticCurveTo(0, edge + 18, -w - 8, -4); c.fill();
      c.restore();
    }
    if (glow > 0.01) {
      const r = w * 2.3, light = c.createRadialGradient(0, 0, 0, 0, 0, r);
      light.addColorStop(0, `rgba(255,96,64,${glow})`);
      light.addColorStop(0.3, `rgba(255,16,8,${glow * 0.6})`);
      light.addColorStop(1, 'rgba(255,0,0,0)');
      c.fillStyle = light;
      for (const [sx, sy] of [[1, 1], [2.4, 0.07]]) { c.save(); c.translate(x, y); c.scale(sx, sy); c.beginPath(); c.arc(0, 0, r, 0, 6.3); c.fill(); c.restore(); }
    }
  }
  // La tela va en tiras de 3 puntos: entre más arriba, más se recorre, y así se dobla
  c.setTransform(1, 0, 0, 1, 0, 0);
  const bend = (y) => 68 * K * sway * Math.max(0, (540 - y) / 760) ** 1.6;
  const [, , cw, ch, cx, cy] = CLOTH, left = (cx + X) * K, top = Math.round((cy + Y) * K) - lift;
  for (let y = 0; y < ch * K; y += 3) c.drawImage(sheet, 0, (y / K) * k, cw * k, (3 / K) * k, left + bend(cy + y / K), top + y, cw * K, 3);
  // La bolita cuelga de la punta y se mece un poco después
  const [bx, by, bw, bh] = BALL;
  c.save();
  c.translate((1262 + X) * K + bend(-8), (-8 + Y) * K - lift);
  c.rotate(0.2 * (t == null ? 0 : pose(t - 0.16).sway));
  c.drawImage(sheet, bx * k, by * k, bw * k, bh * k, (1164 - 1262) * K, (-116 + 8) * K, bw * K, bh * K);
  c.restore();
  const [ax, ay, aw, ah, tx, ty] = BAND;
  c.drawImage(sheet, ax * k, ay * k, aw * k, ah * k, (tx + X) * K, (ty + Y) * K - lift, aw * K, ah * K);
}

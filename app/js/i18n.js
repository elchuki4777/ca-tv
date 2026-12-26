/** Textos en español e inglés. Por defecto, el idioma del celular. */
import { PC } from './device.js';

const T = {
  home: ['Inicio', 'Home'], live: ['En vivo', 'Live'], live_tv: ['TV en vivo', 'Live TV'], movies: ['Películas', 'Movies'], series: ['Series', 'Series'],
  profile: ['Perfil', 'Profile'], sports: ['Deportes', 'Sports'], news: ['Noticias', 'News'], college: ['Colegial', 'College'], favorites: ['Favoritos', 'Favorites'],
  watching: ['Seguir viendo', 'Keep watching'], recents: ['Últimos canales', 'Recent channels'],
  sign_in: ['Iniciar sesión', 'Sign in'], user: ['Usuario', 'Username'], pass: ['Contraseña', 'Password'], enter: ['Entrar', 'Sign in'], entering: ['Entrando…', 'Signing in…'],
  show_pass: ['Mostrar contraseña', 'Show password'], hide_pass: ['Ocultar contraseña', 'Hide password'],
  no_account: ['¿No tienes cuenta?', 'Don’t have an account?'], ask_account: ['Pídela por WhatsApp', 'Ask for one on WhatsApp'],
  need_both: ['Escribe tu usuario y tu contraseña.', 'Type your username and password.'],
  e_wrong: ['Usuario o contraseña incorrectos. Revísalos e inténtalo otra vez.', 'Wrong username or password. Check them and try again.'],
  e_expired: ['Tu cuenta venció. Escríbenos por WhatsApp para renovarla.', 'Your account has expired. Message us on WhatsApp to renew it.'],
  e_expired_on: ['Tu cuenta venció el {0}. Escríbenos por WhatsApp para renovarla.', 'Your account expired on {0}. Message us on WhatsApp to renew it.'],
  e_blocked: ['Tu cuenta está desactivada. Escríbenos por WhatsApp.', 'Your account is disabled. Message us on WhatsApp.'],
  e_down: ['El servidor no responde. Espera un momento e inténtalo otra vez.', 'The server isn’t responding. Wait a moment and try again.'],
  e_offline: ['No tienes internet. Revisa tu conexión e inténtalo otra vez.', 'You’re offline. Check your connection and try again.'],
  retry: ['Reintentar', 'Try again'], cancel: ['Cancelar', 'Cancel'], close: ['Cerrar', 'Close'], back: ['Regresar', 'Back'], loading: ['Cargando…', 'Loading…'],
  loading_channels: ['Cargando tus canales…', 'Loading your channels…'],
  search: ['Buscar', 'Search'], search_channel: ['Buscar un canal', 'Find a channel'], search_movie: ['Buscar una película', 'Find a movie'], search_series: ['Buscar una serie', 'Find a series'],
  channels: ['Canales', 'Channels'], all: ['Todos', 'All'], all_f: ['Todas', 'All'], category: ['Categoría', 'Category'], categories: ['Categorías', 'Categories'], country: ['País', 'Country'],
  no_results: ['No encontramos “{0}”. Prueba con menos letras.', 'Nothing found for “{0}”. Try fewer letters.'],
  type_to_search: ['Escribe el nombre para buscar.', 'Type a name to search.'], no_channels: ['No hay canales aquí.', 'No channels here.'],
  no_favs: ['Aún no tienes favoritos. Toca la estrella de un canal para guardarlo aquí.', 'No favorites yet. Tap the star on a channel to save it here.'],
  no_titles: ['No hay nada en esta categoría.', 'Nothing in this category.'], see_all: ['Ver todo', 'See all'], n_channels: ['{0} canales', '{0} channels'],
  add_fav: ['Guardar en favoritos', 'Add to favorites'], del_fav: ['Quitar de favoritos', 'Remove from favorites'], fav_added: ['Guardado en favoritos', 'Added to favorites'], fav_removed: ['Quitado de favoritos', 'Removed from favorites'],
  now: ['Ahora', 'Now'], no_guide: ['Este canal no trae programación.', 'This channel has no guide.'], more_in: ['Más en {0}', 'More in {0}'],
  play: ['Reproducir', 'Play'], resume: ['Seguir en {0}', 'Resume at {0}'], from_start: ['Desde el principio', 'From the beginning'], season: ['Temporada {0}', 'Season {0}'], episode: ['Episodio {0}', 'Episode {0}'],
  next_ep: ['Siguiente episodio', 'Next episode'], seen: ['Vista', 'Watched'], cast: ['Reparto', 'Cast'], director: ['Dirección', 'Director'], no_plot: ['Sin descripción.', 'No description.'], no_eps: ['Esta serie todavía no tiene episodios.', 'This series has no episodes yet.'],
  pause: ['Pausar', 'Pause'], back10: ['Atrasar 10 segundos', 'Back 10 seconds'], fwd10: ['Adelantar 10 segundos', 'Forward 10 seconds'], full: ['Pantalla completa', 'Full screen'], mini: ['Minimizar', 'Minimize'], grow: ['Ver en grande', 'Back to full view'], pip: ['Seguir viendo fuera de la app', 'Keep watching outside the app'], airplay: ['Ver en la tele con AirPlay', 'Watch on TV with AirPlay'], position: ['Avance del video', 'Video position'],
  prev_ch: ['Canal anterior', 'Previous channel'], next_ch: ['Canal siguiente', 'Next channel'], get_vlc: ['Descargar VLC', 'Get VLC'], no_sound: ['¿Sin sonido? Ábrelo en VLC', 'No sound? Open it in VLC'],
  audio_n: ['Audio {0}', 'Audio {0}'], latin: ['Latino', 'Latin American'], spain: ['España', 'Spain'], original: ['Idioma original', 'Original language'], subbed: ['con subtítulos', 'Spanish subtitles'],
  finding_voice: ['Buscando el idioma…', 'Finding the language…'], preparing: ['Preparando el audio…', 'Getting the audio ready…'], more_voices: ['Buscando más idiomas…', 'Looking for more languages…'], voices_soon: ['Buscando…', 'Checking…'], see_voices: ['Ver idiomas', 'See languages'],
  old_file: ['Es un archivo viejo: en el celular se abre con VLC, que es gratis.', 'It’s an old file: on a phone it opens with VLC, which is free.'],
  one_voice: ['Solo está en este idioma.', 'Only available in this language.'], no_voices: ['No se pudo ver en qué idiomas está. Vuelve a intentar en un momento.', 'Couldn’t check which languages it has. Try again in a moment.'], in_vlc: ['Se ve en VLC', 'Plays in VLC'], other_voice: ['Escoger otro idioma', 'Choose another language'],
  quality: ['Calidad', 'Quality'], quality_of: ['Calidad de las películas', 'Movie quality'], q_auto: ['Automática', 'Automatic'], q_now: ['Ahora: {0}', 'Now: {0}'], q_best: ['La que mejor se ve en tu celular', 'The one that looks best on your phone'],
  q_4K: ['La más nítida. Necesita internet rápido', 'The sharpest. Needs fast internet'], q_1440p: ['Muy nítida', 'Very sharp'], q_1080p: ['Muy buena imagen', 'Very good picture'], q_720p: ['Buena imagen y gasta menos internet', 'Good picture, uses less data'], q_480p: ['Para internet lento', 'For slow internet'], q_360p: ['La que menos internet gasta', 'Uses the least data'],
  q_in: ['Solo en {0}', 'Only in {0}'], q_left: ['Hay copias que no se pudieron revisar. Vuelve a abrir esta lista en un momento.', 'Some copies couldn’t be checked. Open this list again in a moment.'], q_one: ['Solo viene en {0}.', 'Only comes in {0}.'], q_none: ['No se pudo ver en qué calidades está. Vuelve a intentar en un momento.', 'Couldn’t check which qualities it has. Try again in a moment.'], q_all: ['Se usa también en las demás películas y series que la tengan.', 'Also used for the other movies and series that have it.'], more_q: ['Buscando más calidades…', 'Looking for more qualities…'], q_slow: ['Tu internet va lento: ahora se ve en {0}', 'Your internet is slow: now playing in {0}'],
  fill: ['Llenar pantalla', 'Fill screen'], whole: ['Imagen completa', 'Whole picture'],
  mini_tip: ['Sigue mientras andas en la app. Para verlo afuera, entra a Perfil.', 'It keeps playing inside the app. To watch it outside, go to Profile.'],
  o_text: ['El iPhone no deja que una app agregada al inicio siga en cuadrito al salir. En Safari sí se puede.', 'iPhone doesn’t let an app on the Home Screen keep a small window after you leave. Safari does.'],
  o_1: ['Copia el enlace, pégalo en <b>Safari</b> y entra con tu cuenta.', 'Copy the link, paste it in <b>Safari</b> and sign in.'], o_2: ['Pon un canal o una película y toca <b>Minimizar</b>.', 'Play a channel or a movie and tap <b>Minimize</b>.'], o_3: ['Sal a otra app. El video sigue encima.', 'Go to another app. The video stays on top.'],
  o_icon: ['¿Prefieres que el ícono abra en Safari? Bórralo y agrégalo otra vez con “Abrir como app web” apagado (iOS 26 o más nuevo).', 'Want the icon to open in Safari? Remove it and add it again with “Open as Web App” off (iOS 26 or newer).'], copy_link: ['Copiar enlace', 'Copy link'], copied: ['Enlace copiado', 'Link copied'],
  reconnecting: ['Reconectando…', 'Reconnecting…'], tap_play: ['Toca para reproducir', 'Tap to play'],
  v_live: ['Este canal no está transmitiendo. Prueba otro o vuelve a intentar.', 'This channel isn’t broadcasting. Try another one or try again.'],
  v_refused: ['El servidor no dejó ver este video. Si tu cuenta está abierta en otro equipo, ciérrala ahí y vuelve a intentar.', 'The server didn’t allow this video. If your account is open on another device, close it there and try again.'],
  v_busy: ['El servidor está ocupado. Espera unos segundos y vuelve a intentar.', 'The server is busy. Wait a few seconds and try again.'],
  v_movie: ['No se pudo reproducir. Vuelve a intentar.', 'Couldn’t play it. Try again.'],
  v_format: ['Este video viene en un formato que el navegador no abre. Puedes verlo con VLC, que es gratis.', 'This video is in a format the browser can’t open. You can watch it with VLC, which is free.'], open_vlc: ['Abrir en VLC', 'Open in VLC'],
  n_days: ['Te quedan {0} días', '{0} days left'], n_on: ['Tu cuenta vence el {0}', 'Your account expires on {0}'], n_today: ['Tu cuenta vence hoy', 'Your account expires today'],
  n_tomorrow: ['Tu cuenta vence mañana', 'Your account expires tomorrow'], n_expired: ['Tu cuenta venció', 'Your account expired'],
  active: ['Activa', 'Active'], expires: ['Vence', 'Expires'], never: ['Sin vencimiento', 'Never'], devices: ['Equipos a la vez', 'Devices at once'],
  language: ['Idioma', 'Language'], automatic: ['Automático (el del celular)', 'Automatic (phone language)'], refresh: ['Actualizar canales y películas', 'Refresh channels and movies'], refreshed: ['Listas actualizadas', 'Lists refreshed'],
  help: ['Ayuda por WhatsApp', 'Help on WhatsApp'], install: ['Instalar en el celular', 'Install on your phone'], i_short: ['Instalar', 'Install'], sign_out: ['Cerrar sesión', 'Sign out'],
  sign_out_q: ['¿Cerrar sesión?', 'Sign out?'], sign_out_text: ['Se borran de este celular tus favoritos y lo que estabas viendo.', 'Your favorites and watch history are removed from this phone.'], version: ['Versión {0}', 'Version {0}'],
  i_title: ['Pon Husky TV en tu pantalla de inicio', 'Put Husky TV on your home screen'], i_text: ['Se abre como una app: con su ícono y sin la barra del navegador.', 'It opens like an app: its own icon and no browser bar.'],
  i_banner: ['Instala la app en tu celular', 'Install the app on your phone'],
  i_ios1: ['Abre esta página en <b>Safari</b> y toca <b>Compartir</b>.', 'Open this page in <b>Safari</b> and tap <b>Share</b>.'], i_ios1b: ['¿No lo ves? Toca primero los tres puntos.', 'Don’t see it? Tap the three dots first.'],
  i_ios2: ['Baja y toca <b>Agregar a inicio</b>.', 'Scroll down and tap <b>Add to Home Screen</b>.'], i_ios3: ['Toca <b>Agregar</b>. Abre Husky TV desde su ícono y entra con tu cuenta.', 'Tap <b>Add</b>. Open Husky TV from its icon and sign in.'],
  i_and1: ['Abre esta página en <b>Chrome</b> y toca los <b>tres puntos</b> de arriba.', 'Open this page in <b>Chrome</b> and tap the <b>three dots</b> at the top.'], i_and2: ['Toca <b>Agregar a pantalla principal</b> o <b>Instalar app</b>.', 'Tap <b>Add to Home screen</b> or <b>Install app</b>.'], i_and3: ['Toca <b>Instalar</b>. Abre Husky TV desde su ícono.', 'Tap <b>Install</b>. Open Husky TV from its icon.'],
  i_pc: ['Abre este link en tu celular para instalarla.', 'Open this link on your phone to install it.'],
  old_file_pc: ['Es un archivo viejo que la computadora no abre. En la TV sí se ve.', 'It’s an old file this computer can’t open. It does play on the TV.'],
  v_format_pc: ['Este video viene en un formato que la computadora no abre. Prueba con otra calidad o en la TV.', 'This video is in a format this computer can’t open. Try another quality, or the TV.'],
  no_sound_pc: ['Este sonido no se puede oír en la computadora', 'This sound can’t be played on a computer'], q_best_pc: ['La que mejor se ve en tu computadora', 'The one that looks best on your computer'],
  automatic_pc: ['Automático (el de la computadora)', 'Automatic (computer language)'], install_pc: ['Instalar en la computadora', 'Install on this computer'],
  sign_out_text_pc: ['Se borran de esta computadora tus favoritos y lo que estabas viendo.', 'Your favorites and watch history are removed from this computer.'],
  i_banner_pc: ['Instala la app en tu computadora', 'Install the app on your computer'], i_title_pc: ['Pon Husky TV en tu computadora', 'Put Husky TV on your computer'], i_text_pc: ['Se abre en su propia ventana, con su icono en el escritorio.', 'It opens in its own window, with its icon on your desktop.'],
  i_pc1: ['En <b>Chrome</b> o <b>Edge</b>, abre el menú de los <b>tres puntos</b>.', 'In <b>Chrome</b> or <b>Edge</b>, open the <b>three dots</b> menu.'], i_pc2: ['Busca <b>Instalar</b> Husky TV. En Edge está en <b>Aplicaciones</b>, y en Chrome en <b>Transmitir, guardar y compartir</b>.', 'Look for <b>Install</b> Husky TV. In Edge it’s under <b>Apps</b>, in Chrome under <b>Cast, save, and share</b>.'],
  wa_help_pc: ['Hola, necesito ayuda con Husky TV en la computadora', 'Hi, I need help with Husky TV on my computer'],
  volume: ['Volumen', 'Volume'], mute: ['Quitar el sonido', 'Mute'], unmute: ['Poner el sonido', 'Unmute'], row_left: ['Ver los de antes', 'Scroll left'], row_right: ['Ver más', 'Scroll right'], pick_channel: ['Elige un canal de la lista', 'Pick a channel from the list'],
  keys: ['Teclado: <b>F</b> pantalla completa, <b>espacio</b> pausa, <b>flechas</b> volumen y canal, <b>M</b> sin sonido', 'Keyboard: <b>F</b> full screen, <b>space</b> pause, <b>arrows</b> volume and channel, <b>M</b> mute'],
  wa_account: ['Hola, quiero una cuenta de Husky TV', 'Hi, I want a Husky TV account'], wa_help: ['Hola, necesito ayuda con Husky TV en el celular', 'Hi, I need help with Husky TV on my phone'],
  other_cat: ['Sin categoría', 'Uncategorized'], untitled: ['Sin título', 'Untitled'],
};

const choice = () => localStorage.getItem('lang') || '';
const device = () => (/^(es|ca|gl|eu|pt)\b/i.test(navigator.language || '') ? 'es' : 'en');
export let lang = choice() || device();
export const langChoice = choice;
export const locale = () => (lang === 'es' ? 'es-MX' : 'en-US');

export function setLang(v) {
  if (v) localStorage.setItem('lang', v); else localStorage.removeItem('lang');
  lang = v || device();
  document.documentElement.lang = lang;
}

export function t(key, ...args) {
  const say = (PC && T[`${key}_pc`]) || T[key], s = say ? say[lang === 'es' ? 0 : 1] : key; // los textos que en la computadora dicen otra cosa terminan en _pc
  return args.length ? s.replace(/\{(\d)\}/g, (_, i) => args[i]) : s;
}

// Palabras con las que los servidores nombran categorías y géneros; las mismas de la app de la TV
const WORDS = [
  ['especial (?:de )?navidad', 'christmas special'], ['top estrenos', 'top new releases'], ['en emisi[oó]n', 'now airing'], ['estrenos?', 'new releases'],
  ['versi[oó]n no final', 'early version'], ['lo mejor de (\\d+) a (\\d+)', 'best of $1 to $2'], ['subtitulad[oa]s', 'original audio (subtitled)'],
  ['(?:pelis|pel[ií]culas) que debes ver', 'must-see movies'], ['de culto', 'cult'], ['eventos deportivos', 'sports events'], ['universo marvel', 'marvel universe'],
  ['universo d\\.?c\\.?', 'DC universe'], ['solo eventos?', 'events only'], ['deportes diarios', 'daily sports'], ['deportes latinos', 'latin sports'], ['otros deportes', 'other sports'],
  ['ciencia ficci[oó]n', 'science fiction'], ['cine latino', 'latin movies'], ['cine mexicano', 'mexican movies'], ['pel[ií]culas? de tv', 'TV movie'],
  ['terror ?/ ?horror', 'horror'], ['suspenso ?/ ?thriller', 'thriller'], ['sin categor[ií]a', 'uncategorized'], ['am[eé]rica latina', 'latin america'],
  ['corea del sur', 'south korea'], ['estados unidos', 'united states'], ['reino unido', 'united kingdom'], ['deportes?', 'sports'], ['noticias', 'news'], ['infantil(?:es)?', 'kids'],
  ['pel[ií]culas?', 'movies'], ['cine', 'movies'], ['m[uú]sica', 'music'], ['musicales', 'musicals'], ['acci[oó]n', 'action'], ['aventuras?', 'adventure'], ['animaci[oó]n', 'animation'],
  ['comedias?', 'comedy'], ['crimen', 'crime'], ['documental(?:es)?', 'documentary'], ['familiar', 'family'], ['familia', 'family'], ['fantas[ií]a', 'fantasy'], ['historia', 'history'],
  ['misterio', 'mystery'], ['b[eé]licas?', 'war'], ['guerra', 'war'], ['suspenso', 'thriller'], ['suspense', 'thriller'], ['terror', 'horror'], ['religios[oa]s?', 'faith'],
  ['novelas', 'telenovelas'], ['doramas', 'k-dramas'], ['español[ea]s', 'spanish'], ['mexican[oa]s', 'mexican'], ['colombian[oa]s', 'colombian'], ['argentin[oa]s', 'argentinian'],
  ['turc[oa]s', 'turkish'], ['corean[oa]s', 'korean'], ['brasileñ[oa]s', 'brazilian'], ['entretenimiento', 'entertainment'], ['variedades', 'variety'], ['cultura', 'culture'],
  ['especiales', 'specials'], ['especial', 'special'], ['eventos', 'events'], ['canales', 'channels'], ['adultos', 'adults'], ['combate', 'combat sports'], ['tenis', 'tennis'],
  ['f[uú]tbol', 'soccer'], ['latinos', 'latin'], ['internacionales', 'international'], ['m[eé]xico', 'mexico'], ['españa', 'spain'], ['panam[aá]', 'panama'], ['per[uú]', 'peru'],
  ['brasil', 'brazil'], ['canad[aá]', 'canada'], ['exclusiv[oa]', 'exclusive'],
].map(([es, en]) => [new RegExp(`(^|[^\\p{L}])(${es})(?![\\p{L}])`, 'giu'), en]);
const done = new Map();

/** Nombre de una categoría del servidor en el idioma de la app. Lo que no se conoce se deja igual. */
export function cat(name) {
  if (lang === 'es' || !name) return name;
  if (!done.has(name)) {
    done.set(name, WORDS.reduce((text, [re, en]) => text.replace(re, (all, before, hit, ...g) => {
      const out = en.replace(/\$(\d)/g, (_, i) => g[i - 1]);
      return before + (hit.length > 3 && hit === hit.toUpperCase() ? out.toUpperCase() : /^\p{Lu}/u.test(hit) ? out[0].toUpperCase() + out.slice(1) : out);
    }), name));
  }
  return done.get(name);
}

export function countryName(code) {
  const c = code === 'uk' ? 'GB' : code.toUpperCase();
  try { return new Intl.DisplayNames([locale()], { type: 'region' }).of(c) || c; } catch { return c; }
}
export const flag = (code) => (code === 'uk' ? 'gb' : code).toUpperCase().replace(/[A-Z]/g, (l) => String.fromCodePoint(0x1f1a5 + l.charCodeAt(0)));

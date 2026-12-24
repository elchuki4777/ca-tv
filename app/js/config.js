// Direcciones del servidor de Husky TV: la principal y sus respaldos, las mismas de la app de la TV.
// Aquí solo va la dirección, nunca una cuenta: cualquiera puede leer este archivo.
export const SERVERS = [
  'https://bg45ss.cooteg.cc',
  'https://a6v9ss.cooteg.cc',
  'https://r3f2ss.cooteg.ch',
];

export const VERSION = '1.0.10';
export const PHONE = '+1 (619) 891-4607';
export const WHATSAPP = '16198914607';

// Reproductor de canales para Android. El iPhone no lo usa ni lo descarga.
export const HLS_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1.7.5/dist/hls.min.js';
export const HLS_HASH = 'sha256-maQwL8IULTbCIas0qIoIBO/h9GcLRCDajipxL0932Fo=';

// Separa los audios de una película (español latino, de España, inglés…). También solo cuando hace falta.
export const MEDIA_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.cjs';
export const MEDIA_HASH = 'sha256-RE2Ll6rlG5xwKz66VQasRbKu6WvEHZ52Ul5/uVe8tl0=';
// Convierte el sonido Dolby (AC3) en los Android que no lo abren; el iPhone sí lo abre solo.
export const DOLBY_URL = 'https://cdn.jsdelivr.net/npm/@mediabunny/ac3@1.66.8/dist/bundles/mediabunny-ac3.min.js';
export const DOLBY_HASH = 'sha256-z4KueUegdgL5Nxmk+Nfv0L1lQkhN1DcCkXxS9+hVyTw=';

/** En qué equipo se abrió la app. */
const ua = navigator.userAgent;
export const IOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const ANDROID = /Android/.test(ua);
/** Computadora: se maneja con ratón y teclado. */
export const PC = !IOS && !ANDROID && matchMedia('(hover: hover) and (pointer: fine)').matches;
/** Si cabe la vista de computadora: menú a la izquierda y, en TV en vivo, la lista a un lado del video. */
export const wide = matchMedia('(min-width: 900px)');
export const desk = () => PC && wide.matches;
document.documentElement.classList.toggle('pc', PC);

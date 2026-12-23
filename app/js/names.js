/** Nombres de películas y series: qué es el título y qué son etiquetas del servidor. */
import { fold } from './classify.js';

const YEAR = /^\s*(19|20)\d{2}\s*$/, LETTER = /[\p{L}\p{N}]/u;
const ORDER = /\b(parte|part|pt|vol|volumen|volume|cap[ií]tulo|chapter|episodio|temporada|libro|book)\b|^\s*\d{1,2}\s*$|\d\s*[ªº]/iu; // distingue a una película de otra
export const START = /^\s*(S\d{1,2}E\d{1,3}|\d{1,2}\.)\s*-\s*/i; // "S01E02 - After…", "2.- Godzilla": el orden en que las puso el servidor
const TAGS = /\s+(4k|uhd|fhd|hd|\d{3,4}p|60 ?fps|cam|ts|hdts|latino|castellano|subt?|subtitulad[oa]s?|dual|remasterizad[oa]|(cam )?no final)\.?$/i;

/** "¿Qué pasó ayer? (2009) [4K]" -> "¿Qué pasó ayer?". Lo que es parte del título se queda: "(Parte 1)", "(500) días". */
export function clean(name) {
  let s = name.replace(/[[(]([^\])]*)[\])]/g, (all, text, at) => (at && YEAR.test(text) ? ' ' : !at || LETTER.test(name[at - 1]) || LETTER.test(name[at + all.length] || '') ? text : ORDER.test(text) ? ` ${text} ` : ' '))
    .replace(/^\s*[A-Z0-9]{2,6}\s*\|\s*/, '').replace(START, '').replace(/\s+/g, ' ').trim();
  while (TAGS.test(s)) s = s.replace(TAGS, '');
  return s || name;
}

// "Parte II", "Parte Dos" y "2" son lo mismo; "&" es "y", y un "El" de más al principio no cuenta
const SAME = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9', one: '1', two: '2', three: '3', four: '4', five: '5', uno: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5', and: 'y', parte: '', part: '', capitulo: '', chapter: '' };
export const norm = (name) => {
  const w = fold(clean(name)).replace(/&/g, ' y ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').map((x) => SAME[x] ?? x).filter(Boolean);
  if (w.length > 1 && /^(el|la|los|las|un|una|the|an?)$/.test(w[0])) w.shift();
  return w.join(' ') || fold(name).trim();
};
export const flat = (n) => n.replace(/ /g, ''); // "Intensa Mente" y "Intensamente"

// Découpe un message reçu (WhatsApp, SMS) en blocs à lire.
import { findReferences, spokenLabel } from './references.js';

/** Retire l'en-tête d'export WhatsApp, la mise en forme et les liens. */
export function cleanLine(line) {
  return line
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
    .replace(/^\[\d{1,2}[/.]\d{1,2}[/.]\d{2,4},? \d{1,2}:\d{2}(?::\d{2})?\] [^:]{1,40}: /, '')
    .replace(/^\d{1,2}[/.]\d{1,2}[/.]\d{2,4},? (?:à )?\d{1,2}:\d{2} - [^:]{1,40}: /, '')
    .replace(/(^|[\s(])([*_~])(\S(?:.*?\S)?)\2(?=$|[\s).,;:!?])/g, '$1$3')
    .replace(/https?:\/\/\S+/g, '')
    .trim();
}

const letters = (s) => s.replace(/[^\p{L}\s'’-]/gu, ' ').split(/\s+/).filter((w) => /\p{L}/u.test(w));

function withoutRefs(line, refs) {
  let out = '', at = 0;
  for (const r of refs) { out += `${line.slice(at, r.start)} `; at = r.end; }
  return out + line.slice(at);
}

/**
 * Renvoie une suite de blocs :
 *   { type: 'text', text }              une ligne du message
 *   { type: 'passage', ref, following } une référence, et le texte qui la suit
 */
export function parseMessage(raw) {
  const blocks = [];
  let open = [];
  for (const source of raw.split(/\r?\n/)) {
    const line = cleanLine(source);
    if (!line) continue;
    const refs = findReferences(line);
    const rest = refs.length ? withoutRefs(line, refs) : line;
    if (refs.length) open = [];
    // « Psaume du jour : Ps 22 » n'apporte rien de plus que le passage.
    if (!refs.length || letters(rest).length > 4) {
      if (letters(line).length || /\d/.test(line)) blocks.push({ type: 'text', text: line });
    }
    if (refs.length) {
      open = refs.map((ref) => ({ type: 'passage', ref, following: '' }));
      blocks.push(...open);
    }
    for (const p of open) p.following += ` ${rest}`;
  }
  return blocks;
}

const significant = (s) => new Set(s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-zœæ]{4,}/g) || []);

/** Vrai si le message contient déjà le texte du passage, même dans une autre traduction. */
export function alreadyQuoted(following, passage) {
  const words = significant(passage);
  const given = significant(following);
  if (!words.size || given.size < 4) return false;
  let common = 0;
  for (const w of words) if (given.has(w)) common++;
  return common / words.size >= 0.35;
}

/** Version d'une ligne destinée à la voix. */
/**
 * Rangs des blocs après lesquels dire « Gloire au Père » et « Notre Père ».
 * blocks : [{ psalm, passage, read }] ; read est faux si le psaume est lu dans
 * le message lui-même : les prières viennent alors après ce texte.
 * when : 'chacun', 'fin' (une seule fois, après le dernier psaume) ou 'non'.
 */
export function prayersAfter(blocks, when) {
  if (when === 'non') return new Set();
  const places = blocks.flatMap((b, i) => {
    if (!b.psalm) return [];
    let at = i;
    if (!b.read) while (blocks[at + 1] && !blocks[at + 1].passage) at++;
    return [at];
  });
  return new Set(when === 'fin' ? places.slice(-1) : places);
}

export function speakable(line) {
  let out = '', at = 0;
  for (const r of findReferences(line)) { out += line.slice(at, r.start) + spokenLabel(r); at = r.end; }
  return (out + line.slice(at))
    .replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\ufe0f\u200d]/gu, ' ')
    .replace(/[*_~#•|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Texte biblique destiné à la voix : sans indications musicales ni crochets. */
export const speakableVerse = (t) => t
  .replace(/\s*[—–-]?\s*(?:Higgaion\.?\s*)?(?:Séla|Sélah)\s*\.?/g, ' ')
  .replace(/-\s*Pause\./g, ' ')
  .replace(/[[\]"«»“”]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// Titre joint au premier verset d'un psaume (« Au chef des chantres. Psaume de David. ») dans Louis Segond.
// Même expression dans scripts/build-audio.py.
const PSALM_TITLE = /^(?:(?:Au chef des chantres|Avec (?:instruments à cordes|les flûtes)|Sur (?:la harpe à huit cordes|la guitthith|la flûte|le lis lyrique|les lis(?: lyriques)?|instruments à cordes|alamoth|Meurs pour le fils|Biche de l'aurore|Colombe des térébinthes lointains)|Cantique des degrés(?=, Je)|(?:Psaume|Cantique|Hymne|Complainte|Prière)(?:(?: |, )(?:de |des |d'|pour )[^,.!?:]*(?:, (?:l'Ezrachite|homme de Dieu|pour enseigner|lorsqu'il est abattu[^.]*))?)?|Louange|Chant d'amour|De (?:David|Salomon)|D'Asaph|Du serviteur de l'Eternel, de David[^.!?:]*|Des fils de Koré|D'après Jeduthun|A Jeduthun, Psaume de David|Ne détruis pas|Pour (?:souvenir|chanter sur la flûte)|Chantée à l'Eternel[^.!?:]*|A l'occasion du rapport[^?!.]*|A l'occasion d[^.!?:]*|Lorsque les Ziphiens[^?]*\?|Lorsqu(?:e |')[^.!?:]*)(?:[.,] ?| ))+(?:Il dit: )?/;

/** Premier verset d'un psaume sans son titre, déjà annoncé par la voix. */
export const withoutTitle = (t) => t.replace(PSALM_TITLE, '') || t;

/** Coupe en morceaux courts : les voix s'interrompent sur les textes trop longs. */
export function chunks(text, max = 180) {
  const out = [];
  for (const sentence of text.match(/[^.!?;:]+[.!?;:]*\s*/g) || []) {
    let s = sentence;
    while (s.length > max) {
      let cut = s.lastIndexOf(',', max);
      if (cut < max / 3) cut = s.lastIndexOf(' ', max);
      if (cut < 1) cut = max;
      out.push(s.slice(0, cut + 1));
      s = s.slice(cut + 1);
    }
    if (out.length && out.at(-1).length + s.length <= max) out[out.length - 1] += s;
    else out.push(s);
  }
  return out.map((s) => s.trim()).filter((s) => /[\p{L}\d]/u.test(s));
}

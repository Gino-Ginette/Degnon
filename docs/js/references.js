// Repère les références bibliques dans un texte en français et les traduit
// en versets de la Bible intégrée.
import { BOOKS, BOOK } from './books.js';
import { VERSE_COUNTS } from './verse-counts.js';
import { SEGOND_COUNTS } from './segond-counts.js';

// Une unité normalisée par unité d'origine : les positions restent valables.
const fold = (s) => Array.from({ length: s.length }, (_, i) => s[i].normalize('NFD')[0].toLowerCase()[0]).join('');

const SP = '[ \\t\\u00a0\\u202f]*';
const ORDINAL = {
  1: '(?:1(?:er|ere|re)?|premiere?|i(?=\\s))',
  2: '(?:2(?:eme|e|nde|nd)?|deuxieme|seconde?|ii(?=\\s))',
  3: '(?:3(?:eme|e)?|troisieme|iii(?=\\s))',
};
const LETTER = '(?:(?:livre|lettre|epitre)\\s+)?(?:(?:de\\s+|d\')?(?:l\'apotre\\s+)?(?:saint|st|s\\.)\\s*(?:paul|pierre|jean)?\\s*(?:apotre\\s+)?)?(?:(?:aux|des|de|a)\\s+)?';

// Mots courants ou abréviations très courtes : majuscule et verset exigés.
const AMBIGUOUS = new Set(['si', 'est', 'ne', 'am', 'so', 'os', 'is', 'ex', 'ha', 'he', 'ab', 'ag', 'na', 'ge', 'ga', 'ez', 'ba', 'za', 'mi', 'ph', 'pr', 'ep', 'mal', 'col', 'gal', 'bar', 'act', 'nombres', 'actes', 'juges', 'sagesse', 'cantique', 'proverbe', 'job', 'mat', 'sam', 's', 'r', 'm', 'p', 'pi', 'ch', 'co', 'nb', 'sag', 'phil']);

const MATCHERS = BOOKS.map((book) => {
  const names = book.alias.map((a) => a.replace(/ /g, '\\s+')).join('|');
  const prefix = book.n ? `${ORDINAL[book.n]}${SP}${LETTER}` : '';
  return { book, re: new RegExp(`(?<![a-z0-9'’])${prefix}(${names})\\.?${SP}(?:,${SP})?(?:(?:chapitres?|chap\\.?|ch\\.?|n[°o])${SP})?(?=\\d)`, 'g') };
});

function findBooks(s) {
  const hits = [];
  for (const { book, re } of MATCHERS) {
    for (const m of s.matchAll(re)) hits.push({ book, start: m.index, end: m.index + m[0].length, alias: m[1] });
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const h of hits) if (!kept.length || h.start >= kept.at(-1).end) kept.push(h);
  return kept;
}

export function findReferences(text) {
  const s = fold(text);
  const books = findBooks(s);
  const starts = new Set(books.map((h) => h.start));
  const refs = [];

  for (const hit of books) {
    const id = hit.book.id;
    // Malachie 4 n'existe que dans certaines bibles : c'est la fin du chapitre 3.
    const counts = id === 'MAL' ? [...VERSE_COUNTS.MAL, 6] : VERSE_COUNTS[id];
    let pos = hit.end;
    const eat = (re) => {
      const r = new RegExp(re, 'y');
      r.lastIndex = pos;
      const m = r.exec(s);
      if (m) pos = r.lastIndex;
      return m;
    };
    // Avance vers un nombre, sauf s'il commence un autre livre (« ; 1 Jn 4 »).
    const eatBeforeNumber = (re) => {
      const back = pos;
      const m = eat(`${re}(?=\\d)`);
      if (m && starts.has(pos)) { pos = back; return null; }
      return m;
    };

    const readVerses = (chapter) => {
      const ranges = [];
      do {
        const a = eat('(\\d{1,3})(ss?(?![a-z])|[a-d](?![a-z]))?');
        if (!a) break;
        const from = +a[1];
        let to = a[2] === 's' ? from + 1 : a[2] === 'ss' ? Infinity : from;
        let endChapter = chapter;
        const back = pos;
        if (eatBeforeNumber(`${SP}(?:[-–—]|a(?= ))${SP}`)) {
          const b = eat('(\\d{1,3})(?:[a-d](?![a-z]))?');
          if (eat(`${SP}[,:]${SP}(?=\\d)`) && +b[1] > chapter && +b[1] <= counts.length) {
            endChapter = +b[1];
            to = +eat('(\\d{1,3})(?:[a-d](?![a-z]))?')[1];
          } else {
            pos = back;
            eat(`${SP}(?:[-–—]|a)${SP}\\d{1,3}(?:[a-d](?![a-z]))?`);
            to = +b[1];
          }
          if (endChapter === chapter && to < from) { pos = back; to = from; }
        }
        ranges.push({ from, endChapter, to });
      } while (eatBeforeNumber(`(?:\\.|${SP},${SP}|${SP}(?:et|\\+)${SP})`));
      return ranges;
    };

    let start = hit.start;
    for (let first = true; ; first = false) {
      const m = eat('(\\d{1,3})(?!\\d)');
      if (!m) break;
      let chapter = +m[1];
      const ref = { book: id, start, chapter, ranges: [], part: '', hebrew: null };

      if (counts.length === 1) {
        // Livres à un seul chapitre : « Jude 3-5 » désigne des versets.
        const sep = chapter === 1 && eatBeforeNumber(`${SP}[,:]${SP}`);
        if (!sep) pos -= m[0].length;
        ref.chapter = 1;
        ref.ranges = readVerses(1);
      } else {
        if (chapter < 1 || chapter > counts.length) break;
        if (id === 'PSA') {
          const part = eat(`${SP}([ab])(?![a-z])`);
          if (part) ref.part = part[1].toUpperCase();
          // « Ps 22 (23) » ou « Ps 23 (22) » : le plus grand est le numéro hébreu.
          const back = pos;
          const twin = eat(`${SP}[(\\[/]${SP}(\\d{1,3})(?:[ab]|${SP}-${SP}(\\d{1,3}))?${SP}[)\\]]?`);
          if (twin) {
            const other = +(twin[2] || twin[1]);
            if (Math.abs(other - chapter) <= 2) ref.hebrew = Math.max(other, chapter);
            else pos = back;
          }
        }
        const back = pos;
        const sep = eatBeforeNumber(`(?:${SP}[,:]?${SP}\\(?(?:(?:du|des|les|aux?)\\s+)?(?:versets?|vv?\\.?)${SP}|${SP}[,:]${SP}|\\.)`);
        if (sep) {
          const strict = /[,.]/.test(sep[0]) && !/v/.test(sep[0]);
          ref.ranges = readVerses(chapter);
          // « Ps 22, 45 » : 45 dépasse le psaume, c'est une liste de psaumes.
          if (id === 'PSA' && strict && ref.ranges[0].from > Math.max(counts[chapter - 1], counts[chapter] || 0)) {
            ref.ranges = [];
            pos = back;
          }
        } else {
          const range = eatBeforeNumber(`${SP}(?:[-–—]|a(?= ))${SP}`);
          if (range) {
            const to = +eat('(\\d{1,3})')[1];
            if (to > chapter && to <= counts.length) ref.toChapter = to;
            else pos = back;
          }
        }
      }

      const cased = /[A-ZÀ-Þ]/.test(text.slice(hit.start, hit.end));
      if (first && AMBIGUOUS.has(hit.alias) && (!cased || (!ref.ranges.length && !(hit.book.n && hit.alias.length > 1)))) break;
      ref.end = pos;
      refs.push(ref);

      // « Ps 22 et 23 », « Mt 5, 3 ; 6, 9 » : même livre, autre chapitre.
      const back = pos;
      const more = ref.ranges.length || ref.toChapter ? `${SP};${SP}` : `${SP}(?:;|,|et)${SP}`;
      if (counts.length === 1 || !eatBeforeNumber(more)) break;
      const next = /^\d{1,3}(?![\d\/h€%])/.exec(s.slice(pos));
      if (!next || +next[0] > counts.length || +next[0] < 1) { pos = back; break; }
      start = pos;
    }
  }
  return refs;
}

// ---- Numérotation des psaumes ----
// La liturgie suit la numérotation grecque, la Bible intégrée l'hébraïque.

/** Psaume liturgique -> morceaux de psaumes hébreux [{ chapter, from, to }]. */
export function liturgicalPsalm(n, part = '') {
  const whole = (chapter) => ({ chapter, from: 1, to: Infinity });
  if (n === 9) return part === 'A' ? [whole(9)] : part === 'B' ? [whole(10)] : [whole(9), whole(10)];
  if (n === 113) return part === 'A' ? [whole(114)] : part === 'B' ? [whole(115)] : [whole(114), whole(115)];
  if (n === 114) return [{ chapter: 116, from: 1, to: 9 }];
  if (n === 115) return [{ chapter: 116, from: 10, to: Infinity }];
  if (n === 146) return [{ chapter: 147, from: 1, to: 11 }];
  if (n === 147) return [{ chapter: 147, from: 12, to: Infinity }];
  return [whole(n < 9 || n > 147 ? n : n + 1)];
}

/** Psaume hébreu -> son numéro dans la liturgie, en toutes lettres. */
export function liturgicalNumber(h) {
  if (h < 9 || h > 147) return String(h);
  const special = { 9: '9A', 10: '9B', 114: '113A', 115: '113B', 116: '114 et 115', 147: '146 et 147' };
  return special[h] || String(h - 1);
}

function placePsalmVerse(n, part, v) {
  if (n === 9 && part !== 'A') return v > 21 ? [10, v - 21] : [part === 'B' ? 10 : 9, v];
  if (n === 113 && part !== 'A') return !part && v > 8 ? [115, v - 8] : [part === 'B' ? 115 : 114, v];
  if (n === 115) return [116, v < 10 ? v + 9 : v];
  if (n === 147) return [147, v < 12 ? v + 11 : v];
  return [liturgicalPsalm(n, part)[0].chapter, v];
}

/**
 * Traduit une référence en versets de la Bible intégrée.
 * numbering : 'hebraique' ou 'liturgie' (psaumes seulement).
 * wanted : 'segond' ou 'crampon'. Segond n'a pas les livres propres au canon
 * catholique : on se rabat alors sur Crampon.
 * Renvoie { bible, segments: [{ chapter, from, to }], adjusted }.
 */
export function resolve(ref, numbering = 'hebraique', wanted = 'segond') {
  const raw = locate(ref, numbering);
  const bible = wanted === 'segond' && inSegond(ref.book, raw) ? 'segond' : 'crampon';
  return { bible, ...fit(raw, (bible === 'segond' ? SEGOND_COUNTS : VERSE_COUNTS)[ref.book]) };
}

function inSegond(book, raw) {
  const counts = SEGOND_COUNTS[book];
  if (!counts) return false;
  return raw.every(({ chapter, from, to }) => {
    if (chapter > counts.length) return false;
    // Daniel 3, 24-90 et la fin d'Esther sont des ajouts grecs.
    if (book === 'DAN' && chapter === 3 && to > 23 && from < 91) return false;
    const last = to === Infinity ? from : to;
    return last <= counts[chapter - 1] || last > VERSE_COUNTS[book][chapter - 1];
  });
}

/** Autres découpages courants : Joël 2, 28 = 3, 1 ; Malachie 4, 1 = 3, 19. */
function regroup(book, { chapter, from, to }) {
  if (book === 'MAL' && chapter === 4) return { chapter: 3, from: from + 18, to: to + 18 };
  if (book === 'JOL' && chapter === 2 && from > 27) return { chapter: 3, from: from - 27, to: to - 27 };
  return { chapter, from, to };
}

function locate(ref, numbering) {
  const liturgical = ref.book === 'PSA' && !ref.hebrew && numbering === 'liturgie';
  const base = ref.hebrew || ref.chapter;
  const raw = [];

  if (!ref.ranges.length) {
    for (let c = base; c <= (ref.toChapter || base); c++) {
      raw.push(...(liturgical ? liturgicalPsalm(c, ref.part) : [{ chapter: c, from: 1, to: Infinity }]));
    }
  }
  for (const r of ref.ranges) {
    if (liturgical) {
      const [c1, from] = placePsalmVerse(ref.chapter, ref.part, r.from);
      const [c2, to] = r.to === Infinity ? [c1, Infinity] : placePsalmVerse(ref.chapter, ref.part, r.to);
      if (c1 === c2) raw.push({ chapter: c1, from, to });
      else raw.push({ chapter: c1, from, to: Infinity }, { chapter: c2, from: 1, to });
    } else if (r.endChapter > ref.chapter) {
      raw.push({ chapter: base, from: r.from, to: Infinity });
      for (let c = base + 1; c < r.endChapter; c++) raw.push({ chapter: c, from: 1, to: Infinity });
      raw.push({ chapter: r.endChapter, from: 1, to: r.to });
    } else raw.push({ chapter: base, from: r.from, to: r.to });
  }

  return raw.map((r) => regroup(ref.book, r));
}

function fit(raw, counts) {
  // La numérotation de Crampon s'arrête parfois un verset plus tôt.
  let adjusted = false;
  const segments = [];
  for (const { chapter, from, to } of raw) {
    const max = counts[chapter - 1];
    if (from > max || (to !== Infinity && to > max)) adjusted = true;
    const seg = { chapter, from: Math.max(1, Math.min(from, max)), to: Math.min(to, max) };
    const last = segments.at(-1);
    if (last && last.chapter === chapter && seg.from <= last.to + 1 && seg.from >= last.from) last.to = Math.max(last.to, seg.to);
    else segments.push(seg);
  }
  return { segments, adjusted };
}

const chapterLabel = (ref) => (ref.hebrew || ref.chapter) + ref.part + (ref.toChapter ? `-${ref.toChapter}` : '');

/** « Jean 3, 16-18 » */
export function label(ref) {
  const verses = ref.ranges.map((r) => (r.to === Infinity ? `${r.from} et suivants`
    : r.endChapter > ref.chapter ? `${r.from} – ${r.endChapter}, ${r.to}`
      : r.to > r.from ? `${r.from}-${r.to}` : `${r.from}`)).join('.');
  const single = VERSE_COUNTS[ref.book].length === 1;
  return `${BOOK[ref.book].name} ${single ? '' : chapterLabel(ref)}${verses && !single ? ', ' : ''}${verses}`.trim();
}

const SPOKEN_NUMBER = { 1: 'Premier livre', 2: 'Deuxième livre', 3: 'Troisième livre' };
const SPOKEN_LETTER = { 1: 'Première lettre', 2: 'Deuxième lettre', 3: 'Troisième lettre' };

/** « Jean, chapitre 3, versets 16 à 18 », pour la voix. */
export function spokenLabel(ref) {
  const book = BOOK[ref.book];
  let name = book.name.replace(/ \(.*\)/, '');
  if (book.n) {
    const bare = name.slice(2);
    const link = { Corinthiens: 'aux', Thessaloniciens: 'aux', 'Timothée': 'à', Pierre: 'de saint', Jean: 'de saint' }[bare];
    name = link ? `${SPOKEN_LETTER[book.n]} ${link} ${bare}`
      : `${SPOKEN_NUMBER[book.n]} ${{ Rois: 'des', Chroniques: 'des', 'Maccabées': 'des' }[bare] || 'de'} ${bare}`;
  }
  const verses = ref.ranges.map((r) => (r.to === Infinity ? `${r.from} et suivants`
    : r.endChapter > ref.chapter ? `${r.from}, jusqu'au chapitre ${r.endChapter}, verset ${r.to}`
      : r.to > r.from ? `${r.from} à ${r.to}` : `${r.from}`));
  const chapter = (ref.hebrew || ref.chapter) + (ref.part && ` ${ref.part}`) + (ref.toChapter ? ` à ${ref.toChapter}` : '');
  const parts = [ref.book === 'PSA' ? `Psaume ${chapter}` : name];
  if (ref.book !== 'PSA' && VERSE_COUNTS[ref.book].length > 1) parts.push(`chapitre ${chapter}`);
  if (verses.length) {
    const many = ref.ranges.length > 1 || ref.ranges[0].to > ref.ranges[0].from;
    parts.push(`${many ? 'versets' : 'verset'} ${verses.join(', puis ')}`);
  }
  return parts.join(', ');
}

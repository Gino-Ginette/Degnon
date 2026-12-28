// Convertit la Bible Louis Segond 1910 (domaine public) en un fichier par livre.
// Usage : node scripts/build-segond.mjs lsg.json   (après build-bible.mjs)
// Source : github.com/midvash/bible-data, versions/fr/lsg/lsg.json
//
// La source suit la numérotation anglaise. On la ramène à la numérotation
// hébraïque, celle des bibles françaises. Un verset vide ("") signale un
// numéro absent de Segond (titre de psaume, ajouts grecs de Daniel).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { BOOKS } from '../docs/js/books.js';

const MISSING = new Set(['TOB', 'JDT', '1MA', '2MA', 'WIS', 'SIR', 'BAR']);
const out = new URL('../docs/', import.meta.url);
const source = JSON.parse(readFileSync(process.argv[2], 'utf8')).books;
const ids = BOOKS.map((b) => b.id).filter((id) => !MISSING.has(id));
if (source.length !== ids.length) throw new Error(`${source.length} livres au lieu de ${ids.length}`);

// [chapitre, du verset, chapitre d'arrivée, décalage]
const T = Infinity;
const MOVES = {
  GEN: [[31, 55, 32, -54], [32, 1, 32, 1]],
  EXO: [[8, 1, 7, 25], [8, 5, 8, -4], [22, 1, 21, 36], [22, 2, 22, -1]],
  LEV: [[6, 1, 5, 19], [6, 8, 6, -7]],
  NUM: [[16, 36, 17, -35], [17, 1, 17, 15], [29, 40, 30, -39], [30, 1, 30, 1]],
  DEU: [[12, 32, 13, -31], [13, 1, 13, 1], [22, 30, 23, -29], [23, 1, 23, 1], [29, 1, 28, 68], [29, 2, 29, -1]],
  '1SA': [[21, 1, 21, 1], [23, 29, 24, -28], [24, 1, 24, 1]],
  '2SA': [[18, 33, 19, -32], [19, 1, 19, 1]],
  '1KI': [[4, 21, 5, -20], [5, 1, 5, 14]],
  '2KI': [[11, 21, 12, -20], [12, 1, 12, 1]],
  '1CH': [[6, 1, 5, 26], [6, 16, 6, -15]],
  '2CH': [[2, 1, 1, 17], [2, 2, 2, -1], [14, 1, 13, 22], [14, 2, 14, -1]],
  NEH: [[4, 1, 3, 32], [4, 7, 4, -6], [9, 38, 10, -37], [10, 1, 10, 1]],
  JOB: [[41, 1, 40, 24], [41, 9, 41, -8]],
  ECC: [[5, 1, 4, 16], [5, 2, 5, -1]],
  SNG: [[6, 13, 7, -12], [7, 1, 7, 1]],
  ISA: [[9, 1, 8, 22], [9, 2, 9, -1], [64, 1, 64, -1]],
  JER: [[9, 1, 8, 22], [9, 2, 9, -1]],
  EZK: [[20, 45, 21, -44], [21, 1, 21, 5]],
  DAN: [[3, 24, 3, 67], [4, 1, 3, 97], [4, 4, 4, -3], [5, 31, 6, -30], [6, 1, 6, 1]],
  HOS: [[1, 10, 2, -9], [2, 1, 2, 2], [11, 12, 12, -11], [12, 1, 12, 1], [13, 16, 14, -15], [14, 1, 14, 1]],
  JOL: [[2, 28, 3, -27], [3, 1, 4, 0]],
  JON: [[1, 17, 2, -16], [2, 1, 2, 1]],
  MIC: [[5, 1, 4, 13], [5, 2, 5, -1]],
  NAM: [[1, 15, 2, -14], [2, 1, 2, 1]],
  ZEC: [[1, 18, 2, -17], [2, 1, 2, 4]],
  MAL: [[4, 1, 3, 18]],
};

const clean = (t) => t.replace(/''/g, "'").replace(/\s+/g, ' ').trim();
const psalmLengths = JSON.parse(readFileSync(new URL('data/bible/PSA.json', out))).map((c) => c.length);
// Psaumes dont le nombre de versets est le même alors que le titre décale tout.
const SAME_LENGTH_SHIFTED = new Set([13]);

mkdirSync(new URL('data/segond/', out), { recursive: true });
const counts = {};
source.forEach((book, i) => {
  const id = ids[i];
  const chapters = [];
  const put = (c, v, text) => {
    const target = (chapters[c - 1] ??= []);
    // 63, 19 et 64, 1 d'Isaïe sont un seul verset en hébreu.
    target[v - 1] = target[v - 1] ? `${target[v - 1]} ${text}` : text;
  };
  for (const { chapter, verses } of book.chapters) {
    const shift = id === 'PSA' ? psalmLengths[chapter - 1] - verses.length + (SAME_LENGTH_SHIFTED.has(chapter) ? 1 : 0) : 0;
    if (shift < 0 || shift > 2) throw new Error(`Psaume ${chapter} : décalage ${shift}`);
    for (const { number, text } of verses) {
      const move = (MOVES[id] || []).filter((m) => m[0] === chapter && number >= m[1]).at(-1);
      let c = move ? move[2] : chapter;
      let v = number + (move ? move[3] : shift);
      if (id === 'ISA' && c === 64 && v === 0) { c = 63; v = 19; }
      if (id === 'PSA') v = Math.min(v, psalmLengths[chapter - 1]);
      put(c, v, clean(text));
    }
  }
  const full = Array.from(chapters, (c) => Array.from(c, (v) => v || ''));
  full.forEach((c, n) => {
    const holes = c.flatMap((v, k) => (v ? [] : [k + 1]));
    const expected = id === 'PSA' ? holes.every((h) => h <= 2) : id === 'DAN' && n === 2 ? holes.length === 67 : id === '1SA' && n === 20 ? holes.join() === '1' : !holes.length;
    if (!expected) throw new Error(`${id} ${n + 1} : versets manquants ${holes}`);
  });
  counts[id] = full.map((c) => c.length);
  writeFileSync(new URL(`data/segond/${id}.json`, out), `[\n${full.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`);
});
writeFileSync(new URL('js/segond-counts.js', out),
  `// Généré par scripts/build-segond.mjs : nombre de versets par chapitre.\nexport const SEGOND_COUNTS = ${JSON.stringify(counts).replace(/\],/g, '],\n')};\n`);
console.log(`${source.length} livres écrits.`);

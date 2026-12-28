// Convertit la Bible Crampon 1923 (domaine public) en un fichier par livre.
// Usage : node scripts/build-bible.mjs FreCrampon.json
// Source : github.com/scrollmapper/bible_databases, formats/json/FreCrampon.json
import { readFileSync, writeFileSync } from 'node:fs';
import { BOOKS } from '../docs/js/books.js';

const source = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = new URL('../docs/data/', import.meta.url);

// Retire les renvois d'éditeur mêlés au texte, qui n'ont pas à être lus.
const clean = (t) => t
  .replace(/\*\*\*.*?\*\*\*/g, '')
  .replace(/\(\*.*?\)/g, '')
  .replace(/<[^>]*>/g, '')
  .replace(/\(\d+ Vulgate\)/g, '')
  .replace(/\[\d+\]/g, '')
  .replace(/[{}]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

if (source.books.length !== BOOKS.length) throw new Error(`${source.books.length} livres au lieu de ${BOOKS.length}`);

const counts = {};
for (const book of BOOKS) {
  const src = source.books.find((b) => b.name === book.source);
  if (!src) throw new Error(`Livre introuvable : ${book.source}`);
  const chapters = src.chapters.map((c, i) => {
    if (c.chapter !== i + 1) throw new Error(`${book.name} : chapitre ${c.chapter} inattendu`);
    const verses = c.verses.map((v, j) => {
      if (v.verse !== j + 1) throw new Error(`${book.name} ${c.chapter} : verset ${v.verse} inattendu`);
      return clean(v.text);
    });
    // Les versets vides de fin de chapitre sont des artefacts de numérotation.
    while (verses.length && !verses.at(-1)) verses.pop();
    if (verses.some((v) => !v)) throw new Error(`${book.name} ${c.chapter} : verset vide`);
    return verses;
  });
  counts[book.id] = chapters.map((c) => c.length);
  writeFileSync(new URL(`bible/${book.id}.json`, out), `[\n${chapters.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`);
}
writeFileSync(new URL('../js/verse-counts.js', out),
  `// Généré par scripts/build-bible.mjs : nombre de versets par chapitre.\nexport const VERSE_COUNTS = ${JSON.stringify(counts).replace(/\],/g, '],\n')};\n`);
console.log(`${BOOKS.length} livres écrits.`);

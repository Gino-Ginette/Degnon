import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findReferences, resolve, label, spokenLabel } from '../docs/js/references.js';
import { BOOKS } from '../docs/js/books.js';

const labels = (t) => findReferences(t).map(label);
const where = (t, n) => findReferences(t).flatMap((r) => resolve(r, n).segments.map((s) => `${r.book} ${s.chapter}:${s.from}-${s.to}`));

test('formes courantes', () => {
  const cases = {
    'Jn 3, 16-18': ['Jean 3, 16-18'],
    'Jean 3:16': ['Jean 3, 16'],
    'Jean 3 v 16': ['Jean 3, 16'],
    'Jean chapitre 3 versets 16 à 18': ['Jean 3, 16-18'],
    'Évangile selon saint Matthieu 5,1-12a': ['Matthieu 5, 1-12'],
    'Is 55, 10-11': ['Isaïe 55, 10-11'],
    'ESAÏE 41.10': ['Isaïe 41, 10'],
    'Lc 1,26-38 ; 2, 1-14': ['Luc 1, 26-38', 'Luc 2, 1-14'],
    '1 Co 13, 4-7': ['1 Corinthiens 13, 4-7'],
    '1Co 13': ['1 Corinthiens 13'],
    'Première lettre de saint Paul Apôtre aux Corinthiens 13, 1': ['1 Corinthiens 13, 1'],
    '2ème épître de saint Pierre 1, 3': ['2 Pierre 1, 3'],
    '1ère lettre de saint Jean 4, 7-10': ['1 Jean 4, 7-10'],
    'II Rois 5, 1-15': ['2 Rois 5, 1-15'],
    'Ps 22 ; 1 Jn 4, 7': ['Psaume 22', '1 Jean 4, 7'],
    'Mt 5, 3.6.9-10': ['Matthieu 5, 3.6.9-10'],
    'Lc 1, 5 - 2, 3': ['Luc 1, 5 – 2, 3'],
    'Ps 22 et 90': ['Psaume 22', 'Psaume 90'],
    'Psaumes 22, 90 et 120': ['Psaume 22', 'Psaume 90', 'Psaume 120'],
    'Gn 1-2': ['Genèse 1-2'],
    'Jude 3-5': ['Jude 3-5'],
    'Si 2, 1-6': ['Siracide (Ecclésiastique) 2, 1-6'],
    'Rm 8, 28ss': ['Romains 8, 28 et suivants'],
    'Ps 22 (23), 1-3a, 3b-4': ['Psaume 23, 1-3.3-4'],
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(labels(text), expected, text);
});

test('le français courant ne déclenche rien', () => {
  for (const t of ['Si 3 personnes viennent', 'il est 5 heures', 'Rendez-vous à 6h30 le 12/01', 'Jean XXIII, Jean 23', 'Jean-Paul 2', 'il mesure 1 m 5', 'Les 10 commandements', 'Actes 3 fois par jour', 'le numéro 07 08 09 10 11']) {
    assert.deepEqual(labels(t), [], t);
  }
});

test('numérotation des psaumes', () => {
  assert.deepEqual(where('Ps 22', 'liturgie'), ['PSA 23:1-6']);
  assert.deepEqual(where('Ps 22', 'hebraique'), ['PSA 22:1-32']);
  assert.deepEqual(where('Ps 23 (22)', 'liturgie'), ['PSA 23:1-6']);
  assert.deepEqual(where('Ps 22 (23)', 'hebraique'), ['PSA 23:1-6']);
  assert.deepEqual(where('Ps 50, 3-4', 'liturgie'), ['PSA 51:3-4']);
  assert.deepEqual(where('Ps 90', 'liturgie'), ['PSA 91:1-16']);
  assert.deepEqual(where('Ps 8', 'liturgie'), ['PSA 8:1-10']);
  assert.deepEqual(where('Ps 150', 'liturgie'), ['PSA 150:1-6']);
  assert.deepEqual(where('Ps 113B', 'liturgie'), ['PSA 115:1-18']);
  assert.deepEqual(where('Ps 114', 'liturgie'), ['PSA 116:1-9']);
  assert.deepEqual(where('Ps 115', 'liturgie'), ['PSA 116:10-19']);
  assert.deepEqual(where('Ps 147', 'liturgie'), ['PSA 147:12-20']);
});

test('versets et chapitres', () => {
  assert.deepEqual(where('Lc 1, 79 - 2, 3'), ['LUK 1:79-80', 'LUK 2:1-3']);
  assert.deepEqual(where('Ps 22 (23), 1-3a, 3b-4'), ['PSA 23:1-4']);
  const r = resolve(findReferences('Mc 4, 35-41')[0]);
  assert.deepEqual(r, { segments: [{ chapter: 4, from: 35, to: 40 }], adjusted: true });
});

test('chaque nom de livre est reconnu', () => {
  for (const b of BOOKS) assert.equal(findReferences(`${b.name.replace(/ \(.*/, '')} 1, 1`)[0]?.book, b.id, b.name);
});

test('étiquette parlée', () => {
  assert.equal(spokenLabel(findReferences('1 Co 13, 4-7')[0]), 'Première lettre aux Corinthiens, chapitre 13, versets 4 à 7');
  assert.equal(spokenLabel(findReferences('Ps 22')[0]), 'Psaume 22');
});

test('73 livres, aucun verset vide', () => {
  assert.equal(BOOKS.length, 73);
  for (const b of BOOKS) {
    const chapters = JSON.parse(readFileSync(new URL(`../docs/data/bible/${b.id}.json`, import.meta.url)));
    assert.ok(chapters.length && chapters.every((c) => c.length && c.every((v) => v.trim())), b.name);
  }
});

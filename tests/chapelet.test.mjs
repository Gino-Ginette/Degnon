import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { toRef } from '../docs/js/situations.js';
import { resolve } from '../docs/js/references.js';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { seriesOf, clipNumbers } = await import('../docs/js/chapelet.js');
const docs = new URL('../docs/', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, docs)));
const { prieres, series } = json('data/chapelet.json');

test('mystères de chaque jour de la semaine', () => {
  // Le 27 décembre 2026 est un dimanche.
  const week = Array.from({ length: 7 }, (_, i) => series[seriesOf(series, new Date(2026, 11, 27 + i))].nom);
  assert.deepEqual(week, ['glorieux', 'joyeux', 'douloureux', 'glorieux', 'lumineux', 'douloureux', 'joyeux']);
});

test('mystères et prières enregistrés dans les deux voix', () => {
  const total = Object.values(clipNumbers(prieres)).flat().length;
  for (const voice of ['f', 'm']) {
    const index = json(`audio/${voice}/index.json`);
    const check = (book, n, parts) => {
      const times = index[book][n];
      assert.equal(times.length, parts + 1, `${book}-${n}`);
      const seconds = statSync(new URL(`audio/${voice}/${book}-${n}.mp3`, docs)).size / 4000;
      assert.ok(Math.abs(seconds - times.at(-1)) < 1, `${book}-${n}`);
    };
    check('PRIE', 1, total);
    check('DUO', 1, total);
    series.forEach((s, a) => {
      assert.equal(s.mysteres.length, 5);
      s.mysteres.forEach((m, b) => {
        check('MYST', a * 5 + b + 1, 3);
        const ref = toRef(m.ref);
        const { bible, adjusted, segments: [g] } = resolve(ref);
        assert.ok(bible === 'segond' && !adjusted && index[ref.book][g.chapter][g.to - 1] != null, m.ref);
      });
    });
  }
});

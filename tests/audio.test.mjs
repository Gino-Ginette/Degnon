import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const docs = new URL('../docs/', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, docs)));

test('chaque verset des psaumes et des évangiles est enregistré dans les deux voix', () => {
  for (const voice of ['f', 'm']) {
    const index = json(`audio/${voice}/index.json`);
    for (const book of ['PSA', 'MAT', 'MRK', 'LUK', 'JHN']) {
      const chapters = json(`data/segond/${book}.json`);
      assert.equal(index[`${book}T`][0].length, chapters.length + 1, `${voice} titres ${book}`);
      chapters.forEach((verses, i) => {
        const name = `${voice}/${book}-${i + 1}`;
        const times = index[book][i + 1];
        assert.equal(times.length, verses.length + 1, name);
        verses.forEach((v, k) => assert.equal(times[k] === null, !v, `${name}:${k + 1}`));
        const known = times.filter((t) => t !== null);
        assert.ok(known.every((t, k) => !k || t - known[k - 1] > 1), `${name} : verset trop court`);
        // 32 kb/s : 4000 octets par seconde.
        const seconds = statSync(new URL(`audio/${name}.mp3`, docs)).size / 4000;
        assert.ok(Math.abs(seconds - times.at(-1)) < 1, `${name} : durée ${seconds} au lieu de ${times.at(-1)}`);
      });
    }
  }
});

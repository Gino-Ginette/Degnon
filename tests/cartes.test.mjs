import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { SITUATIONS, toRef } from '../docs/js/situations.js';
import { resolve } from '../docs/js/references.js';

const docs = new URL('../docs/', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, docs)));
const { cartes, situations } = json('data/cartes.json');

test('chaque carte a un verset, une explication et un geste', () => {
  assert.equal(new Set(cartes.map((c) => c.ref)).size, cartes.length);
  for (const c of cartes) {
    const r = resolve(toRef(c.ref));
    assert.ok(r.bible === 'segond' && !r.adjusted, c.ref);
    assert.ok(c.titre && c.sens && c.geste, c.ref);
  }
});

test('chaque situation a son éclairage', () => {
  assert.deepEqual(Object.keys(situations).sort(), SITUATIONS.map((s) => s.id).sort());
});

test('versets et explications des cartes enregistrés dans les deux voix', () => {
  for (const voice of ['f', 'm']) {
    const index = json(`audio/${voice}/index.json`);
    for (const c of cartes) {
      const ref = toRef(c.ref);
      const { segments: [g] } = resolve(ref);
      assert.ok(index[ref.book][g.chapter][g.to - 1] != null, c.ref);
    }
    for (const [book, list, parts] of [['CARTE', cartes, 2], ['SITU', Object.keys(situations), 1]]) {
      list.forEach((_, i) => {
        const times = index[book][i + 1];
        assert.equal(times.length, parts + 1);
        const seconds = statSync(new URL(`audio/${voice}/${book}-${i + 1}.mp3`, docs)).size / 4000;
        assert.ok(Math.abs(seconds - times.at(-1)) < 1, `${book}-${i + 1}`);
      });
    }
  }
});

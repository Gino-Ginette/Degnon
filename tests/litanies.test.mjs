import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { partsOf } = await import('../docs/js/litanies.js');
const docs = new URL('../docs/', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, docs)));
const { prieres } = json('data/litanies.json');
const calls = (id, repons) => prieres.find((p) => p.id === id).corps.filter((b) => b.repons === repons).flatMap((b) => b.appels);

test('litanies complètes', () => {
  assert.equal(calls('marie', 'prie pour nous').length, 54);
  assert.equal(calls('precieux-sang', 'sauvez-nous').length, 23);
  assert.equal(calls('sacre-coeur', 'ayez pitié de nous').length, 37); // 33 et les 4 premières
});

test('chaque prière est enregistrée, à une et à deux voix', () => {
  assert.equal(new Set(prieres.map((p) => p.id)).size, prieres.length);
  for (const voice of ['f', 'm']) {
    const index = json(`audio/${voice}/index.json`);
    prieres.forEach((p, i) => {
      for (const book of ['LITA', 'LIDUO']) {
        const times = index[book][i + 1];
        assert.equal(times.length, partsOf(p).length + 1, `${book} ${p.id}`);
        const seconds = statSync(new URL(`audio/${voice}/${book}-${i + 1}.mp3`, docs)).size / 4000;
        assert.ok(Math.abs(seconds - times.at(-1)) < 1, `${book} ${p.id}`);
      }
    });
  }
});

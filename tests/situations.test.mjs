import test from 'node:test';
import assert from 'node:assert/strict';
import { SITUATIONS, toRef, understand, inDistress } from '../docs/js/situations.js';
import { resolve, label } from '../docs/js/references.js';

test('chaque verset proposé existe dans les deux traductions', () => {
  for (const s of SITUATIONS) {
    assert.ok(s.refs.length >= 6, s.name);
    for (const r of s.refs) assert.equal(resolve(toRef(r), 'liturgie', 'segond').adjusted, false, r);
  }
});

test('les psaumes proposés ne dépendent pas du réglage de numérotation', () => {
  const ref = toRef('Ps 23, 1');
  assert.deepEqual(resolve(ref, 'liturgie').segments, resolve(ref, 'hebraique').segments);
  assert.equal(label(ref), 'Psaume 23, 1');
});

test('situations reconnues dans une phrase', () => {
  const cases = {
    'je suis découragée': 'decouragement', "J'ai peur de demain": 'peur', 'je suis très fatiguée': 'fatigue',
    'mon père est décédé': 'tristesse', 'je cherche un emploi': 'travail', "je n'arrive pas à pardonner": 'pardonner',
    'je veux remercier Dieu': 'merci', 'je me sens seule': 'solitude', "j'ai des dettes": 'argent', 'ma mère est malade': 'maladie',
  };
  for (const [t, id] of Object.entries(cases)) assert.ok(understand(t).slice(0, 2).some((s) => s.id === id), t);
  assert.deepEqual(understand('xyz'), []);
});

test('détresse grave reconnue', () => {
  for (const t of ["j'ai envie de mourir", 'je veux en finir avec la vie', 'je ne veux plus vivre', 'mon mari me frappe']) assert.ok(inDistress(t), t);
  for (const t of ['mon père est mort', 'je suis découragée', 'finir mon projet']) assert.ok(!inDistress(t), t);
});

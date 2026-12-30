import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMessage, alreadyQuoted, speakable, chunks, speakableVerse, withoutTitle, prayersAfter } from '../docs/js/message.js';

const shape = (raw) => parseMessage(raw).map((b) => (b.type === 'text' ? b.text : `[${b.ref.book} ${b.ref.chapter}]`));

test('message du matin', () => {
  assert.deepEqual(shape('🙏 *Bonjour la famille !*\n\n📖 Psaume du jour : *Ps 22*\nÉvangile : Jn 3, 16-18\n\nBonne journée à tous'),
    ['🙏 Bonjour la famille !', '[PSA 22]', '[JHN 3]', 'Bonne journée à tous']);
});

test('en-têtes WhatsApp', () => {
  assert.deepEqual(shape('[28/12/2026, 06:12:03] Frère X: Ps 90'), ['[PSA 90]']);
  assert.deepEqual(shape('28/12/2026, 06:12 - Frère X: Bonjour'), ['Bonjour']);
});

test('texte déjà fourni dans une autre traduction', () => {
  const crampon = "En effet, Dieu a tellement aimé le monde, qu'il a donné son Fils unique, afin que quiconque croit en lui ne périsse point mais ait la vie éternelle.";
  const [p] = parseMessage("Jn 3, 16\nDieu a tant aimé le monde qu'il a donné son Fils unique, afin que toute personne qui croit en lui obtienne la vie éternelle.");
  assert.ok(alreadyQuoted(p.following, crampon));
  const [q] = parseMessage('Jn 3, 16\nBonne journée à tous les membres du groupe, soyez bénis et restez unis dans la prière.');
  assert.ok(!alreadyQuoted(q.following, crampon));
});

test('préparation pour la voix', () => {
  assert.equal(speakable('📖 Lisons Jn 3, 16 🙏🏾'), 'Lisons Jean, chapitre 3, verset 16');
  assert.equal(speakableVerse("dans l'œuvre de ses mains il a enlacé l'impie. — Higgaion. Séla."), "dans l'œuvre de ses mains il a enlacé l'impie.");
  const long = 'mot '.repeat(300);
  assert.ok(chunks(long).every((c) => c.length <= 181));
  assert.equal(chunks(long).join(' ').split(/\s+/).length, 300);
});

test('Gloire au Père et Notre Père après les psaumes', () => {
  const psalm = { psalm: true, passage: true, read: true }, gospel = { passage: true, read: true }, text = { text: 'x' };
  const places = (blocks, when) => [...prayersAfter(blocks, when)];
  const day = [text, psalm, psalm, psalm, gospel, text];
  assert.deepEqual(places(day, 'chacun'), [1, 2, 3]);
  assert.deepEqual(places(day, 'fin'), [3]);
  assert.deepEqual(places(day, 'non'), []);
  assert.deepEqual(places([gospel, text], 'chacun'), []);
  // Psaume recopié et lu dans le message : les prières suivent ce texte.
  assert.deepEqual(places([{ ...psalm, read: false }, text, text, gospel], 'chacun'), [2]);
});

test('le titre d’un psaume n’est pas relu après son annonce', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const psalms = JSON.parse(read('../docs/data/segond/PSA.json'));
  const said = psalms.map((verses) => withoutTitle(verses.find((v) => v)));
  assert.equal(said[22], "L'Eternel est mon berger: je ne manquerai de rien.");
  assert.match(said[50], /^O Dieu! aie pitié de moi/);
  assert.match(said[51], /^Pourquoi te glorifies-tu/);
  assert.match(said[122], /^Je lève mes yeux/);
  assert.match(said[136], /^Sur les bords des fleuves/);
  for (const [i, t] of said.entries()) {
    assert.ok(t.length > 20, `psaume ${i + 1}`);
    assert.doesNotMatch(t, /^(Psaume|Cantique|Hymne|Au chef|De David|D'Asaph|Des fils|Lorsque)/, `psaume ${i + 1}`);
  }
  // Les enregistrements retirent exactement les mêmes titres.
  const js = read('../docs/js/message.js').match(/PSALM_TITLE = \/(.*)\/;/)[1];
  assert.ok(read('../scripts/build-audio.py').includes(`PSALM_TITLE = re.compile(r"${js}")`));
});

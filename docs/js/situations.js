// Versets proposés selon ce que l'on vit. Psaumes : numérotation des bibles.
// `words` : débuts de mots, sans accents, reconnus dans une phrase libre.
import { findReferences } from './references.js';

const s = (id, name, words, refs) => ({ id, name, words: words.split(' '), refs: refs.split(' ; ') });

export const SITUATIONS = [
  s('peur', 'Peur, inquiétude', 'peur inquiet angoiss anxi stress crain effray panique trembl souci',
    'Is 41, 10 ; Ps 56, 4-5 ; Ph 4, 6-7 ; Ps 27, 1 ; Mt 6, 34 ; Jn 14, 27 ; 1 P 5, 7 ; Jos 1, 9'),
  s('decouragement', 'Découragement', 'decourag abandonn demotiv echou echec desesper marre baisser rate',
    'Is 40, 29-31 ; Ps 42, 12 ; Ga 6, 9 ; 2 Co 4, 8-9 ; Rm 8, 28 ; Lm 3, 22-23 ; Ps 34, 18-19 ; Jr 29, 11'),
  s('tristesse', 'Tristesse, deuil', 'triste deuil pleur mort deces decede perdu chagrin peine larme defunt enterrement',
    'Mt 5, 4 ; Ps 34, 19 ; Jn 11, 25-26 ; Ap 21, 4 ; 1 Th 4, 13-14 ; Ps 30, 6 ; Sg 3, 1-3 ; Jn 14, 1-3'),
  s('maladie', 'Maladie, souffrance', 'malad sant hopital souffr douleur douloureu guer operation cancer medecin mal',
    'Ps 41, 4 ; Jc 5, 14-15 ; Ps 103, 2-4 ; Mt 11, 28 ; Is 53, 4-5 ; Si 38, 9 ; Ps 30, 3 ; 2 Co 12, 9'),
  s('solitude', 'Solitude', 'seul solitude isole rejet personne delaisse oublie incompris',
    'Mt 28, 20 ; Ps 27, 10 ; Is 49, 15 ; Dt 31, 8 ; Ps 25, 16-17 ; Jn 14, 18 ; Ps 139, 7-10'),
  s('fatigue', 'Fatigue', 'fatigu epuis repos surmen lass surcharg debord burn',
    'Mt 11, 28-30 ; Ps 62, 2-3 ; Mc 6, 31 ; Ps 23, 1-3 ; Is 40, 31 ; Ps 127, 2'),
  s('travail', 'Travail', 'travail boulot emploi chomage collegue patron projet examen etude concours metier entretien reunion',
    'Ps 90, 17 ; Col 3, 23-24 ; Pr 16, 3 ; Ps 127, 1 ; 1 Co 15, 58 ; Ps 37, 5'),
  s('argent', 'Soucis d’argent, manque', 'argent dette pauvre manqu financ loyer faim payer credit besoin',
    'Mt 6, 31-33 ; Ph 4, 19 ; Ps 37, 25 ; He 13, 5 ; Lc 12, 24 ; Ps 34, 10-11 ; Ps 23, 1'),
  s('famille', 'Famille, couple, enfants', 'famille couple mari marie mariage epou femme enfant parent mere pere fils fille foyer fiance frere soeur',
    'Jos 24, 15 ; Col 3, 12-14 ; 1 Co 13, 4-7 ; Ps 128, 1-4 ; Ps 133, 1 ; Ep 4, 2-3 ; Mt 19, 14 ; Si 3, 3-6'),
  s('pardonner', 'Colère, pardonner', 'colere pardonne fache rancun haine venge disput conflit trahi bless insult enerv ennemi',
    'Ep 4, 31-32 ; Mt 6, 14 ; Mt 18, 21-22 ; Jc 1, 19-20 ; Rm 12, 17-19 ; Lc 6, 27-28 ; Si 28, 2 ; Col 3, 13'),
  s('faute', 'Demander pardon à Dieu', 'faute peche honte culpab regret coupable confess repent remords',
    'Ps 51, 3-4 ; 1 Jn 1, 9 ; Lc 15, 20 ; Ps 103, 11-12 ; Is 1, 18 ; Ps 32, 5 ; Ps 51, 12 ; Jn 8, 10-11'),
  s('choix', 'Choix, décision', 'choix choisir decision decid hesit doute perdue orient conseil sais avenir',
    'Pr 3, 5-6 ; Ps 32, 8 ; Jc 1, 5 ; Ps 119, 105 ; Ps 25, 4-5 ; Sg 9, 10 ; Is 30, 21'),
  s('protection', 'Protection, danger', 'proteg protection danger voyage route menace attaqu securite accident malefic sorcel',
    'Ps 91, 1-2 ; Ps 121, 7-8 ; Ps 46, 2 ; Ps 23, 4 ; 2 Th 3, 3 ; Ps 91, 11 ; Rm 8, 31 ; Pr 18, 10'),
  s('tentation', 'Tentation, combat', 'tent combat addict vice faibl resist demon diable alcool',
    '1 Co 10, 13 ; Mt 26, 41 ; Jc 4, 7 ; Ep 6, 10-11 ; Si 2, 1-2 ; He 4, 15-16 ; Ga 5, 16'),
  s('foi', 'Foi, confiance', 'foi confian croire esper espoir attend patien',
    'He 11, 1 ; Mc 9, 23-24 ; Ps 37, 5-7 ; Rm 15, 13 ; Mt 17, 20 ; Jn 20, 29 ; Ps 62, 6-7 ; Ha 2, 3'),
  s('merci', 'Gratitude', 'merci gratitude reconnaiss remerci grace beni anniversaire naissance reussi',
    '1 Th 5, 16-18 ; Ps 103, 1-2 ; Ps 107, 1 ; Ps 116, 12-13 ; Ps 126, 3 ; Lc 1, 46-49 ; Si 50, 22 ; Col 3, 17'),
  s('louange', 'Joie, louange', 'joie joyeu heureu louange louer content fete chant',
    'Ps 100, 1-2 ; Ph 4, 4 ; Ps 118, 24 ; Ps 150, 6 ; Ps 34, 2-4 ; Ha 3, 18 ; Ps 95, 1-2'),
  s('matin', 'Commencer la journée', 'matin journee reveil commenc',
    'Ps 143, 8 ; Ps 5, 4 ; Lm 3, 22-23 ; Ps 90, 14 ; Ps 118, 24 ; Mc 1, 35 ; Ps 63, 2'),
  s('soir', 'Avant de dormir', 'soir nuit dormir sommeil insomnie coucher',
    'Ps 4, 9 ; Ps 121, 3-4 ; Ps 63, 7-8 ; Pr 3, 24 ; Lc 2, 29-32 ; Ps 91, 5 ; Ps 141, 2'),
];

/** Référence prête à lire, quel que soit le réglage de numérotation. */
export function toRef(text) {
  const ref = findReferences(text)[0];
  if (ref.book === 'PSA') ref.hebrew = ref.chapter;
  return ref;
}

const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe');

/** Situations évoquées par une phrase, la plus probable en premier. */
export function understand(phrase) {
  const said = fold(phrase).match(/[a-z]+/g) || [];
  return SITUATIONS
    .map((x) => ({ x, n: x.words.filter((w) => said.some((m) => (w.length < 4 ? m === w : m.startsWith(w)))).length }))
    .filter((r) => r.n)
    .sort((a, b) => b.n - a.n)
    .map((r) => r.x);
}

/** Détresse grave : on invite à parler à quelqu'un avant tout. */
export const inDistress = (phrase) => /suicid|me tuer|m en finir|en finir avec (?:la|ma) vie|mettre fin a (?:mes jours|ma vie)|(?:veux|voudrais|envie de|prefere) (?:plus vivre|mourir)|plus envie de vivre|veux plus vivre|me faire du mal|me bat\b|me frappe|me viole/.test(fold(phrase).replace(/['’]/g, ' '));

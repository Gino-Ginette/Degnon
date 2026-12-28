// Écran « Chapelet » : les mystères du jour, dizaine après dizaine.
import { data } from './store.js';
import { toRef } from './situations.js';

const RANK = ['Premier', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième'];

/** Rang de la série de mystères du jour. */
export const seriesOf = (series, date) => series.findIndex((s) => s.jours.includes(date.getDay()));

/** Numéro de l'extrait enregistré de chaque partie de prière, dans PRIE et DUO. */
export function clipNumbers(prieres) {
  const at = {};
  let n = 0;
  for (const [id, p] of Object.entries(prieres)) at[id] = p.parties.map(() => ++n);
  return at;
}

export function createRosary(ctx) {
  const { $, el, notice, persist, loadPassage, verseList, failed, spot, redraw, start, ready, from, clip, follow } = ctx;
  let book = null;
  let chosen = null; // série choisie à la main, sinon celle du jour

  $('mysteries').onchange = (e) => { notice(''); chosen = +e.target.value; redraw(); };
  $('duo').onchange = (e) => { data.settings.duo = e.target.value === 'oui'; persist(); redraw(); };

  return async function chapelet(current) {
    try {
      book ??= await fetch('data/chapelet.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    } catch {
      if (!current()) return;
      start();
      $('rosary').replaceChildren(failed());
      ready();
      return;
    }
    const { prieres, series } = book;
    const today = seriesOf(series, new Date());
    const n = chosen ?? today;
    const phone = data.settings.reader === 'phone';
    const recorded = data.settings.duo && !phone ? 'DUO' : 'PRIE';
    const numbers = clipNumbers(prieres);
    const clips = {};
    const [mysteries] = await Promise.all([
      Promise.all(series[n].mysteres.map(async (m, i) => ({
        ...m,
        passage: await loadPassage(toRef(m.ref)).catch(() => null),
        clips: await Promise.all([1, 2, 3].map((part) => clip('MYST', n * 5 + i + 1, part))),
      }))),
      ...Object.keys(prieres).map(async (id) => { clips[id] = await Promise.all(numbers[id].map((k) => clip(recorded, 1, k))); }),
    ]);
    if (!current()) return;

    start();
    $('mysteries').replaceChildren(...series.map((s, i) => el('option', { value: i, textContent: `Mystères ${s.nom}${i === today ? ' (aujourd’hui)' : ''}` })));
    $('mysteries').value = n;
    $('duo').value = data.settings.duo ? 'oui' : 'non';
    $('duo-choice').hidden = phone;

    let count = 0;
    const add = (node, text, title, c) => { spot(node, text, title, null, c); count++; };
    const say = (text, title, c) => {
      const p = el('p', { className: 'said', textContent: text });
      add(p, text, title, c);
      return p;
    };
    const prayer = (id, where) => {
      const { nom, parties } = prieres[id];
      return el('div', { className: 'prayer' }, el('h4', { textContent: nom }), ...parties.map((t, i) => say(t, where ? `${nom}, ${where}` : nom, clips[id][i])));
    };
    /** Des grains à toucher, et la prière écrite une seule fois. */
    const beads = (labels, where) => {
      const { nom, parties } = prieres.ave;
      const row = el('div', { className: 'beads', role: 'group' });
      row.setAttribute('aria-label', nom);
      labels.forEach((name, k) => {
        const bead = el('button', { type: 'button', className: 'bead', textContent: k + 1 });
        bead.setAttribute('aria-label', `${nom}, ${name}`);
        parties.forEach((t, i) => add(bead, t, `${nom}, ${name}${where ? `, ${where}` : ''}`, clips.ave[i]));
        row.append(bead);
      });
      return el('div', { className: 'prayer' }, el('h4', { textContent: labels.length === 10 ? `${nom}, dix fois` : `${nom}, trois fois : ${labels.join(', ')}` }), row, ...parties.map((t) => el('p', { className: 'text', textContent: t })));
    };

    const opening = el('section', {}, el('h2', { textContent: 'Pour commencer' }),
      prayer('croix'), prayer('credo'), prayer('pater'), beads(['pour la foi', 'pour l’espérance', 'pour la charité']), prayer('gloria'));
    const decades = mysteries.map((m, i) => {
      const head = el('h2', { className: 'said', textContent: m.nom });
      add(head, `${RANK[i]} mystère ${series[n].nom}. ${m.nom}.`, m.nom, m.clips[0]);
      const text = m.passage ? verseList(m.passage, null) : failed();
      count += m.passage?.verses.length ?? 0;
      return el('section', {},
        el('p', { className: 'small', textContent: `${RANK[i]} mystère ${series[n].nom}` }), head,
        el('p', { className: 'small', textContent: m.passage?.title ?? '' }), text,
        say(m.sens, m.nom, m.clips[1]), say(m.fruit, m.nom, m.clips[2]),
        prayer('pater', m.nom), beads(Array.from({ length: 10 }, (_, k) => `${k + 1} sur 10`), m.nom), prayer('gloria', m.nom), prayer('fatima', m.nom));
    });
    const closing = el('section', {}, el('h2', { textContent: 'Pour terminer' }), prayer('salve'), prayer('croix'));
    $('rosary').replaceChildren(opening, ...decades, closing);
    ready();

    const all = [...$('rosary').querySelectorAll('.bead')];
    follow((i, node) => {
      const here = all.indexOf(node);
      all.forEach((b, k) => b.classList.toggle('done', here >= 0 ? k < here : Boolean(b.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)));
      data.settings.rosary = i > 0 && i < count - 1 ? { day: new Date().toDateString(), n, i } : null;
      persist();
    });

    // Chapelet interrompu aujourd'hui : on propose de le reprendre.
    const left = data.settings.rosary;
    if (left && left.day === new Date().toDateString() && left.i < count) {
      if (left.n !== n && chosen === null) { chosen = left.n; redraw(); return; }
      if (left.n === n) {
        from(left.i);
        notice('Vous pouvez reprendre votre chapelet là où vous l’avez laissé : touchez « Écouter ».', 'Recommencer', () => {
          data.settings.rosary = null;
          persist();
          redraw();
          scrollTo(0, 0);
        });
      }
    }
  };
}

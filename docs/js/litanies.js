// Écran « Litanies » : litanies, chapelets et invocations.
// Chaque prière est une suite de blocs :
//   { titre, texte: [...] }            paragraphes
//   { titre, repons, appels: [...] }   appels suivis du même répons
//   { titre, grains, gros: [...], petits: [...] }   dizaines de chapelet
import { data } from './store.js';

/** Parties à enregistrer, dans l'ordre. `other` : dite par la seconde voix. */
export function partsOf(prayer) {
  return prayer.corps.flatMap((b) => {
    if (b.texte) return b.texte.map((t) => ({ t }));
    if (b.appels) return b.appels.flatMap((t) => [{ t: `${t},` }, { t: `${b.repons}.`, other: true }]);
    return [...b.gros.map((t, i) => ({ t, other: i % 2 > 0 })), ...b.petits.map((t, i) => ({ t, other: i % 2 > 0 }))];
  });
}

export function createLitanies(ctx) {
  const { $, el, persist, failed, spot, redraw, start, ready, clip, follow } = ctx;
  let book = null;

  function choices(phone) {
    if (phone) return null;
    const select = el('select', { id: 'litany-duo', onchange: (e) => { data.settings.duo = e.target.value === 'oui'; persist(); redraw(); } },
      el('option', { value: 'non', textContent: 'Une seule voix' }), el('option', { value: 'oui', textContent: 'Deux voix qui se répondent' }));
    select.value = data.settings.duo ? 'oui' : 'non';
    return el('div', { className: 'choices' }, el('div', {}, el('label', { htmlFor: 'litany-duo', textContent: 'Voix' }), select));
  }

  function list() {
    const link = (href, name, note) => el('a', { className: 'prayer-link', href }, el('strong', { textContent: name }), el('span', { textContent: note }));
    const groups = [...new Set(book.prieres.map((p) => p.groupe))];
    $('litany').replaceChildren(el('h2', { textContent: 'Litanies et chapelets' }), ...groups.map((g) => el('section', {},
      el('h3', { textContent: g }),
      ...(g === 'Chapelets' ? [link('#chapelet', 'Chapelet de la Vierge Marie', 'Les mystères du jour')] : []),
      ...book.prieres.filter((p) => p.groupe === g).map((p) => link(`#litanies/${p.id}`, p.nom, p.resume)))));
  }

  return async function litanies(current) {
    try {
      book ??= await fetch('data/litanies.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    } catch {
      if (!current()) return;
      start();
      $('litany').replaceChildren(failed());
      ready();
      return;
    }
    const n = book.prieres.findIndex((p) => p.id === location.hash.split('/')[1]);
    if (n < 0) { if (current()) { start(); list(); ready(); } return; }

    const prayer = book.prieres[n];
    const phone = data.settings.reader === 'phone';
    const parts = partsOf(prayer);
    const clips = await Promise.all(parts.map((_, i) => clip(data.settings.duo && !phone ? 'LIDUO' : 'LITA', n + 1, i + 1)));
    if (!current()) return;
    start();
    let at = 0; // partie suivante
    const say = (node, k, title) => { spot(node, parts[k].t, title, null, clips[k]); return node; };
    const body = prayer.corps.map((b) => {
      const title = b.titre || prayer.nom;
      const box = el('section', {}, b.titre ? el('h3', { textContent: b.titre }) : null);
      if (b.texte) {
        box.append(...b.texte.map((t) => say(el('p', { className: 'said', textContent: t }), at++, title)));
      } else if (b.appels) {
        box.append(...b.appels.map((t) => {
          const line = el('p', { className: 'said call' }, `${t}, `, el('em', { textContent: `${b.repons}.` }));
          say(line, at++, prayer.nom);
          return say(line, at++, prayer.nom);
        }));
      } else {
        const gros = b.gros.map(() => at++);
        const petits = b.petits.map(() => at++);
        const text = (name, list) => el('div', { className: 'prayer' }, el('h4', { textContent: name }), ...list.map((t) => el('p', { className: 'text', textContent: t })));
        box.append(text('Sur le gros grain', b.gros), text('Sur chacun des dix petits grains', b.petits));
        for (let d = 1; d <= b.grains; d++) {
          const row = el('div', { className: 'beads', role: 'group' });
          row.setAttribute('aria-label', `Dizaine ${d}`);
          const bead = (cls, face, name, ks) => {
            const node = el('button', { type: 'button', className: cls, textContent: face });
            node.setAttribute('aria-label', name);
            for (const k of ks) say(node, k, name);
            return node;
          };
          const big = bead('bead large', `Dizaine ${d}`, `Dizaine ${d}, gros grain`, gros);
          for (let i = 1; i <= 10; i++) row.append(bead('bead', i, `Dizaine ${d}, ${i} sur 10`, petits));
          box.append(el('div', { className: 'decade' }, big, row));
        }
      }
      return box;
    });
    $('litany').replaceChildren(
      el('a', { className: 'back-link', href: '#litanies', textContent: 'Toutes les litanies' }),
      el('h2', { textContent: prayer.nom }), el('p', { className: 'small', textContent: prayer.note }),
      choices(phone) ?? '', ...body);
    ready();
    const all = [...$('litany').querySelectorAll('.bead')];
    follow((_, node) => {
      const here = all.indexOf(node);
      all.forEach((x, k) => x.classList.toggle('done', here >= 0 ? k < here : Boolean(x.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)));
    });
  };
}

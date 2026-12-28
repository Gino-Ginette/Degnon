// Écrans « Prier », « Cartes », « Bible » et « Carnet ».
import { data, loadBook, addNote } from './store.js';
import { BOOKS, BOOK } from './books.js';
import { VERSE_COUNTS } from './verse-counts.js';
import { SEGOND_COUNTS } from './segond-counts.js';
import { findReferences, label, spokenLabel } from './references.js';
import { SITUATIONS, toRef, understand, inDistress } from './situations.js';

const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe');
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const chapterRef = (book, chapter) => ({ book, chapter, ranges: [], part: '', hebrew: book === 'PSA' ? chapter : null });
const verseRef = (f) => ({ ...chapterRef(f.book, f.c), ranges: [{ from: f.v, endChapter: f.c, to: f.v }] });

const DISTRESS = 'Ce que vous vivez compte, et vous n’avez pas à le porter en restant sans aide. Parlez-en dès maintenant à quelqu’un de confiance : un proche, un prêtre, un médecin. Si vous êtes en danger, appelez les urgences de votre pays ou demandez à quelqu’un de rester avec vous. Voici aussi une parole pour vous.';
const UNKNOWN = 'Je n’ai pas reconnu la situation. Choisissez-la dans la liste, ou essayez avec d’autres mots.';

export function createViews(ctx) {
  const { $, el, notice, persist, loadPassage, verseList, failed, spot, redraw, start, ready, open, from, clip } = ctx;
  const place = { book: 'PSA', chapter: 1 };
  let situation = null; // null : tous les versets proposés
  let proposal = '';
  let draft = '';
  let asked = 0;
  const seen = [];

  function passageBox(p, big) {
    const head = el('h2', { textContent: p.title });
    spot(head, spokenLabel(p.ref), p.title, null, p.titleClip);
    const box = el('section', { className: `passage${big ? ' big' : ''}` }, head);
    if (p.notes.length) box.append(el('div', { className: 'row' }, ...p.notes.map((t) => el('span', { className: 'small', textContent: t }))));
    box.append(verseList(p, null));
    return box;
  }

  // ---- Prier ----
  function propose() {
    const pool = [...new Set(situation ? situation.refs : SITUATIONS.flatMap((s) => s.refs))];
    let left = pool.filter((r) => !seen.includes(r));
    if (!left.length) {
      // Tout a été proposé : on recommence, sans redonner le dernier.
      for (const r of pool) if (r !== proposal) seen.splice(0, seen.length, ...seen.filter((x) => x !== r));
      left = pool.filter((r) => r !== proposal);
    }
    proposal = left[Math.floor(Math.random() * left.length)];
    seen.push(proposal);
  }

  function choose(s) {
    situation = s;
    propose();
    redraw();
  }

  $('situations').append(...SITUATIONS.map((s) => el('button', {
    type: 'button', textContent: s.name, onclick: () => { notice(''); asked = 1; choose(s); },
  })));
  $('surprise').onclick = () => { notice(''); asked = 1; choose(null); };
  $('ask').addEventListener('submit', (e) => {
    e.preventDefault();
    const phrase = $('feeling').value.trim();
    if (!phrase) { $('feeling').focus(); return; }
    notice('');
    if (inDistress(phrase)) {
      asked = 0;
      choose(SITUATIONS.find((s) => s.id === 'decouragement'));
      notice(DISTRESS);
      scrollTo(0, 0);
      return;
    }
    const found = understand(phrase);
    if (!found.length) { notice(UNKNOWN); return; }
    asked = 1;
    choose(found[0]);
  });

  async function prier(current) {
    for (const [i, b] of [...$('situations').children].entries()) b.setAttribute('aria-pressed', SITUATIONS[i] === situation);
    if (!proposal) { start(); $('proposal').replaceChildren(); ready(); return; }
    const ref = toRef(proposal);
    let p = null;
    try { p = await loadPassage(ref); } catch { /* affiché plus bas */ }
    if (!current()) return;
    start();
    if (!p) { $('proposal').replaceChildren(failed()); ready(); return; }
    const text = el('textarea', { id: 'prayer', rows: 4, value: draft, placeholder: 'Seigneur…', oninput: (e) => { draft = e.target.value; } });
    $('proposal').replaceChildren(
      el('p', { className: 'small', textContent: situation ? situation.name : 'Un verset pour vous' }),
      passageBox(p, true),
      el('div', { className: 'row' },
        el('button', { type: 'button', className: 'primary', textContent: 'Un autre verset', onclick: () => { propose(); redraw(); } }),
        el('button', { type: 'button', textContent: 'Lire tout le chapitre', onclick: () => {
          Object.assign(place, { book: ref.book, chapter: ref.chapter });
          open('bible');
        } })),
      el('section', { className: 'guide' },
        el('h3', { textContent: 'Prier avec ce verset' }),
        el('ol', {},
          el('li', { textContent: 'Lisez ou écoutez-le lentement, deux fois.' }),
          el('li', { textContent: 'Quel mot vous touche aujourd’hui ? Gardez-le un moment.' }),
          el('li', { textContent: 'Répondez au Seigneur avec vos mots.' }),
          el('li', { textContent: 'Restez un instant en silence avec lui.' })),
        el('label', { htmlFor: 'prayer', textContent: 'Ma prière' }),
        text,
        el('div', { className: 'row' }, el('button', { type: 'button', textContent: 'Garder dans mon carnet', onclick: () => {
          if (!draft.trim()) { text.focus(); return; }
          addNote(draft.trim(), proposal);
          persist();
          draft = '';
          text.value = '';
          notice('Votre prière est dans le carnet.', 'La voir', () => open('carnet'));
          scrollTo(0, 0);
        } }))));
    ready();
    if (asked) { asked = 0; $('proposal').scrollIntoView({ block: 'start' }); }
  }

  // ---- Cartes ----
  const BACK = '<svg viewBox="0 0 80 110" aria-hidden="true"><g fill="none" stroke="#d08a9c" stroke-width="1.5"><rect x="5" y="5" width="70" height="100" rx="6"/><path d="M40 55 5 20M40 55 75 20M40 55 5 90M40 55 75 90M40 55V5M40 55v50"/></g><circle cx="40" cy="55" r="22" fill="#f0c27a"/><circle cx="40" cy="55" r="15" fill="#fbecd2"/><path d="M38 44h4v7h7v4h-7v12h-4V55h-7v-4h7z" fill="#7d1d3a"/></svg>';
  let game = null; // { cartes, situations }
  let card = -1; // carte retournée
  let lit = null; // situation à éclairer
  let turning = false;

  $('my-situation').append(...SITUATIONS.map((s) => el('option', { value: s.id, textContent: s.name })));

  /** Six cartes au hasard, parmi celles qui n'ont pas encore été tirées. */
  function deal() {
    const all = game.cartes.map((_, i) => i);
    let left = all.filter((i) => !data.settings.drawn.includes(i));
    if (left.length < 6) { data.settings.drawn = data.settings.drawn.slice(-6); left = all.filter((i) => !data.settings.drawn.includes(i)); }
    for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
    return left.slice(0, 6);
  }

  function layTable() {
    const deck = el('div', { className: 'deck' });
    turning = false;
    deck.append(...deal().map((n, i) => {
      const back = el('span', { className: 'back' });
      back.innerHTML = BACK;
      const b = el('button', { type: 'button', className: 'card' },
        el('span', { className: 'inner' }, back, el('span', { className: 'front', textContent: game.cartes[n].titre })));
      b.setAttribute('aria-label', `Carte ${i + 1}, face cachée`);
      b.onclick = () => {
        if (turning) return;
        turning = true;
        deck.classList.add('chosen');
        b.classList.add('turned');
        data.settings.drawn = [...data.settings.drawn, n];
        persist();
        setTimeout(() => {
          card = n;
          lit = null;
          $('my-case').value = '';
          // Parti sur un autre écran entre-temps : la carte attendra.
          if (location.hash !== '#cartes') return;
          redraw();
          scrollTo(0, 0);
        }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 1400);
      };
      return b;
    }));
    $('table').replaceChildren(
      el('h2', { textContent: 'Tirez une carte' }),
      el('p', { textContent: 'Faites un instant de silence, dites au Seigneur « parle, je t’écoute », puis touchez une carte.' }),
      deck,
      el('p', { className: 'small', textContent: 'La carte ne prédit rien : c’est une parole de Dieu à accueillir et à prier.' }));
  }

  $('again').onclick = () => { notice(''); card = -1; lit = null; layTable(); redraw(); scrollTo(0, 0); };
  function light(s) {
    lit = s;
    redraw().then(() => $('explained').scrollIntoView({ block: 'start' }));
  }
  $('my-situation').onchange = (e) => {
    notice('');
    $('my-case').value = '';
    const s = SITUATIONS.find((x) => x.id === e.target.value);
    if (s) light(s);
  };
  $('explain').addEventListener('submit', (e) => {
    e.preventDefault();
    const phrase = $('my-case').value.trim();
    if (!phrase) { $('my-case').focus(); return; }
    notice('');
    if (inDistress(phrase)) {
      lit = SITUATIONS.find((s) => s.id === 'decouragement');
      redraw();
      notice(DISTRESS);
      scrollTo(0, 0);
      return;
    }
    const found = understand(phrase);
    if (found.length) { light(found[0]); return; }
    lit = null;
    redraw().then(() => $('explained').replaceChildren(el('p', { textContent: UNKNOWN })));
  });

  async function cartes(current) {
    let failure = false;
    try {
      game ??= await fetch('data/cartes.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    } catch { failure = true; }
    if (!current()) return;
    $('table').hidden = card >= 0;
    $('card').hidden = card < 0;
    if (failure || card < 0) {
      start();
      if (failure) $('table').replaceChildren(failed());
      else if (turning || !$('table').querySelector('.deck')) layTable();
      ready();
      return;
    }
    const { ref, titre, sens, geste } = game.cartes[card];
    const place = lit ? Object.keys(game.situations).indexOf(lit.id) + 1 : 0;
    let p = null;
    try { p = await loadPassage(toRef(ref)); } catch { /* affiché plus bas */ }
    const [c1, c2, c3] = await Promise.all([clip('CARTE', card + 1, 1), clip('CARTE', card + 1, 2), place ? clip('SITU', place, 1) : null]);
    if (!current()) return;
    start();
    $('card-face').replaceChildren(el('p', { className: 'small', textContent: 'Votre carte' }), el('h2', { textContent: titre }));
    $('card-verse').replaceChildren(p ? passageBox(p, true) : failed());
    const say = (text, c, title) => {
      const node = el('p', { className: 'said', textContent: text });
      spot(node, text, title, null, c);
      return node;
    };
    $('card-sense').replaceChildren(
      el('h3', { textContent: 'Ce que dit ce verset' }), say(sens, c1, 'Explication'),
      el('h3', { textContent: 'Pour aujourd’hui' }), say(geste, c2, 'Pour aujourd’hui'));
    $('my-situation').value = lit?.id ?? '';
    if (lit) $('explained').replaceChildren(el('h3', { textContent: lit.name }), say(game.situations[lit.id], c3, lit.name));
    else $('explained').replaceChildren();
    ready();
    // Après une question, « Écouter » commence par la réponse.
    if (lit) from([...document.querySelectorAll('#card .said, #card .passage h2, #card .verse')].length - 1);
  }

  // ---- Bible ----
  const group = (name, from, to) => {
    const g = el('optgroup', { label: name });
    g.append(...BOOKS.slice(from, to).map((b) => el('option', { value: b.id, textContent: b.name === 'Psaume' ? 'Psaumes' : b.name })));
    return g;
  };
  const gospel = BOOKS.findIndex((b) => b.id === 'MAT');
  $('book').append(group('Ancien Testament', 0, gospel), group('Nouveau Testament', gospel));

  function goTo(book, chapter) {
    Object.assign(place, { book, chapter });
    redraw();
  }
  $('book').onchange = (e) => goTo(e.target.value, 1);
  $('chapter').onchange = (e) => goTo(place.book, +e.target.value);

  function neighbour(step) {
    const at = BOOKS.findIndex((b) => b.id === place.book);
    const chapter = place.chapter + step;
    if (chapter >= 1 && chapter <= VERSE_COUNTS[place.book].length) return [place.book, chapter];
    const next = BOOKS[at + step];
    return next && [next.id, step > 0 ? 1 : VERSE_COUNTS[next.id].length];
  }
  const turn = (step) => { const n = neighbour(step); if (n) { goTo(...n); $('picker').scrollIntoView(); } };
  $('prev-chapter').onclick = () => turn(-1);
  $('next-chapter').onclick = () => turn(1);

  /** Tous les livres dans la traduction choisie, Crampon pour les absents. */
  const library = () => Promise.all(BOOKS.map(async (b) => {
    const bible = data.settings.bible === 'segond' && SEGOND_COUNTS[b.id] ? 'segond' : 'crampon';
    return { id: b.id, bible, chapters: await loadBook(bible, b.id) };
  }));

  let searching = 0;
  $('search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = $('query').value.trim();
    const box = $('results');
    const mine = ++searching;
    box.replaceChildren();
    if (!query) return;
    const ref = findReferences(query[0].toUpperCase() + query.slice(1))[0];
    if (ref) {
      const { segments } = await loadPassage(ref);
      Object.assign(place, { book: ref.book, chapter: segments[0].chapter, verse: ref.ranges.length ? segments[0].from : 0 });
      redraw();
      return;
    }
    const words = fold(query).match(/[a-z0-9]+/g) || [];
    if (!words.some((w) => w.length > 2)) { box.append(el('p', { textContent: 'Écrivez au moins un mot de trois lettres.' })); return; }
    box.append(el('p', { textContent: 'Recherche…' }));
    let books;
    try { books = await library(); } catch { if (mine === searching) box.replaceChildren(failed()); return; }
    if (mine !== searching) return;
    // L'expression exacte d'abord, puis les versets qui contiennent tous les mots.
    const phrase = words.join(' ');
    const exact = [], loose = [];
    for (const { id, bible, chapters } of books) {
      chapters.forEach((verses, c) => verses.forEach((text, v) => {
        const t = ` ${fold(text).replace(/[^a-z0-9]+/g, ' ')} `;
        const hit = { book: id, bible, c: c + 1, v: v + 1, text };
        if (t.includes(` ${phrase} `)) exact.push(hit);
        else if (words.every((w) => t.includes(` ${w}`))) loose.push(hit);
      }));
    }
    const all = [...exact, ...loose];
    box.replaceChildren(
      el('div', { className: 'row' },
        el('p', { textContent: all.length ? `${plural(all.length, 'verset')} trouvé${all.length > 1 ? 's' : ''}${all.length > 40 ? ', voici les 40 premiers' : ''}` : 'Aucun verset trouvé. Essayez avec moins de mots.' }),
        el('button', { type: 'button', textContent: 'Fermer', onclick: () => box.replaceChildren() })),
      ...all.slice(0, 40).map((h) => el('button', { type: 'button', className: 'hit', onclick: () => {
        Object.assign(place, { book: h.book, chapter: h.c, verse: h.v });
        box.replaceChildren();
        redraw();
      } }, el('strong', { textContent: label(verseRef(h)) }), el('span', { textContent: h.text }))));
  });

  async function bible(current) {
    const { book, chapter, verse } = place;
    place.verse = 0;
    $('book').value = book;
    $('chapter').replaceChildren(...VERSE_COUNTS[book].map((_, i) => el('option', { value: i + 1, textContent: i + 1 })));
    $('chapter').value = chapter;
    $('prev-chapter').disabled = !neighbour(-1);
    $('next-chapter').disabled = !neighbour(1);
    let p = null;
    try { p = await loadPassage(chapterRef(book, chapter)); } catch { /* affiché plus bas */ }
    if (!current()) return;
    start();
    if (!p) $('chapter-text').replaceChildren(failed());
    else {
      const box = passageBox(p);
      $('chapter-text').replaceChildren(box);
      const at = p.verses.findIndex((v) => v.v === verse);
      if (verse && at >= 0) {
        const line = box.querySelectorAll('.verse')[at];
        line.classList.add('found');
        line.scrollIntoView({ block: 'center' });
      }
    }
    ready();
    // Après une recherche, l'écoute commence au verset trouvé.
    const found = verse && p ? p.verses.findIndex((v) => v.v === verse) : -1;
    if (found >= 0) from(found + 1);
  }

  // ---- Carnet ----
  $('note').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('note-text').value.trim();
    if (!text) { $('note-text').focus(); return; }
    addNote(text);
    persist();
    $('note-text').value = '';
    redraw();
  });

  function removable(list, item, message) {
    const at = list.indexOf(item);
    list.splice(at, 1);
    persist();
    redraw();
    notice(message, 'Annuler', () => { list.splice(at, 0, item); persist(); redraw(); });
    scrollTo(0, 0);
  }

  function noteCard(n) {
    const date = new Date(n.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const body = el('p', { className: 'written', textContent: n.text });
    const card = el('article', {}, el('p', { className: 'small', textContent: n.ref ? `${date}, avec ${label(toRef(n.ref))}` : date }), body);
    card.append(el('div', { className: 'row tools' },
      el('button', { type: 'button', textContent: 'Modifier', onclick: (e) => {
        const area = el('textarea', { rows: 5, value: n.text });
        area.setAttribute('aria-label', 'Modifier la prière');
        body.replaceWith(area);
        area.focus();
        e.target.textContent = 'Enregistrer';
        e.target.onclick = () => { if (area.value.trim()) { n.text = area.value.trim(); persist(); } redraw(); };
      } }),
      el('button', { type: 'button', textContent: 'Supprimer', onclick: () => removable(data.notes, n, 'Prière supprimée.') })));
    return card;
  }

  async function carnet(current) {
    const favorites = [...data.favorites].sort((a, b) => b.at - a.at);
    const loaded = await Promise.all(favorites.map((f) => loadPassage(verseRef(f)).catch(() => null)));
    if (!current()) return;
    start();
    const notes = [...data.notes].sort((a, b) => b.at - a.at);
    $('notes').replaceChildren(...(notes.length ? notes.map(noteCard) : [el('p', { className: 'small', textContent: 'Vos prières écrites apparaîtront ici.' })]));
    $('favorites').replaceChildren(...(favorites.length ? favorites.map((f, i) => {
      if (!loaded[i]) return failed();
      const box = passageBox(loaded[i]);
      // Retirer un verset le fait disparaître du carnet, avec possibilité d'annuler.
      box.querySelector('.keep').onclick = () => removable(data.favorites, f, `${BOOK[f.book].name} ${f.c}, ${f.v} retiré du carnet.`);
      return box;
    }) : [el('p', { className: 'small', textContent: 'Touchez le marque-page à côté d’un verset pour le garder ici.' })]));
    ready();
  }

  return { prier, cartes, bible, carnet };
}

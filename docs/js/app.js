import { data, save, dayKey, fromKey, entriesOf, addEntry, loadBook, isFavorite, toggleFavorite, backup, restore } from './store.js';
import { parseMessage, alreadyQuoted, speakable, speakableVerse, withoutTitle, prayersAfter } from './message.js';
import { resolve, label, spokenLabel, liturgicalNumber } from './references.js';
import { Reader, supported, frenchVoices } from './speech.js';
import { loadIndex, clipOf } from './audio.js';
import { createViews } from './views.js';
import { createRosary, clipNumbers } from './chapelet.js';
import { createLitanies } from './litanies.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
};

const EXAMPLE = `Bonjour la famille, que la paix du Seigneur soit avec vous.
Psaume du jour : Ps 22
Évangile : Jn 3, 16-18
Bonne journée à tous.`;

const WHO = { f: 'Voix féminine', m: 'Voix masculine', phone: 'Voix du téléphone' };
const RATES = [0.8, 0.9, 1, 1.15, 1.3];
const VIEWS = ['matin', 'prier', 'cartes', 'bible', 'carnet', 'chapelet', 'litanies'];
// #litanies/lorette : l'écran, puis la prière ouverte.
const screen = () => { const v = location.hash.slice(1).split('/')[0]; return VIEWS.includes(v) ? v : 'matin'; };
let view = screen();
let day = dayKey(new Date());
let editing = null;
let composing = false;
let spots = []; // { node, text, title, entry } dans l'ordre de lecture
let drawing = 0;
let following = null; // prévenu à chaque élément lu
let repeat = false;
let lock = null;

// ---- Messages d'information ----
function notice(text, action, run) {
  const box = $('notice');
  box.replaceChildren(text || '');
  if (action) box.append(el('button', { type: 'button', textContent: action, onclick: () => { notice(''); run(); } }));
  box.hidden = !text;
}

function persist() {
  if (!save()) notice("L'appareil refuse d'enregistrer : ce message sera perdu à la fermeture. Évitez la navigation privée.");
}

// ---- Lecture ----
const reader = new Reader({
  item(i) {
    const spot = spots[i];
    if (!spot) return;
    document.querySelector('.current')?.classList.remove('current');
    spot.node.classList.add('current');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    spot.node.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    $('now').textContent = spot.title;
    following?.(i, spot.node);
    if (navigator.mediaSession && globalThis.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: spot.title, artist: 'Dêgnon', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    }
  },
  state(playing) {
    $('play').textContent = playing ? 'Pause' : 'Écouter';
    // Une voix enregistrée continue écran verrouillé, pas celle du téléphone.
    keepAwake(playing && spots.some((s) => !s.clip));
    if (navigator.mediaSession) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  },
  end() {
    for (const s of spots) if (s.entry) s.entry.heard = true;
    persist();
    reader.index = 0;
    reader.part = 0;
    reader.at = null;
    if (repeat) reader.play(0);
    else $('now').textContent = 'Lecture terminée';
  },
  problem: (m) => notice(m),
});

// L'écran reste allumé pendant la lecture : verrouillé, il couperait la voix.
async function keepAwake(on) {
  try {
    if (!on) { const old = lock; lock = null; await old?.release(); return; }
    if (lock && !lock.released) return;
    const got = await navigator.wakeLock?.request('screen');
    if (reader.playing) lock = got; else await got?.release();
  } catch { /* non pris en charge */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && reader.playing) keepAwake(spots.some((s) => !s.clip)); });

function jumpBlock(step) {
  // D'un passage à l'autre ; en arrière, d'abord au début du passage en cours.
  const title = (i) => spots[i]?.title;
  let i = reader.index;
  if (step > 0) { while (i < spots.length - 1 && title(i) === title(reader.index)) i++; }
  else {
    if (i > 0 && title(i - 1) !== title(i)) i--;
    while (i > 0 && title(i - 1) === title(i)) i--;
  }
  reader.move(i - reader.index);
}

// ---- Affichage d'un jour ----
function spot(node, text, title, entry, clip = null) {
  if (!text) return;
  const i = spots.length;
  const known = spots.some((s) => s.node === node); // un grain porte deux parties
  spots.push({ node, text, title, entry, clip });
  if (!known) node.addEventListener('click', () => { if (!getSelection().toString()) reader.play(i); });
}

function psalmNote(segments) {
  const nums = [...new Set(segments.map((s) => s.chapter))];
  if (data.settings.psalms === 'liturgie') return `${nums.join(' et ')} dans la plupart des bibles`;
  return `${nums.map(liturgicalNumber).join(' et ')} à la messe`;
}

/** Texte, voix et étiquettes d'une référence. */
async function loadPassage(ref) {
  const { bible, segments, adjusted } = resolve(ref, data.settings.psalms, data.settings.bible);
  const chapters = await loadBook(bible, ref.book);

  const verses = segments.flatMap((s) => {
    const all = chapters[s.chapter - 1].map((text, i) => ({ c: s.chapter, v: i + 1, text })).filter((v) => v.text);
    const some = all.filter((v) => v.v >= s.from && v.v <= s.to);
    // Segond joint le titre du psaume à son premier verset.
    return some.length ? some : all.slice(0, 1);
  });
  const who = data.settings.reader;
  const index = who !== 'phone' && bible === 'segond' ? await loadIndex(who) : null;
  const clips = verses.map((v) => clipOf(index, who, ref.book, v.c, v.v));
  const titleClip = clips[0] && clipOf(index, who, `${ref.book}T`, 0, ref.hebrew || ref.chapter);
  const notes = [];
  if (bible !== data.settings.bible) notes.push('Lu dans la Bible Crampon : ce texte n’est pas dans Louis Segond.');
  if (adjusted) notes.push('Les versets sont numérotés un peu autrement dans cette Bible.');
  if (who !== 'phone' && clips.some((c) => !c)) notes.push('Pas encore enregistré : lu par la voix du téléphone.');
  return { ref, title: label(ref), bible, segments, verses, clips, titleClip, notes };
}

const star = (on) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"${on ? ' class="on"' : ''}/></svg>`;

/** Versets d'un passage, prêts à être touchés, écoutés et gardés. */
function verseList(p, entry) {
  const list = el('div', { className: 'verses' });
  const several = new Set(p.verses.map((v) => v.c)).size > 1;
  let chapter = 0;
  for (const [i, v] of p.verses.entries()) {
    const psalm = p.ref.book === 'PSA';
    if (several && v.c !== chapter) list.append(el('h3', { textContent: `${psalm ? 'Psaume' : 'Chapitre'} ${v.c}${psalm ? ' (numéro de la Bible)' : ''}` }));
    chapter = v.c;
    const line = el('p', { className: 'verse' }, el('sup', { textContent: v.v }), v.text);
    const first = psalm && !p.verses.some((o) => o.c === v.c && o.v < v.v);
    spot(line, speakableVerse(first ? withoutTitle(v.text) : v.text), p.title, entry, p.clips[i]);
    const fav = { book: p.ref.book, c: v.c, v: v.v, bible: p.bible };
    const keep = el('button', { type: 'button', className: 'keep' });
    const show = () => {
      const on = isFavorite(fav);
      keep.innerHTML = star(on);
      keep.setAttribute('aria-pressed', on);
      keep.setAttribute('aria-label', `${on ? 'Retirer du' : 'Garder dans le'} carnet, verset ${v.v}`);
    };
    keep.onclick = () => { toggleFavorite(fav); persist(); show(); };
    show();
    list.append(el('div', { className: 'line' }, line, keep));
  }
  return list;
}

const failed = () => el('p', { className: 'small', textContent: "Ce passage n'a pas pu être chargé. Vérifiez votre connexion puis rouvrez l'application." });

async function drawPassage(entry, block, n, wordsRead) {
  const { ref } = block;
  const box = el('section', { className: 'passage' });
  const head = el('h2', { textContent: label(ref) });
  box.append(head);
  let p;
  try { p = await loadPassage(ref); } catch { box.append(failed()); return { psalm: false, passage: true, render: () => box }; }
  const quoted = alreadyQuoted(block.following, p.verses.map((v) => v.text).join(' '));
  // Si le message n'est pas lu, le passage l'est toujours dans la Bible.
  const on = entry.choice[n] ?? !(quoted && wordsRead);

  // Rendu différé : les points de lecture doivent être créés dans l'ordre.
  return { psalm: ref.book === 'PSA', passage: true, read: on, render: () => {
    const row = el('div', { className: 'row' });
    if (ref.book === 'PSA') {
      row.append(el('span', { className: 'small', textContent: psalmNote(p.segments) }));
      if (!ref.hebrew && ref.chapter > 8 && ref.chapter < 148) {
        row.append(el('button', { type: 'button', textContent: 'Pas le bon psaume ?', onclick: () => {
          data.settings.psalms = data.settings.psalms === 'liturgie' ? 'hebraique' : 'liturgie';
          persist();
          draw();
        } }));
      }
    }
    if (quoted) row.append(el('span', { className: 'small', textContent: 'Le message contient déjà ce texte.' }));
    if (quoted || !on) {
      row.append(el('button', { type: 'button', textContent: on ? 'Ne pas lire' : 'Lire aussi dans la Bible', onclick: () => {
        entry.choice[n] = !on;
        persist();
        draw();
      } }));
    }
    row.append(...p.notes.map((t) => el('span', { className: 'small', textContent: t })));
    if (row.childNodes.length) box.append(row);
    box.classList.toggle('off', !on);
    if (!on) return box;

    spot(head, spokenLabel(ref), p.title, entry, p.titleClip);
    box.append(verseList(p, entry));
    return box;
  } };
}

/** « Gloire au Père » puis « Notre Père », à dire après un psaume. */
async function loadPrayers() {
  const { prieres } = await fetch('data/chapelet.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const who = data.settings.reader;
  const index = who === 'phone' ? null : await loadIndex(who);
  const numbers = clipNumbers(prieres);
  return (entry) => ['gloria', 'pater'].map((id) => {
    const { nom, parties } = prieres[id];
    return el('section', { className: 'prayer after' }, el('h3', { textContent: nom }), ...parties.map((t, i) => {
      const p = el('p', { className: 'said', textContent: t });
      spot(p, t, nom, entry, clipOf(index, who, 'PRIE', 1, numbers[id][i]));
      return p;
    }));
  });
}

/** Remet le lecteur à neuf une fois l'écran dessiné. */
function ready() {
  reader.load(spots);
  $('who').textContent = WHO[data.settings.reader];
  $('player').hidden = !spots.length;
  const mute = !supported && spots.every((s) => !s.clip);
  $('play').disabled = mute;
  $('now').textContent = spots.length ? 'Prêt à lire' : '';
  if (mute && spots.length) notice("Ce navigateur ne sait pas lire à voix haute. Ouvrez l'application dans Chrome ou Safari.");
}

async function draw() {
  const turn = ++drawing;
  const current = () => turn === drawing;
  reader.stop();
  following = null;
  document.body.dataset.view = view;
  for (const v of VIEWS) $(`v-${v}`).hidden = v !== view;
  for (const a of document.querySelectorAll('#tabs a')) {
    if (a.hash === `#${view === 'chapelet' ? 'prier' : view}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (view === 'matin') await drawDay(current);
  else await views[view](current);
}

const context = {
  $, el, notice, persist, loadPassage, verseList, failed, spot,
  redraw: () => draw(),
  start: () => { spots = []; },
  ready,
  from: (i) => { reader.index = i; },
  // Voix enregistrée d'une explication, ou null.
  clip: async (book, n, part) => {
    const who = data.settings.reader;
    return who === 'phone' ? null : clipOf(await loadIndex(who), who, book, n, part);
  },
  follow: (f) => { following = f; },
  open: (name) => { location.hash = name; },
};
const views = { ...createViews(context), chapelet: createRosary(context), litanies: createLitanies(context) };

async function drawDay(current) {
  const date = fromKey(day);
  const today = dayKey(new Date());
  const text = date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  $('day').textContent = day === today ? `Aujourd'hui, ${text}` : text[0].toUpperCase() + text.slice(1);
  $('next-day').disabled = day >= today;

  const entries = entriesOf(day);
  $('compose').hidden = entries.length > 0 && !composing;
  $('compose-title').textContent = editing ? 'Modifier le message' : day === today ? 'Collez le message de votre groupe' : 'Aucun message ce jour-là. En ajouter un ?';
  if (composing && !editing) $('compose-title').textContent = 'Collez un autre message';
  $('cancel').hidden = !composing;
  $('example').hidden = data.entries.length > 0;
  $('add').hidden = !entries.length || composing;

  // Charge d'abord tous les passages, puis dessine d'un seul coup.
  const drawn = await Promise.all(entries.map(async (entry) => {
    let n = 0;
    const parsed = parseMessage(entry.raw);
    const { reader: who, words } = data.settings;
    const wordsRead = who === 'phone' || words === 'oui' || !parsed.some((b) => b.type === 'passage');
    return { entry, wordsRead, blocks: await Promise.all(parsed.map((b) => (b.type === 'text' ? { text: b.text } : drawPassage(entry, b, n++, wordsRead)))) };
  }));
  const prayers = await loadPrayers().catch(() => null);
  if (!current()) return;

  spots = [];
  $('reading').replaceChildren(...drawn.map(({ entry, blocks, wordsRead }) => { const after = prayersAfter(blocks, prayers ? data.settings.after : 'non'); return el('article', {},
    ...blocks.flatMap((b, i) => {
      let node;
      if (b.passage) node = b.render();
      else {
        node = el('p', { className: 'said', textContent: b.text });
        if (wordsRead) spot(node, speakable(b.text), 'Message', entry);
      }
      return after.has(i) ? [node, ...prayers(entry)] : [node];
    }),
    el('div', { className: 'row tools' },
      el('button', { type: 'button', textContent: 'Modifier', onclick: () => compose(entry) }),
      el('button', { type: 'button', textContent: 'Supprimer', onclick: () => remove(entry) }))); }));

  ready();
}

// ---- Saisie ----
function compose(entry = null) {
  editing = entry;
  composing = true;
  $('raw').value = entry ? entry.raw : '';
  draw();
  $('raw').focus();
}

function closeCompose() {
  editing = null;
  composing = false;
  $('raw').value = '';
}

function submit(raw) {
  if (!raw.trim()) { notice("Collez d'abord un message ou une référence, par exemple « Ps 22 »."); return; }
  notice('');
  if (editing) { Object.assign(editing, { raw, choice: {}, heard: false }); persist(); }
  else { addEntry(day, raw); persist(); }
  closeCompose();
  draw();
  scrollTo(0, 0);
}

function remove(entry) {
  const at = data.entries.indexOf(entry);
  data.entries.splice(at, 1);
  if (editing === entry) closeCompose();
  persist();
  draw();
  notice('Message supprimé.', 'Annuler', () => { data.entries.splice(at, 0, entry); persist(); draw(); });
  scrollTo(0, 0);
}

function go(key) {
  day = key;
  closeCompose();
  notice('');
  draw();
}

function shift(n) {
  const d = fromKey(day);
  d.setDate(d.getDate() + n);
  go(dayKey(d));
}

addEventListener('hashchange', () => {
  view = screen();
  notice('');
  draw();
  scrollTo(0, 0);
});

$('compose').addEventListener('submit', (e) => { e.preventDefault(); submit($('raw').value); });
$('example').onclick = () => { $('raw').value = EXAMPLE; $('raw').focus(); };
$('cancel').onclick = () => { closeCompose(); draw(); };
$('add').onclick = () => compose();
$('prev-day').onclick = () => shift(-1);
$('next-day').onclick = () => shift(1);

$('play').onclick = () => { notice(''); if (reader.playing) reader.pause(); else reader.play(); };
$('back').onclick = () => jumpBlock(-1);
$('forward').onclick = () => jumpBlock(1);
$('repeat').onclick = () => { repeat = !repeat; $('repeat').setAttribute('aria-pressed', repeat); };

function setRate(rate) {
  data.settings.rate = rate;
  reader.setRate(rate);
  $('rate').textContent = `${String(rate).replace('.', ',')}×`;
}
$('rate').onclick = () => {
  setRate(RATES[(RATES.indexOf(reader.rate) + 1) % RATES.length]);
  persist();
};

// ---- Fenêtres ----
$('open-days').onclick = () => {
  const keys = [...new Set(data.entries.map((e) => e.date))].sort().reverse();
  $('days-list').replaceChildren(...keys.map((k) => {
    const heard = entriesOf(k).every((e) => e.heard);
    return el('li', {}, el('button', { type: 'button', onclick: () => { $('days').close(); if (view !== 'matin') location.hash = 'matin'; go(k); } },
      el('span', { textContent: fromKey(k).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }),
      el('span', { className: heard ? '' : 'todo', textContent: heard ? 'Écouté' : 'À écouter' })));
  }));
  if (!keys.length) $('days-list').append(el('li', { textContent: 'Vos messages apparaîtront ici, jour par jour.' }));
  $('days').showModal();
};
$('open-settings').onclick = () => { for (const k of ['bible', 'psalms', 'style', 'reader', 'words', 'after']) $(k).value = data.settings[k]; fillVoices(); $('settings').showModal(); };
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();
for (const k of ['bible', 'psalms', 'words', 'after']) $(k).onchange = (e) => { data.settings[k] = e.target.value; persist(); draw(); };
$('style').onchange = (e) => { data.settings.style = reader.style = e.target.value; persist(); tryVoice(); };
$('try').onclick = () => tryVoice();
const tryVoice = () => reader.preview("L'Éternel est mon berger, je ne manquerai de rien. Il me fait reposer dans de verts pâturages.");
$('voice').onchange = (e) => { data.settings.voice = reader.voiceURI = e.target.value; persist(); tryVoice(); };

function fillVoices() {
  const voices = frenchVoices();
  $('voice').replaceChildren(...(voices.length ? voices.map((v) => el('option', { value: v.voiceURI, textContent: v.name }))
    : [el('option', { value: '', textContent: 'Voix française par défaut' })]));
  if (voices.some((v) => v.voiceURI === data.settings.voice)) $('voice').value = data.settings.voice;
}

// ---- Sauvegarde ----
$('backup').onclick = () => {
  const url = URL.createObjectURL(new Blob([backup()], { type: 'application/json' }));
  el('a', { href: url, download: `degnon-${dayKey(new Date())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$('restore').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const added = restore(await file.text());
  $('settings').close();
  if (added === null) { notice("Ce fichier n'est pas une sauvegarde de Dêgnon."); return; }
  persist();
  draw();
  notice(added ? `Sauvegarde ajoutée : ${added} élément${added > 1 ? 's' : ''}.` : 'Tout était déjà sur ce téléphone.');
};

// ---- Voix enregistrées ----
async function chooseReader(who) {
  const { playing, index } = reader;
  const same = who !== 'phone' && data.settings.reader !== 'phone';
  data.settings.reader = who;
  persist();
  await draw();
  // D'une voix à l'autre, on reprend au même verset.
  if (same && index > 0 && index < spots.length) { reader.index = index; if (playing) reader.play(index); }
  else if (same && playing) reader.play(0);
}
$('who').onclick = () => { reader.clips.unlock(); chooseReader(data.settings.reader === 'f' ? 'm' : 'f'); };
$('reader').onchange = async (e) => {
  const who = e.target.value;
  reader.stop();
  reader.clips.unlock();
  await chooseReader(who);
  if (who === 'phone') { tryVoice(); return; }
  const clip = clipOf(await loadIndex(who), who, 'PSA', 23, 2);
  if (clip) reader.previewClip(clip);
};
for (const [action, run] of Object.entries({
  play: () => reader.play(), pause: () => reader.pause(),
  previoustrack: () => jumpBlock(-1), nexttrack: () => jumpBlock(1),
})) {
  try { navigator.mediaSession?.setActionHandler(action, run); } catch { /* action inconnue */ }
}

// ---- Démarrage ----
reader.voiceURI = data.settings.voice;
reader.style = data.settings.style;
setRate(data.settings.rate);
if (supported) speechSynthesis.addEventListener?.('voiceschanged', fillVoices);
addEventListener('pagehide', () => reader.stop());

// Texte partagé depuis WhatsApp vers l'application installée (Android).
const shared = new URLSearchParams(location.search).get('text');
if (shared) {
  history.replaceState(null, '', location.pathname);
  view = 'matin';
  composing = true;
  $('raw').value = shared;
}
draw();

// L'application laissée ouverte la nuit passe au nouveau jour.
let opened = dayKey(new Date());
document.addEventListener('visibilitychange', () => {
  const now = dayKey(new Date());
  if (document.hidden || now === opened) return;
  if (day === opened && !reader.playing && !$('raw').value) go(now);
  opened = now;
});

navigator.storage?.persist?.().catch(() => {});
if (navigator.serviceWorker) {
  // Une mise à jour s'applique tout de suite, sauf en pleine lecture ou saisie.
  const updating = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating && !reader.playing && !$('raw').value && !document.querySelector('dialog[open]')) location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

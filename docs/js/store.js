// Messages et réglages, gardés uniquement sur l'appareil.
import { BOOK } from './books.js';

const KEY = 'degnon.v1';
const DEFAULTS = { entries: [], favorites: [], notes: [], settings: { rate: 1, reader: 'f', words: 'non', voice: '', style: 'douce', bible: 'segond', psalms: 'hebraique', after: 'chacun', drawn: [], duo: false, rosary: null } };

export let saved = true;

function read() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    // Première version : la numérotation de la messe était imposée par défaut.
    if (d?.settings && !d.settings.bible) delete d.settings.psalms;
    if (d) return { entries: d.entries || [], favorites: d.favorites || [], notes: d.notes || [], settings: { ...DEFAULTS.settings, ...d.settings } };
  } catch { /* stockage absent ou illisible */ }
  return structuredClone(DEFAULTS);
}

export const data = read();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    saved = true;
  } catch { saved = false; }
  return saved;
}

export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const entriesOf = (key) => data.entries.filter((e) => e.date === key);

export function addEntry(date, raw) {
  const entry = { id: newId(), date, raw, heard: false, choice: {} };
  data.entries.push(entry);
  save();
  return entry;
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

// ---- Carnet ----
const sameVerse = (a, b) => a.book === b.book && a.c === b.c && a.v === b.v;
export const isFavorite = (f) => data.favorites.some((x) => sameVerse(x, f));
export function toggleFavorite(f) {
  const at = data.favorites.findIndex((x) => sameVerse(x, f));
  if (at >= 0) data.favorites.splice(at, 1);
  else data.favorites.push({ ...f, at: Date.now() });
}
export function addNote(text, ref = '') {
  data.notes.push({ id: newId(), at: Date.now(), text, ref });
}

// ---- Sauvegarde ----
export const backup = () => JSON.stringify({ app: 'degnon', entries: data.entries, favorites: data.favorites, notes: data.notes });

/** Ajoute une sauvegarde à ce qui existe. Renvoie le nombre d'ajouts, ou null. */
export function restore(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (d?.app !== 'degnon' || ![d.entries, d.favorites, d.notes].every(Array.isArray)) return null;
  let added = 0;
  const day = /^\d{4}-\d{2}-\d{2}$/;
  for (const e of d.entries) {
    if (typeof e?.raw !== 'string' || !day.test(e.date) || data.entries.some((x) => x.id === e.id)) continue;
    data.entries.push({ id: String(e.id || newId()), date: e.date, raw: e.raw, heard: Boolean(e.heard), choice: { ...e.choice } });
    added++;
  }
  for (const f of d.favorites) {
    if (!BOOK[f?.book] || !(f.c > 0) || !(f.v > 0) || isFavorite(f)) continue;
    data.favorites.push({ book: f.book, c: f.c, v: f.v, bible: f.bible === 'crampon' ? 'crampon' : 'segond', at: Number(f.at) || Date.now() });
    added++;
  }
  for (const n of d.notes) {
    if (typeof n?.text !== 'string' || data.notes.some((x) => x.id === n.id)) continue;
    data.notes.push({ id: String(n.id || newId()), at: Number(n.at) || Date.now(), text: n.text, ref: String(n.ref || '') });
    added++;
  }
  return added;
}

const cache = new Map();
/** Chapitres d'un livre : tableau de tableaux de versets. */
export function loadBook(bible, id) {
  const path = `data/${bible === 'segond' ? 'segond' : 'bible'}/${id}.json`;
  if (!cache.has(path)) {
    const p = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`${path} : ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path);
}

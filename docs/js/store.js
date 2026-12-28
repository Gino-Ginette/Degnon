// Messages et réglages, gardés uniquement sur l'appareil.
const KEY = 'degnon.v1';
const DEFAULTS = { entries: [], settings: { rate: 1, reader: 'f', words: 'non', voice: '', style: 'douce', bible: 'segond', psalms: 'hebraique' } };

export let saved = true;

function read() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    // Première version : la numérotation de la messe était imposée par défaut.
    if (d?.settings && !d.settings.bible) delete d.settings.psalms;
    if (d) return { entries: d.entries || [], settings: { ...DEFAULTS.settings, ...d.settings } };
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
  const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, date, raw, heard: false, choice: {} };
  data.entries.push(entry);
  save();
  return entry;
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

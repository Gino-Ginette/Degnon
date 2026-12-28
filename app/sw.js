// Rend l'application et toute la Bible disponibles hors connexion.
// Changer VERSION à chaque mise en ligne.
import { BOOKS } from './js/books.js';

const VERSION = 'degnon-1';
const FILES = ['./', 'styles.css', 'manifest.webmanifest', 'fonts/literata.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'books', 'message', 'references', 'speech', 'store', 'verse-counts'].map((f) => `js/${f}.js`),
  ...BOOKS.map((b) => `data/bible/${b.id}.json`)];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('degnon-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // ignoreSearch : un texte partagé (?text=...) ouvre l'application sans passer par le réseau.
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});

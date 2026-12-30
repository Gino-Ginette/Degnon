// Rend l'application et toute la Bible disponibles hors connexion.
// Changer VERSION à chaque mise en ligne.
const VERSION = 'degnon-9';
const BOOKS = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH TOB JDT EST 1MA 2MA JOB PSA PRO ECC SNG WIS SIR ISA JER LAM BAR EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
const CRAMPON_ONLY = ['TOB', 'JDT', '1MA', '2MA', 'WIS', 'SIR', 'BAR'];
const FILES = ['./', 'styles.css', 'data/cartes.json', 'data/chapelet.json', 'data/litanies.json', 'manifest.webmanifest', 'fonts/literata.woff2',
  'audio/f/index.json', 'audio/m/index.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'books', 'message', 'references', 'speech', 'store', 'verse-counts', 'segond-counts', 'audio', 'views', 'situations', 'chapelet', 'litanies'].map((f) => `js/${f}.js`),
  ...BOOKS.map((id) => `data/bible/${id}.json`),
  ...BOOKS.filter((id) => !CRAMPON_ONLY.includes(id)).map((id) => `data/segond/${id}.json`)];

const fill = () => caches.open(VERSION)
  .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))));

self.addEventListener('install', (e) => e.waitUntil(fill().then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('degnon-') && k !== VERSION && k !== 'degnon-audio-3').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // ignoreSearch : un texte partagé (?text=...) ouvre l'application sans passer par le réseau.
  const cached = caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true }));
  e.respondWith(cached.then((hit) => hit || fetch(e.request)));
  // Une autre application du même domaine peut avoir vidé nos données : on les remet.
  if (e.request.mode === 'navigate') e.waitUntil(cached.then((hit) => hit || fill()).catch(() => {}));
});

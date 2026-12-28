// Voix enregistrées : fichiers par chapitre et minutage de chaque verset.
// À changer, ici et dans sw.js, si des fichiers déjà en ligne sont réenregistrés.
const CACHE = 'degnon-audio-2';
const KEEP = 40; // fichiers gardés en mémoire
const urls = new Map();
const indexes = new Map();

/** Minutages d'une voix ('f' ou 'm'), ou null s'ils sont indisponibles. */
export function loadIndex(voice) {
  if (!indexes.has(voice)) {
    indexes.set(voice, fetch(`audio/${voice}/index.json`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => { indexes.delete(voice); return null; }));
  }
  return indexes.get(voice);
}

/** Extrait d'un chapitre : { path, start, end }, ou null s'il n'est pas enregistré. */
export function clipOf(index, voice, book, chapter, verse) {
  const times = index?.[book]?.[chapter];
  const start = times?.[verse - 1];
  if (start == null || verse >= times.length) return null;
  const end = times.slice(verse).find((t) => t != null);
  return { path: `audio/${voice}/${book}-${chapter}.mp3`, start, end };
}

/** Adresse locale du fichier, gardé sur l'appareil après la première écoute. */
export function fetchAudio(path) {
  if (!urls.has(path)) {
    const p = (async () => {
      const cache = await globalThis.caches?.open(CACHE).catch(() => null);
      let res = await cache?.match(path);
      if (!res) {
        res = await fetch(path);
        if (!res.ok) throw new Error(`${path} : ${res.status}`);
        cache?.put(path, res.clone()).catch(() => {});
      }
      return URL.createObjectURL(await res.blob());
    })();
    p.catch(() => urls.delete(path));
    urls.set(path, p);
    if (urls.size > KEEP) {
      const [old, url] = urls.entries().next().value;
      urls.delete(old);
      url.then(URL.revokeObjectURL, () => {});
    }
  }
  return urls.get(path);
}

// 0,05 s de silence : débloque le son pendant l'appui, avant le chargement.
const SILENCE = (() => {
  const n = 400, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer);
  const put = (at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  put(36, 'data'); v.setUint32(40, n, true);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...b))}`;
})();

export class ClipPlayer {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.run = 0;
    this.path = '';
    this.audio.addEventListener('timeupdate', () => this.#check());
    this.audio.addEventListener('ended', () => { if (this.path) this.passed?.(true); });
    // Appel téléphonique, casque débranché : l'appareil met lui-même en pause.
    this.audio.addEventListener('pause', () => { if (this.path && !this.audio.ended && !this.audio.seeking) this.halted?.(); });
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.path = ''; // le fichier précédent n'est plus chargé
    this.audio.src = SILENCE;
    // Interrompu par le chargement d'un verset, le son est tout de même débloqué.
    this.audio.play().catch((e) => { if (e.name === 'NotAllowedError') this.unlocked = false; });
  }

  /**
   * Joue à partir de `at`. passed() est appelé à la fin de chaque verset : il
   * renvoie le prochain extrait si la lecture continue sans coupure.
   */
  async play(clip, at, rate, passed, halted, failed) {
    const run = ++this.run;
    this.passed = null;
    try {
      if (this.path !== clip.path) {
        this.path = '';
        const url = await fetchAudio(clip.path);
        if (run !== this.run) return;
        this.audio.src = url;
        if (this.audio.readyState < 1) {
          await new Promise((ok, ko) => {
            this.audio.addEventListener('loadedmetadata', ok, { once: true });
            this.audio.addEventListener('error', ko, { once: true });
          });
        }
        if (run !== this.run) return;
      }
      this.clip = clip;
      if (Math.abs(this.audio.currentTime - at) > 0.05) this.audio.currentTime = at;
      this.audio.playbackRate = rate;
      await this.audio.play();
      if (run !== this.run) return;
      this.path = clip.path;
      this.passed = passed;
      this.halted = halted;
    } catch (e) {
      if (run === this.run) { this.path = ''; failed(e); }
    }
  }

  stop() {
    this.run++;
    this.passed = this.halted = null;
    this.audio.pause();
  }

  #check() {
    // Chaque verset se termine par 0,7 s de silence : on peut couper avant la fin.
    if (this.passed && !this.audio.seeking && this.audio.currentTime >= this.clip.end - 0.3) this.passed(false);
  }
}

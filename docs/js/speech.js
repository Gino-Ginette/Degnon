// Lecture à voix haute : extraits enregistrés, ou voix du téléphone à défaut.
import { chunks } from './message.js';
import { ClipPlayer, fetchAudio } from './audio.js';

const synth = globalThis.speechSynthesis;
export const supported = Boolean(synth && globalThis.SpeechSynthesisUtterance);

export function frenchVoices() {
  if (!supported) return [];
  return synth.getVoices().filter((v) => /^fr/i.test(v.lang)).sort((a, b) => quality(b) - quality(a));
}

// Les voix les plus naturelles d'abord, d'après le nom que leur donne l'appareil.
const quality = (v) => (/natural|neural|premium|enhanced|améliorée|siri/i.test(v.name) ? 4 : 0)
  + (/google/i.test(v.name) ? 2 : 0)
  + (/denise|vivienne|eloise|audrey|aur[ée]lie|am[ée]lie|marie|virginie|hortense|julie/i.test(v.name) ? 1 : 0)
  - (/compact|espeak/i.test(v.name) ? 3 : 0);

// gap : silence entre deux versets, en millisecondes.
export const STYLES = {
  douce: { pitch: 0.92, pace: 0.86, gap: 650 },
  naturelle: { pitch: 1, pace: 1, gap: 150 },
  grave: { pitch: 0.75, pace: 0.9, gap: 500 },
};

export class Reader {
  /**
   * on.item(i) : un nouvel élément est lu ; on.state(playing) ;
   * on.end() : tout est lu ; on.problem(message).
   */
  constructor(on) {
    this.on = on;
    this.items = [];
    this.index = 0;
    this.part = 0;
    this.playing = false;
    this.rate = 1;
    this.voiceURI = '';
    this.style = 'douce';
    this.clips = new ClipPlayer();
    this.at = null; // position gardée pendant une pause
    this.run = 0; // Invalide les événements tardifs d'une lecture arrêtée.
  }

  /** items : [{ text, clip }] ; clip est null si le texte n'est pas enregistré. */
  load(items) {
    this.stop();
    this.items = items.map(({ text, clip }) => (clip ? { clip } : { parts: chunks(text) }));
    this.index = 0;
    this.part = 0;
    this.at = null;
    if (this.items[0]?.clip) fetchAudio(this.items[0].clip.path).catch(() => {});
  }

  play(index) {
    if (!this.items.length) return;
    this.clips.unlock();
    if (index !== undefined || this.index >= this.items.length) { this.index = index ?? 0; this.part = 0; this.at = null; }
    // Charge la suite tout de suite : écran verrouillé, ce serait plus incertain.
    for (const path of new Set(this.items.slice(this.index).filter((i) => i.clip).map((i) => i.clip.path).slice(0, 400))) fetchAudio(path).catch(() => {});
    this.playing = true;
    this.on.state(true);
    this.#speak();
  }

  // pause() du navigateur est peu fiable sur Android : on arrête puis on
  // reprend au début de la phrase en cours.
  pause() {
    this.run++;
    this.playing = false;
    if (this.items[this.index]?.clip) this.at = this.clips.audio.currentTime;
    this.clips.stop();
    if (supported) synth.cancel();
    clearTimeout(this.timer);
    this.on.state(false);
  }

  stop() {
    if (this.playing) this.pause();
  }

  move(step) {
    const next = Math.max(0, Math.min(this.items.length - 1, this.index + step));
    if (this.playing) this.play(next);
    else { this.index = next; this.part = 0; this.at = null; this.on.item(next); }
  }

  setRate(rate) {
    this.rate = rate;
    this.clips.audio.playbackRate = rate;
    if (this.playing && !this.items[this.index].clip) this.#speak();
  }

  /** Fait entendre un court extrait enregistré. */
  previewClip(clip) {
    this.stop();
    this.clips.unlock();
    const end = () => { this.clips.stop(); };
    this.clips.play(clip, clip.start, this.rate, end, end, () => this.#offline());
  }

  #offline() {
    this.on.problem("Ce passage n'est pas encore sur votre téléphone : connectez-vous à Internet pour la première écoute.");
  }

  #playClip(run) {
    const { clip } = this.items[this.index];
    const inside = this.at != null && this.at >= clip.start && this.at < clip.end - 0.3;
    const at = inside ? this.at : clip.start;
    this.at = null;
    const passed = (ended) => {
      if (run !== this.run) return;
      const now = this.items[this.index].clip;
      const next = this.items[this.index + 1]?.clip;
      if (!ended && next && next.path === now.path && next.start === now.end) {
        // Versets qui se suivent : le son continue sans coupure.
        this.index++;
        this.clips.clip = next;
        this.on.item(this.index);
        return;
      }
      this.index++;
      this.part = 0;
      this.#speak();
    };
    this.clips.play(clip, at, this.rate, passed,
      () => { if (run === this.run) this.pause(); },
      (e) => {
        if (run !== this.run) return;
        this.pause();
        if (e?.name === 'NotAllowedError') this.on.problem('Touchez de nouveau « Écouter » pour autoriser le son.');
        else this.#offline();
      });
  }

  /** Fait entendre une phrase avec les réglages actuels. */
  preview(text) {
    this.stop();
    if (!supported) return;
    synth.cancel();
    this.utterance = this.#utterance(text);
    this.utterance.onerror = (e) => {
      if (!/interrupted|canceled/.test(e.error)) this.on.problem("Cette voix n'a pas pu être lue. Essayez-en une autre.");
    };
    synth.speak(this.utterance);
  }

  #utterance(text) {
    const u = new SpeechSynthesisUtterance(text);
    const voices = frenchVoices();
    const voice = voices.find((v) => v.voiceURI === this.voiceURI) || voices[0];
    const { pitch, pace } = STYLES[this.style] || STYLES.douce;
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'fr-FR';
    u.rate = this.rate * pace;
    u.pitch = pitch;
    return u;
  }

  #speak() {
    const run = ++this.run;
    clearTimeout(this.timer);
    if (supported) synth.cancel();
    const skip = (i) => !i.clip && (!supported || this.part >= i.parts.length);
    while (this.index < this.items.length && skip(this.items[this.index])) { this.index++; this.part = 0; }
    if (this.index >= this.items.length) {
      this.playing = false;
      this.on.state(false);
      this.clips.stop();
      this.on.end();
      return;
    }
    if (this.part === 0) this.on.item(this.index);
    if (this.items[this.index].clip) { this.#playClip(run); return; }
    this.clips.stop();

    const u = this.#utterance(this.items[this.index].parts[this.part]);
    u.onstart = () => { if (run === this.run) clearTimeout(this.timer); };
    u.onend = () => {
      if (run !== this.run) return;
      this.part++;
      clearTimeout(this.timer);
      const done = this.part >= this.items[this.index].parts.length;
      this.timer = setTimeout(() => { if (run === this.run) this.#speak(); }, done ? (STYLES[this.style] || STYLES.douce).gap : 0);
    };
    u.onerror = (e) => {
      if (run !== this.run) return;
      this.pause();
      this.on.problem(e.error === 'not-allowed'
        ? 'Touchez de nouveau « Écouter » pour autoriser le son.'
        : "La voix du téléphone n'a pas pu lire ce texte. Vérifiez qu'une voix française est installée.");
    };
    this.utterance = u; // Sans cette référence, Chrome peut perdre onend.
    this.timer = setTimeout(() => {
      if (run === this.run) this.on.problem("La voix tarde à démarrer. Vérifiez le volume et qu'une voix française est installée.");
    }, 7000);
    synth.speak(u);
  }
}

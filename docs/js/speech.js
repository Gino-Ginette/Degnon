// Lecture à voix haute avec la voix du téléphone.
import { chunks } from './message.js';

const synth = globalThis.speechSynthesis;
export const supported = Boolean(synth && globalThis.SpeechSynthesisUtterance);

export function frenchVoices() {
  if (!supported) return [];
  return synth.getVoices().filter((v) => /^fr/i.test(v.lang));
}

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
    this.run = 0; // Invalide les événements tardifs d'une lecture arrêtée.
  }

  load(items) {
    this.stop();
    this.items = items.map((text) => chunks(text));
    this.index = 0;
    this.part = 0;
  }

  play(index) {
    if (!supported || !this.items.length) return;
    if (index !== undefined) { this.index = index; this.part = 0; }
    if (this.index >= this.items.length) { this.index = 0; this.part = 0; }
    this.playing = true;
    this.on.state(true);
    this.#speak();
  }

  // pause() du navigateur est peu fiable sur Android : on arrête puis on
  // reprend au début de la phrase en cours.
  pause() {
    this.run++;
    this.playing = false;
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
    else { this.index = next; this.part = 0; this.on.item(next); }
  }

  restartSentence() {
    if (this.playing) this.#speak();
  }

  #speak() {
    const run = ++this.run;
    clearTimeout(this.timer);
    synth.cancel();
    while (this.index < this.items.length && this.part >= this.items[this.index].length) { this.index++; this.part = 0; }
    if (this.index >= this.items.length) {
      this.playing = false;
      this.on.state(false);
      this.on.end();
      return;
    }
    if (this.part === 0) this.on.item(this.index);

    const u = new SpeechSynthesisUtterance(this.items[this.index][this.part]);
    const voice = frenchVoices().find((v) => v.voiceURI === this.voiceURI) || frenchVoices()[0];
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'fr-FR';
    u.rate = this.rate;
    u.onstart = () => { if (run === this.run) clearTimeout(this.timer); };
    u.onend = () => {
      if (run !== this.run) return;
      this.part++;
      this.#speak();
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

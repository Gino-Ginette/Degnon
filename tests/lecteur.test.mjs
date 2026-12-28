import test from 'node:test';
import assert from 'node:assert/strict';

// Un lecteur audio minimal, qui refuse play() comme le fait un navigateur.
class FakeAudio extends EventTarget {
  src = ''; currentTime = 0; readyState = 1; seeking = false; refuse = null;
  async play() { if (this.refuse) { const e = new Error(); e.name = this.refuse; throw e; } }
  pause() {}
}
globalThis.Audio = FakeAudio;
globalThis.fetch = async () => ({ ok: true, clone: () => ({}), blob: async () => new Blob(['x']) });
const { ClipPlayer } = await import('../docs/js/audio.js');
const clip = { path: 'a.mp3', start: 1, end: 5 };
const play = (c) => c.play(clip, 1, 1, () => {}, () => {}, (e) => { throw e; });

test('le silence de déblocage ne remplace jamais un enregistrement', async () => {
  for (const reason of ['AbortError', 'NotAllowedError']) {
    const c = new ClipPlayer();
    c.audio.refuse = reason;
    c.unlock();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r));
    c.audio.refuse = null;
    await play(c);
    const src = c.audio.src;
    assert.match(src, /^blob:/);
    c.stop();
    c.unlock();
    await play(c);
    assert.equal(c.audio.src, src, reason);
  }
});

"""Enregistre des livres de la Bible Louis Segond avec les deux voix de l'application.

Usage : python build-audio.py DOSSIER_DU_MODELE DOSSIER_DE_TRAVAIL LIVRE [LIVRE...]
        python build-audio.py DOSSIER_DU_MODELE DOSSIER_DE_TRAVAIL --index

Modèle : vits-piper-fr_FR-upmc-medium (github.com/k2-fsa/sherpa-onnx, tts-models).
Nécessite : pip install 'sherpa-onnx<2' numpy, et ffmpeg.
Reprend là où il s'est arrêté. --index rassemble les minutages dans docs/audio.
"""
import json, os, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / 'docs'
VOICES = {'f': 0, 'm': 1}  # Jessica, Pierre
SPEED = 0.83
GAP = 0.7  # silence après chaque verset, en secondes
RATE = 22050
GOSPELS = {'MAT': 'Matthieu', 'MRK': 'Marc', 'LUK': 'Luc', 'JHN': 'Jean'}

ACUTE = re.compile(r'\bE(?=t[eéaoh]|g[ylr]|l(?:i|e[vé]|é|è|o)|sa[ïi]|c[rho]|p[hreo]|d[eo]|z[ée]|v[ae]|mu\b|no|be)')


def speakable(t):
    """L'édition de 1910 omet les accents sur les capitales et les ligatures."""
    t = re.sub(r'\bEtes\b', 'Êtes', t)
    t = ACUTE.sub('É', t)
    t = re.sub(r'\bO (?=[^\W\d_])', 'Ô ', t)
    t = re.sub(r'\bA (?=[a-zà-ÿ])', 'À ', t)
    t = re.sub(r'(?<=[cvbn])oe(?=u)|\boe(?=[ui])', 'œ', t)
    return re.sub(r'\bsoeur', 'sœur', t).replace(' -', ' ').strip()


_tts = None


def synth(model, text, voice):
    global _tts
    import numpy as np
    if _tts is None:
        import sherpa_onnx as s
        d = f'{model}/'
        _tts = s.OfflineTts(s.OfflineTtsConfig(model=s.OfflineTtsModelConfig(
            vits=s.OfflineTtsVitsModelConfig(model=f'{d}fr_FR-upmc-medium.onnx', tokens=f'{d}tokens.txt',
                                             data_dir=f'{d}espeak-ng-data', noise_scale=.6, noise_scale_w=.7),
            num_threads=1)))
    a = _tts.generate(text, sid=VOICES[voice], speed=SPEED)
    if a.sample_rate != RATE or not len(a.samples):
        raise RuntimeError(f'Échec : {text[:60]}')
    return np.array(a.samples, dtype='float32')


def record(job):
    model, work, voice, name, texts = job
    import numpy as np
    mp3 = DOCS / 'audio' / voice / f'{name}.mp3'
    timing = Path(work) / f'{voice}-{name}.json'
    if mp3.exists() and timing.exists():
        return name
    parts, starts, at = [], [], 0
    for t in texts:
        if not t:
            starts.append(None)
            continue
        x = synth(model, speakable(t), voice)
        x = np.concatenate([x, np.zeros(int(RATE * GAP), 'float32')])
        starts.append(round(at / RATE, 2))
        parts.append(x)
        at += len(x)
    x = np.concatenate(parts)
    speech = x[np.abs(x) > .01]
    x *= min(.12 / float(np.sqrt((speech ** 2).mean())), .95 / float(np.abs(x).max()))
    mp3.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                    '-c:a', 'libmp3lame', '-b:a', '32k', str(mp3)], input=x.tobytes(), check=True)
    timing.write_text(json.dumps(starts + [round(at / RATE, 2)]))
    return name


def main():
    model, work, *books = sys.argv[1:]
    Path(work).mkdir(parents=True, exist_ok=True)
    if books == ['--index']:
        for voice in VOICES:
            index = {}
            for f in sorted(Path(work).glob(f'{voice}-*.json')):
                book, _, chapter = f.stem[2:].partition('-')
                index.setdefault(book, {})[int(chapter)] = json.loads(f.read_text())
            lines = ',\n'.join(f'{json.dumps(b)}:{json.dumps(c, separators=(",", ":"))}' for b, c in index.items())
            (DOCS / 'audio' / voice / 'index.json').write_text('{' + lines + '}\n')
            print(voice, {b: len(c) for b, c in index.items()})
        return
    jobs = []
    for book in books:
        chapters = json.loads((DOCS / 'data' / 'segond' / f'{book}.json').read_text())
        for voice in VOICES:
            title = 'Psaume {}.' if book == 'PSA' else f'Évangile selon saint {GOSPELS[book]}, chapitre {{}}.'
            jobs.append((model, work, voice, f'{book}T-0', [title.format(i + 1) for i in range(len(chapters))]))
        for i, verses in enumerate(chapters):
            jobs += [(model, work, voice, f'{book}-{i + 1}', verses) for voice in VOICES]
    with ProcessPoolExecutor(4) as pool:
        for n, name in enumerate(pool.map(record, jobs), 1):
            if n % 20 == 0:
                print(n, '/', len(jobs), name, flush=True)


if __name__ == '__main__':
    main()

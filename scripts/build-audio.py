"""Enregistre des livres de la Bible Louis Segond avec les deux voix de l'application.

Usage : python build-audio.py DOSSIER_DU_MODELE DOSSIER_DE_TRAVAIL LIVRE [LIVRE:1,2...]
        (LIVRE:1,2 : ces chapitres seulement ; LIVRE!1,2 : les réenregistrer)
        LIVRE peut être CARTE ou SITU : les explications du jeu de cartes,
        PRIE, DUO ou MYST : le chapelet (à une voix, à deux voix, les mystères),
        LITA ou LIDUO : les litanies (à une voix, à deux voix).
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
TITLES = {
    'PSA': 'Psaume {}.',
    'DEU': 'Deutéronome, chapitre {}.', 'JOS': 'Livre de Josué, chapitre {}.', 'PRO': 'Livre des Proverbes, chapitre {}.',
    'ISA': 'Livre d’Isaïe, chapitre {}.', 'JER': 'Livre de Jérémie, chapitre {}.', 'LAM': 'Livre des Lamentations, chapitre {}.',
    'HAB': 'Livre d’Habacuc, chapitre {}.',
    'MAT': 'Évangile selon saint Matthieu, chapitre {}.', 'MRK': 'Évangile selon saint Marc, chapitre {}.',
    'LUK': 'Évangile selon saint Luc, chapitre {}.', 'JHN': 'Évangile selon saint Jean, chapitre {}.',
    'ACT': 'Actes des Apôtres, chapitre {}.', 'ROM': 'Lettre de saint Paul aux Romains, chapitre {}.',
    '1CO': 'Première lettre de saint Paul aux Corinthiens, chapitre {}.',
    '2CO': 'Deuxième lettre de saint Paul aux Corinthiens, chapitre {}.',
    'GAL': 'Lettre de saint Paul aux Galates, chapitre {}.', 'EPH': 'Lettre de saint Paul aux Éphésiens, chapitre {}.',
    'PHP': 'Lettre de saint Paul aux Philippiens, chapitre {}.', 'COL': 'Lettre de saint Paul aux Colossiens, chapitre {}.',
    '1TH': 'Première lettre de saint Paul aux Thessaloniciens, chapitre {}.',
    '2TH': 'Deuxième lettre de saint Paul aux Thessaloniciens, chapitre {}.',
    '1TI': 'Première lettre de saint Paul à Timothée, chapitre {}.',
    '2TI': 'Deuxième lettre de saint Paul à Timothée, chapitre {}.',
    'TIT': 'Lettre de saint Paul à Tite, chapitre {}.', 'PHM': 'Lettre de saint Paul à Philémon.',
    'HEB': 'Lettre aux Hébreux, chapitre {}.', 'JAS': 'Lettre de saint Jacques, chapitre {}.',
    '1PE': 'Première lettre de saint Pierre, chapitre {}.', '2PE': 'Deuxième lettre de saint Pierre, chapitre {}.',
    '1JN': 'Première lettre de saint Jean, chapitre {}.', '2JN': 'Deuxième lettre de saint Jean.',
    '3JN': 'Troisième lettre de saint Jean.', 'JUD': 'Lettre de saint Jude.', 'REV': 'Apocalypse, chapitre {}.',
}

ACUTE = re.compile(r'\bE(?=t[eéaoh]|ti|ra|n[ée]e|sa[üu]|g[ylr]|l(?:i|e[vé]|é|è|o|y|am)|sa[ïi]|c[rho]|p[ahreo]|cl|d[eo]|z[ée]|v[aeio]|mu\b|no|be)')


def speakable(t):
    """L'édition de 1910 omet les accents sur les capitales et les ligatures."""
    t = re.sub(r'-\s*Pause\.', '', t)  # indication musicale, à ne pas prononcer
    t = re.sub(r'\bEtes\b', 'Êtes', t)
    t = ACUTE.sub('É', t)
    t = re.sub(r'\bO (?=[^\W\d_])', 'Ô ', t)
    t = re.sub(r'\bA (?=[^\W\d_])', 'À ', t)
    t = re.sub(r'(?<=[cvbnmh])oe(?=u)|\boe(?=[ui])', 'œ', t)
    t = t.replace('Phoebé', 'Phébé')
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
    model, work, voice, name, texts, again = job
    import numpy as np
    mp3 = DOCS / 'audio' / voice / f'{name}.mp3'
    timing = Path(work) / f'{voice}-{name}.json'
    if mp3.exists() and timing.exists() and not again:
        return name
    parts, starts, at = [], [], 0
    for t in texts:
        if not t:
            starts.append(None)
            continue
        # « ~ » : partie dite par l'autre voix.
        x = synth(model, speakable(t.lstrip('~')), {'f': 'm', 'm': 'f'}[voice] if t[0] == '~' else voice)
        x = x * (.12 / float(np.sqrt((x[np.abs(x) > .01] ** 2).mean())))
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
    for arg in books:
        book, sep, only = re.match(r'(\w+)([:!]?)([\d,]*)$', arg).groups()
        only = {int(n) for n in only.split(',') if n}
        if book in ('CARTE', 'SITU'):
            game = json.loads((DOCS / 'data' / 'cartes.json').read_text())
            chapters = ([[c['sens'], c['geste']] for c in game['cartes']] if book == 'CARTE'
                        else [[t] for t in game['situations'].values()])
        elif book in ('LITA', 'LIDUO'):
            # Même découpage que partsOf() dans docs/js/litanies.js.
            other = '~' if book == 'LIDUO' else ''
            chapters = []
            for p in json.loads((DOCS / 'data' / 'litanies.json').read_text())['prieres']:
                parts = []
                for b in p['corps']:
                    if 'texte' in b:
                        parts += b['texte']
                    elif 'appels' in b:
                        parts += [t for a in b['appels'] for t in (f'{a},', f"{other}{b['repons']}.")]
                    else:
                        parts += [(other if i % 2 else '') + t for beads in (b['gros'], b['petits']) for i, t in enumerate(beads)]
                chapters.append(parts)
        elif book in ('PRIE', 'DUO', 'MYST'):
            rosary = json.loads((DOCS / 'data' / 'chapelet.json').read_text())
            rank = ['Premier', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième']
            chapters = ([[f"{rank[i]} mystère {s['nom']}. {m['nom']}.", m['sens'], m['fruit']]
                         for s in rosary['series'] for i, m in enumerate(s['mysteres'])] if book == 'MYST'
                        else [[('~' if book == 'DUO' and i else '') + t
                               for p in rosary['prieres'].values() for i, t in enumerate(p['parties'])]])
        else:
            chapters = json.loads((DOCS / 'data' / 'segond' / f'{book}.json').read_text())
        for voice in VOICES if book in TITLES else ():
            jobs.append((model, work, voice, f'{book}T-0', [TITLES[book].format(i + 1) for i in range(len(chapters))], False))
        for i, verses in enumerate(chapters):
            if not only or i + 1 in only:
                jobs += [(model, work, voice, f'{book}-{i + 1}', verses, sep == '!') for voice in VOICES]
    with ProcessPoolExecutor(4) as pool:
        for n, name in enumerate(pool.map(record, jobs), 1):
            if n % 20 == 0:
                print(n, '/', len(jobs), name, flush=True)


if __name__ == '__main__':
    main()

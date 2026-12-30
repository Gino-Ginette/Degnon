"""Enregistre des livres de la Bible Louis Segond avec les deux voix de l'application.

Usage : python build-audio.py DOSSIER_DU_MODELE DOSSIER_DE_TRAVAIL LIVRE [LIVRE:1,2...]
        (LIVRE:1,2 : ces chapitres seulement ; LIVRE!1,2 : les réenregistrer)
        LIVRE peut être CARTE ou SITU : les explications du jeu de cartes,
        PRIE, DUO ou MYST : le chapelet (à une voix, à deux voix, les mystères),
        LITA ou LIDUO : les litanies (à une voix, à deux voix).
        python build-audio.py DOSSIER_DU_MODELE DOSSIER_DE_TRAVAIL --index

Modèle : sherpa-onnx-supertonic-3-tts-int8-2026-05-11 (github.com/k2-fsa/sherpa-onnx, tts-models).
Nécessite : pip install 'sherpa-onnx<2' numpy, et ffmpeg.
Réécoute : si DEGNON_ASR désigne le dossier de sherpa-onnx-nemo-fast-conformer-ctc-be-de-en-es-fr-hr-it-pl-ru-uk-20k
(même dépôt, asr-models), chaque verset est retranscrit et repris s'il est mal dit. Nécessite alors
pip install espeakng-loader. DEGNON_WHISPER (sherpa-onnx-whisper-small) donne un second avis sur les
versets douteux : les phrases très courtes trompent souvent le premier outil. Les versets restés douteux sont notés dans DOSSIER_DE_TRAVAIL/*.doutes.
Reprend là où il s'est arrêté ; si speakable() a changé, ne refait que les versets concernés. --index rassemble les minutages dans docs/audio.
"""
import json, os, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / 'docs'
VOICES = {'f': 4, 'm': 9}
SPEED = 0.93
STEPS = 8
TAKES = 6  # prises au plus par verset
GOOD = .05  # doute en dessous duquel la prise est gardée
GAP = 0.7  # silence après chaque verset, en secondes
RATE = 44100
MP3_RATE, FRAME, DELAY = 22050, 576, 1105  # fréquence, échantillons par trame, retard de LAME
TITLES = {
    'PSA': 'Lecture du psaume {}.',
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


# Titres joints au premier verset des psaumes : affichés, mais pas lus. Même expression que dans docs/js/message.js.
PSALM_TITLE = re.compile(r"^(?:(?:Au chef des chantres|Avec (?:instruments à cordes|les flûtes)|Sur (?:la harpe à huit cordes|la guitthith|la flûte|le lis lyrique|les lis(?: lyriques)?|instruments à cordes|alamoth|Meurs pour le fils|Biche de l'aurore|Colombe des térébinthes lointains)|Cantique des degrés(?=, Je)|(?:Psaume|Cantique|Hymne|Complainte|Prière)(?:(?: |, )(?:de |des |d'|pour )[^,.!?:]*(?:, (?:l'Ezrachite|homme de Dieu|pour enseigner|lorsqu'il est abattu[^.]*))?)?|Louange|Chant d'amour|De (?:David|Salomon)|D'Asaph|Du serviteur de l'Eternel, de David[^.!?:]*|Des fils de Koré|D'après Jeduthun|A Jeduthun, Psaume de David|Ne détruis pas|Pour (?:souvenir|chanter sur la flûte)|Chantée à l'Eternel[^.!?:]*|A l'occasion du rapport[^?!.]*|A l'occasion d[^.!?:]*|Lorsque les Ziphiens[^?]*\?|Lorsqu(?:e |')[^.!?:]*)(?:[.,] ?| ))+(?:Il dit: )?")

# Orthographes destinées à la voix seule, retenues après réécoute : le texte affiché ne change pas.
RESPELL = {
    'amen': 'amène', 'fils': 'fiss', 'fille': 'fiye', 'filles': 'fiye', 'parfum': 'parfun', 'parfums': 'parfun',
    'roseau': 'rozeau', 'roseaux': 'rozeau', 'faucille': 'fauciye', 'race': 'rasse', 'races': 'rasses',
    'confus': 'confu', 'ours': 'ourse', 'aiguë': 'aigu', 'aiguës': 'aigu', 'contiguë': 'contigu',
    'eue': 'u', 'eues': 'u', 'eusse': 'usse', 'eusses': 'usses', 'eurent': 'ure', 'louez': 'louer', 'louent': 'lou',
    'ardent': 'ardant', 'ardents': 'ardants', 'serpent': 'serpant', 'serpents': 'serpants',
    'denier': 'denié', 'deniers': 'denié', 'centenier': 'centenié', 'centeniers': 'centenié', 'nier': 'ni-er',
    'pied': 'pié', 'pieds': 'pié', 'marchepied': 'marchepié', 'rédempteur': 'rédammteur',
    'jeûne': 'jeune', 'jeûnes': 'jeune', 'jeûné': 'jeu-né', 'jeûneront': 'jeune-ront',
    'chancellent': 'chancèle', 'fuient': 'fuie', 'moelles': 'moiles', 'chœur': 'cœur', 'chœurs': 'cœurs',
    'rasoir': 'razoir', 'oiseleur': 'oizeleur', 'déshonnête': 'dézonnête', 'déshonnêtes': 'dézonnêtes',
    'eucharistie': 'eukharistie', 'eucharistique': 'eucaristique',
    # Noms propres, dont ceux où « ch » se dit « k ».
    'achaz': 'akaz', 'achazia': 'akazia', 'achab': 'akab', 'achaïe': 'akaille', 'achaïcus': 'akaïcus', 'achim': 'akim',
    'archélaüs': 'arkélaüs', 'barachie': 'barakie', 'cenchrées': 'cencrées', 'chaldéens': 'kaldéens', 'chanaan': 'kanaan',
    'charran': 'karan', 'chorazin': 'korazin', 'eutychus': 'eutikusse', 'ézéchias': 'ézékias', 'ézéchiel': 'ézékiel',
    'jéchonias': 'jékonias', 'jéricho': 'jériko', 'malchus': 'malkusse', 'melchi': 'melki', 'melchisédek': 'melkisédek',
    'nachor': 'nakor', 'stachys': 'stakisse', 'sychar': 'sikar', 'syntyche': 'sintique', 'tychique': 'tikique',
    'zacharie': 'zakarie', 'bethsaïda': 'betsaïda', 'capernaüm': 'caperna-ome', 'génésareth': 'génézarette',
    'gethsémané': 'guètsémané', 'joatham': 'joatame', 'marthe': 'marte', 'matthias': 'matias', 'sanhédrin': 'sanédrin',
    'sion': 'syon', 'thessaloniciens': 'tessaloniciens', 'thyatire': 'tiatire',
}
# Verbes en « -ent » que la voix lisait « -ant » : ils vinrent, ceux qui aiment…
RESPELL.update((v, v[:-2]) for v in """vinrent devinrent survinrent convinrent ressouvinrent tinrent obtinrent retinrent
    aiment saluent ressemblent calomnient rassasient glorifient invoquent craignent marient jugent épient égarent dorment enivrent
    mendient conservent condamnent dominent éteignent fendirent dérobent sortent entendent trouvent regardent publient
    tendent tremblent adorent célèbrent crient descendent ouvrent renient injurient peinent multiplient""".split())
RESPELLED = re.compile(r'\b(' + '|'.join(sorted(RESPELL, key=len, reverse=True)) + r')\b(?!-)', re.I)

UNITS = ('zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize '
         'dix-sept dix-huit dix-neuf').split()


def number(n):
    """Le nombre en lettres, jusqu'à 199 : la voix lit mal les chiffres."""
    if n >= 100:
        return 'cent' + (f' {number(n - 100)}' if n > 100 else '')
    if n < 20:
        return UNITS[n]
    if n >= 80:
        return 'quatre-vingt' + (f'-{number(n - 80)}' if n > 80 else 's')
    ten = 60 if n >= 60 else n // 10 * 10
    word, rest = {20: 'vingt', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante'}[ten], n - ten
    return word + (f' et {number(rest)}' if rest in (1, 11) else f'-{number(rest)}' if rest else '')


def speakable(t):
    """L'édition de 1910 omet les accents sur les capitales et les ligatures."""
    t = re.sub(r'-\s*Pause\.', '', t)  # indication musicale, à ne pas prononcer
    t = re.sub(r'\bEtes\b', 'Êtes', t)
    t = ACUTE.sub('É', t)
    t = re.sub(r'\bO (?=[^\W\d_])', 'Ô ', t)
    t = re.sub(r'\bA (?=[^\W\d_])', 'À ', t)
    t = re.sub(r'(?<=[cvbnmh])oe(?=u)|\boe(?=[ui])', 'œ', t)
    t = t.replace('Phoebé', 'Phébé')
    t = re.sub(r'\b(\w{2,})gea\b', r'\1ja', t)  # il interrogea
    t = re.sub(r'(?<=[^\W\dao])î(?=n?t\b)', 'i', t)  # qu'il accomplît, qu'il vînt
    t = re.sub(r'([îû])mes\b', lambda m: {'î': 'i', 'û': 'u'}[m[1]] + 'me', t)
    t = re.sub(r'\b([Pp]|[Ss]ou|[Ff]ourm)ill(?=[aeiouéè])', r'\1' + 'iy', t).replace('ouiy', 'ouy')
    t = RESPELLED.sub(lambda m: RESPELL[m[1].lower()].capitalize() if m[1][0].isupper() else RESPELL[m[1].lower()], t)
    return re.sub(r'\bsoeur', 'sœur', t).replace(' -', ' ').strip()


_tts = _asr = _whisper = _espeak = None


def synth(model, text, voice):
    global _tts
    import numpy as np
    import sherpa_onnx as s
    if _tts is None:
        d = f'{model}/'
        _tts = s.OfflineTts(s.OfflineTtsConfig(model=s.OfflineTtsModelConfig(
            supertonic=s.OfflineTtsSupertonicModelConfig(
                duration_predictor=f'{d}duration_predictor.int8.onnx', text_encoder=f'{d}text_encoder.int8.onnx',
                vector_estimator=f'{d}vector_estimator.int8.onnx', vocoder=f'{d}vocoder.int8.onnx',
                tts_json=f'{d}tts.json', unicode_indexer=f'{d}unicode_indexer.bin', voice_style=f'{d}voice.bin'),
            num_threads=1)))
    c = s.GenerationConfig()
    c.sid, c.speed, c.num_steps, c.extra = VOICES[voice], SPEED, STEPS, {'lang': 'fr'}
    a = _tts.generate(text, c)
    if a.sample_rate != RATE or not len(a.samples):
        raise RuntimeError(f'Échec : {text[:60]}')
    return np.array(a.samples, dtype='float32')


def sounds(text):
    """Les sons d'un texte, pour que deux orthographes du même son soient égales."""
    global _espeak
    import ctypes
    if _espeak is None:
        import espeakng_loader
        _espeak = ctypes.CDLL(espeakng_loader.get_library_path())
        _espeak.espeak_Initialize(2, 0, str(Path(espeakng_loader.get_data_path()).parent).encode(), 0)
        _espeak.espeak_SetVoiceByName(b'fr')
        _espeak.espeak_TextToPhonemes.restype = ctypes.c_char_p
    # Mot à mot, sans ponctuation : les liaisons dépendraient sinon de la transcription.
    text = re.sub(r'\b([Ff])ils\b', r'\1iss', text)
    out = ''
    for word in re.findall(r"\w+", text.lower()):
        p = ctypes.pointer(ctypes.c_char_p(word.encode()))
        while p.contents.value:
            out += _espeak.espeak_TextToPhonemes(ctypes.cast(p, ctypes.POINTER(ctypes.c_void_p)), 1, 2).decode()
    return re.sub(r'[^\w̃]|[ˈˌː_]', '', out).replace('ɔ', 'o').replace('ɛ', 'e').replace('ə', '').replace('ɑ', 'a')


def missed(recognizer, x, text):
    """Part des sons du texte qu'une reconnaissance vocale n'a pas retrouvés."""
    import numpy as np
    s = recognizer.create_stream()
    s.accept_waveform(RATE, np.concatenate([np.zeros(RATE // 4, 'float32'), x, np.zeros(RATE // 3, 'float32')]))
    recognizer.decode_stream(s)
    want, got = sounds(text), sounds(s.result.text)
    row = list(range(len(got) + 1))
    for i, a in enumerate(want, 1):
        diagonal, row[0] = row[0], i
        for j, b in enumerate(got, 1):
            diagonal, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, diagonal + (a != b))
    return row[-1] / max(1, len(want))


def doubt(x, text, written):
    """Part des sons mal reconnus, d'après l'orthographe normale ou celle destinée à la voix."""
    global _asr, _whisper
    import sherpa_onnx as s
    if _asr is None:
        d = os.environ['DEGNON_ASR']
        _asr = s.OfflineRecognizer.from_nemo_ctc(model=f'{d}/model.onnx', tokens=f'{d}/tokens.txt', num_threads=1)
    first = min(missed(_asr, x, t) for t in {text, written})
    # Whisper devine les mots attendus et s'arrête à 30 secondes : seulement en second avis.
    if first <= GOOD or 'DEGNON_WHISPER' not in os.environ or len(x) > 25 * RATE:
        return first
    if _whisper is None:
        d = os.environ['DEGNON_WHISPER']
        _whisper = s.OfflineRecognizer.from_whisper(encoder=f'{d}/small-encoder.int8.onnx', decoder=f'{d}/small-decoder.int8.onnx',
                                                    tokens=f'{d}/small-tokens.txt', language='fr', num_threads=1)
    return min(first, *(missed(_whisper, x, t) for t in {text, written}))


def say(model, written, voice):
    """La meilleure prise : on s'arrête à la première bien comprise. Renvoie aussi son doute."""
    import numpy as np
    text, best = speakable(written), None
    for _ in range(TAKES):
        x = synth(model, text, voice)
        x = x * (.12 / float(np.sqrt((x[np.abs(x) > .01] ** 2).mean())))
        if 'DEGNON_ASR' not in os.environ:
            return x, 0
        d = doubt(x, text, written)
        if best is None or d < best[1]:
            best = x, d
        if d <= GOOD:
            break
    return best


def encode(x, *options):
    return subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-ar', str(MP3_RATE),
                           '-c:a', 'libmp3lame', '-b:a', '32k', *options, '-f', 'mp3', '-'],
                          input=x.astype('float32').tobytes(), check=True, capture_output=True).stdout


def frames(data):
    """Les trames d'un mp3 mono à 22050 Hz, et ce qui les précède."""
    at = start = 10 + int.from_bytes(bytes(data[6:10]), 'big') if data[:3] == b'ID3' else 0
    out = []
    while at + 4 <= len(data):
        rate = data[at + 2] >> 4
        if data[at:at + 2] != b'\xff\xf3' or data[at + 2] >> 2 & 3 or not 0 < rate < 9:
            raise ValueError(f'Trame inattendue à {at}')
        size = 72 * rate * 8000 // MP3_RATE + (data[at + 2] >> 1 & 1)
        out.append(data[at:at + size])
        at += size
    return data[:start], out


def splice(data, starts, new):
    """Remplace des versets sans recompresser les autres. starts : minutages ; new : {verset: son}. Renvoie le mp3 et ses minutages."""
    import numpy as np
    head, (info, *old) = frames(data)
    half = int(RATE * GAP / 2)  # on coupe au milieu des silences
    spoken = [i for i, t in enumerate(starts[:-1]) if t is not None]
    cut = {i: round(((starts[i] - GAP / 2) * MP3_RATE + DELAY) / FRAME) if i != spoken[0] else 0 for i in spoken}
    ends = {i: cut[j] for i, j in zip(spoken, spoken[1:])} | {spoken[-1]: len(old)}
    out, times, previous = [], [None] * (len(starts) - 1), True
    for i in spoken:
        if i in new:
            times[i] = round((len(out) * FRAME) / MP3_RATE + GAP / 2, 2)
            out += frames(encode(np.concatenate([np.zeros(half), new[i], np.zeros(half)]), '-write_xing', '0', '-id3v2_version', '0'))[1]
            previous = False
            continue
        times[i] = round(starts[i] + (len(out) - cut[i]) * FRAME / MP3_RATE, 2)
        piece = old[cut[i]:ends[i]]
        if not previous:
            # Une trame peut puiser dans les précédentes : les premières, déjà silencieuses, ne servent plus que de réserve.
            piece[:4] = [f[:4] + bytes(9) + f[13:] for f in piece[:4]]
        out += piece
        previous = True
    # En-tête : nombre de trames et taille en octets.
    size = len(info) + sum(map(len, out))
    tag = info.index(b'Info')
    info = info[:tag + 8] + len(out).to_bytes(4, 'big') + size.to_bytes(4, 'big') + info[tag + 16:]
    return head + info + b''.join(out), times + [round(len(out) * FRAME / MP3_RATE, 2)]


def level(x):
    import numpy as np
    return x * min(.12 / float(np.sqrt((x[np.abs(x) > .01] ** 2).mean())), .95 / float(np.abs(x).max()))


def record(job):
    """Enregistre un chapitre ; s'il existe déjà, ne refait que les versets dont la lecture a changé."""
    model, work, voice, name, texts, again = job
    import numpy as np
    mp3 = DOCS / 'audio' / voice / f'{name}.mp3'
    timing = Path(work) / f'{voice}-{name}.json'
    said = Path(work) / f'{voice}-{name}.textes'
    now = [speakable(t.lstrip('~')) if t else None for t in texts]
    known = mp3.exists() and timing.exists() and not again
    before = json.loads(said.read_text()) if known and said.exists() else now if known else [None] * len(now)
    todo = [i for i, t in enumerate(now) if t and t != before[i]]
    if not todo:
        return name
    takes, doubts = {}, []
    for i in todo:
        # « ~ » : partie dite par l'autre voix.
        other = texts[i][0] == '~'
        x, d = say(model, texts[i].lstrip('~'), {'f': 'm', 'm': 'f'}[voice] if other else voice)
        takes[i] = level(x)
        if d > .15:
            doubts.append(f'{d:.2f} {i + 1} {now[i]}')
    if known:
        data, times = splice(mp3.read_bytes(), json.loads(timing.read_text()), takes)
    else:
        times, parts, at = [], [], 0
        for i in range(len(texts)):
            times.append(round(at / RATE, 2) if i in takes else None)
            if i in takes:
                parts += [takes[i], np.zeros(int(RATE * GAP))]
                at += len(takes[i]) + int(RATE * GAP)
        data = encode(np.concatenate(parts))
        times.append(round(at / RATE, 2))
    mp3.parent.mkdir(parents=True, exist_ok=True)
    timing.unlink(missing_ok=True)  # en cas d'arrêt entre les deux écritures, tout le chapitre est refait
    mp3.write_bytes(data)
    timing.with_suffix('.doutes').write_text(''.join(f'{d}\n' for d in doubts))
    said.write_text(json.dumps(now, ensure_ascii=False))
    timing.write_text(json.dumps(times))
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
        if book == 'PSA':
            for verses in chapters:
                first = next(i for i, v in enumerate(verses) if v)
                verses[first] = PSALM_TITLE.sub('', verses[first])
        for voice in VOICES if book in TITLES else ():
            jobs.append((model, work, voice, f'{book}T-0', [TITLES[book].format(number(i + 1)) for i in range(len(chapters))], False))
        for i, verses in enumerate(chapters):
            if not only or i + 1 in only:
                jobs += [(model, work, voice, f'{book}-{i + 1}', verses, sep == '!') for voice in VOICES]
    with ProcessPoolExecutor(4) as pool:
        for n, name in enumerate(pool.map(record, jobs), 1):
            if n % 20 == 0:
                print(n, '/', len(jobs), name, flush=True)


if __name__ == '__main__':
    main()

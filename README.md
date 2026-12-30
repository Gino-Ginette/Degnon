# Dêgnon

Application de prière catholique, en français. On colle le message du matin de son
groupe de prière ; elle retrouve les psaumes et les versets et les lit à voix haute.

## Étape 1 (en place)

- Lecture à voix haute avec la voix du téléphone : pause, vitesse, répétition, passage suivant.
- Reconnaissance des références (« Ps 22 ; Jn 3, 16-18 ») dans un message.
- Bible Louis Segond 1910, complétée par Crampon 1923 pour les livres propres au canon catholique.
- Psaumes : numérotation des bibles ou de la messe.
- Deux voix enregistrées au choix, féminine ou masculine, pour les psaumes et le Nouveau Testament ;
  voix du téléphone pour le reste.
- Messages rangés par jour, gardés uniquement sur l'appareil.
- Installable sur le téléphone et utilisable hors connexion une fois mise en ligne (HTTPS).

## Étape 2 (en place)

- « Prier » : un verset selon ce que l'on vit (19 situations, choisies à la main dans
  `docs/js/situations.js`), un guide de prière et un espace pour écrire la sienne.
- « Cartes » : on tire une carte face cachée, elle ouvre un verset expliqué, puis éclairé
  selon la situation (40 cartes, textes dans `docs/data/cartes.json`, sans IA).
- « Chapelet » (dans « Prier ») : mystères du jour, prières et grains à suivre, à une ou
  deux voix (textes dans `docs/data/chapelet.json`).
- « Litanies » : litanies, chapelets de libération et de la Miséricorde, invocations
  (textes et sources dans `docs/data/litanies.json`).
- « Bible » : tous les livres et une recherche par référence ou par mots.
- « Carnet » : versets et prières gardés, avec sauvegarde dans un fichier.

À venir : 3. compagnon de prière (IA) pour expliquer les textes.

## Développement

Aucune dépendance ni compilation : le dossier `docs/` est l'application.

    npm start    # http://localhost:8080
    npm test

## Mise en ligne

Le dossier `docs/` se publie tel quel sur un hébergeur HTTPS (par exemple GitHub Pages,
dossier `/docs`). À chaque mise en ligne, changer `VERSION` dans `docs/sw.js`.

## Sources

- Bible : traduction Crampon, édition de 1923, domaine public, fichier `FreCrampon.json` de
  [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases).
  `npm run build:bible -- FreCrampon.json` régénère `docs/data/bible/`.
  Cette Bible suit la numérotation hébraïque des psaumes. Quelques chapitres comptent un verset
  de moins que les éditions actuelles : l'application le signale.
- Bible : Louis Segond 1910, domaine public, fichier `versions/fr/lsg/lsg.json` de
  [midvash/bible-data](https://github.com/midvash/bible-data), ramené à la numérotation hébraïque
  par `npm run build:segond -- lsg.json`.
- Voix : enregistrements de synthèse dans `docs/audio/`, produits par `scripts/build-audio.py` avec le
  modèle [Supertonic 3](https://github.com/supertone-inc/supertonic) de Supertone (licence OpenRAIL-M). Chaque verset est
  réécouté par une reconnaissance vocale et repris s'il est mal dit. Les corrections de prononciation
  sont dans `speakable()`. Un fichier MP3 par chapitre et,
  dans `index.json`, le début de chaque verset en secondes puis la durée totale.
- Police : Literata, licence dans `docs/fonts/`.

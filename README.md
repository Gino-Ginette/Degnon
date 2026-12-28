# Dêgnon

Application de prière catholique, en français. On colle le message du matin de son
groupe de prière ; elle retrouve les psaumes et les versets et les lit à voix haute.

## Étape 1 (en place)

- Lecture à voix haute avec la voix du téléphone : pause, vitesse, répétition, passage suivant.
- Reconnaissance des références (« Ps 22 ; Jn 3, 16-18 ») dans un message.
- Bible Crampon 1923 intégrée, 73 livres.
- Psaumes : numérotation de la messe ou des bibles.
- Messages rangés par jour, gardés uniquement sur l'appareil.
- Installable sur le téléphone et utilisable hors connexion une fois mise en ligne (HTTPS).

À venir : 2. parcourir la Bible et prier avec elle ; 3. compagnon de prière (IA).

## Développement

Aucune dépendance ni compilation : le dossier `app/` est l'application.

    npm start    # http://localhost:8080
    npm test

À chaque mise en ligne, changer `VERSION` dans `app/sw.js`.

## Sources

- Bible : traduction Crampon, édition de 1923, domaine public, fichier `FreCrampon.json` de
  [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases).
  `npm run build:bible -- FreCrampon.json` régénère `app/data/bible/`.
  Cette Bible suit la numérotation hébraïque des psaumes. Quelques chapitres comptent un verset
  de moins que les éditions actuelles : l'application le signale.
- Police : Literata, licence dans `app/fonts/`.

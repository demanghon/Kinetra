# Plan — Marquage vidéo v2 (100 % local)

Status: needs-triage
Date: 2026-11-30

## 1. Ce que font les vidéos de référence

Observé image par image sur 5 vidéos (2 images/s).

| Vidéo | Vue | Techniques de marquage observées |
| :--- | :--- | :--- |
| KraftyGolf — « The opposite of over the top » | DTL, driver | **Tracé de la tête de club dessiné image par image**, trait épais cyan avec contour sombre et **pointe de flèche sur la position actuelle**. Montée en cyan, descente en **rouge**, la boucle au sommet reste visible. Tracé de référence (swing précédent) laissé en fond pendant qu'un nouveau tracé rouge se dessine. Petite étiquette texte à côté du corps (« Trail shoulder ⬇ / Lead shoulder ⬆ »). |
| Golfslump — « Push DOWN in the downswing » | DTL / 3-4, plusieurs swings | **Chaîne de la jambe surlignée** : anneaux lumineux bleus sur hanche, genou et cheville, capsules blanches entre eux. Grandes légendes centrées en bas. Tracé de balle rouge vertical à la fin. Ralentis et gros plans sur le haut du swing. |
| LBYGOLF — sway ❌ / bon mouvement ⭕ | Face-on, fer | **Squelette stylisé (os blancs) sur les jambes uniquement**. Pastille **✗ rouge / ◯ verte** en haut à droite pendant tout le swing. **Ligne pointillée rouge inclinée** (axe qui part en sway) vs **ligne pointillée verte verticale** (axe stable). Structure : mauvais swing complet → bon swing complet. |
| Fore (Chris Ryan) — utilisation des jambes | Face-on + DTL, gros plans | **Cercles sur les genoux** rouges ou verts, **flèches** rouges vers l'intérieur vs vertes vers l'extérieur. **Ligne pointillée blanche** hanche–genou–cheville. **Arc** autour du genou qui montre la flexion / rotation. **Barre verticale pleine** le long de la jambe avant (« mur ») **rouge ou verte** selon l'état. Gros badges ✓ / ✗. **Recadrage serré** sur la zone concernée (jambes). |
| MC Golf — correction out-to-in | Face-on puis DTL, nuit | Mot **« Bad » rouge / « Good » vert** en haut. **Flèche rouge sur les mains** au sommet (direction de la faute). **Chemin des mains dessiné** en rouge (over the top) puis en **vert** (bon chemin). **Avant-bras et bras peints en couleur pleine** (vert) comme une manche : masque de la partie du corps, pas un simple trait. Gros plans sur les bras. |

### Ce qui revient partout

1. **Mauvais → bon** : la même vidéo montre la faute en rouge puis la correction en vert. Le verdict ✗/✓ reste affiché tout le swing.
2. **Une ou deux marques à la fois**, jamais un tableau de bord.
3. **Les tracés se dessinent avec le mouvement** et portent une **flèche** sur la position actuelle.
4. **La couleur porte le jugement** : la même marque (bras, barre, cercle, ligne) passe du rouge au vert.
5. **On peint la partie du corps** (bras, jambe) au lieu de dessiner une ligne fine.
6. **Gros plan** sur la zone concernée.
7. **Texte très court**, gros, centré.
8. Traits **épais, lumineux, avec contour sombre** pour rester lisibles sur gazon et ciel.

## 2. Écart avec Kinetra aujourd'hui

- `apps/mobile/src/components/onform-marks-svg.tsx` : l'arc du club est une courbe codée en dur ; la partie rouge apparaît d'un bloc à P4. Pas de flèche, pas de progression.
- Les mains sont tracées avec de vraies données, mais d'un seul coup.
- Traits fins (≈1 % de la largeur), sans contour : peu lisibles sur vidéo.
- Pas de verdict ✗/✓, pas de couleur liée à une mesure, pas de cible.
- Jusqu'à 10 marques simultanées, sans lien avec le défaut du coach.
- La pose vient d'un script Python sur le PC (`src/video-sync/benchmark/analyze_swing_mediapipe.py` → JSON lu par `emulator-server.ts`), pas du téléphone.

## 3. Contrainte : 100 % local

Tout tourne sur le téléphone, après la prise de vue, sans réseau :

| Besoin | Brique locale |
| :--- | :--- |
| Points du corps (33) | MediaPipe Pose Landmarker (modèle `full` ou `heavy` embarqué, ~6–30 Mo) via `react-native-fast-tflite`, ou ML Kit Pose (hors ligne) |
| Peindre bras / jambes | MediaPipe Image Segmenter `selfie_multiclass_256x256` (classes peau, vêtements…) croisé avec une capsule autour du segment de pose |
| Lecture des images vidéo | `react-native-vision-camera` (capture 120/240 i/s) + décodage image par image de la vidéo enregistrée |
| Rendu des marques | `@shopify/react-native-skia` (traits lumineux, dégradés, masques, 120 Hz) |
| Tête de club | Vision classique (différence d'images + lignes de Hough autour des poignets) puis, si besoin, petit modèle de points entraîné sur nos images annotées |
| Export vidéo annotée (option) | Rendu Skia image par image + encodeur natif du téléphone |

Pré-requis : dev build Expo (`expo-dev-client`, déjà présent) car ces modules sont natifs ; Expo Go ne suffit plus pour cette partie.

## 4. Plan par phases

### Phase 0 — Pose sur le téléphone
- Analyse **après la prise de vue**, sur la vidéo enregistrée (plus simple et plus précis que le temps réel).
- Lissage temporel (filtre One Euro) pour supprimer les tremblements.
- Sortie au même format que `RealMediaPipeVideoData` pour ne rien casser.
- Vérification : comparaison avec les JSON Python actuels sur les vidéos réelles (écart moyen < 2 % de la hauteur du corps).

### Phase 1 — Nouveau langage visuel (Skia)
- Traits **épais (≈2,5 % de la largeur), lumineux, avec contour sombre** et léger halo.
- Règle de couleur unique : **cyan = référence / montée**, **rouge = faute**, **vert = correct / cible**, blanc = repère neutre.
- **Verdict ✗ / ✓** en grosse pastille, fixe pendant la lecture.
- **Légende courte** en bas (une phrase, issue du coach).
- Maximum **2 marques** affichées en mode coach.

### Phase 2 — Tracés qui se dessinent (style KraftyGolf / MC Golf)
- **Chemin des mains** dessiné jusqu'à l'image courante, **pointe de flèche** à la position actuelle, montée cyan, descente rouge ou verte selon le verdict.
- **Tracé fantôme** : le tracé du swing de référence (meilleur swing ou celui d'avant l'exercice) reste en fond, en cyan transparent.
- **Couloir cible** (over the top) : bande verte entre le plan du shaft à l'adresse et la ligne épaule–balle ; le tracé vire au rouge quand il en sort.
- Repères P posés sur le tracé au passage.

### Phase 3 — Parties du corps qui changent de couleur (style MC Golf / Fore / LBYGOLF)
- **Capsule** épaisse sur le segment (épaule→coude→poignet, hanche→genou→cheville), couleur pilotée par une mesure et sa plage :
  - bras avant tendu P3→P8 (angle coude > 165°) ;
  - flexion du genou arrière gardée jusqu'à P4 ;
  - extension de la jambe avant P6→P7 (« push down ») ;
  - genou avant qui reste dans l'axe (pas d'effondrement vers l'intérieur).
- Version **« manche peinte »** : masque de segmentation limité à la capsule → le bras entier se colore comme dans MC Golf.
- **Anneaux sur les articulations** (hanche, genou, cheville) avec **arc** qui montre l'angle (style Fore).
- **Squelette stylisé des jambes** (style LBYGOLF) pour les défauts de jambes.
- Fondu de couleur ≈100 ms quand la mesure franchit la limite.

### Phase 4 — Repères qui jugent (style LBYGOLF / Fore)
- **Axe pointillé** tête→pied : vert s'il reste vertical, rouge et incliné en cas de sway.
- **Barre « mur »** pleine le long de la jambe avant : rouge si la hanche ne l'atteint pas ou la dépasse, verte sinon.
- **Flèche de direction** sur l'articulation fautive (genou qui rentre, mains qui partent dehors).

### Phase 5 — Mise en scène pilotée par le coach
- Le défaut n°1 du coach choisit **1 à 2 marques** et la **zone de recadrage** (jambes, bras, mains).
- Lecture en trois temps : **vitesse normale → ralenti avec marques → pause sur le P fautif** avec l'écart chiffré.
- Mode **❌ / ⭕** : ton swing fautif, puis ton meilleur swing (ou celui d'après l'exercice) avec les mêmes marques ; ou les deux côte à côte, calés sur les P.
- Après l'exercice : même marques, écart avant/après (« 6 → 3 cm »).

### Phase 6 — Tracé de la tête de club (style KraftyGolf)
- Étape 1 : vision classique sur vidéo 120/240 i/s — zone autour des poignets, différence d'images, ligne de Hough la plus cohérente → shaft → tête.
- Étape 2 si insuffisant : petit modèle de points (2 points : prise, tête) entraîné sur nos propres images annotées, exporté en TFLite.
- **Indice de confiance** par image : en dessous du seuil, pas de tracé (pas de données inventées) ; provenance `TOLERANT_ESTIMATED`.

## 5. Correspondance défaut coach → mise en scène

| `fault_code` | Marques | Recadrage | Cible |
| :--- | :--- | :--- | :--- |
| `FAULT_OVER_THE_TOP_STEEP` | chemin des mains + couloir, flèche sur les mains au sommet | haut du corps | mains dans le couloir P5→P6 |
| `FAULT_INSUFFICIENT_PELVIC_SHIFT` | barre « mur » + axe pointillé | bassin et jambes | hanche avant au mur à P7 |
| Sway (montée) | axe pointillé + squelette des jambes | jambes | axe vertical ± 3° |
| `FAULT_EARLY_EXTENSION` | ligne fessière + capsule colonne | bassin | bassin sur la ligne jusqu'à P7 |
| `FAULT_EARLY_RELEASE_CASTING` | capsule bras avant + angle de lag | bras | lag conservé jusqu'à P6 |
| Bras avant plié | bras avant peint rouge/vert | bras | coude > 165° P3→P8 |
| Jambes (push down / genou) | anneaux + arcs + capsules jambes | jambes | extension jambe avant P6→P7 |
| `FAULT_TEMPO_TRANSITION_RUSH` | barre de rythme sur la timeline | aucun | 3:1 |

## 6. Gouvernance SDD (avant le code)

- `specs/` : nouvelles exigences EARS `REQ-VIDEO-0xx` (tracé progressif, coloration par plage, verdict, recadrage, confiance du tracé de club).
- `schemas/overlay-rule.schema.json` : segment ou repère, mesure, plage cible, P de début et de fin, couleurs, provenance.
- `fixtures/simulation/` : séquences de pose de test avec verdict attendu image par image.
- `GLOSSARY.md` : « marque », « verdict », « couloir », « capsule ».
- ADR : choix de Skia et de MediaPipe sur l'appareil ; zéro voix (ADR-0006) inchangé.

## 7. Ordre conseillé

1. Phase 1 + 2 avec les JSON actuels (rendu et tracé progressif, aucun nouveau modèle).
2. Phase 3 (capsules sans segmentation) + phase 4.
3. Phase 0 (pose sur le téléphone) puis « manche peinte » (segmentation).
4. Phase 5 (mise en scène coach).
5. Phase 6 (tête de club).

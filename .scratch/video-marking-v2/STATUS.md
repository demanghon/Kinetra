# Marquage vidéo v2 — état et reprise

Status: needs-info (vidéos à fournir) · prototype validé partiellement
Dernière mise à jour : 2026-12-01

Ce dossier contient tout ce qu'il faut pour reprendre le chantier « marquage vidéo v2 » dans une
nouvelle session. Rien ici n'est encore dans `apps/mobile/` ni dans `specs/` : c'est un prototype
Python qui sert à valider le rendu voulu avant d'écrire les specs puis le code Skia.

## Fichiers

| Fichier | Rôle |
| :--- | :--- |
| `PLAN.md` | Analyse des 5 vidéos YouTube de référence, écart avec Kinetra, plan en phases 0–6, gouvernance SDD. |
| `CATALOGUE.md` | Tous les points à analyser : statique S1–S16, dynamique D1–D38 par phase, courbes C1–C8, club/balle K1–K7 par palier capteur. |
| `FAUTES.md` | **Tableau défaut → mesures → vue → cible → marquage → clip exemple → état** (40 lignes). Généré, ne pas éditer à la main. |
| `proto/fault_table.py` | Source unique du tableau : écrit `FAUTES.md` et `defauts.html`. |
| `proto/measures.py` | Mesures : cache pose, centre de masse / poids, détection balle, impact (disparition de la balle), rotations 3D, tilts, mains, shaft statique. |
| `proto/render_examples.py` | Clips A–G (chemin des mains, bras peint, sway/mur, genoux, mode coach, tête de club, posture fesses). |
| `proto/render_more.py` | Clips H–O (adresse face/arrière, poids, rotations, tempo, impact, coude arrière, club au sommet). |
| `proto/site_index.html` | Page d'accueil des clips (copiée dans le dossier de sortie). |

## Régénérer les clips

Modèles requis dans `.venv-ai/models/` (non versionnés) : `pose_landmarker_full.task`,
`selfie_multiclass_256x256.tflite`, `hand_landmarker.task` (MediaPipe, téléchargés depuis
storage.googleapis.com/mediapipe-models).

Vidéos sources (non versionnées) : `fixtures/videos/i7 back view.mov`, `fixtures/videos/i7 front view.mov`
(720×720, 30 i/s, 187 images, pas d'audio).

```bash
cd /home/demanghon/workspaces/Kinetra
OUT=fixtures/videos/analysis/marking-v2/out
CACHE=fixtures/videos/analysis/marking-v2/cache
P=.scratch/video-marking-v2/proto
.venv-ai/bin/python $P/render_examples.py "fixtures/videos/i7 back view.mov" "fixtures/videos/i7 front view.mov" $OUT
.venv-ai/bin/python $P/render_more.py     "fixtures/videos/i7 back view.mov" "fixtures/videos/i7 front view.mov" $OUT $CACHE
.venv-ai/bin/python $P/fault_table.py $OUT
cp $P/site_index.html $OUT/index.html
```

Le dernier rendu est conservé dans `fixtures/videos/analysis/marking-v2/out/` (ignoré par git, car ce sont
les vidéos personnelles de l'utilisateur).

## Servir sur le téléphone (tailnet uniquement)

```bash
nohup setsid python3 -m http.server 4180 --bind 127.0.0.1 -d fixtures/videos/analysis/marking-v2/out >/dev/null 2>&1 &
tailscale serve --bg --https=8445 http://127.0.0.1:4180
```

→ https://demanghon-20qd003mmz.tail33bc2e.ts.net:8445/ (clips) et `/defauts.html` (tableau).

## Décisions validées par l'utilisateur

- Tracés en **spline lissée**, dessinés progressivement et synchronisés avec la vidéo (sous-image).
- **Bras entièrement peint** en rouge ou vert (segmentation), pas une capsule.
- Sway/mur (C) et genoux (D) : OK. Mode coach (E) : bon début.
- Ajouter la **position des fesses sur tout le swing** (fait : clip G).
- Tout doit rester **100 % local** (aucun service réseau).
- Code couleur : cyan = référence ou montée, rouge = faute, vert = cible atteinte, blanc = neutre ; badges ✓/✗.
- Aucun verdict quand l'articulation est cachée (visibilité < 0,75).

## État au 2026-12-01 (40 défauts)

| État | Nb | Sens |
| :--- | ---: | :--- |
| ok | 27 | Marquage démontré sur les vidéos de l'utilisateur |
| partiel | 6 | Un clip montre la même marque sur un cas voisin |
| club | 5 | Besoin du club : 240 i/s ou capteur IMU |
| video | 2 | Prise de vue dédiée nécessaire (grip en gros plan, vraie vue DTL) |

Points techniques acquis :
- Impact (P7) = dernière image avant la disparition de la balle frappée (`measures.refine_impact`).
  Les mains sont trop floues à 30 i/s : l'ancienne méthode tombait 4 à 7 images trop tôt.
- Angles coude et genou en **3D** (world landmarks) : les angles 2D de face sont faux.
- Poids = centre de masse segmentaire (Winter) projeté entre les pieds.

Mesures retirées car fausses : armé des poignets à P3 (détectait l'avant-bras), plan du club à P3
(détectait un bord du simulateur), alignement (vue arrière trop oblique).

Valeurs douteuses à revérifier avec de meilleures vidéos : bassin à l'impact −21°, « dos rond » +3,5 cm
(pull ample), mains −5 cm à l'impact (image floue), seuil du coude arrière (45°, indicatif).

Limites à 30 i/s : tête de club non suivable (clip F, 31 % des images) ; séquence cinématique non
séparable (tous les pics sur la même image).

## Ce qui reste à faire

1. **Obtenir les vidéos** (demandées à l'utilisateur, à déposer dans `fixtures/videos/`) :
   - vraie vue DTL à 240 i/s : téléphone dans l'axe cible, hauteur des mains, ~3 m, bâton d'alignement au sol
     → plan trop plat / trop vertical, club coincé, alignement, shaft P2/P6 ;
   - vue de face à 240 i/s → armé P3, lag / casting, shaft lean / flip, séquence, tracé tête de club (F) ;
   - grip en gros plan (face, ~50 cm, avec et sans gant) ;
   - swings avec fautes exagérées (over the top, early extension, sway, flip, chicken wing, pivot inversé)
     pour démontrer les verdicts rouges.
2. Relancer les rendus sur ces vidéos, remplacer les lignes `partiel` / `club` / `video` de `fault_table.py`.
3. Faire valider le tableau et les clips par l'utilisateur.
4. SDD : écrire les exigences `REQ-VIDEO-*` (EARS) dans `specs/`, le contrat `schemas/overlay-rule.schema.json`,
   les fixtures dans `fixtures/simulation/`. **Validation de l'utilisateur avant tout code dans `src/` ou `apps/mobile/`.**
5. Implémentation mobile : remplacer l'arc Bézier codé en dur de `apps/mobile/src/components/onform-marks-svg.tsx`
   par des tracés réels progressifs (Skia), puis le mode coach piloté par `CoachFocusItem`.
   Après chaque changement mobile : vérifier Metro, le Pixel et `emulator-server.ts`, puis QA par sous-agent (AGENTS.md §7).

## Hors périmètre de ce dossier

Les changements non commités dans `apps/mobile/`, `src/video-sync/benchmark/` (`golfer_scale.py`, contexte
taille / main / club → REQ-SYNC-011..014) et `specs/02`, `specs/03` viennent d'une autre session (sac de clubs,
profil golfeur). Ils ne font pas partie de ce chantier.

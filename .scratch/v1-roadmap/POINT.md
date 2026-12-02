# Point complet — vision, V1 (caméra + capteur), métriques précises / estimées, boîtier

Status: ready-for-agent (décisions tranchées le 2026-12-01 : parcours hors V1, vol de balle « Indicatif », boîtier v3 ≤ 15 g accepté, iOS hors V1 — ADR-0008) · 2026-12-01

## 1. Nouvelle séquence produit vs specs actuelles

| Étape | Matériel | Specs actuelles (`00`, `09`, ADR-0006) | Écart |
| :--- | :--- | :--- | :--- |
| 1 | Caméra du téléphone | `TIER_1_SMARTPHONE` | Aligné |
| 2 | + capteur bout de grip (XIAO) | `TIER_2_IMU_GRIP` | Aligné |
| 3 | + radar Doppler 1D | `TIER_3A_DOPPLER_1D` | Aligné |
| 4 | + radar complet (type Garmin R10) | `TIER_3B_FULL_RADAR` | Aligné |
| 5 | + 2ᵉ caméra | **absent** (ADR-0003 : « schémas extensibles double caméra en v2 ») | Palier à créer (`TIER_4_DUAL_CAMERA`) : spec 00, 09, ADR-0006, enum des schémas |
| **V1** | **Étapes 1 + 2** | Roadmap 09 : étape 3 = capteur **+ mode parcours GPS** | Le mode parcours (spec 08) n'est pas dans la V1 que tu décris → à trancher |

## 2. État réel du code

| Domaine | État | Constat |
| :--- | :--- | :--- |
| Sac / scan clubs | ✅ avancé | Catalogue local, OCR live, série de fers. Longueur mesurée à ajouter (utile pour V_head capteur). |
| Profil → échelle vidéo | ✅ | Taille → cm, main → côté, club → plan DTL. |
| Capture vidéo | ⚠️ | `expo-camera` à la fréquence par défaut (~30 i/s). Spec : 120–240 i/s, obturation ≤ 1/1000 s. |
| Analyse vidéo | ⚠️ **pas embarquée** | MediaPipe tourne sur le PC (`emulator-server.ts` → Python) via Tailscale. Contraire au « 100 % on-device ». |
| P1–P10, marquages | ⚠️ | Prototype v2 en cours dans `.scratch/video-marking-v2` (autre session), pas encore dans l'app. |
| Badges Précis / Estimé | ⚠️ | Présents dans 3 fichiers seulement ; pas d'enveloppe ± systématique à l'écran. |
| BLE capteur | ❌ | Aucune lib BLE dans l'app. |
| `imu-engine` (Rust) | ⚠️ briques | Trame 24 o + CRC, Auto-ID, batterie, tare, offset embase, signature d'impact, solveur shaft. **Manque** : intégration d'orientation sur le swing (AHRS), tempo, V_head en flux réel, liaison FFI mobile. Testé sur données synthétiques uniquement. |
| Firmware XIAO | ❌ squelette | Pas de BLE du tout ; lectures unitaires (pas de FIFO) ; lecture batterie bloquante 2 ms **à chaque tour de boucle** (≤ ~400 Hz réels au lieu de 1000) ; pas de vrai sommeil (`delay`) ; pas de `HICHG` ; pas de drapeau `GYRO_SAT`. |
| `ballistic-core` | ⚠️ | RK4 + fusion présents ; inutiles en V1 si on n'affiche pas le vol de balle. |
| Coach | ⚠️ | Moteurs v1/v2 ; à recâbler sur les seules métriques V1 réellement disponibles. |

## 3. Métriques V1 : ce qui est précis, ce qui est estimé (proposition de matrice honnête)

Légende : 🟢 `PRECISE_MEASURED` · 🟡 `TOLERANT_ESTIMATED` · ⛔ à ne pas afficher en V1.

| Métrique | Vidéo seule | Vidéo + capteur | Commentaire / écart avec la spec 09 |
| :--- | :---: | :---: | :--- |
| Phases P1–P10 (instants) | 🟡 à 30 i/s (±33 ms) · 🟢 à ≥ 120 i/s | 🟢 (horloge capteur 1 kHz) | Spec dit 🟢 dès le palier 1 : vrai seulement en haute cadence. |
| Tempo montée / descente | 🟡 ±0,05 s | 🟢 ±0,02 s | Aligné, à condition que le firmware tienne vraiment 1 kHz. |
| Angles corporels 2D (colonne, genoux, tête…) | 🟡 | 🟡 | Spec dit « 🟢 Précis 2D » : les points MediaPipe ne sont pas des centres articulaires, + parallaxe de placement → **estimé**. |
| Distances en cm (sway, early extension…) | 🟡 ±3–5 % | 🟡 | Échelle issue de la taille déclarée. |
| Biomécanique 3D (X-Factor, rotations) | 🟡 faible confiance | 🟡 | Monoculaire ; deviendra solide au palier 2ᵉ caméra. |
| Auto-ID du club | manuel | 🟢 | Exige les embases. En V1 practice, 2–3 embases suffisent. |
| Coup réel vs swing d'essai | 🟡 (audio/balle) | 🟢 >98 % | Accéléro + micro PDM. |
| Vitesse tête de club V_head | ⛔ | 🟡 ±3–5 % visé, **non validé** | ω × longueur : dépend de la longueur réelle du club (1″ ≈ 2,7 %) et de la **saturation gyro** (§4.3). |
| Angle de face / loft dynamique | ⛔ | 🟡 ±1,5–3° | Relatif à l'adresse ; l'orientation par rapport à la cible demande la ligne de cible de la vidéo. AHRS à écrire. |
| Chemin de club / angle d'attaque | 🟡 faible (tête floue à 30 i/s) | 🟡 faible | Double intégration au bout du grip = dérive. Spec trop optimiste : risque de recherche. |
| Zone de frappe pointe / centre / talon | ⛔ | 🟡 qualitatif | Calibrage spray par club. |
| Vitesse balle, smash, spin, carry | ⛔ | ⛔ ou « indicatif » | Sans radar, c'est un **modèle** (smash supposé). Spec 09 : carry ±8–12 % → réaliste plutôt ±10–15 %. Je recommande de ne pas l'afficher en V1. |

Point de méthode : la V1 n'a **aucun instrument de référence**. Pour valider les ±3–5 % de V_head et les ±1,5–3° de face, il faut au moins une séance comparée avec un launch monitor (prêté, ou un practice équipé Trackman/Toptracer), sinon ces enveloppes restent des hypothèses.

## 4. Analyse du boîtier (CAO `hardware/cad/build_geotrick_cad_v2.py`, régénérée et vérifiée)

### 4.1 Ce qui va bien
- Contrôles d'interférence OpenCASCADE : 0,0000 mm³ partout (LiPo, XIAO, inter, pogo, coques, embase).
- Détrompeur en D + flèche `▲ FACE` sur +X_c : orientation unique, cohérente avec le repère de la spec 00 §4.2.
- Port micro au-dessus du PDM, indépendant du berceau LiPo ; plaque d'isolation LiPo ; boîtier démontable.

### 4.2 Écarts avec la spec 01 §2
| Point | Spec 01 | CAO v2 réelle |
| :--- | :--- | :--- |
| Forme / taille | Oblong ~41 × 25 × 12,5 mm | Rond Ø45 × 16 mm (+3,4 mm de plot en D) |
| Masse | ~11–12 g assemblé | Pièces imprimées seules 16,4 g (base 10,7 + couvercle 5,1 + plaque 0,65) ; **≈ 24 g avec l'électronique, ≈ 28 g avec l'embase (4,0 g)** |
| Fixation coques | Inserts laiton M2 | 2 vis M3 auto-taraudeuses |
| Retenue capteur sur l'embase | **Clips latéraux obligatoires** (chocs > 20 g) | Aucun clip : aimant pogo + D + lanières de secours (joint torique) |

### 4.3 Conséquences pour la mesure
1. **Masse au bout du grip** : ~28 g ≈ −5 à −6 points de swingweight (règle usuelle : ~5 g en bout de grip ≈ −1 point) et +6–7 % de masse sur un fer. Le golfeur ne swingue plus son club : on mesure un swing modifié. Objectif à viser : ≤ 15 g tout compris.
2. **Encombrement** : ~23 mm au-dessus du grip et Ø45 mm pour un bout de grip de ~25 mm → ~10 mm de débord : gêne possible du talon de la main gauche, surtout si on tient le club au bout.
3. **Retenue** : sans clips, risque d'éjection ou de micro-coupure des contacts Auto-ID à l'impact. À corriger avant tout test au practice.
4. **Limite du gyroscope (pas le boîtier, mais bloquant pour V_head)** : le `LSM6DS3TR-C` sature à ±2000 °/s (≈ 35 rad/s). Ordre de grandeur : au driver, la rotation du club approche cette limite vers 95–100 mph de vitesse de tête → saturation pile au moment utile pour beaucoup de golfeurs. À mesurer au banc ; si confirmé, il faut un IMU ±4000 °/s externe (ex. famille `LSM6DSV16X`), donc un boîtier repensé.
5. **Accéléromètre ±16 g** : ADR-0003 estime 10–14 g avant l'impact au bout du grip → marge faible pour les swings rapides ; si ça sature avant l'impact, la détection « coup réel » (saturation + micro) devient ambiguë. À mesurer au banc.

## 5. Tâches V1 (vidéo + capteur), dans l'ordre proposé

### Lot A — Cadrage SDD (avant le code)
1. Spec 00 / 09 / ADR-0006 : ajouter le palier « 2ᵉ caméra », définir V1 = paliers 1 + 2, remplacer la matrice §2 de la spec 09 par la matrice honnête du §3.
2. Trancher : mode parcours GPS en V1 ou non ; vol de balle estimé affiché ou masqué.
3. Spec 01 : longueur du club de référence pour V_head (longueur totale − position du capteur), procédure de mesure, provenance « catalogue / mesurée ».

### Lot B — Banc matériel (bloquant pour tout le capteur)
4. Firmware réécrit : FIFO matérielle, BLE GATT (flux 100 Hz + rafale 1 kHz), batterie non bloquante à 1 Hz, vrais états de sommeil, `HICHG`, drapeau `GYRO_SAT`.
5. Test banc 20 swings (fer 7 + driver, spray) : saturation gyro et accéléro, séparabilité coup réel / essai, zones de frappe, autonomie.
6. Boîtier v3 selon résultats : ≤ 15 g, plus compact, clips de retenue, éventuellement IMU ±4000 °/s. Puis 1 embase testée 100 balles avant d'en faire plus.

### Lot C — App, palier vidéo
7. Capture 120–240 i/s avec obturation courte (VisionCamera ou module natif CameraX).
8. Analyse de pose **dans le téléphone** (MediaPipe Tasks Android) : suppression de la dépendance au PC.
9. Intégrer le marquage vidéo v2 (session parallèle) : P1–P10, tracés, comparaison.
10. Badges Précis / Estimé + enveloppe ± sur chaque métrique affichée.

### Lot D — App, palier capteur
11. BLE dans l'app (appairage, flux, batterie, Auto-ID).
12. `imu-engine` : AHRS sur le swing, tempo, V_head (ω × longueur), face relative ; liaison Rust → Android.
13. Synchronisation vidéo ↔ capteur (impact audio du téléphone ↔ impact capteur).
14. Champ « longueur mesurée » au sac + déduction des autres fers de la série.

### Lot E — Validation
15. Séance comparée avec un launch monitor : calibrer V_head et face, fixer les vraies enveloppes ±.
16. Enregistrer ces données réelles comme fixtures du `sim-harness` (aujourd'hui tout est synthétique).
17. Coach recâblé sur les métriques V1 réellement disponibles.

### Après la V1
Doppler 1D (`RadarProvider`, V_ball / V_head / smash précis, sert d'étalon au capteur) → radar complet (vol de balle 3D, spin) → 2ᵉ caméra (3D réelle du corps, chemin de club, synchro de 2 téléphones).

## 6. Décisions à prendre
1. Mode parcours GPS : dans la V1 ou après ?
2. Vitesse balle / carry estimés : masqués en V1 (recommandé) ou affichés « indicatif » ?
3. Boîtier : objectif ≤ 15 g et refonte v3 acceptés ? Changement d'IMU si la saturation gyro est confirmée au banc ?
4. iOS : hors V1 (le module OCR et la capture sont Android uniquement aujourd'hui) ?

## 7. Chaîne de capture de test et comparaison Trackman (ADR-0009, ajouté le 2026-12-01)

- Capteur → téléphone en BLE : paquet swing brut 1,66 kHz (~40 Ko), stocké en flash QSPI jusqu'à acquittement (`REQ-IMU-015`).
- Téléphone → compagnon par Tailscale, **mode test uniquement** : swing brut + vidéo + contexte, file d'attente hors ligne, vidéos différables au Wi-Fi (`REQ-SIM-005`).
- Trackman : import par CSV (si le practice/pro peut exporter), sinon photo de l'écran + OCR embarqué, sinon saisie ; appariement par heure + ordre, confirmé par le golfeur (`REQ-SIM-006`).
- Contrat : `schemas/reference-capture.schema.json` (tout conserver : paramètres, unités, normalisation, horloges, club mesuré, position du capteur, conditions).
- Ordre de réalisation : firmware banc (FIFO + flash + export USB) → transfert BLE vers l'app → endpoint compagnon + stockage → import Trackman → scripts d'analyse/comparaison.

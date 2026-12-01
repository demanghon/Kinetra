# 09 — Benchmark Concurrentiel (Les 6 Familles du Marché), Matrice Globale `Précis` vs `Tolérant` & Roadmap Incrémentale

- **Statut :** Stratégique & Référence Produit (Pilier #5 + Pilier #1)
- **Version :** 1.0.0
- **ADRs liés :** [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), [ADR-0007](../docs/adr/0007-brep-parametric-cad-build123d.md), [ADR-0008](../docs/adr/0008-v1-scope-camera-plus-grip-imu-and-dual-camera-tier.md)

---

## 1. Positionnement de Kinetra face aux 6 Grandes Familles d'Applications Golf

Le marché actuel du golf est fortement fragmenté en **6 silos payants** (abonnements multiples + matériels incompatibles). La proposition de valeur unique de **Kinetra** est d'**unifier les familles 1 à 5 dans une seule plateforme personnelle, 100 % locale, sans abonnement et évolutive par paliers matériels** — en assumant clairement ses limites physiques face aux équipements professionnels à plusieurs milliers d'euros.

| # | Famille du marché & Leaders | Forces des leaders du marché | Positionnement & Couverture **Kinetra** | Avantage / Limite honnête de Kinetra |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Analyseurs vidéo manuels & dessin 2D**<br>*(Onform, V1 Golf, CoachNow)* | Lecture ultra-fluide 120–240 FPS, outils de dessin pro, comparaison côte à côte / superposition, partage coach humain. | **Couvert à 100 % dès le Palier 1 (Smartphone seul)** via [02-video-sync-calibration.md](./02-video-sync-calibration.md) : Skia 120 Hz, P1–P10 auto, tracés vectoriels, *Side-by-Side* & *Ghost Overlay* synchronisés sur $t = 0$. | **Avantage :** couplage natif avec les capteurs (IMU/Radar) et le Coach dans la même app, zéro abonnement.<br>**Limite :** focalisé usage solo (pas de plateforme de télé-coaching multi-élèves). |
| **2** | **Coachs IA par vision smartphone seul**<br>*(Sportsbox AI, GolfFix, Sparrow, Mustard)* | Avatar/squelette 3D sans capteur, détection automatique de défauts posturaux, prescription de drills. | **Couvert à ~85 % dès le Palier 1** via `MediaPipe Pose 3D` + [07-coach-and-practice-analytics.md](./07-coach-and-practice-analytics.md) : causes racines, max 2 priorités actives, drills, analyse de séance complète & suivi longitudinal. | **Avantage :** 100 % on-device (zéro cloud payant) + croisement avec les vraies données de parcours (`Strokes Gained`).<br>**Limite :** estimation 3D monoculaire légèrement moins fine que les modèles propriétaires multi-millions de frames de Sportsbox sur les rotations fines du bassin. |
| **3** | **Compagnons de capteurs inertiels (IMU)**<br>*(HackMotion, Blast Motion, PhiGolf, K-Vest)* | Mesure haute fréquence directe sur le club ou le poignet (tempo, vitesse angulaire, rotation de face, séquence). | **Couvert au Palier 2 (`GeoTrick IMU`)** via [01-hardware-imu-shaft.md](./01-hardware-imu-shaft.md) : `XIAO nRF52840 Sense` + FIFO 1 kHz + micro PDM muet + **Auto-ID passif 4 bits des 14 clubs**. | **Avantage :** coût DIY $< 30\text{ €}$ (vs $300\text{–}1000\text{ €}$), double usage Practice + Parcours grâce à l'Auto-ID 14 clubs.<br>**Limite :** un capteur au *butt cap* seul ne mesure pas la flexion du poignet (*lead wrist flexion/extension* comme HackMotion) ni la séquence bassin/torse comme K-Vest (qui est compensée par la vidéo 3D). |
| **4** | **Launch Monitors & Simulateurs (Radar / Optique)**<br>*(Garmin R10, Rapsodo MLM2PRO, FlightScope Mevo+, TrackMan)* | Mesure balistique directe du vol de balle (vitesse balle, angles de lancement, spin, carry exact, Shot Tracer, parcours virtuels). | **Couverture progressive Paliers 2 $\rightarrow$ 3A $\rightarrow$ 3B** via [04-ballistic-engine.md](./04-ballistic-engine.md) :<br>• **Palier 2** : *Mode Tolérant* (estimé, $\pm 8\text{–}12\%$ carry).<br>• **Palier 3A (Doppler 1D)** : `V_ball`, `V_head` & Smash Factor **Précis**, carry tolérant $\pm 4\text{–}6\%$.<br>• **Palier 3B (Vrai Radar)** : balistique complète **Précise** ($\pm 1.5\text{–}3\%$). | **Avantage :** montée en précision progressive sans jeter l'écosystème ; fusion unique **Radar + Vidéo Pro P1–P10 + Coach**.<br>**Limite :** sans vrai radar/caméra stéréo (Palier 3B), le spin et le carry en intérieur/filet restent estimés. |
| **5** | **Cadets IA & Analyse sur parcours GPS**<br>*(Arccos, Shot Scope, Decade Golf)* | Suivi GPS automatique de chaque coup, 14 capteurs de grip, score auto, FIR/GIR, **Strokes Gained**, recommandations cibles. | **Couvert à ~90 % au Palier 2 + GPS** via [08-on-course-game-tracker.md](./08-on-course-game-tracker.md) : Auto-ID 4 bits, **rejet automatique des coups d'essai (`dry_swing`)**, distances GPS réelles, score auto et **Strokes Gained** bouclés vers le Coach. | **Avantage :** 0 € d'abonnement (vs ~155 €/an Arccos), 1 seul capteur électronique à charger (pas 14 piles boutons à changer) et lien direct avec le practice.<br>**Limite :** nécessite de clipser le capteur magnétique sur le club en le sortant du sac (~2 s) et d'intégrer les fonds de cartes parcours (OpenStreetMap / tracés perso). |
| **6** | **Applications spécialisées (Putting, Physique & Mental)**<br>*(Capto, PuttView, GolfForever, Imagine Golf)* | Biomécanique putting sub-millimétrique, programmes de mobilité/renforcement, coaching mental audio. | **Volontairement HORS PÉRIMÈTRE v1–v2** (seul le comptage des putts et `SG:PUTT` sont suivis en mode Parcours). | **Choix stratégique assumé :** éviter la dispersion. Un capteur au grip peut éventuellement donner le tempo de putting en v3, mais le physique/mental sort du périmètre technique de Kinetra. |

---

## 2. Synthèse Visuelle : Matrice Globale Métrique $\times$ Palier (`Précis` vs `Tolérant`)

Légende : **🟢 Précis (`PRECISE_MEASURED`)** | **🟡 Estimé (`TOLERANT_ESTIMATED`)** | **🟠 Indicatif** (`TOLERANT_ESTIMATED` issu d'un modèle sans mesure directe, `REQ-ARCH-006`) | **⚪ Non disponible**

Révision ADR-0008 (2026-12-01) : les angles corporels 2D monoculaires passent en 🟡 (les points `MediaPipe` ne sont pas des centres articulaires et dépendent du placement caméra) ; les instants P1–P10 ne sont 🟢 qu'à $\ge 120$ i/s ou avec l'horloge IMU ; le vol de balle sans radar est 🟠. **V1 = colonnes Palier 1 et Palier 2.** Les enveloppes du Palier 2 restent des hypothèses tant que `REQ-IMU-013` (séance de référence) n'est pas passée.

| Métrique | Palier 1 *(Téléphone)* | Palier 2 *(+ IMU grip)* | Palier 3A *(+ Doppler 1D)* | Palier 3B *(+ Radar 3D)* | Palier 4 *(+ 2ᵉ caméra)* |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Instants P1–P10** | 🟡 à 30 i/s ($\pm 33\text{ ms}$) · 🟢 à $\ge 120$ i/s | 🟢 (horloge IMU $1\text{ kHz}$) | 🟢 | 🟢 | 🟢 |
| **Angles corporels 2D (colonne, genoux, tête)** | 🟡 | 🟡 | 🟡 | 🟡 | 🟢/🟡 (triangulation) |
| **Distances corporelles en cm (sway, early extension)** | 🟡 ($\pm 3\text{–}5\%$, échelle = taille déclarée) | 🟡 | 🟡 | 🟡 | 🟡 (meilleure échelle) |
| **Biomécanique 3D (X-Factor, rotations)** | 🟡 faible confiance | 🟡 faible confiance | 🟡 | 🟡 | 🟢/🟡 |
| **Auto-ID Club** | ⚪ Manuel | 🟢 ($100\%$, embases) | 🟢 | 🟢 | 🟢 |
| **Coup réel vs swing d'essai** | 🟡 Audio / balle | 🟢 ($>98\%$) | 🟢 | 🟢 | 🟢 |
| **Tempo montée / descente** | 🟡 ($\pm 0.05\text{ s}$) | 🟢 ($\pm 0.02\text{ s}$) | 🟢 | 🟢 | 🟢 |
| **Vitesse tête de club ($V_{\text{head}}$)** | ⚪ | 🟡 ($\pm 3\text{–}5\%$ visé, à valider ; dépend de la longueur réelle et de la saturation gyro) | 🟢 ($\pm 1\text{–}2\%$) | 🟢 ($\pm 1\%$) | 🟢 si radar |
| **Angle de face & loft dynamique** | ⚪ | 🟡 ($\pm 1.5\text{–}3^\circ$, relatif à l'adresse) | 🟡 | 🟢/🟡 si radar club | 🟡 |
| **Chemin de club & angle d'attaque** | 🟡 faible confiance | 🟡 faible confiance | 🟡 | 🟢 si radar club | 🟡 (2 vues) |
| **Zone de frappe (`toe / center / heel`)** | ⚪ | 🟡 qualitatif calibré | 🟡 (croisé smash) | 🟡/🟢 | 🟡 |
| **Vitesse de balle & Smash Factor** | ⚪ | 🟠 Indicatif | 🟢 ($\pm 1\text{–}2\%$) | 🟢 ($\pm 0.5\text{–}1\%$) | 🟢 si radar |
| **Angles de lancement ($\theta, \phi$)** | 🟠 Indicatif (DTL $\ge 120$ i/s) | 🟠 Indicatif | 🟡 (DTL + IMU) | 🟢 ($\pm 0.3\text{–}0.6^\circ$) | 🟡 (2 vues) |
| **Backspin / Sidespin** | ⚪ | 🟠 Indicatif (modélisé) | 🟠 Indicatif | 🟢 si radar spin | 🟢 si radar |
| **Carry (practice)** | ⚪ | 🟠 Indicatif ($\pm 10\text{–}15\%$) | 🟡 ($\pm 4\text{–}6\%$) | 🟢 ($\pm 1.5\text{–}3\%$) | 🟢 si radar |
| **Distance jouée & score (parcours GPS)** | Hors V1 | Hors V1 | — | — | — |

---

## 3. Roadmap Incrémentale (révision ADR-0008)

### V1 — Téléphone + Capteur grip, Android, practice
1. **Cadrage SDD** : specs `00`, `01`, `09`, ADR-0008, schémas (palier 4, vol de balle « Indicatif », longueur de référence `REQ-IMU-012`).
2. **Banc matériel avec le matériel déjà acheté** (`REQ-IMU-014`) : firmware d'acquisition FIFO + export, 20 swings fer 7 / driver (+ spray), mesure des saturations gyro/accéléro, de la séparabilité coup réel / essai et des zones de frappe.
3. **Firmware complet** : BLE GATT, sommeil réel, charge `HICHG`, `GYRO_SAT_ANY`, batterie non bloquante.
4. **Boîtier v3** selon les résultats du banc : $\le 15\text{ g}$ tout compris, encombrement réduit, clips de retenue, IMU $\pm 4000^\circ/\text{s}$ externe si la saturation est confirmée ; 2–3 embases (pas 14) pour le practice.
5. **App palier vidéo** : capture 120–240 i/s obturation courte, pose `MediaPipe` dans le téléphone (fin de la dépendance au PC compagnon), P1–P10 et marquage v2, badges Précis / Estimé / Indicatif avec enveloppe.
6. **App palier capteur** : BLE, `imu-engine` (AHRS du swing, tempo, $V_{\text{head}}$, face relative) relié à Android, synchro vidéo ↔ capteur, longueur mesurée au sac.
7. **Validation** (`REQ-IMU-013`) : séance comparée à un launch monitor, enveloppes réelles, fixtures réelles dans `sim-harness`, coach recâblé sur les métriques V1.

### Après la V1 (dans cet ordre)
- **Mode parcours GPS** (spec `08`) et **iOS**.
- **Palier 3A — Doppler 1D** (`RadarProvider`) : $V_{\text{ball}}$, $V_{\text{head}}$, smash 🟢 ; sert d'étalon pour l'IMU.
- **Palier 3B — Radar complet** (type Garmin R10) : vecteur de lancement 3D, spin, carry 🟢.
- **Palier 4 — 2ᵉ caméra** : synchro de deux téléphones (ancre audio d'impact), triangulation 3D du corps, chemin de club visuel.

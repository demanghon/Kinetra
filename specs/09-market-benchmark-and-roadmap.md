# 09 — Benchmark Concurrentiel (Les 6 Familles du Marché), Matrice Globale `Précis` vs `Tolérant` & Roadmap Incrémentale

- **Statut :** Stratégique & Référence Produit (Pilier #5 + Pilier #1)
- **Version :** 1.0.0
- **ADRs liés :** [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), [ADR-0007](../docs/adr/0007-brep-parametric-cad-build123d.md)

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

Légende : **🟢 Précis (`PRECISE_MEASURED`)** | **🟡 Tolérant (`TOLERANT_ESTIMATED`)** | **⚪ Non disponible**

| Métrique | Palier 1 *(Smartphone seul)* | Palier 2 *(+ IMU Grip XIAO)* | Palier 3A *(+ Radar Doppler 1D)* | Palier 3B *(+ Vrai Radar 3D)* |
| :--- | :---: | :---: | :---: | :---: |
| **Découpage P1–P10 & Plans Vidéo 2D** | 🟢 Précis | 🟢 Précis (sync $\pm 2\text{ ms}$) | 🟢 Précis | 🟢 Précis |
| **Biomécanique Corporelle (*Early Ext., Spine, Shift*)** | 🟢/🟡 Précis 2D / Tolérant 3D | 🟢/🟡 Idem | 🟢/🟡 Idem | 🟢/🟡 Idem |
| **Auto-ID Club (`1..14`)** | ⚪ Manuel | 🟢 Précis ($100\%$) | 🟢 Précis | 🟢 Précis |
| **Détection `ball_strike` vs `dry_swing`** | 🟡 Audio/Visuel | 🟢 Précis ($>98\%$) | 🟢 Précis ($>99\%$) | 🟢 Précis ($>99\%$) |
| **Tempo Backswing / Downswing** | 🟡 Tolérant ($\pm 0.05\text{ s}$) | 🟢 Précis ($\pm 0.02\text{ s}$) | 🟢 Précis | 🟢 Précis |
| **Vitesse Tête de Club ($V_{\text{head}}$)** | ⚪ — | 🟡 Tolérant ($\pm 3\text{–}5\%$) | 🟢 Précis ($\pm 1\text{–}2\%$) | 🟢 Précis ($\pm 1\%$) |
| **Vitesse de Balle ($V_{\text{ball}}$) & Smash Factor** | ⚪ / 🟡 très bruité | 🟡 Tolérant ($\pm 5\text{–}8\%$) | 🟢 Précis ($\pm 1\text{–}2\%$) | 🟢 Précis ($\pm 0.5\text{–}1\%$) |
| **Angles de Lancement ($\theta, \phi$)** | 🟡 Tolérant (DTL $\ge 120\text{ FPS}$) | 🟡 Tolérant (DTL+IMU) | 🟡 Tolérant (DTL+IMU) | 🟢 Précis ($\pm 0.3\text{–}0.6^\circ$) |
| **Angle de Face & Loft Dynamique** | ⚪ — | 🟡 Tolérant ($\pm 1.5\text{–}3^\circ$) | 🟡 Tolérant ($\pm 1.5\text{–}3^\circ$) | 🟢/🟡 Précis si radar club |
| **Zone de Frappe (`toe / center / heel`)** | ⚪ — | 🟡 Tolérant (qualitatif calibré) | 🟡 Tolérant (croisé Smash) | 🟡/🟢 (si optique/HMT) |
| **Backspin / Sidespin** | ⚪ — | 🟡 Tolérant (modélisé) | 🟡 Tolérant (modélisé) | 🟢 Précis (si radar spin) |
| **Distance Carry (Practice)** | ⚪ — | 🟡 Tolérant ($\pm 8\text{–}12\%$) | 🟡 Tolérant ($\pm 4\text{–}6\%$) | 🟢 Précis ($\pm 1.5\text{–}3\%$) |
| **Distance Réelle Jouée (Parcours GPS)** | 🟢 Précis ($\pm 3\text{–}5\text{ m}$) | 🟢 Précis + Auto-Club | — | — |
| **Score Auto, FIR/GIR & Strokes Gained** | 🟡 Saisie rapide 1-tap | 🟢 Précis & Automatique | — | — |

---

## 3. Roadmap d'Implémentation Incrémentale & Dé-Risquage Matériel

### Étape 0 — Fondations SDD & Contrats *(en cours)*
- Specs `00` à `09`, ADRs `0006` & `0007`, `GLOSSARY.md` alignés.
- Mise à jour des schémas JSON (`MetricProvenance`, suppression TTS) + création de `radar-telemetry.schema.json`, `coach-analytics.schema.json`, `course-round.schema.json`.

### Étape 1 — Banc d'Essai Matériel XIAO + CAO B-Rep v2 *(Priorité immédiate avant achat série)*
1. **Firmware FIFO réel `1660 Hz`** sur ta `XIAO BLE nRF52840 Sense` (sans `delayMicroseconds(2000)` bloquant + drapeau `GYRO_SAT_ANY` + mesure conso Deep Sleep).
2. **Test terrain 20 swings** (Fer 7 + Driver avec spray sur la face) pour mesurer : saturation gyro réelle, séparabilité `ball_strike` / `dry_swing`, séparabilité `toe / center / heel`.
3. **CAO B-Rep Python (`build123d` $\rightarrow$ `.step` + `.stl`)** : boîtier 2 demi-coques démontables + 1 embase prototype testée sur 100 balles (validation tenue grip) avant de commander les 14 embases Pogo-Pin.

### Étape 2 — Palier 1 : Studio Vidéo Pro + Coach de Séance *(Utile immédiatement au practice)*
- App mobile React Native silencieuse (zéro TTS) : capture 120–240 FPS shutter court, découpage P1–P10, tracés 2D/3D MediaPipe, comparaison côte à côte / *Ghost Overlay*, premier moteur `coach-engine` (causes racines + bilan de séance).

### Étape 3 — Palier 2 : Intégration BLE `GeoTrick IMU` + Mode Parcours GPS
- Connexion BLE 2M PHY + FFI Rust `imu-engine` (vraie tare gravitaire 6-DoF + Auto-ID 14 clubs + widget batterie `BQ25101`).
- Activation du mode `On-Course Round` (GPS, rejet automatique des coups d'essai, distances réelles par club, score auto et **Strokes Gained** bouclés vers le Coach).

### Étape 4 — Palier 3A (Radar Doppler 1D) puis Évaluation Palier 3B (Vrai Radar)
- Intégration d'un module Doppler 1D économique via `RadarProvider` $\implies$ débloque $V_{\text{ball}}$, $V_{\text{head}}$ et **Smash Factor `PRECISE_MEASURED`** (et sert d'étalon pour affiner la calibration de l'IMU).
- Bilan chiffré après usage terrain pour décider si l'investissement dans un vrai Launch Monitor Radar 3D (Palier 3B : angles 3D + spin mesuré) apporte un gain justifié pour ton usage.

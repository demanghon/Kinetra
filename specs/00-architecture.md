# 00 — Architecture Globale, Vision Produit 7 Piliers & Mesure Incrémentale (`Précis` vs `Tolérant`)

- **Statut :** Normatif (Phase 2 — Réalignement Produit & SDD)
- **Version :** 2.0.0
- **ADRs liés :** [ADR-0001](../docs/adr/0001-sdd-normative-ears-and-json-schema.md), [ADR-0002](../docs/adr/0002-rust-wasm-deterministic-physics-core.md), [ADR-0003](../docs/adr/0003-single-smartphone-v1-and-16g-impact-signature.md), [ADR-0004](../docs/adr/0004-xiao-nrf52840-sense-gpio-mount-id-and-ulp-wake.md), [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), [ADR-0007](../docs/adr/0007-brep-parametric-cad-build123d.md), [ADR-0008](../docs/adr/0008-v1-scope-camera-plus-grip-imu-and-dual-camera-tier.md), [ADR-0009](../docs/adr/0009-dev-only-test-capture-channel-over-tailscale.md), [ADR-0010](../docs/adr/0010-bag-entry-by-series-with-camera-shortcut.md), [ADR-0011](../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)
- **Glossaire de référence :** [GLOSSARY.md](../GLOSSARY.md)

---

## 1. Vision Produit Unifiée (Les 7 Piliers de Kinetra)

**Kinetra** est une plateforme personnelle, modulaire et 100 % embarquée (*On-Device*) d'analyse, de coaching et de suivi de performance au golf, articulée autour de **7 piliers** :

1. **Mesure multi-sources incrémentale (`Sensor Tier`) & contrat d'honnêteté (`Accuracy Mode`)** : le système fonctionne dès le **Palier 1 (Smartphone seul)**, s'enrichit au **Palier 2 (+ Capteur bout de grip `GeoTrick IMU`)**, puis au **Palier 3A (+ Radar Doppler 1D économique)**, au **Palier 3B (+ Vrai Launch Monitor Radar multi-antennes)** et enfin au **Palier 4 (+ 2ᵉ caméra synchronisée)**. Chaque métrique affiche explicitement si elle est **`PRECISE_MEASURED`** (mesurée directement) ou **`TOLERANT_ESTIMATED`** (estimée/modélisée) avec son incertitude réaliste.
2. **Analyse vidéo du swing de niveau pro** : capture 60–240 FPS à obturation courte ($\le 1/1000\text{ s}$), découpage automatique **P1 $\rightarrow$ P10**, tracés biomécaniques 2D/3D (plan de swing, *tush line*, *spine angle*, *early extension*, *X-Factor*, *lag*) et comparaison côte à côte / superposition (*ghost overlay*) synchronisée sur l'impact ($t = 0$).
3. **Coach IA de progression & Analyse de séance de practice** : diagnostic orienté **causes racines**, priorisation (1–2 chantiers majeurs actifs + drills), bilan complet de séance de practice (régularité, dispersion par club, fatigue) et suivi longitudinal dans le temps.
4. **Analyse de partie sur parcours (`On-Course Round`)** : auto-détection du club joué via l'embase Auto-ID 4 bits, **filtrage automatique des coups d'essai** (`Dry Swing`), enregistrement GPS des coups et distances réelles de chaque club, calcul automatique du score (FIR, GIR, Putts) et **Strokes Gained** (`SG:OTT`, `SG:APP`, `SG:ARG`, `SG:PUTT`).
5. **Positionnement explicite face aux 6 grandes familles du marché** : unification dans un seul outil personnel des capacités clés des familles 1 à 5 (Vidéo 2D pro, Coach IA Vision, Compagnon IMU, Launch Monitor progressif, Tracker GPS Parcours), tout en laissant hors périmètre v1–v2 la famille 6 (putting spécialisé, préparation physique/mentale) — détaillé dans [09-market-benchmark-and-roadmap.md](./09-market-benchmark-and-roadmap.md).
6. **Expérience 100 % visuelle et silencieuse (Zéro Synthèse Vocale TTS)** : suppression complète de toute voix synthétique (`Piper`, `Kokoro-82M`, `Sherpa-ONNX`, `VocalCoachService`). Les canaux acoustiques matériels (micro PDM `MP34DT05-A` de la XIAO et piste audio de la vidéo smartphone) sont conservés **exclusivement comme capteurs techniques muets** pour la détection d'impact et la synchronisation milliseconde.
7. **Conception CAO mécanique de qualité industrielle (`B-Rep Parametric CAD`)** : refonte complète du boîtier capteur (2 demi-coques démontables, inserts laiton M2, routage réel batterie/PDM/Pogo) et de l'embase club en Python OpenCASCADE (`build123d` / `CadQuery`) générant des fichiers **`.step`** et **`.stl`** versionnés dans le dépôt.

---

## 2. Architecture Incrémentale à 5 Paliers (`Sensor Tier`) & Contrat `MetricProvenance`

### 2.1 Paliers Matériels Incrémentaux
| Palier (`Sensor Tier`) | Matériel actif | Cas d'usage débloqués |
| :--- | :--- | :--- |
| **`TIER_1_SMARTPHONE`** | Smartphone seul (Caméra 60–240 FPS + GPS + Vision IA locale) | Analyse vidéo pro P1–P10, biomécanique corporelle 2D/3D, comparaison inter-séances, Coach biomécanique, mode parcours GPS (sélection club manuelle). |
| **`TIER_2_IMU_GRIP`** | + Capteur `GeoTrick IMU` (`XIAO BLE nRF52840 Sense`) + Embases Auto-ID 4 bits (`1..14`) | Auto-sélection du club, séparation fiable `ball_strike` / `dry_swing`, tempo précis, cinématique poignet/shaft, estimation tolérante de vitesse/face/frappe, **Mode Parcours 100 % automatique** (rejet des coups d'essai + distances GPS réelles par club). |
| **`TIER_3A_DOPPLER_1D`** | + Radar Doppler 1D abordable (module 24 GHz DIY ou pocket radar mono-antenne) | Mesure **Précise** de la vitesse radiale de balle ($V_{\text{ball}}$), vitesse tête de club ($V_{\text{head}}$) et **Smash Factor exact**, fusionnée avec la caméra DTL (angles de lancement) et l'IMU. |
| **`TIER_3B_FULL_RADAR`** | + Vrai Launch Monitor Radar multi-antennes / hybride (ex. Garmin R10, Mevo+, MLM2PRO, MIMO) | Mesure **Précise** du vecteur de lancement 3D ($V_{\text{ball}}$, $\theta_{\text{launch}}$, $\phi_{\text{launch}}$), du spin mesuré/haute confiance, du *carry* et de la dispersion. |
| **`TIER_4_DUAL_CAMERA`** | + 2ᵉ caméra synchronisée (2ᵉ téléphone, vues DTL + Face-On simultanées) | Cinématique corporelle **3D réelle** par triangulation, chemin de club et angle d'attaque visuels, plans de swing 3D. |

### 2.1bis Périmètre V1 (ADR-0008)
- **V1 = `TIER_1_SMARTPHONE` + `TIER_2_IMU_GRIP`**, Android uniquement, **practice uniquement**.
- **Hors V1 :** mode parcours GPS ([08](./08-on-course-game-tracker.md)), iOS, paliers radar (3A, 3B) et 2ᵉ caméra (4).
- Le vol de balle (vitesse, smash, spin, carry) sans radar est affiché **« Indicatif »** (`REQ-ARCH-006`).

### 2.2 Contrat Universel de Provenance & Confiance (`MetricProvenance`)
Chaque métrique calculée par Kinetra et exposée à l'utilisateur ou au Coach doit embarquer son objet `MetricProvenance` :
- `source` : `SMARTPHONE_VISION` | `DUAL_CAMERA_VISION` | `IMU_GRIP` | `GPS_COURSE` | `DOPPLER_1D_RADAR` | `FULL_RADAR` | `HYBRID_FUSION`
- `accuracy_mode` :
  - **`PRECISE_MEASURED`** : grandeur observée directement par un capteur physiquement capable de la résoudre (badge visuel plein dans l'UI).
  - **`TOLERANT_ESTIMATED`** : grandeur inférée par proxy ou modèle mécanique indirect, fiable en tendance/comparaison mais à incertitude absolue plus large (badge visuel discret *« Estimé »* + fourchette `±`).
- `uncertainty_envelope` : incertitude physique terrain réaliste (ex. `±0.8 m/s`, `±2.5°`, `±8%`).
- `confidence` : score instantané de qualité du signal $\in [0, 1]$.

---

## 3. Topologie Système 100 % On-Device

```mermaid
flowchart TB
    subgraph Hardware["Capteurs Incrémentaux (Optionnels selon Palier)"]
        Mount["Embases Club Auto-ID 4-bits (D0..D3, GND)"]
        IMU["Palier 2 : GeoTrick IMU (XIAO nRF52840 Sense, FIFO 1660Hz, PDM muet)"]
        Doppler["Palier 3A : Radar Doppler 1D (V_ball / V_head)"]
        FullRadar["Palier 3B : Launch Monitor Radar 3D / Hybride"]
        Mount --> IMU
    end

    subgraph Mobile["Smartphone — client-app (100% On-Device : React Native JSI + Skia 120Hz + Rust FFI)"]
        Cam["Palier 1 : VisionCamera v4 (60-240 FPS, Shutter <= 1/1000s, Audio PCM muet)"]
        GPS["Palier 1 : GPS / GNSS Parcours + Cartographie"]
        BLE["Adaptateur BLE 5.0 (GeoTrick + RadarProvider)"]
        VisionAI["Vision On-Device (MediaPipe Pose 3D, YOLOv11n, PaddleOCR-v4, MobileNetV3)"]
        RustCore["Moteurs Natifs Rust FFI / WASM (imu-engine + ballistic-core)"]
        VideoPro["Studio Vidéo Pro (P1-P10, Plans, Ghost Overlay, Sync t=0)"]
        Coach["Coach Progression & Practice Analytics (Visuel/Texte, Zéro TTS)"]
        Course["On-Course Game Tracker (Auto-Club, Rejet Dry Swing, Score & Strokes Gained)"]
        LocalDB[("Stockage Local SQLite / JSON (Historique, Sac, Séances, Parties)")]
    end

    subgraph CI["CI/CD & Replay Offline"]
        SimHarness["sim-harness (Replay Déterministe & Non-Régression)"]
        Fixtures[("fixtures/simulation/*")]
        Schemas[("schemas/*.schema.json")]
        CAD["CAO B-Rep Python (build123d -> STEP + STL)"]
    end

    IMU -- "BLE GATT" --> BLE
    Doppler -. "BLE / Série" .-> BLE
    FullRadar -. "BLE / Bridge" .-> BLE
    Cam --> VisionAI
    Cam --> VideoPro
    BLE --> RustCore
    VisionAI --> RustCore
    VisionAI --> VideoPro
    RustCore --> VideoPro
    RustCore --> Coach
    BLE --> Course
    GPS --> Course
    Course --> Coach
    Coach <--> LocalDB
    Course <--> LocalDB
    VideoPro <--> LocalDB
    Fixtures --> SimHarness
    Schemas -. "Validation Formelle" .-> SimHarness
    SimHarness --> RustCore
```

---

## 4. Référentiel Spatial & Conventions de Coordonnées 3D

Unités SI, repères orthonormés directs (règle de la main droite) partagés par tous les modules et la CAO B-Rep :

### 4.1 Repère Monde Terrain ($\mathcal{R}_{\text{world}} = (O_{\text{ball}}, \vec{X}_w, \vec{Y}_w, \vec{Z}_w)$)
- **Origine $O_{\text{ball}} = (0, 0, 0)$** : Centre de la balle à l'adresse (ou point d'adresse de la tête de club en `Dry Swing`).
- **Axe $+\vec{X}_w$ (Ligne de cible)** : Horizontal, de la balle vers la cible.
- **Axe $+\vec{Y}_w$ (Latéral)** : Horizontal, perpendiculaire à la ligne de cible, pointant vers la droite de la cible pour un droitier (déviation positive = *push/slice* à droite).
- **Axe $+\vec{Z}_w$ (Zénith)** : Vertical ascendant, opposé à $\vec{g} = (0, 0, -9.80665\text{ m/s}^2)$.

### 4.2 Repère Local Club & Capteur Butt-Cap ($\mathcal{R}_{\text{club}} = (O_{\text{butt}}, \vec{x}_c, \vec{y}_c, \vec{z}_c)$)
- **Origine $O_{\text{butt}}$ ($s = 0$)** : Centre sensible du `LSM6DS3TR-C` verrouillé dans la `Keyed Butt-Cap Mount`.
- **Axe $+\vec{z}_c$ (Axial Shaft)** : Aligné avec le shaft, de la tête de club vers le sommet du grip ($s = 0$).
- **Axe $+\vec{x}_c$ (Normale Face / Leading Edge Normal)** : Indexé mécaniquement par la flèche **`▲ FACE`** et le détrompeur en « D » dans la direction normale à la face (convention **strictement identique** en CAO, firmware et `imu-engine`).
- **Axe $+\vec{y}_c = \vec{z}_c \times \vec{x}_c$ (Toe-to-Heel)** : Dans le plan de la face, de la pointe (*toe*) vers le talon (*heel*) pour un droitier.

---

## 5. Stack Technique Normative (100 % On-Device, Zéro TTS)

| Module | Langage & Runtime | Responsabilité Normative |
| :--- | :--- | :--- |
| `src/imu-engine` | **Rust 2024** (natif FFI `.so`/`.a` + WASM) | Décodage trames BLE XIAO 24 octets, Auto-ID 4 bits, tare gravitaire 6-DoF réelle, séparation `ball_strike` / `dry_swing`, signature d'impact, modèle shaft + provenance `MetricProvenance`. |
| `src/ballistic-core` | **Rust 2024** (natif FFI + WASM) | Fusion multi-sources par palier (`TIER_1` $\rightarrow$ `TIER_3B`), contrat `RadarProvider`, RK4 6-DDL ($\Delta t = 1\text{ ms}$), `tour_ball` vs `range_ball`, `Dry Swing`. |
| `src/video-sync` | **TypeScript** (+ C++ JSI Frame Processors mobile) | Capture 60–240 FPS, calibration spatiale, sync `Impact Sync Anchor` (audio technique muet), découpage **P1–P10**, tracés pro 2D/3D et comparaison synchronisée. |
| `src/bag-scanner` | **TypeScript** + Modèles On-Device (`YOLOv11n`, `PaddleOCR-v4`, `MobileNetV3-Small`) | Onboarding sac **100 % visuel & tactile (sans TTS)**, détection tête/shaft/matériau, `ClubPhysicsCatalog` et liaison `mount_slot_id`. |
| `src/coach-engine` *(nouveau)* | **TypeScript** (règles biomécaniques déterministes + historique local) | Diagnostic causes racines, priorisation (1–2 focus max), drills, analyse complète de séance de practice et suivi longitudinal (sans TTS). |
| `src/course-tracker` *(nouveau)* | **TypeScript** (BLE Auto-ID + GPS mobile) | Mode partie sur parcours : détection auto club, filtrage coups d'essai (`dry_swing`), distances GPS réelles, score auto, FIR/GIR/Putts et **Strokes Gained**. |
| `src/sim-harness` | **TypeScript / Rust CLI** | Exécuteur CI/CD déterministe validant les schémas JSON 2020-12 et les tolérances de non-régression logicielle hors-ligne. |
| `src/client-app` & `apps/mobile` | **React Native (New Architecture JSI) + Skia 120Hz + VisionCamera v4 + Victory Native XL + Three.js** | Application mobile Android/iOS silencieuse et visuelle unifiant Studio Vidéo Pro, Practice & Coach, Mode Parcours GPS et gestion Capteurs/Batterie. |
| `hardware/cad` | **Python `build123d` / `CadQuery` (B-Rep OpenCASCADE)** | Génération paramétrique `.step` + `.stl` du boîtier 2 demi-coques et de l'embase club (+ import Blender optionnel pour rendus). |
| `hardware/firmware` | **C++ / nRF52840 (Seeed XIAO Sense)** | Lecture FIFO matérielle `LSM6DS3TR-C` $1660\text{ Hz}$, micro PDM muet, Wake-on-Use (`GPIOTE` + `INT1`), BLE 2M PHY, charge `BQ25101` $50\text{ mA}$. |

---

## 6. Exigences Normatives d'Architecture (`REQ-ARCH-*`)

### `REQ-ARCH-001` — Fonctionnement Incrémental sur 5 Paliers (`Sensor Tier`)
> **When** une session est démarrée, **the system shall** détecter les capteurs connectés et activer automatiquement le palier correspondant (`TIER_1_SMARTPHONE`, `TIER_2_IMU_GRIP`, `TIER_3A_DOPPLER_1D`, `TIER_3B_FULL_RADAR` ou `TIER_4_DUAL_CAMERA`) sans bloquer l'utilisateur lorsqu'un capteur optionnel est absent.

### `REQ-ARCH-002` — Transparence Obligatoire `PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`
> **When** une métrique biomécanique, balistique ou de parcours est produite, **the system shall** l'accompagner d'un objet `MetricProvenance` déclarant sa source, son `accuracy_mode` (`PRECISE_MEASURED` ou `TOLERANT_ESTIMATED`), son enveloppe d'incertitude terrain réaliste et son score de confiance.

### `REQ-ARCH-003` — Expérience 100 % Visuelle & Silencieuse (Zéro Synthèse Vocale TTS)
> **While** l'utilisateur utilise `client-app` (onboarding du sac, analyse vidéo, séance de practice, coaching ou partie sur parcours), **the system shall** présenter toutes les consignes et diagnostics uniquement par interface visuelle/tactile (avec retours haptiques ou bips discrets optionnels) et **shall not** générer de synthèse vocale TTS.

### `REQ-ARCH-004` — Déterminisme Multi-Plateforme & Validation Stricte des Contrats
> **When** les moteurs `imu-engine` et `ballistic-core` traitent une fixture conforme à `schemas/*.schema.json`, **the system shall** produire des résultats identiques à $\le 10^{-6}$ près en `f64` entre natif CI et mobile FFI/WASM, et rejeter tout payload non conforme aux schémas JSON Draft 2020-12.

### `REQ-ARCH-006` — Vol de Balle « Indicatif » sans Radar (ADR-0008)
> **While** aucun radar (`TIER_3A_DOPPLER_1D` ou `TIER_3B_FULL_RADAR`) n'est connecté, **the system shall** produire la vitesse de balle, le smash factor, le spin et le carry uniquement en `TOLERANT_ESTIMATED` avec une enveloppe réaliste (carry $\pm 10\text{–}15\%$), et les afficher avec un badge **« Indicatif »** distinct du badge « Estimé », sans jamais les présenter comme une mesure.

### `REQ-ARCH-005` — Gouvernance SDD Zéro Dérive
> **If** une modification fonctionnelle, physique ou mécanique est introduite, **then the system shall** mettre à jour en priorité `specs/`, `docs/adr/`, `GLOSSARY.md` et `schemas/` avant l'implémentation dans `src/` ou `hardware/`.

---

## 7. Matrice Globale des 10 Documents Normatifs

| Document | Domaine couvert | Identifiants `REQ-*` |
| :--- | :--- | :--- |
| [00-architecture.md](./00-architecture.md) | Vision 7 piliers, paliers incrémentaux, périmètre V1, `MetricProvenance`, repères 3D, stack 100 % On-Device | `REQ-ARCH-001` à `006` |
| [01-hardware-imu-shaft.md](./01-hardware-imu-shaft.md) | `XIAO BLE nRF52840 Sense`, firmware FIFO 1 kHz, Auto-ID 4 bits, **CAO B-Rep `build123d`**, limites physiques réelles | `REQ-IMU-001` à `017` |
| [02-video-sync-calibration.md](./02-video-sync-calibration.md) | **Analyse Vidéo Pro** (60–240 FPS, P1–P10, tracés 2D/3D, comparaison synchronisée, sync audio muet) | `REQ-SYNC-001` à `016` |
| [03-bag-scanner-ai.md](./03-bag-scanner-ai.md) | Saisie du sac **par série** (catalogue embarqué, caméra en raccourci, ADR-0010), sans TTS, `ClubPhysicsCatalog` | `REQ-BAG-001` à `012` (`008` retirée) |
| [04-ballistic-engine.md](./04-ballistic-engine.md) | Fusion multi-sources, **Radar Doppler 1D (3A)** vs **Vrai Radar (3B)**, RK4 6-DDL, `tour_ball`/`range_ball` | `REQ-BAL-001` à `007` |
| [05-simulation-harness.md](./05-simulation-harness.md) | Replay CI/CD déterministe, séparation **tolérances CI** vs **incertitudes physiques terrain** | `REQ-SIM-001` à `009` |
| [06-api-contracts.md](./06-api-contracts.md) | Schémas JSON Draft 2020-12, FFI/WASM, spécification UI mobile silencieuse (`Précis`/`Tolérant`) | `REQ-API-001` à `005` |
| [07-coach-and-practice-analytics.md](./07-coach-and-practice-analytics.md) | **Coach IA causes racines**, priorisation, drills, analyse de séance de practice & progression | `REQ-COACH-001` à `006` |
| [08-on-course-game-tracker.md](./08-on-course-game-tracker.md) | **Mode Parcours GPS**, auto-club, filtrage coups d'essai, score auto, **Strokes Gained** | `REQ-COURSE-001` à `006` |
| [09-market-benchmark-and-roadmap.md](./09-market-benchmark-and-roadmap.md) | **Benchmark 6 familles du marché**, matrice complète Métrique $\times$ Palier (`Précis`/`Tolérant`), roadmap | Informatif & Stratégique |

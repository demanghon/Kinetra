# 05 — Harnais de Simulation Déterministe, Tolérances CI vs Précision Terrain (`sim-harness`)

- **Statut :** Normatif (Phase 2 — Clarification Non-Régression CI vs Incertitude Physique)
- **Version :** 2.0.0
- **Module cible :** `src/sim-harness` (TypeScript / Rust CLI)
- **Schéma associé :** [simulation-fixture.schema.json](../schemas/simulation-fixture.schema.json)
- **Répertoire des datasets :** `fixtures/simulation/`

---

## 1. Distinction Fondamentale : Non-Régression Logicielle CI vs Précision Physique Terrain

Pour éviter toute confusion entre qualité algorithmique et limites physiques des capteurs ([ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)), Kinetra sépare strictement **deux notions** :

1. **Tolérances de Non-Régression Logicielle (CI/CD `sim-harness`)** :
   - Vérifient que, pour une même fixture d'entrée déterministe dans `fixtures/simulation/`, une évolution du code Rust/TS ne fait pas dériver les calculs mathématiques au-delà d'une borne serrée (ex. $\pm 0.30^\circ$, $\pm 0.50\text{ m}$, $\le 10^{-6}$ entre natif et WASM).
   - Ce sont des **garde-fous logiciels**, **jamais** des promesses de précision physique sur le terrain.
2. **Enveloppes d'Incertitude Physique Terrain (`MetricProvenance`)** :
   - Décrivent l'erreur réelle attendue par rapport à un étalon de référence (ex. TrackMan / spray de face / télémètre GPS) selon le **`Sensor Tier`** actif (`TIER_1` $\rightarrow$ `TIER_3B`), et sont **validées expérimentalement sur banc terrain** (swings réels enregistrés avec vérité terrain).

| Métrique | Tolérance CI/CD *(Non-régression logicielle)* | Incertitude Terrain Palier 2 *(IMU + Vidéo)* | Incertitude Terrain Palier 3A *(+ Doppler 1D)* | Incertitude Terrain Palier 3B *(+ Vrai Radar)* |
| :--- | :--- | :--- | :--- | :--- |
| **Offset Sync `Impact Sync Anchor`** | $\le \pm 1.5\text{ ms}$ (`ball_strike`) | $\pm 2.0\text{ ms}$ (`PRECISE_MEASURED`) | $\pm 2.0\text{ ms}$ (`PRECISE_MEASURED`) | $\pm 2.0\text{ ms}$ (`PRECISE_MEASURED`) |
| **Vitesse tête de club ($V_{\text{head}}$)** | $\le \pm 0.25\text{ m/s}$ | $\pm 3\text{–}5\%$ (`TOLERANT_ESTIMATED`) | $\pm 1\text{–}2\%$ (`PRECISE_MEASURED`) | $\pm 1\%$ (`PRECISE_MEASURED`) |
| **Angle de face compensé** | $\le \pm 0.30^\circ$ | $\pm 1.5\text{–}3.0^\circ$ absolu (`TOLERANT_ESTIMATED`) | $\pm 1.5\text{–}3.0^\circ$ (`TOLERANT_ESTIMATED`) | $\pm 0.5\text{–}1.0^\circ$ *(si radar club)* |
| **Zone de frappe face** | $\le \pm 3.5\text{ mm}$ *(sur fixture synthétique)* | Qualitatif `toe/center/heel` calibré (`TOLERANT_ESTIMATED`) | Qualitatif `toe/center/heel` (`TOLERANT_ESTIMATED`) | Qualitatif / optique |
| **Carry Practice ($X_{\text{carry}}$)** | $\le \pm 0.50\text{ m}$ *(reproductibilité RK4)* | $\pm 8\text{–}12\%$ (`TOLERANT_ESTIMATED`) | $\pm 4\text{–}6\%$ (`TOLERANT_ESTIMATED`) | $\pm 1.5\text{–}3\%$ (`PRECISE_MEASURED`) |
| **Distance Réelle Parcours (GPS)** | $\le \pm 0.50\text{ m}$ *(formule géodésique)* | $\pm 3\text{–}5\text{ m}$ (`PRECISE_MEASURED` GPS) | — | — |

---

## 2. Catalogue des Scénarios de Simulation (`fixtures/simulation/`)

### 2.1 Scénarios Existants (Paliers 1 & 2)
| ID Scénario | Couverture |
| :--- | :--- |
| `01-driver-graphite-regular-tour-ball` | Palier 2 (IMU + DTL 120 FPS), Driver Graphite R, `tour_ball`, frappe `center`. |
| `02-iron7-steel-stiff-range-ball` | Palier 2 (IMU + DTL 60 FPS), Fer 7 Acier S, `range_ball` + `tour_ball_equivalent_carry_m`. |
| `03-driver-dry-swing-no-ball` | Détection `Dry Swing` (aucune saturation $16\,g$), sync *Low Point*, trajectoire virtuelle. |
| `04-single-face-on-toe-strike` | Mode `face_on` (100 % IMU), détection qualitative `toe` strike + *gear effect*. |

### 2.2 Nouveaux Scénarios à Ajouter (Phase 2 — Couverture Complète 7 Piliers)
| ID Scénario prévu | Couverture |
| :--- | :--- |
| `05-iron7-doppler-1d-hybrid` | **Palier 3A** : Doppler 1D ($V_{\text{rad}}, V_{\text{head}}$ `PRECISE_MEASURED`) + correction cosinus DTL + provenance mixte. |
| `06-practice-session-coach-progression` | **Coach & Practice** : séance de 15 coups (Fer 7 + Driver) vérifiant l'identification de la cause racine #1 (*early release / manque transfert bassin*) et la dérive de fatigue. |
| `07-on-course-9holes-gps-auto-club` | **Mode Parcours** : 9 trous GPS avec 18 coups d'essai (`dry_swing`) automatiquement rejetés, calcul auto du score, FIR/GIR/Putts et **Strokes Gained**. |

---

## 3. Exigences Normatives (`REQ-SIM-*`)

### `REQ-SIM-001` — Exécution 100 % Hors-Ligne & Déterministe
> **When** la CI/CD exécute `sim-harness`, **the system shall** rejouer l'ensemble des scénarios `fixtures/simulation/` hors-ligne sans matériel BLE, radar, GPS ni caméra.

### `REQ-SIM-002` — Validation Préalable des Contrats JSON Schema 2020-12
> **Before** d'exécuter un scénario, **the system shall** valider tous ses fichiers contre `schemas/*.schema.json` et échouer immédiatement en cas de non-conformité.

### `REQ-SIM-003` — Vérification des Tolérances de Non-Régression & des Badges `MetricProvenance`
> **When** un scénario se termine, **the system shall** vérifier à la fois les tolérances numériques de non-régression de `expected_outcomes.json` **et** l'exactitude des étiquettes `accuracy_mode` (`PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`) attendues pour le `Sensor Tier` testé.

### `REQ-SIM-004` — Intégration Progressive de Données Terrain Réelles (Golden Real Traces)
> **When** des traces terrain réelles (XIAO FIFO 1 kHz + vidéos + vérité terrain spray/télémètre/radar) sont capturées, **the system shall** permettre leur archivage en fixtures de calibration pour mesurer l'écart terrain réel par rapport aux enveloppes déclarées.

# 04 — Moteur Balistique, Fusion Multi-Sources Incrémentale & Paliers Radar 3A / 3B (`ballistic-core`)

- **Statut :** Normatif (Phase 2 — Paliers Incrémentaux & Contrat `Précis` vs `Tolérant`)
- **Version :** 2.0.0
- **Module cible :** `src/ballistic-core` (Rust FFI natif & WebAssembly)
- **Schémas associés :** [ballistic-trajectory.schema.json](../schemas/ballistic-trajectory.schema.json), [ball-profile.schema.json](../schemas/ball-profile.schema.json) (+ futur `radar-telemetry.schema.json`)
- **ADRs liés :** [ADR-0002](../docs/adr/0002-rust-wasm-deterministic-physics-core.md), [ADR-0003](../docs/adr/0003-single-smartphone-v1-and-16g-impact-signature.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)

---

## 1. Principe de Fusion Incrémentale (Paliers 1 $\rightarrow$ 2 $\rightarrow$ 3A $\rightarrow$ 3B)

`ballistic-core` ne suppose plus qu'un seul jeu de capteurs existe : il consomme une enveloppe d'entrées optionnelles (`imu_analysis?`, `dtl_launch_window?`, `radar_measurement?`) et sélectionne automatiquement la loi de fusion adaptée au **`Sensor Tier`** actif, tout en taguant chaque grandeur produite en **`PRECISE_MEASURED`** ou **`TOLERANT_ESTIMATED`**.

### 1.1 Architecture `RadarProvider` : Palier 3A (Doppler 1D) vs Palier 3B (Vrai Radar Launch Monitor)

| Dimension | **Palier 3A — Radar Doppler 1D** *(Étape 1 économique)* | **Palier 3B — Vrai Launch Monitor Radar / Hybride** *(Étape 2 haute précision)* |
| :--- | :--- | :--- |
| **Exemples matériels** | Module Doppler CW/FMCW $24\text{ GHz}$ DIY (ex. CDM324 / OPS241 / HLK-LD24xx + MCU BLE) ou pocket radar mono-antenne (ex. PRGR / Swing Caddie basique). | Launch monitor radar multi-antennes / MIMO ou hybride radar+caméra (ex. Garmin R10, FlightScope Mevo+, Rapsodo MLM2PRO, TrackMan/FullSwing via bridge). |
| **Ordre de coût** | $\sim 25\text{–}150\text{ €}$ | $\sim 550\text{–}2\,500\text{ €}$ |
| **Mesuré directement (`PRECISE_MEASURED`)** | **Vitesse radiale balle ($V_{\text{ball}}$)** (corrigée du cosinus d'angle de lancement $\cos\theta$ via DTL/IMU) + **Vitesse tête de club ($V_{\text{head}}$)** $\implies$ **Smash Factor exact** ($\pm 0.02$). | **$V_{\text{ball}}$** ($\pm 0.3\text{ m/s}$), **$V_{\text{head}}$**, **Angles de lancement 3D** ($\theta_{\text{launch}}, \phi_{\text{launch}}$ à $\pm 0.5^\circ$), **Spin** (directement mesuré sur Mevo+ Pro / MLM2PRO / TrackMan, ou estimé haute précision sur R10) $\implies$ **Carry & Dispersion précis**. |
| **Non mesuré (reste fusionné/estimé)** | Angles de lancement 3D ($\theta, \phi$ fournis par caméra DTL ou IMU), **Backspin & Sidespin** (inférés par modèle `Spin Loft` + `Ball Profile`), trajectoire latérale fine. | Aucun manque majeur sur la balistique (les données corporelles 3D et l'Auto-ID/parcours restent apportés par Smartphone + IMU). |
| **Gain réel sur la précision du Carry** | Fait chuter l'erreur carry de **$\pm 8\text{–}12\%$** (Palier 2) à **$\pm 4\text{–}6\%$** en éliminant la plus grosse source d'erreur (la vitesse initiale de balle et le Smash Factor réel). | Fait chuter l'erreur carry à **$\pm 1.5\text{–}3\%$** (soit $\sim \pm 2\text{–}4\text{ m}$ au fer 7 / driver) et rend fiable la mesure de la courbure latérale (*draw/fade/slice*) grâce au spin axis. |
| **Intérêt stratégique** | **Meilleur ratio précision / euro** pour valider le moteur balistique, mesurer objectivement la progression de vitesse/Smash Factor et calibrer le modèle IMU. | **Justifié plus tard** si besoin de simuler des coups précis en filet/intérieur, travailler le contrôle exact du spin aux wedges ou obtenir une dispersion latérale fidèle sans voir le vol réel. |

---

## 2. Matrice des Sources & Enveloppes de Précision Terrain par Palier

| Métrique Balistique | Palier 1 (Smartphone DTL) | Palier 2 (+ IMU Grip) | Palier 3A (+ Doppler 1D) | Palier 3B (+ Vrai Radar) |
| :--- | :--- | :--- | :--- | :--- |
| **Vitesse tête de club ($V_{\text{head}}$)** | *N/A* (ou très approximatif) | `TOLERANT_ESTIMATED` ($\pm 3\text{–}5\%$) | **`PRECISE_MEASURED`** ($\pm 1\text{–}2\%$) | **`PRECISE_MEASURED`** ($\pm 1\%$) |
| **Vitesse de balle ($V_{\text{ball}}$)** | `TOLERANT_ESTIMATED` ($\pm 10\text{–}15\%$) | `TOLERANT_ESTIMATED` ($\pm 5\text{–}8\%$) | **`PRECISE_MEASURED`** ($\pm 1\text{–}2\%$) | **`PRECISE_MEASURED`** ($\pm 0.5\text{–}1\%$) |
| **Smash Factor** | *N/A* | `TOLERANT_ESTIMATED` ($\pm 0.06$) | **`PRECISE_MEASURED`** ($\pm 0.02$) | **`PRECISE_MEASURED`** ($\pm 0.01$) |
| **Angle de lancement ($\theta_{\text{launch}}, \phi_{\text{launch}}$)** | `TOLERANT_ESTIMATED` ($\pm 2^\circ$ si $\ge 120\text{ FPS}$) | `TOLERANT_ESTIMATED` ($\pm 1.5\text{–}2.5^\circ$ fusion DTL+IMU) | `TOLERANT_ESTIMATED` ($\pm 1.5\text{–}2^\circ$ via DTL+IMU) | **`PRECISE_MEASURED`** ($\pm 0.3\text{–}0.6^\circ$) |
| **Backspin / Sidespin** | *Non mesurable* | `TOLERANT_ESTIMATED` ($\pm 800\text{–}1500\text{ rpm}$) | `TOLERANT_ESTIMATED` ($\pm 700\text{–}1200\text{ rpm}$) | **`PRECISE_MEASURED`** ($\pm 150\text{–}300\text{ rpm}$ si radar spin) |
| **Distance Carry (Practice)** | *Non fiable seul* | `TOLERANT_ESTIMATED` ($\pm 8\text{–}12\%$) | `TOLERANT_ESTIMATED` ($\pm 4\text{–}6\%$) | **`PRECISE_MEASURED`** ($\pm 1.5\text{–}3\%$) |
| **Distance Réelle Jouée (Parcours)** | **`PRECISE_MEASURED` via GPS** ($\pm 3\text{–}5\text{ m}$) | **`PRECISE_MEASURED` via GPS + Auto-Club** ($\pm 3\text{–}5\text{ m}$) | *(Usage practice)* | *(Usage practice)* |

---

## 3. Lois de Fusion & Correction Cosinus Doppler (Palier 3A)

1. **Priorité de fusion par grandeur** :
   - **Vitesse balle $V_{\text{ball},0}$** : `FULL_RADAR` $>$ `DOPPLER_1D_RADAR` (corrigé cosinus) $>$ `HYBRID_IMU_DTL` $>$ `IMU_ONLY`.
   - **Correction cosinus en Palier 3A** : un radar Doppler 1D placé dans l'axe cible mesure la composante radiale $V_{\text{rad}} = V_{\text{ball},0} \cdot \cos(\theta_{\text{launch}}) \cdot \cos(\phi_{\text{launch}})$. `ballistic-core` restitue la norme 3D exacte :
     $$V_{\text{ball},0} = \frac{V_{\text{rad}}}{\cos(\theta_{\text{launch,est}}) \cdot \cos(\phi_{\text{launch,est}})}$$
     avec $\theta_{\text{launch,est}}$ issu en priorité de la fenêtre vidéo DTL (`launch_visibility_confidence >= 0.50`), sinon de l'IMU.
   - **Angles de lancement $(\theta, \phi)$** : `FULL_RADAR` $>$ fusion pondérée `DTL + IMU` ($w_{\text{vid}} = 0.70 \cdot \text{confidence}_{\text{video}}$) $>$ `IMU_ONLY`.
   - **Spin $(\omega_{\text{back}}, \omega_{\text{side}})$** : `FULL_RADAR` (si capteur spin direct présent) $>$ modèle physique `Spin Loft` + `Gear Effect` + `Ball Profile` (`TOLERANT_ESTIMATED`).

---

## 4. Profils de Balles (`tour_ball` vs `range_ball`), Intégrateur RK4 & `Dry Swing`

### 4.1 Profils de Balles (`ball-profile.schema.json`)
| Paramètre | **`tour_ball` (ex. Pro V1)** | **`range_ball` (Practice 2 pièces)** |
| :--- | :--- | :--- |
| Masse / Diamètre | $45.93\text{ g}$ / $42.67\text{ mm}$ | $45.60\text{ g}$ / $42.70\text{ mm}$ |
| $e_{\text{COR}}$ nominal | $0.825$ | $0.765$ |
| Facteur spin ($k_{\text{spin}}$) | $1.00$ | $0.84$ (fers) / $1.08$ (driver) |
| Multiplicateurs $m_{C_D}$ / $m_{C_L}$ | $1.00$ / $1.00$ | $1.08$ / $0.94$ |

En practice avec `range_ball`, `ballistic-core` fournit la trajectoire réelle de la balle de practice **et** l'équivalent parcours `tour_ball_equivalent_carry_m`.

### 4.2 Intégrateur Aérodynamique RK4 6-DDL ($\Delta t = 1\text{ ms}$)
$$m_{\text{ball}} \frac{d\vec{v}}{dt} = m_{\text{ball}} \vec{g} + \vec{F}_{\text{drag}}(\vec{v}_{\text{rel}}, \vec{\omega}) + \vec{F}_{\text{magnus}}(\vec{v}_{\text{rel}}, \vec{\omega})$$
avec décroissance exponentielle du spin ($\tau_{\text{spin}} = 28.0\text{ s}$), vent 3D, altitude/température, interpolation linéaire du *carry* ($Z = 0$) et modèle rebond/roule (*spin-back* inclus).

### 4.3 Mode `Dry Swing` (Sans Balle)
- En **Practice**, retourne les métriques cinématiques sans erreur d'impact manquant, et simule optionnellement une trajectoire virtuelle centrée explicitement taguée `is_virtual_ball: true` et `TOLERANT_ESTIMATED`.
- En **Mode Parcours**, ne génère aucune trajectoire ni coup comptabilisé (voir [08-on-course-game-tracker.md](./08-on-course-game-tracker.md)).

---

## 5. Exigences Normatives (`REQ-BAL-*`)

### `REQ-BAL-001` — Fusion Hiérarchique Multi-Paliers (`TIER_1` $\rightarrow$ `TIER_3B`)
> **When** `ballistic-core` reçoit les données disponibles d'un swing (`imu_analysis?`, `dtl_launch_window?`, `radar_measurement?`), **the system shall** sélectionner automatiquement la meilleure source par grandeur physique et attacher un objet `MetricProvenance` (`PRECISE_MEASURED` ou `TOLERANT_ESTIMATED`) à chaque métrique de lancement et de vol.

### `REQ-BAL-002` — Support du Radar Doppler 1D (Palier 3A) avec Correction Cosinus
> **When** un `RadarProvider` de type `DOPPLER_1D_RADAR` fournit une vitesse radiale $V_{\text{rad}}$ (et optionnellement $V_{\text{head}}$), **the system shall** corriger $V_{\text{ball},0}$ par $\cos(\theta_{\text{launch}}) \cdot \cos(\phi_{\text{launch}})$ à partir de la caméra DTL ou de l'IMU, marquer `ball_speed_mps`, `clubhead_speed_mps` et `smash_factor` en `PRECISE_MEASURED`, et conserver `spin` et `carry_distance_m` en `TOLERANT_ESTIMATED` avec l'enveloppe réduite ($\pm 4\text{–}6\%$).

### `REQ-BAL-003` — Support du Vrai Launch Monitor Radar (Palier 3B)
> **When** un `RadarProvider` de type `FULL_RADAR` fournit le vecteur 3D $(V_{\text{ball}}, \theta_{\text{launch}}, \phi_{\text{launch}})$ et un spin mesuré (`spin_measured: true`), **the system shall** utiliser directement ces grandeurs comme entrées de l'intégrateur RK4 et marquer `launch_conditions` et `carry_distance_m` en `PRECISE_MEASURED`.

### `REQ-BAL-004` — Mode Autonome `Face-On` ou Occlusion DTL (Palier 2)
> **If** aucun radar n'est connecté et la session est en mode `face_on` (ou `launch_visibility_confidence < 0.50`), **then the system shall** estimer les conditions de départ depuis `imu-engine` seul et marquer toutes les sorties balistiques en `TOLERANT_ESTIMATED`.

### `REQ-BAL-005` — Différenciation `tour_ball` vs `range_ball`
> **When** `ballistic-core` simule un vol, **the system shall** appliquer les constantes du `Ball Profile` actif et fournir `tour_ball_equivalent_carry_m` lorsque `ball_type == "range_ball"`.

### `REQ-BAL-006` — Intégration RK4 Déterministe ($\Delta t = 1\text{ ms}$) & Export $50\text{ Hz}$
> **When** une trajectoire est calculée, **the system shall** exécuter RK4 à pas fixe $1\text{ ms}$ jusqu'à l'arrêt complet et exporter la courbe à $50\text{ Hz}$ conforme à `ballistic-trajectory.schema.json`.

### `REQ-BAL-007` — Support Natif `Dry Swing`
> **When** l'entrée est `dry_swing`, **the system shall** retourner un résultat valide avec `is_dry_swing: true` sans erreur d'impact manquant (et `is_virtual_ball: true` si la prévisualisation virtuelle est demandée).

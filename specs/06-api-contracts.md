# 06 — Contrats d'API, Schémas JSON & Expérience Mobile Visuelle Silencieuse (`schemas/` & `client-app`)

- **Statut :** Normatif (Phase 2 — 100 % React Native On-Device, Zéro TTS, Badges `Précis`/`Tolérant`)
- **Version :** 2.0.0
- **Modules cibles :** Tous les modules (`imu-engine`, `ballistic-core`, `video-sync`, `bag-scanner`, `coach-engine`, `course-tracker`, `sim-harness`, `client-app`)
- **ADRs liés :** [ADR-0001](../docs/adr/0001-sdd-normative-ears-and-json-schema.md), [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)

---

## 1. Inventaire Normatif des Schémas (`schemas/*.schema.json`, Draft 2020-12)

### 1.1 Schémas Existants (à enrichir avec `MetricProvenance` & sans TTS)
| Schéma | Rôle du Contrat | Évolutions v2 |
| :--- | :--- | :--- |
| [club-profile.schema.json](../schemas/club-profile.schema.json) | Profil club, `ClubPhysicsCatalog`, `mount_slot_id` (`1..14`), calibration offset | Ajout des distances réelles GPS apprises sur parcours (`on_course_gapping_m`). |
| [ball-profile.schema.json](../schemas/ball-profile.schema.json) | Propriétés `tour_ball` vs `range_ball` | Inchangé. |
| [imu-telemetry.schema.json](../schemas/imu-telemetry.schema.json) | Burst 1000 Hz, signature d'impact, statut batterie/charge | Ajout drapeau `gyro_saturated_any` et bloc `MetricProvenance`. |
| [video-sync-session.schema.json](../schemas/video-sync-session.schema.json) | Session vidéo, calibration, `Impact Sync Anchor`, squelette 3D | Ajout indexation **`swing_phases_p1_p10`** et métriques pro (*early extension*, *spine angle*, *pelvic shift*, *shaft lean*). |
| [bag-scanner.schema.json](../schemas/bag-scanner.schema.json) | Machine à états onboarding visuel | **Suppression du champ vocal `tts_utterance_fr`**, remplacé par `visual_prompt_fr` + `haptic_cue`. |
| [ballistic-trajectory.schema.json](../schemas/ballistic-trajectory.schema.json) | Fusion multi-sources, RK4 50 Hz, carry, roule | Ajout `active_sensor_tier`, `metric_provenance` par grandeur (`PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`). |
| [simulation-fixture.schema.json](../schemas/simulation-fixture.schema.json) | Manifests & assertions CI/CD | Ajout assertions sur `accuracy_mode` et champs radar/coach/parcours optionnels. |

### 1.2 Nouveaux Schémas Créés (Phase 2 — 11 Schémas Canoniques au Total)
| Nouveau Schéma | Producteur | Consommateur(s) | Rôle du Contrat |
| :--- | :--- | :--- | :--- |
| [metric-provenance.schema.json](../schemas/metric-provenance.schema.json) | Tous les moteurs | Tous les modules & UI | Contrat transversal réutilisable (`$ref`) de provenance, mode `PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`, incertitude et confiance. |
| [radar-telemetry.schema.json](../schemas/radar-telemetry.schema.json) | Adaptateur `RadarProvider` (3A / 3B) | `ballistic-core`, `sim-harness`, `client-app` | Contrat unifié pour Radar Doppler 1D (vitesse radiale) et Launch Monitor Radar 3D (angles + spin). |
| [coach-analytics.schema.json](../schemas/coach-analytics.schema.json) | `coach-engine` | `client-app`, `sim-harness` | Diagnostic causes racines, priorités actives (max 2), drills, bilan de séance de practice et tendances longitudinales (zéro TTS). |
| [course-round.schema.json](../schemas/course-round.schema.json) | `course-tracker` | `coach-engine`, `client-app`, `sim-harness` | Partie sur parcours : trous, coups GPS validés, coups d'essai rejetés, score auto, FIR/GIR/Putts et **Strokes Gained**. |

---

## 2. Interfaces Natif FFI / WASM (`imu-engine` & `ballistic-core`)

Les moteurs Rust compilent en bibliothèques natives Android (`.so`) / iOS (`.a`) appelées via JSI/FFI ($< 0.5\text{ ms}$) et en `wasm32-unknown-unknown` :
1. `analyze_imu_swing(burst_json: &str, club_profile_json: &str) -> Result<String, KinetraError>`
2. `compute_ballistic_flight(imu_analysis_json: Option<&str>, video_sync_json: Option<&str>, radar_json: Option<&str>, ball_profile_json: &str) -> Result<String, KinetraError>`
3. `verify_address_tare(stream_window_json: &str, nominal_offset_deg: f64) -> Result<String, KinetraError>`

---

## 3. Spécification de l'Application Mobile (`src/client-app` / `apps/mobile`)

Stack unique : **React Native (New Architecture JSI) + Skia 120 Hz + Victory Native XL + VisionCamera v4 + Three.js (`@react-three/fiber`)**, **100 % On-Device et silencieuse (aucun moteur TTS, aucun backend obligatoire)**.

### Les 4 Écrans Principaux
1. **Studio Vidéo Pro (Palier 1+)** :
   - Capture 60–240 FPS shutter court, niveau à bulle AR, auto-clip.
   - Lecteur image par image Skia $120\text{ Hz}$ avec saut direct **`P1` $\rightarrow$ `P10`**, palette de tracés vectoriels, squelette/plans automatiques et comparaison **Côte à Côte / Ghost Overlay** synchronisée sur `P7` ($t = 0$).
2. **Practice & Télémétrie (Paliers 1 $\rightarrow$ 3B)** :
   - En-tête permanent affichant le **`Sensor Tier` actif**, le club détecté (`mount_slot_id`), et le widget batterie/charge `BQ25101` (`battery_percent`, `charging_state`, `estimated_minutes_to_full`, alerte `SWITCH_OFF_DURING_CHARGE_WARNING`).
   - Cartes de métriques avec **badge visuel explicite `Précis` vs `Tolérant (±)`**, courbes synchronisées Victory Native XL ($120\text{ Hz}$) et vue 3D trajectoire (avec courbe pointillée `tour_ball` en mode practice).
3. **Coach & Progression (100 % Visuel/Texte, Zéro TTS)** :
   - Carte **Priorité #1 actuelle** (cause racine illustrée sur tes arrêts sur image P4/P7 + drill concret).
   - Bilan de séance de practice (tableaux dispersion par club, régularité, fatigue) et graphiques de progression multi-séances.
4. **Parcours & Partie GPS (`On-Course Round`)** :
   - Vue carte satellite / trou en cours, club auto-détecté en temps réel, compteur discret des coups validés (coups d'essai filtrés automatiquement), carte de score auto-remplie, distances GPS par club et résumé **Strokes Gained** fin de partie.

---

## 4. Codes d'Erreur Normalisés

| Code d'Erreur | Module Émetteur | Signification & Action UI Visuelle |
| :--- | :--- | :--- |
| `ERR_SCHEMA_VALIDATION_FAILED` | Tous | Payload non conforme JSON Schema Draft 2020-12. |
| `ERR_MOUNT_NOT_LOCKED` | `imu-engine` | Capteur déclipsé (`mount_slot_id == 0`). |
| `ERR_MOUNT_MISALIGNED_REPOSITION_REQUIRED` | `imu-engine` | Offset de pose embase $> \pm 12.0^\circ$ $\implies$ invite visuelle de réalignement. |
| `ERR_ADDRESS_TARE_UNSTABLE` | `imu-engine` | Pause d'adresse $< 0.8\text{ s}$. |
| `ERR_BLE_BURST_CRC_MISMATCH` | `imu-engine` | Trame corrompue $\implies$ retransmission BLE automatique. |
| `ERR_GYRO_SATURATION_DETECTED` | `imu-engine` | Dépassement $\pm 2000^\circ/\text{s}$ $\implies$ dégradation du score de confiance + avertissement technique. |
| `ERR_CAMERA_TILT_OUT_OF_BOUNDS` | `video-sync` | Smartphone hors tolérance niveau à bulle. |
| `ERR_CAMERA_ANGLE_OBLIQUE_3_4` | `video-sync` | Angle caméra détecté en zone oblique 3/4 ($25^\circ\text{–}65^\circ$) $\implies$ alerte visuelle de recalage en `DTL` ou `Face-On`. |
| `ERR_GPS_ACCURACY_LOW` | `course-tracker` | Précision GNSS $> 10\text{ m}$ $\implies$ tag `TOLERANT_ESTIMATED` sur la distance du coup. |

---

## 5. Exigences Normatives (`REQ-API-*`)

### `REQ-API-001` — Validation Systématique JSON Schema Draft 2020-12
> **When** un objet traverse une frontière de module ou est sauvegardé, **the system shall** valider sa conformité contre `schemas/*.schema.json`.

### `REQ-API-002` — Synchronisation Curseur Vidéo P1–P10 ↔ Courbes Skia ↔ Vue 3D
> **While** l'utilisateur scrubbe un swing dans `client-app`, **the system shall** synchroniser à $\le 1\text{ frame}$ près la vidéo, les tracés biomécaniques, les courbes Victory Native XL et la vue 3D autour de `Impact Sync Anchor` (`P7`, $t = 0$).

### `REQ-API-003` — Affichage Obligatoire des Badges `Précis` vs `Tolérant`
> **When** une métrique est rendue dans `client-app`, **the system shall** afficher visuellement son `accuracy_mode` (`PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`) et permettre de consulter sa source (`MetricProvenance`) et sa marge d'incertitude en 1 tap.

### `REQ-API-004` — Télémétrie Batterie & Charge `BQ25101` Temps Réel
> **While** le capteur GeoTrick est connecté en BLE (jeu ou recharge USB-C), **the system shall** afficher `battery_percent`, `charging_state`, le temps restant (`estimated_minutes_to_full` ou `estimated_remaining_play_hours`) et une bannière visuelle d'alerte pour `SWITCH_OFF_DURING_CHARGE_WARNING` ou `battery_percent <= 15%`.

### `REQ-API-005` — Interface 100 % Silencieuse (Absence Totale de TTS)
> **While** l'utilisateur interagit avec `client-app` (onboarding, practice, coaching, parcours), **the system shall** restituer toute information exclusivement en texte/graphique/haptique sans jamais initialiser ni invoquer de moteur de synthèse vocale TTS.

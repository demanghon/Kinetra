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

### `REQ-SIM-005` — Canal de Capture de Test Téléphone → Compagnon (ADR-0009)
> **While** le mode test est activé explicitement dans l'app, **the system shall** constituer pour chaque swing un paquet de capture conforme à [reference-capture.schema.json](../schemas/reference-capture.schema.json) (swing IMU brut, vidéo d'origine, horloges, club tel que mesuré, profil, conditions, position du capteur), le mettre en file d'attente locale et l'envoyer au serveur compagnon par Tailscale dès qu'il est joignable (vidéos optionnellement différées au Wi-Fi), **and shall not** envoyer aucune donnée hors mode test.

### `REQ-SIM-006` — Import des Coups d'un Launch Monitor de Référence & Appariement
> **When** une séance de référence (ex. Trackman) est importée par export CSV, par photo de l'écran lue par OCR embarqué ou par saisie manuelle, **the system shall** conserver tous les paramètres fournis avec leurs unités et réglages (mesure réelle ou normalisée, type de balle), apparier chaque coup de référence à un swing Kinetra par l'horodatage et l'ordre des coups, signaler les coups orphelins ou en trop, et faire confirmer l'appariement par le golfeur avant archivage en fixture (`REQ-SIM-004`).

### `REQ-SIM-007` — Paquet de Série du Banc d'Essai (ADR-0011)
> **When** le golfeur termine une série du banc d'essai (bouton « Terminer »), **the system shall** constituer un paquet de série conforme à [bench-series.schema.json](../schemas/bench-series.schema.json) contenant : le script de série, le club et la configuration caméra, le calibrage (`REQ-SYNC-016`), la vidéo témoin continue, les segments d'activité bruts du capteur portant le même `series_tag` et ses résumés de repos (`REQ-IMU-016`) avec le bilan des pertes (résumés et segments manquants, `FIFO_OVERRUN`, `FLASH_FULL`, `MOTION_WITHOUT_SEGMENT`), les événements de détection du capteur (`REQ-IMU-017`) et du téléphone (`REQ-SYNC-015`), les horloges (`SET_TIME`, décalage téléphone ↔ capteur) et la fixation du capteur, **and shall** l'envoyer au compagnon par le canal du mode test (`REQ-SIM-005`), vidéo différée au Wi-Fi si demandé.

### `REQ-SIM-008` — Tableau de Bord d'Analyse du Banc d'Essai sur le Compagnon
> **When** des paquets de série sont présents sur le compagnon, **the system shall** servir, sur le réseau Tailscale uniquement, un tableau de bord web qui affiche pour chaque série la vidéo témoin synchronisée avec les signaux du capteur (gyro, accéléro, enveloppe PDM) et une frise des détections des deux sources face au script, permet de corriger la vérité terrain de chaque swing (type, instants de début, d'impact et de fin), de qualifier chaque détection (`correct`, `missed`, `extra`, `misclassified`) et d'ajouter des notes, **and shall** enregistrer ces corrections dans un fichier `review.json` à côté du paquet, conforme au même schéma, sans jamais modifier les données brutes.

### `REQ-SIM-009` — Protocole du Banc d'Essai par Séries
> **When** un banc d'essai est planifié, **the system shall** proposer des séries de 10 swings au script fixe `C C V C C V C C V C`, en deux sorties : sortie 1 = driver, bois/hybride, fer 7 et wedge, chacun en `dtl` puis `face_on`, caméra arrière 1080p 60 i/s (8 séries) ; sortie 2 = caméra frontale (réglage maximal) sur driver et fer 7, et caméra arrière 120 puis 240 i/s sur fer 7, chacun en `dtl` puis `face_on` (8 séries), **and shall** afficher le bilan de chaque série (compteurs par source, frise, pertes de données du capteur) dès « Terminer ».

### `REQ-SIM-010` — État du Capteur au Début de la Séance et de chaque Série
> **When** le golfeur ouvre une séance de banc d'essai **and when** il prépare une série, **the system shall** afficher si le capteur est détecté et connecté (nom, force du signal), son niveau de batterie (tension, pourcentage estimé, autonomie d'enregistrement restante une fois la consommation mesurée) et la fixation validée, **and shall** bloquer « Démarrer la série » tant que le capteur n'est pas connecté ou que la batterie estimée ne couvre pas une série complète (≈ 10 min), sauf contournement explicite « Démarrer quand même » enregistré dans le paquet de série.



---

## 4. État d'Implémentation (informatif, non normatif) — 2026-12-01

Côté téléphone et compagnon de la chaîne de capture de test ([ADR-0009](../docs/adr/0009-dev-only-test-capture-channel-over-tailscale.md)). Le firmware du capteur (protocole `KSW1`, `REQ-IMU-015`) est réalisé séparément ; rien n'a encore été testé avec le vrai capteur ni sur le Pixel.

| Exigence | Statut | Implémentation |
| :--- | :--- | :--- |
| `REQ-SIM-005` | ⚠️ Partiel | **Mode test** désactivé par défaut (`apps/mobile/src/app/test-capture.tsx`, accès : Sac › Réglages). Client BLE `KinetraSwing` (`src/services/ksw1-ble-client.ts`, `react-native-ble-manager` 13, TurboModule) : `SET_TIME` à la connexion, lecture/notification `INDEX`, `REQUEST` depuis le premier bloc manquant, contrôle CRC-16/CCITT de chaque bloc, reprise après coupure, `ACK` seulement après écriture du paquet sur disque. Logique de protocole pure et testée : `src/domain/ksw1-protocol.ts`. Paquet par swing conforme à [reference-capture.schema.json](../schemas/reference-capture.schema.json) (`src/domain/capture-bundle.ts`) : `.ksw1` brut, vidéo de la séance, horloges, profil, club actif (longueur `catalog` ou `measured`), fixation du capteur demandée une fois par séance, contexte de séance. File d'envoi persistante (AsyncStorage + `expo-file-system`), reprise avec attente exponentielle, option « vidéos seulement en Wi-Fi » (`expo-network`), aucun envoi hors mode test (`src/domain/upload-queue.ts`). Compagnon : `apps/mobile/companion-captures.ts` (`PUT …/files/<nom>`, `POST …/meta` validé par le schéma et par la présence des fichiers référencés, listes des séances), stockage `fixtures/captures/<session>/<capture>/` (binaires ignorés par git, seuls les `capture.json` versionnables). **Manque** : `clocks.phone_wallclock_impact_ms` (pas encore de détection audio de l'impact sur le téléphone → `null`) ; cadence et taille vidéo réelles non fournies par `expo-camera` (30 i/s nominal, taille 0 = inconnue, signalé dans `kinetra_outputs.capture_timing`) ; envoi en une requête par fichier (pas de reprise au milieu d'une vidéo). |
| `REQ-SIM-006` | ⚠️ Partiel | Écran **« Séance de référence »** (`src/app/reference-session.tsx`). Import CSV tolérant (`src/domain/reference-import.ts` : `,` `;` tabulation, ligne `sep=`, virgule décimale, unités en en-tête ou en ligne d'unités, variantes EN/FR, toutes les colonnes gardées en `{value, unit}`, réglage de normalisation), saisie manuelle, **photo de l'écran + OCR embarqué** (fonction `recognizeImageAsync` ajoutée au module ML Kit local `kinetra-live-text`, appariement libellé ↔ valeur par géométrie, confiance par valeur, photo conservée, chaque valeur confirmée par le golfeur). Appariement par l'heure (décalage d'horloge estimé par vote, alignement ordonné) sinon par l'ordre, coups orphelins et swings en trop signalés, correction manuelle puis confirmation → `reference_shot` ajouté aux paquets et renvoyé. CSV de test **synthétiques** : `fixtures/reference-launch-monitor/synthetic/`. **Manque** : validation sur de vrais exports Trackman et de vraies photos d'écran ; l'archivage en fixture `sim-harness` (`REQ-SIM-004`) et les scripts de comparaison restent à écrire. |
| `REQ-SIM-007` à `010` | ⚠️ Partiel | Écrans Banc d’essai et série (`src/app/bench.tsx`, `bench-series.tsx`, ticket 11) : plan des sorties, script, indicateur capteur et blocage (`REQ-SIM-010`), calibrage repris si vue et caméra inchangées, vidéo témoin continue, bilan. Reste : flux capteur, détections, paquet et envoi, tableau de bord. Banc d'essai par séries ([ADR-0011](../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)) : tickets `specs/tickets/09` à `19`. |

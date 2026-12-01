# 03 — Initialisation Visuelle du Sac, Appairage des Embases Auto-ID & Mise à Jour Unitaire (`bag-scanner`)

- **Statut :** Normatif (Phase 2 — 100 % Visuel & Silencieux, Zéro TTS)
- **Version :** 2.0.0
- **Modules cibles :** `src/bag-scanner` (TypeScript + modèles vision on-device `LiteRT / ONNX`) & `src/client-app`
- **Schémas associés :** [bag-scanner.schema.json](../schemas/bag-scanner.schema.json), [club-profile.schema.json](../schemas/club-profile.schema.json)
- **ADRs liés :** [ADR-0004](../docs/adr/0004-xiao-nrf52840-sense-gpio-mount-id-and-ulp-wake.md), [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)

---

## 1. Expérience Utilisateur : Onboarding 100 % Visuel, Rapide & Silencieux (Zéro TTS)

Conformément à [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), **toute synthèse vocale (TTS) est supprimée** (`Sherpa-ONNX`, `Piper`, `Kokoro-82M`). L'initialisation du sac et la mise à jour unitaire d'un club reposent exclusivement sur une **interface visuelle AR fluide, rapide et silencieuse** :

- **Guidage visuel AR à l'écran** : bandeau d'instruction clair et court en haut de l'écran (*« 1/3 — Cadrez la tête du club »*, *« 2/3 — Montrez le manche »*, *« 3/3 — Clipsez le capteur sur l'embase »*) + cadre de visée vert dès que la netteté Laplacien atteint $\ge 0.70$.
- **Validation automatique sans toucher l'écran** : dès que la confiance atteint $\ge 0.85$, la machine à états avance automatiquement à l'étape suivante avec un **retour haptique léger** (vibration courte + animation visuelle verte ; bip discret optionnel désactivable).
- **Fallback tactile ultra-rapide (1 clic)** : si une gravure ou une étiquette est trop usée (`confidence < 0.85` après $4.0\text{ s}$), de larges boutons tactiles apparaissent immédiatement (`[Acier]` / `[Graphite]`, `[L]` `[A]` `[R]` `[S]` `[X]`, ou sélecteur rapide de club) — et l'utilisateur peut à tout moment saisir ou modifier manuellement un club sans caméra.
- **Compatibilité Palier 1 (sans capteur IMU)** : au Palier 1 (`TIER_1_SMARTPHONE`), l'étape `WAIT_MOUNT_CLIP` est sautée automatiquement ; l'appairage à une embase `mount_slot_id` (`1..14`) s'effectue ultérieurement en mode `SINGLE_CLUB_UPDATE` dès que le joueur passe au Palier 2.

```mermaid
stateDiagram-v2
    [*] --> SELECT_SCAN_SCOPE : FULL_BAG_ONBOARDING ou SINGLE_CLUB_UPDATE
    SELECT_SCAN_SCOPE --> WAIT_CLUB_HEAD : Bandeau AR "1/3 — Cadrez la tête du club"
    WAIT_CLUB_HEAD --> SCANNING_HEAD : YOLOv11n détecte club_head (Sharpness >= 0.70)
    SCANNING_HEAD --> WAIT_SHAFT_LABEL : Confiance >= 0.85 (Haptique + Check vert)
    SCANNING_HEAD --> ASK_USER_HEAD : Timeout 4s ou Confiance < 0.85 (Boutons tactiles 1-clic)
    ASK_USER_HEAD --> WAIT_SHAFT_LABEL : Validation tactile
    WAIT_SHAFT_LABEL --> SCANNING_SHAFT : YOLOv11n + PaddleOCR-v4 + MobileNetV3 (Acier/Graphite)
    SCANNING_SHAFT --> WAIT_MOUNT_CLIP : Confiance >= 0.85 (si Palier >= 2)
    SCANNING_SHAFT --> RESOLVE_PHYSICS : Confiance >= 0.85 (si Palier 1 sans IMU)
    SCANNING_SHAFT --> ASK_USER_SHAFT : Timeout 4s ou Confiance < 0.85 (Boutons [Acier/Graphite] [L/A/R/S/X])
    ASK_USER_SHAFT --> WAIT_MOUNT_CLIP : Si Palier >= 2
    ASK_USER_SHAFT --> RESOLVE_PHYSICS : Si Palier 1
    WAIT_MOUNT_CLIP --> RESOLVE_PHYSICS : Réception BLE mount_slot_id (1..14) + calibration offset gravitaire (<= ±12°)
    RESOLVE_PHYSICS --> CLUB_SAVED : Enrichissement ClubPhysicsCatalog + Sauvegarde locale
    CLUB_SAVED --> WAIT_CLUB_HEAD : Si FULL_BAG_ONBOARDING
    CLUB_SAVED --> [*] : Si SINGLE_CLUB_UPDATE ou "Terminé"
```

---

## 2. Les 3 Micro-Modèles de Vision On-Device (`LiteRT / ONNX`, $< 15\text{ Mo}$)

| Ordre | Modèle Embarqué | Taille | Rôle précis |
| :--- | :--- | :--- | :--- |
| **1. Détecteur & Cadreur** | **`YOLOv11n` (`int8`)** | $\sim 3.2\text{ Mo}$ | $30\text{ FPS}$ : isole `club_head`, `shaft_tube`, `shaft_label` + filtre anti-flou par variance du Laplacien (`sharpness_score >= 0.70`). |
| **2. Lecteur OCR** | **`PaddleOCR-v4 Mobile` (`int8`) + `ML Kit / Apple Vision`** | $\sim 8.0\text{ Mo}$ | Lit les inscriptions longitudinales sur shaft (`"Dynamic Gold S300"`, `"Ventus 5-R"`) et gravures tête (`"7"`, `"56°"`, `"Titleist T100"`). |
| **3. Classifieur Matériau** | **`MobileNetV3-Small` (`int8`)** | $\sim 2.5\text{ Mo}$ | Distingue `steel` (reflets chromés spéculaires / paliers) de `graphite` (mat/satiné ou trame carbone) même sans étiquette lisible. |

### Résolution Mécanique (`ClubPhysicsCatalog`)
Chaque club validé est enrichi avec les constantes physiques normalisées ($L_{\text{club}}$, $d_{\text{hands}}$, $m_{\text{head}}$, $\vec{e}_{\text{cg}}$, $EI$, $GJ$, $\kappa_{\text{aniso}}$, $c_{\text{shaft}}$) ainsi que ses distances de référence initiales (qui seront progressivement affinées automatiquement par les vraies distances GPS mesurées en partie dans [08-on-course-game-tracker.md](./08-on-course-game-tracker.md)).

---

## 3. Exigences Normatives (`REQ-BAG-*`)

### `REQ-BAG-001` — Guidage Visuel Interactif Silencieux (Zéro TTS)
> **When** l'utilisateur démarre `bag-scanner` (`FULL_BAG_ONBOARDING` ou `SINGLE_CLUB_UPDATE`), **the system shall** guider chaque étape uniquement par instructions visuelles AR, indicateurs de progression et retours haptiques (sans aucune synthèse vocale TTS).

### `REQ-BAG-002` — Sélection Automatique des Meilleures Frames (Anti-Flou)
> **While** le flux vidéo d'inspection est actif, **the system shall** n'exécuter l'OCR et la classification matériau que sur les frames dépassant `sharpness_score >= 0.70`.

### `REQ-BAG-003` — Extraction Structurée & Score de Confiance
> **When** `bag-scanner` analyse un club, **the system shall** produire un objet conforme à `bag-scanner.schema.json` contenant `club_category`, `club_label`, `brand`, `model`, `shaft_material`, `flex_rating` et les scores de confiance individuels $\in [0, 1]$.

### `REQ-BAG-004` — Fallback Tactile Rapide ($< 0.85$ après $4.0\text{ s}$)
> **If** la confiance sur un attribut clé reste $< 0.85$ après $4.0\text{ s}$, **then the system shall** afficher des boutons tactiles 1-clic permettant la confirmation immédiate sans clavier ni voix.

### `REQ-BAG-005` — Enrichissement Mécanique via `ClubPhysicsCatalog`
> **When** les attributs d'un club sont validés, **the system shall** résoudre ses constantes mécaniques complètes dans `ClubPhysicsCatalog` (match exact ou archétype de repli).

### `REQ-BAG-006` — Appairage Embase Auto-ID (`1..14`) & Étalonnage Gravitaire Visuel ($\le \pm 12^\circ$)
> **Where** le palier actif est $\ge \text{TIER\_2\_IMU\_GRIP}$, **when** le capteur est clipsé sur l'embase et le club posé d'équerre $2.0\text{ s}$, **the system shall** associer `mount_slot_id` au club, mesurer l'offset axial $\psi_{\text{offset}}$, et afficher une alerte visuelle de repose immédiate si $|\psi_{\text{offset}}| > 12.0^\circ$.

### `REQ-BAG-007` — Mise à Jour Unitaire (`SINGLE_CLUB_UPDATE`) & Création Manuelle
> **When** l'utilisateur modifie un seul club ou ajoute un club manuellement sans caméra, **the system shall** mettre à jour uniquement l'entrée ciblée (y compris la réaffectation éventuelle de son `mount_slot_id`) sans altérer le reste du sac.

---

## 4. État d'Implémentation (informatif, non normatif) — 2026-11-30

Premier incrément exécuté dans le **dev client Expo natif** (`apps/mobile`, APK Android) :

| Exigence | Statut | Implémentation |
| :--- | :--- | :--- |
| `REQ-BAG-001` | ✅ | Lecture caméra en direct sans bouton, sans photo ni voix ; vibration de succès (`expo-haptics`). |
| `REQ-BAG-002` | ⚠️ Partiel | Module natif local `apps/mobile/modules/kinetra-live-text` : CameraX `ImageAnalysis` sur le flux continu (aucune capture photo, donc aucun scintillement), score de netteté par variance du Laplacien sur la luminance sous-échantillonnée, seules les images nettes partent vers **ML Kit Text Recognition embarqué** (modèle dans l'APK, aucun téléchargement), ~3 lectures/s. Aucune image n'est stockée. **Pas encore** de détecteur `YOLOv11n` ; Android uniquement (iOS à faire). |
| `REQ-BAG-003` | ✅ | `apps/mobile/src/domain/club-scan.ts` : chaque champ porte `confidence ∈ [0,1]` et une source (`ocr` / `catalog` / `catalog_stock`). Aucun champ n'est produit s'il n'a été ni lu ni résolu dans le catalogue. Avance automatique quand marque + modèle + tête ≥ 0.85. |
| `REQ-BAG-004` | ✅ | Après 4 s, bouton « Compléter à la main » ; les champs < 0.85 ou absents (matière, flex…) sont signalés « à confirmer » et la sauvegarde est bloquée tant qu'ils ne sont pas confirmés d'un geste. |
| `REQ-BAG-005` | ⚠️ Partiel | Catalogue embarqué `club-catalog-data.ts` (10 marques, ~90 familles, ~430 têtes). Lofts issus des fiches constructeur, **non revérifiés ligne à ligne** (`verified: false`) ; longueurs / lies = standards par type de club. Pas encore les paramètres physiques complets (`EI`, `GJ`, `κ`…). |
| Classifieur matériau `MobileNetV3` | ❌ | Non implémenté : sans étiquette de shaft lisible, la matière reste « à confirmer ». |

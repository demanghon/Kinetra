# 03 — Initialisation Visuelle du Sac, Appairage des Embases Auto-ID & Mise à Jour Unitaire (`bag-scanner`)

- **Statut :** Normatif (Phase 2 — 100 % Visuel & Silencieux, Zéro TTS)
- **Version :** 2.0.0
- **Modules cibles :** `src/bag-scanner` (TypeScript + modèles vision on-device `LiteRT / ONNX`) & `src/client-app`
- **Schémas associés :** [bag-scanner.schema.json](../schemas/bag-scanner.schema.json), [club-profile.schema.json](../schemas/club-profile.schema.json)
- **ADRs liés :** [ADR-0004](../docs/adr/0004-xiao-nrf52840-sense-gpio-mount-id-and-ulp-wake.md), [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), [ADR-0010](../docs/adr/0010-bag-entry-by-series-with-camera-shortcut.md)

---

> **Amendement [ADR-0010](../docs/adr/0010-bag-entry-by-series-with-camera-shortcut.md) (2026-12-01)** : le sac se saisit **par série** (saisie assistée par le catalogue embarqué, `REQ-BAG-009..012`) ; la caméra devient un **raccourci optionnel** pour le modèle et le shaft. Le parcours caméra plein écran décrit en §1–2 (`REQ-BAG-001..004`) reste la cible des futurs détecteurs mais n'est plus le parcours principal ; le numéro de club n'est jamais lu par la caméra. `REQ-BAG-008` est retirée.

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

### `REQ-BAG-008` — ~~Proposition d'Alignement de la Série de Fers (`IRON_SET_SYNC`)~~ *(retirée par ADR-0010 : la saisie par série la remplace)*
> **When** un fer enregistré (scan, catalogue ou saisie) correspond à une gamme de fers du catalogue embarqué, **the system shall** proposer, sans l'appliquer d'office, la liste des autres têtes de cette gamme — « mettre à jour » pour celles déjà présentes au sac (même code), « ajouter » pour les absentes — en pré-cochant uniquement les fers déjà présents, en ne pré-cochant jamais les wedges (`PW/AW/GW/SW/LW`, souvent d'une autre marque) ni les ajouts, en reprenant le shaft confirmé du club enregistré et en respectant la limite de 14 clubs. **If** l'utilisateur ignore la proposition, **the system shall** se comporter comme `REQ-BAG-007` (aucune autre entrée modifiée).

### `REQ-BAG-009` — Saisie par Série
> **When** l'utilisateur ajoute des clubs, **the system shall** lui faire choisir une série (`Fers`, `Wedges`, `Driver`, `Bois & hybrides`, `Putter`) puis, sur un seul écran, saisir le modèle, cocher les têtes de la série (pastilles avec le loft catalogue, plage habituelle pré-cochée, gap wedge inclus pour les fers) et un shaft + flex communs, et ajouter toutes les têtes cochées en une seule validation, sans dépasser 14 clubs ; une tête de même code déjà présente au sac est **remplacée**, pas dupliquée.

### `REQ-BAG-010` — Auto-complétion Catalogue & Texte Libre
> **While** l'utilisateur tape dans le champ marque + modèle ou dans le champ shaft, **the system shall** proposer les entrées correspondantes du catalogue embarqué (marque et modèle dans un seul champ, année affichée, filtrées par série) et **shall** toujours permettre de garder le texte saisi hors catalogue ; **if** le modèle est hors catalogue, **then** des lofts typiques sont pré-remplis, marqués « ≈ » et corrigeables (appui long), sans jamais être présentés comme des valeurs constructeur. **If** le nom du shaft contient son flex (`S300`, `Tour 105 S`, `6.0`), **then** le flex est pré-sélectionné.

### `REQ-BAG-011` — Raccourci Caméra par Champ
> **When** l'utilisateur touche le bouton caméra du champ modèle (resp. shaft), **the system shall** ouvrir la lecture en direct (`REQ-BAG-002`) en feuille, remplir uniquement ce champ (resp. shaft + flex) dès qu'il est lu au-dessus de `0.85`, puis se fermer seule ; la caméra ne déduit jamais le numéro du club.

### `REQ-BAG-012` — Flex Inconnu
> **If** l'utilisateur ne connaît pas le flex, **then the system shall** expliquer les lettres `L/A/R/S/X` et permettre « Je ne sais pas », qui enregistre `R` marqué *à confirmer*.

---

## 4. État d'Implémentation (informatif, non normatif) — 2026-11-30

Premier incrément exécuté dans le **dev client Expo natif** (`apps/mobile`, APK Android) :

| Exigence | Statut | Implémentation |
| :--- | :--- | :--- |
| `REQ-BAG-001` | ✅ | Lecture caméra en direct sans bouton, sans photo ni voix ; vibration de succès (`expo-haptics`). |
| `REQ-BAG-002` | ⚠️ Partiel | Module natif local `apps/mobile/modules/kinetra-live-text` : CameraX `ImageAnalysis` sur le flux continu (aucune capture photo, donc aucun scintillement), score de netteté par variance du Laplacien sur la luminance sous-échantillonnée, seules les images nettes partent vers **ML Kit Text Recognition embarqué** (modèle dans l'APK, aucun téléchargement), analyse en 1080p, recadrée sur le rectangle affiché (+ marge 6 %) et agrandie (côté long ~1600 px, ×2,5 max) ; mise au point et exposition recalées sur ce rectangle toutes les 2,5 s ; lampe activable ;  ~3 images/s (une seule lecture par image : ML Kit trouve seul le texte vertical, banc de rejeu 2026-12-01). Flex lu aussi en lettre isolée (R/S/X) à côté d'une étiquette de shaft reconnue, ou « FLEX S ». Aucune image n'est stockée. **Pas encore** de détecteur `YOLOv11n` ; Android uniquement (iOS à faire). |
| `REQ-BAG-003` | ✅ | `apps/mobile/src/domain/club-scan.ts` : chaque champ porte `confidence ∈ [0,1]` et une source (`ocr` / `catalog` / `catalog_stock`). Aucun champ n'est produit s'il n'a été ni lu ni résolu dans le catalogue. Balayage libre (`scan-session.ts`) : tout ce qui est lu pendant le scan est gardé (lignes classées par nombre de lectures, 80 max), le golfeur tourne autour du club (dos de tête, semelle, étiquette shaft) et les morceaux se combinent. Liste de contrôle Marque / Modèle / N°-loft / Shaft / Flex avec petite vibration à chaque champ acquis ; bouton « Valider » dès que marque + modèle + tête ≥ 0.85 ; fermeture automatique quand tous les champs requis sont lus ; bouton « Recommencer la lecture ». Toutes les marques lues sont gardées (un mot de marque parasite ne masque plus le vrai modèle). Un numéro lu seul (« 6 ») donne « Fer 6 » même sans modèle reconnu ; le loft n'est jamais inventé. Le sac démarre vide : un club n'est enregistré (stockage local du téléphone) qu'une fois validé. |
| `REQ-BAG-004` | ✅ | Après 4 s, bouton « Compléter à la main » ; les champs < 0.85 ou absents (matière, flex…) sont signalés « à confirmer » et la sauvegarde est bloquée tant qu'ils ne sont pas confirmés d'un geste. |
| `REQ-BAG-005` | ⚠️ Partiel | Catalogue embarqué `club-catalog-data.ts` : 10 marques, 110 familles, 584 têtes. **Vérifié le 2026-12-01** tête par tête (loft + longueur standard + têtes réellement proposées, gap wedges compris) contre la fiche constructeur, ou une fiche revendeur / presse quand le site constructeur bloquait ; `verified: true` + `source` par famille ; détails et points de moindre confiance dans `.scratch/bag-series-entry/catalog-verification/`. Lies = standards par type de club. Pas encore les paramètres physiques complets (`EI`, `GJ`, `κ`…). |
| `REQ-BAG-008` | Retirée | Remplacée par la saisie par série (ADR-0010) ; code `iron-set-sync` supprimé. |
| `REQ-BAG-009` | ✅ | `apps/mobile/src/domain/bag-series.ts` (têtes, sélection par défaut 5 → PW + gap wedge, construction et insertion avec remplacement du même code, limite 14 ; testé) ; écrans `app/bag-add.tsx` (choix de la série) et `app/bag-series.tsx` (un écran par série). Gap wedge absent du catalogue → loft typique PW + 5° marqué « ≈ ». Longueur standard par défaut, décalage par pas de ¼″ (±2″) appliqué à toute la série. |
| `REQ-BAG-010` | ✅ | `searchSeriesModels` (un champ marque + modèle, filtré par série, fautes tolérées, année affichée) ; `searchShafts` + `shaftHints` (flex déduit du nom : S300, Tour 105 S…) ; ligne « Utiliser « … » (hors catalogue) » toujours proposée. |
| `REQ-BAG-011` | ✅ | `ClubScanCamera` en mode cible `model` / `shaft` dans une feuille : se ferme dès marque + modèle lus (resp. shaft, + 2,5 s pour attraper le flex). |
| `REQ-BAG-012` | ✅ | Feuille d'aide flex ; « Je ne sais pas » enregistre R avec `flexToConfirm`, affiché « Flex à confirmer » sur la fiche du club. |
| Classifieur matériau `MobileNetV3` | ❌ | Non implémenté : sans étiquette de shaft lisible, la matière reste « à confirmer ». |

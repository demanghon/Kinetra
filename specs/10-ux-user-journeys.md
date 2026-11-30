# 10 — Expérience Utilisateur (UX), User Journeys & Prototypage Terrain (`client-app`)

- **Statut :** Normatif (Phase 2 — UX Terrain, 100 % Visuelle & Silencieuse)
- **Version :** 1.0.0
- **Modules cibles :** `apps/mobile/` (Prototype Émulateur `emulator-ui.html` & App Expo/React Native), `src/client-app/`
- **Specs liées :** [00-architecture.md](./00-architecture.md), [01-hardware-imu-shaft.md](./01-hardware-imu-shaft.md), [02-video-sync-calibration.md](./02-video-sync-calibration.md), [03-bag-scanner-ai.md](./03-bag-scanner-ai.md), [06-api-contracts.md](./06-api-contracts.md), [07-coach-and-practice-analytics.md](./07-coach-and-practice-analytics.md), [08-on-course-game-tracker.md](./08-on-course-game-tracker.md)
- **Schémas associés :** [video-sync-session.schema.json](../schemas/video-sync-session.schema.json), [coach-analytics.schema.json](../schemas/coach-analytics.schema.json), [metric-provenance.schema.json](../schemas/metric-provenance.schema.json), [simulation-fixture.schema.json](../schemas/simulation-fixture.schema.json)
- **ADRs liés :** [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)

---

## 1. Contraintes Terrain & Principes UX Fondateurs

L'expérience utilisateur de Kinetra est dictée par les conditions réelles d'un tapis de practice ou d'un parcours de golf :

1. **Lisibilité Plein Soleil à 2–3 mètres (*Glanceable UI*)** :
   - Double thème à contraste élevé ($\ge 7:1$ sur les valeurs primaires), **sans vert comme couleur primaire** :
     - **Mode Plein Soleil — *Daylight Cobalt & Signal* (défaut)** : fond clair `#F4F6F9`, cartes `#FFFFFF`, encre `#0F172A`, accent **Bleu Cobalt `#1D4ED8`** (`Précis`, actions primaires) et **Orange Signal `#FF5A1F`** (impact, `Estimé`, CTA).
     - **Mode Sombre — *Stealth Titanium & Cobalt* (bascule 1-tap `🌙 / ☀️`)** : fond Titane `#111318`, surfaces `#181C24`, **Bleu Cobalt/Glace `#2563EB` / `#38BDF8`** et **Orange Signal `#FF5A1F`**, adapté aux boxes couverts, simulateurs indoor et soirées.
   - Indicateurs d'état visibles de loin (Bleu Cobalt/Glace = `PRÊT` / Capture OK, Bleu Glace = `Dry Swing`, Orange Signal = Angle 3/4, Calibration ou Impact).
2. **Ergonomie Gantée & Zéro Contact en Boucle Live** :
   - Toutes les zones tactiles d'action sur le terrain mesurent **$\ge 48 \times 48\text{ px}$** (aucune saisie clavier obligatoire pendant la séance).
   - Entre deux balles, le golfeur **ne touche jamais le téléphone** : détection d'adresse, auto-clip vidéo, séparation `ball_strike` / `dry_swing` et rafraîchissement des métriques sont 100 % automatiques.
3. **Expérience 100 % Visuelle & Haptique (Zéro TTS)** :
   - Conformément à [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), aucune synthèse vocale TTS n'est jamais utilisée. Les confirmations passent par la couleur, la typographie, les badges et des retours haptiques légers.
4. **Contrat d'Honnêteté (`MetricProvenance`) & Adaptation au `Sensor Tier`** :
   - **`[■ PRÉCIS]`** : pilule pleine (**Bleu Cobalt**) pour toute grandeur mesurée directement par un capteur qualifié.
   - **`[□ ESTIMÉ ±X]`** : pilule contour seul (**Orange Signal**) avec enveloppe d'incertitude explicite pour toute grandeur estimée ou inférée.
   - L'interface s'adapte dynamiquement aux 4 paliers (`TIER_1_SMARTPHONE` $\rightarrow$ `TIER_3B_FULL_RADAR`) sans jamais bloquer l'utilisateur.

---

## 2. Cartographie des 4 Macro-Journeys

```mermaid
flowchart LR
    J1["1. Onboarding & Sac<br><i>(Scan IA / Ajout 1-Club + Embases)</i>"] --> J2["2. Practice & Studio Vidéo<br><i>(Live 3 m, P1-P10, Vérité Terrain)</i>"]
    J2 --> J3["3. Parcours GPS<br><i>(Auto-Club, Rejet Dry Swing, SG)</i>"]
    J3 --> J4["4. Débrief, Notes & Progression<br><i>(Historique, Causes Racines, Drills)</i>"]
    J4 -.-> J2
```

| Macro-Journey | Priorité Produit | Statut UX | Spécification associée |
| :--- | :--- | :--- | :--- |
| **J1 — Onboarding & Sac (`Bag Setup`)** | Haute (Mode Proto 1-Club immédiat) | Détaillé (Mode Proto) / Spec complète | [03-bag-scanner-ai.md](./03-bag-scanner-ai.md) |
| **J2 — Practice, Studio P1–P10 & Prototypage** | **Critique (Parcours #1 terrain)** | **Normatif & Prototypé** | Ce document + [02-video-sync-calibration.md](./02-video-sync-calibration.md) |
| **J3 — Partie sur Parcours GPS (`On-Course`)** | Phase suivante | Architecture & Contrat prêts | [08-on-course-game-tracker.md](./08-on-course-game-tracker.md) |
| **J4 — Débrief, Historique & Carnet de Notes** | **Critique (Boucle Progression & R&D)** | **Normatif & Prototypé** | Ce document + [07-coach-and-practice-analytics.md](./07-coach-and-practice-analytics.md) |

---

## 3. Parcours Détaillé — Prototypage Terrain, Feedback Practice & Historique

Ce parcours couvre de bout en bout une séance de test et d'entraînement au practice (depuis l'initiation rapide d'un club jusqu'à l'archivage avec notes et l'export vers `fixtures/simulation/`).

```mermaid
flowchart TD
    S0(["Ouverture App"]) --> S1["1. Setup Proto-Bag & Capteurs<br>(Club 1-tap / Ajout 1-Club, Ball Profile, BLE)"]
    S1 --> S2["2. Trépied & Angle Caméra AUTO<br>(Roll ±1° / Pitch ±3° · MediaPipe DTL / Face-On / 3/4)"]
    S2 --> S3["3. HUD Live Plein Soleil (3 m)<br>(Buffer 120-240 FPS · FIFO 1 kHz)"]

    S3 -- "Immobilité ≥ 800 ms" --> S3A["État PRÊT (Bordure Verte)<br>ADDRESS_LOCKED_FIFO"]
    S3A -- "Dry Swing détecté" --> S3B["Bandeau Cyan Dry Swing<br>(Tempo indicatif · Non compté)"]
    S3B --> S3

    S3A -- "Ball Strike (16g + PDM / Audio)" --> S3C["Affichage Glanceable 3 m<br>(4 métriques + Précis/Tolérant)"]
    S3C -- "Balle suivante (zéro contact)" --> S3
    S3C -- "Tap 'P1–P10 & Tagger'" --> S4["4. Studio Deep Dive P1–P10<br>+ Tagging Vérité Terrain & Note Coup"]
    S4 -- "Retour Live" --> S3

    S3 -- "Fin de séance" --> S5["5. Bilan Coach & Export Fixture<br>(1 Focus max + Note séance + Export JSON)"]
    S5 -- "Sauver dans Historique" --> S6["6. Historique & Carnet de Notes<br>(Filtres, Édition Notes, Comparaison Ghost P7)"]
    S6 -. "⇄ Comparer P7" .-> S4
```

### 3.1 Grille Pas à Pas (Action, Système, Interface, Parade Terrain)

| Étape | Action du Golfeur | État Système & Capteurs | Retour 100 % Visuel / Haptique (Zéro TTS) | Friction Terrain & Parade UX |
| :--- | :--- | :--- | :--- | :--- |
| **1. Setup Proto-Bag** | Sélectionne 1 club test (`DR`, `7i`, `6i`, `PW`) ou ajoute un club manuellement (`SINGLE_CLUB_UPDATE`). Choisit `range_ball` / `tour_ball`. | Détection auto du `Sensor Tier` (`TIER_1` $\rightarrow$ `TIER_3A`). Lecture `mount_slot_id`, batterie (`mV`/`%`), offset embase `±12°` (`REQ-IMU-010`). | Cartes 1-tap. Alerte visuelle rouge + jauge si $\|\psi_{\text{offset}}\| > 12^\circ$. | **Friction :** Scanner 14 clubs avant de tester.<br>**Parade :** Mode *Proto-Bag 1-Club* opérationnel en $< 20\text{ s}$. |
| **2. Trépied & Angle `AUTO`** | Pose le téléphone sur trépied (2–3 m) et se met en position d'adresse. | Vérification `Spatial Calibration Frame` (`|roll| <= 1.0°`, `|pitch| <= 3.0°`, `REQ-SYNC-002`). `MediaPipe Pose 3D` mesure `torso_azimuth_deg` (`REQ-SYNC-009`). | Verrouillage automatique `AUTO → DTL` ($\ge 65^\circ$) ou `AUTO → FACE-ON` ($\le 25^\circ$). Si oblique $]25^\circ, 65^\circ[$ : alerte ambre `ERR_CAMERA_ANGLE_OBLIQUE_3_4`. | **Friction :** Oublier de changer DTL/Face-On en déplaçant le trépied, ou filmer en 3/4.<br>**Parade :** Détection auto + garde-fou 3/4 + override manuel 1-tap. |
| **3. Boucle Live 3 m** | S'adresse, fait 0–2 coups d'essai, frappe sa balle, jette un œil à 3 m. | Buffer vidéo circulaire 120–240 FPS (`≤ 1/1000s`). Si Palier 2+ : `ADDRESS_LOCKED_FIFO` $\rightarrow$ `BURST_TX_POST_SWING`, sync `Impact Sync Anchor` $\le \pm 2\text{ ms}$. | Bordure périmétrique verte. 4 chiffres géants (*Tempo*, *Vitesse Tête*, *Carry*, *Contact*) avec badges `■ PRÉCIS` vs `□ TOLÉRANT ±`. Coups `Dry Swing` en bandeau cyan non comptés. | **Friction :** Éblouissement soleil direct ou confusion coup d'essai / frappe.<br>**Parade :** Bascule 1-tap `☀ Soleil`, bordure 6–12 px, séparation stricte `dry_swing`. |
| **4. Deep Dive P1–P10 & Vérité Terrain** | Consulte un coup, saute entre `P1`..`P10` et annote son ressenti réel. | Auto-clip indexé sur `P7` ($t = 0\text{ ms}$) + `MediaPipe Pose 3D` + diagnostic technique (`Sync ms`, `PDM Peak`, `GYRO_SAT_ANY`). | Overlays adaptés à l'angle détecté (`DTL` vs `Face-On`), mode **Ghost Overlay**, et bloc **Vérité Terrain** en 3 taps gantés (*Contact*, *Vol*, *Miss/Laser*, `★`, `⚑`, note coup). | **Friction :** Clavier impossible avec un gant.<br>**Parade :** Zéro saisie clavier obligatoire ; boutons $\ge 48\text{ px}$. |
| **5. Bilan Coach & Export** | Clôture le seau, ajoute des tags/une note de séance, archive ou exporte. | Agrégation `PracticeSessionReport` hors `dry_swing`. Application de `REQ-COACH-002` (max 1–2 focus) et `REQ-COACH-003` ($\ge 5$ coups pour métriques `TOLERANT_ESTIMATED`). | Carte **Focus #1 (Cause Racine → Symptôme → Drill)**, dérive fatigue début/fin de seau, saisie note de séance, bouton **Sauver Historique** + **Exporter Bundle Fixture (.json)**. | **Friction :** Surcharge de stats ou perte des données de calibration.<br>**Parade :** 1 priorité unique + export JSON 1-tap pour `fixtures/simulation/`. |
| **6. Historique & Notes** | Consulte ses séances passées, édite une note à tête reposée, compare deux vidéos `P7`. | Stockage local persistant (`session_journal` + `shot_annotations`, `REQ-COACH-007`). | Liste filtrable (`Toutes`, `★ Épinglées`, `⚑ Flags Proto`, recherche texte), éditeur de notes complet, et bouton **`⇄ Comparer P7`** ouvrant le Studio en **Ghost Overlay**. | **Friction :** Oublier quel ressenti ou quelle version matérielle a produit un progrès.<br>**Parade :** Notes libres éditables à tout moment + tag version matériel/firmware. |

---

## 4. Architecture des Écrans Utilisateur (Navigation par Hub + Bouton Retour)

Principe directeur : **vision 100 % utilisateur, calme et ultra-épurée** (zéro barre d'onglets permanente en bas, zéro jargon technique, aucune info club/capteur superflue sur l'Accueil). La navigation s'effectue depuis le **Hub d'Accueil 2×2** puis par **bouton `← Retour`** en haut à gauche sur chaque vue. Les retours d'essai terrain restent isolés dans le tiroir **`💬`** accessible en haut à droite à côté de la bascule thème **`🌙 / ☀️`**.

| Vue | Rôle principal | Éléments visibles (épurés) |
| :--- | :--- | :--- |
| **`Accueil`** *(écran d'ouverture)* | Hub 2×2 éditorial & fond P3 | En-tête transparent minimal (`Kinetra` + `🌙/☀️`, sans statut club ni capteurs), titre *« Que voulez-vous faire aujourd'hui ? »*, **grille 2×2 de tuiles photoréalistes éditoriales discrètes (Version 2)** avec dégradé sombre en pied de tuile (**Practice** *cibles*, **Mon sac** *fers forgés*, **Parcours GPS** *green & drapeau*, **Carnet** *carnet de golf*), bandeaux translucides (*Priorité actuelle* & *Importer une vidéo*) sur fond **P3 (*Horizon Matinal Brumeux*)** *(décliné clair et sombre)*. Les écrans secondaires utilisent le fond **P2 (*Fairway Vu du Ciel*)** derrière des cartes translucides. |
| **`Calibrage AR`** *(plein écran)* | Cadrage épuré & balance intégrée | **Version A épurée** (zéro badge club, zéro bandeau redondant, zéro contrôle OLED/LED ici) : en haut 3 contrôles uniquement (`✕`, sélecteur **`Profil · DTL` \| `Face · FO`** indépendant de la caméra, et Flip caméra **`🔄`**) ; au centre **vraie silhouette contour de golfeur pro (`DTL`/`Face-On`)** + **balance trépied intégrée à l'horizon** à **2 états** : **Cyan Prêt (`≤ 5°` roulis / `≤ 10°` inclinaison)** avec `✓ DE NIVEAU` ou `✓ PRÊT · CORRIGÉ` (auto-compensation 2D) et bouton Bleu **`▶ Démarrer la séance`**, ou **Orange Bloqué (`> 5°` / `> 10°`)** avec bouton désactivé **`Redressez le trépied`** + lien discret *« Ignorer (test sans trépied) »* ; en bas pastilles **`0.5×` \| `1×`** + micro-puce capteur/FPS. |
| **`Mon sac`** | Configuration clubs & capteurs | Fond P2 + cartes translucides, grille 14 clubs Auto-ID, Balle (`Practice`/`Parcours`), 3 *Device Cards* et mode caméra préféré. |
| **`Séance` (Enregistrement Live)** | Capture mains libres & contrôles OLED/LED | Modes d'affichage couplés par défaut à la caméra : **Écran noir OLED `#000000`** en **Caméra Arrière `120 FPS`** et **HUD Live** en **Caméra Frontale `60 FPS`**. Les contrôles **`Écran : Auto / Allumé / Noir OLED`** et **`Flash LED silencieux : Activé / Coupé`** vivent directement sur cet écran (accessibles en 1 tap aussi bien sur la vue OLED noire que sur la carte *Écran & signal* en séance). **Pause intelligente** automatique dès qu'on quitte l'écran, mention `Prêt · Niveau auto-corrigé` si une compensation de trépied est active, et bascule **`⇄ DTL / Face-On`** en cours de séance. |
| **`Historique`** | Liste simple des coups de la séance | Liste mobile épurée (pas de tableau dense) : **Club**, badge **`DTL`/`FO`**, **2 métriques choisies max** par ligne (`⚙ Affichage`), filtres (`Club`, `DTL/Face-On`, `★`), accès direct **`📊 Bilan de séance`**, et 2 onglets **`Coups (N)` | `Essais (M)`** (suppression groupée 1-tap `Tout supprimer` + repêchage `Vrai coup` en 1 tap). |
| **`Bilan de séance`** *(Analyse globale)* | Synthèse Coach sur l'ensemble des coups | Calculée 100 % en local hors coups d'essai : **synthèse chiffrée** (coups, centrage `%`, tempo moy., portée moy.), **Priorités Coach V1/V2** (max 2 focus : Cause racine $\rightarrow$ Effet $\rightarrow$ Drill + accès direct au coup illustratif, avec mention honnête si $< 5$ coups sur métriques estimées), **récapitulatif par club**, **analyse de fatigue début/fin de seau**, et archivage 1-tap dans le `Carnet`. |
| **`Fiche Coup` (`Swing`)** | Coach du coup + Métriques en scroll + Analyse Vidéo | En-tête `Club`, angle (`DTL`/`Face-On`), mode caméra, pagination `‹ #N / M ›` et `★` ; **vignette impact compacte scrollable** ouvrant le **Studio d'Analyse Vidéo style OnForm** (marques 2D fines directement sur la vidéo — zéro squelette 3D) ; carte **Analyse par ton Coach (V1 déterministe + option V2 LLM local)** avec lien direct vers la marque vidéo concernée ; **scroll fluide sur toutes les métriques personnalisables** (24 métriques en 4 blocs + `⚙ Choisir les métriques` mémorisé). |
| **`Carnet`** | Bilan, Historique séances & Notes | Bouton `← Accueil`, **1 priorité du moment** + exercice conseillé, note de la séance du jour, **historique des séances** éditable avec export JSON. |

---

## 5. Critères de Succès UX du Prototype (Validation Terrain)

Chaque itération matérielle ou logicielle est validée au practice sur ces **6 KPI UX mesurables** :

| # | Indicateur UX | Objectif Go / No-Go | Protocole de mesure terrain |
| :--- | :--- | :--- | :--- |
| **1** | **Temps de mise en place (`Time-to-First-Shot`)** | **$\le 45\text{ s}$** entre ouverture de l'app et état `PRÊT` sur trépied (club déjà configuré). | Chronométrage sur 3 séances consécutives. |
| **2** | **Autonomie de la boucle live (Zéro contact)** | **$\ge 90\%$** des balles auto-capturées et découpées (`P1–P10`) sans toucher le téléphone. | Ratio coups auto-capturés / balles frappées du seau. |
| **3** | **Lisibilité à 3 mètres en extérieur** | Lecture du statut (`PRÊT`/`DRY`/`3-4`) et des 4 métriques en **$< 2\text{ s}$** sans marcher au trépied. | Test soleil direct sans toit avec mode `☀ Plein Soleil`. |
| **4** | **Fiabilité `ball_strike` vs `dry_swing`** | **$> 98\%$** de séparation exacte (aucun coup d'essai polluant les stats). | Audit des `⚑ Flags Proto` en fin de séance (`REQ-IMU-003/004`). |
| **5** | **Ergonomie gantée du Tagging Vérité Terrain** | Saisie *Contact + Vol* en **$\le 5\text{ s}$** avec gant porté, zéro erreur de tap. | Test sur 10 coups annotés consécutifs avec gant. |
| **6** | **Clarté `Précis` vs `Tolérant` & Valeur du Journal** | Compréhension immédiate sans légende + réutilisation effective des notes/comparaison `P7` à la séance $N+1$. | Revue croisée du bilan de séance et des notes archivées. |

---

## 6. Exigences Normatives UX (`REQ-UX-*`)

### `REQ-UX-001` — Mise en Place Rapide « Proto-Bag 1-Club »
> **When** l'utilisateur prépare une séance de practice sans avoir scanné un sac complet de 14 clubs, **the system shall** permettre de sélectionner ou créer manuellement un club unique (`SINGLE_CLUB_UPDATE`) et d'atteindre l'état `READY_FOR_SWING` en moins de $45\text{ s}$.

### `REQ-UX-002` — Mode Haute Visibilité « Plein Soleil à 3 m »
> **While** une séance de practice est active en extérieur, **the system shall** fournir une vue *Glanceable 3 m* limitée à 4 métriques primaires à fort contraste ($\ge 7:1$), une bordure périmétrique d'état visible à $3\text{ m}$, et une bascule 1-tap entre mode sombre (*Carbone*) et mode clair (*Plein Soleil*).

### `REQ-UX-003` — Ergonomie Gantée & Zéro Clavier Obligatoire en Boucle Live
> **While** l'utilisateur interagit avec les écrans *Setup*, *Live 3 m* et *Tagging Vérité Terrain* sur le terrain, **the system shall** dimensionner chaque commande tactile primaire à au moins $48 \times 48\text{ px}$ et ne jamais imposer de saisie clavier pour capturer, épingler, flagger ou annoter un coup.

### `REQ-UX-004` — Transparence Visuelle `PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`
> **When** une métrique est affichée dans *Live 3 m*, *Studio* ou *Bilan*, **the system shall** distinguer visuellement par style de badge distinct (plein pour `PRECISE_MEASURED`, contour avec marge `±` pour `TOLERANT_ESTIMATED`) sa provenance réelle selon le `Sensor Tier` actif (`REQ-API-003`).

### `REQ-UX-005` — Adaptation Automatique de l'UI à l'Angle Détecté (`REQ-SYNC-009`)
> **When** `video-sync` classifie automatiquement l'angle caméra en `dtl`, `face_on` ou `oblique_invalid`, **the system shall** adapter instantanément les overlays biomécaniques affichés dans *Live 3 m* et *Studio P1–P10* ou afficher un bandeau d'alerte visuel de recalage en cas d'angle oblique 3/4.

### `REQ-UX-006` — Carnet de Notes & Historique Comparatif Silencieux (`REQ-COACH-007`)
> **When** une séance est archivée localement, **the system shall** permettre de filtrer l'historique (épinglées, flags proto, texte libre), d'éditer les tags et la note de séance à tout moment sans TTS, d'ouvrir une comparaison synchronisée `P7` (*Ghost Overlay*) en 1 tap, et d'exporter un bundle JSON `Simulation Fixture`.

### `REQ-UX-007` — Modes d'Écran d'Enregistrement Couplés à la Caméra, Signaux Post-Clip & Pause/Reprise Intelligente
> **While** une séance d'enregistrement live est active après calibrage, **the system shall** :
> 1. Afficher par défaut un **écran noir OLED (`#000000`)** en mode **Caméra Arrière (`120–240 FPS`)** et le **HUD Live personnalisable** en mode **Caméra Frontale (`60 FPS`)**, tout en fournissant un contrôle explicite (`Auto / Allumé / Éteint`) permettant à l'utilisateur de forcer l'allumage ou l'extinction de l'écran quel que soit l'angle (`DTL` ou `Face-On`).
> 2. Déclencher les signaux de confirmation paramétrables (**flash LED arrière** et/ou **bip tonal**, zéro TTS) exclusivement **après la clôture du clip vidéo** ($t_{\text{P10}} + 0{,}5\text{ s}$) afin de ne jamais surexposer la capture.
> 3. Gérer une **pause et reprise intelligentes pilotées par l'état du trépied** :
>    - Quitter `Séance` vers `Historique` ou `Fiche Coup` suspend la capture sans interrompre la séance ; revenir sur `Séance` **réarme automatiquement la détection sans clic supplémentaire** si le gyroscope confirme que le téléphone n'a pas bougé du trépied.
>    - Si le téléphone a été **pris en main / déplacé**, l'app reste en pause et propose une vérification rapide ou un re-calibrage AR.
>    - Si l'utilisateur reste sur `Historique` ou `Fiche Coup` (hors lecture vidéo plein écran et hors pause manuelle explicite) alors que le téléphone est **fixe sur trépied** et sans toucher écran depuis $> 10\text{ s}$, la détection d'un retour à l'adresse sur le tapis (IMU ou caméra en veille légère) **rebascule automatiquement en `Séance`** pour ne manquer aucun coup.
>    - Une **pause manuelle explicite** (`⏸ Mettre en pause`) est toujours respectée jusqu'à reprise volontaire (`▶ Reprendre`).
> 4. Permettre de basculer **`DTL ⇄ Face-On`** en cours de séance via un re-calibrage AR rapide sans scinder la séance (chaque coup conservant son propre `camera_angle` et `camera_placement`).

### `REQ-UX-008` — Historique Simplifié des Coups, Gestion des Coups d'Essai & Fiche Coup Scrollable
> **When** l'utilisateur consulte ses coups pendant ou après une séance, **the system shall** :
> 1. Afficher une **liste simple** (sans tableau multi-colonnes dense) combinant Club, badge `DTL`/`FO` et **au maximum 2 métriques choisies par l'utilisateur**, filtrable par club, angle et favoris, avec un onglet dédié **`Essais`** proposant la suppression groupée en 1 tap (`Tout supprimer`) et le reclassement individuel en coup réel.
> 2. En mode HUD Live, permettre d'activer en 1 tap l'affichage des coups d'essai sous un style distinct **Bleu Glace (`COUP D'ESSAI · Non compté`)** limité aux métriques pertinentes sans balle.
> 3. Présenter la **Fiche Coup** en défilement vertical libre avec **toutes les métriques disponibles** (organisées en 4 blocs : *Vol de balle*, *Délivrance club*, *Impact & Shaft IMU*, *Tempo & Biomécanique vidéo*, chacune dotée de son badge `Précis`/`Estimé` selon le palier capteur actif), avec un sélecteur **`⚙ Choisir les métriques`** accessible directement sur la fiche (préréglages `Tout` / `Essentiel` + sélection libre mémorisée localement et modifiable à tout moment), et ouvrir la vidéo du swing en **Studio d'analyse plein écran** sur action dédiée.

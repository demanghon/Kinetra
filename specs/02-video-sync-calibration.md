# 02 — Studio d'Analyse Vidéo Pro, Découpage P1–P10, Tracés Biomécaniques & Synchronisation (`video-sync`)

- **Statut :** Normatif (Phase 2 — Niveau Pro Onform / V1 / Sportsbox)
- **Version :** 2.0.0
- **Modules cibles :** `src/video-sync` (TypeScript + Frame Processors natifs VisionCamera v4) & `src/client-app` (Skia 120 Hz)
- **Schéma associé :** [video-sync-session.schema.json](../schemas/video-sync-session.schema.json)
- **ADRs liés :** [ADR-0003](../docs/adr/0003-single-smartphone-v1-and-16g-impact-signature.md), [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)

---

## 1. Ambition Produit : Qualité d'Analyse Vidéo « Pro » (Palier 1 — Smartphone Seul)

L'analyse vidéo est le **socle du Palier 1** : même sans capteur IMU ni radar, Kinetra doit offrir un niveau de fluidité, de lisibilité et de rigueur biomécanique comparable aux meilleurs outils du marché (**Onform**, **V1 Golf**, **Sportsbox AI**).

### 1.1 Acquisition Haute Qualité, Modes Caméra & Contrôle Manuel de l'Obturation
- **Modes d'acquisition utilisateur (choix guidé au Setup)** :
  1. **Caméra Arrière `120–240 FPS` *(Recommandé — Qualité Studio Pro)*** : obturation rapide $\le \frac{1}{1000}\text{ s}$ (cible $\frac{1}{2000}\text{ s}$ en extérieur) pour un shaft et une tête nets à l'impact. L'écran faisant dos au joueur sur trépied, la validation de cadrage sur le tapis (joueur complet + `DTL`/`Face-On`) est confirmée sans TTS par **flash LED arrière** (tourné vers le golfeur) et/ou bip tonal discret optionnel.
  2. **Caméra Frontale `60 FPS` *(Mode Miroir 3 m)*** : l'écran fait face au golfeur pour vérifier son cadrage en direct et lire le HUD 3 m après chaque balle, en assumant explicitement la cadence `60 FPS` (adaptée à la posture `P1–P10`, au tempo et aux métriques IMU).
  3. **Mode Sans Vidéo (`IMU seul`, Palier 2+)** : smartphone posé au sol face au joueur à côté du tapis pour une lecture continue du HUD sans trépied.
- **Auto-découpage du swing (*Auto-Clip*)** : buffer vidéo circulaire en continu permettant d'isoler automatiquement chaque swing sur $[t_{\text{P1}} - 0.5\text{ s},\; t_{\text{P10}} + 0.5\text{ s}]$ sans que le joueur n'ait à revenir toucher son téléphone entre deux balles.
- **Topologie v1 & v2** : mono-smartphone en v1 (`dtl` ou `face_on` détectés automatiquement), nativement extensible à `dual_camera` (DTL + Face-On synchronisés sur $t = 0$) sans rupture de schéma.

---

## 2. Découpage Automatique des 10 Positions Clés (`Swing Phases P1–P10`)

Chaque swing enregistré est indexé automatiquement autour de l'impact (`P7`, $t = 0\text{ ms}$) selon le référentiel standard du coaching professionnel :

| Position | Nom | Définition cinématique | Utilité coaching principale |
| :--- | :--- | :--- | :--- |
| **`P1`** | **Address** | Fin de la fenêtre d'adresse stable avant le *takeaway*. | Posture, distance à la balle, alignement, *shaft lean* statique. |
| **`P2`** | **Takeaway (Shaft Parallel Back)** | Shaft horizontal au sol en montée. | Chemin de montée (*inside / on-plane / outside*), orientation de face. |
| **`P3`** | **Lead Arm Parallel Back** | Bras avant parallèle au sol en montée. | Armement des poignets (*wrist hinge*), profondeur des mains. |
| **`P4`** | **Top of Backswing** | Transition (vitesse angulaire nulle au sommet). | Rotation épaules/hanches (*X-Factor*), *sway*, *across the line / laid off*, temps de pause. |
| **`P5`** | **Lead Arm Parallel Down** | Bras avant parallèle au sol en descente. | *Shallowing* du shaft, transfert de pression/bassin vers la cible, maintien du *lag*. |
| **`P6`** | **Delivery (Shaft Parallel Down)** | Shaft horizontal au sol avant impact. | Position critique pré-impact : plan du shaft, face square, mains devant la cuisse arrière. |
| **`P7`** | **Impact ($t = 0\text{ ms}$)** | Instant de contact balle-club (ou *Low Point* en `Dry Swing`). | *Shaft lean*, ouverture du bassin, *early extension*, position de la tête, *scooping/flip*. |
| **`P8`** | **Trail Arm Parallel Follow** | Bras arrière parallèle au sol après impact. | Extension des bras (*release*), rotation thoracique, absence de *chicken wing*. |
| **`P9`** | **Extended Follow-Through** | Sortie du club côté cible. | Chemin de sortie, équilibre sur le pied avant. |
| **`P10`** | **Finish** | Fin de mouvement équilibrée. | Transfert complet du poids sur la jambe avant, équilibre final. |

L'interface vidéo permet de **sauter instantanément d'une position P1 à P10 en un tap** ou de naviguer image par image via une molette haptique $120\text{ Hz}$ (Skia).

---

## 3. Outils d'Analyse Biomécanique Pro (Automatiques + Dessin Manuel)

### 3.1 Superpositions Automatiques par Vue (MediaPipe Pose 3D + Clubhead Tracker)
- **En vue `DTL` (*Down-The-Line*)** :
  - **Double plan de swing (*Shaft Plane* & *Elbow/Shoulder Plane*)** tracé depuis P1.
  - **Ligne fessière (*Tush Line*)** pour quantifier l'**`Early Extension`** (avancée du bassin vers la balle entre P1 et P7, en cm).
  - **Boîte de tête (*Head Box*)** mesurant le déplacement vertical/avant-arrière de la tête.
  - **Inclinaison de colonne (*Spine Angle*)** à P1, P4 et P7 (maintien de posture).
  - **Tracé continu du chemin des mains et de la tête de club** (bleu en montée, orange en descente).
- **En vue `Face-On`** :
  - **Ligne verticale d'appui pied avant (*Lead Ankle Wall*)** pour mesurer la translation latérale du bassin (*pelvic shift* vs *sway* en arrière).
  - **Angle de *Shaft Lean* à l'impact (P7)** et détection du *casting / early release / scooping* entre P5 et P7.
  - **Rotation hanches / épaules & *X-Factor*** (différentiel épaules–hanches à P4 et P7).
  - **Dérive latérale de la tête** et contrôle du *Low Point*.

### 3.2 Outils Manuels & Comparaison Pro (Type Onform / V1 Golf)
- **Palette de dessin vectoriel Skia 120 Hz** : droites, angles mesurés en degrés, cercles (tête), flèches, couleurs personnalisées, persistantes sur la session.
- **Comparaison côte à côte (*Side-by-Side*)** : deux swings (ex. Fer 7 Décembre vs Fer 6 Avril, ou swing joueur vs swing de référence) **verrouillés automatiquement sur `P7` ($t = 0\text{ ms}$)** avec curseur temporel commun.
- **Superposition transparente (*Ghost Overlay*)** : alignement automatique sur l'origine balle $O_{\text{ball}}$ et l'échelle corporelle pour visualiser directement la différence de posture entre deux dates.

---

## 4. Calibration Spatiale & Synchronisation `Impact Sync Anchor` ($t = 0$)

### 4.1 Calibration Spatiale Guidée (`Spatial Calibration Frame`), Cadrage AR Plein Écran & Auto-Détection `DTL` / `Face-On`
1. **Viseur Réalité Augmentée (AR) Plein Écran** : pendant l'étape de cadrage, le flux vidéo temps réel occupe 100 % de l'écran (barres de navigation masquées) avec une superposition AR légère affichant :
   - **Niveau à bulle virtuel + ligne d'horizon dynamique** (IMU interne smartphone) : validation bloquée tant que $|\text{roll}| > 1.0^\circ$ ou $|\text{pitch}| > 3.0^\circ$.
   - **Estimation directe de distance (`Trop près` / `Idéal` / `Trop loin`) & Silhouette AR avec arc `P1–P4`** : projection géométrique à l'échelle (via `FOV` de l'objectif `1x` ou ultra grand-angle **`0.5x`**, taille joueur et gabarit tapis au sol — enrichie par `ARKit`/`ARCore`/LiDAR en natif) montrant en **bleu glace** les zones captées (pieds, posture, arc complet du club jusqu'au sommet `P4`) et en **orange signal / rouge** toute zone coupée.
   - **Repère « Ligne des mains » en `DTL`** : axe vertical guidant l'alignement de la caméra sur la ligne des mains (hauteur hanches $\approx 1{,}0\text{–}1{,}2\text{ m}$) plutôt que derrière la balle.
2. **Détection automatique 100 % mains libres (zéro clic) & Vérification `full_body_in_frame`** :
   - Dès l'ouverture du calibrage AR et la pose du téléphone sur trépied (immobile), l'utilisateur **n'a aucun bouton à cliquer** : il marche directement sur le tapis et se met à l'adresse. Dès que `MediaPipe Pose Landmarker 3D` valide le joueur complet (`full_body_in_frame == true`), le niveau trépied (`|roll| <= 1.0°`, `|pitch| <= 3.0°`) et l'angle `DTL`/`Face-On` pendant $1{,}5\text{ s}$, **1 flash LED arrière + 1 bip tonal court** (zéro TTS) lancent automatiquement la séance. En cas de troncature, de trépied penché ou d'angle oblique 3/4, **3 flashs rapides + double bip grave** invitent à recaler le trépied. Un bouton discret *Démarrer* reste disponible en repli manuel.
3. **Auto-détection d'angle caméra (`AUTO` par défaut)** : dès que le golfeur se place à l'adresse (`P1`), `MediaPipe Pose Landmarker 3D` mesure l'azimut du plan épaules/hanches (`torso_azimuth_deg`) par rapport à l'axe optique :
   - **$\le 25^\circ$ (face caméra)** $\implies$ verrouillage automatique en **`Face-On`** (*Lead Ankle Wall*, *Pelvic Shift*, *Shaft Lean* à P7).
   - **$\ge 65^\circ$ (profil)** $\implies$ verrouillage automatique en **`DTL`** (*Shaft/Shoulder Plane*, *Tush Line*, *DTL Launch Window*).
   - **Zone oblique $]25^\circ,\; 65^\circ[$** $\implies$ état **`oblique_invalid`** avec alerte visuelle ambre (`ERR_CAMERA_ANGLE_OBLIQUE_3_4`). Un basculement manuel 1-tap reste disponible à tout moment.

### 4.2 Synchronisation Milliseconde via Piste Audio Technique Muette (Sans TTS)
Conformément à [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), la piste audio PCM $48\text{ kHz}$ de la vidéo est exploitée **uniquement comme signal technique muet** (jamais restituée en synthèse vocale) :
- **En `ball_strike`** : filtre passe-bande ($2.5\text{–}12\text{ kHz}$) + détection STA/LTA du pic acoustique d'impact $t_{\text{audio,peak}}$, corrigé du temps de vol acoustique $d_{\text{cam}} / c_{\text{air}}(T_{\text{amb}})$ $\implies$ alignement avec le front IMU $\pm 16\,g$ (ou déclencheur radar) à $\le \pm 2.0\text{ ms}$.
- **En `dry_swing`** : corrélation croisée entre le *Low Point* visuel et le pic de vitesse angulaire IMU ($\le \pm 8.0\text{ ms}$).

### 4.3 Fenêtre de Départ DTL (`DTL Launch Window`) — Limites Physiques Assumées
En mode `dtl`, le tracker `YOLOv11n` tente d'isoler la balle sur $[0\text{ ms}, +60\text{ ms}]$ :
- **Angles de lancement ($\theta_{\text{launch,video}}, \phi_{\text{launch,video}}$)** : exploitables en `TOLERANT_ESTIMATED` ($\pm 1.5^\circ\text{ à }2.5^\circ$) lorsque la cadence est $\ge 120\text{ FPS}$ et la lumière suffisante (`launch_visibility_confidence >= 0.50`).
- **Vitesse de balle depuis caméra DTL seule** : géométriquement limitée (mouvement quasi parallèle à l'axe optique $\implies$ faible précision, toujours `TOLERANT_ESTIMATED` ; remplacée par la mesure `PRECISE_MEASURED` dès l'ajout du Radar Doppler 1D au Palier 3A).

---

## 5. Exigences Normatives (`REQ-SYNC-*`)

### `REQ-SYNC-001` — Capture Haute Cadence & Obturation Courte
> **While** un enregistrement vidéo de swing est actif, **the system shall** capturer le flux à $\ge 60\text{ FPS}$ ($120\text{–}240\text{ FPS}$ par défaut si supporté) avec une vitesse d'obturation cible $\le \frac{1}{1000}\text{ s}$ en lumière extérieure afin d'éliminer le flou du club à l'impact.

### `REQ-SYNC-002` — Calibration Spatiale Guidée Obligatoire
> **When** une session vidéo est initialisée, **the system shall** vérifier $|\text{roll}| \le 1.0^\circ$, $|\text{pitch}| \le 3.0^\circ$ et la validation du gabarit au sol avant d'autoriser l'état `READY_FOR_SWING`.

### `REQ-SYNC-003` — Synchronisation Acousto-Inertielle Milliseconde (`ball_strike`)
> **When** un `ball_strike` survient avec capteur IMU ou radar connecté, **the system shall** aligner la timeline vidéo/audio PCM muette et la timeline capteur sur l'`Impact Sync Anchor` ($t = 0$) en corrigeant $d_{\text{cam}} / c_{\text{air}}$ avec une erreur résiduelle $\le \pm 2.0\text{ ms}$.

### `REQ-SYNC-004` — Repli de Synchronisation en `Dry Swing`
> **If** le swing est classifié `dry_swing`, **then the system shall** aligner la vidéo et l'IMU par corrélation du *Low Point* cinématique à $\le \pm 8.0\text{ ms}$ près.

### `REQ-SYNC-005` — Découpage Automatique des 10 Positions (`P1–P10`) & Auto-Clip
> **When** un swing est capturé (même au Palier 1 sans IMU), **the system shall** découper automatiquement le clip autour du swing et indexer les 10 positions clés `P1` à `P10` relatives à `P7` ($t = 0$) pour permettre une navigation en 1 clic et une lecture image par image à $120\text{ Hz}$.

### `REQ-SYNC-006` — Extraction Biomécanique 2D/3D On-Device (`MediaPipe Pose 3D`)
> **When** une séquence vidéo est analysée, **the system shall** exécuter localement `MediaPipe Pose Landmarker 3D` (GPU/NPU) pour calculer les 33 points squelettiques et les métriques pro (*Early Extension*, *Spine Angle*, *Pelvic Shift*, *X-Factor*, *Head Stability*, *Swing Plane Deviation*, *Shaft Lean at P7*), chacune accompagnée de sa `MetricProvenance`.

### `REQ-SYNC-007` — Outils de Dessin Vectoriel & Comparaison Synchronisée (`Side-by-Side` / `Ghost Overlay`)
> **When** l'utilisateur sélectionne deux swings (y compris de séances différentes), **the system shall** les synchroniser automatiquement sur `P7` ($t = 0$) et proposer les modes côte à côte et superposition transparente ainsi que les outils de dessin vectoriel (lignes, angles, cercles).

### `REQ-SYNC-008` — Fenêtre de Départ DTL (`DTL Launch Window`) avec Provenance Explicite
> **Where** la vue est `dtl` et `launch_visibility_confidence >= 0.50`, **the system shall** extraire $\theta_{\text{launch,video}}$ et $\phi_{\text{launch,video}}$ via `YOLOv11n` sur $[0, +60\text{ ms}]$ en les qualifiant explicitement en `TOLERANT_ESTIMATED`.

### `REQ-SYNC-009` — Auto-Détection d'Angle Caméra (`DTL` / `Face-On`) & Garde-Fou Oblique 3/4
> **While** le mode caméra est réglé sur `auto` et que le golfeur est détecté à l'adresse (`P1`), **the system shall** classifier automatiquement `primary_camera_role` en `face_on` ou `dtl` via l'orientation 3D épaules/hanches (`MediaPipe Pose 3D`), autoriser un forçage manuel 1-tap, et afficher une alerte visuelle `ERR_CAMERA_ANGLE_OBLIQUE_3_4` si l'angle mesuré tombe dans la zone oblique $]25^\circ,\; 65^\circ[$.

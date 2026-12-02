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

## 3. Outils d'Analyse Biomécanique Pro (Marques 2D sur Vidéo — Style OnForm, Zéro Avatar 3D)

Principe ergonomique retenu : **aucun avatar/squelette 3D détaché de la vidéo**. Toutes les aides visuelles sont des **marques vectorielles 2D fines et lumineuses (`Skia 120 Hz`) posées directement sur la vidéo plein écran** (inspiration OnForm), avec bouton **`👁`** pour masquer/afficher tous les calques en 1 tap et **3 mini-tuiles chiffrées en bas d'écran** dont le tap saute directement à la position clé (`P4`/`P6`/`P7`) et isole la marque correspondante.

### 3.1 Marques Vectorielles Automatiques par Vue (100 % Local — Analyse 2 Passes)
- **Pipeline 100 % local en 2 passes** (cache JSON $\sim 40\text{ Ko/coup}$, rendu `Skia 120 Hz` instantané ensuite) :
  1. **Passe 1 (Corps `P1–P10`)** : `MediaPipe Pose Full` ($\sim 9\text{ Mo}$) sous-échantillonné à `30 FPS` sur le clip de $2{,}2\text{–}2{,}5\text{ s}$ ($\approx 65\text{ images} \implies 1{,}0\text{–}1{,}8\text{ s}$).
  2. **Passe 2 (Fenêtre critique `P5–P8`)** : `YOLOv11n` `int8` ($\sim 3\text{ Mo}$) à `120–240 FPS` uniquement sur $\approx 0{,}25\text{ s}$ autour de l'impact ($\approx 30\text{ images} \implies 0{,}3\text{–}0{,}6\text{ s}$) pour le tracé bicolore fin du club.
- **En vue `DTL` (*Down-The-Line*) — 8 marques 2D disponibles** :
  - **Tracé bicolore de la tête de club** (**Bleu Glace `#38BDF8`** en montée `P1→P4`, **Orange Signal `#FF5A1F`** en descente/impact `P4→P8`).
  - **Double plan du swing (*Shaft Plane* & *Shoulder Plane*)** tracé depuis `P1`.
  - **Ligne fessière (*Tush Line*)** pour quantifier l'**`Early Extension`** (avancée du bassin entre `P1` et `P7`, en cm).
  - **Cercle de tête (*Head Circle*)** et **ligne de colonne chiffrée (`°`)** (`P1` vs `P7`).
  - **Chemin des mains (*Hand Path*)**, **ligne verticale des mains à `P1`** et **alignement pieds / épaules à `P1`**.
- **En vue `Face-On` — 10 marques 2D disponibles** :
  - **Tracé bicolore mains/club** (Bleu Glace montée $\rightarrow$ Orange Signal descente).
  - **Mur pied avant (*Lead Ankle Wall*)** et **Double mur / *Sway Box*** (hanche arrière + pied avant).
  - **Angle de *Shaft Lean* à l'impact (`P7`)** avec repère de référence (*early release / scooping*).
  - **Cercle de tête**, **axe colonne/sternum**, **inclinaison épaules & hanches chiffrée (`°`)**, **ligne verticale de la balle (`P1`)**, **angle de *Lag* bras/shaft (`P5–P7`)** et **extension bras avant (`P8`)**.
- **Préréglages & personnalisation sans limite** : 3 préréglages intégrés (**`Essentiel`**, **`Posture`**, **`Club & Plan`**) + création/suppression de **préréglages utilisateur personnalisés sans limite de nombre de marques actives**, stockés localement. Toutes les marques restent **100 % non-destructives** (jamais incrustées dans la vidéo source, masquables en 1 tap via **`👁`**).

### 3.2 Palette de Dessin Escamotable, Molette Crantée & Comparaison Synchronisée `P7`
- **Palette de dessin fine sur le bord droit** (masquée par défaut, affichée au tap sur `✎ Dessin`) : droites, angles mesurés en degrés, cercles, tracé libre, 3 couleurs contrastées (`Bleu Glace`, `Orange Signal`, `Blanc`), `Annuler` / `Effacer`, persistés sur le coup.
- **Molette crantée haptique (`120 Hz`) & pas-à-pas** : défilement fluide image par image (`‹ -1` / `▶/⏸` / `+1 ›`, vitesses `1x / 0.5x / 0.25x / 0.1x`) + saut direct `P1 · P4 · P6 · P7 · P10`.
- **Comparaison synchronisée sur `P7` ($t = 0\text{ ms}$)** : sélection d'un 2e swing de **même angle** (`DTL` avec `DTL`, `Face-On` avec `Face-On`), bascule 1-tap **Côte à côte** $\leftrightarrow$ **Superposition (*Ghost Overlay* avec opacité)** pilotés par une seule molette commune.

### 3.3 Spécifications Techniques Minimum & Recommandées du Smartphone (100 % Local)

| Critère | Minimum viable *(Profil Léger / Standard)* | Recommandé *(Profil Pro)* |
| :--- | :--- | :--- |
| **OS & API** | iOS `16+` ou Android `12+` (API `31`, Camera2 `FULL`) | iOS `17+` ou Android `14+` (Camera2 `LEVEL_3`) |
| **SoC / NPU** | Apple `A13` (iPhone 11 / SE 2) ou Snapdragon `865 / 7+ Gen 2` / Tensor `G1` / Dimensity `8100` | Apple `A15+` (iPhone 13+ / Pro LiDAR) ou Snapdragon `8 Gen 2+` / Tensor `G3+` |
| **RAM** | `4 Go` (iOS) / `6 Go` (Android) | `6 Go+` (iOS) / `8–12 Go` (Android) |
| **Caméra arrière** | `1080p @ 60 FPS` (ou `720p @ 120 FPS`), `1x` | `1080p @ 120–240 FPS` + ultra grand-angle `0.5x` + shutter $\le 1/1000\text{ s}$ |
| **Écran & Stockage** | `2 Go` libres min. | Dalle **OLED** ($\ge 1000\text{ nits}$, mode écran noir `#000000`) + `5–10 Go` libres |

> **Auto-calibration matérielle au 1er lancement (`REQ-SYNC-010`)** : un micro-benchmark local de 5 frames sélectionne automatiquement le profil `Pro` (`Pose Full` + `YOLOv11n` 120 FPS), `Standard` (`Pose Full` 30 FPS + `YOLOv11n` `P5–P8`) ou `Léger` (`Pose Lite` $\sim 5\text{ Mo}$, `60 FPS`). Sur Android, lorsque la session `CameraConstrainedHighSpeedCaptureSession` verrouille l'exposition en `AUTO`, le pipeline privilégie `120 FPS` en extérieur lumineux et propose un repli `60 FPS` obturation manuelle en intérieur sombre.

---

## 4. Calibration Spatiale & Synchronisation `Impact Sync Anchor` ($t = 0$)

### 4.1 Calibration Spatiale Guidée (`Spatial Calibration Frame`), Cadrage AR Épuré & Compensation d'Inclinaison
1. **Viseur Réalité Augmentée (AR) Plein Écran Épuré (Version A)** : pendant l'étape de cadrage, le flux vidéo temps réel occupe 100 % de l'écran (barres de navigation masquées, zéro badge club ni texte verbeux) avec uniquement :
   - **Barre haute minimale (3 contrôles)** : retour `✕`, sélecteur segmenté **`Profil · DTL` | `Face · FO`** *(100 % indépendant du choix caméra : la caméra arrière `120–240 FPS` est utilisable aussi bien en `DTL` qu'en `Face-On`, idem en caméra frontale `60 FPS`)*, et bouton **Flip caméra** (`🔄`).
   - **Silhouette anatomique réaliste de golfeur pro (contour lumineux `DTL` / `Face-On`)** + **balance du trépied intégrée directement à l'horizon central** (roulis + inclinaison façon viseur photo pro) :
     - **État Cyan — Prêt (`|roll| <= 5.0°` et `|pitch| <= 10.0°`)** : validation autorisée immédiatement (`✓ DE NIVEAU` si `|roll| <= 2.5°` et `|pitch| <= 4.0°`, ou **`✓ PRÊT · CORRIGÉ`** jusqu'à `5.0° / 10.0°`), avec retour haptique au verrouillage. Dans la zone `auto-corrigée`, Kinetra enregistre `(rollDeg, pitchDeg)` sur la séance et applique automatiquement une **rotation 2D inverse (`-rollDeg`)** exacte ainsi qu'une **correction perspective verticale (`1 / cos(pitchDeg)`)** aux repères et métriques 2D (`tilt_auto_compensated = true`).
     - **État Orange — Trop incliné (`|roll| > 5.0°` ou `|pitch| > 10.0°`)** : bouton principal désactivé (`Redressez le trépied`, `ERR_CAMERA_TILT_OUT_OF_BOUNDS`) afin d'éviter la parallaxe 3D non corrigeable et les vidéos visuellement penchées. Un lien discret *« Ignorer (test sans trépied) »* reste disponible pour les essais à la main en intérieur.
   - **Dock bas épuré** : sélecteur optique **`0.5×` | `1×`** (en caméra arrière), micro-puce capteur/FPS (`ARRIÈRE · 120 FPS` / `FRONTALE · 60 FPS`) et bouton principal **`▶ Démarrer la séance`**. Les options **Écran noir OLED** et **Flash LED silencieux** sont déportées sur l'écran `Séance`.
2. **Détection mains libres & Vérification `full_body_in_frame`** :
   - En mode trépied mains libres, dès que `MediaPipe Pose Landmarker 3D` valide le joueur complet (`full_body_in_frame == true`), le niveau trépied dans l'enveloppe prête (`|roll| <= 5.0°`, `|pitch| <= 10.0°`) et l'angle `DTL`/`Face-On` pendant $1{,}5\text{ s}$, un signal silencieux paramétrable (zéro TTS) confirme le départ. Le déclenchement manuel 1-tap (`▶ Démarrer la séance`) reste le flux direct par défaut sur mobile.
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

### `REQ-SYNC-002` — Calibration Spatiale Guidée à 2 États & Auto-Compensation Géométrique
> **When** une session vidéo est initialisée, **the system shall** vérifier $|\text{roll}| \le 5.0^\circ$ et $|\text{pitch}| \le 10.0^\circ$ avant d'autoriser l'état `READY_FOR_SWING` (`ERR_CAMERA_TILT_OUT_OF_BOUNDS` au-delà, hors contournement explicite *test sans trépied*), sauvegarder l'inclinaison mesurée sur la session, et appliquer automatiquement une rotation 2D inverse ($-\text{roll}$) ainsi qu'une compensation perspective verticale ($1/\cos(\text{pitch})$) aux mesures 2D lorsque $|\text{roll}| > 2.5^\circ$ ou $|\text{pitch}| > 4.0^\circ$.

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

### `REQ-SYNC-010` — Analyse Vidéo 100 % Locale en 2 Passes & Profil Matériel Adaptatif
> **When** un auto-clip de swing est analysé localement sur le smartphone sans appel réseau, **the system shall** exécuter le pipeline en 2 passes (`MediaPipe Pose` à `30 FPS` sur le clip complet + `YOLOv11n` haute cadence uniquement sur la fenêtre critique `P5–P8`), mettre en cache les coordonnées vectorielles 2D (zéro avatar 3D) pour un rendu `Skia 120 Hz` instantané, et adapter automatiquement la complexité du modèle (`Pro` / `Standard` / `Léger`) au profil matériel détecté au premier lancement.

### `REQ-SYNC-011` — Échelle Métrique par la Taille Déclarée du Golfeur
> **When** une séquence vidéo est analysée et que le profil golfeur est configuré, **the system shall** convertir les repères `MediaPipe` en pixels isotropes (x × largeur, y × hauteur, jamais en pourcentages d'axes différents), dériver l'échelle `cm_per_px` de la longueur du tibia à `P1` (genou → cheville = $0.246 \times H_{\text{déclarée}}$, Drillis & Contini), la recouper par la silhouette à l'adresse ($\approx 0.86 \times H$, `confidence = low` si l'écart dépasse 20 %), et enregistrer `golfer_scale` sur la session. **If** la taille n'est pas renseignée, **then the system shall** ne produire **aucune** métrique en centimètres (angles, tempo et phases restent disponibles) et inviter le golfeur à la renseigner dès l'écran de calibrage.

### `REQ-SYNC-012` — Côté Directeur selon la Main Dominante Déclarée
> **When** une séquence est analysée, **the system shall** définir le côté directeur (*lead*) à partir de `handedness` du profil (droitier ⇒ côté gauche, gaucher ⇒ côté droit) pour le mur du pied avant, le transfert du bassin et l'extension du bras directeur, et ne l'inférer depuis l'ordre des chevilles que si la main dominante est inconnue.

### `REQ-SYNC-013` — Géométrie du Club du Sac (Longueur & Lie) comme Référence de Plan
> **When** une séquence `dtl` est analysée avec une échelle valide, **the system shall** utiliser la longueur et le lie du **club actif du sac du golfeur** (jamais un preset générique) pour tracer la ligne du shaft à l'adresse (mains → tête de club estimée à l'angle de lie), étendue en plan de shaft, marquée `TOLERANT_ESTIMATED`, et exposer l'écart vertical tête de club ↔ ligne des chevilles (`ground_gap_cm`) comme contrôle de cohérence de l'échelle.

### `REQ-SYNC-014` — Aucune Métrique Fabriquée en Séance Smartphone
> **While** aucun capteur de mesure (IMU, radar) n'est réellement connecté, **the system shall** enregistrer chaque coup de séance à partir d'un clip vidéo réel analysé localement, en `telemetryMode = video_only`, sans aucune valeur de vol de balle, de délivrance du club ou de physique d'impact, et laisser à `null` (affiché « — ») toute métrique biomécanique non mesurée — jamais une valeur typique ou aléatoire.

### `REQ-SYNC-015` — Détection de Swing en Direct par le Téléphone (Banc d'Essai, ADR-0011)
> **While** le téléphone enregistre la vidéo témoin d'une série du banc d'essai, **the system shall** détecter en direct, indépendamment du capteur, chaque swing à partir du mouvement dans l'image et du son d'impact de la piste audio (capteur technique muet), et enregistrer pour chacun l'instant de début, l'impact ou son absence, l'instant de fin et la classification `ball_strike` / `dry_swing`, datés sur l'horloge du téléphone et en numéro d'image, **and shall not** afficher ces détections pendant une série en caméra arrière (affichage autorisé sur l'aperçu en caméra frontale).

### `REQ-SYNC-016` — Calibrage Caméra Enregistré avec chaque Vidéo et Cadence Réellement Obtenue
> **When** une vidéo de séance ou de série démarre après un changement de vue ou de caméra, **the system shall** faire passer le golfeur par le calibrage (`REQ-SYNC-002`) et enregistrer avec la vidéo : vue (`dtl` / `face_on`), caméra (`rear` / `front`), objectif et zoom, roulis et tangage mesurés, correction automatique appliquée ou contournement « Ignorer », résolution et cadence demandées **et** réellement obtenues (horodatages des images), et taille déclarée du golfeur utilisée comme échelle.

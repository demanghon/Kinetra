# Catalogue des points de contrôle et des défauts — Marquage vidéo v2

Status: needs-triage
Date: 2026-12-01
Lié à : `PLAN.md`, `proto/render_examples.py`

Tout est mesurable **en local sur le téléphone**. Chaque ligne dit par quel moyen, avec quelle vue, et quelle marque l'affiche. Les valeurs cibles sont des plages usuelles d'enseignement pour un golfeur droitier ; elles seront ajustées par club et par profil (taille, souplesse) dans les specs.

## Légende

**Vues** : `FO` = face-on (de face) · `DTL` = down the line (derrière, dans l'axe de la cible) · `ZOOM` = photo rapprochée des mains.

**Moyens de mesure (tous locaux)**

| Code | Moyen | Fiabilité attendue |
| :--- | :--- | :--- |
| `P2D` | MediaPipe Pose, points 2D dans l'image | bonne quand l'articulation est visible |
| `P3D` | MediaPipe Pose, coordonnées 3D (mètres) | bonne pour les angles d'articulation et les rotations ; ne jamais juger un point caché |
| `SEG` | Segmentation MediaPipe multiclass (silhouette, peau, vêtements) | bonne pour les contours (fesses, dos, bras peint) |
| `HAND` | MediaPipe Hand Landmarker (21 points par main) | moyenne avec un gant, bonne en photo rapprochée |
| `BALL` | Détection de la balle à l'adresse (cercle blanc immobile) | bonne à l'arrêt |
| `CLUB0` | Shaft à l'arrêt (contours + Hough) | bonne à l'adresse (confiance 1,0 dans le prototype) |
| `CLUB` | Shaft et tête en mouvement | **insuffisant à 30 i/s** ; à retester en 240 i/s puis petit modèle entraîné |
| `CAL` | Calibration trépied / ligne de visée (`tripod-calibration.ts`) | nécessaire pour tout ce qui dépend de la cible |
| `IMU` | Capteur GeoTrick sur le grip | précis pour le club (plan, face, tempo) |
| `RADAR` | Radar 1D / complet | précis pour vitesse, chemin, face, angle d'attaque |

Provenance affichée : `PRECISE_MEASURED` pour IMU / radar, `TOLERANT_ESTIMATED` pour tout ce qui vient de la vidéo.

**Marques** : `LIGNE` repère fixe · `TRACÉ` courbe lissée qui se dessine · `MEMBRE` bras ou jambe peint rouge/vert · `ANNEAU` + `ARC` d'angle sur articulation · `COULOIR` zone verte · `MUR` barre verticale · `AXE` ligne pointillée · `GRAPHE` mesure sur tout le swing avec bande cible · `BADGE` ✓/✗ · `VALEUR` chiffre avec plage.

---

## 1. Positions statiques (adresse, P1)

Analysées sur l'image immobile juste avant la montée. Peuvent aussi être vérifiées **avant le coup**, en direct, avec un retour visuel.

| # | Point de contrôle | Vue | Mesure | Défauts possibles | Cible indicative | Marque |
| :- | :--- | :- | :- | :--- | :--- | :--- |
| S1 | **Grip main gauche** : jointures visibles, V pouce–index | ZOOM / FO | `HAND` | grip faible (0–1 jointure), grip fort (4 jointures), trop dans la paume | 2–3 jointures, V vers l'épaule droite | points de la main + `VALEUR` jointures, `BADGE` |
| S2 | **Grip main droite** : V, recouvrement | ZOOM / FO | `HAND` | main droite trop dessous (fermée) ou dessus (ouverte), mains séparées | V parallèle à celui de gauche | idem |
| S3 | **Position de balle** | FO | `BALL` + `P2D` (chevilles) | balle trop centrée / trop avancée pour le club | fer court : centre ; fer 7 : légèrement avant ; driver : talon avant | `LIGNE` balle + `LIGNE` pieds |
| S4 | **Largeur de stance** | FO | `P2D` chevilles / épaules | trop serré (instable), trop large (rotation bloquée) | fers ≈ largeur d'épaules ; driver un peu plus | `LIGNE` épaules ↔ pieds |
| S5 | **Mains et shaft à l'adresse** (« club sur la cuisse gauche ») | FO | `CLUB0` + `P2D` | shaft penché en arrière, mains derrière la balle, mains trop en avant | fers : mains au niveau de la cuisse gauche, shaft légèrement penché vers la cible | `LIGNE` shaft + `VALEUR` angle |
| S6 | **Répartition du poids** | FO | `P2D` centre de masse estimé vs pieds | trop sur le pied arrière (fers), trop sur l'avant (driver) | fers 50/50 à 55 % avant ; driver ≈ 40/60 | `AXE` du centre de masse + `VALEUR` % |
| S7 | **Inclinaison du buste (colonne)** | DTL | `P3D` / `P2D` | trop droit, trop penché | ≈ 35–45° par rapport à la verticale | `AXE` colonne + `ARC` |
| S8 | **Forme du dos** | DTL | `SEG` silhouette | dos rond (posture en C), dos creusé (posture en S) | dos plat | contour du dos coloré |
| S9 | **Flexion des genoux** | DTL | `P3D` | genoux tendus, trop fléchis (assis) | ≈ 15–25° | `ANNEAU` + `ARC` |
| S10 | **Bras et mains sous les épaules** | DTL | `P2D` | mains trop loin (bras tendus vers la balle), trop près (coincé) | verticale épaule → mains | `LIGNE` verticale mains P1 |
| S11 | **Distance à la balle** | DTL | `BALL` + `P2D` | trop près / trop loin | environ une main entre cuisse et grip | `VALEUR` |
| S12 | **Équilibre avant / arrière** | DTL | `P2D` genou–cheville | poids sur les talons ou sur les orteils | genoux au-dessus de l'avant-pied | `AXE` genou → pied |
| S13 | **Alignement pieds / hanches / épaules** | DTL | `P2D` + `CAL` | ouvert, fermé, épaules ouvertes (cause du over the top) | parallèle à la ligne de visée | trois `LIGNE` + ligne de visée |
| S14 | **Inclinaison des épaules** | FO | `P2D` | épaules à plat, trop penchées | épaule droite plus basse, ≈ 5–10° | `LIGNE` épaules + `VALEUR` |
| S15 | **Position de la tête** | FO | `P2D` | tête devant la balle | tête légèrement derrière la balle | `LIGNE` tête ↔ `LIGNE` balle |
| S16 | **Face du club à l'adresse** | ZOOM / DTL | `IMU` (vidéo non fiable) | face ouverte / fermée | carrée à la ligne de visée | `VALEUR` (tier IMU) |

---

## 2. Positions dynamiques, phase par phase

### P1 → P2 : départ (club parallèle au sol à la montée)

| # | Point | Vue | Mesure | Défauts | Cible | Marque |
| :- | :--- | :- | :- | :--- | :--- | :--- |
| D1 | **Trajectoire des mains au départ** | DTL | `P2D` | départ trop à l'intérieur, trop à l'extérieur | mains restent sur la ligne des pieds jusqu'à P2 | `TRACÉ` mains |
| D2 | **Shaft à P2** | DTL | `CLUB` | tête de club derrière les mains (intérieur), devant (extérieur) | shaft parallèle à la ligne des pieds, tête au-dessus des mains | `LIGNE` shaft |
| D3 | **Bascule latérale (sway)** | FO | `P2D` hanche arrière | le bassin glisse vers l'arrière | hanche arrière reste dans l'axe de P1 (≤ 4 cm) | `AXE` + `VALEUR` (prototype C) |
| D4 | **Départ « en bloc »** | FO | `P3D` | les mains partent seules (poignets), rotation trop tardive | épaules et bras partent ensemble | `MEMBRE` bras |

### P2 → P4 : montée et sommet

| # | Point | Vue | Mesure | Défauts | Cible | Marque |
| :- | :--- | :- | :- | :--- | :--- | :--- |
| D5 | **Bras avant tendu** | FO | `P3D` | bras plié (perte d'amplitude, contact irrégulier) | coude > 165° quand il est visible | `MEMBRE` peint (prototype B) |
| D6 | **Armé des poignets à P3** | FO / DTL | `P2D` + `CLUB` | armé trop tôt / trop tard / absent | ≈ 90° entre avant-bras et shaft à P3 | `ARC` poignet |
| D7 | **Plan à P3** | DTL | `CLUB` | shaft trop plat ou trop vertical | l'extrémité du grip pointe entre la balle et la ligne des pieds | `COULOIR` + `LIGNE` |
| D8 | **Rotation des épaules au sommet** | FO / DTL | `P3D` | rotation insuffisante | ≈ 85–100° | `ARC` épaules + `VALEUR` |
| D9 | **Rotation du bassin au sommet** | FO / DTL | `P3D` | trop (perte de ressort) ou trop peu | ≈ 40–50° | `ARC` bassin + `VALEUR` |
| D10 | **Écart épaules – bassin (X-factor)** | DTL | `P3D` | écart faible | ≈ 40–50° | deux `LIGNE` + `VALEUR` |
| D11 | **Flexion du genou arrière gardée** | FO / DTL | `P3D` | jambe arrière qui se tend (perte de posture) | flexion ≥ 60 % de celle de P1 | `MEMBRE` jambe + `ARC` (prototype D) |
| D12 | **Poids côté arrière (pas de pivot inversé)** | FO | `P2D` centre de masse + tête | pivot inversé : poids sur l'avant au sommet | centre de masse au-dessus du pied arrière | `AXE` |
| D13 | **Tête stable** | FO / DTL | `P2D` | tête qui part en arrière, monte ou descend | ≤ 4–5 cm de déplacement | `ANNEAU` tête (cercle P1) |
| D14 | **Hauteur des fesses / angle de colonne gardé** | DTL | `SEG` + `P3D` | se relever à la montée | angle de colonne ± 5° de P1 | `GRAPHE` + `AXE` (prototype G) |
| D15 | **Coude arrière** | DTL / FO | `P3D` | coude qui s'écarte (« flying elbow ») | coude pointe vers le sol | `MEMBRE` bras arrière |
| D16 | **Longueur de la montée** | FO | `CLUB` / `P2D` mains | trop long (overswing), trop court | shaft ≈ parallèle au sol au sommet (fers : un peu moins) | `ARC` + `VALEUR` |
| D17 | **Club au sommet** | DTL | `CLUB` | croisé (« across the line »), ouvert (« laid off ») | shaft parallèle à la ligne de visée | `LIGNE` shaft |
| D18 | **Poignet avant au sommet** | ZOOM / FO | `HAND` (difficile) / `IMU` | poignet creusé (face ouverte), bombé (face fermée) | poignet plat | `VALEUR` (tier IMU de préférence) |

### P4 → P6 : transition et début de descente

| # | Point | Vue | Mesure | Défauts | Cible | Marque |
| :- | :--- | :- | :- | :--- | :--- | :--- |
| D19 | **Séquence de démarrage** | FO / DTL | `P3D` vitesses de rotation | les épaules ou les bras partent avant le bassin | bassin → buste → bras → club | `GRAPHE` des quatre vitesses (240 i/s conseillé) |
| D20 | **Transfert vers l'avant** | FO | `P2D` hanche avant vs `MUR` | pas de transfert (reste sur l'arrière), glissade excessive | hanche avant arrive au mur à P7 | `MUR` (prototype C) |
| D21 | **Pousser dans le sol (« push down »)** | FO / DTL | `P3D` genoux + hauteur du bassin | pas d'appui : jambes passives | léger abaissement puis extension de la jambe avant | `ANNEAU` + `ARC` genoux, `GRAPHE` hauteur bassin |
| D22 | **Chemin des mains en descente** | DTL | `P2D` | over the top : mains qui sortent par-dessus | mains dans le couloir P5–P6 | `TRACÉ` + `COULOIR` (prototype A) |
| D23 | **Lag (angle bras–shaft)** | FO | `P2D` + `CLUB` | casting : angle perdu trop tôt | angle conservé jusqu'à P6 (≈ 90°) | `ARC` poignet |
| D24 | **Shaft à P6** | DTL | `CLUB` | trop vertical (steep), coincé trop à l'intérieur (stuck) | shaft sur ou sous le plan, parallèle à la ligne des pieds | `COULOIR` + `LIGNE` |
| D25 | **Tempo** | — | `P2D` mains (phases) | transition précipitée, arrêt au sommet | montée / descente ≈ 3:1 | barre de rythme sur la timeline |

### P6 → P8 : impact et sortie de balle

| # | Point | Vue | Mesure | Défauts | Cible | Marque |
| :- | :--- | :- | :- | :--- | :--- | :--- |
| D26 | **Fesses vers la balle (early extension)** | DTL | `SEG` contour + `P2D` | les fesses avancent vers la balle, le buste se relève | fesses sur la ligne de P1 (≤ 3 cm) | `LIGNE` fesses + `GRAPHE` (prototype G) |
| D27 | **Hauteur de la tête** | DTL / FO | `P2D` | se relever (tête qui monte), plonger | ≤ 4 cm de variation | `LIGNE` tête + `GRAPHE` (prototype G) |
| D28 | **Mains devant la balle (shaft lean)** | FO | `P2D` + `CLUB` | flip : poignets cassés, shaft penché en arrière | mains devant la balle, shaft penché vers la cible | `LIGNE` shaft + `VALEUR` |
| D29 | **Ouverture du bassin à l'impact** | DTL / FO | `P3D` | bassin fermé (bloqué), trop ouvert | ≈ 30–45° ouvert | `ARC` bassin |
| D30 | **Épaules à l'impact** | FO / DTL | `P3D` | épaules très ouvertes (vient du over the top) | ≈ carrées à légèrement ouvertes | `LIGNE` épaules |
| D31 | **Poids sur le pied avant** | FO | `P2D` centre de masse | reste sur l'arrière | ≈ 80–90 % sur l'avant | `MUR` + `AXE` |
| D32 | **Jambe avant** | FO | `P3D` | genou qui s'effondre vers la cible, jambe molle | jambe qui se tend à l'impact | `MEMBRE` jambe (prototype D) |
| D33 | **Tête derrière la balle** | FO | `P2D` + `BALL` | tête devant la balle à l'impact | tête derrière la ligne de balle | `LIGNE` balle |
| D34 | **Extension des deux bras à P8** | FO | `P3D` | coude avant plié (« chicken wing ») | deux bras tendus | `MEMBRE` bras avant |

### P8 → P10 : finish

| # | Point | Vue | Mesure | Défauts | Cible | Marque |
| :- | :--- | :- | :- | :--- | :--- | :--- |
| D35 | **Équilibre au finish** | FO | `P2D` stabilité sur 1–2 s | déséquilibre, pas en arrière | finish tenu ≥ 2 s | `BADGE` |
| D36 | **Poids sur le pied avant, talon arrière levé** | FO | `P2D` | finish sur le pied arrière | quasi tout le poids sur l'avant | `AXE` |
| D37 | **Rotation complète** | FO / DTL | `P3D` | rotation arrêtée | ceinture face à la cible | `ARC` bassin |
| D38 | **Dos cambré (« reverse C »)** | FO | `SEG` / `P3D` | dos très cambré (risque lombaire) | buste droit au-dessus de la jambe avant | contour coloré |

---

## 3. Sur tout le swing (courbes)

Ces mesures se lisent mieux en `GRAPHE` sous la vidéo, avec la bande cible et le curseur synchronisé.

| # | Mesure suivie | Vue | Mesure | Défaut révélé |
| :- | :--- | :- | :- | :--- |
| C1 | Distance des fesses à la ligne de P1 | DTL | `SEG` | early extension, perte de posture |
| C2 | Hauteur de la tête | DTL / FO | `P2D` | se relever, plonger |
| C3 | Angle de colonne | DTL | `P3D` | perte des angles |
| C4 | Position latérale du bassin | FO | `P2D` | sway, glissade, pas de transfert |
| C5 | Rotation épaules et bassin | FO / DTL | `P3D` | séquence, X-factor, rotation bloquée |
| C6 | Hauteur du bassin | FO / DTL | `P2D` | absence de « push down », se relever |
| C7 | Angle du coude avant | FO | `P3D` | bras plié, chicken wing |
| C8 | Vitesse des mains | FO / DTL | `P2D` | tempo, décélération avant l'impact |

---

## 4. Club et balle (selon le niveau de capteurs)

| # | Mesure | Smartphone seul | + IMU GeoTrick | + Radar |
| :- | :--- | :--- | :--- | :--- |
| K1 | Plan du club pendant tout le swing | estimé, à 240 i/s seulement (`CLUB`) | mesuré | — |
| K2 | Chemin de club (in-to-out / out-to-in) | estimé à partir des mains | estimé | mesuré |
| K3 | Face à l'impact | non | mesurée | mesurée |
| K4 | Angle d'attaque | non | estimé | mesuré |
| K5 | Vitesse de tête de club | non | mesurée | mesurée |
| K6 | Point d'impact sur la face | non | estimé (vibration) | estimé |
| K7 | Tempo exact (début de montée, sommet, impact) | estimé (vidéo + son) | mesuré | — |

---

## 5. Où en est le prototype

| Marque | Points couverts | État |
| :--- | :--- | :--- |
| A — Chemin des mains + couloir | D1, D22 | ✅ courbe lissée, progression fluide |
| B — Bras avant peint | D5, D34 | ✅ bras + main peints, pas de jugement si coude caché |
| C — Sway + mur | D3, D20, D31 (partiel) | ✅ |
| D — Genoux | D11, D21, D32 | ✅ |
| E — Mode coach | n'importe quel point | ✅ premier jet |
| F — Tête de club | D2, D7, D16, D17, D24, K1 | ❌ à 30 i/s, à retester en 240 i/s |
| G — Fesses + tête sur tout le swing | D14, D26, D27, C1, C2 | ✅ |
| Statique (S1–S16) | — | à faire : photo d'adresse + `HAND`, `BALL`, `CLUB0` |
| Rotations 3D (D8–D10, D29, D37) | — | à faire, `P3D` déjà disponible |

## 6. Suite

1. Valider ce catalogue (ajouter ou retirer des points, ajuster les plages).
2. Le transformer en exigences `REQ-VIDEO-*` (une par point) et en `schemas/overlay-rule.schema.json`.
3. Associer chaque `fault_code` du coach à ses points de contrôle (remplace le tableau de `PLAN.md` § 5).

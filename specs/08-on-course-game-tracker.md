# 08 — Analyse de Partie sur Parcours, Auto-Détection Club, Filtrage Coups d'Essai, GPS & Strokes Gained (`course-tracker`)

- **Statut :** Normatif (Phase 2 — Nouveau Pilier #4, Inspiré Arccos / Shot Scope / Decade) — **Hors V1** ([ADR-0008](../docs/adr/0008-v1-scope-camera-plus-grip-imu-and-dual-camera-tier.md) : planifié après la V1 practice caméra + capteur)
- **Version :** 1.0.0
- **Module cible :** `src/course-tracker` (TypeScript 100 % On-Device : BLE Auto-ID + GPS Smartphone) & `src/client-app`
- **Schéma associé :** `schemas/course-round.schema.json` *(à créer avant implémentation `src/`)*
- **ADRs liés :** [ADR-0004](../docs/adr/0004-xiao-nrf52840-sense-gpio-mount-id-and-ulp-wake.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)

---

## 1. Objectif & Expérience sur le Parcours (Zéro Saisie, Zéro Coup d'Essai Parasite)

Le mode **`On-Course Round`** transforme le duo **Smartphone (GPS dans la poche/chariot) + Capteur `GeoTrick IMU` (`Wake-on-Use`)** en un tracker de partie automatique complet (équivalent Arccos / Shot Scope, sans abonnement annuel) :

1. **Autonomie garantie sur 18 trous** : grâce au mode `Wake-on-Use` ([01-hardware-imu-shaft.md](./01-hardware-imu-shaft.md) §3), le capteur consomme $\sim 25\,\mu\text{A}$ entre les coups et tient facilement plusieurs parties complètes de 4–5 heures sur son accu LiPo $85\text{ mAh}$.
2. **Détection automatique du club joué** : dès que le joueur clipse le capteur sur l'embase du club choisi (`mount_slot_id` $\in [1..14]$), `course-tracker` identifie le club actif sans sortir le téléphone.
3. **Filtrage automatique des coups d'essai (`Dry Swing Rejection`)** :
   - Sur le parcours, un joueur fait souvent 1 à 2 coups d'essai avant de frapper sa balle.
   - Chaque swing sans saturation $\pm 16\,g$ ni pic PDM d'impact (`swing_event_type == "dry_swing"`) est **automatiquement écarté** du comptage de coups, des distances GPS et du score.
   - **Coups courts / Chips / Putts à faible énergie** : comme un putt ou un chip court de $5\text{ m}$ peut ne pas saturer l'accéléromètre à $16\,g$, un mode dédié `SHORT_GAME_LOW_SHOCK` (détection par pic PDM muet + décélération axiale nette $< 16\,g$ lorsque le club détecté est un `putter` ou `wedge`, complété par un bouton rapide 1-tap sur l'écran de verrouillage / montre si oubli) garantit qu'aucun coup d'approche ou putt n'est perdu.
4. **Ergonomie avec 1 capteur amovible (et compatibilité oubli)** :
   - Le transfert magnétique en « D » d'un club à l'autre prend $< 2\text{ secondes}$ en sortant le club du sac.
   - Si le joueur oublie occasionnellement de clipser le capteur sur un coup (ou sur le green), une édition ultra-rapide en 1 clic sur le trou en cours permet d'ajouter/corriger un coup ou le nombre de putts.

---

## 2. Enregistrement GPS des Coups & Distances Réelles (`PRECISE_MEASURED`)

### 2.1 Calcul Géodésique des Distances Réelles par Club (*Real On-Course Gapping*)
Lorsqu'un coup réel `ball_strike` $k$ est validé à l'instant $t_k$ :
1. `course-tracker` enregistre la position GNSS haute précision `(lat_k, lon_k, horizontal_accuracy_m)` du smartphone (moyennée sur une fenêtre de $2.0\text{ s}$ autour de l'adresse pour réduire le bruit GPS).
2. Lorsque le coup suivant $k+1$ est validé sur le même trou (ou lorsque le joueur marque le drapeau/fin de trou sur le green), la **distance réelle totale jouée** du coup $k$ est calculée par formule géodésique (Vincenty / Haversine corrigée du dénivelé si disponible) :
   $$D_{\text{played},k} = \text{geodesic\_distance}\big((\text{lat}_k, \text{lon}_k),\; (\text{lat}_{k+1}, \text{lon}_{k+1})\big)$$
3. **Qualification `MetricProvenance`** :
   - Si `horizontal_accuracy_m <= 8.0 m` pour les deux points $\implies$ `PRECISE_MEASURED` (`source: "GPS_COURSE"`, incertitude terrain $\pm 3\text{–}5\text{ m}$).
   - Si `horizontal_accuracy_m > 8.0 m` (sous-bois dense) $\implies$ `TOLERANT_ESTIMATED` (`ERR_GPS_ACCURACY_LOW`).
4. **Affinage automatique du sac (*Smart Club Gapping*)** : après $\ge 5$ coups GPS valides (hors coups recentrés/provisoires/pénalités) avec un même club, `course-tracker` calcule la distance réelle médiane, le quartile haut (bon coup) et la dispersion gauche/droite sur le parcours, et enrichit le `Club Profile`.

### 2.2 Déduplication & Protection Anti-Faux-Coups
- **Fenêtre anti-rebond spatiale/temporelle** : deux déclenchements distants de moins de $5\text{ s}$ au même endroit (ex. gratte / remise en place / choc du club dans le sac) sont fusionnés ou signalés pour confirmation en 1 tap.
- **Détection de remise au sac** : le déclipsage (`mount_slot_id == 0`) ou les chocs à vitesse angulaire faible ($\|\vec{\omega}\| < 250^\circ/\text{s}$) ne déclenchent **jamais** un coup.

---

## 3. Calcul Automatique du Score, Statistiques Classiques & `Strokes Gained`

### 3.1 Carte de Score & Statistiques Automatiques par Trou
À partir de la cartographie du trou (`par`, position tee, polygone fairway, polygone green, position drapeau) et de la séquence de coups GPS :
- **Score brut & relatif au Par** (Birdie, Par, Bogey, Double+…), score Stableford / Net selon l'index du joueur.
- **FIR (*Fairway in Regulation*)** : sur les Par 4 et Par 5, le coup #2 part-il du polygone fairway ?
- **GIR (*Green in Regulation*)** : la balle atteint-elle le green en $\le \text{Par} - 2$ coups ?
- **Putts** : nombre de coups joués avec le `putter` (ou depuis le polygone green).
- **Scrambling / Up & Down** : pourcentage de pars sauvés après un GIR manqué.
- **Pénalités & Coups hors-limites** : ajout rapide en 1 tap (`+1 Pénalité Eau`, `+2 OB/Drop`).

### 3.2 Calcul des **Strokes Gained** (Benchmarks Scratch / Handicap Cible)
Pour chaque coup $k$ partant d'un lie $L_k \in \{\text{TEE}, \text{FAIRWAY}, \text{ROUGH}, \text{SAND}, \text{RECOVERY}, \text{GREEN}\}$ à une distance $d_k$ du drapeau et arrivant en $(L_{k+1}, d_{k+1})$ (avec pénalité $p_k \in \{0, 1, 2\}$) :
$$\text{SG}_k = E(L_k, d_k) - E(L_{k+1}, d_{k+1}) - 1 - p_k$$
où $E(L, d)$ est la table de référence du nombre moyen de coups pour finir le trou (benchmark sélectionnable : **PGA Tour**, **Index 0 / Scratch**, **Index 10**, **Index 18**).

Les gains/pertes sont agrégés en 4 secteurs normatifs :
1. **`SG:OTT`** (*Off-The-Tee*) : mises en jeu sur Par 4 & Par 5.
2. **`SG:APP`** (*Approach*) : coups d'approche vers le green ($> 30\text{ m}$ ou mises en jeu de Par 3).
3. **`SG:ARG`** (*Around-The-Green*) : petit jeu $\le 30\text{ m}$ hors green (chips, pitchs, sorties de bunker).
4. **`SG:PUTT`** (*Putting*) : coups joués sur le green.

### 3.3 Boucle Fermée Parcours $\leftrightarrow$ Coach (`coach-engine`)
Après chaque partie, `course-tracker` transmet automatiquement le bilan `Strokes Gained` et les tendances de dispersion au module [07-coach-and-practice-analytics.md](./07-coach-and-practice-analytics.md) : si le joueur perd par exemple `-2.8 coups` en `SG:APP` avec des coups courts à droite au Fer 7, la prochaine séance de practice démarre avec cette priorité identifiée.

---

## 4. Exigences Normatives (`REQ-COURSE-*`)

### `REQ-COURSE-001` — Auto-Détection du Club Joué & Filtrage des Coups d'Essai
> **While** une partie (`On-Course Round`) est active au Palier $\ge 2$, **the system shall** identifier automatiquement le club actif via `mount_slot_id` (`1..14`) et **rejeter automatiquement** tout swing classifié `dry_swing` ou choc de manipulation ($\|\vec{\omega}\| < 250^\circ/\text{s}$) afin qu'aucun coup d'essai ne soit enregistré dans la partie.

### `REQ-COURSE-002` — Capture des Coups Courts & Putts (`SHORT_GAME_LOW_SHOCK`)
> **When** le club détecté est un `putter` ou un `wedge` exécutant un coup court sous le seuil de saturation $16\,g$, **the system shall** activer la détection basse énergie (PDM muet + décélération axiale) et offrir une confirmation/ajustement tactile en 1 clic par trou.

### `REQ-COURSE-003` — Enregistrement GPS & Distances Réelles par Club (`PRECISE_MEASURED`)
> **When** un coup valide est détecté sur un trou, **the system shall** enregistrer ses coordonnées GNSS, calculer la distance géodésique réelle jusqu'au coup suivant (ou drapeau), taguer la distance `PRECISE_MEASURED` si la précision GNSS est $\le 8.0\text{ m}$ (`TOLERANT_ESTIMATED` sinon), et mettre à jour le *gapping* réel du sac.

### `REQ-COURSE-004` — Calcul Automatique du Score, FIR, GIR & Putts
> **When** un trou se termine (balle rentrée ou passage au départ du trou suivant), **the system shall** calculer automatiquement le score brut/net, les indicateurs `FIR`, `GIR`, `putts`, `scrambling` et permettre une correction manuelle instantanée (notamment pour les pénalités).

### `REQ-COURSE-005` — Calcul des `Strokes Gained` & Boucle vers le Coach
> **When** une partie de 9 ou 18 trous est clôturée, **the system shall** calculer `SG:OTT`, `SG:APP`, `SG:ARG` et `SG:PUTT` par rapport au benchmark handicap choisi par le joueur et transmettre le profil de pertes de coups à `coach-engine` pour prioriser les entraînements suivants.

### `REQ-COURSE-006` — Fonctionnement Dégradé Palier 1 (Smartphone Seul sans IMU)
> **Where** aucun capteur `GeoTrick IMU` n'est connecté (`TIER_1_SMARTPHONE`), **the system shall** permettre le suivi complet d'une partie GPS (distances, score, FIR/GIR, Strokes Gained) via un bouton rapide de marquage de coup + sélection de club en 1 tap.

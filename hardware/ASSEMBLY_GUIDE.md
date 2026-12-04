# Guide de Montage — Capteur GeoTrick IMU (Prototype v2 Rond `Ø45 × 16 mm`)

Ce guide rassemble le schéma de câblage électronique, les consignes de sécurité LiPo, l'assemblage mécanique du boîtier rond 2 demi-coques (**2 vis M3 × 12 mm Leroy Merlin**) et la table de codage 4 bits des 14 embases de clubs.

---

## 1. Schéma de Câblage Électronique

> [!NOTE]
> **Version v1 (test au scotch, banc d'essai)** : schéma et notice réduits aux 4 soudures et au scotch, sans boîtier ni Auto-ID — voir [hardware/v1/](./v1/README.md).

![Schéma de montage électronique GeoTrick IMU v2](./firmware/wiring_diagram_geotrick_v2.png)

---

## 2. Nomenclature & Outillage

### Déjà dans ta commande initiale
- **1 × Seeed Studio XIAO BLE nRF52840 Sense** (`102010469` / Code `37557`)
- **1 × Accu LiPo `3,7 V 85 mAh` `L301525`** (Code `09958`)
- **1 × Inverseur unipolaire miniature ON-ON `ESP101`** (Code `07179`)
- **Fils souples `0,20 mm²`** (`FC25J` / `FC25V`) + **gaine thermorétractable** (`FTK01`)
- **Fer à souder Antex 18W**, étain `0,5 mm`, tresse, pince

### Complément Prototype #1 (trouvable à Leroy Merlin)
- **2 × Vis métaux `M3 × 12 mm`** (ou `M3 × 10 mm`) — vissage direct dans les avant-trous `Ø2,7 mm` de la coque inférieure (zéro insert laiton)
- **Ruban double-face fort 3M** (VHB ou 3M Fixation Extrême) — amortissement LiPo + fixation de la 1re embase sur le grip
- **Ruban isolant d'électricien** (ou Kapton) — isolation des soudures au dos de la XIAO
- **1 × Petit joint torique / élastique** — sécurité anti-éjection sur les 2 ergots latéraux lors des premiers swings au practice
- **1 × Câble USB-C Data** (transfert de données + recharge)

### Pièces imprimées en 3D (`hardware/cad/v2/`)
- [geotrick_pod_base_v2.stl](./cad/v2/geotrick_pod_base_v2.stl) — Coque inférieure ronde (`Ø45 mm`)
- [geotrick_pod_lid_v2.stl](./cad/v2/geotrick_pod_lid_v2.stl) — Capot supérieur chanfreiné + port PDM + flèche `▲ FACE`
- [geotrick_lipo_shield_plate_v2.stl](./cad/v2/geotrick_lipo_shield_plate_v2.stl) — Plaque isolante LiPo (`1,0 mm`)
- [geotrick_butt_cap_mount_v2.stl](./cad/v2/geotrick_butt_cap_mount_v2.stl) — Embase club non-destructive (pion lisse `Ø3,0 mm`)

---

## 3. Étape 0 — Flasher la XIAO **avant** de souder la batterie

> [!IMPORTANT]
> **Règle d'or avant toute soudure :** branche d'abord la XIAO **seule** en USB-C sur ton téléphone, appli Kinetra installée : elle installe toute seule le firmware (`REQ-IMU-019`, voir encadré suivant). À défaut, flashe depuis le PC le firmware [geotrick_bench](./firmware/geotrick_bench/README.md) (banc d'essai, v1 au scotch) — ou l'ancien squelette [geotrick_xiao_nrf52840.ino](./firmware/geotrick_xiao_nrf52840/geotrick_xiao_nrf52840.ino) — qui verrouille le courant de charge du `BQ25101` à **`50 mA`** (`P0.13 = HIGH`). Cela protège durablement ta petite LiPo `85 mAh` ($\le 0,6\,\text{C}$).

> [!NOTE]
> **Mises à jour du capteur : toujours par Kinetra.** Branche le capteur en USB-C sur le téléphone. Android ouvre Kinetra (coche « Toujours » la première fois), qui lit la version du capteur et, si elle est plus ancienne que celle de l'appli (ou si le capteur est vide), la met à jour après un compte à rebours de 3 s que tu peux annuler. Accepte les demandes d'accès USB, ne débranche pas pendant la barre de progression ; « Capteur mis à jour » n'apparaît qu'après relecture de la nouvelle version. Si le capteur est déjà à jour, rien n'est envoyé. Sans fil (Bluetooth) : ticket 24, plus tard.

> [!TIP]
> **Banc d'essai Palier 2 (`REQ-IMU-014`) :** pour les premiers swings de mesure (saturation gyro/accéléro, coup réel vs swing à vide), flashe plutôt le firmware d'acquisition [geotrick_bench](./firmware/geotrick_bench/README.md) (FIFO 1660 Hz, stockage flash KSW1, BLE `KinetraSwing`, export USB). Il force lui aussi la charge à `50 mA` dès le démarrage. Fixation provisoire au scotch, protocole 20 swings fer 7 + driver et analyse : voir son README.

---

## 4. Étape 1 — Soudures Alimentation LiPo + Interrupteur `ESP101` *(4 soudures)*

> [!CAUTION]
> **Sécurité LiPo obligatoire :**
> 1. **Ne coupe et ne dénude JAMAIS les 2 fils de la LiPo en même temps** avec une pince métallique (court-circuit immédiat). Travaille **un fil à la fois**.
> 2. **Ne JAMAIS inverser `BAT+` et `BAT−`** au dos de la XIAO (détruit instantanément le circuit de charge `BQ25101`). Vérifie les marquages `+` et `−` gravés sur le PCB à la loupe avant de souder.
> 3. **Ne JAMAIS relier la 3e broche (`OFF`) de l'interrupteur `ESP101` au fil noir (`−`)** : elle doit rester totalement libre et isolée.

### Procédure pas-à-pas
1. **Étamage léger** : dépose une minuscule goutte d'étain (`0,5 mm`) sur les 2 pads dorés **`BAT+`** et **`BAT−`** situés au **dos** de la XIAO, ainsi que sur la **broche centrale (`COM`)** et **une broche latérale (`ON`)** de l'inverseur `ESP101`.
2. **Fil NOIR (`−`) de la LiPo `L301525`** $\rightarrow$ soude-le **directement sur le pad `BAT−`** au dos de la XIAO (longueur utile ~25–30 mm pour pouvoir plier proprement dans le boîtier).
3. **Fil ROUGE (`+`) de la LiPo `L301525`** $\rightarrow$ enfile un morceau de gaine thermo, puis soude-le sur la **broche centrale (`COM`)** de l'inverseur `ESP101`. Rétrécis la gaine thermo.
4. **Liaison `ON` $\rightarrow$ `BAT+`** : soude un petit fil souple `0,20 mm²` (~25 mm) entre la **broche latérale `ON`** de l'`ESP101` et le pad **`BAT+`** au dos de la XIAO (avec gaine thermo côté interrupteur).
5. **Broche latérale `OFF` (3e broche)** : protège-la avec un petit capuchon de gaine thermo — **aucun fil dessus**.
6. **Isolation mécanique** : pose un petit carré de **ruban isolant** (ou Kapton) par-dessus les soudures `BAT+` / `BAT−` au dos de la XIAO.

### Contrôle avant fermeture
- Bascule `ESP101` sur **OFF** $\rightarrow$ la XIAO s'éteint.
- Bascule `ESP101` sur **ON** $\rightarrow$ la XIAO s'allume.
- Branche le câble USB-C avec `ESP101` sur **ON** $\rightarrow$ la LED orange de charge s'allume (puis s'éteint à pleine charge).

---

## 5. Étape 2 — Assemblage Mécanique dans le Boîtier Rond (`Ø45 × 16 mm`)

**Notice illustrée, une image par étape (façon IKEA) :** [notice_montage_v2.pdf](./cad/v2/notice/notice_montage_v2.pdf) — liste des pièces, soudures, test au scotch (étapes 4–5) et boîtier (étapes 6–13). Régénérer : `blender --background --python hardware/cad/blender_ikea_steps.py -- /tmp/geotrick_ikea` puis `python3 hardware/cad/ikea_layout.py /tmp/geotrick_ikea hardware/cad/v2/notice`.

![Notice : liste des pièces](./cad/v2/notice/00_pieces.png)

**Vidéo explicative du montage (2 min 23) :** [geotrick_montage_explique_v2.mp4](./cad/v2/geotrick_montage_explique_v2.mp4) — chaque pièce, chaque soudure et chaque étape, avec le nom des composants à l'écran.

![Les étapes du montage](./cad/v2/geotrick_montage_explique_v2_etapes.jpg)

![Coupes réelles de la CAO : jeux, plaque isolante](./cad/v2/cad_v2_blueprint.png)

> Régénérer la vidéo après un changement de CAO : `blender --background --python hardware/cad/blender_assembly_explainer.py -- /tmp/geotrick_frames` puis `python3 hardware/cad/explainer_overlay.py /tmp/geotrick_frames hardware/cad/v2/geotrick_montage_explique_v2.mp4`.

### Ordre d'empilage dans la coque inférieure (`geotrick_pod_base_v2`)
1. **Amortissement LiPo** : colle une fine bande de double-face 3M au fond du berceau rectangulaire (`35,5 × 16,5 mm`) et pose la **LiPo `L301525`** à plat (fils orientés vers le côté `+X`, face à l'encoche de la plaque).
2. **Plaque isolante `1,0 mm`** (`geotrick_lipo_shield_plate_v2`) : glisse-la au-dessus de la LiPo, l'encoche côté `+X` pour laisser remonter proprement les 2 fils de batterie.
3. **Carte XIAO nRF52840 Sense** : pose-la sur les 4 colonnettes d'appui, **port USB-C face au tunnel arrière (`−X`)** et face composants (micro PDM, LED, bouton Reset) **vers le haut**.
4. **Interrupteur `ESP101`** : insère-le dans son logement encastré côté `+X` (flanc avant), curseur accessible de l'extérieur mais protégé en retrait ; immobilise-le avec une pointe de colle chaude ou double-face fin.
5. **Capot supérieur** (`geotrick_pod_lid_v2`) : aligne la flèche **`▲ FACE`** côté `+X` (au-dessus de l'`ESP101`) et le tunnel USB-C côté `−X`, emboîte la lèvre circulaire, puis serre doucement les **2 vis `M3 × 12 mm`** (ne pas forcer en fin de serrage dans le plastique).

> [!TIP]
> **Vérification rapide une fois fermé :** tu dois pouvoir brancher le câble USB-C sans ouvrir le boîtier, voir la LED par le petit trou supérieur, accéder au bouton Reset avec un trombone, et actionner l'`ESP101` avec un tee ou l'ongle.

---

## 6. Étape 3 — Câblage Auto-ID 4-Bits des 14 Embases *(avec Connecteurs Pogo-Pin 5 broches)*

> [!NOTE]
> **Pour le tout premier test sur 1 club (sans Pogo-Pin)** : tu peux ignorer cette étape et laisser `D0..D3` non câblés (ou souder temporairement un petit fil entre `D0` et `GND` pour simuler l'embase **Club #1**).

### Côté Capteur (Pogo-Pin Mâle 5 broches dans la coque inférieure)
Relie les 5 broches du connecteur Pogo-Pin mâle aux pastilles de la **face supérieure** de la XIAO en passant les fils dans le canal sous la LiPo :
- **Broche 1** $\leftrightarrow$ **`D0`**
- **Broche 2** $\leftrightarrow$ **`D1`**
- **Broche 3** $\leftrightarrow$ **`D2`**
- **Broche 4** $\leftrightarrow$ **`D3`**
- **Broche 5** $\leftrightarrow$ **`GND`** *(2e broche en haut à droite sous `5V`)*

### Côté Embases de Clubs (Pogo-Pin Femelle 5 pastilles)
Au dos de chaque embase, soude des petits ponts de fil `0,20 mm²` vers **`GND` (broche 5)** puis noie les soudures dans une goutte de résine époxy 2K (étanchéité IP67) :

| Embase | Club exemple | Code lu `(D3, D2, D1, D0)` | Ponts à souder vers `GND` |
| :---: | :--- | :---: | :--- |
| **Déclipsé** | *(Veille Deep Sleep `15 µA`)* | `1111` | Aucun (circuit ouvert) |
| **`#1`** | Driver (`1W`) | `1110` | `D0` $\rightarrow$ `GND` |
| **`#2`** | Bois 3 (`3W`) | `1101` | `D1` $\rightarrow$ `GND` |
| **`#3`** | Hybride (`4H`) | `1100` | `D1, D0` $\rightarrow$ `GND` |
| **`#4`** | Fer 4 (`4I`) | `1011` | `D2` $\rightarrow$ `GND` |
| **`#5`** | Fer 5 (`5I`) | `1010` | `D2, D0` $\rightarrow$ `GND` |
| **`#6`** | Fer 6 (`6I`) | `1001` | `D2, D1` $\rightarrow$ `GND` |
| **`#7`** | Fer 7 (`7I`) | `1000` | `D2, D1, D0` $\rightarrow$ `GND` |
| **`#8`** | Fer 8 (`8I`) | `0111` | `D3` $\rightarrow$ `GND` |
| **`#9`** | Fer 9 (`9I`) | `0110` | `D3, D0` $\rightarrow$ `GND` |
| **`#10`** | Pitching Wedge (`PW`) | `0101` | `D3, D1` $\rightarrow$ `GND` |
| **`#11`** | Gap Wedge (`50°`) | `0100` | `D3, D1, D0` $\rightarrow$ `GND` |
| **`#12`** | Sand Wedge (`56°`) | `0011` | `D3, D2` $\rightarrow$ `GND` |
| **`#13`** | Lob Wedge (`60°`) | `0010` | `D3, D2, D0` $\rightarrow$ `GND` |
| **`#14`** | Putter | `0001` | `D3, D2, D1` $\rightarrow$ `GND` |

---

## 7. Montage Non-Destructif sur le Club

1. **Dégraisse** le sommet du grip à l'alcool isopropylique et laisse sécher.
2. **Découpe une rondelle** de double-face 3M (`Ø25 mm` avec un trou central pour le pion) et colle-la dans le logement sous l'embase `geotrick_butt_cap_mount_v2`.
3. **Aligne à l'œil la flèche `▲ FACE`** de l'embase perpendiculairement au bord d'attaque (*leading edge*) de la face du club (en visant la cible), puis enfonce le pion lisse `Ø3 mm` dans le trou d'évent du grip en pressant fermement 30 secondes. *(L'étalonnage gravitaire `REQ-IMU-010` compense automatiquement jusqu'à $\pm 12^\circ$ d'écart.)*
4. **Sécurité Prototype #1** : avant d'avoir les aimants N52 des connecteurs Pogo-Pin, enfile un **petit joint torique / élastique** autour des 2 ergots latéraux (boîtier + embase) lors de tes premiers swings au practice.

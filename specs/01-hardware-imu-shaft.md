# 01 — Matériel GeoTrick IMU (XIAO nRF52840 Sense), Firmware FIFO 1 kHz, CAO B-Rep (`build123d`) & Compensation Shaft (`imu-engine`)

- **Statut :** Normatif (Phase 2 — Réalignement Matériel, Firmware & CAO)
- **Version :** 2.0.0
- **Modules cibles :** `src/imu-engine` (Rust FFI & WASM), `hardware/firmware/`, `hardware/cad/` (Python `build123d` $\rightarrow$ `.step` + `.stl`)
- **Schémas associés :** [imu-telemetry.schema.json](../schemas/imu-telemetry.schema.json), [club-profile.schema.json](../schemas/club-profile.schema.json)
- **ADRs liés :** [ADR-0003](../docs/adr/0003-single-smartphone-v1-and-16g-impact-signature.md), [ADR-0004](../docs/adr/0004-xiao-nrf52840-sense-gpio-mount-id-and-ulp-wake.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), [ADR-0007](../docs/adr/0007-brep-parametric-cad-build123d.md), [ADR-0008](../docs/adr/0008-v1-scope-camera-plus-grip-imu-and-dual-camera-tier.md)

---

## 1. Nomenclature Matérielle (BOM)

### 1.1 Partie A — Composants Électroniques Déjà Achetés
| Référence / Code | Composant | Qté | Rôle & Caractéristiques Physiques |
| :--- | :--- | :--- | :--- |
| **`102010469` (Code 37557)** | **Seeed Studio XIAO BLE nRF52840 Sense** | 1 | MCU `nRF52840` ($64\text{ MHz}$, $256\text{ Ko}$ RAM, BLE 5.0 2M PHY) + IMU 6-DoF **`LSM6DS3TR-C`** ($\pm 16\,g$, $\pm 2000^\circ/\text{s}$, FIFO $4\text{ Ko}$, ODR $1.66\text{ kHz}$) + Micro PDM **`MP34DT05-A`** (face supérieure PCB, **capteur technique muet**) + Chargeur LiPo `BQ25101` ($21 \times 17.5\text{ mm}$, $2.0\text{ g}$). |
| **`L301525` (Code 09958)** | **Accu LiPo $3,7\text{ V } 85\text{ mAh}$** | 1 | Cellule $30 \times 15 \times 2.5\text{ mm}$ ($\sim 33.5\text{ mm}$ hors-tout avec PCB de protection et sortie fils, $\sim 2.2\text{ g}$), soudée sur `BAT+` / `BAT-`, chargée à $50\text{ mA}$ (`P0.13 = HIGH`). |
| **`ESP101` (Code 07179)** | **Inverseur unipolaire miniature ON-ON** | 1 | Coupure physique maître sur `BAT+` pour le stockage longue durée ($0.8\text{ g}$). |
| **`FC25J` / `FC25V` + `FTK01`** | **Fils souples $0,20\text{ mm}^2$ & Gaine thermo** | 2 + 1 | Câblage interne batterie/interrupteur et ponts binaires 4 bits (`D0..D3` $\rightarrow$ `GND`) dans les embases. |
| **`CS18` + `ESP002/50` + `ECU02` + `HT222`** | **Poste de soudure Antex 18W + consommables** | 1 lot | Soudure des pads CMS de la XIAO et des connecteurs Pogo-Pin. |

### 1.2 Partie B — Composants Complémentaires (à valider sur 1 prototype avant série de 14)
| Composant | Qté Proto / Série | Justification Technique |
| :--- | :--- | :--- |
| **Connecteur Magnétique Pogo-Pin 5 broches (N52, pas $2.0\text{ mm}$)** | 1M + 2F (proto) puis 14F | Liaison 5 fils (`D0..D3, GND`), zéro perturbation IMU (pas de magnétomètre). Prévoir **capuchon de protection souple** ou puits encastré contre l'humidité/herbe dans le sac. |
| **Inserts filetés laiton M2 (`M2 × 3 × 3.2 mm`) + Vis M2 inox fraisées** | Lot de 10 | Assemblage démontable et rigide des **2 demi-coques** du boîtier capteur. |
| **Ruban 3M VHB ($0.5\text{ mm}$) + Primaire d'adhérence élastomère (ex. 3M Primer 94) + Ruban Kapton** | 1 lot | Isolation batterie/PCB (Kapton + VHB) ; fixation embase sur grip **uniquement validée après test d'adhérence sur grip caoutchouc/TPE** (alternative mécanique non-destructive prévue si le VHB seul tourne). |
| **Résine époxy 2K** | 1 seringue | Noyage étanche (IP67) des ponts `D0..D3` au dos des embases femelles. |
| **Impression 3D Nylon PA12 (SLS) ou PETG-CF** | 1 tirage proto | Haute rigidité, état de surface propre, excellente tenue aux chocs et tolérances $\pm 0.15\text{ mm}$. |

---

## 2. Spécification CAO Mécanique B-Rep (`build123d` / `CadQuery` — ADR-0007)

Conformément à [ADR-0007](../docs/adr/0007-brep-parametric-cad-build123d.md), la CAO mécanique v2 remplace les prototypes monolithiques OpenSCAD par des scripts Python B-Rep générant **`.step`** (ISO 10303-21) et **`.stl`** dans `hardware/cad/`, avec import Blender réservé aux seuls rendus visuels.

### 2.1 Corrections Obligatoires sur le Boîtier Capteur (`GeoTrick Sensor Pod v2`)
1. **Architecture démontable en 2 demi-coques** :
   - **Coque inférieure (*Base Chassis*)** : embout mâle en « D » asymétrique (jeu nominal $0.20\text{ mm}$ dans l'embase), logement moulé pour le connecteur Pogo-Pin mâle 5 broches, berceau inférieur pour la LiPo `L301525`, 2 bossages recevant les inserts laiton M2 et lèvre périphérique d'emboîtement (*lip & groove*, hauteur $1.0\text{ mm}$).
   - **Coque supérieure (*Top Shell*)** : 4 colonnettes d'appui bridant la XIAO sans jeu élastique, 2 puits de vis M2 fraisées affleurantes, fenêtre USB-C, conduit optique LED, protection encastrée de l'inverseur `ESP101` ($1.2\text{ mm}$ de retrait), et flèche d'alignement **`▲ FACE`** rigoureusement alignée sur **`+X_c`**.
2. **Enveloppe réaliste batterie + fils** :
   - Logement LiPo allongé à **$35.0 \times 16.0 \times 3.2\text{ mm}$** (incluant $30\text{ mm}$ de cellule + $3.5\text{ mm}$ PCB protection/rayon de courbure des fils + $0.5\text{ mm}$ tampon VHB), soit un boîtier oblong d'environ **$41 \times 25 \times 12.5\text{ mm}$** ($\sim 11\text{–}12\text{ g}$ assemblé).
3. **Port acoustique PDM côté supérieur (zéro conflit batterie)** :
   - Le micro `MP34DT05-A` étant soudé sur la **face supérieure** de la XIAO, le canal acoustique ($\varnothing 1.5\text{ mm}$) débouche dans la **coque supérieure** directement à l'aplomb du micro (avec membrane acoustique/grille anti-poussière) et ne traverse **jamais** le berceau batterie.
4. **Convention d'axes unifiée (`+X_c` = Normale Face)** :
   - L'axe `+X` de la CAO coïncide exactement avec l'axe $+\vec{x}_c$ de `specs/00-architecture.md` §4.2 et l'axe X du `LSM6DS3TR-C` (ou sa matrice de rotation constante déclarée dans le firmware).

### 2.2 Corrections Obligatoires sur l'Embase Club (`Keyed Butt-Cap Mount v2`)
1. **Pion de centrage paramétrique mesuré sur tes grips** :
   - Diamètre du pion paramétré (`vent_pin_diameter_mm`, valeur par défaut **`3.0 mm`** ajustable entre $2.5$ et $3.8\text{ mm}$ après mesure au pied à coulisse de tes propres grips).
2. **Rétention anti-rotation fiable sur grip caoutchouc** :
   - Profil de semelle légèrement concave (épousant le bombé des bouchons de grip) + 3M VHB $0.5\text{ mm}$ avec primaire d'accrochage, **OU** variante mécanique réversible (pion élastomère à expansion / vis polymère souple non-coupante dans l'évent existant) testée sur 100 balles avant de produire les 14 unités.
3. **Verrouillage anti-rebond des pogo-pins à l'impact** :
   - Deux clips latéraux (`Snap-Fit`) à précontrainte mécanique reprenant 100 % du cisaillement et des chocs $> 20\,g$ pour éviter toute micro-ouverture des contacts `D0..D3` à l'impact.

---

## 3. Codage Auto-ID 4 Bits (`D0..D3`) & Gestion d'Énergie `Wake-on-Use`

- **Codage passif 4 bits** : `D0..D3` lus par impulsion pull-up de $50\,\mu\text{s}$ (`mount_slot_id = 15 - (D3..D0)` $\in [1..14]$, `0b1111` $\Rightarrow$ `0` / `UNMOUNTED`).
- **Immunité aux micro-rebonds d'impact** : un changement de `mount_slot_id` (ou déclipsage `0`) n'est validé qu'après un anti-rebond stable de **$200\text{ ms}$** (et bloqué pendant les $500\text{ ms}$ suivant un déclenchement d'impact).
- **Machine d'états `Wake-on-Use`** :
  - `DEEP_SLEEP_UNMOUNTED` ($\sim 15\,\mu\text{A}$, réveil matériel `GPIOTE PORT` sur `D0..D3` ou `VBUSDETECT`).
  - `STANDBY_MOUNTED_IDLE` ($\sim 25\,\mu\text{A}$ après $20\text{ s}$ d'immobilité, BLE OFF, réveil matériel `LSM6DS3TR-C INT1` Wake-on-Motion $> 0.25\,g$).
  - `ACTIVE_BLE_READY` ($\sim 4.2\text{ mA}$, streaming $50\text{–}100\text{ Hz}$).
  - `ADDRESS_LOCKED_FIFO` ($\sim 12.5\text{ mA}$, acquisition FIFO `1660 Hz` décimée/horodatée à `1000 Hz` + PDM `16 kHz` muet).
  - `BURST_TX_POST_SWING` (transfert BLE 2M PHY du buffer circulaire $2.0\text{ s}$).
  - `USB_CHARGING_TELEMETRY` (charge `BQ25101` verrouillée à **$50\text{ mA}$** via macro BSP `HICHG`, télémétrie batterie $1\text{ Hz}$, détection `SWITCH_OFF_DURING_CHARGE_WARNING`).

### 3.1 Contraintes Normatives du Firmware Réel (`hardware/firmware/`)
Pour garantir réellement $1000\text{ Hz}$ et l'autonomie annoncée (corrections obligatoires par rapport au squelette initial) :
1. **Lecture par FIFO matérielle du `LSM6DS3TR-C`** sur bus I2C à **$400\text{ kHz}$** en lecture burst (interdiction des 6 lectures flottantes unitaires dans `loop()`).
2. **Mesure batterie non-bloquante à $1\text{ Hz}$ maximum** (jamais dans la boucle d'échantillonnage IMU à $1000\text{ Hz}$).
3. **Macros de broches officielles du BSP Seeed nRF52840** (`PIN_VBAT`, `VBAT_ENABLE`, `HICHG`, `CHG_STATUS`) plutôt que des entiers codés en dur.
4. **Détection de saturation gyroscope (`GYRO_SAT_XYZ`)** : le firmware doit surveiller la saturation à $|\omega_i| \ge 1990^\circ/\text{s}$ et lever un drapeau dédié dans `status_flags` (Bit 6) afin que `imu-engine` dégrade proprement la confiance en cas de saturation sur un driver rapide.

---

## 4. Protocole GATT BLE & Trame Binaire ($24\text{ octets}$)

| Octets | Champ | Type (LE) | Unité / Rôle |
| :--- | :--- | :--- | :--- |
| `0..3` | `seq_timestamp_us` | `uint32` | Horloge monotone $64\text{ MHz}$ du `nRF52840` ($\mu\text{s}$) |
| `4..9` | `accel_raw_xyz` | `int16[3]` | FS $\pm 16\,g$ (`LSM6DS3TR-C`) |
| `10..15` | `gyro_raw_xyz` | `int16[3]` | FS $\pm 2000^\circ/\text{s}$ (`LSM6DS3TR-C`) |
| `16..17` | `pdm_mic_rms` | `uint16` | Enveloppe RMS $1\text{ ms}$ du micro PDM `MP34DT05-A` (**capteur technique muet**) |
| `18..19` | `battery_mv` | `uint16` | Tension LiPo (`3000..4200 mV`, rafraîchie à $1\text{ Hz}$) |
| `20` | `mount_slot_id` | `uint8` | Embase `1..14` (`0` = déclipsé) |
| `21` | `power_state` | `uint8` | `0`: DeepSleep, `1`: StandbyIdle, `2`: ActiveBle, `3`: AddressLocked, `4`: BurstTx, `5`: UsbCharging |
| `22` | `status_flags` | `uint8` | Bits `0..2`: `ACCEL_SAT_XYZ`, Bit `3`: `MOUNT_LOCKED`, Bit `4`: `IMPACT_TRIGGERED`, Bit `5`: `PDM_PEAK_DETECTED`, **Bit `6`: `GYRO_SAT_ANY`**, Bit `7`: `SLEEPING` (radio coupée dans ~100 ms, ticket 26) |
| `23` | `crc8` | `uint8` | CRC-8 (polynôme `0x07`) sur octets `0..22` |

---

### 4.1 Transfert des Swings Bruts (`REQ-IMU-015`, protocole v1)

Service GATT `KinetraSwing` (UUID 128 bits `4b490001-6b69-6e65-7472-610000000000`, caractéristiques `…0002` à `…0005`) ; MTU négocié $247$, PHY 2M. Toutes les valeurs en little-endian.

| Caractéristique | UUID | Propriétés | Contenu |
| :--- | :--- | :--- | :--- |
| `LIVE` | `…0002` | Notify | Trame 24 octets §4 à 50–100 Hz (adresse, batterie, Auto-ID). |
| `INDEX` | `…0003` | Read + Notify | `u8 count` puis `count × (u16 swing_id, u32 start_us, u8 flags)` des swings stockés non acquittés. |
| `CTRL` | `…0004` | Write | Commandes : `0x01 SET_TIME (u64 phone_unix_ms)` · `0x02 REQUEST (u16 swing_id, u16 from_chunk)` · `0x03 ACK (u16 swing_id)` → effacement flash · `0x04 ARM_BENCH` / `0x05 DISARM`. |
| `DATA` | `…0005` | Notify | Blocs `u16 swing_id, u16 chunk_index, u16 chunk_count, u8 len, payload[len ≤ 232], u16 crc16-ccitt(0xFFFF)` sur tout ce qui précède. |

Le flux reconstitué d'un swing = **en-tête 64 octets** puis échantillons :
- En-tête : `char[4] "KSW1"`, `u8 version=1`, `u8 header_len=64`, `u16 swing_id`, `char[8] fw_version`, `u16 odr_hz` (1660), `u8 accel_fs_g` (16), `u16 gyro_fs_dps` (2000), `u16 sample_count`, `u16 pre_trigger_samples`, `u32 start_us`, `u32 trigger_us`, `i16 temp_c_x100`, `u16 battery_mv`, `u8 mount_slot_id`, `u8 flags` (bit0 `GYRO_SAT_ANY`, bit1 `ACCEL_SAT_BEFORE_TRIGGER`, bit2 `PDM_PEAK`, bits4–5 classification `0 unknown / 1 ball_strike / 2 dry_swing`), `u16 pdm_count`, `u64 phone_unix_ms_ref`, `u32 sensor_us_at_ref` (dernier `SET_TIME`), octets restants réservés à 0.
- Puis `sample_count × i16[6]` comptes bruts (`ax, ay, az, gx, gy, gz`, ordre et signe du repère capteur, sans conversion), puis `pdm_count × u16` enveloppe RMS 1 ms.
- Échantillons datés par `start_us + i × 1e6 / odr_hz` ; déclencheur = pic de vitesse angulaire ou impact, $\ge 1.0\text{ s}$ avant et $\ge 0.5\text{ s}$ après.
- Le même flux binaire est exporté par USB (commande série `DUMP`) pour le banc d'essai.
- Octets réservés de l'en-tête : offset `53` = `u32 odr_measured_mhz` (ODR mesurée en milli-hertz, `0` = inconnue), offset `57` = `u32 series_tag` (étiquette de la série en cours, `0` = hors série), offset `61` = `u8 record_kind` (`0` fenêtre de swing, `1` segment d'activité §4.2), offset `62` = `u8 segment_flags` (bit0 `CONTINUATION`, bit1 `FIFO_OVERRUN`, bit2 `TRUNCATED_FLASH_FULL`, bit3 `PRE_ROLL_SHORT`) ; l'octet `63` reste à `0`. Un lecteur `version=1` qui les ignore reste compatible.

### 4.2 Segments d'Activité, Résumé de Repos & Événements de Détection (`REQ-IMU-016`, `REQ-IMU-017`, banc d'essai [ADR-0011](../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md) amendé par [ADR-0012](../docs/adr/0012-bench-sensor-capture-by-activity-segments.md))

Pendant une série, le capteur n'envoie pas de flux continu : il enregistre en brut, pleine cadence, chaque **segment d'activité** (club en mouvement), le stocke en flash puis le transfère par le protocole §4.1. Entre les segments, il envoie un **résumé de repos** à 1 Hz.

**Détecteur de mouvement** (distinct du détecteur de swing, seuils constants par version de firmware) :
- Repos : $|\omega| < 40^\circ/\text{s}$ (571 comptes) **et** $\big||a| - 1\,g\big| < 0.15\,g$ (307 comptes).
- Ouverture d'un segment dès que l'une des deux conditions est franchie ; le segment commence $1.0\text{ s}$ avant (pré-roll tiré d'un tampon circulaire en RAM, `PRE_ROLL_SHORT` si moins disponible).
- Fermeture après $1.0\text{ s}$ de repos continu, ou au bout de $20\text{ s}$ : le segment suivant démarre alors à l'échantillon suivant, sans pré-roll, avec `CONTINUATION`.
- Segment = flux KSW1 (§4.1) avec `record_kind = 1`, `swing_id` = identifiant de segment (compteur partagé avec les fenêtres), `pre_trigger_samples` = pré-roll effectif, `trigger_us` = instant d'ouverture, `sample_count` et `pdm_count` variables (≤ 34 860 et ≤ 21 000 : 20 s + 1 s de pré-roll), classification = celle du swing détecté dans le segment (`0` si aucun ou plusieurs).
- Pendant une série, les segments remplacent les fenêtres de swing fixes de 2 s ; hors série, §4.1 est inchangé.

**Stockage & transfert** : segment écrit dans la flash pré-effacée, annoncé par `INDEX` à sa fermeture, récupéré par le téléphone (`REQUEST` / `DATA`) et effacé seulement après `ACK`. Le téléphone ne demande un segment que si aucun n'est ouvert (`SUMMARY` bit0) ; le firmware suspend `DATA` dès qu'un segment s'ouvre et reprend au `from_chunk` suivant. Flash pleine : aucun segment non acquitté n'est écrasé ; le segment en cours est tronqué (`TRUNCATED_FLASH_FULL`) puis les suivants refusés (`FLASH_FULL`). Volume : $\approx 21.9\text{ ko/s}$ d'activité, soit $\approx 90\text{ s}$ en flash.

| Caractéristique | UUID | Propriétés | Contenu |
| :--- | :--- | :--- | :--- |
| `SUMMARY` | `…0006` | Notify | 1 Hz pendant toute la série : `u32 seq`, `u32 first_sample_us`, `u16 n_samples` (échantillons de la seconde, donne l'ODR mesurée), `i16[3] accel_mean` (comptes bruts), `u16 gyro_max` (norme, comptes), `u16 accel_dev_max` ($\max\big||a| - 1\,g\big|$, comptes), `u16 pdm_max`, `u8 flags` (bit0 `SEGMENT_OPEN`, bit1 `FIFO_OVERRUN`, bit2 `GYRO_SAT`, bit3 `ACCEL_SAT`, bit4 `FLASH_FULL`, bit5 `MOTION_WITHOUT_SEGMENT`), `u16 segment_id` (ouvert ou dernier), `u8 flash_used_pct`, `u16 crc16-ccitt(0xFFFF)` ; 28 octets. |
| `EVENTS` | `…0007` | Notify | Trame `u32 seq`, `u8 type` (`1 SWING_START`, `2 IMPACT`, `3 NO_IMPACT`, `4 SWING_END`, `5 TRIGGER`, `6 FIFO_OVERRUN`, `7 SEGMENT_OPEN`, `8 SEGMENT_CLOSED`), `u32 sensor_us`, `u16 swing_id` (= identifiant du segment qui contient l'événement), `u8 classification`, `u16 crc16`. |

Commandes `CTRL` ajoutées : `0x06 SERIES_START (u32 series_tag)` (le téléphone le fait précéder d'un `0x01 SET_TIME`) et `0x07 SERIES_STOP` (ferme le segment ouvert). `seq` de `SUMMARY` croît de 1 par seconde : un saut signale un résumé perdu (BLE) ; un saut d'identifiant de segment signale un segment perdu. `first_sample_us` et `start_us` datent tout sur l'horloge quartz du capteur, ce qui absorbe l'écart entre ODR nominale et réelle.

---

## 5. Capacités Physiques Réalistes du Palier 2 (`Précis` vs `Tolérant`)

Conformément à [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), `imu-engine` classe explicitement ses sorties :

| Métrique `imu-engine` | Mode (`Accuracy Mode`) | Incertitude terrain réaliste (Palier 2 seul) | Raison physique |
| :--- | :--- | :--- | :--- |
| **Auto-ID Club (`mount_slot_id`)** | **`PRECISE_MEASURED`** | Exact ($100\%$ si contact sain) | Lecture numérique 4 bits `D0..D3`. |
| **Classification `ball_strike` vs `dry_swing`** | **`PRECISE_MEASURED`** | $> 98\%$ sur pleins coups | Double confirmation $\pm 16\,g$ + pic PDM muet sur même horloge. |
| **Tempo (Backswing / Downswing)** | **`PRECISE_MEASURED`** | $\pm 0.02\text{ s}$ | Horloge $1000\text{ Hz}$ directe sur vitesse angulaire. |
| **Vitesse tête de club ($V_{\text{head}}$)** | **`TOLERANT_ESTIMATED`** | $\pm 3\text{ à }5\%$ visé, **non validé** (`REQ-IMU-013`) | Inférée depuis le *butt cap* ($\omega \times$ longueur de référence `REQ-IMU-012`) + modèle de *kick* du shaft. Une erreur de longueur se reporte presque telle quelle ($1''$ sur $37'' \approx 2.7\%$). **Risque :** le gyroscope `LSM6DS3TR-C` plafonne à $\pm 2000^\circ/\text{s}$, ordre de grandeur atteint au driver vers $95\text{–}100\text{ mph}$ (à mesurer, `REQ-IMU-014`). Passe `PRECISE_MEASURED` au Palier 3A. |
| **Face Angle & Loft Dynamique compensés** | **`TOLERANT_ESTIMATED`** | $\pm 1.5^\circ\text{ à }3.0^\circ$ absolu ($\sim \pm 0.8^\circ$ relatif) | Dépend de l'alignement statique du joueur à l'adresse ($\psi_0$) et du modèle quasi-statique du shaft. |
| **Zone de frappe (`toe` / `center` / `heel`)** | **`TOLERANT_ESTIMATED`** | Qualitatif 3 zones (après calibration empirique) | Amortissement variable par la pression des mains sur le grip ; nécessite calibration terrain par club. |

---

## 6. Exigences Normatives (`REQ-IMU-*`)

### `REQ-IMU-001` — Verrouillage & Tare Gravitaire 6-DoF Réelle à l'Adresse
> **When** `mount_slot_id` $\in [1..14]$ et le club est immobile à l'adresse ($\|\vec{\omega}\| < 3.0^\circ/\text{s}$, $|\|\vec{a}\| - 1\,g| < 0.05\,g$) pendant $\ge 800\text{ ms}$, **the system shall** calculer le quaternion de tare 6-DoF $\mathbf{q}_{\text{tare}}$ à partir du **vecteur gravité moyen mesuré** $\bar{\vec{a}}$ (tilt/lie/loft statique) combiné à l'offset axial permanent `nominal_face_alignment_offset_deg` sans magnétomètre.

### `REQ-IMU-002` — Acquisition FIFO Matérielle $1000\text{ Hz}$ & Télémétrie Batterie Non-Bloquante
> **While** le capteur est en `ADDRESS_LOCKED_FIFO`, **the system shall** lire le `LSM6DS3TR-C` via sa FIFO matérielle en burst I2C $400\text{ kHz}$ avec un pas effectif de $1\text{ ms}$ (buffer circulaire de $2000$ trames $= 2.0\text{ s}$), sans jamais exécuter de lecture ADC bloquante dans la boucle d'acquisition IMU.

### `REQ-IMU-003` — Détection d'Impact Muette ($\pm 16\,g$ + PDM) & Classification `ball_strike`
> **When** au moins un axe du `LSM6DS3TR-C` sature à $|a_i| \ge 15.95\,g$ simultanément à un pic sur l'enveloppe muette `pdm_mic_rms` au voisinage du *Low Point*, **the system shall** classifier le swing en `ball_strike` (`PRECISE_MEASURED`) et dater $t_{\text{impact}}$ en retranchant $\Delta t_{\text{wave}}$.

### `REQ-IMU-004` — Détection Automatique `Dry Swing` (Practice & Filtrage Parcours)
> **If** le club franchit le *Low Point* avec $\|\vec{\omega}\| \ge 600^\circ/\text{s}$ sans saturation $\pm 16\,g$ ni pic PDM d'impact balle, **then the system shall** classifier le swing en `dry_swing` afin de l'analyser en mode Practice et de **l'ignorer automatiquement en mode Parcours**.

### `REQ-IMU-005` — Estimation Qualitative de Frappe (`toe` / `center` / `heel`) & Calibration Empirique
> **When** un `ball_strike` est détecté, **the system shall** fusionner $\Delta\omega_z$, $T_{\text{clip}}$ et $\mathcal{E}_{\text{ring}}$ avec les coefficients calibrables par club pour classifier `toe`, `center` ou `heel` en taguant la métrique `TOLERANT_ESTIMATED`.

### `REQ-IMU-006` — Compensation Dynamique du Shaft & Surveillance de Saturation Gyroscope
> **When** `imu-engine` calcule la cinématique à l'impact, **the system shall** appliquer la compensation shaft (`steel` vs `graphite`, flex) en taguant la `Compensated Clubface Orientation` en `TOLERANT_ESTIMATED` ; **if** le drapeau `GYRO_SAT_ANY` ($|\omega_i| \ge 1990^\circ/\text{s}$) est levé pendant le downswing, **then the system shall** abaisser le score de confiance et signaler la saturation gyroscope dans le rapport technique.

### `REQ-IMU-007` — Auto-Identification 4-Bits (`D0..D3`) avec Anti-Rebond Impact
> **When** le capteur est clipsé dans une embase `Keyed Butt-Cap Mount`, **the system shall** résoudre `mount_slot_id` $\in [1..14]$ après un anti-rebond stable de $200\text{ ms}$ (bloqué pendant $500\text{ ms}$ post-impact) et sélectionner automatiquement le `Club Profile` actif.

### `REQ-IMU-008` — Gestion d'Énergie `Wake-on-Use` ($\le 25\,\mu\text{A}$ en Veille)
> **While** le capteur est déclipsé (`mount_slot_id == 0`) sans USB-C, ou immobile $> 20\text{ s}$ sur un club, **the system shall** couper la radio BLE (`DEEP_SLEEP_UNMOUNTED` ou `STANDBY_MOUNTED_IDLE`) et se réveiller uniquement sur interruption matérielle `GPIOTE PORT`, `LSM6DS3TR-C INT1`, ou `VBUSDETECT`. *Précisions (ticket 26)* : jamais de veille tant que l'USB-C est branché ni pendant une capture armée ; un transfert de coups vers le téléphone connecté est terminé d'abord ($\le 2\text{ min}$) ; juste avant la coupure, les trames LIVE portent le bit `SLEEPING` pendant $100\text{ ms}$ pour que l'application affiche « endormi » plutôt que « hors de portée », sur l'icône seulement, sans notification.

### `REQ-IMU-009` — Charge Sécurisée $50\text{ mA}$ (`BQ25101`) & Télémétrie Batterie
> **When** le capteur est actif ou branché en USB-C, **the system shall** limiter la charge du `BQ25101` à $50\text{ mA}$ via la macro BSP officielle et publier à $1\text{ Hz}$ `battery_mv`, `battery_percent`, `charging_state` (incluant `SWITCH_OFF_DURING_CHARGE_WARNING`), `estimated_remaining_play_hours` et `estimated_minutes_to_full`.

### `REQ-IMU-010` — Étalonnage Gravitaire de Pose de l'Embase ($\le \pm 12^\circ$)
> **When** une nouvelle embase est posée sur un grip et le club maintenu d'équerre $2.0\text{ s}$, **the system shall** mesurer l'offset axial $\psi_{\text{offset}}$ par gravité, l'enregistrer définitivement si $|\psi_{\text{offset}}| \le 12.0^\circ$, ou afficher une alerte visuelle de réalignement (`ERR_MOUNT_MISALIGNED_REPOSITION_REQUIRED`) si $|\psi_{\text{offset}}| > 12.0^\circ$.

### `REQ-IMU-011` — Livrables CAO B-Rep Paramétriques (`STEP` + `STL`, 2 Demi-Coques)
> **When** les modèles mécaniques du boîtier capteur et de l'embase sont générés dans `hardware/cad/`, **the system shall** produire des solides B-Rep sans interférence (`build123d` / `CadQuery`) exportés en `.step` et `.stl`, incluant 2 demi-coques assemblées par vis M2/inserts, un passage acoustique PDM face supérieure indépendant du berceau LiPo, et un axe `+X` aligné sur $+\vec{x}_c$.

### `REQ-IMU-012` — Longueur de Référence du Bras de Levier pour $V_{\text{head}}$
> **When** `imu-engine` estime $V_{\text{head}}$ à partir de la vitesse angulaire au *butt cap*, **the system shall** utiliser comme bras de levier la longueur totale du club actif du sac (méthode à plat, talon en appui, jusqu'au bout du grip ; $\omega$ étant identique en tout point du club rigide, la hauteur de l'IMU au-dessus du grip n'entre pas dans le bras de levier mais seulement dans le transport de l'accélération linéaire de l'IMU au bout du grip), et propager la provenance de cette longueur (`catalog` ou `measured`) dans `MetricProvenance` en élargissant l'enveloppe d'incertitude lorsqu'elle provient du catalogue.

### `REQ-IMU-013` — Séance de Référence Avant Publication des Enveloppes Palier 2
> **Until** une séance comparée d'au moins 30 coups contre un launch monitor de référence (radar ou optique) n'a pas été enregistrée en fixture `sim-harness`, **the system shall** afficher $V_{\text{head}}$, l'angle de face et le loft dynamique du Palier 2 avec la mention « non étalonné », et **shall** remplacer ensuite les enveloppes visées par les écarts mesurés (P95).

### `REQ-IMU-014` — Banc d'Essai par Séries avec le Matériel Existant (avant boîtier v3) — *amendée par ADR-0011 et ADR-0012*
> **When** un banc d'essai Palier 2 est conduit avec la `XIAO BLE nRF52840 Sense` et la LiPo `L301525` (fixation provisoire au scotch sur le bout du grip), **the system shall** l'organiser en séries (un club, une configuration caméra, script de 10 swings `C C V C C V C C V C`), enregistrer pour chaque série les segments d'activité bruts et le résumé de repos du capteur (`REQ-IMU-016`) et ses événements de détection (`REQ-IMU-017`), afin de mesurer : la fiabilité du capteur (accélération au repos ≈ 1 g, ODR réelle, pertes de données, swings manqués ou déclenchés à tort), la saturation gyro ($\ge 1990^\circ/\text{s}$) et accéléro ($\ge 15.95\,g$) avant l'impact, et la séparabilité `ball_strike` / `dry_swing`. L'export USB reste un secours. Les zones de frappe ne font pas partie de ce banc.

### `REQ-IMU-015` — Paquet Swing Brut Stocké puis Transféré au Téléphone (BLE)
> **When** un swing est enregistré (banc d'essai ou usage), **the system shall** produire un paquet swing horodaté contenant les mesures brutes à la fréquence native ($1.66\text{ kHz}$, accéléro + gyro en comptes bruts), l'enveloppe PDM, la configuration capteur (ODR, pleines échelles, température), `mount_slot_id` et la batterie, le conserver dans la flash QSPI tant qu'il n'est pas acquitté par le téléphone, et le transférer en rafale BLE (2M PHY) découpée en blocs contrôlés par CRC avec reprise sur perte de connexion.

### `REQ-IMU-016` — Segments d'Activité Bruts Stockés puis Transférés pendant une Série (ADR-0012)
> **While** une série du banc d'essai est en cours (`SERIES_START` reçu, pas encore `SERIES_STOP`), **the system shall** enregistrer en flash, à la fréquence native ($1.66\text{ kHz}$), tous les échantillons bruts accéléro + gyro et l'enveloppe PDM 1 ms de chaque segment d'activité (club hors repos, avec $1.0\text{ s}$ de pré-roll, §4.2), les annoncer et les transférer au téléphone par le protocole de `REQ-IMU-015` sans en écraser aucun avant `ACK`, **and shall** émettre chaque seconde un résumé de repos (`SUMMARY`) daté sur l'horloge du capteur qui signale l'ODR mesurée, les maxima de mouvement et toute perte (`FIFO_OVERRUN`, `FLASH_FULL`, `MOTION_WITHOUT_SEGMENT`).

### `REQ-IMU-017` — Détection de Swing en Direct par le Capteur
> **While** le capteur enregistre (série ou usage), **the system shall** détecter chaque swing et émettre, par la caractéristique `EVENTS` (§4.2), l'instant de début du swing, l'impact (`IMPACT`) ou son absence (`NO_IMPACT`), la fin du swing et sa classification (`ball_strike` / `dry_swing` / `unknown`), datés sur l'horloge du capteur, sans attendre la fin de l'écriture flash.

### `REQ-IMU-018` — Mise à Jour du Firmware sans Fil depuis le Téléphone (BLE DFU)
> **When** le capteur vient d'être allumé (fenêtre de $120\text{ s}$ après la mise sous tension) **or while** il est alimenté par USB-C (`VBUSDETECT`), **the system shall** annoncer en BLE le nom `GeoTrick` avec le service DFU Nordic (`BLEDfu`) et le service `Device Information` (version du firmware), afin qu'une archive `.zip` signée par `adafruit-nrfutil` puisse être envoyée depuis le téléphone sans câble ni bouton reset ; **and shall** arrêter cette annonce hors de ces deux cas sauf connexion en cours (exception explicite et bornée à `REQ-IMU-008`). Le premier firmware porteur de ce service s'installe par USB (UF2).

### `REQ-IMU-019` — Mise à Jour du Firmware par l'Application via USB-C
> **When** un capteur GeoTrick (VID `0x2886`) est branché en USB-C au téléphone, **the system shall** l'identifier sans action de l'utilisateur (programme en marche : version lue par la commande série `STATUS` ; bootloader seul : capteur vide à réparer), comparer sa version au firmware embarqué dans l'application et, s'il est plus ancien, inconnu ou absent, lancer la mise à jour après un compte à rebours annulable de $3\text{ s}$ : bascule en bootloader par « 1200 bps touch », puis envoi du paquet `adafruit-nrfutil` par le protocole DFU série Nordic (paquets HCI/SLIP, CRC16, blocs de $512$ octets, attentes d'effacement et d'écriture flash identiques à `adafruit-nrfutil dfu serial --singlebank`) ; **and shall** afficher la progression, interdire le débranchement pendant l'envoi, vérifier la version après redémarrage, et n'exiger ni explorateur de fichiers, ni bouton RESET, ni autorisation de stockage.

### `REQ-IMU-020` — Association Sécurisée à un Seul Téléphone & Reconnexion Automatique
> **When** un GeoTrick non associé annonce sa présence et que Kinetra s'ouvre, **the system shall** le détecter en $\le 5\text{ s}$ d'écoute silencieuse et proposer « Se connecter / Ignorer / Ignorer et ne plus proposer » ; à l'acceptation, établir une liaison BLE **chiffrée par association Android « Just Works »** (bonding LE Secure Connections, sans code) et mémoriser le capteur dans l'écran **Capteurs** (un capteur par type). **While** l'association existe, le capteur **shall** refuser toute nouvelle association et annoncer dans ses données d'advertising un drapeau « associé », et les caractéristiques KSW1 **shall** exiger le chiffrement. **While** Kinetra est au premier plan, **the system shall** se reconnecter seule au capteur associé dès qu'il annonce sa présence (sans recherche ni bouton), sauf après « Se déconnecter » (pause jusqu'à la réouverture de l'appli). **If** le capteur est branché en USB-C à un téléphone qui n'est pas le sien, **the system shall** proposer de le libérer : effacement de l'association et des coups stockés par le câble (preuve de possession physique). « Oublier ce capteur » depuis le téléphone associé **shall** récupérer d'abord les coups non transférés, puis effacer l'association et la mémoire des deux côtés.



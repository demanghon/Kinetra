# GeoTrick Bench — firmware d'acquisition banc d'essai (XIAO nRF52840 Sense)

Firmware du **banc d'essai Palier 2** (`REQ-IMU-014`) avec le matériel déjà acheté : Seeed XIAO BLE nRF52840 Sense (IMU `LSM6DS3TR-C`, micro PDM `MP34DT05-A`, flash QSPI 2 Mo `P25Q16H`, chargeur `BQ25101`) + LiPo `L301525` 85 mAh.
Il remplace, pour le banc, l'ancien squelette [`geotrick_xiao_nrf52840/`](../geotrick_xiao_nrf52840/) (laissé intact : lectures unitaires, pas de BLE, batterie bloquante).

Ce qu'il fait :

- IMU via **FIFO matérielle à 1660 Hz**, I2C 400 kHz en **rafales EasyDMA** (jusqu'à 40 échantillons = 480 o par transaction, aucune lecture flottante unitaire), accéléro ±16 g, gyro ±2000 °/s, température.
- **Tampon circulaire** de 4096 échantillons : déclenchement sur |ω| ≥ 800 °/s, puis choc d'impact (|Δa| ≥ 4 g entre deux échantillons) ou, à défaut, pic de |ω| dans les 0,3 s → fenêtre **1,2 s avant + 0,8 s après** (3320 échantillons = 2,0 s).
- Drapeaux : `GYRO_SAT_ANY` (|ω_i| ≥ 1990 °/s), `ACCEL_SAT_BEFORE_TRIGGER` (|a_i| ≥ 15,95 g avant le déclencheur), `PDM_PEAK`, classification grossière `ball_strike` / `dry_swing` / `unknown`.
- Micro PDM 16 kHz → **enveloppe RMS 1 ms** (2000 valeurs alignées sur la fenêtre IMU).
- Batterie lue à **1 Hz** dans la tâche `loop()` (jamais dans la tâche d'acquisition), macros BSP `PIN_VBAT`, `VBAT_ENABLE`, `PIN_CHARGING_CURRENT` (= `HICHG`, P0.13 HIGH → **50 mA**, réglé en toute première instruction).
- Stockage de chaque swing en **flash QSPI au format KSW1** exact de la spec 01 §4.1, conservé jusqu'à `ACK`.
- **Service BLE `KinetraSwing`** exact de la spec 01 §4.1 (`LIVE` / `INDEX` / `CTRL` / `DATA`, blocs CRC16, reprise par `from_chunk`).
- **Commandes série USB** : `LIST`, `DUMP <id>`, `DUMPALL`, `ERASE`, `STATUS` (+ `ACK <id>`, `ARM`, `DISARM`, `SETTIME <unix_ms>`).

## 1. Choix du cœur Arduino : `Seeeduino:nrf52` (non-mbed)

| Besoin | `Seeed nRF52 Boards` (non-mbed, base Adafruit) ✅ | `Seeed nRF52 mbed-enabled` |
| :--- | :--- | :--- |
| BLE MTU 247, PHY 2M, DLE, file de notifications | Bluefruit : `configPrphBandwidth`, `requestPHY`, `requestMtuExchange`, `requestDataLengthUpdate` | ArduinoBLE : pas d'API PHY 2M ni de contrôle fin MTU / file |
| Flash QSPI | `Adafruit_SPIFlash` + `Adafruit_FlashTransport_QSPI` fournis avec le cœur | pas de bibliothèque Arduino maintenue (BlockDevice mbed à intégrer soi-même) |
| Tâches temps réel | FreeRTOS natif (`Scheduler.startLoop`, mutex, files) | RTOS mbed, empreinte RAM/flash plus lourde |
| Macros BSP batterie | `PIN_VBAT`, `VBAT_ENABLE`, `PIN_CHARGING_CURRENT` dans `variant.h` | noms différents selon versions |
| PDM | bibliothèque `PDM` (fork Adafruit) | `PDM` |

Le cœur non-mbed couvre les quatre besoins sans bibliothèque externe. Le firmware utilise `HICHG` / `CHG_STATUS` si une future version du BSP les définit, sinon `PIN_CHARGING_CURRENT` et `D23` (= P0.17 `~CHG`, table `variant.cpp`).

## 2. Compiler

```bash
# une seule fois (installé sans sudo dans ~/.local/bin)
arduino-cli config add board_manager.additional_urls https://files.seeedstudio.com/arduino/package_seeeduino_boards_index.json
arduino-cli core update-index
arduino-cli core install Seeeduino:nrf52@1.1.13
python3 -m pip install --user adafruit-nrfutil      # empaquetage DFU (.zip) appelé par arduino-cli

# compilation (≈ 140 Ko de flash programme, 79 Ko de RAM statique)
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense -j 2 \
  --output-dir build/geotrick_bench hardware/firmware/geotrick_bench
```

Résultat de référence (1.1.13) : `Sketch uses 139604 bytes (17%)`, `Global variables use 79372 bytes (33%)`, aucun avertissement dans le sketch.

## 3. Flasher

**Le plus simple — depuis l'appli Kinetra (USB-C, automatique, `REQ-IMU-019`)** : brancher le capteur sur le téléphone. Kinetra lit sa version (commande `STATUS`), la compare au firmware embarqué dans l'appli et, s'il est plus ancien, inconnu ou absent (capteur vide), le met à jour après un compte à rebours de 3 s annulable : bascule en bootloader (« 1200 bps touch »), puis protocole DFU série identique à `adafruit-nrfutil dfu serial --singlebank`, puis vérification de la version. Ni explorateur de fichiers, ni bouton RESET. Ne pas débrancher pendant la barre de progression. Bouton manuel : écran *Banc d'essai* → carte « Firmware du capteur » (*Vérifier* / *Réinstaller*).

Après toute modification du firmware, augmenter `KSW1_FW_VERSION` (`ksw1_format.h`) et régénérer le firmware embarqué dans l'appli. C'est un module JavaScript : l'appli de dev le reçoit par Metro (rechargement), sans recompiler l'APK ; seule une version release doit être reconstruite.

```bash
python3 tools/firmware/bundle_mobile_firmware.py   # compile + écrit apps/mobile/src/data/geotrick-firmware.ts
```

Les options ci-dessous restent valables depuis un PC.

**Option A — `arduino-cli upload`** (XIAO branchée en USB-C, port `/dev/ttyACM0`) :

```bash
arduino-cli upload -p /dev/ttyACM0 --fqbn Seeeduino:nrf52:xiaonRF52840Sense --input-dir build/geotrick_bench
```

Le cœur fait le « 1200 bps touch » puis `adafruit-nrfutil dfu serial`. Si le port n'apparaît pas (firmware planté), passer par l'option B.

**Option B — UF2 par double appui sur RESET** :

```bash
python3 ~/.arduino15/packages/Seeeduino/hardware/nrf52/1.1.13/tools/uf2conv/uf2conv.py \
  -f 0xADA52840 -c -o build/geotrick_bench/geotrick_bench.uf2 build/geotrick_bench/geotrick_bench.ino.hex
```

Double-appui rapide sur le micro-bouton RESET : un disque `XIAO-SENSE` apparaît (LED verte « respire ») ; copier `geotrick_bench.uf2` dessus, la carte redémarre seule.

Ça marche aussi **depuis un téléphone Android** (USB-C OTG) : déposer le `.uf2` dans Téléchargements (`adb push … /sdcard/Download/`), passer la carte en mode disque, puis dans l'appli Fichiers « Copier vers » la clé `XIAO-SENSE`. Android refuse l'écriture sur une clé USB externe par `adb` : la copie se fait à la main.

**Option C — sans fil depuis le téléphone (BLE DFU, `REQ-IMU-018`)**, une fois qu'un firmware `gtb-0.2` ou plus récent tourne sur la carte (il expose le service DFU Nordic) :

1. `arduino-cli compile` produit déjà l'archive `build/geotrick_bench/geotrick_bench.ino.zip` (paquet `adafruit-nrfutil`) ; la copier sur le téléphone.
2. Dans l'appli **nRF Device Firmware Update** (Nordic, gratuite) : choisir ce `.zip`, puis l'appareil « Kinetra GT Bench », puis *Upload*. La carte passe d'elle-même en mode mise à jour et redémarre sur le nouveau firmware (≈ 30 s).

Ni câble ni bouton RESET : la carte peut rester scotchée sur le club. Si un transfert est interrompu, le bootloader reste en attente ; relancer le transfert sur l'appareil « AdaDFU ».

> [!WARNING]
> **Pas encore validé sur la carte (essais du 2026-12-03).** Le service DFU est bien exposé (UUID `00001530-…`, vu depuis le PC), mais l'envoi depuis l'appli Nordic a bloqué deux fois : à 100 % sans confirmation (sans « Packet receipt notification »), puis à 2 % (avec). Une coupure d'alimentation pendant le premier blocage a laissé un programme incomplet (ni LED ni USB), réparé par l'option B. **Ne jamais couper l'alimentation pendant un envoi.** Piste suivante : version du bootloader (`INFO_UF2.TXT`). En attendant, utiliser l'option B (UF2), y compris depuis le téléphone.

> [!IMPORTANT]
> Flasher **avant** de souder ou brancher la LiPo : le firmware force `HICHG` (P0.13 HIGH = charge 50 mA, ≤ 0,6 C pour 85 mAh) dès le démarrage. `VBAT_ENABLE` (P0.14) est maintenu **LOW en permanence** (recommandation Seeed : protège P0.31 pendant la charge) ; le pont 1 MΩ / 510 kΩ consomme ≈ 3 µA, négligeable pour un banc.

Vérification après flash : `python3 tools/bench/serial_dump.py --status` (ou `screen /dev/ttyACM0` puis `STATUS`). Club **immobile à plat**, on doit lire `imu=ok flash=ok`, `rest_accel_g` ≈ **1,000** (preuve que les mots FIFO sont bien alignés), `rest_gyro_dps` < 2, `odr_meas_hz` ≈ 1660 (± quelques %, oscillateur interne de l'IMU), `fifo_overruns=0`.

LED : vert bref toutes les 2 s = armé ; bleu = swing en cours d'enregistrement / écriture flash / transfert BLE ; rouge clignotant = IMU ou flash en défaut, ou flash pleine (46 swings non acquittés).

## 4. Fixation provisoire sur le club

Deux options, sans démonter le grip :

1. **Scotch (`enclosure_revision = bench-tape`)** : LiPo isolée au Kapton/adhésif d'électricien collée à plat sur le bouchon du grip, XIAO par-dessus **composants vers le haut** (micro PDM non obstrué), 2 tours de ruban toilé croisés + 1 tour de ruban électricien autour du grip. Hauteur IMU au-dessus du bout du grip ≈ **6 mm**, masse ajoutée ≈ **7 g**. Laisser le port USB-C accessible pour vider la flash.
2. **Boîtier imprimé v2** (`v2-round`, `hardware/cad/v2/`) + embase, avec le **joint torique / élastique de sécurité** autour des 2 ergots (aucun clip de retenue en v2, cf. `.scratch/v1-roadmap/POINT.md` §4.2). Hauteur IMU ≈ 10 mm, masse ≈ 28 g (fausse le swingweight : à noter dans les résultats).

Repère : avec la XIAO à plat sur le bout du grip, l'axe **Z capteur est le long du shaft** (`--shaft-axis z` par défaut dans l'analyse). Noter l'orientation de la flèche / du connecteur USB-C par rapport à la face (photo).

## 5. Protocole du banc (≈ 1 h)

1. **Avant** : batterie chargée, `serial_dump.py --status`, puis `serial_dump.py --settime` (date les swings avec l'heure du PC) et éventuellement `--erase` pour repartir d'une flash vide. Mesurer au mètre la **longueur réelle** des deux clubs (méthode à plat, talon en appui, jusqu'au bout du grip, `REQ-IMU-012`).
2. **Fer 7, 20 swings** : alterner **swings à vide** (≥ 5, pleine vitesse, sans balle) et **coups réels** ; avant chaque coup réel, **spray poudre (talc / spray pied) sur la face** puis noter la zone d'impact (pointe / centre / talon) sur une feuille numérotée. Attendre le **flash bleu → vert** (≈ 2–3 s : écriture + remplissage du pré-déclencheur de 1,2 s) avant le swing suivant.
3. **Driver, 20 swings**, même protocole (le driver est le cas critique de saturation gyro : `REQ-IMU-014`).
4. Noter dans l'ordre : n° du swing, `ball` ou `dry`, club, zone d'impact, remarques (gratte, top, swing incomplet). Le `swing_id` est séquentiel dans l'ordre des swings détectés ; un swing non détecté (trop lent, < 800 °/s) ne consomme pas d'id → vérifier le total avec `--list` entre les deux séries.

## 6. Vider et analyser

```bash
# récupérer tous les swings (fer 7) dans fixtures/captures/<session>/swing_XXXX/{swing.ksw1,capture.json}
python3 tools/bench/serial_dump.py --session 2026-12-02-bench-7i --club 7i --club-length-in 37.25 --length-measured \
  --enclosure bench-tape --ack
# remplir fixtures/captures/2026-12-02-bench-7i/labels.csv  (swing_id,label,club,notes ; label = ball | dry)
# régénérer les capture.json avec les étiquettes (relit les .ksw1 déjà sur disque)
python3 tools/bench/serial_dump.py --import-dir fixtures/captures/2026-12-02-bench-7i \
  --session 2026-12-02-bench-7i --labels fixtures/captures/2026-12-02-bench-7i/labels.csv --club 7i --club-length-in 37.25 --length-measured
# rapport Markdown + CSV
python3 tools/bench/analyze_bench.py fixtures/captures/2026-12-02-bench-7i
```

`--ack` libère les emplacements flash une fois chaque swing **écrit et vérifié** (CRC-32 + parsing KSW1). Sans `--ack`, les swings restent sur le capteur (re-dump possible). Les `.ksw1` restent locaux (`.gitignore`) ; seuls les `capture.json` sont versionnables (`ADR-0009`). Chaque `capture.json` est validé contre `schemas/reference-capture.schema.json` (`jsonschema`).

Le rapport donne, par swing et par club : |ω| max par axe et en norme, durée de saturation gyro / accéléro, accéléro saturé **avant** l'impact, choc accéléro et pic PDM (et leur décalage), séparabilité `ball_strike` / `dry_swing` (meilleur seuil, marge), et `V_head ≈ |ω⊥| × (longueur − hauteur IMU)` marquée **borne basse** si le gyro sature à l'instant de référence.

Tests des outils : `python3 -m unittest discover -s tools/bench -v` (pyserial, numpy, jsonschema requis ; `python3 -m pip install --user pyserial numpy jsonschema`).

## 7. Référence technique

### Architecture

| Contexte | Priorité | Rôle |
| :--- | :--- | :--- |
| Tâche `acq` | `TASK_PRIO_NORMAL` | Seule à parler à l'I2C : statut FIFO (4 o) puis rafale EasyDMA TWIM1 toutes les ~8 ms (~13 échantillons), machine de déclenchement, écriture flash du swing. Cède le CPU pendant les rafales longues. |
| `loop()` | `TASK_PRIO_LOW` | Série USB, commandes BLE, flux `DATA`, trames `LIVE` 50 Hz, batterie 1 Hz, Auto-ID `D0..D3` (impulsion 50 µs, anti-rebond 200 ms, gel 500 ms après impact), pré-effacement de l'emplacement flash suivant. Seule à écrire sur `Serial`. |
| ISR PDM | IRQ 7 | Blocs de 16 ms → 16 valeurs RMS 1 ms (DC retiré) + horodatage. |
| Horloge | TIMER4 | 32 bits à 1 MHz sur HFXO (quartz), un canal de capture par contexte. |

Pendant l'écriture flash (~0,3–0,5 s) la FIFO déborde : elle est réinitialisée et le pré-déclencheur se remplit à nouveau (1,5 s) avant le réarmement. Cible : un swing toutes les ≥ 3 s, largement compatible avec un banc.

### Horodatage

`trigger_us` = instant capteur de l'échantillon déclencheur, calculé depuis l'ancrage « dernier échantillon présent dans la FIFO au moment de la lecture du statut » et l'**ODR mesurée** (le LSM6DS3TR-C cadence sur son oscillateur interne). `start_us = trigger_us − 1992 × 1e6 / 1660`, de sorte que la formule de la spec (`start_us + i × 1e6 / odr_hz`) tombe juste au déclencheur ; l'erreur croît avec l'écart à l'ODR réelle loin du déclencheur (≤ 1,2 s × écart relatif). L'ODR mesurée est affichée par `STATUS` (`odr_meas_hz`) — voir § Écarts.

L'enveloppe PDM `pdm[j]` couvre `[start_us + j ms, start_us + (j+1) ms[`.

### Flash QSPI

46 emplacements de 11 secteurs (45 056 o) ; flux KSW1 = 43 904 o (64 + 3320 × 12 + 2000 × 2). Fin d'emplacement : mot `COMMIT` (écrit en dernier) puis mot `ACK` (`0xFFFFFFFF` → programmé à 0 par `ACK`, sans effacement). Au démarrage, les en-têtes sont relus : un swing non validé (coupure pendant l'écriture) est ignoré, `swing_id` reprend après le plus grand id présent. `ERASE` efface le secteur d'en-tête de chaque emplacement utilisé (les ids repartent alors de 1 après redémarrage).

### Série USB

```
LIST     -> "SWING id=.. slot=.. start_us=.. trigger_us=.. flags=0x.. class=.. samples=.. pdm=.. len=.. acked=0|1" ... "OK LIST <n>"
DUMP <id>-> "BEGIN KSW1 id=<id> len=<n>\n" + <n octets bruts KSW1> + "\nEND KSW1 id=<id> crc32=<8 hex>\n"
DUMPALL  -> une trame DUMP par swing non acquitté, puis "OK DUMPALL <n>"
ERASE    -> "OK ERASE <n>"         STATUS -> "STATUS k=v ..." puis "OK STATUS"
ACK <id> / ARM / DISARM / SETTIME <unix_ms> -> "OK ..." ; erreurs : "ERR ..." ; événements : "EVT SWING id=.. ..."
```

Le flux binaire entre `BEGIN` et `END` est **identique** au flux BLE reconstitué (en-tête + échantillons + PDM).

### BLE `KinetraSwing` (spec 01 §4.1)

Nom annoncé `Kinetra GT Bench`, UUID service `4b490001-6b69-6e65-7472-610000000000`. Sur connexion le capteur demande PHY 2M, extension de longueur de paquet et MTU 247. `DATA` : `len = 232` (paquet 241 o) quand MTU ≥ 244 ; `chunk_count` est fixé à chaque `REQUEST`. `INDEX` en lecture : liste complète (jusqu'à 46 entrées = 323 o, lecture longue) ; en notification : tronquée à ce que contient un paquet (34 entrées à MTU 247), le `count` en tête reflète le nombre d'entrées réellement présentes. `LIVE` : trame 24 o §4 à 50 Hz, CRC-8 0x07. Parseur, réassembleur CRC16 et reprise : `tools/bench/ksw1.py` (`ChunkReassembler`).

### Écarts / points non vérifiés sans matériel

- **Écart d'interprétation, pas de format** : la spec date les échantillons à `odr_hz` nominal (1660). L'ODR réelle de l'IMU peut s'écarter de quelques % ; proposition de changement minimal de spec : utiliser 4 des 11 octets réservés (offset 53) pour un `u32 odr_measured_mhz` (ODR mesurée en milli-Hz, 0 = inconnue). Non implémenté (octets réservés laissés à 0 comme exigé).
- `INDEX` notifié tronqué à un paquet (voir ci-dessus) : la spec ne précise pas le cas `count × 7 + 1 > MTU − 3`.
- Relecture en rafale de `FIFO_DATA_OUT_L/H` (retour automatique d'adresse après `0x3F`) : comportement documenté par ST mais **à confirmer** sur la carte via `rest_accel_g ≈ 1,000` et `resyncs` stable.
- Alignement temporel micro / IMU : latence d'un bloc PDM (≤ 16 ms) à mesurer (colonne « Δt PDM−choc » du rapport sur des coups réels ou un tapotement sec).
- Descripteur flash `P25Q16H` ajouté localement (absent de la liste Adafruit_SPIFlash 4.2) : `STATUS flash=ok` le confirme.
- Seuils de classification firmware (choc 4 g, PDM ×4 et ≥ 300) : grossiers, à recaler avec `analyze_bench.py` sur la séance réelle.
- Pas d'états `Wake-on-Use` (veille profonde) : autonomie estimée ≈ 5–6 h sur 85 mAh (~13–15 mA), suffisant pour le banc.

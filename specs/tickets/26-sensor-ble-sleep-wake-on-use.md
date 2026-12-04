# 26: Mise en veille de la radio du GeoTrick (*Wake-on-Use*) dans le firmware du banc

**What to build:** Le firmware `geotrick_bench`, celui qu'on utilise et qui est mis à jour par Kinetra, laisse aujourd'hui la radio Bluetooth allumée en permanence : la LiPo de 85 mAh se viderait même rangée. On y porte la gestion d'énergie de `REQ-IMU-008` (codée seulement dans l'ancien firmware squelette, ticket 04) : radio coupée après 20 s d'immobilité, réveil au mouvement ou au branchement USB-C. Kinetra s'y reconnecte seule au réveil (ticket 25) ; seule l'icône distingue « endormi » de « hors de portée », sans aucun message.

**Blocked by:** None

**Status:** ready-for-human (étape 1 livrée le 2026-12-04 : radio coupée / rallumée, firmware `gtb-0.4` ; reste la veille profonde, à mesurer avec la LiPo)

**Priority:** haute

## Décisions (grill du 2026-12-04)

| Sujet | Décision |
| :--- | :--- |
| Coupure | Radio coupée après **20 s d'immobilité** (`REQ-IMU-008` tel quel), connecté ou non. |
| Réveil (banc) | **Mouvement** (`LSM6DS3TR-C INT1`, wake-on-motion > 0,25 g) **ou branchement USB-C** (`VBUSDETECT`). **Jamais de veille sur USB** : rien à économiser. Le réveil par clip d'embase (`GPIOTE` sur `D0..D3`) viendra avec le boîtier v3. |
| Endormi vs hors de portée | **Seule l'icône change** : aucun message, bandeau ni vibration quand le capteur s'endort (ce serait pénible à chaque pause). Techniquement, le capteur signale à Kinetra qu'il coupe sa radio, pour que l'icône passe à **endormi** (icône E grise avec un petit « z ») ; une liaison perdue sans ce signal = **hors de portée** (icône grise, arcs barrés). La fiche Capteurs affiche l'état en toutes lettres. |
| Coups non récupérés | Si Kinetra est connectée et transfère des coups, le capteur **attend la fin du transfert** avant de s'endormir (borné à 2 min). Sans téléphone connecté, il s'endort quand même : les coups restent en mémoire et partent au réveil suivant (reprise au premier paquet manquant, déjà gérée). |

## Tâches

- [x] **Étape 1 (`gtb-0.4`)** : immobilité détectée sur les mesures de l'IMU (écart de 30 mg entre deux lectures à 20 ms ou gyro > 8 °/s = mouvement), radio coupée après 20 s (advertising arrêté, liaison fermée), rallumée au premier mouvement ou au branchement USB-C ; bit 7 `SLEEPING` des trames LIVE pendant 100 ms avant la coupure ; exceptions USB, capture armée et transfert (2 min au plus) ; `radio=on|asleep` dans `STATUS`. L'IMU reste à pleine cadence : aucun swing perdu au réveil, mais la consommation reste celle du processeur et de l'IMU.
- [x] Appli : états **endormi** (bit `SLEEPING` reçu avant la coupure : disque gris avec un « z ») et **hors de portée** (coupure sans signal : arcs barrés), « absent » si le capteur n'a pas été vu depuis l'ouverture ; pas de nouvelle tentative de connexion immédiate quand il s'endort ; aucune notification.
- [x] Spec : bit 7 `SLEEPING` et précisions de `REQ-IMU-008`.
- [ ] **Étape 2 (veille profonde)** : IMU en wake-on-motion basse consommation sur `INT1`, tâche d'acquisition, PDM et flash QSPI à l'arrêt, processeur en veille ; reprise de la pleine cadence en moins de 100 ms au réveil. À faire avec la LiPo soudée pour mesurer le courant (cible ≤ 25 µA).

- [ ] (détail initial) Firmware : minuteur d'immobilité (accel ≈ 1 g et gyro < seuil pendant 20 s) ; avant la coupure, notification « SLEEP » (bit de `status_flags` de la trame LIVE, ou commande sur `INDEX`) puis déconnexion propre et arrêt de l'advertising ; IMU en wake-on-motion basse consommation (`INT1`), acquisition rapide et advertising rétablis en moins de 100 ms au réveil (le waggle d'adresse réveille, aucun coup perdu).
- [x] Firmware : exceptions — sur USB (`VBUSDETECT`) pas de veille ; transfert en cours (`g_tx.active` ou coups non acquittés avec téléphone connecté) → veille repoussée, 2 min au plus ; acquisition armée en cours (`ACQ_LOOKAHEAD` / `ACQ_POST`) → jamais coupée.
- [ ] Firmware : bump de `KSW1_FW_VERSION` (fait : `gtb-0.4`) et regénération du firmware embarqué (règle 8) ; mesure du courant en veille et éveillé sur la vraie carte (cible `REQ-IMU-008` : ≤ 25 µA radio coupée).
- [x] Appli : nouvel état d'icône **endormi** (signal reçu) distinct de **hors de portée** (coupure sans signal), dans `sensorState` / `aggregateSensorIcon` et l'état écrit de la fiche Capteurs. Aucune notification à l'endormissement.
- [x] Spec : préciser dans `REQ-IMU-008` le signal technique avant coupure (pas de notification à l'utilisateur) et l'exception de transfert (2 min au plus).
- [ ] À vérifier sur la vraie carte : délai entre un mouvement et la reconnexion de Kinetra ; aucune perte du premier swing après un réveil ; autonomie avec la LiPo soudée.

# 09: Firmware : segments d'activité, résumé de repos et événements de détection du capteur

**What to build:** Ajouter au firmware `geotrick_bench` le mode série (spec 01 §4.2, ADR-0012) : commandes `SERIES_START (series_tag)` / `SERIES_STOP`, détecteur de mouvement qui enregistre en flash chaque segment d'activité brut à 1660 Hz avec 1 s de pré-roll, transfert par le protocole `INDEX` / `REQUEST` / `DATA` / `ACK` existant, caractéristique `SUMMARY` (résumé de repos 1 Hz) et caractéristique `EVENTS` alimentée par un détecteur de swing en direct (début, impact ou absence d'impact, fin).

**Blocked by:** None

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md), [ADR-0012](../../docs/adr/0012-bench-sensor-capture-by-activity-segments.md)

- [ ] Détecteur de mouvement : ouverture au franchissement de 40 °/s ou 0,15 g d'écart à 1 g, pré-roll 1,0 s depuis un tampon circulaire RAM, fermeture après 1,0 s de repos, découpe en segments contigus de 20 s (`CONTINUATION`) (`REQ-IMU-016`).
- [ ] Segment KSW1 en flash : `record_kind = 1` (offset 61), `segment_flags` (offset 62), `odr_measured_mhz` (offset 53) et `series_tag` (offset 57) renseignés ; annoncé dans `INDEX` à la fermeture, effacé seulement après `ACK` ; jamais d'écrasement, `TRUNCATED_FLASH_FULL` / `FLASH_FULL` quand la flash est pleine.
- [ ] `DATA` suspendu pendant qu'un segment est ouvert, reprise au bloc suivant.
- [ ] Trame `SUMMARY` 1 Hz de 28 octets conforme à la spec 01 §4.2, dont `MOTION_WITHOUT_SEGMENT` (maxima au-dessus du seuil sans segment ouvert).
- [ ] Trames `EVENTS` `SWING_START`, `IMPACT` / `NO_IMPACT`, `SWING_END`, `SEGMENT_OPEN` / `SEGMENT_CLOSED` émises en moins de 1 s après la fin du swing, avant la fin de l'écriture flash, avec l'identifiant du segment (`REQ-IMU-017`).
- [ ] Début de swing retrouvé en remontant le tampon depuis le déclencheur (sortie du repos gyro) ; fin = retour au calme après le finish.
- [ ] **Test d'endurance avant la sortie 1** : 10 min de mouvement continu (club secoué à la main), le téléphone récupérant les segments dans les pauses : zéro `FIFO_OVERRUN`, zéro saut d'identifiant de segment, ODR mesurée stable. Résultat noté dans le README du firmware.
- [ ] Test flash pleine : téléphone déconnecté jusqu'au remplissage, aucun segment acquitté perdu, drapeaux corrects, reprise après reconnexion.
- [ ] `tools/bench/ksw1.py` lit les segments (`record_kind = 1`), les trames `SUMMARY` / `EVENTS` et un fichier `summary.kss1` ; tests unitaires Python sur données synthétiques, pertes comprises.
- [ ] Consommation mesurée en série (repos + segments + transferts), autonomie notée dans le README ; courbe tension → % de la LiPo 85 mAh et consommation fournies à l'app pour l'estimation d'autonomie (`REQ-SIM-010`).

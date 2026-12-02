# 09: Firmware : flux continu pleine cadence et événements de détection du capteur

**What to build:** Ajouter au firmware `geotrick_bench` le mode série : caractéristiques BLE `STREAM` et `EVENTS`, commandes `STREAM_START (series_tag)` / `STREAM_STOP`, et un détecteur de swing en direct qui date début, impact ou absence d'impact, et fin. Les fenêtres de swing continuent d'être écrites en flash, étiquetées par `series_tag`, avec l'ODR mesurée dans l'en-tête KSW1.

**Blocked by:** None

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] Trames `STREAM` conformes à la spec 01 §4.2 (≤ 229 octets, `seq` continu, `first_sample_us` sur l'horloge quartz), aucun échantillon perdu à 1660 Hz tant que la liaison tient (`REQ-IMU-016`).
- [ ] Trames `EVENTS` `SWING_START`, `IMPACT` / `NO_IMPACT`, `SWING_END` émises en moins de 1 s après la fin du swing, avant l'écriture flash (`REQ-IMU-017`).
- [ ] Début de swing retrouvé en remontant le tampon depuis le déclencheur (sortie du repos gyro) ; fin = retour au calme après le finish.
- [ ] En-tête KSW1 : `odr_measured_mhz` (offset 53) et `series_tag` (offset 57) renseignés.
- [ ] `tools/bench/ksw1.py` lit les trames `STREAM` / `EVENTS` et un fichier `stream.kss1` ; tests unitaires Python sur flux synthétique, gaps compris.
- [ ] Consommation mesurée en flux continu, autonomie notée dans le README ; courbe tension → % de la LiPo 85 mAh et consommation en flux fournies à l'app pour l'estimation d'autonomie (`REQ-SIM-010`).

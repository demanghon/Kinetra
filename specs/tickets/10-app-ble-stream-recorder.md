# 10: App : réception des segments d'activité et du résumé de repos du capteur

**What to build:** Pendant une série, récupérer chaque segment d'activité annoncé par le capteur (`INDEX` → `REQUEST` / `DATA` → `ACK`) dès qu'aucun segment n'est ouvert, l'écrire tel quel (`seg-<id>.ksw1`) après contrôle CRC, enregistrer les trames `SUMMARY` dans `summary.kss1`, tenir le bilan des pertes et remonter à l'app un résumé une fois par seconde avec les `EVENTS` (spec 01 §4.2, ADR-0012).

**Blocked by:** 09

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md), [ADR-0012](../../docs/adr/0012-bench-sensor-capture-by-activity-segments.md)

- [ ] `SERIES_START` envoyé avec un `SET_TIME` juste avant ; `SERIES_STOP` à « Terminer », puis récupération des segments restants avant de fermer la série.
- [ ] Segments récupérés par le client existant (`src/services/ksw1-ble-client.ts`), reprise au bloc manquant après coupure, `ACK` seulement une fois le fichier écrit ; un enregistreur natif seulement si la mesure montre que le pont JS ne suit pas.
- [ ] Fichier `summary.kss1` = en-tête (version, ODR, pleines échelles, firmware, `series_tag`, références d'horloge) + trames `SUMMARY` telles que reçues.
- [ ] Bilan des pertes conforme au bloc `capture` de `schemas/bench-series.schema.json` : résumés manquants (saut de `seq`), segments manquants (saut d'identifiant), CRC rejetés, `FIFO_OVERRUN`, `FLASH_FULL`, `MOTION_WITHOUT_SEGMENT` ; reconnexion automatique sans arrêter la série.
- [ ] Résumé exposé au JS une fois par seconde (segments reçus et en attente, flash occupée, pertes, dernier événement) ; événements capteur convertis en heure téléphone.
- [ ] Testé avec un émetteur simulé (rejoue des segments et résumés synthétiques, coupures comprises) avant le capteur réel.

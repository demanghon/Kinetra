# 10: App : enregistreur natif du flux capteur

**What to build:** Recevoir ~104 notifications/s pendant toute une série sans passer chaque trame par le pont JS : un enregistreur natif (Android) écrit les trames `STREAM` brutes dans `stream.kss1`, contrôle CRC et `seq`, tient la liste des trous, et remonte à l'app un résumé périodique et les trames `EVENTS`.

**Blocked by:** 09

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] `STREAM_START` envoyé avec un `SET_TIME` juste avant ; `STREAM_STOP` à « Terminer ».
- [ ] Fichier `stream.kss1` = en-tête (version, ODR, pleines échelles, firmware, `series_tag`, références d'horloge) + trames telles que reçues.
- [ ] Trous détectés par saut de `seq`, CRC rejetés comptés ; reconnexion automatique sans arrêter la série.
- [ ] Résumé exposé au JS une fois par seconde (trames reçues, trous, dernier événement) ; événements capteur convertis en heure téléphone.
- [ ] Testé avec un émetteur simulé (rejoue un flux synthétique) avant le capteur réel.

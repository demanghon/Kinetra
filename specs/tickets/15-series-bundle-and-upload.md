# 15: App + compagnon : paquet de série et envoi

**What to build:** Assembler le paquet de série (`series.json` conforme à `schemas/bench-series.schema.json`, vidéo, `stream.kss1`, fenêtres flash de la série) et l'envoyer au compagnon par la file existante, vidéo différée au Wi-Fi (`REQ-SIM-007`).

**Blocked by:** 10, 12, 13

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] Récupération en BLE des fenêtres flash portant le `series_tag`, puis `ACK`.
- [ ] Trous du flux marqués `covered_by_window` quand une fenêtre les comble.
- [ ] File d'envoi étendue aux paquets de série (fichiers volumineux : envoi par morceaux avec reprise).
- [ ] Compagnon : `fixtures/captures/<séance>/<série>/`, `series.json` validé par le schéma, binaires ignorés par git.

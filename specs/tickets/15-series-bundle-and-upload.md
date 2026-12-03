# 15: App + compagnon : paquet de série et envoi

**What to build:** Assembler le paquet de série (`series.json` conforme à `schemas/bench-series.schema.json`, vidéo, segments d'activité `seg-<id>.ksw1`, `summary.kss1`) et l'envoyer au compagnon par la file existante, vidéo différée au Wi-Fi (`REQ-SIM-007`).

**Blocked by:** 10, 12, 13

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md), [ADR-0012](../../docs/adr/0012-bench-sensor-capture-by-activity-segments.md)

- [ ] Paquet refusé à « Valider » tant que des segments annoncés n'ont pas été récupérés, sauf choix explicite (segments manquants listés dans `capture.missing_segment_ids`).
- [ ] File d'envoi étendue aux paquets de série (fichiers volumineux : envoi par morceaux avec reprise).
- [ ] Compagnon : `fixtures/captures/<séance>/<série>/`, `series.json` validé par le schéma, binaires ignorés par git.

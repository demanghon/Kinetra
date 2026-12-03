# 14: App : bilan de fin de série

**What to build:** Après « Terminer », afficher les compteurs par source (swings, coups, swings à vide), la frise chronologique des détections capteur et téléphone face au script, et les pertes de données du capteur, pour décider de refaire la série.

**Blocked by:** 10, 13

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md), [ADR-0012](../../docs/adr/0012-bench-sensor-capture-by-activity-segments.md)

- [ ] Compteurs capteur / téléphone / script.
- [ ] Frise : un rang par source, marqueurs début–impact–fin, pertes du capteur en hachuré (résumés ou segments manquants, `FIFO_OVERRUN`, mouvement sans segment).
- [ ] Boutons « Valider la série » et « Refaire la série ».

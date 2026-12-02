# 17: Compagnon : tableau de bord, corrections et qualification

**What to build:** Corriger la vérité terrain de chaque swing (type, instants), qualifier chaque détection (`correct`, `missed`, `misclassified`, `late_or_early`, détections en trop) et ajouter des notes ; tout est enregistré dans `review.json` à côté du paquet (`REQ-SIM-008`, partie édition).

**Blocked by:** 16

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] Pré-remplissage depuis le script et les détections ; l'utilisateur ne corrige que les écarts.
- [ ] Instants posés depuis la vidéo (image courante) ou les courbes.
- [ ] `review.json` validé par le schéma, versionnable, données brutes jamais modifiées.

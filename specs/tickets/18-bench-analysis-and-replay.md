# 18: Outils : rejeu des détecteurs et rapport du banc

**What to build:** Scripts Python qui relisent paquets et `review.json`, rejouent les détecteurs (capteur et téléphone) avec des paramètres modifiés et produisent le rapport : swings manqués, déclenchements à tort, erreurs de classification, écart temporel par source, saturations avant impact par club, ODR réelle, pertes de flux.

**Blocked by:** 17, 09

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] Rapport Markdown + CSV par séance et par série.
- [ ] Comparaison caméra avant / arrière et 60 / 120 / 240 i/s pour la sortie 2.
- [ ] Tests sur une série synthétique.

# 13: App : détecteur de swing en direct (image + son)

**What to build:** Détecter en direct, pendant l'enregistrement, chaque swing à partir du mouvement dans l'image et du son d'impact, indépendamment du capteur (`REQ-SYNC-015`). Affichage des détections uniquement en caméra frontale.

**Blocked by:** 12

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] Analyse d'image à cadence réduite sur la zone du golfeur (énergie de mouvement) : début et fin de swing, avec numéro d'image.
- [ ] Détection d'impact sur l'audio (attaque brève et forte) ; absence d'impact = swing à vide.
- [ ] Charge mesurée : pas d'images perdues dans la vidéo à 60 et 120 i/s ; dégradation documentée à 240 i/s.
- [ ] Détections enregistrées au format `detection` du schéma `bench-series`.
- [ ] Superposition des détections sur l'aperçu en caméra frontale seulement.

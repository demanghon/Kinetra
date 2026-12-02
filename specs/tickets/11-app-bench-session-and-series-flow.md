# 11: App : séance de banc d'essai, plan des sorties et déroulé d'une série

**What to build:** Nouveau parcours dans le mode test : choisir la sortie (plan 1 ou 2), voir la liste des séries à faire, préparer une série (club, vue, caméra, cadence), afficher le script `C C V C C V C C V C`, démarrer, puis « Terminer ». Le modèle de données sépare séance et séries.

**Blocked by:** None

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] Plans des sorties 1 et 2 de `REQ-SIM-009` pré-remplis, séries cochées une fois faites, possibilité de refaire une série.
- [ ] Écran de préparation : club du sac, vue, caméra, cadence ; script affiché en grand avant le départ.
- [ ] Calibrage demandé seulement si la vue ou la caméra change depuis la série précédente, sinon repris (`inherited_from_series`).
- [ ] Écran d'enregistrement : chrono, voyants capteur / flux / caméra, gros bouton « Terminer » ; aucune détection affichée en caméra arrière.
- [ ] Indicateur capteur à l'ouverture de la séance et à la préparation de chaque série : détecté / connecté, signal, batterie (tension, %, autonomie de flux estimée), fixation validée ; « Démarrer la série » bloqué si capteur absent ou batterie insuffisante pour ~10 min, contournement « Démarrer quand même » enregistré (`REQ-SIM-010`).
- [ ] Termes du glossaire respectés : Séance, Série, Script de série, Vidéo témoin, Banc d'essai.

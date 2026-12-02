# 11: App : séance de banc d'essai, plan des sorties et déroulé d'une série

**What to build:** Nouveau parcours dans le mode test : choisir la sortie (plan 1 ou 2), voir la liste des séries à faire, préparer une série (club, vue, caméra, cadence), afficher le script `C C V C C V C C V C`, démarrer, puis « Terminer ». Le modèle de données sépare séance et séries.

**Blocked by:** None

**Status:** ready-for-human (implémenté, à vérifier sur le Pixel)

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [x] Plans des sorties 1 et 2 de `REQ-SIM-009` pré-remplis, séries cochées une fois faites, possibilité de refaire une série.
- [x] Écran de préparation : club du sac, vue, caméra, cadence ; script affiché en grand avant le départ.
- [x] Calibrage demandé seulement si la vue ou la caméra change depuis la série précédente, sinon repris (`inherited_from_series`).
- [x] Écran d'enregistrement : chrono, voyants capteur / flux / caméra, gros bouton « Terminer » ; aucune détection affichée en caméra arrière.
- [x] Indicateur capteur à l'ouverture de la séance et à la préparation de chaque série : détecté / connecté, signal, batterie (tension, %, autonomie de flux estimée), fixation validée ; « Démarrer la série » bloqué si capteur absent ou batterie insuffisante pour ~10 min, contournement « Démarrer quand même » enregistré (`REQ-SIM-010`).
- [x] Termes du glossaire respectés : Séance, Série, Script de série, Vidéo témoin, Banc d'essai.

## Comments

- 2026-12-02 : écrans `src/app/bench.tsx` (accès par la carte « Banc d’essai » de l’accueil) et `src/app/bench-series.tsx` (préparation → calibrage si la vue ou la caméra change → enregistrement continu → bilan), état `src/state/bench-store.tsx`, logique pure testée `src/domain/bench-plan.ts`. L’ancien écran « Mode test » est supprimé ; le mode test (envoi au compagnon) se règle dans Banc d’essai, la séance de référence Trackman y est accessible. Limites assumées jusqu’aux tickets suivants : vidéo par `expo-camera` à sa cadence par défaut (ticket 12), pas de flux capteur ni de détections (tickets 09, 10, 13), séries gardées sur le téléphone sans envoi (ticket 15), autonomie estimée avec une consommation supposée de 20 mA (ticket 09).

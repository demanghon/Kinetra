# 20: Analyse vidéo sur le téléphone (MediaPipe Pose embarqué)

**What to build:** Porter sur le téléphone l'analyse vidéo d'un coup (pose MediaPipe, positions P1–P10, métriques 2D) qui tourne aujourd'hui sur le compagnon du PC (`POST /api/analyze-video`, appelé par `analyzeClip` dans `apps/mobile/src/state/kinetra-store.tsx`). Le produit doit fonctionner sans PC ni réseau (spec 00, ADR-0005/0006, `REQ-SYNC-010`).

**Blocked by:** None

**Status:** ready-for-agent

**Priority:** haute

- [ ] Modèle MediaPipe Pose Landmarker embarqué dans l'APK (module natif Android, GPU si disponible), aucune requête réseau pour analyser un coup.
- [ ] Même sortie que l'analyse du compagnon (`RealMediaPipeVideoData`) pour que les écrans existants restent inchangés ; résultats comparés au compagnon sur `fixtures/videos/` (écarts documentés).
- [ ] Temps d'analyse mesuré sur le Pixel 9 Pro pour un clip de 8 s (cible : moins de 10 s) ; analyse en arrière-plan sans bloquer l'interface.
- [ ] Le compagnon ne sert plus qu'au mode test (ADR-0009) ; `analyzeClip` n'en dépend plus.

# 20: Analyse vidéo sur le téléphone (MediaPipe Pose embarqué)

**What to build:** Porter sur le téléphone l'analyse vidéo d'un coup (pose MediaPipe, positions P1–P10, métriques 2D) qui tourne aujourd'hui sur le compagnon du PC (`POST /api/analyze-video`, appelé par `analyzeClip` dans `apps/mobile/src/state/kinetra-store.tsx`). Le produit doit fonctionner sans PC ni réseau (spec 00, ADR-0005/0006, `REQ-SYNC-010`).

**Blocked by:** None

**Status:** ready-for-human (mesuré sur le Pixel ; reste l'essai de bout en bout par l'import d'un clip dans l'app)

**Priority:** haute

- [x] Modèle MediaPipe Pose Landmarker embarqué dans l'APK (module natif Android, GPU si disponible), aucune requête réseau pour analyser un coup.
- [x] Même sortie que l'analyse du compagnon (`RealMediaPipeVideoData`) pour que les écrans existants restent inchangés ; résultats comparés au compagnon sur `fixtures/videos/` (écarts documentés).
- [x] Temps d'analyse mesuré sur le Pixel 9 Pro pour un clip de 8 s (cible : moins de 10 s) ; analyse en arrière-plan sans bloquer l'interface.
- [x] Le compagnon ne sert plus qu'au mode test (ADR-0009) ; `analyzeClip` n'en dépend plus.

## Notes

2026-12-03 — module natif `apps/mobile/modules/kinetra-pose` (MediaPipe `tasks-vision` 1.2.3, `pose_landmarker_full.task` dans l'APK), post-traitement porté en TypeScript (`src/domain/swing-analysis.ts`, identique au Python à 1e-6 sur `fixtures/pose-tracks/`). Mesures par le banc de rejeu (`PoseReplayReceiver`, build debug, appli au premier plan) :

- **Temps (clip de 8 s, 1080p 60 i/s, 480 images)** : 8,1–8,4 s en CPU, 5,8–9,4 s en GPU (9,4 s au premier lancement). Obtenu par la passe de pose à 30 i/s de `REQ-SYNC-010` (une image sur `round(fps / 30)`), une conversion YUV → RGB par tableaux et index précalculés (37 s → 1 s par clip) et le décodage en parallèle de l'inférence. L'app utilise le CPU : aussi rapide ici et plus proche du compagnon.
- **En arrière-plan, Android bride l'appli** (petits cœurs, gel de l'appli en cache) : 46 s pour un clip de 3 s. L'analyse se fait donc appli ouverte, sur un thread séparé ; si l'utilisateur quitte l'appli, elle ralentit ou se met en pause.
- **Écarts avec le compagnon** sur `fixtures/videos/` (clips 30 i/s, donc toutes les images analysées des deux côtés) :

| Clip | Landmarks, écart moyen / P95 (% image), CPU | Phases, CPU | Phases, GPU |
| :--- | :--- | :--- | :--- |
| `6 iron` | 0,12 / 0,30 | P1–P2 −35 ms, autres ≤ 5 ms | ≤ 5 ms |
| `fer 7 vue back` | 0,23 / 0,47 | P4–P10 −216 à −248 ms | P4 +250 ms, P5 +150 ms |
| `i7 back view` | 0,31 / 0,97 | P5 +152 ms, P6 +85 ms, autres ≤ 25 ms | idem |
| `i7 front view` | 0,29 / 0,68 | P6–P10 ≈ +60 ms | P4–P10 −0,8 à −1,2 s (faux) |

- Les landmarks sont quasi identiques (0,1 à 0,5 % de l'image). Les phases divergent parce que le détecteur prend le pic de vitesse des mains : un saut de landmark sur une seule image (poignet droit, image 90 de `i7 front view` en GPU) suffit à déplacer ce pic. Le compagnon a la même fragilité (sauts aux images 86–88 du même clip). Correction suivie dans le ticket 21, à faire en Python et en TypeScript ensemble.
- Pour un clip 60 i/s, le téléphone analyse une image sur deux et le compagnon toutes : légers écarts de dates attendus (≤ 17 ms).

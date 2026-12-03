# 21: Détection des phases P1–P10 robuste aux sauts de landmarks

**What to build:** Rendre la détection des phases (`analyze_pose_track` en Python et `analyzePoseTrack` en TypeScript, toujours identiques) robuste à un landmark aberrant sur une seule image. Aujourd'hui, P4 et P7 dépendent du maximum de vitesse des mains : un poignet qui saute sur une image déplace ce maximum et décale toutes les phases, jusqu'à 1,2 s sur `i7 front view` (ticket 20).

**Blocked by:** 20

**Status:** needs-triage

**Priority:** haute

- [ ] Vérité terrain : phases P1–P10 marquées à la main sur les 4 clips de `fixtures/videos/` (au moins P1, P4, P7, P10), stockées à côté de `fixtures/pose-tracks/`.
- [ ] Rejet des sauts : par exemple filtre médian sur 5 images de la position des mains, ou rejet d'un poignet dont la vitesse dépasse un seuil physique, avant le calcul de vitesse.
- [ ] Choix du pic de downswing cohérent avec la trajectoire (mains basses, après le sommet), pas un maximum global seul.
- [ ] Phases à ± 1 image de la vérité terrain sur les 4 clips, avec les tracks du compagnon comme du téléphone (CPU et GPU).
- [ ] Python et TypeScript modifiés ensemble ; `fixtures/pose-tracks/*.expected.json` régénérés ; test de parité TypeScript toujours à 1e-6.

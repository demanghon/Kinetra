# 21: Détection des phases P1–P10 robuste aux sauts de landmarks et aux ralentis

**What to build:** Rendre la détection des phases (`analyze_pose_track` en Python et `analyzePoseTrack` en TypeScript, toujours identiques) robuste à un landmark aberrant sur une seule image. Aujourd'hui, P4 et P7 dépendent du maximum de vitesse des mains : un poignet qui saute sur une image déplace ce maximum et décale toutes les phases, jusqu'à 1,2 s sur `i7 front view` (ticket 20). Les vidéos au ralenti cassent aussi la détection : ses fenêtres (sommet ≤ 2,2 s avant le pic de vitesse, impact ≤ 0,72 s après le sommet) supposent un geste en temps réel.

**Blocked by:** 20

**Status:** needs-triage

**Priority:** haute

- [ ] Vérité terrain : phases P1–P10 marquées à la main sur les 4 clips de `fixtures/videos/` (au moins P1, P4, P7, P10), stockées à côté de `fixtures/pose-tracks/`.
- [ ] Rejet des sauts : par exemple filtre médian sur 5 images de la position des mains, ou rejet d'un poignet dont la vitesse dépasse un seuil physique, avant le calcul de vitesse.
- [ ] Choix du pic de downswing cohérent avec la trajectoire (mains basses, après le sommet), pas un maximum global seul.
- [ ] Phases à ± 1 image de la vérité terrain sur les 4 clips, avec les tracks du compagnon comme du téléphone (CPU et GPU).
- [ ] Python et TypeScript modifiés ensemble ; `fixtures/pose-tracks/*.expected.json` régénérés ; test de parité TypeScript toujours à 1e-6.
- [ ] **Ralentis** (priorité basse, ne concerne que les vidéos importées : les vidéos filmées dans l'app sont en temps réel) : facteur de ralenti lu dans la cadence de capture quand elle existe (`capture_framerate` de MediaStore, tag `com.android.capture.fps`) ; sinon question à l'import « Vidéo au ralenti ? Non / ×2 / ×4 / ×8 ». Les temps du clip sont divisés par ce facteur avant la détection, et les durées affichées (backswing, downswing, tempo) sont en temps réel.
- [ ] **Impact au son comme ancrage** : quand l'impact audio est net (critère SNR de `audio_impact_s`), il fixe P7 et les autres phases sont cherchées autour de lui, au lieu d'être ignoré dès qu'il est à plus de 0,25 s de l'estimation par la pose.
- [ ] **« Vidéo incomplète »** : quand les images s'arrêtent bien avant la durée annoncée par le fichier (`samples_end_s` < 0,9 × `header_duration_s`, mesurés par le module natif), l'analyse affiche ce message au lieu de phases.
- [ ] **« Aucun swing trouvé »** : quand la vitesse des mains n'atteint jamais un seuil de downswing réaliste, l'analyse affiche ce message au lieu de placer P1–P10 n'importe où.
- [ ] Cas de test : clip Pixel 6 importé le 2026-12-04, tronqué (22,9 s annoncées, images jusqu'à 14,0 s, swing dans la partie perdue) → « Vidéo incomplète ».
- [ ] Cas de test : ralenti Pixel 6 importé le 2026-12-03 (×4 environ, 22,4 s, 1080 × 1920, 60 i/s, aucune métadonnée de ralenti, impact audio à 16,99 s) ; aujourd'hui le téléphone place P1–P10 entre 13,0 et 15,0 s (backswing seul) et le compagnon P7 à 18,55 s. Track de pose ajouté à `fixtures/pose-tracks/` avec ses phases marquées à la main (la vidéo reste hors du dépôt).

# 22: Découpage de plusieurs swings dans une vidéo

**What to build:** Trouver chaque swing d'une vidéo importée ou filmée et analyser chacun séparément. Aujourd'hui, `analyze_pose_track` (Python) et `analyzePoseTrack` (TypeScript) prennent le maximum de vitesse des mains sur toute la vidéo et placent P1–P10 autour : avec plusieurs swings, un seul est analysé (le plus rapide), et un geste parasite (ramasser une balle, swing d'essai, longue attente à l'adresse) peut tromper la détection. Le découpage se fait sur le track de pose déjà calculé par le module `kinetra-pose` (ticket 20), sans relancer MediaPipe.

**Blocked by:** 20, 21

**Status:** needs-triage

**Priority:** haute

- [ ] Candidats swing : pics de vitesse des mains (après le rejet des sauts du ticket 21) au-dessus d'un seuil de downswing réaliste, avec une phase de quasi-immobilité à l'adresse avant le pic.
- [ ] Confirmation par le son : un impact audio net (critère SNR de `audio_impact_s`) près du pic confirme le coup ; un pic sans impact reste un swing « sans balle » (swing d'essai), affiché comme tel.
- [ ] Rejet des gestes parasites : mains loin de la position d'adresse (ramasser une balle, marcher), amplitude trop faible (waggle), deux pics trop proches fusionnés en un seul swing.
- [ ] Fenêtre par swing : environ 3 s avant l'impact à 1,5 s après, bornée par le swing précédent et le suivant ; la détection P1–P10 du ticket 21 tourne dans chaque fenêtre.
- [ ] Second passage à pleine cadence autour du downswing : le premier passage reste à 30 i/s pour trouver les swings ; MediaPipe repasse ensuite sur toutes les images de la fenêtre P4–P8 (≈ 1 s autour de l'impact) quand la vidéo dépasse 30 i/s (60, 120, 240 i/s), et ces images remplacent celles du premier passage dans le track. Surcoût mesuré sur le Pixel 9 Pro (cible : ≤ 5 s par swing pour une vidéo 1080p 120 i/s).
- [ ] Sortie : une liste de swings par vidéo (début, fin, impact, phases, métriques) ; l'app crée un swing par coup, rattaché à la même vidéo, et permet de passer de l'un à l'autre.
- [ ] Aucun swing trouvé : message « Aucun swing trouvé » (ticket 21) au lieu d'un swing inventé.
- [ ] Python et TypeScript modifiés ensemble ; test de parité TypeScript toujours à 1e-6.
- [ ] Cas de test : une vidéo d'au moins 3 swings avec attentes à l'adresse, swing d'essai et balle ramassée entre les coups ; début et impact de chaque swing marqués à la main (± 2 images pour l'impact) ; track de pose ajouté à `fixtures/pose-tracks/` (la vidéo reste hors du dépôt).
- [ ] Cas de test : vidéo d'un seul swing précédé d'une longue attente à l'adresse (≥ 8 s) → un seul swing, bien placé.

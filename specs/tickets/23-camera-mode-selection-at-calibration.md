# 23: Caméra native et choix de la résolution et de la cadence au calibrage

**What to build:** Remplacer l'enregistrement `expo-camera` (qualité seule, ≈ 30 i/s, cadence non réglable) par un module natif CameraX propre à l'app, avec un mode vidéo automatique (la plus haute cadence que la lumière permet) et un choix manuel compact sur l'écran de calibrage. Le module sert ensuite à la vidéo témoin du banc (ticket 12), qui ne le redéveloppe pas.

**Blocked by:** None

**Status:** ready-for-agent

**Priority:** haute

**Maquette validée :** [Version B épurée](https://claude.ai/artifact/WtxrcL796Gd5A6B3WhbdDE) (page « Version B épurée », 2026-12-04).

## Module natif

- [ ] Module natif CameraX (Preview + VideoCapture, audio conservé) utilisé par l'écran de calibrage et par l'enregistrement des swings (`swing-recorder`), à la place de `CameraView`.
- [ ] Liste des modes de la caméra et de l'objectif sélectionnés, lue sur le téléphone (tailles et plages de cadence annoncées par Camera2) : seuls les modes réellement pris en charge sont proposés.
- [ ] Vidéo en temps réel : la cadence de capture est la cadence du fichier (pas de vidéo « ralenti » relue à 30 i/s).
- [ ] Cadence et résolution obtenues mesurées sur la vidéo (horodatages des images, comme `PoseTrackExtractor`) et enregistrées avec le swing ; si elles diffèrent de la demande, le swing l'indique (badge « 118 fps · demandé 240 »).

## Mode auto

- [ ] Mode auto par défaut : pour la caméra et l'objectif choisis, la cadence la plus haute que la lumière permet, à la plus grande résolution disponible à cette cadence.
- [ ] Lumière mesurée pendant le calibrage à partir de l'exposition et de la sensibilité utilisées par la caméra (CameraX / Camera2 `SENSOR_EXPOSURE_TIME`, `SENSOR_SENSITIVITY`) : si une image à 240 fps serait trop sombre (temps d'exposition plafonné à 1/240 s avec un ISO trop haut), le mode auto descend à 120 fps, puis 60. Seuils à mesurer sur le Pixel 9 Pro (intérieur, dehors).
- [ ] Une phrase explique le choix auto : par exemple « Lumière faible : 120 fps pour une image nette. Plus de lumière permet 240. », « Bonne lumière : 240 fps, le maximum de cette caméra. », « Frontale : 60 fps au maximum. Le 1× arrière va jusqu'à 240. »

## Écran de calibrage (maquette validée)

- [ ] Barre du haut, sur une seule ligne : croix (ferme le calibrage, comme aujourd'hui) · angle de vue « DTL / Face » · pilule caméra.
- [ ] Pilule caméra (maquette v2 validée le 2026-12-04, objectif et cadence réunis) : icône de bascule arrière / frontale | « AUTO 1× 240 fps » en auto, « 0.5× 60 fps » en manuel, « Frontale 60 fps » en frontale. Plus de boutons 0.5× / 1× séparés : l'objectif fait partie du choix, car le grand angle ne filme qu'à 60 fps.
- [ ] Toucher la pilule ouvre une petite bulle sous la barre du haut : AUTO, puis une ligne par objectif avec seulement les cadences possibles (« 1× standard : 240 · 120 · 60 fps », « 0.5× grand angle : 60 fps », une seule ligne « Frontale » en frontale), le choix auto entouré quand AUTO est actif, et la phrase d'explication en dessous.
- [ ] Mode auto : toujours l'objectif 1×, à la cadence la plus haute que la lumière permet ; le grand angle n'est jamais choisi automatiquement. Toucher une cadence passe en manuel (objectif et cadence d'un coup) ; toucher AUTO revient au 1× auto. Le choix est retenu par côté (arrière, frontale) ; l'objectif, le mode et la résolution obtenus sont enregistrés avec le calibrage.
- [ ] En manuel, un choix risqué met un point orange à côté de la cadence dans la pilule, et la bulle dit pourquoi (« Lumière faible : à 240 fps l'image sera sombre. », « Grand angle : 60 fps au maximum, moins précis au downswing. AUTO revient au 1× à 240 fps. »).
- [ ] Retirés de l'écran de calibrage : la puce d'échelle (taille du joueur, droitier / gaucher), le fer actif et le badge figé « ARRIÈRE · 120 FPS ». La taille reste dans le profil pour les mesures en cm.
- [ ] En bas, seulement « Démarrer la séance » (et « Ignorer (test sans trépied) » quand le niveau n'est pas bon, comme aujourd'hui).

## Mesures

- [x] 2026-12-04, Pixel 9 Pro : CameraX 1.6 (`Recorder.getHighSpeedVideoCapabilities`) ne trouve aucun mode au-delà de 60 fps. Modes vus au calibrage : 60 · 4K, 60, 60 · 720p, 30 · 4K, 30, 30 · 720p à l'arrière, 60, 60 · 720p, 30, 30 · 720p en frontale. Pourtant Camera2 annonce `CONSTRAINED_HIGH_SPEED_VIDEO` jusqu'à 240 fps sur les caméras arrière 0, 2, 3, 5 et 9 (pas sur les frontales). Décision (2026-12-04) : rester à 60 fps pour l'instant ; le 120/240 passerait par une session Camera2 haute vitesse directe (à creuser plus tard). Le mode auto choisit donc entre 60 et 30 fps sur ce téléphone.

- [x] 2026-12-04, Pixel 9 Pro, 120/240 fps par une session Camera2 haute vitesse directe : le pilote caméra (HAL Lyric) se bloque puis est tué par son watchdog (« GraphRunner watchdog fired ») dans trois cas, tous corrigés et vérifiés sur le téléphone (7 bascules de cadence, 8 bascules arrière / frontale, 2 sorties de l'appli, 1 clip de 4,4 s à 240 fps : 1064 images, son compris, aucun plantage) :
  - aperçu (TextureView) à une autre taille que la vidéo : la TextureView impose sa taille au tampon, il faut la remettre à 1920×1080 avant la session et à chaque changement de taille ;
  - fermeture avec des images en vol : arrêter la rafale, attendre `onReady` puis fermer, et ne rouvrir la caméra (CameraX ou haute vitesse) qu'après `onClosed` ;
  - sortie de l'appli : fermer la session haute vitesse à `ON_PAUSE` (CameraX le fait seul).
  Un arrêt brutal de l'appli en 240 fps (installation, fermeture forcée) fait encore planter le pilote, qui redémarre en ~5 s.

- [ ] À tester par l'utilisateur sur le Pixel 9 Pro (correctif du 2026-12-04 non vérifié) : calibrage en 240 fps → « Démarrer la séance » (ou « Ignorer ») → filmer un coup, plusieurs fois. Avant le correctif, la vue d'aperçu reprenait la taille de l'écran (960×2142) au passage à la séance et Android refusait la session (« Surface size 960x2142 is not part of the high speed supported size list »), ce qui faisait planter l'appli. La session est maintenant créée sur le fil principal juste après avoir reposé la taille 1920×1080, et un refus repasse à 60 fps avec un message au lieu de planter.
- [ ] Sur le Pixel 9 Pro : modes proposés par caméra et objectif, cadence obtenue pour chacun en intérieur et dehors, choix du mode auto dans les deux cas, taille d'un clip de 8 s, analyse ticket 20 sur un clip 1080p 240 fps.

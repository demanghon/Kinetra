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
- [ ] Pilule caméra : bascule arrière / frontale | objectif 0.5× / 1× (masqué en frontale, remplacé par « Frontale ») | cadence (« AUTO 120 fps » en auto, « 240 fps » en manuel). Le bouton de bascule séparé en haut à droite disparaît.
- [ ] Toucher la cadence ouvre une petite bulle sous la barre du haut : une ligne de choix « AUTO · 240 · 120 · 60 · 4K · 60 · 30 · 4K » (seulement les modes possibles), le choix auto entouré quand AUTO est actif, et la phrase d'explication en dessous.
- [ ] Toucher un mode passe en manuel ; toucher AUTO revient au mode auto. Un choix est retenu par caméra et par objectif et enregistré avec le calibrage (caméra, objectif, zoom, mode auto ou manuel, résolution, cadence).
- [ ] En manuel, un choix risqué met un point orange à côté de la cadence dans la pilule, et la bulle dit pourquoi (« Lumière faible : à 240 fps l'image sera sombre. », « Moins précis au downswing. » sous 60 fps).
- [ ] Retirés de l'écran de calibrage : la puce d'échelle (taille du joueur, droitier / gaucher), le fer actif et le badge figé « ARRIÈRE · 120 FPS ». La taille reste dans le profil pour les mesures en cm.
- [ ] En bas, seulement « Démarrer la séance » (et « Ignorer (test sans trépied) » quand le niveau n'est pas bon, comme aujourd'hui).

## Mesures

- [ ] Sur le Pixel 9 Pro : modes proposés par caméra et objectif, cadence obtenue pour chacun en intérieur et dehors, choix du mode auto dans les deux cas, taille d'un clip de 8 s, analyse ticket 20 sur un clip 1080p 240 fps.

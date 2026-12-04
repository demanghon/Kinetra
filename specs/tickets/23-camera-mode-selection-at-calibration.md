# 23: Caméra native et choix de la résolution et de la cadence au calibrage

**What to build:** Remplacer l'enregistrement `expo-camera` (qualité seule, ≈ 30 i/s, cadence non réglable) par un module natif CameraX propre à l'app, et laisser le golfeur choisir au calibrage la résolution et la cadence de la caméra sélectionnée, au maximum par défaut. Le module sert ensuite à la vidéo témoin du banc (ticket 12), qui ne le redéveloppe pas.

**Blocked by:** None

**Status:** needs-triage

**Priority:** haute

- [ ] Module natif CameraX (Preview + VideoCapture, audio conservé) utilisé par l'écran de calibrage et par l'enregistrement des swings (`swing-recorder`), à la place de `CameraView`.
- [ ] Liste des modes de la caméra et de l'objectif sélectionnés, lue sur le téléphone (CameraX `Recorder` / plages de cadence et tailles annoncées par Camera2) : par exemple « 4K 60 », « 1080p 120 », « 1080p 240 ». Seuls les modes réellement pris en charge sont proposés.
- [ ] Choix par défaut : la cadence la plus haute, puis la plus grande résolution à cette cadence. Modifiable au calibrage ; enregistré avec le calibrage (caméra, objectif, zoom, résolution, cadence demandée).
- [ ] Mention « moins précis au downswing » sous 60 i/s.
- [ ] Cadence et résolution obtenues mesurées sur la vidéo (horodatages des images, comme `PoseTrackExtractor`) et enregistrées avec le swing ; si elles diffèrent de la demande, le swing l'indique.
- [ ] La vidéo est en temps réel : pas de vidéo « ralenti » à 30 i/s de lecture, la cadence de capture est la cadence du fichier.
- [ ] Mesuré sur le Pixel 9 Pro : modes proposés par caméra et objectif, cadence obtenue pour chacun, taille d'un clip de 8 s, analyse ticket 20 sur un clip 1080p 240 i/s.

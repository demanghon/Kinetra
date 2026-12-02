# 12: App : vidéo témoin continue 60/120/240 i/s et calibrage enregistré

**What to build:** Enregistrer une vidéo continue par série avec la caméra choisie (arrière 1080p 60/120/240 i/s, frontale au maximum disponible), mesurer la cadence réellement obtenue d'après les horodatages des images, et joindre le calibrage à la vidéo (`REQ-SYNC-016`).

**Blocked by:** 11

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)

- [ ] Module natif CameraX (Preview + VideoCapture + ImageAnalysis), audio conservé.
- [ ] Cadences proposées selon ce que le téléphone annonce ; la cadence et la résolution obtenues sont mesurées et enregistrées.
- [ ] Heure de la première image en heure téléphone (`video_start_unix_ms`).
- [ ] Calibrage (roulis, tangage, statut, objectif, zoom, caméra, taille du golfeur) enregistré avec la série.
- [ ] Une série de 10 min en 240 i/s tient en stockage et en température sur le Pixel (mesuré).

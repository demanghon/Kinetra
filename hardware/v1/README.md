# GeoTrick v1 — capteur fixé au scotch (banc d'essai)

Version minimale du capteur pour le banc d'essai ([ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md), `REQ-IMU-014`) : la XIAO et sa LiPo scotchées sur le bout du grip, sans boîtier, sans embase ni Auto-ID. Un seul capteur, déplacé d'un club à l'autre.

- **Schéma de câblage :** [wiring_diagram_geotrick_v1.png](./wiring_diagram_geotrick_v1.png) (4 soudures : LiPo + interrupteur ESP101).
- **Notice illustrée :** [notice/notice_montage_v1.pdf](./notice/notice_montage_v1.pdf) — pièces, flash, soudures, contrôle, empilage, scotch.
- **Firmware :** [geotrick_bench](../firmware/geotrick_bench/README.md), à flasher **avant** de souder la LiPo (charge limitée à 50 mA).
- **Fixation à saisir dans l'app :** `bench-tape`, hauteur IMU ≈ 6 mm, masse ajoutée ≈ 7 g.

![GeoTrick v1](./wiring_diagram_geotrick_v1.png)

Le boîtier imprimé, l'embase et l'Auto-ID des 14 clubs relèvent du [montage v2](../ASSEMBLY_GUIDE.md).

Ces fichiers sont extraits des documents v2 par `python3 hardware/v1/build_v1_docs.py` (à relancer si la notice v2 change).

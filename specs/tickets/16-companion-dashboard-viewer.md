# 16: Compagnon : tableau de bord, visualisation

**What to build:** Page web servie par le compagnon (Tailscale uniquement) : liste des séances et séries, lecteur de la vidéo témoin synchronisé avec les courbes gyro, accéléro et PDM, et frise des détections face au script (`REQ-SIM-008`, partie lecture).

**Blocked by:** 15

**Status:** ready-for-agent

**Refs:** [ADR-0011](../../docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md), [ADR-0012](../../docs/adr/0012-bench-sensor-capture-by-activity-segments.md)

- [ ] Navigation image par image ; curseur commun vidéo / courbes / frise.
- [ ] Courbes brutes sur les segments, résumé 1 Hz entre les segments ; saturations et pertes (résumés ou segments manquants, `FIFO_OVERRUN`, mouvement sans segment) visibles sur les courbes.
- [ ] Fonctionne aussi sur le téléphone par Tailscale.

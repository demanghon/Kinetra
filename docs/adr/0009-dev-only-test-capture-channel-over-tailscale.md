# 0009 — Dev-Only Test Capture Channel (Phone → Companion over Tailscale) & Reference Launch Monitor Import

Complements [ADR-0008](./0008-v1-scope-camera-plus-grip-imu-and-dual-camera-tier.md). Does not change the 100 % on-device product principle.

## Decision

1. **The product stays 100 % on-device.** Every computation shown to the golfer runs on the phone.
2. **A test mode (off by default, explicit opt-in) may upload capture bundles** to the developer's own companion server (`apps/mobile/emulator-server.ts`) over the private Tailscale network: raw IMU swings, test videos, session context and reference launch monitor data. No third-party service, no upload outside test mode.
3. **Raw first.** The sensor keeps and transfers raw counts with their configuration (ODR, full scales, temperature) and the phone keeps the original video, so every algorithm can be re-run later on archived sessions (`sim-harness`, `REQ-SIM-004`).
4. **Reference launch monitor data (Trackman sessions are rare) is imported per shot**, by CSV export when available, otherwise photo + on-device OCR of the Trackman screen, otherwise manual entry, then paired to Kinetra swings and confirmed by the golfer.

## Context & Trade-offs

- Validation of Tier 2 envelopes (`REQ-IMU-013`) needs many swings compared offline; doing it on the PC keeps the phone app simple and lets algorithms evolve without re-capturing.
- Access to a Trackman is occasional: each session must capture everything that could be useful later (full parameter set, units, normalization, ball type, conditions, clocks, club as measured, sensor mount position).
- Tailscale works over 4G, so the range does not need Wi-Fi; videos may wait for Wi-Fi to spare mobile data.

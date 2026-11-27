# `client-app` — Mobile Client Application (Android & iOS: React Native JSI + Skia 120Hz, 100% Visual & Silent)

- **Normative Specification:** [06-api-contracts.md](../../specs/06-api-contracts.md), [ADR-0005](../../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)
- **Data Contracts:** All schemas in `schemas/*.schema.json`
- **Requirements Owned:** `REQ-API-001`, `REQ-API-002`, `REQ-API-003`, `REQ-API-004`, `REQ-API-005`
- **Status:** Complete & Verified (Ticket `08` updated per ADR-0006 — `node --test src/client-app/client-app.test.ts` 3/3 PASS)

## Public Seams (`src/client-app/index.ts`)

- `buildBatteryAndChargeWidgetState` — Live battery & $50\text{ mA}$ `BQ25101` charging progress widget controller with `SWITCH_OFF_DURING_CHARGE_WARNING` and low-battery ($\le 15\%$) alerts (`REQ-API-004`).
- `VisualCoachFeedbackService` — 100% visual & silent (zero TTS) notification & coaching card controller showing automatic BLE club switches (`mount_slot_id` `1..14`) and post-swing diagnostics with explicit `PRECISE_MEASURED` / `TOLERANT_ESTIMATED` badges (`REQ-API-003`, `REQ-API-005`).
- `computeSynchronizedReplayFrame` — Synchronizes the video frame index, $120\text{ Hz}$ Skia telemetry cursor, `Toe/Center/Heel` clubface strike map, and `@react-three/fiber` 3D ball coordinates within $\le 1\text{ frame}$ around $t = 0$ (`REQ-API-002`).

# 07: 100% Visual & Silent On-Device Vision (`YOLOv11n` + `PaddleOCR-v4` + `MobileNetV3`) Bag Scanner + Single-Club Update (`bag-scanner`)

**What to build:** The `src/bag-scanner` onboarding and club management module supporting both `FULL_BAG_ONBOARDING` and post-hoc `SINGLE_CLUB_UPDATE` (updating a single club without rescanning the bag). Per [ADR-0006](../../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md), all voice TTS is removed: it drives a **100% visual & silent** state machine (`visual_prompt_fr` + `haptic_cue` + 1-tap touch buttons for fallback confirmation) over continuous video using 3 specialized on-device vision models (`YOLOv11n int8` ROI detector with Laplacian sharpness gate $\ge 0.70$, `PaddleOCR-v4 Mobile` for engraved head numbers & longitudinal shaft labels, and `MobileNetV3-Small` specularity classifier for `steel` vs `graphite`), binds the club to its hardware `mount_slot_id` (`1..14`) when the golfer clips the GeoTrick sensor onto the grip, and resolves mechanical constants from `ClubPhysicsCatalog`.

**Blocked by:** 01: Simulation Harness & JSON Schema Draft 2020-12 Contract Validator (`sim-harness`)

**Status:** resolved (amended per ADR-0006 — zero TTS)

- [x] Drives the 100% visual & silent (`visual_prompt_fr` + `haptic_cue`, zero TTS) + continuous video state machine (`WAIT_CLUB_HEAD` $\rightarrow$ `WAIT_SHAFT_LABEL` $\rightarrow$ `WAIT_MOUNT_CLIP` $\rightarrow$ `CLUB_SAVED`) in both `FULL_BAG_ONBOARDING` and `SINGLE_CLUB_UPDATE` modes (`REQ-BAG-001`, `REQ-BAG-007`).
- [x] Executes the 3-stage on-device vision pipeline (`YOLOv11n` ROI + Laplacian sharpness $\ge 0.70$, `PaddleOCR-v4`, `MobileNetV3-Small` `steel` vs `graphite`), triggers visual 1-tap touch confirmation when any attribute confidence is $< 0.85$, binds the BLE `mount_slot_id` (`1..14`), and enriches the resulting `ClubProfile` via `ClubPhysicsCatalog` (`REQ-BAG-002` through `REQ-BAG-006`).

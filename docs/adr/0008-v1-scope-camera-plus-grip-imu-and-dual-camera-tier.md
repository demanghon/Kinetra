# 0008 — V1 Scope (Phone Camera + Grip IMU), Fifth Sensor Tier (Second Camera) & Indicative Ball Flight

Amends [ADR-0006](./0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md) (tier ladder) and [ADR-0003](./0003-single-smartphone-v1-and-16g-impact-signature.md) (dual camera deferred to "v2").

## Decision

1. **Product ladder (5 tiers, in this order):** `TIER_1_SMARTPHONE` (phone camera) → `TIER_2_IMU_GRIP` (+ GeoTrick grip IMU) → `TIER_3A_DOPPLER_1D` → `TIER_3B_FULL_RADAR` (Garmin R10-class) → **`TIER_4_DUAL_CAMERA`** (+ a second synchronized camera, new).
2. **V1 = `TIER_1_SMARTPHONE` + `TIER_2_IMU_GRIP`, Android only, practice only.**
   - Out of V1: on-course GPS mode ([spec 08](../../specs/08-on-course-game-tracker.md)), iOS, radar tiers, second camera.
3. **Ball flight without a radar is shown as "Indicatif".** In Tiers 1–2, ball speed, smash factor, spin and carry are model outputs (assumed smash/launch/spin), never measurements. They stay `TOLERANT_ESTIMATED` in the contracts, carry a realistic envelope (carry ±10–15 %), and the UI shows a distinct **« Indicatif »** badge, weaker than « Estimé ».
4. **Honest V1 metric matrix** ([spec 09 §2](../../specs/09-market-benchmark-and-roadmap.md)): monocular 2D body angles are `TOLERANT_ESTIMATED`, not `PRECISE_MEASURED`. P1–P10 event timing is `PRECISE_MEASURED` only at ≥ 120 fps video or with the IMU clock.

## Context & Trade-offs

- Focus: the user's first useful product is the practice loop "film + clip the sensor + read honest numbers". Course mode multiplies the hardware (14 mounts) and UX scope without improving that loop.
- A second camera is the only path to real 3D body kinematics and club path without a radar; placing it after the radars matches the purchase order the user plans.
- Displaying modeled ball flight as "Indicatif" keeps the motivation of a carry number while respecting `REQ-ARCH-002`: the golfer can never mistake it for a measurement.
- V1 has no reference instrument: the Tier 2 envelopes (V_head ±3–5 %, face ±1.5–3°) remain hypotheses until a comparison session against a launch monitor (`REQ-IMU-013`).

# 0006 — Incremental Sensor Tiers, Explicit Accuracy Modes (`PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`) & Removal of Voice TTS

We supersede the neural Text-To-Speech (`VocalCoachService`, `Sherpa-ONNX`, `Piper`, `Kokoro-82M`) portion of [ADR-0005](./0005-react-native-jsi-skia-and-on-device-edge-ai.md) and adopt a **100% visual, silent UX** while retaining hardware acoustic channels (XIAO `MP34DT05-A` PDM mic and smartphone video audio track) strictly as **silent technical sensors** for impact detection and millisecond synchronization. In parallel, we formalize a **4-tier incremental measurement architecture** where every output metric explicitly declares its sensor source (`MetricProvenance`), its accuracy mode (`PRECISE_MEASURED` vs `TOLERANT_ESTIMATED`), and its realistic physical uncertainty envelope.

## Context & Trade-offs

1. **Why remove Voice TTS while keeping silent acoustic sensing**:
   - Synthesized voice feedback on the range or course was judged insufficient in perceptual quality to be pleasant during practice, and adds unnecessary complexity/bundle size (`~35–85 MB` of ONNX voice weights).
   - Replacing spoken prompts with crisp visual overlays, progress states, large touch fallbacks, and optional subtle haptics/beeps delivers a cleaner, faster user experience.
   - Keeping the onboard `MP34DT05-A` PDM microphone and smartphone video PCM audio strictly as **non-verbal technical signals** preserves robust `ball_strike` vs `dry_swing` discrimination (crucial for ignoring practice swings on the course) and millisecond `Impact Sync Anchor` alignment.

2. **Why explicit `PRECISE_MEASURED` vs `TOLERANT_ESTIMATED` modes across 4 Sensor Tiers**:
   - A single grip-mounted IMU (`LSM6DS3TR-C`) and a single smartphone camera cannot physically measure ball spin or carry distance to radar-grade precision (`±0.5 m`), nor clubface orientation to `±0.4°` without static address alignment error.
   - Instead of pretending all metrics have uniform lab-grade accuracy, Kinetra adopts an incremental hardware ladder:
     - **Tier 1 (Smartphone only)**: Pro 2D/3D video analysis (`P1–P10`), body kinematics, and GPS course distances.
     - **Tier 2 (+ GeoTrick Grip IMU)**: Club Auto-ID (`D0..D3`), practice-swing rejection (`ball_strike` vs `dry_swing`), tempo, swing speed estimation, relative face/shaft trends, and automated on-course game tracking.
     - **Tier 3A (+ Entry-level / DIY 1D Doppler Radar)**: Direct `PRECISE_MEASURED` radial ball speed and clubhead speed (accurate Smash Factor), while launch angles remain vision-fused and spin remains estimated.
     - **Tier 3B (+ Full Multi-Antenna / Hybrid Launch Monitor Radar)**: Direct `PRECISE_MEASURED` 3D launch vector, ball speed, spin, and high-precision carry/dispersion.
   - Every metric in `schemas/` and the UI explicitly surfaces its provenance and mode so the golfer knows whether a number is directly measured or modeled/tolerant.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/mobile/assets/brand/kinetra-lockup-light.svg">
    <img src="apps/mobile/assets/brand/kinetra-lockup.svg" alt="Kinetra" height="64">
  </picture>
</p>

<p align="center"><strong>Pro-grade golf swing analysis without a pro-grade budget.</strong></p>

<p align="center">
  An Android app that films your swing, a DIY sensor taped to the end of your grip, and an honest label on every number:
  measured, or estimated.
</p>

---

## Why Kinetra

- **Getting better on your own.** Most golfers practise alone on a range mat. A coach or a studio session is great, but it is once a month at best. Kinetra is meant to be the feedback you get on every single swing in between.
- **Launch monitors cost too much.** A Trackman-class radar costs thousands of euros. Kinetra starts with the phone you already own, then adds hardware one step at a time, and only where it really improves a measurement.
- **An engineering playground.** A swing lasts about a second, the club head moves at 150 km/h and a phone has one camera. Getting trustworthy numbers out of that takes computer vision, a home-made IMU, rigid-body physics and careful testing, which is exactly what makes it fun.

## How it works

Kinetra measures more as you add sensors, and each tier is optional on top of the previous one:

| Tier | Hardware | What it adds |
| :--- | :--- | :--- |
| 1 | **Smartphone** (camera 60–240 fps, DTL or Face-On) | Body motion, the 10 swing positions P1–P10, 2D marks, tempo |
| 2 | **+ GeoTrick grip sensor** (DIY, off-the-shelf parts) | Ball strike vs practice swing, tempo to the millisecond, club rotation, head speed estimate |
| 3A | **+ 1D Doppler radar** | Ball and head speed, measured |
| 3B | **+ Full radar** | 3D launch, spin and carry, measured |

Every number on screen carries its provenance: **Précis** when it is measured directly, **Tolérant** when it is estimated, together with the uncertainty that comes with it. Kinetra never shows a typical or made-up value in place of a missing measurement.

<p align="center">
  <img src="docs/images/architecture.png" alt="Kinetra target architecture: sensor tiers feeding the phone app, a development-only companion, specs and simulation harness" width="900">
</p>

## Design principles

- **Everything runs on the phone.** No cloud, no account, no subscription, and it works at a range with no signal. The PC companion only exists for development, behind an explicit, opt-in test mode.
- **Visual, never spoken.** Feedback is visual and tactile, with no synthesized voice. Microphones (the phone's and the sensor's) are used silently as technical sensors, to detect the impact and synchronize video and sensor to the millisecond.
- **Measured vs estimated, always shown.** One grip sensor and one camera cannot measure everything; Kinetra says what it measured and what it inferred, and how far it trusts the inference.
- **Raw data first.** Test sessions keep raw sensor counts and original videos, so every algorithm can be replayed later on real swings.

## Screenshots

<p align="center">
  <img src="docs/images/screens/home.jpg" alt="Home screen" width="200">
  <img src="docs/images/screens/studio.jpg" alt="Swing studio with P1–P10 positions and 2D marks" width="200">
  <img src="docs/images/screens/bag.jpg" alt="Bag entered by series" width="200">
  <img src="docs/images/screens/bench.jpg" alt="Bench test screen" width="200">
</p>
<p align="center"><sub>Home · swing studio (P6, lead-side wall, shaft lean, tempo) · bag · bench test</sub></p>

## The GeoTrick sensor

The Tier 2 sensor is a Seeed XIAO nRF52840 Sense (IMU, PDM microphone, flash, Bluetooth LE) with an 85 mAh LiPo and a switch. The first version is literally taped to the end of the grip: four solder joints, no enclosure.

<p align="center">
  <img src="hardware/v1/wiring_diagram_geotrick_v1.png" alt="GeoTrick v1 wiring diagram" width="760">
</p>

- **v1, taped:** wiring and illustrated guide in [`hardware/v1/`](hardware/v1/README.md).
- **v2, printed enclosure** with a keyed mount per club and 4-bit club auto-identification: [`hardware/ASSEMBLY_GUIDE.md`](hardware/ASSEMBLY_GUIDE.md), parametric CAD in `hardware/cad/`.
- **Bench firmware** (1660 Hz hardware FIFO, swing windows in flash, Bluetooth transfer): [`hardware/firmware/geotrick_bench/`](hardware/firmware/geotrick_bench/README.md).

Before the sensor feeds the app, it goes through a **bench test**: series of 10 swings per club and camera setup, with the sensor streaming everything to the phone, a continuous witness video, and two independent detectors (sensor and phone) compared afterwards in a dashboard ([ADR-0011](docs/adr/0011-bench-test-by-series-with-continuous-sensor-stream.md)).

## Status

Kinetra is a personal prototype, tested on a Pixel 9 Pro.

| | Area | State |
| :--- | :--- | :--- |
| ✅ | Practice session: film swings (ball or practice swing), import from the gallery | Working |
| ✅ | Swing studio: P1–P10, 2D marks, tempo | Working |
| ✅ | Coach V1: root cause, priority, drill | Working |
| ✅ | Bag entered by series, verified catalog of over 100 club families (lofts, lengths), camera shortcut for model and shaft | Working |
| ✅ | Test mode: capture bundles, reference launch monitor import (CSV, photo of the screen, manual) | Working, not yet used with real hardware |
| ✅ | Core engines with deterministic simulation fixtures: coach (used by the app), IMU, ball flight RK4, video sync | Working in tests; IMU, ball flight and video sync not yet wired to the app |
| 🟡 | GeoTrick v1 sensor | Being soldered |
| 🟡 | Bench test: series screens done; sensor stream, live detectors, upload and dashboard to do | In progress (tickets 09–19) |
| ⏳ | Sensor tier in the app: Bluetooth, swing reconstruction, head speed, video ↔ sensor sync | Planned (V1) |
| ⏳ | Validation against a reference launch monitor | Planned (V1) |
| ⏳ | On-course GPS mode with Strokes Gained, iOS | After V1 |
| ⏳ | Radar tiers 3A and 3B, second camera | After V1 |

The full roadmap is in [`specs/09`](specs/09-market-benchmark-and-roadmap.md).

## How it's built

Kinetra is developed **spec first**, and most of the code is written by AI agents ([Claude Code](https://claude.com/claude-code)) working from those specs.

- **Normative specs** ([`specs/00`](specs/00-architecture.md) to `10`): every requirement has an ID (`REQ-IMU-016`, `REQ-SYNC-015`…) and is written in EARS form (*When / While / If … the system shall …*).
- **Contracts** in [`schemas/`](schemas/): JSON Schema 2020-12 for every payload that crosses a language or device boundary.
- **Decisions** in [`docs/adr/`](docs/adr/): why a single phone first, why no synthesized voice, why the bag is entered by series, why the bench streams everything…
- **Shared vocabulary** in [`GLOSSARY.md`](GLOSSARY.md).
- **Tickets** in [`specs/tickets/`](specs/tickets/), with dependencies and acceptance criteria; requirements are refined by interviewing the developer before any code.
- **Simulation harness** ([`src/sim-harness/`](src/sim-harness/)): deterministic, offline replay of swing scenarios against the schemas and tolerances; real captures from the bench become golden traces.
- **Agent instructions** in [`AGENTS.md`](AGENTS.md).

## Repository layout

```
apps/mobile/        Android app (Expo / React Native) and the development companion
src/                core engines: imu-engine, ballistic-core (Rust), video-sync, coach-engine,
                    bag-scanner, client-app, sim-harness (TypeScript)
hardware/           GeoTrick sensor: v1 taped, v2 enclosure, CAD, firmware
specs/              normative specs and tickets
schemas/            JSON Schema contracts
docs/adr/           architecture decision records
fixtures/           simulation scenarios and reference data
tools/              bench analysis scripts, OCR replay bench
```

## License

© Kinetra. All rights reserved. Built by [@demanghon](https://github.com/demanghon).

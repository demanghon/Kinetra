# Kinetra — Agent Instructions, SDD Governance & Skills Catalog

Kinetra is a 100% on-device, visually driven (zero TTS) golf performance platform combining incremental multi-tier measurement (`Smartphone` → `+ GeoTrick BLE IMU` → `+ 1D Doppler Radar` → `+ Full Radar`) with explicit `PRECISE_MEASURED` vs `TOLERANT_ESTIMATED` provenance (`MetricProvenance`), pro-grade swing video analysis (`P1–P10`), a root-cause AI progression coach & practice analytics, GPS on-course game tracking (`Strokes Gained`), B-Rep parametric CAD (`build123d`), and a deterministic CI/CD Simulation Harness.

## Spec-Driven Development (SDD) Rules

1. **Zero Application Code Before Spec Sign-Off**: Do not write implementation code in `src/` until the normative specifications in `specs/` (`00` through `09`) and formal data contracts in `schemas/` are validated.
2. **Normative Requirement Traceability (EARS)**: Every functional or physical requirement in `specs/*.md` carries a unique identifier (`REQ-<DOMAIN>-<NNN>`) written in EARS syntax (*When / While / If … the system shall …*) and links to its JSON Schema contract in `schemas/` and deterministic verification in `fixtures/simulation/`.
3. **Single Source of Truth for Contracts**: All cross-language payloads (Rust `imu-engine` & `ballistic-core`, TypeScript `video-sync`, `bag-scanner`, `coach-engine`, `course-tracker`, `client-app`, `sim-harness`) are governed by JSON Schema Draft 2020-12 files in `schemas/*.schema.json`.
4. **No Voice TTS**: Per `ADR-0006`, all user-facing UX is strictly visual/tactile (zero synthesized TTS). Hardware acoustic channels (XIAO `MP34DT05-A` PDM mic and smartphone video PCM audio) are used exclusively as silent technical sensors for impact detection and millisecond sync.
5. **Skill Registry Maintenance**: Whenever a new agent skill is adopted or becomes necessary for Kinetra, update the **Active Skills Catalog** below in `AGENTS.md` in the same change.
6. **Tailscale Mobile Prototype Link**: Whenever starting `apps/mobile/emulator-server.ts` or sharing URLs to test the mobile prototype (`apps/mobile/emulator-ui.html`), always inspect `tailscale serve status` and provide the active Tailscale HTTPS URL (with relevant query links) so the user can open and test it directly on their smartphone.
7. **Live Expo Go & Companion Connection Check**: After every change to `apps/mobile/`, always verify that BOTH Expo Metro (`http://100.86.88.43:8081/status` + live Android manifest & bundle HTTP 200) AND `emulator-server.ts` (`http://127.0.0.1:4173/api/real-ai-analysis` HTTP 200) are running persistently (`nohup setsid`) before replying to the user. Run an independent QA subagent to verify visual alignment against `apps/mobile/emulator-ui.html` and catch regressions on every substantial mobile UI change.

## Agent skills

### Active Skills Catalog

Use the following installed skills according to the task domain (keep this table updated whenever a new skill is needed):

| Domain | Pack / Plugin | Skills to use | When to activate in Kinetra |
| :--- | :--- | :--- | :--- |
| **Engineering & SDD** | `mattpocock-skills` | `tdd`, `code-review`, `codebase-design`, `domain-modeling`, `diagnosing-bugs`, `research`, `prototype`, `grilling` / `grill-me`, `pr` | Feature implementation (test-first), PR/branch review against specs, `GLOSSARY.md` & ADR updates (`docs/adr/`), debugging firmware/physics/sync, stress-testing design decisions with relentless grilling. |
| **Technical Illustration & Mechanism Viz** | `anatomy` (`wheresryan22/anatomy`) | `anatomy` | Creating crafted interactive isometric SVG figures/mechanisms explaining algorithms, architectures, physics/hardware assemblies, or physical technical metaphors. |
| **UI/UX & Ergonomics (Mobile & Web)** | `ui-ux-pro-max-skill` | `ui-ux-pro-max`, `design-system`, `ui-styling` | Designing or refining screens, telemetry charts, `Précis`/`Tolérant` badges, color/typography tokens, dark mode, accessibility, and responsive layouts. |
| **Frontend & Web Verification** | `anthropics-skills` | `frontend-design`, `webapp-testing` | Distinctive UI direction and automated Playwright verification of the web emulator (`apps/mobile/emulator-ui.html`) or web views. |
| **Mobile App (Expo / React Native)** | `expo-skills` | `expo-overview` *(entry point)*, `expo-design-system`, `expo-native-ui`, `expo-ui`, `expo-router`, `expo-animation`, `expo-data-fetching`, `expo-dev-client`, `eas-app-stores` | Any work in `apps/mobile/` or `src/client-app/`: load `expo-overview` first, then route to native UI, navigation, Reanimated/Skia 120Hz motion, dev builds, and store releases. |

### Issue tracker

Specs live in `specs/` (`00` through `09`) and implementation tickets live as local markdown files in `specs/tickets/` (and `.scratch/<feature-slug>/` for feature work). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role triage vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` at the repo root and ADRs in `docs/adr/`). See `docs/agents/domain.md`.

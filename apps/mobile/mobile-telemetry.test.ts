import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INITIAL_SHOT_TELEMETRY,
  KINETRA_BAG_14_CLUBS,
  buildTrajectoryCurve,
} from "./src/data/telemetryPresets.ts";
import { generateLiveBleShot } from "./emulator-server.ts";
import { colors, getToneColors } from "./src/theme/index.ts";

describe("Kinetra Mobile Telemetry & Design System (apps/mobile)", () => {
  it("provides 14 Auto-ID club slots (0001..1110) and user real swing presets", () => {
    assert.equal(KINETRA_BAG_14_CLUBS.length, 14);
    assert.equal(KINETRA_BAG_14_CLUBS[0].gpioBits, "0001");
    assert.equal(KINETRA_BAG_14_CLUBS[6].code, "7i");
    assert.equal(KINETRA_BAG_14_CLUBS[13].gpioBits, "1110");

    assert.ok(INITIAL_SHOT_TELEMETRY.length >= 4);
    const userIron7 = INITIAL_SHOT_TELEMETRY[0];
    assert.equal(userIron7.carryDistanceM, 113.4);
    assert.equal(userIron7.smashFactor, 1.26);
    assert.equal(userIron7.backspinRpm, 7640);
  });

  it("generates live 3D ballistic trajectory curves and simulated BLE shots", () => {
    const curve = buildTrajectoryCurve(150, 28, -2.5, 5.4);
    assert.equal(curve.length, 41);
    assert.equal(curve[0].x_m, 0);
    assert.equal(curve[40].x_m, 150);

    const simulated = generateLiveBleShot(7);
    assert.equal(simulated.clubSlotId, 7);
    assert.ok(simulated.carryDistanceM > 100);
    assert.ok(simulated.smashFactor >= 1.2 && simulated.smashFactor <= 1.5);
    assert.equal(simulated.trajectory.length, 41);
  });

  it("exposes high-contrast telemetry design tokens (Daylight Cobalt & Stealth Titanium)", () => {
    assert.equal(colors.carbonBg, "#111318");
    assert.equal(getToneColors("optimal", "light").fg, "#1D4ED8");
    assert.equal(getToneColors("caution", "light").fg, "#C2410C");
    assert.equal(getToneColors("alert", "light").fg, "#DC2626");
    assert.equal(getToneColors("optimal", "dark").fg, "#2563EB");
    assert.equal(getToneColors("alert", "dark").fg, "#EF4444");
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compensateAngleForRoll,
  compensateNormalizedPoint,
  compensateVerticalCmForPitch,
  evaluateTripodAlignment,
} from "./tripod-calibration.ts";

describe("Tripod Calibration & Geometric Tilt Compensation", () => {
  it("classifies strictly level tripod (<=2.5° roll & <=4° pitch) as level and ready", () => {
    const res = evaluateTripodAlignment(1.2, -2.5, true);
    assert.equal(res.status, "level");
    assert.equal(res.isReady, true);
    assert.equal(res.needsCompensation, false);
    assert.equal(res.badgeText, "✓ DE NIVEAU");
  });

  it("classifies mild tilt (<=5° roll & <=10° pitch) as auto_corrected and ready (no orange friction)", () => {
    const res = evaluateTripodAlignment(-4.6, 8.2, true);
    assert.equal(res.status, "auto_corrected");
    assert.equal(res.isReady, true);
    assert.equal(res.needsCompensation, true);
    assert.equal(res.badgeText, "✓ PRÊT · CORRIGÉ");
  });

  it("blocks when roll > 5° or pitch > 10°", () => {
    const rollTooHigh = evaluateTripodAlignment(5.4, 1.0, true);
    assert.equal(rollTooHigh.status, "tilted");
    assert.equal(rollTooHigh.isReady, false);
    assert.equal(rollTooHigh.badgeText, "↺ +5.4° · +1°");

    const pitchTooHigh = evaluateTripodAlignment(1.0, -11.5, true);
    assert.equal(pitchTooHigh.status, "tilted");
    assert.equal(pitchTooHigh.isReady, false);
    assert.equal(pitchTooHigh.badgeText, "↺ +1° · -11.5°");
  });

  it("falls back to ready when no accelerometer sensor is available (web)", () => {
    const res = evaluateTripodAlignment(15, 25, false);
    assert.equal(res.status, "level");
    assert.equal(res.isReady, true);
  });

  it("applies exact inverse roll rotation and pitch foreshortening compensation", () => {
    // Rotating a point above center (0.5, 0.2) by +5° camera roll moves it right;
    // compensating by rollDeg=+5 should rotate it back cleanly to the left (-5°).
    const rad5 = (5 * Math.PI) / 180;
    const tiltedX = 0.5 + 0.3 * Math.sin(rad5);
    const tiltedY = 0.5 - 0.3 * Math.cos(rad5);
    const restored = compensateNormalizedPoint(tiltedX, tiltedY, 5, 0);
    assert.ok(Math.abs(restored.x - 0.5) < 1e-4, `expected x≈0.5, got ${restored.x}`);
    assert.ok(Math.abs(restored.y - 0.2) < 1e-4, `expected y≈0.2, got ${restored.y}`);

    assert.equal(compensateAngleForRoll(42.5, 4.5), 38.0);
    // 10° pitch cos(10°) ≈ 0.9848 -> 2.0 / 0.9848 ≈ 2.03 cm
    const compCm = compensateVerticalCmForPitch(2.0, 10);
    assert.ok(compCm > 2.02 && compCm < 2.04, `expected ~2.03, got ${compCm}`);
  });
});

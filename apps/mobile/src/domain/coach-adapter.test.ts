import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { INITIAL_SHOT_TELEMETRY } from "../data/telemetryPresets.ts";
import {
  ALL_DETAIL_METRIC_IDS,
  formatDetailMetric,
  type MobileShot,
} from "./metric-catalog.ts";
import {
  buildGuardedCoachV2Text,
  runRealSessionCoachV1,
  runRealShotCoachV1,
} from "./coach-adapter.ts";

function makeTestShot(overrides: Partial<MobileShot> = {}): MobileShot {
  return {
    ...INITIAL_SHOT_TELEMETRY[0],
    cameraAngle: "face_on",
    cameraPlacement: "front",
    favorite: false,
    isDrySwing: false,
    telemetryMode: "imu_live",
    earlyExtensionCm: 1.8,
    pelvicShiftCm: 4.5,
    hipToLeadWallCm: -2.2,
    spineP1Deg: 38,
    spineP7Deg: 36,
    headStabilityCm: 1.3,
    shaftLeanDeg: 2,
    lagAngleDeg: 94,
    leadArmExtP8Deg: 150.3,
    feelNote: "",
    ...overrides,
  };
}

describe("Kinetra Mobile Domain Adapters (Option B)", () => {
  it("formats all 24 detail metrics cleanly with accurate sensor provenance", () => {
    assert.equal(ALL_DETAIL_METRIC_IDS.length, 24);
    const shot = makeTestShot();

    const carryCell = formatDetailMetric(shot, "ballSpeed", {
      hasImu: false,
      hasRadar: false,
      ballType: "range_ball",
    });
    assert.equal(carryCell.mode, "unavailable");

    const radarCell = formatDetailMetric(shot, "ballSpeed", {
      hasImu: true,
      hasRadar: true,
      ballType: "tour_ball",
    });
    assert.equal(radarCell.mode, "precise");

    const bioCell = formatDetailMetric(shot, "biomechPrimary", {
      hasImu: false,
      hasRadar: false,
      ballType: "range_ball",
    });
    assert.equal(bioCell.mode, "precise");

    // Smartphone-only imported video MUST hide ball/club/IMU metrics even if IMU toggle is on
    const videoOnlyShot = makeTestShot({ telemetryMode: "video_only" });
    const voSpeed = formatDetailMetric(videoOnlyShot, "ballSpeed", {
      hasImu: true,
      hasRadar: true,
      ballType: "tour_ball",
    });
    assert.equal(voSpeed.mode, "unavailable");
    const voBio = formatDetailMetric(videoOnlyShot, "biomechPrimary", {
      hasImu: false,
      hasRadar: false,
      ballType: "tour_ball",
    });
    assert.equal(voBio.mode, "precise");
  });

  it("runs real src/coach-engine V1 diagnosis and short-circuits V2 when no fault exists", () => {
    const scoopingShot = makeTestShot();
    const diag = runRealShotCoachV1(scoopingShot, { imu: false, radar: false });
    assert.equal(diag.primary_focus?.fault_code, "FAULT_INSUFFICIENT_PELVIC_SHIFT");

    const v2Fault = buildGuardedCoachV2Text(diag, scoopingShot);
    assert.equal(v2Fault.shortCircuited, false);
    assert.ok(v2Fault.summary.includes("Transfert de bassin"));

    const cleanDtl = makeTestShot({
      cameraAngle: "dtl",
      earlyExtensionCm: 1.5,
      spineP1Deg: 38,
      spineP7Deg: 37,
      tempoRatio: 3.0,
      shaftLeanDeg: -4,
      leadArmExtP8Deg: 170,
    });
    const cleanDiag = runRealShotCoachV1(cleanDtl, { imu: false, radar: false });
    assert.equal(cleanDiag.primary_focus, null);

    const v2Clean = buildGuardedCoachV2Text(cleanDiag, cleanDtl);
    assert.equal(v2Clean.shortCircuited, true);
  });

  it("aggregates session summary excluding dry swings", () => {
    const realShots = [makeTestShot({ id: "r1" }), makeTestShot({ id: "r2" })];
    const drySwings = [makeTestShot({ id: "d1", isDrySwing: true })];
    const report = runRealSessionCoachV1("s-test", realShots, drySwings, {
      imu: true,
      radar: false,
    });
    assert.equal(report.practice_session_summary?.total_ball_strikes, 2);
    assert.equal(report.practice_session_summary?.ignored_dry_swings, 1);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzePracticeSession,
  diagnoseSingleShot,
  type CoachShotInput,
} from "./index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

describe("coach-engine (REQ-COACH-001..006)", () => {
  it("diagnoses insufficient pelvic shift as root cause on Face-On impact with scooping (REQ-COACH-001)", () => {
    const shot: CoachShotInput = {
      shot_id: "i7-fo-real",
      club_id: "slot-7",
      club_label: "Fer 7",
      camera_angle: "face_on",
      tempo_ratio: 3.0,
      pelvic_shift_cm: 2.1,
      hip_to_lead_wall_cm: -3.2,
      shaft_lean_deg: 2.0,
      smash_factor: 1.26,
      backspin_rpm: 7640,
      carry_m: 113.4,
      strike_location: "center",
    };

    const report = diagnoseSingleShot(shot, "TIER_2_IMU_GRIP");
    assert.equal(report.report_type, "SINGLE_SWING_DIAGNOSIS");
    assert.ok(report.primary_focus);
    assert.equal(report.primary_focus.fault_code, "FAULT_INSUFFICIENT_PELVIC_SHIFT");
    assert.equal(report.primary_focus.provenance.accuracy_mode, "PRECISE_MEASURED");
    // Max 2 focuses strictly enforced (REQ-COACH-002)
    assert.ok(report.secondary_focus === null || report.secondary_focus.fault_code === "FAULT_EARLY_RELEASE_CASTING");
  });

  it("does NOT raise an off-center strike alert on a single TOLERANT_ESTIMATED shot (REQ-COACH-003)", () => {
    const singleToeShot: CoachShotInput = {
      shot_id: "single-toe",
      club_id: "slot-7",
      club_label: "Fer 7",
      camera_angle: "dtl",
      tempo_ratio: 3.0,
      early_extension_cm: 1.8,
      strike_location: "toe",
    };

    const report = diagnoseSingleShot(singleToeShot, "TIER_2_IMU_GRIP");
    assert.equal(report.primary_focus, null);
  });

  it("aggregates a 6-shot session excluding dry swings, detects fatigue drift, and caps focuses at 2 (REQ-COACH-002..004)", () => {
    const swings: CoachShotInput[] = [
      { shot_id: "dry-1", club_id: "slot-7", club_label: "Fer 7", camera_angle: "dtl", is_dry_swing: true, tempo_ratio: 2.1 },
      { shot_id: "s1", club_id: "slot-7", club_label: "Fer 7", camera_angle: "dtl", tempo_ratio: 3.0, early_extension_cm: 2.0, carry_m: 148, lateral_m: -1.2, strike_location: "center" },
      { shot_id: "s2", club_id: "slot-7", club_label: "Fer 7", camera_angle: "dtl", tempo_ratio: 3.1, early_extension_cm: 2.4, carry_m: 146, lateral_m: -0.8, strike_location: "center" },
      { shot_id: "s3", club_id: "slot-7", club_label: "Fer 7", camera_angle: "dtl", tempo_ratio: 2.9, early_extension_cm: 3.6, carry_m: 142, lateral_m: 2.1, strike_location: "center" },
      { shot_id: "s4", club_id: "slot-7", club_label: "Fer 7", camera_angle: "dtl", tempo_ratio: 3.0, early_extension_cm: 4.1, carry_m: 139, lateral_m: 3.2, strike_location: "toe" },
      { shot_id: "s5", club_id: "slot-7", club_label: "Fer 7", camera_angle: "dtl", tempo_ratio: 2.8, early_extension_cm: 4.5, carry_m: 135, lateral_m: 4.4, strike_location: "toe" },
      { shot_id: "s6", club_id: "slot-7", club_label: "Fer 7", camera_angle: "dtl", tempo_ratio: 2.9, early_extension_cm: 4.8, carry_m: 133, lateral_m: 5.1, strike_location: "heel" },
    ];

    const report = analyzePracticeSession("sess-01", swings, "TIER_2_IMU_GRIP");
    assert.equal(report.report_type, "PRACTICE_SESSION_REPORT");
    assert.ok(report.practice_session_summary);
    assert.equal(report.practice_session_summary.total_ball_strikes, 6);
    assert.equal(report.practice_session_summary.ignored_dry_swings, 1);
    assert.equal(report.practice_session_summary.fatigue_drift.detected, true);
    assert.equal(report.practice_session_summary.fatigue_drift.early_bucket_center_pct, 100);
    assert.equal(report.practice_session_summary.fatigue_drift.late_bucket_center_pct, 0);
    assert.ok(report.primary_focus);
    assert.equal(report.primary_focus.fault_code, "FAULT_EARLY_EXTENSION");
    assert.ok(report.secondary_focus);
    assert.equal(report.secondary_focus.fault_code, "FAULT_STRIKE_DISPERSION_OFFCENTER");
  });

  it("matches required fields of schemas/coach-analytics.schema.json", () => {
    const schema = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "schemas/coach-analytics.schema.json"), "utf8")
    );
    const report = diagnoseSingleShot(
      {
        shot_id: "schema-check",
        club_id: "slot-7",
        club_label: "Fer 7",
        camera_angle: "dtl",
        tempo_ratio: 3.0,
        early_extension_cm: 4.2,
      },
      "TIER_1_SMARTPHONE"
    );
    for (const reqKey of schema.required as string[]) {
      assert.ok(reqKey in report, `Missing required schema key: ${reqKey}`);
    }
    if (report.primary_focus) {
      for (const fKey of schema.properties.primary_focus.required as string[]) {
        assert.ok(fKey in report.primary_focus, `Missing focus key: ${fKey}`);
      }
    }
  });
});

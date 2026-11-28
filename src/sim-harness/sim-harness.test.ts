import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { SchemaRegistry, evaluateScenarioTolerances, runSimulationSuite } from "./index.ts";

const ROOT_DIR = path.resolve(import.meta.dirname, "../..");
const SCHEMAS_DIR = path.join(ROOT_DIR, "schemas");
const FIXTURES_DIR = path.join(ROOT_DIR, "fixtures", "simulation");

describe("Seam 1 — JSON Schema Draft 2020-12 Contract Validator (REQ-ARCH-003, REQ-SIM-002, REQ-API-001)", () => {
  it("loads all 11 canonical schemas and validates a compliant SimulationFixture manifest with cross-schema $ref resolution", () => {
    const registry = SchemaRegistry.fromDirectory(SCHEMAS_DIR);
    assert.equal(registry.count(), 11);

    const manifest01 = JSON.parse(
      fs.readFileSync(
        path.join(FIXTURES_DIR, "01-driver-graphite-regular-tour-ball", "manifest.json"),
        "utf-8"
      )
    );
    const result = registry.validate(
      "https://kinetra.golf/schemas/simulation-fixture.schema.json",
      manifest01
    );
    assert.equal(result.valid, true, `Expected valid manifest, got: ${JSON.stringify(result.errors)}`);
  });

  it("validates the 4 new v2 schemas: metric-provenance, radar-telemetry (Tier 3A/3B), coach-analytics, and course-round", () => {
    const registry = SchemaRegistry.fromDirectory(SCHEMAS_DIR);

    const radarDoppler3A = {
      capture_id: "cap-doppler-01",
      radar_tier: "DOPPLER_1D_RADAR",
      device_model: "DIY-CDM324-24GHz",
      radial_ball_speed_mps: 43.2,
      clubhead_speed_mps: 34.3,
      measured_vertical_launch_deg: null,
      measured_horizontal_launch_deg: null,
      spin_measured: false,
      measured_backspin_rpm: null,
      measured_sidespin_rpm: null,
      signal_snr_db: 28.5,
      provenance: {
        source: "DOPPLER_1D_RADAR",
        accuracy_mode: "PRECISE_MEASURED",
        uncertainty_label: "±1-2%",
        confidence: 0.94,
      },
    };
    const radarRes = registry.validate(
      "https://kinetra.golf/schemas/radar-telemetry.schema.json",
      radarDoppler3A
    );
    assert.equal(radarRes.valid, true, JSON.stringify(radarRes.errors));

    const coachReport = {
      report_id: "coach-2026-11-27-01",
      generated_at_iso: "2026-11-27T19:00:00Z",
      report_type: "PRACTICE_SESSION_REPORT",
      active_sensor_tier: "TIER_2_IMU_GRIP",
      primary_focus: {
        fault_code: "FAULT_INSUFFICIENT_PELVIC_SHIFT",
        title_fr: "Transfert du bassin insuffisant à l'impact",
        root_cause_explanation_fr: "Le poids reste sur la jambe arrière à P7, provoquant un scooping compensatoire.",
        observed_symptoms_fr: ["Smash Factor bas (1.26)", "Backspin élevé au Fer 7"],
        key_phases: ["P5", "P7"],
        recommended_drill_fr: "Step-Through Drill (15 balles au Fer 7)",
        measurable_success_target_fr: "Hanche avant devant la ligne cheville à P7 sur >= 70% des coups",
        priority_score: 88.5,
        provenance: {
          source: "SMARTPHONE_VISION",
          accuracy_mode: "PRECISE_MEASURED",
          uncertainty_label: "±1.5 cm",
          confidence: 0.91,
        },
      },
      secondary_focus: null,
      practice_session_summary: {
        session_id: "prac-01",
        total_ball_strikes: 30,
        ignored_dry_swings: 8,
        per_club_stats: [
          {
            club_id: "iron-7-t100",
            club_label: "7I",
            shots_count: 30,
            center_strike_rate_pct: 63.3,
            mean_tempo_ratio: 2.9,
            tempo_std_dev: 0.18,
            mean_carry_m: 118.4,
            lateral_dispersion_std_m: 6.2,
            carry_provenance: {
              source: "HYBRID_FUSION",
              accuracy_mode: "TOLERANT_ESTIMATED",
              uncertainty_label: "±8-12%",
              confidence: 0.72,
            },
          },
        ],
        biggest_blocker_fr: "Fer 7 : scooping lié au manque de transfert bassin",
        fatigue_drift: {
          detected: true,
          early_bucket_center_pct: 70.0,
          late_bucket_center_pct: 50.0,
          summary_fr: "Baisse de centrage de 20 pts sur le dernier tiers du seau.",
        },
      },
      progression_trends: [
        {
          fault_code: "FAULT_INSUFFICIENT_PELVIC_SHIFT",
          status: "IMPROVING",
          sessions_analyzed: 3,
          delta_summary_fr: "+3.5 cm de transfert bassin moyen vers la cible à P7.",
        },
      ],
    };
    const coachRes = registry.validate(
      "https://kinetra.golf/schemas/coach-analytics.schema.json",
      coachReport
    );
    assert.equal(coachRes.valid, true, JSON.stringify(coachRes.errors));

    const courseRound = {
      round_id: "round-01",
      course_name: "Golf National — Aigle",
      played_at_iso: "2026-11-27T09:00:00Z",
      holes_count: 9,
      active_sensor_tier: "TIER_2_IMU_GRIP",
      benchmark_handicap: "HCP_10",
      total_strokes: 41,
      score_to_par: 5,
      ignored_practice_swings_count: 14,
      stats_summary: {
        fir_hit: 5,
        fir_opportunities: 7,
        gir_hit: 4,
        gir_opportunities: 9,
        total_putts: 17,
        scrambling_saved: 2,
        scrambling_opportunities: 5,
        penalties: 1,
      },
      strokes_gained: {
        sg_off_the_tee: 0.4,
        sg_approach: -1.8,
        sg_around_the_green: 0.2,
        sg_putting: -0.3,
        sg_total: -1.5,
      },
      holes: [
        {
          hole_number: 1,
          par: 4,
          strokes: 4,
          putts: 2,
          fir: true,
          gir: true,
          shots: [
            {
              shot_number: 1,
              club_id: "driver-1w",
              mount_slot_id: 1,
              detection_mode: "IMU_AUTO_16G_PDM",
              start_gps: { lat: 48.7541, lon: 2.0752, horizontal_accuracy_m: 3.2 },
              end_gps: { lat: 48.7559, lon: 2.0761, horizontal_accuracy_m: 3.5 },
              played_distance_m: 211.4,
              distance_provenance: {
                source: "GPS_COURSE",
                accuracy_mode: "PRECISE_MEASURED",
                uncertainty_label: "±3-5 m",
                confidence: 0.95,
              },
              start_lie: "TEE",
              end_lie: "FAIRWAY",
              penalty_strokes: 0,
              shot_strokes_gained: 0.25,
            },
          ],
        },
      ],
    };
    const courseRes = registry.validate(
      "https://kinetra.golf/schemas/course-round.schema.json",
      courseRound
    );
    assert.equal(courseRes.valid, true, JSON.stringify(courseRes.errors));
  });

  it("rejects a ClubProfile whose 4-bit GPIO mount code is '1111' (reserved for UNMOUNTED state) or has undeclared properties", () => {
    const registry = SchemaRegistry.fromDirectory(SCHEMAS_DIR);
    const manifest01 = JSON.parse(
      fs.readFileSync(
        path.join(FIXTURES_DIR, "01-driver-graphite-regular-tour-ball", "manifest.json"),
        "utf-8"
      )
    );
    const invalidClub = structuredClone(manifest01.club_profile);
    invalidClub.butt_cap_mount.gpio_binary_code_d3_d0 = "1111";
    invalidClub.unexpected_field = true;

    const result = registry.validate(
      "https://kinetra.golf/schemas/club-profile.schema.json",
      invalidClub
    );
    assert.equal(result.valid, false);
    assert.equal(result.errorCode, "ERR_SCHEMA_VALIDATION_FAILED");
    assert.ok(result.errors.some((e: { path: string }) => e.path.includes("gpio_binary_code_d3_d0")));
    assert.ok(result.errors.some((e: { path: string }) => e.path.includes("unexpected_field")));
  });

  it("rejects an ImuTelemetry payload when an accelerometer sample exceeds the ±16g hardware ceiling or has an invalid charging_state", () => {
    const registry = SchemaRegistry.fromDirectory(SCHEMAS_DIR);
    const imu01 = JSON.parse(
      fs.readFileSync(
        path.join(FIXTURES_DIR, "01-driver-graphite-regular-tour-ball", "imu_burst_1000hz.json"),
        "utf-8"
      )
    );
    const invalidImu = structuredClone(imu01);
    invalidImu.raw_burst_1000hz.samples[0].accel_g_xyz[0] = 18.5;
    invalidImu.power_telemetry.charging_state = "OVERCURRENT_100MA";

    const result = registry.validate(
      "https://kinetra.golf/schemas/imu-telemetry.schema.json",
      invalidImu
    );
    assert.equal(result.valid, false);
    assert.equal(result.errorCode, "ERR_SCHEMA_VALIDATION_FAILED");
    assert.ok(result.errors.some((e: { path: string }) => e.path.includes("accel_g_xyz")));
    assert.ok(result.errors.some((e: { path: string }) => e.path.includes("charging_state")));
  });

  it("validates auto camera angle detection (REQ-SYNC-009) and session journal notes & ground truth (REQ-COACH-007)", () => {
    const registry = SchemaRegistry.fromDirectory(SCHEMAS_DIR);

    const videoWithAutoAngle = {
      session_id: "sess-auto-angle-01",
      topology_version: "v1_single_smartphone",
      primary_camera_role: "dtl",
      camera_angle_detection: {
        mode: "auto",
        detected_role: "dtl",
        torso_azimuth_deg: 82.0,
        confidence: 0.94,
        oblique_warning_triggered: false,
      },
      spatial_calibration_frame: {
        virtual_spirit_level_roll_deg: 0.2,
        virtual_spirit_level_pitch_deg: -0.8,
        camera_to_ball_distance_m: 2.6,
        camera_height_m: 1.0,
        ground_target_line_locked: true,
        calibration_valid: true,
      },
      camera_streams: [
        { stream_id: "cam-01", role: "dtl", fps: 120, shutter_speed_inv_s: 2000, resolution: "1920x1080" },
      ],
      impact_sync_anchor: {
        sync_method: "ACOUSTIC_SHOCK_AND_16G_CLIPPING",
        imu_impact_timestamp_ms: 1500.0,
        audio_peak_raw_timestamp_ms: 1531.5,
        acoustic_tof_correction_ms: 7.5,
        aligned_sync_offset_ms: 24.0,
        sync_uncertainty_ms: 1.2,
      },
      pose_kinematics_summary: {
        shoulder_turn_top_deg: 90.0,
        hip_turn_top_deg: 42.0,
        x_factor_top_deg: 48.0,
        pelvis_lateral_sway_cm: 2.8,
        swing_plane_angle_deg: 58.0,
      },
    };
    const vRes = registry.validate(
      "https://kinetra.golf/schemas/video-sync-session.schema.json",
      videoWithAutoAngle
    );
    assert.equal(vRes.valid, true, JSON.stringify(vRes.errors));

    const coachWithJournal = {
      report_id: "coach-journal-01",
      generated_at_iso: "2026-11-28T14:45:00Z",
      report_type: "PRACTICE_SESSION_REPORT",
      active_sensor_tier: "TIER_2_IMU_GRIP",
      primary_focus: null,
      secondary_focus: null,
      progression_trends: [],
      session_journal: {
        session_id: "sess-2026-11-28-01",
        session_title_fr: "Practice Extérieur — Test Embase v2",
        location_label: "Practice Extérieur",
        hardware_version_tag: "XIAO FW v0.3 · Embase PETG-CF v2",
        pinned_reference: true,
        updated_at_iso: "2026-11-28T14:45:00Z",
        quick_tags: ["#Test-Embase-v2", "#Bon-Ressenti"],
        freeform_note_fr: "L'embase n'a pas bougé sur le Driver.",
        shot_annotations: [
          {
            shot_id: "shot-01",
            ground_truth_strike: "center",
            ground_truth_flight: "draw",
            miss_type: "clean",
            laser_carry_m: 148.0,
            pinned_reference: true,
            proto_flag: false,
            shot_note_fr: "Meilleur contact du seau",
          },
        ],
      },
    };
    const cRes = registry.validate(
      "https://kinetra.golf/schemas/coach-analytics.schema.json",
      coachWithJournal
    );
    assert.equal(cRes.valid, true, JSON.stringify(cRes.errors));
  });
});

describe("Seam 2 — Numerical Tolerance Evaluator (REQ-SIM-003)", () => {
  it("passes when computed metrics stay within scenario expected_tolerances and fails with exact diffs when carry or face angle drifts", () => {
    const scenarioDir = path.join(FIXTURES_DIR, "01-driver-graphite-regular-tour-ball");
    const manifest = JSON.parse(fs.readFileSync(path.join(scenarioDir, "manifest.json"), "utf-8"));
    const imu = JSON.parse(fs.readFileSync(path.join(scenarioDir, "imu_burst_1000hz.json"), "utf-8"));
    const sync = JSON.parse(fs.readFileSync(path.join(scenarioDir, "sync_audio_video.json"), "utf-8"));
    const expected = JSON.parse(fs.readFileSync(path.join(scenarioDir, "expected_outcomes.json"), "utf-8"));

    const passingReport = evaluateScenarioTolerances({
      manifest,
      referenceImu: imu,
      actualImu: imu,
      referenceSync: sync,
      actualSync: sync,
      expectedBallistics: expected,
      actualBallistics: expected,
    });
    assert.equal(passingReport.passed, true);
    assert.equal(passingReport.failures.length, 0);

    const driftedImu = structuredClone(imu);
    driftedImu.compensated_clubhead_at_impact.compensated_face_angle_deg += 0.75; // exceeds ±0.30°
    driftedImu.impact_clipping_signature.strike_zone = "toe"; // expected "center"

    const driftedBallistics = structuredClone(expected);
    driftedBallistics.flight_summary.carry_distance_m += 1.4; // exceeds ±0.50 m

    const failingReport = evaluateScenarioTolerances({
      manifest,
      referenceImu: imu,
      actualImu: driftedImu,
      referenceSync: sync,
      actualSync: sync,
      expectedBallistics: expected,
      actualBallistics: driftedBallistics,
    });
    assert.equal(failingReport.passed, false);
    assert.ok(failingReport.failures.some((f: { metric: string }) => f.metric === "compensated_face_angle_deg"));
    assert.ok(failingReport.failures.some((f: { metric: string }) => f.metric === "strike_zone"));
    assert.ok(failingReport.failures.some((f: { metric: string }) => f.metric === "carry_distance_m"));
  });
});

describe("Seam 3 — End-to-End Offline Simulation Suite Runner (REQ-SIM-001, REQ-SIM-002, REQ-SIM-003)", () => {
  it("executes all 4 normative scenarios in fixtures/simulation/ offline with 100% schema and tolerance pass", () => {
    const suiteReport = runSimulationSuite({
      schemasDir: SCHEMAS_DIR,
      fixturesDir: FIXTURES_DIR,
    });
    assert.equal(suiteReport.passed, true);
    assert.equal(suiteReport.scenarios.length, 4);
    for (const scenario of suiteReport.scenarios) {
      assert.equal(scenario.schemaValid, true, `Scenario ${scenario.scenarioId} failed schema validation`);
      assert.equal(scenario.tolerancesPassed, true, `Scenario ${scenario.scenarioId} failed tolerances`);
    }
  });
});


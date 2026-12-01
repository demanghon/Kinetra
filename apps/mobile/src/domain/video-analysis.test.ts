import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_SHOT_TELEMETRY } from "../data/telemetryPresets.ts";
import { DEFAULT_GOLFER_PROFILE } from "./club-catalog.ts";
import type { MobileShot, RealMediaPipeVideoData } from "./metric-catalog.ts";
import { buildAnalysisQuery, buildVideoShot, hasMetricScale } from "./video-analysis.ts";

const club = { slotId: 7, name: "Fer 7", lengthIn: 37.25, lieDeg: 62.5, shaftModel: "KBS Tour S" };
const base = { ...INITIAL_SHOT_TELEMETRY[0] } as unknown as MobileShot;

test("analysis query carries height + handedness only for a configured profile, and the bag club geometry", () => {
  const unconfigured = new URLSearchParams(buildAnalysisQuery({ profile: DEFAULT_GOLFER_PROFILE, club }));
  assert.equal(unconfigured.get("height_cm"), null);
  assert.equal(unconfigured.get("club_length_in"), "37.25");
  assert.equal(unconfigured.get("club_lie_deg"), "62.5");

  const profile = { ...DEFAULT_GOLFER_PROFILE, heightCm: 186, handedness: "left" as const, profileConfigured: true };
  const q = new URLSearchParams(buildAnalysisQuery({ profile, club }));
  assert.equal(q.get("height_cm"), "186");
  assert.equal(q.get("handedness"), "left");
  assert.ok(hasMetricScale(profile));
  assert.ok(!hasMetricScale(DEFAULT_GOLFER_PROFILE));
});

function shotWith(mp: RealMediaPipeVideoData | null) {
  return buildVideoShot({
    base,
    id: "s1",
    label: "Fer 7",
    badge: "COUP #1",
    timestamp: "10:00",
    ctx: { profile: DEFAULT_GOLFER_PROFILE, club },
    mp,
    fallbackAngle: "dtl",
    isDrySwing: false,
    ballType: "range_ball",
  });
}

test("a smartphone-only shot never carries ball-flight, club-delivery or IMU numbers", () => {
  const s = shotWith(null);
  assert.equal(s.telemetryMode, "video_only");
  for (const k of ["carryDistanceM", "ballSpeedMph", "clubSpeedMph", "smashFactor", "backspinRpm", "clubPathDeg", "impactPeakG", "strikeOffsetMm"] as const) {
    assert.equal(s[k], 0, k);
  }
  assert.deepEqual(s.trajectory, []);
});

test("without analysis every posture metric is null (never a default value)", () => {
  const s = shotWith(null);
  for (const k of ["earlyExtensionCm", "pelvicShiftCm", "hipToLeadWallCm", "spineP1Deg", "spineP7Deg", "headStabilityCm", "shaftLeanDeg", "lagAngleDeg", "leadArmExtP8Deg"] as const) {
    assert.equal(s[k], null, k);
  }
  assert.equal(s.clubSlotId, 7);
  assert.equal(s.shaftModel, "KBS Tour S");
});

test("analysed metrics are copied; cm metrics missing without height stay null", () => {
  const mp = {
    camera_angle: "face_on",
    phases_s: {},
    anchors: {} as RealMediaPipeVideoData["anchors"],
    hand_path_back: [],
    hand_path_down: [],
    frames: [],
    golfer_scale: null,
    metrics: { tempo_ratio: 3.1, spine_p1_deg: 38, spine_p7_deg: 35, early_extension_cm: null, head_stability_cm: null, lead_arm_ext_p8_deg: 171 },
  } as RealMediaPipeVideoData;
  const s = shotWith(mp);
  assert.equal(s.cameraAngle, "face_on");
  assert.equal(s.tempoRatio, 3.1);
  assert.equal(s.spineP1Deg, 38);
  assert.equal(s.earlyExtensionCm, null);
  assert.equal(s.headStabilityCm, null);
  assert.match(s.metricInsight, /taille non renseignée/);
});

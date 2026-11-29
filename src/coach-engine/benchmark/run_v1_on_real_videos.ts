import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzePracticeSession,
  diagnoseSingleShot,
  type CoachShotInput,
} from "../index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const mpPath = path.join(repoRoot, "fixtures/videos/analysis/real_mediapipe_analysis.json");

const mpData = JSON.parse(fs.readFileSync(mpPath, "utf8"));

const dtl = mpData.videos.dtl;
const fo = mpData.videos.face_on;
const foRef = mpData.videos.face_on_ref;

const realShots: CoachShotInput[] = [
  {
    shot_id: "real-i7-dtl",
    club_id: "slot-7",
    club_label: "Fer 7",
    camera_angle: "dtl",
    tempo_ratio: dtl.metrics.tempo_ratio,
    backswing_ms: dtl.metrics.backswing_ms,
    downswing_ms: dtl.metrics.downswing_ms,
    early_extension_cm: dtl.metrics.early_extension_cm,
    spine_p1_deg: dtl.metrics.spine_p1_deg,
    spine_p7_deg: dtl.metrics.spine_p7_deg,
    head_stability_cm: dtl.metrics.head_stability_cm,
    club_path_deg: 1.8,
    smash_factor: 1.26,
    backspin_rpm: 7640,
    carry_m: 113.4,
    lateral_m: -2.1,
    strike_location: "center",
  },
  {
    shot_id: "real-i7-face-on",
    club_id: "slot-7",
    club_label: "Fer 7",
    camera_angle: "face_on",
    tempo_ratio: fo.metrics.tempo_ratio,
    backswing_ms: fo.metrics.backswing_ms,
    downswing_ms: fo.metrics.downswing_ms,
    pelvic_shift_cm: fo.metrics.pelvic_shift_cm,
    hip_to_lead_wall_cm: fo.metrics.hip_to_lead_wall_cm,
    shaft_lean_deg: 2.0,
    lead_arm_ext_p8_deg: fo.metrics.lead_arm_ext_p8_deg,
    head_stability_cm: fo.metrics.head_stability_cm,
    smash_factor: 1.26,
    backspin_rpm: 7640,
    carry_m: 113.4,
    lateral_m: -2.1,
    strike_location: "center",
  },
  {
    shot_id: "real-i6-face-on",
    club_id: "slot-6",
    club_label: "Fer 6",
    camera_angle: "face_on",
    tempo_ratio: foRef.metrics.tempo_ratio,
    backswing_ms: foRef.metrics.backswing_ms,
    downswing_ms: foRef.metrics.downswing_ms,
    pelvic_shift_cm: foRef.metrics.pelvic_shift_cm,
    hip_to_lead_wall_cm: foRef.metrics.hip_to_lead_wall_cm,
    shaft_lean_deg: -2.5,
    lead_arm_ext_p8_deg: foRef.metrics.lead_arm_ext_p8_deg,
    head_stability_cm: foRef.metrics.head_stability_cm,
    smash_factor: 1.33,
    backspin_rpm: 6100,
    carry_m: 146.0,
    lateral_m: -1.4,
    strike_location: "center",
  },
];

const out = {
  generated_at_iso: new Date().toISOString(),
  per_shot_v1: {
    dtl: diagnoseSingleShot(realShots[0], "TIER_1_SMARTPHONE"),
    face_on: diagnoseSingleShot(realShots[1], "TIER_1_SMARTPHONE"),
    face_on_ref: diagnoseSingleShot(realShots[2], "TIER_1_SMARTPHONE"),
  },
  session_v1: analyzePracticeSession("real-videos-session", realShots, "TIER_1_SMARTPHONE"),
};

const outPath = path.join(repoRoot, "fixtures/videos/analysis/real_coach_v1_output.json");
fs.writeFileSync(outPath, JSON.stringify(out, null, 2), "utf8");
console.log(JSON.stringify(out, null, 2));

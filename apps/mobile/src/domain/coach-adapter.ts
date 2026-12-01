import {
  analyzePracticeSession,
  diagnoseSingleShot,
  type CoachAnalyticsReport,
  type CoachShotInput,
  type SensorTier,
} from "../../../../src/coach-engine/index.ts";
import { KINETRA_BAG_14_CLUBS } from "../data/telemetryPresets.ts";
import type { MobileShot } from "./metric-catalog.ts";

export function resolveSensorTier(devices: { imu: boolean; radar: boolean }): SensorTier {
  if (devices.radar) return "TIER_3B_FULL_RADAR";
  if (devices.imu) return "TIER_2_IMU_GRIP";
  return "TIER_1_SMARTPHONE";
}

export function toCoachShotInput(shot: MobileShot): CoachShotInput {
  const club = KINETRA_BAG_14_CLUBS.find((c) => c.slotId === shot.clubSlotId);
  const isVideoOnly = shot.telemetryMode === "video_only";
  return {
    shot_id: shot.id,
    club_id: `slot-${shot.clubSlotId}`,
    club_label: club ? club.name.split(" ").slice(0, 2).join(" ") : shot.clubName,
    camera_angle: shot.cameraAngle,
    is_dry_swing: shot.isDrySwing,
    tempo_ratio: shot.tempoRatio,
    backswing_ms: shot.backswingMs,
    downswing_ms: shot.downswingMs,
    early_extension_cm: shot.earlyExtensionCm ?? undefined,
    spine_p1_deg: shot.spineP1Deg ?? undefined,
    spine_p7_deg: shot.spineP7Deg ?? undefined,
    head_stability_cm: shot.headStabilityCm ?? undefined,
    pelvic_shift_cm: shot.pelvicShiftCm ?? undefined,
    hip_to_lead_wall_cm: shot.hipToLeadWallCm ?? undefined,
    shaft_lean_deg: shot.shaftLeanDeg ?? undefined,
    lead_arm_ext_p8_deg: shot.leadArmExtP8Deg ?? undefined,
    ...(isVideoOnly
      ? {}
      : {
          club_path_deg: shot.clubPathDeg,
          smash_factor: shot.smashFactor,
          backspin_rpm: shot.backspinRpm,
          carry_m: shot.tourNormalizedCarryM,
          lateral_m: shot.lateralDispersionM,
          strike_location: shot.strikeLocation,
        }),
  };
}

export function runRealShotCoachV1(
  shot: MobileShot,
  devices: { imu: boolean; radar: boolean }
): CoachAnalyticsReport {
  return diagnoseSingleShot(toCoachShotInput(shot), resolveSensorTier(devices));
}

export function runRealSessionCoachV1(
  sessionId: string,
  shots: MobileShot[],
  drySwings: MobileShot[],
  devices: { imu: boolean; radar: boolean }
): CoachAnalyticsReport {
  const allInputs = [...shots, ...drySwings].map(toCoachShotInput);
  return analyzePracticeSession(sessionId, allInputs, resolveSensorTier(devices));
}

/**
 * Guarded V2 Narrative Synthesizer (Grounded strictly on V1 JSON — zero hallucination when primary_focus === null).
 * Ready to swap with Android Gemini Nano (ML Kit GenAI / AICore) or Gemma 3 4B on Pixel 9 Pro (16 GB RAM).
 */
export function buildGuardedCoachV2Text(report: CoachAnalyticsReport, shot?: MobileShot): {
  summary: string;
  shortCircuited: boolean;
  questions: { q: string; a: string }[];
} {
  const primary = report.primary_focus;
  if (!primary) {
    const tempo = shot ? `${shot.tempoRatio.toFixed(1)}:1` : "stable";
    return {
      shortCircuited: true,
      summary: `Coup solide sans défaut prioritaire détecté par V1 (tempo ${tempo}). Garde-fou actif : aucun conseil inventé — épingle ce coup en favori ★ comme référence Ghost.`,
      questions: [
        {
          q: "Pourquoi le LLM local ne propose pas de correction ?",
          a: "Suite au benchmark Option A, Kinetra court-circuite le LLM dès que V1 ne détecte aucun défaut prioritaire, afin de garantir 0 % d'hallucination.",
        },
        {
          q: "Comment exploiter ce bon coup ?",
          a: "Passe-le en favori ★ pour le superposer en Ghost ou Côte à côte dans le Studio vidéo lors de ta prochaine séance.",
        },
      ],
    };
  }

  const secondary = report.secondary_focus;
  const sess = report.practice_session_summary;
  const summary = sess
    ? `Sur tes ${sess.total_ball_strikes} coups réels (${sess.ignored_dry_swings} essais exclus), ton levier principal est « ${primary.title_fr} » (score ${primary.priority_score}/100). ${primary.root_cause_explanation_fr} Priorité pour tes 15 prochaines balles : ${primary.recommended_drill_fr}`
    : `Priorité détectée : « ${primary.title_fr} ». ${primary.root_cause_explanation_fr}${secondary ? ` Effet secondaire associé : ${secondary.title_fr}.` : ""} Travaille en priorité : ${primary.recommended_drill_fr}`;

  return {
    shortCircuited: false,
    summary,
    questions: [
      {
        q: "Quel indicateur chiffré valide mon progrès ?",
        a: primary.measurable_success_target_fr,
      },
      {
        q: "Sur quelles phases vidéo vérifier ce point ?",
        a: `Ouvre le Studio vidéo sur les phases ${primary.key_phases.join(", ")} : ${primary.observed_symptoms_fr[0] ?? primary.root_cause_explanation_fr}`,
      },
    ],
  };
}

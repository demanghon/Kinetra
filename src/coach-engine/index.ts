/**
 * `coach-engine` — 100% On-Device Deterministic Root-Cause Coach & Practice Session Analytics
 * Implements `specs/07-coach-and-practice-analytics.md` (`REQ-COACH-001`..`006`) and
 * produces JSON payloads conforming to `schemas/coach-analytics.schema.json`.
 *
 * Strictly visual/structured output (zero TTS per ADR-0006).
 * Optional V2 local small LLM consumes ONLY the structured JSON produced here.
 */

export type SensorTier =
  | "TIER_1_SMARTPHONE"
  | "TIER_2_IMU_GRIP"
  | "TIER_3A_DOPPLER_1D"
  | "TIER_3B_FULL_RADAR";

export type AccuracyMode = "PRECISE_MEASURED" | "TOLERANT_ESTIMATED";

export type MetricSource =
  | "SMARTPHONE_VISION"
  | "IMU_GRIP"
  | "GPS_COURSE"
  | "DOPPLER_1D_RADAR"
  | "FULL_RADAR"
  | "HYBRID_FUSION"
  | "RULE_ENGINE";

export interface MetricProvenance {
  source: MetricSource;
  accuracy_mode: AccuracyMode;
  uncertainty_label: string;
  confidence: number;
}

export type FaultCode =
  | "FAULT_INSUFFICIENT_PELVIC_SHIFT"
  | "FAULT_EARLY_EXTENSION"
  | "FAULT_EARLY_RELEASE_CASTING"
  | "FAULT_OVER_THE_TOP_STEEP"
  | "FAULT_TEMPO_TRANSITION_RUSH"
  | "FAULT_STRIKE_DISPERSION_OFFCENTER"
  | "FAULT_COURSE_SCORING_LEAK";

export type SwingPhase = "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7" | "P8" | "P9" | "P10";

export interface CoachFocusItem {
  fault_code: FaultCode;
  title_fr: string;
  root_cause_explanation_fr: string;
  observed_symptoms_fr: string[];
  key_phases: SwingPhase[];
  recommended_drill_fr: string;
  measurable_success_target_fr: string;
  priority_score: number;
  provenance: MetricProvenance;
}

export interface PerClubStats {
  club_id: string;
  club_label: string;
  shots_count: number;
  center_strike_rate_pct: number;
  mean_tempo_ratio: number;
  tempo_std_dev: number;
  mean_carry_m: number;
  lateral_dispersion_std_m: number;
  carry_provenance: MetricProvenance;
}

export interface FatigueDrift {
  detected: boolean;
  early_bucket_center_pct: number;
  late_bucket_center_pct: number;
  summary_fr: string;
}

export interface PracticeSessionSummary {
  session_id: string;
  total_ball_strikes: number;
  ignored_dry_swings: number;
  per_club_stats: PerClubStats[];
  biggest_blocker_fr: string;
  fatigue_drift: FatigueDrift;
}

export interface ProgressionTrend {
  fault_code: FaultCode;
  status: "IMPROVING" | "STABLE" | "REGRESSING" | "RESOLVED";
  sessions_analyzed: number;
  delta_summary_fr: string;
}

export interface CoachAnalyticsReport {
  report_id: string;
  generated_at_iso: string;
  report_type: "SINGLE_SWING_DIAGNOSIS" | "PRACTICE_SESSION_REPORT" | "LONGITUDINAL_PROGRESSION";
  active_sensor_tier: SensorTier;
  primary_focus: CoachFocusItem | null;
  secondary_focus: CoachFocusItem | null;
  practice_session_summary?: PracticeSessionSummary | null;
  progression_trends: ProgressionTrend[];
}

export interface CoachShotInput {
  shot_id: string;
  club_id: string;
  club_label: string;
  camera_angle: "dtl" | "face_on";
  is_dry_swing?: boolean;
  tempo_ratio: number;
  backswing_ms?: number;
  downswing_ms?: number;
  // Vision 2D biomechanical metrics (PRECISE_MEASURED on video)
  early_extension_cm?: number;
  spine_p1_deg?: number;
  spine_p7_deg?: number;
  head_stability_cm?: number;
  pelvic_shift_cm?: number;
  hip_to_lead_wall_cm?: number;
  shaft_lean_deg?: number;
  lead_arm_ext_p8_deg?: number;
  // Sensor / hybrid metrics (tier-dependent provenance)
  club_path_deg?: number;
  smash_factor?: number;
  backspin_rpm?: number;
  carry_m?: number;
  lateral_m?: number;
  strike_location?: "heel" | "center" | "toe";
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function mean(vals: number[]): number {
  if (!vals.length) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function stdDev(vals: number[]): number {
  if (vals.length <= 1) return 0;
  const m = mean(vals);
  return Math.sqrt(mean(vals.map((v) => (v - m) ** 2)));
}

function getCarryProvenance(tier: SensorTier): MetricProvenance {
  if (tier === "TIER_3B_FULL_RADAR") {
    return { source: "FULL_RADAR", accuracy_mode: "PRECISE_MEASURED", uncertainty_label: "±1.5-3%", confidence: 0.96 };
  }
  if (tier === "TIER_3A_DOPPLER_1D") {
    return { source: "HYBRID_FUSION", accuracy_mode: "TOLERANT_ESTIMATED", uncertainty_label: "±4-6%", confidence: 0.84 };
  }
  if (tier === "TIER_2_IMU_GRIP") {
    return { source: "IMU_GRIP", accuracy_mode: "TOLERANT_ESTIMATED", uncertainty_label: "±8-12%", confidence: 0.72 };
  }
  return { source: "SMARTPHONE_VISION", accuracy_mode: "TOLERANT_ESTIMATED", uncertainty_label: "±12-15%", confidence: 0.55 };
}

/**
 * Evaluates candidate biomechanical/kinematic faults on a single shot (`REQ-COACH-001`).
 */
export function evaluateSingleShotFaults(
  shot: CoachShotInput,
  tier: SensorTier,
  sampleSizeForEstimated: number = 1
): CoachFocusItem[] {
  const candidates: CoachFocusItem[] = [];

  // 1. Face-On: Insufficient pelvic shift toward lead ankle wall (PRECISE_MEASURED from video 2D)
  if (
    shot.camera_angle === "face_on" &&
    ((shot.hip_to_lead_wall_cm !== undefined && shot.hip_to_lead_wall_cm < -1.5) ||
      (shot.pelvic_shift_cm !== undefined && shot.pelvic_shift_cm < 4.5))
  ) {
    const gap = shot.hip_to_lead_wall_cm ?? -2.4;
    const shift = shot.pelvic_shift_cm ?? 3.5;
    const symptoms: string[] = [
      `Hanche avant en retrait du mur pied avant à P7 (${round1(gap)} cm, translation +${round1(shift)} cm).`,
    ];
    if (shot.smash_factor !== undefined && shot.smash_factor < 1.32) {
      symptoms.push(`Perte de rendement énergétique (Smash Factor ${round2(shot.smash_factor)}).`);
    }
    if (shot.backspin_rpm !== undefined && shot.backspin_rpm > 6800) {
      symptoms.push(`Backspin élevé (${Math.round(shot.backspin_rpm)} rpm) réduisant la portée.`);
    }
    const score = Math.min(96, 72 + Math.abs(Math.min(0, gap)) * 4 + (shot.smash_factor && shot.smash_factor < 1.3 ? 10 : 0));
    candidates.push({
      fault_code: "FAULT_INSUFFICIENT_PELVIC_SHIFT",
      title_fr: "Transfert de bassin incomplet à l'impact",
      root_cause_explanation_fr:
        "Le poids reste partiellement sur la jambe arrière entre P5 et P7, obligeant les mains à se libérer trop tôt pour atteindre la balle.",
      observed_symptoms_fr: symptoms,
      key_phases: ["P5", "P6", "P7"],
      recommended_drill_fr: "Step-Through Drill (15 balles) : déclencher la descente par une poussée latérale de la hanche avant vers la cible.",
      measurable_success_target_fr: "Hanche avant alignée ou devant le mur pied avant à P7 sur >= 70% des coups.",
      priority_score: round1(score),
      provenance: {
        source: "SMARTPHONE_VISION",
        accuracy_mode: "PRECISE_MEASURED",
        uncertainty_label: "±1.5 cm (2D)",
        confidence: 0.9,
      },
    });
  }

  // 2. DTL: Early Extension (hip forward > 3.0 cm devant Tush Line)
  if (
    shot.camera_angle === "dtl" &&
    shot.early_extension_cm !== undefined &&
    shot.early_extension_cm >= 3.0
  ) {
    const spineDelta =
      shot.spine_p1_deg !== undefined && shot.spine_p7_deg !== undefined
        ? round1(shot.spine_p7_deg - shot.spine_p1_deg)
        : -4.0;
    const symptoms = [
      `Avancée du bassin de +${round1(shot.early_extension_cm)} cm devant la ligne fessière entre P1 et P7.`,
      `Redressement de la colonne vertébrale (${spineDelta >= 0 ? "+" : ""}${spineDelta}°).`,
    ];
    const score = Math.min(95, 68 + shot.early_extension_cm * 4.2);
    candidates.push({
      fault_code: "FAULT_EARLY_EXTENSION",
      title_fr: "Avancée du bassin vers la balle (Early Extension)",
      root_cause_explanation_fr:
        "Le bassin avance vers la balle en descente, réduisant l'espace de passage des bras et déstabilisant le point bas.",
      observed_symptoms_fr: symptoms,
      key_phases: ["P1", "P6", "P7"],
      recommended_drill_fr: "Drill de la chaise (15 balles au Fer 7) : garder le contact fessier arrière contre le repère jusqu'à P7.",
      measurable_success_target_fr: "Dérive devant la ligne fessière < 3.0 cm entre P1 et P7.",
      priority_score: round1(score),
      provenance: {
        source: "SMARTPHONE_VISION",
        accuracy_mode: "PRECISE_MEASURED",
        uncertainty_label: "±1.5 cm (2D)",
        confidence: 0.9,
      },
    });
  }

  // 3. Face-On: Early Release / Casting / Scooping
  if (
    shot.camera_angle === "face_on" &&
    ((shot.shaft_lean_deg !== undefined && shot.shaft_lean_deg >= 0.5) ||
      (shot.lead_arm_ext_p8_deg !== undefined && shot.lead_arm_ext_p8_deg < 155))
  ) {
    const symptoms: string[] = [];
    if (shot.shaft_lean_deg !== undefined && shot.shaft_lean_deg >= 0.5) {
      symptoms.push(`Shaft Lean positif (+${round1(shot.shaft_lean_deg)}°) : mains légèrement derrière la tête de club à P7.`);
    }
    if (shot.lead_arm_ext_p8_deg !== undefined && shot.lead_arm_ext_p8_deg < 155) {
      symptoms.push(`Pliage précoce du coude avant à P8 (${round1(shot.lead_arm_ext_p8_deg)}°).`);
    }
    candidates.push({
      fault_code: "FAULT_EARLY_RELEASE_CASTING",
      title_fr: "Désarmement précoce des poignets (Scooping)",
      root_cause_explanation_fr:
        "Les poignets relâchent l'angle du club trop tôt entre P5 et P7, ajoutant du loft dynamique à l'impact.",
      observed_symptoms_fr: symptoms,
      key_phases: ["P5", "P6", "P7", "P8"],
      recommended_drill_fr: "Pump Drill P6 + Impact Bag (15 répétitions) pour ressentir les mains en avant de la balle à P7.",
      measurable_success_target_fr: "Shaft Lean négatif (mains devant la balle à P7) et coude avant >= 165° à P8.",
      priority_score: 76,
      provenance: {
        source: "SMARTPHONE_VISION",
        accuracy_mode: "TOLERANT_ESTIMATED",
        uncertainty_label: "±2.5°",
        confidence: 0.78,
      },
    });
  }

  // 4. Tempo / Transition Rush or Stall (PRECISE on IMU, TOLERANT on Vision alone)
  if (shot.tempo_ratio < 2.2 || shot.tempo_ratio > 3.9) {
    const isSlowTop = shot.tempo_ratio > 3.9;
    const isPrecise = tier !== "TIER_1_SMARTPHONE";
    if (isPrecise || sampleSizeForEstimated >= 5) {
      candidates.push({
        fault_code: "FAULT_TEMPO_TRANSITION_RUSH",
        title_fr: isSlowTop ? "Pause excessive au sommet du backswing" : "Transition précipitée au sommet (P4)",
        root_cause_explanation_fr: isSlowTop
          ? `Ratio Backswing/Downswing élevé (${round2(shot.tempo_ratio)}:1), cassant la fluidité de l'enchaînement P4 → P5.`
          : `Ratio Backswing/Downswing trop rapide (${round2(shot.tempo_ratio)}:1), désynchronisant le bas du corps et la face.`,
        observed_symptoms_fr: [
          `Ratio tempo mesuré : ${round2(shot.tempo_ratio)}:1 (zone cible Tour : 2.6:1 à 3.3:1).`,
        ],
        key_phases: ["P1", "P4", "P5", "P7"],
        recommended_drill_fr: "Métronome visuel 3:1 (10 coups d'essai puis 10 balles) pour enchaîner P4 sans arrêt ni précipitation.",
        measurable_success_target_fr: "Ratio tempo stabilisé entre 2.6:1 et 3.3:1 (écart-type < 0.25).",
        priority_score: 68,
        provenance: {
          source: isPrecise ? "IMU_GRIP" : "SMARTPHONE_VISION",
          accuracy_mode: isPrecise ? "PRECISE_MEASURED" : "TOLERANT_ESTIMATED",
          uncertainty_label: isPrecise ? "±0.02 s" : "±0.05 s",
          confidence: isPrecise ? 0.94 : 0.78,
        },
      });
    }
  }

  // 5. Over-the-Top Steep Path (DTL + Path < -3.5°)
  if (shot.club_path_deg !== undefined && shot.club_path_deg < -3.5) {
    const isPrecise = tier !== "TIER_1_SMARTPHONE";
    if (isPrecise || sampleSizeForEstimated >= 5) {
      candidates.push({
        fault_code: "FAULT_OVER_THE_TOP_STEEP",
        title_fr: "Descente par-dessus le plan (Extérieur-Intérieur)",
        root_cause_explanation_fr:
          "Les épaules déclenchent la descente avant le bas du corps, projetant le shaft au-dessus du plan à P5–P6.",
        observed_symptoms_fr: [`Chemin de club extérieur-intérieur (${round1(shot.club_path_deg)}°).`],
        key_phases: ["P4", "P5", "P6", "P7"],
        recommended_drill_fr: "Headcover sous le bras arrière (15 balles) pour déposer le club dans le couloir intérieur à P6.",
        measurable_success_target_fr: "Chemin de club compris entre -1.5° et +3.0°.",
        priority_score: 74,
        provenance: {
          source: isPrecise ? "IMU_GRIP" : "SMARTPHONE_VISION",
          accuracy_mode: isPrecise ? "PRECISE_MEASURED" : "TOLERANT_ESTIMATED",
          uncertainty_label: "±1.5°",
          confidence: isPrecise ? 0.88 : 0.72,
        },
      });
    }
  }

  // 6. Off-center strike (REQ-COACH-003: ONLY fire priority alert on TOLERANT_ESTIMATED when sample >= 5!)
  if (shot.strike_location && shot.strike_location !== "center") {
    const isPrecise = tier === "TIER_3B_FULL_RADAR";
    if (isPrecise || sampleSizeForEstimated >= 5) {
      const side = shot.strike_location === "toe" ? "en pointe" : "au talon";
      candidates.push({
        fault_code: "FAULT_STRIKE_DISPERSION_OFFCENTER",
        title_fr: `Contacts décentrés récurrents (${side})`,
        root_cause_explanation_fr:
          "La distance à la balle ou le maintien de posture varient à l'impact, provoquant des frappes hors sweet-spot.",
        observed_symptoms_fr: [`Frappe détectée ${side} sur la face du club.`],
        key_phases: ["P1", "P7"],
        recommended_drill_fr: "Gate Drill (2 tees encadrant la tête de club) : 10 balles à 80% de vitesse.",
        measurable_success_target_fr: "Taux de frappes centrées > 65% sur une série de 10 balles.",
        priority_score: 64,
        provenance: {
          source: isPrecise ? "FULL_RADAR" : "IMU_GRIP",
          accuracy_mode: isPrecise ? "PRECISE_MEASURED" : "TOLERANT_ESTIMATED",
          uncertainty_label: isPrecise ? "±2 mm" : "qualitatif calibré",
          confidence: isPrecise ? 0.92 : 0.74,
        },
      });
    }
  }

  return candidates.sort((a, b) => b.priority_score - a.priority_score);
}

/**
 * Generates a normative `SINGLE_SWING_DIAGNOSIS` CoachAnalyticsReport (`REQ-COACH-001`, `002`, `003`, `006`).
 */
export function diagnoseSingleShot(
  shot: CoachShotInput,
  tier: SensorTier,
  nowIso: string = new Date().toISOString()
): CoachAnalyticsReport {
  const ranked = evaluateSingleShotFaults(shot, tier, 1);
  return {
    report_id: `coach-shot-${shot.shot_id}`,
    generated_at_iso: nowIso,
    report_type: "SINGLE_SWING_DIAGNOSIS",
    active_sensor_tier: tier,
    primary_focus: ranked[0] ?? null,
    secondary_focus: ranked[1] ?? null,
    practice_session_summary: null,
    progression_trends: [],
  };
}

/**
 * Aggregates a full practice session (excluding dry swings) into a normative `PRACTICE_SESSION_REPORT`
 * (`REQ-COACH-002`, `003`, `004`, `006`).
 */
export function analyzePracticeSession(
  sessionId: string,
  allSwings: CoachShotInput[],
  tier: SensorTier,
  nowIso: string = new Date().toISOString()
): CoachAnalyticsReport {
  const realShots = allSwings.filter((s) => !s.is_dry_swing);
  const ignoredDry = allSwings.length - realShots.length;

  // Group per club
  const byClub = new Map<string, CoachShotInput[]>();
  for (const s of realShots) {
    const arr = byClub.get(s.club_id) ?? [];
    arr.push(s);
    byClub.set(s.club_id, arr);
  }

  const carryProv = getCarryProvenance(tier);
  const perClubStats: PerClubStats[] = [...byClub.entries()].map(([clubId, list]) => {
    const centerPct =
      (list.filter((s) => (s.strike_location ?? "center") === "center").length / list.length) * 100;
    const tempos = list.map((s) => Math.max(1.0, Math.min(6.0, s.tempo_ratio)));
    const carries = list.map((s) => Math.max(0, Math.min(380, s.carry_m ?? 0)));
    const lats = list.map((s) => s.lateral_m ?? 0);
    return {
      club_id: clubId,
      club_label: list[0].club_label,
      shots_count: list.length,
      center_strike_rate_pct: round1(centerPct),
      mean_tempo_ratio: round2(mean(tempos)),
      tempo_std_dev: round2(stdDev(tempos)),
      mean_carry_m: round1(mean(carries)),
      lateral_dispersion_std_m: round1(stdDev(lats)),
      carry_provenance: carryProv,
    };
  });

  // Aggregate faults across all real shots (enforcing REQ-COACH-003 with realShots.length!)
  const faultBuckets = new Map<FaultCode, { item: CoachFocusItem; count: number; totalScore: number }>();
  for (const s of realShots) {
    const faults = evaluateSingleShotFaults(s, tier, realShots.length);
    for (const f of faults) {
      const existing = faultBuckets.get(f.fault_code);
      if (existing) {
        existing.count += 1;
        existing.totalScore += f.priority_score;
      } else {
        faultBuckets.set(f.fault_code, { item: f, count: 1, totalScore: f.priority_score });
      }
    }
  }

  const rankedSessionFaults = [...faultBuckets.values()]
    .sort((a, b) => b.totalScore - a.totalScore)
    .slice(0, 2)
    .map((b) => ({
      ...b.item,
      priority_score: round1(Math.min(100, b.totalScore / b.count + Math.min(10, b.count * 2))),
    }));

  // Fatigue drift: first third vs last third (REQ-COACH-004)
  const third = Math.max(1, Math.floor(realShots.length / 3));
  const earlySlice = realShots.slice(0, third);
  const lateSlice = realShots.slice(Math.max(0, realShots.length - third));
  const earlyCenter = earlySlice.length
    ? round1((earlySlice.filter((s) => (s.strike_location ?? "center") === "center").length / earlySlice.length) * 100)
    : 0;
  const lateCenter = lateSlice.length
    ? round1((lateSlice.filter((s) => (s.strike_location ?? "center") === "center").length / lateSlice.length) * 100)
    : 0;
  const fatigueDetected = realShots.length >= 6 && earlyCenter - lateCenter >= 15;

  const primary = rankedSessionFaults[0] ?? null;
  const secondary = rankedSessionFaults[1] ?? null;
  const biggestBlocker = primary
    ? `${primary.title_fr} — levier principal détecté sur la séance (${realShots.length} coups réels).`
    : `Aucun blocage majeur sur les ${realShots.length} coups réels de la séance.`;

  return {
    report_id: `coach-session-${sessionId}`,
    generated_at_iso: nowIso,
    report_type: "PRACTICE_SESSION_REPORT",
    active_sensor_tier: tier,
    primary_focus: primary,
    secondary_focus: secondary,
    practice_session_summary: {
      session_id: sessionId,
      total_ball_strikes: realShots.length,
      ignored_dry_swings: ignoredDry,
      per_club_stats: perClubStats,
      biggest_blocker_fr: biggestBlocker,
      fatigue_drift: {
        detected: fatigueDetected,
        early_bucket_center_pct: earlyCenter,
        late_bucket_center_pct: lateCenter,
        summary_fr: fatigueDetected
          ? `Baisse du centrage en fin de seau (${earlyCenter}% → ${lateCenter}%) : signe de fatigue.`
          : `Régularité de centrage maintenue entre début (${earlyCenter}%) et fin (${lateCenter}%) de séance.`,
      },
    },
    progression_trends: [],
  };
}

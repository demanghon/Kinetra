import type { ShotTelemetry } from "../data/telemetryPresets.ts";

export type CameraAngle = "dtl" | "face_on";
export type CameraPlacement = "rear" | "front" | "none";
export type MetricGroupId = "ball" | "club" | "shaft" | "bio";

export interface RealMediaPipeFrame {
  t: number;
  head: [number, number];
  sh_mid: [number, number];
  hip_mid: [number, number];
  hands: [number, number];
  l_sh: [number, number];
  r_sh: [number, number];
  l_elb: [number, number];
  l_wri: [number, number];
  l_hip: [number, number];
  r_hip: [number, number];
}

export interface RealMediaPipeVideoData {
  camera_angle: CameraAngle;
  fps?: number;
  width?: number;
  height?: number;
  duration_s?: number;
  phases_s: Record<string, number>;
  anchors: {
    head_p1: [number, number];
    hands_p1: [number, number];
    tush_line_x: number;
    lead_wall_x: number;
    trail_hip_x: number;
    feet_p1: [[number, number], [number, number]];
    shoulders_p1: [[number, number], [number, number]];
  };
  /** REQ-SYNC-011 — metric scale from the golfer's declared height (null = height not provided). */
  golfer_scale?: {
    method: string;
    golfer_height_cm: number;
    cm_per_px: number;
    cross_check_disagreement: number;
    confidence: "ok" | "low";
  } | null;
  handedness_used?: "right" | "left" | "inferred";
  lead_side?: "left" | "right";
  /** REQ-SYNC-013 — DTL address shaft line from the golfer's own club (length + lie). */
  shaft_plane_p1?: {
    club_head: [number, number];
    hands: [number, number];
    shoulder: [number, number];
    club_length_in: number;
    club_lie_deg: number;
    ground_gap_cm: number;
    provenance: "TOLERANT_ESTIMATED";
  } | null;
  hand_path_back: [number, number][];
  hand_path_down: [number, number][];
  frames: RealMediaPipeFrame[];
  metrics?: {
    early_extension_cm?: number | null;
    spine_p1_deg?: number;
    spine_p7_deg?: number;
    spine_delta_deg?: number;
    shoulder_tilt_p7_deg?: number;
    hip_tilt_p7_deg?: number;
    head_stability_cm?: number | null;
    pelvic_shift_cm?: number | null;
    hip_to_lead_wall_cm?: number | null;
    lead_arm_ext_p8_deg?: number;
    tempo_ratio?: number;
    backswing_ms?: number;
    downswing_ms?: number;
  };
}

export type TelemetryMode = "video_only" | "simulator_verified" | "imu_live" | "radar_live";
export type DemoVideoKey = "dtl" | "face_on" | "face_on_ref";

export interface MobileShot extends ShotTelemetry {
  cameraAngle: CameraAngle;
  cameraPlacement: CameraPlacement;
  favorite: boolean;
  isDrySwing: boolean;
  telemetryMode: TelemetryMode;
  videoKey?: DemoVideoKey;
  localVideoUri?: string;
  videoWidth?: number;
  videoHeight?: number;
  realMediaPipe?: RealMediaPipeVideoData | null;
  // Saved tripod tilt at session start for 2D roll/pitch geometric compensation
  calibrationRollDeg?: number;
  calibrationPitchDeg?: number;
  calibrationAutoCorrected?: boolean;
  // Video 2D biomechanics (MediaPipe Pose Full). null = not measured (no analysis / no golfer height):
  // never replaced by a default value.
  earlyExtensionCm: number | null;
  pelvicShiftCm: number | null;
  hipToLeadWallCm: number | null;
  spineP1Deg: number | null;
  spineP7Deg: number | null;
  headStabilityCm: number | null;
  shaftLeanDeg: number | null;
  lagAngleDeg: number | null;
  leadArmExtP8Deg: number | null;
  feelNote: string;
}

/** "—" for a metric that was not measured (null), never a placeholder number. */
export function fmtMeasured(v: number | null | undefined, digits = 1, signed = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const t = v.toFixed(digits);
  return signed && v >= 0 ? `+${t}` : t;
}

export interface DetailMetricDef {
  id: string;
  group: MetricGroupId;
  label: string;
  shortLabel: string;
}

export const METRIC_GROUPS: { id: MetricGroupId; title: string }[] = [
  { id: "ball", title: "Vol de balle & Distance" },
  { id: "club", title: "Délivrance du club" },
  { id: "shaft", title: "Impact & Physique du shaft (IMU)" },
  { id: "bio", title: "Tempo & Biomécanique vidéo" },
];

export const DETAIL_METRIC_CATALOG: DetailMetricDef[] = [
  // Group 1: Ball Flight & Distance (9)
  { id: "carryHero", group: "ball", label: "Portée (Carry) + Trajectoire", shortLabel: "Portée" },
  { id: "totalDist", group: "ball", label: "Distance totale (+ roule)", shortLabel: "Total" },
  { id: "ballSpeed", group: "ball", label: "Vitesse de balle", shortLabel: "Vit. balle" },
  { id: "smashFactor", group: "ball", label: "Smash Factor", shortLabel: "Smash" },
  { id: "launchAngle", group: "ball", label: "Angle de lancement", shortLabel: "Lancement" },
  { id: "backspin", group: "ball", label: "Backspin", shortLabel: "Backspin" },
  { id: "sidespin", group: "ball", label: "Sidespin (effet)", shortLabel: "Sidespin" },
  { id: "flightTime", group: "ball", label: "Temps de vol & Apex", shortLabel: "Vol / Apex" },
  { id: "dispersion", group: "ball", label: "Dispersion latérale", shortLabel: "Dispersion" },
  // Group 2: Club Delivery (6)
  { id: "clubSpeed", group: "club", label: "Vitesse de club", shortLabel: "Vit. club" },
  { id: "clubPath", group: "club", label: "Chemin de club (Path)", shortLabel: "Chemin" },
  { id: "faceAngle", group: "club", label: "Angle de face", shortLabel: "Face" },
  { id: "faceToPath", group: "club", label: "Face-to-Path", shortLabel: "F2P" },
  { id: "attackAngle", group: "club", label: "Angle d'attaque", shortLabel: "Attaque" },
  { id: "dynamicLoft", group: "club", label: "Loft dynamique", shortLabel: "Loft dyn." },
  // Group 3: Impact & Shaft Physics (5)
  { id: "impactFace", group: "shaft", label: "Zone d'impact (Face de club)", shortLabel: "Impact" },
  { id: "leadDeflection", group: "shaft", label: "Déflexion avant (Shaft)", shortLabel: "Déflex." },
  { id: "toeDown", group: "shaft", label: "Toe-Down (Flèche pointe)", shortLabel: "Toe-Down" },
  { id: "axialTwist", group: "shaft", label: "Torsion impact (Δωz)", shortLabel: "Torsion" },
  { id: "kickVelocity", group: "shaft", label: "Kick velocity (Restitution)", shortLabel: "Kick vel." },
  // Group 4: Tempo & Biomechanics (4)
  { id: "tempo", group: "bio", label: "Tempo (Montée / Descente)", shortLabel: "Tempo" },
  { id: "biomechPrimary", group: "bio", label: "Bassin P7 (Ligne / Transfert)", shortLabel: "Bassin" },
  { id: "biomechSecondary", group: "bio", label: "Colonne (°) / Shaft Lean", shortLabel: "Posture" },
  { id: "biomechThird", group: "bio", label: "Stabilité tête / Lag P6", shortLabel: "Tête / Lag" },
];

export const ALL_DETAIL_METRIC_IDS = DETAIL_METRIC_CATALOG.map((m) => m.id);

export const DEFAULT_DETAIL_METRIC_IDS = [
  "carryHero",
  "smashFactor",
  "ballSpeed",
  "backspin",
  "dispersion",
  "clubSpeed",
  "clubPath",
  "faceAngle",
  "attackAngle",
  "impactFace",
  "tempo",
  "biomechPrimary",
  "biomechSecondary",
  "biomechThird",
];

export interface FormattedMetricCell {
  id: string;
  label: string;
  value: string;
  unit: string;
  sub: string;
  mode: "precise" | "estimated" | "unavailable";
}

function fmtSign(n: number, dec = 1, suffix = ""): string {
  return `${n >= 0 ? "+" : ""}${n.toFixed(dec)}${suffix}`;
}

export function formatDetailMetric(
  shot: MobileShot,
  id: string,
  opts: { hasImu: boolean; hasRadar: boolean; ballType: "range_ball" | "tour_ball" }
): FormattedMetricCell {
  const { ballType } = opts;
  const isVideoOnly = shot.telemetryMode === "video_only";
  const isSimVerified = shot.telemetryMode === "simulator_verified";
  const hasImu = !isVideoOnly && (isSimVerified || opts.hasImu);
  const hasRadar = !isVideoOnly && (isSimVerified || opts.hasRadar);
  const displayCarry = ballType === "range_ball" ? shot.tourNormalizedCarryM : shot.carryDistanceM;
  const balMode = hasRadar ? "precise" : hasImu ? "estimated" : "unavailable";
  const imuOrRadar = hasRadar ? "precise" : hasImu ? "estimated" : "unavailable";
  const imuPrecise = hasImu || hasRadar ? "precise" : "unavailable";
  const imuOnlyEst = !isVideoOnly && opts.hasImu ? "estimated" : "unavailable";
  const imuOnlyPrec = !isVideoOnly && opts.hasImu ? "precise" : "unavailable";
  const isFace = shot.cameraAngle === "face_on";

  switch (id) {
    case "totalDist":
      return {
        id,
        label: "Distance totale",
        value: `${Math.round(shot.totalDistanceM)}`,
        unit: "m",
        sub: `Roule +${Math.max(2, Math.round(shot.totalDistanceM - displayCarry))} m`,
        mode: balMode,
      };
    case "ballSpeed":
      return {
        id,
        label: "Vitesse balle",
        value: shot.ballSpeedMph.toFixed(1),
        unit: "mph",
        sub: `${Math.round(shot.ballSpeedKmh)} km/h`,
        mode: balMode,
      };
    case "smashFactor":
      return {
        id,
        label: "Smash Factor",
        value: shot.smashFactor.toFixed(2),
        unit: "",
        sub: shot.smashFactor >= 1.32 ? "Bon rendement" : "Contact perfectible",
        mode: balMode,
      };
    case "launchAngle":
      return {
        id,
        label: "Lancement",
        value: `${shot.launchAngleDeg.toFixed(1)}°`,
        unit: "",
        sub: "Fenêtre DTL / Radar",
        mode: balMode,
      };
    case "backspin":
      return {
        id,
        label: "Backspin",
        value: `${shot.backspinRpm}`,
        unit: "rpm",
        sub: shot.backspinRpm > 7000 ? "Spin élevé" : "Zone optimale",
        mode: balMode,
      };
    case "sidespin":
      return {
        id,
        label: "Sidespin",
        value: `${shot.sidespinRpm >= 0 ? "+" : ""}${shot.sidespinRpm}`,
        unit: "rpm",
        sub: shot.sidespinRpm < 0 ? "Effet Draw" : "Effet Fade",
        mode: balMode,
      };
    case "flightTime":
      return {
        id,
        label: "Temps de vol",
        value: shot.flightTimeS.toFixed(1),
        unit: "s",
        sub: `Apex ${Math.round(shot.apexHeightM)} m`,
        mode: balMode,
      };
    case "dispersion":
      return {
        id,
        label: "Dispersion",
        value: fmtSign(shot.lateralDispersionM, 1),
        unit: "m",
        sub:
          shot.lateralDispersionM < -0.5
            ? "Légèrement gauche"
            : shot.lateralDispersionM > 0.5
              ? "Légèrement droite"
              : "Dans l'axe",
        mode: balMode,
      };
    case "clubSpeed":
      return {
        id,
        label: "Vitesse club",
        value: shot.clubSpeedMph.toFixed(1),
        unit: "mph",
        sub: `${Math.round(shot.clubSpeedKmh)} km/h`,
        mode: imuOrRadar,
      };
    case "clubPath":
      return {
        id,
        label: "Chemin club",
        value: fmtSign(shot.clubPathDeg, 1, "°"),
        unit: "",
        sub: shot.clubPathDeg >= 0 ? "Intérieur → Ext." : "Extérieur → Int.",
        mode: imuPrecise,
      };
    case "faceAngle":
      return {
        id,
        label: "Angle de face",
        value: fmtSign(shot.faceAngleDeg, 1, "°"),
        unit: "",
        sub:
          Math.abs(shot.faceAngleDeg) <= 1.2
            ? "Face square"
            : shot.faceAngleDeg < 0
              ? "Face fermée"
              : "Face ouverte",
        mode: imuOrRadar,
      };
    case "faceToPath":
      return {
        id,
        label: "Face-to-Path",
        value: fmtSign(shot.faceToPathDeg, 1, "°"),
        unit: "",
        sub: shot.faceToPathDeg < 0 ? "Courbe gauche (Draw)" : "Courbe droite (Fade)",
        mode: imuOrRadar,
      };
    case "attackAngle":
      return {
        id,
        label: "Angle d'attaque",
        value: fmtSign(shot.attackAngleDeg, 1, "°"),
        unit: "",
        sub: shot.attackAngleDeg < 0 ? "Frappe descendante" : "Frappe remontante",
        mode: imuOrRadar,
      };
    case "dynamicLoft":
      return {
        id,
        label: "Loft dynamique",
        value: `${shot.dynamicLoftDeg.toFixed(1)}°`,
        unit: "",
        sub: "À l'impact P7",
        mode: imuOrRadar,
      };
    case "leadDeflection":
      return {
        id,
        label: "Déflexion avant",
        value: shot.leadDeflectionMm.toFixed(1),
        unit: "mm",
        sub: "Chargement shaft",
        mode: imuOnlyEst,
      };
    case "toeDown":
      return {
        id,
        label: "Toe-Down",
        value: shot.toeDownDeflectionMm.toFixed(1),
        unit: "mm",
        sub: "Flèche pointe",
        mode: imuOnlyEst,
      };
    case "axialTwist":
      return {
        id,
        label: "Torsion impact",
        value: `${shot.axialGyroTwistDegS >= 0 ? "+" : ""}${shot.axialGyroTwistDegS}`,
        unit: "°/s",
        sub: "Rotation axiale Δωz",
        mode: imuOnlyPrec,
      };
    case "kickVelocity":
      return {
        id,
        label: "Kick velocity",
        value: `+${shot.kickVelocityMS.toFixed(2)}`,
        unit: "m/s",
        sub: "Restitution shaft",
        mode: imuOnlyEst,
      };
    case "tempo":
      return {
        id,
        label: "Tempo",
        value: `${shot.tempoRatio.toFixed(1)}:1`,
        unit: "",
        sub: `Back ${shot.backswingMs}ms · Down ${shot.downswingMs}ms`,
        mode: hasImu ? "precise" : "estimated",
      };
    case "biomechPrimary":
      return isFace
        ? {
            id,
            label: "Transfert P7",
            value: fmtMeasured(shot.pelvicShiftCm, 1, true),
            unit: "cm",
            sub: `Mur pied avant (${shot.hipToLeadWallCm === null ? "—" : fmtSign(shot.hipToLeadWallCm, 1, " cm")})`,
            mode: "precise",
          }
        : {
            id,
            label: "Avancée bassin P7",
            value: fmtMeasured(shot.earlyExtensionCm, 1, true),
            unit: "cm",
            sub: "Ligne fessière (< 3 cm)",
            mode: "precise",
          };
    case "biomechSecondary":
      return isFace
        ? {
            id,
            label: "Shaft Lean P7",
            value: shot.shaftLeanDeg === null ? "—" : fmtSign(shot.shaftLeanDeg, 0, "°"),
            unit: "",
            sub: shot.shaftLeanDeg === null ? "Non mesuré" : shot.shaftLeanDeg > 0 ? "Léger scooping" : "Mains devant",
            mode: "estimated",
          }
        : {
            id,
            label: "Colonne P1 → P7",
            value: shot.spineP1Deg === null || shot.spineP7Deg === null ? "—" : `${shot.spineP1Deg}°→${shot.spineP7Deg}°`,
            unit: "",
            sub: shot.spineP1Deg === null || shot.spineP7Deg === null ? "Non mesuré" : `Delta ${Math.round((shot.spineP7Deg - shot.spineP1Deg) * 10) / 10}°`,
            mode: "precise",
          };
    case "biomechThird":
    default:
      return isFace
        ? {
            id,
            label: "Extension bras P8",
            value: shot.leadArmExtP8Deg === null ? "—" : `${Math.round(shot.leadArmExtP8Deg)}°`,
            unit: "",
            sub: shot.lagAngleDeg === null ? "Lag P6 : —" : `Lag P6 : ${shot.lagAngleDeg}°`,
            mode: "precise",
          }
        : {
            id,
            label: "Stabilité tête",
            value: fmtMeasured(shot.headStabilityCm, 1),
            unit: "cm",
            sub: "Déplacement P1–P7",
            mode: "precise",
          };
  }
}

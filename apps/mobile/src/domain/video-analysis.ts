/**
 * Video → shot pipeline shared by gallery import and live session recording.
 *
 * REQ-SYNC-011 · the golfer's declared height (profile) is the metric reference: without a
 *   configured profile the analysis returns no centimetre metric.
 * REQ-SYNC-012 · declared handedness defines the lead side.
 * REQ-SYNC-013 · the active club of the golfer's OWN bag (length + lie) is sent with the video.
 * REQ-SYNC-014 · a smartphone-only shot never carries ball-flight / club-delivery numbers,
 *   and unmeasured posture metrics stay null (never a default value).
 */
import type { BagClubItem, GolferProfile } from "./club-catalog.ts";
import type { CameraAngle, MobileShot, RealMediaPipeVideoData } from "./metric-catalog.ts";
import type { SwingAnalysisContext } from "./swing-analysis.ts";

export interface AnalysisContext {
  profile: GolferProfile;
  club: Pick<BagClubItem, "slotId" | "clubId" | "name" | "lengthIn" | "lieDeg" | "shaftModel">;
}

/**
 * Golfer + club context of the on-device analysis: height and handedness only for a configured
 * profile (REQ-SYNC-011/012), length and lie of the bag club (REQ-SYNC-013).
 */
export function swingAnalysisContext({ profile, club }: AnalysisContext): SwingAnalysisContext {
  return {
    golferHeightCm: profile.profileConfigured ? profile.heightCm : null,
    handedness: profile.profileConfigured ? profile.handedness : null,
    clubLengthIn: club.lengthIn,
    clubLieDeg: club.lieDeg,
  };
}

/** True when centimetre metrics can be produced (REQ-SYNC-011). */
export function hasMetricScale(profile: GolferProfile): boolean {
  return profile.profileConfigured && profile.heightCm >= 130 && profile.heightCm <= 220;
}

const NO_BALL_FLIGHT = {
  telemetryMode: "video_only" as const,
  carryDistanceM: 0,
  tourNormalizedCarryM: 0,
  totalDistanceM: 0,
  ballSpeedMph: 0,
  ballSpeedKmh: 0,
  clubSpeedMph: 0,
  clubSpeedKmh: 0,
  smashFactor: 0,
  launchAngleDeg: 0,
  backspinRpm: 0,
  sidespinRpm: 0,
  apexHeightM: 0,
  flightTimeS: 0,
  lateralDispersionM: 0,
  clubPathDeg: 0,
  faceAngleDeg: 0,
  faceToPathDeg: 0,
  attackAngleDeg: 0,
  dynamicLoftDeg: 0,
  // IMU-only impact physics: no sensor ⇒ nothing measured.
  strikeOffsetMm: 0,
  strikeVerticalMm: 0,
  axialGyroTwistDegS: 0,
  impactPeakG: 0,
  leadDeflectionMm: 0,
  toeDownDeflectionMm: 0,
  dynamicLoftDeltaDeg: 0,
  kickVelocityMS: 0,
  trajectory: [],
  shotShape: "Vidéo seule",
};

/**
 * Builds an honest smartphone-only shot. `base` provides the non-metric telemetry fields the
 * UI expects (strike placeholders etc.); every measured value comes from `mp` or stays null/0.
 */
export function buildVideoShot(opts: {
  base: MobileShot;
  id: string;
  label: string;
  badge: string;
  timestamp: string;
  ctx: AnalysisContext;
  mp: RealMediaPipeVideoData | null;
  fallbackAngle: CameraAngle;
  isDrySwing: boolean;
  localVideoUri?: string;
  videoWidth?: number;
  videoHeight?: number;
  ballType: MobileShot["ballType"];
  calibration?: { rollDeg: number; pitchDeg: number; autoCorrected: boolean };
}): MobileShot {
  const { mp, ctx } = opts;
  const m = mp?.metrics;
  const angle: CameraAngle = mp?.camera_angle === "face_on" ? "face_on" : mp?.camera_angle === "dtl" ? "dtl" : opts.fallbackAngle;
  const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const scale = mp?.golfer_scale;

  return {
    ...opts.base,
    ...NO_BALL_FLIGHT,
    id: opts.id,
    label: opts.label,
    badge: opts.badge,
    timestamp: opts.timestamp,
    clubSlotId: ctx.club.slotId,
    clubId: ctx.club.clubId,
    clubName: ctx.club.name,
    shaftModel: ctx.club.shaftModel || "—",
    ballType: opts.ballType,
    cameraAngle: angle,
    cameraPlacement: angle === "face_on" ? "front" : "rear",
    favorite: false,
    isDrySwing: opts.isDrySwing,
    localVideoUri: opts.localVideoUri,
    videoWidth: mp?.width ?? opts.videoWidth,
    videoHeight: mp?.height ?? opts.videoHeight,
    realMediaPipe: mp,
    calibrationRollDeg: opts.calibration?.rollDeg,
    calibrationPitchDeg: opts.calibration?.pitchDeg,
    calibrationAutoCorrected: opts.calibration?.autoCorrected,
    // Tempo is scale-free; without analysis it is unknown (0 is rendered as "—" by consumers of realMediaPipe).
    tempoRatio: n(m?.tempo_ratio) ?? 0,
    backswingMs: n(m?.backswing_ms) ?? 0,
    downswingMs: n(m?.downswing_ms) ?? 0,
    earlyExtensionCm: n(m?.early_extension_cm),
    pelvicShiftCm: n(m?.pelvic_shift_cm),
    hipToLeadWallCm: n(m?.hip_to_lead_wall_cm),
    spineP1Deg: n(m?.spine_p1_deg),
    spineP7Deg: n(m?.spine_p7_deg),
    headStabilityCm: n(m?.head_stability_cm),
    leadArmExtP8Deg: n(m?.lead_arm_ext_p8_deg),
    // Not produced by the 2D pose analysis yet: unknown, never a typical value.
    shaftLeanDeg: null,
    lagAngleDeg: null,
    feelNote: "",
    metricInsight: !mp
      ? "Vidéo enregistrée — analyse indisponible (serveur compagnon injoignable)."
      : scale
        ? `Analyse MediaPipe · échelle ${scale.golfer_height_cm} cm (${scale.confidence === "ok" ? "cohérente" : "peu fiable"}) · ${ctx.club.name}.`
        : "Analyse MediaPipe · taille non renseignée : mesures en cm indisponibles.",
  };
}

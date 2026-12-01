/**
 * Tripod Calibration & Geometric Tilt Compensation (2-State UX)
 *
 * Policy:
 * - Ready (Cyan): |roll| <= 5° AND |pitch| <= 10°
 *     * <= 2.5° roll & <= 4.0° pitch -> "level" ("✓ DE NIVEAU")
 *     * within 5° / 10°              -> "auto_corrected" ("✓ PRÊT · CORRIGÉ")
 *       (exact 2D inverse roll rotation + mild pitch foreshortening compensation;
 *        keeps the recorded video visually straight while eliminating tripod friction on sloped mats)
 * - Tilted / Blocked (Orange): |roll| > 5° OR |pitch| > 10°
 *     * Primary start button disabled ("Redressez le trépied") because >10° pitch introduces
 *       uncorrectable 3D parallax on a single 2D camera, and >5° roll looks crooked on replay.
 *     * A discreet "Ignorer" link remains available for hand-held indoor testing.
 */

export const TRIPOD_THRESHOLDS = {
  levelRollDeg: 2.5,
  levelPitchDeg: 4.0,
  readyRollDeg: 5.0,
  readyPitchDeg: 10.0,
  hysteresisExitRollDeg: 5.8,
  hysteresisExitPitchDeg: 11.2,
} as const;

export type TripodAlignmentStatus = "level" | "auto_corrected" | "tilted";

export interface TripodCalibrationSnapshot {
  rollDeg: number;
  pitchDeg: number;
  status: TripodAlignmentStatus;
  autoCorrected: boolean;
  overridden: boolean;
  /** REQ-SYNC-011 — declared golfer height used as the session's metric scale (null = not provided). */
  golferHeightCm?: number | null;
  handedness?: "right" | "left";
}

export interface TripodAlignmentEvaluation {
  status: TripodAlignmentStatus;
  isReady: boolean;
  needsCompensation: boolean;
  badgeText: string;
  rollDeg: number;
  pitchDeg: number;
}

export function evaluateTripodAlignment(
  rollDeg: number,
  pitchDeg: number,
  sensorAvailable: boolean
): TripodAlignmentEvaluation {
  if (!sensorAvailable) {
    return {
      status: "level",
      isReady: true,
      needsCompensation: false,
      badgeText: "✓ DE NIVEAU",
      rollDeg: 0,
      pitchDeg: 0,
    };
  }

  const r = Number(rollDeg.toFixed(1));
  const p = Number(pitchDeg.toFixed(1));
  const absR = Math.abs(r);
  const absP = Math.abs(p);

  if (absR <= TRIPOD_THRESHOLDS.levelRollDeg && absP <= TRIPOD_THRESHOLDS.levelPitchDeg) {
    return {
      status: "level",
      isReady: true,
      needsCompensation: false,
      badgeText: "✓ DE NIVEAU",
      rollDeg: r,
      pitchDeg: p,
    };
  }

  if (absR <= TRIPOD_THRESHOLDS.readyRollDeg && absP <= TRIPOD_THRESHOLDS.readyPitchDeg) {
    return {
      status: "auto_corrected",
      isReady: true,
      needsCompensation: true,
      badgeText: "✓ PRÊT · CORRIGÉ",
      rollDeg: r,
      pitchDeg: p,
    };
  }

  const rStr = `${r > 0 ? "+" : ""}${r}°`;
  const pStr = `${p > 0 ? "+" : ""}${p}°`;
  return {
    status: "tilted",
    isReady: false,
    needsCompensation: false,
    badgeText: `↺ ${rStr} · ${pStr}`,
    rollDeg: r,
    pitchDeg: p,
  };
}

/**
 * Exact 2D inverse roll rotation + mild pitch foreshortening correction
 * for normalized MediaPipe landmark coordinates in [0, 1] x [0, 1].
 */
export function compensateNormalizedPoint(
  x: number,
  y: number,
  rollDeg: number,
  pitchDeg: number
): { x: number; y: number } {
  // 1. Exact inverse roll rotation around image center (0.5, 0.5)
  const rad = (-rollDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);
  const dx = x - 0.5;
  const dy = y - 0.5;
  const rx = dx * cosR - dy * sinR;
  let ry = dx * sinR + dy * cosR;

  // 2. Mild pitch vertical foreshortening compensation (clamped to <= 15° safe optical range)
  const clampedPitch = Math.max(-15, Math.min(15, pitchDeg));
  const cosP = Math.cos((clampedPitch * Math.PI) / 180);
  if (cosP > 0.5) {
    ry = ry / cosP;
  }

  return {
    x: Number((0.5 + rx).toFixed(5)),
    y: Number((0.5 + ry).toFixed(5)),
  };
}

/**
 * Compensates a 2D spine-tilt angle measured in camera frame for tripod roll.
 */
export function compensateAngleForRoll(rawAngleDeg: number, rollDeg: number): number {
  return Number((rawAngleDeg - rollDeg).toFixed(1));
}

/**
 * Compensates a 2D vertical displacement (cm) for camera pitch foreshortening.
 */
export function compensateVerticalCmForPitch(rawCm: number, pitchDeg: number): number {
  const clampedPitch = Math.max(-15, Math.min(15, pitchDeg));
  const cosP = Math.cos((clampedPitch * Math.PI) / 180);
  return Number((rawCm / Math.max(0.5, cosP)).toFixed(2));
}

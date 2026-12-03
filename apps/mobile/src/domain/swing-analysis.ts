/**
 * On-device swing analysis from a pose track (ticket 20): P1–P10 phases, OnForm anchors and
 * 2D biomechanics. Line-by-line port of `analyze_pose_track` in
 * `src/video-sync/benchmark/analyze_swing_mediapipe.py` (+ `golfer_scale.py`); parity is
 * checked on `fixtures/pose-tracks/` by `swing-analysis.test.ts`.
 *
 * The pose track itself (MediaPipe Pose Landmarker Full, per-frame landmarks + audio
 * envelope) comes from the Android module `modules/kinetra-pose`, 100 % on the phone.
 *
 * REQ-SYNC-003 audio impact cross-check · REQ-SYNC-009 automatic DTL / Face-On ·
 * REQ-SYNC-011 metric scale from the declared height (no height ⇒ no cm metric) ·
 * REQ-SYNC-012 lead side from handedness · REQ-SYNC-013 DTL address shaft line from the bag club.
 */
import type { CameraAngle, RealMediaPipeVideoData } from "./metric-catalog.ts";

type Pt = [number, number];

/** Payload of `KinetraPose.analyzeVideoAsync` (same shape as the Python `extract_pose_track`). */
export interface PoseTrack {
  version: 1;
  source?: string;
  model?: string;
  fps: number;
  width: number;
  height: number;
  total_frames: number;
  /** Detected frames only: `lm` = 33 landmarks flattened [x0, y0, …] in % of the frame (2 decimals). */
  frames: { i: number; lm: number[]; az: number | null }[];
  /** 10 ms RMS envelope of the 2.5–12 kHz band, null when the clip has no audio track. */
  audio_rms_10ms: number[] | null;
  benchmark?: Record<string, number | string>;
}

export interface SwingAnalysisContext {
  golferHeightCm?: number | null;
  handedness?: "right" | "left" | null;
  clubLengthIn?: number | null;
  clubLieDeg?: number | null;
}

/** Python 3 `round(x, nd)`: exact decimal value of the double, ties to even. */
export function pyRound(x: number, nd = 0): number {
  if (!Number.isFinite(x)) return x;
  const neg = x < 0;
  const s = Math.abs(x).toFixed(Math.min(100, nd + 60));
  const [ip, fp = ""] = s.split(".");
  const digits = ip + fp.slice(0, nd);
  const rest = fp.slice(nd);
  let up = false;
  if (rest[0] > "5") up = true;
  else if (rest[0] === "5") up = /[1-9]/.test(rest.slice(1)) || Number(digits[digits.length - 1]) % 2 === 1;
  const n = Number(BigInt(digits) + (up ? 1n : 0n)) / 10 ** nd;
  return neg ? -n : n;
}

// ---- numpy equivalents -------------------------------------------------------------------

function argmax(a: ArrayLike<number>): number {
  if (a.length === 0) throw new Error("argmax of an empty sequence");
  let k = 0;
  for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i;
  return k;
}
function argmin(a: ArrayLike<number>): number {
  if (a.length === 0) throw new Error("argmin of an empty sequence");
  let k = 0;
  for (let i = 1; i < a.length; i++) if (a[i] < a[k]) k = i;
  return k;
}
function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** numpy.percentile, default linear interpolation. */
function percentile(a: ArrayLike<number>, q: number): number {
  const s = Array.from(a).sort((x, y) => x - y);
  const pos = ((s.length - 1) * q) / 100;
  const lo = Math.floor(pos);
  const hi = Math.min(s.length - 1, lo + 1);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
/** numpy.convolve(a, [0.25, 0.5, 0.25], mode="same") (zero padded). */
function smooth3(a: Float64Array): Float64Array {
  const n = a.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? a[i - 1] : 0;
    const next = i < n - 1 ? a[i + 1] : 0;
    out[i] = 0.25 * prev + 0.5 * a[i] + 0.25 * next;
  }
  return out;
}
function ptp(a: ArrayLike<number>): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < a.length; i++) {
    lo = Math.min(lo, a[i]);
    hi = Math.max(hi, a[i]);
  }
  return hi - lo;
}
const deg = (r: number) => (r * 180) / Math.PI;
const int = Math.trunc;

// ---- golfer_scale.py ----------------------------------------------------------------------

const SHANK_TO_STATURE = 0.246;
const ADDRESS_SILHOUETTE_TO_STATURE = 0.86;
const HANDS_FROM_BUTT_IN = 3.0;

interface Frame {
  i: number;
  t: number;
  head: Pt;
  nose: Pt;
  l_sh: Pt;
  r_sh: Pt;
  sh_mid: Pt;
  l_elb: Pt;
  r_elb: Pt;
  l_wri: Pt;
  r_wri: Pt;
  hands: Pt;
  l_hip: Pt;
  r_hip: Pt;
  hip_mid: Pt;
  l_knee: Pt;
  r_knee: Pt;
  l_ank: Pt;
  r_ank: Pt;
  l_heel: Pt;
  r_heel: Pt;
  l_toe: Pt;
  r_toe: Pt;
  az_deg: number | null;
}
type Side = "l" | "r";
const key = <K extends string>(side: Side, part: K) => `${side}_${part}` as `${Side}_${K}`;

function toPx(p: Pt, w: number, h: number): Pt {
  return [(p[0] / 100) * w, (p[1] / 100) * h];
}
function distPx(a: Pt, b: Pt, w: number, h: number): number {
  const [ax, ay] = toPx(a, w, h);
  const [bx, by] = toPx(b, w, h);
  return Math.hypot(ax - bx, ay - by);
}

export interface MetricScale {
  method: "shank_anthropometric";
  golfer_height_cm: number;
  cm_per_px: number;
  shank_px: number;
  silhouette_cm_per_px: number;
  cross_check_disagreement: number;
  confidence: "ok" | "low";
}

function computeMetricScale(f: Frame, w: number, h: number, heightCm: number): MetricScale {
  const shankPx = Math.max(distPx(f.l_knee, f.l_ank, w, h), distPx(f.r_knee, f.r_ank, w, h));
  const cmPerPxShank = (SHANK_TO_STATURE * heightCm) / Math.max(shankPx, 1.0);
  const ankleYPx = (Math.max(f.l_ank[1], f.r_ank[1]) / 100) * h;
  const headYPx = (f.head[1] / 100) * h;
  const silhouettePx = Math.max(1.0, ankleYPx - headYPx);
  const cmPerPxSil = (ADDRESS_SILHOUETTE_TO_STATURE * heightCm) / silhouettePx;
  const disagreement = Math.abs(cmPerPxShank - cmPerPxSil) / cmPerPxSil;
  return {
    method: "shank_anthropometric",
    golfer_height_cm: pyRound(heightCm, 1),
    cm_per_px: pyRound(cmPerPxShank, 5),
    shank_px: pyRound(shankPx, 1),
    silhouette_cm_per_px: pyRound(cmPerPxSil, 5),
    cross_check_disagreement: pyRound(disagreement, 3),
    confidence: disagreement <= 0.2 ? "ok" : "low",
  };
}

function leadSide(handedness: SwingAnalysisContext["handedness"], f: Frame): Side {
  if (handedness === "right") return "l";
  if (handedness === "left") return "r";
  return f.l_ank[0] > f.r_ank[0] ? "l" : "r";
}
function targetSignX(lead: Side, f: Frame): number {
  const trail: Side = lead === "l" ? "r" : "l";
  return f[key(lead, "ank")][0] >= f[key(trail, "ank")][0] ? 1.0 : -1.0;
}
function ballSignX(f: Frame): number {
  return f.sh_mid[0] >= f.hip_mid[0] ? 1.0 : -1.0;
}

function shaftPlaneP1(f: Frame, w: number, h: number, cmPerPx: number, lengthIn: number, lieDeg: number) {
  const [hx, hy] = toPx(f.hands, w, h);
  const shaftCm = Math.max(0.0, (lengthIn - HANDS_FROM_BUTT_IN) * 2.54);
  const shaftPx = shaftCm / cmPerPx;
  const lie = (lieDeg * Math.PI) / 180;
  const sx = ballSignX(f);
  const cx = hx + sx * Math.cos(lie) * shaftPx;
  const cy = hy + Math.sin(lie) * shaftPx;
  const groundYPx = (Math.max(f.l_ank[1], f.r_ank[1]) / 100) * h;
  return {
    club_head: [pyRound((cx / w) * 100, 2), pyRound((cy / h) * 100, 2)] as Pt,
    hands: f.hands,
    shoulder: f.sh_mid,
    club_length_in: lengthIn,
    club_lie_deg: lieDeg,
    ground_gap_cm: pyRound((groundYPx - cy) * cmPerPx, 1),
    provenance: "TOLERANT_ESTIMATED" as const,
  };
}

// ---- analyze_swing_mediapipe.py -----------------------------------------------------------

function angle3pts(a: Pt, b: Pt, c: Pt): number {
  const ba = [a[0] - b[0], a[1] - b[1]];
  const bc = [c[0] - b[0], c[1] - b[1]];
  const n1 = Math.hypot(ba[0], ba[1]);
  const n2 = Math.hypot(bc[0], bc[1]);
  if (n1 < 1e-6 || n2 < 1e-6) return 180.0;
  const cos = Math.min(1, Math.max(-1, (ba[0] * bc[0] + ba[1] * bc[1]) / (n1 * n2)));
  return deg(Math.acos(cos));
}

/** Sharpest transient of the 10 ms RMS envelope, null below SNR 3.5 (REQ-SYNC-003). */
export function audioImpactS(rms: number[] | null | undefined, binS = 0.01): number | null {
  if (!rms || rms.length < 10) return null;
  const med = median(rms) + 1e-6;
  const peak = argmax(rms);
  if (rms[peak] / med < 3.5) return null;
  return pyRound(peak * binS, 3);
}

function frameFromLandmarks(i: number, t: number, lm: number[], az: number | null): Frame {
  const pt = (k: number): Pt => [lm[2 * k], lm[2 * k + 1]];
  const mid = (a: Pt, b: Pt): Pt => [pyRound((a[0] + b[0]) / 2, 2), pyRound((a[1] + b[1]) / 2, 2)];
  const nose = pt(0);
  const lEar = pt(7);
  const rEar = pt(8);
  const l_sh = pt(11);
  const r_sh = pt(12);
  const l_wri = pt(15);
  const r_wri = pt(16);
  const l_hip = pt(23);
  const r_hip = pt(24);
  return {
    i,
    t,
    head: [pyRound((nose[0] + lEar[0] + rEar[0]) / 3, 2), pyRound((nose[1] + lEar[1] + rEar[1]) / 3, 2)],
    nose,
    l_sh,
    r_sh,
    sh_mid: mid(l_sh, r_sh),
    l_elb: pt(13),
    r_elb: pt(14),
    l_wri,
    r_wri,
    hands: mid(l_wri, r_wri),
    l_hip,
    r_hip,
    hip_mid: mid(l_hip, r_hip),
    l_knee: pt(25),
    r_knee: pt(26),
    l_ank: pt(27),
    r_ank: pt(28),
    l_heel: pt(29),
    r_heel: pt(30),
    l_toe: pt(31),
    r_toe: pt(32),
    az_deg: az === null || az === undefined ? null : pyRound(az, 1),
  };
}

export type SwingAnalysis = RealMediaPipeVideoData & Record<string, unknown>;

/**
 * Full analysis of a pose track. Throws when fewer than 15 frames carry a pose (same contract
 * as the companion). Output = companion JSON + top-level `width`, `height`, `camera_angle`.
 */
export function analyzePoseTrack(track: PoseTrack, ctx: SwingAnalysisContext = {}): SwingAnalysis {
  const fps = Number(track.fps) || 30.0;
  const width = int(track.width);
  const height = int(track.height);
  const frames = track.frames.map((f) => frameFromLandmarks(f.i, pyRound(f.i / fps, 3), f.lm, f.az));
  if (frames.length < 15) {
    throw new Error(`Too few pose frames detected in ${track.source ?? "clip"}: ${frames.length}`);
  }

  const n = frames.length;
  const times = frames.map((f) => f.t);
  const speed = new Float64Array(n);
  const handsY = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    handsY[k] = frames[k].hands[1];
    const prevT = k === 0 ? times[0] - 1.0 / fps : times[k - 1];
    const dt = Math.max(times[k] - prevT, 1e-3);
    const prev = k === 0 ? frames[0].hands : frames[k - 1].hands;
    speed[k] = Math.hypot(frames[k].hands[0] - prev[0], frames[k].hands[1] - prev[1]) / dt;
  }
  const handsYSmooth = smooth3(handsY);
  const speedSmooth = smooth3(speed);

  const sLo = Math.max(5, int(n * 0.15));
  const sHi = Math.min(n - 4, int(n * 0.88));

  const peakSpdIdx = sLo + argmax(speedSmooth.subarray(sLo, sHi));
  const p4Lo = Math.max(2, int(peakSpdIdx - 2.2 * fps));
  const p4Hi = Math.max(p4Lo + 2, int(peakSpdIdx - 0.12 * fps));
  const p4 = p4Lo + argmin(handsYSmooth.subarray(p4Lo, p4Hi));

  let p4Trans = p4;
  const topY = handsYSmooth[p4];
  for (let k = p4; k < Math.min(n - 2, peakSpdIdx); k++) {
    if (handsYSmooth[k] <= topY + 2.5 && speedSmooth[k] < 18.0) p4Trans = k;
    else break;
  }

  const p7Lo = Math.min(n - 3, int(p4Trans + 0.16 * fps));
  const p7Hi = Math.min(n - 2, int(p4Trans + 0.72 * fps));
  const ySeg = handsYSmooth.slice(p7Lo, Math.max(p7Lo, p7Hi));
  const spSeg = speedSmooth.slice(p7Lo, Math.max(p7Lo, p7Hi));
  let p7: number;
  if (ySeg.length > 2) {
    const yMin = Math.min(...ySeg);
    const spMin = Math.min(...spSeg);
    const yR = ptp(ySeg) + 1e-6;
    const spR = ptp(spSeg) + 1e-6;
    const score = ySeg.map((y, k) => 0.45 * ((y - yMin) / yR) + 0.55 * ((spSeg[k] - spMin) / spR));
    p7 = p7Lo + argmax(score);
  } else {
    p7 = peakSpdIdx;
  }

  const audioPeakS = audioImpactS(track.audio_rms_10ms);
  let audioUsed = false;
  if (audioPeakS !== null && Math.abs(audioPeakS - frames[p7].t) <= 0.25) {
    p7 = argmin(times.map((t) => Math.abs(t - audioPeakS)));
    audioUsed = true;
  }

  let p1 = Math.max(0, int(p4 - 1.5 * fps));
  let takeaway = p1;
  const baseY = percentile(handsYSmooth.subarray(0, Math.max(5, p4)), 85);
  for (let k = p4 - 2; k > 1; k--) {
    if (handsYSmooth[k] >= baseY - 2.0 && speedSmooth[k] < 12.0) {
      takeaway = k;
      p1 = Math.max(0, k - int(0.25 * fps));
      break;
    }
  }

  const p2 = pyRound(takeaway + 0.3 * (p4 - takeaway));
  const p3 = pyRound(takeaway + 0.62 * (p4 - takeaway));
  const p5 = pyRound(p4Trans + 0.42 * (p7 - p4Trans));
  const p6 = pyRound(p4Trans + 0.72 * (p7 - p4Trans));
  const p8 = Math.min(n - 1, pyRound(p7 + 0.13 * fps));
  const p9 = Math.min(n - 1, pyRound(p7 + 0.35 * fps));
  const p10 = Math.min(n - 1, pyRound(p7 + 0.85 * fps));

  const azVals = frames
    .slice(Math.max(0, p1 - 5), Math.min(n, p1 + 6))
    .map((f) => f.az_deg)
    .filter((v): v is number => v !== null);
  const meanAz = azVals.length ? median(azVals) : 45.0;
  const fP1 = frames[p1];
  const fP7 = frames[p7];
  const fP8 = frames[p8];

  const shWidth2d = Math.abs(fP1.r_sh[0] - fP1.l_sh[0]);
  const ankleY = Math.max(fP1.l_ank[1], fP1.r_ank[1]);
  const bodyHPct = Math.max(25.0, ankleY - (fP1.head[1] - 5.0));
  const shRatio = shWidth2d / bodyHPct;
  let detected: CameraAngle;
  if (shRatio >= 0.17 || meanAz <= 30.0) detected = "face_on";
  else if (shRatio <= 0.13 || meanAz >= 60.0) detected = "dtl";
  else detected = meanAz < 45.0 ? "face_on" : "dtl";

  const heightCm = ctx.golferHeightCm || null;
  const scale = heightCm ? computeMetricScale(fP1, width, height, heightCm) : null;
  const cmPerPx = scale ? scale.cm_per_px : null;
  const cmDx = (a: number, b: number) => ((a - b) / 100) * width * (cmPerPx as number);

  const backswingMs = Math.max(250, pyRound((frames[p4].t - frames[takeaway].t) * 1000));
  const downswingMs = Math.max(160, pyRound((frames[p7].t - frames[p4Trans].t) * 1000));
  const tempoRatio = pyRound(backswingMs / downswingMs, 2);

  let headStabilityCm: number | null = null;
  if (cmPerPx) {
    const hdx = ((fP7.head[0] - fP1.head[0]) / 100) * width;
    const hdy = ((fP7.head[1] - fP1.head[1]) / 100) * height;
    headStabilityCm = pyRound(Math.hypot(hdx, hdy) * cmPerPx, 1);
  }

  const spineFromVertical = (f: Frame) => {
    const dx = ((f.sh_mid[0] - f.hip_mid[0]) / 100) * width;
    const dy = ((f.hip_mid[1] - f.sh_mid[1]) / 100) * height;
    return pyRound(deg(Math.atan2(dx, Math.max(1.0, dy))), 1);
  };
  const spineP1 = Math.abs(spineFromVertical(fP1));
  const spineP7 = Math.abs(spineFromVertical(fP7));

  const hipBackP1 = Math.min(fP1.l_hip[0], fP1.r_hip[0]) - 4.5;
  const toBall = ballSignX(fP1);
  const earlyExtensionCm = cmPerPx ? pyRound(Math.max(0.0, cmDx(fP7.hip_mid[0], fP1.hip_mid[0]) * toBall), 1) : null;

  const lead = leadSide(ctx.handedness ?? null, fP1);
  const trail: Side = lead === "l" ? "r" : "l";
  const signTarget = targetSignX(lead, fP1);
  const leadAnkX = fP1[key(lead, "ank")][0];
  const trailHipX = fP1[key(trail, "hip")][0] - 2.5 * signTarget;
  const leadWallX = pyRound(leadAnkX + 2.5 * signTarget, 2);
  const leadHipP1X = fP1[key(lead, "hip")][0];
  const leadHipP7X = fP7[key(lead, "hip")][0];
  const pelvicShiftCm = cmPerPx ? pyRound(cmDx(leadHipP7X, leadHipP1X) * signTarget, 1) : null;
  const hipToWallCm = cmPerPx ? pyRound(cmDx(leadHipP7X, leadWallX) * signTarget, 1) : null;

  const shaftPlane =
    cmPerPx && ctx.clubLengthIn && ctx.clubLieDeg && detected === "dtl"
      ? shaftPlaneP1(fP1, width, height, cmPerPx, ctx.clubLengthIn, ctx.clubLieDeg)
      : null;

  const tiltDeg = (a: Pt, b: Pt) => {
    const [ax, ay] = toPx(a, width, height);
    const [bx, by] = toPx(b, width, height);
    return pyRound(Math.abs(deg(Math.atan2(ay - by, Math.abs(ax - bx) + 1e-6))), 1);
  };

  const leadArmExtP8 = pyRound(
    angle3pts(
      toPx(fP8[key(lead, "sh")], width, height),
      toPx(fP8[key(lead, "elb")], width, height),
      toPx(fP8[key(lead, "wri")], width, height)
    ),
    1
  );

  const range = (a: number, b: number) => frames.slice(a, b + 1).map((f) => f.hands);
  const t = (k: number) => frames[k].t;

  return {
    model: track.model ?? "pose_landmarker_full.task (FP16 mobile)",
    fps: pyRound(fps, 2),
    resolution: `${width}x${height}`,
    width,
    height,
    total_frames: int(track.total_frames),
    detected_frames: n,
    benchmark: track.benchmark ?? {},
    camera_angle: detected,
    camera_angle_auto: {
      role: detected,
      torso_azimuth_deg: pyRound(meanAz, 1),
      shoulder_height_ratio: pyRound(shRatio, 3),
    },
    audio_impact_s: audioPeakS,
    audio_sync_used: audioUsed,
    phases_s: {
      P1: t(p1),
      P2: t(p2),
      P3: t(p3),
      P4: t(p4),
      P5: t(p5),
      P6: t(p6),
      P7: t(p7),
      P8: t(p8),
      P9: t(p9),
      P10: t(p10),
    },
    anchors: {
      tush_line_x: pyRound(hipBackP1, 2),
      head_p1: fP1.head,
      hands_p1: fP1.hands,
      lead_wall_x: leadWallX,
      trail_hip_x: pyRound(trailHipX, 2),
      feet_p1: [fP1.r_ank, fP1.l_ank],
      shoulders_p1: [fP1.r_sh, fP1.l_sh],
    },
    golfer_scale: scale,
    handedness_used: ctx.handedness ?? "inferred",
    lead_side: lead === "l" ? "left" : "right",
    shaft_plane_p1: shaftPlane,
    metrics: {
      tempo_ratio: tempoRatio,
      backswing_ms: backswingMs,
      downswing_ms: downswingMs,
      early_extension_cm: earlyExtensionCm,
      spine_p1_deg: spineP1,
      spine_p7_deg: spineP7,
      spine_delta_deg: pyRound(spineP7 - spineP1, 1),
      head_stability_cm: headStabilityCm,
      pelvic_shift_cm: pelvicShiftCm,
      hip_to_lead_wall_cm: hipToWallCm,
      shoulder_tilt_p7_deg: tiltDeg(fP7.l_sh, fP7.r_sh),
      hip_tilt_p7_deg: tiltDeg(fP7.l_hip, fP7.r_hip),
      lead_arm_ext_p8_deg: leadArmExtP8,
    },
    hand_path_back: range(takeaway, p4),
    hand_path_down: range(p4, p8),
    frames: frames.map((f) => ({
      t: f.t,
      head: f.head,
      l_sh: f.l_sh,
      r_sh: f.r_sh,
      sh_mid: f.sh_mid,
      l_elb: f.l_elb,
      r_elb: f.r_elb,
      hands: f.hands,
      l_wri: f.l_wri,
      r_wri: f.r_wri,
      l_hip: f.l_hip,
      r_hip: f.r_hip,
      hip_mid: f.hip_mid,
      l_ank: f.l_ank,
      r_ank: f.r_ank,
    })),
  };
}

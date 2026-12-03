#!/usr/bin/env python3
"""
Kinetra — Real On-Device Vision Benchmark (`MediaPipe Pose Landmarker Full` FP16)
Runs the exact mobile model (`pose_landmarker_full.task`, ~9.4 MB) on local swing videos,
auto-detects camera angle (DTL / Face-On, REQ-SYNC-009), auto-indexes P1..P10 phases,
extracts real frame-by-frame 2D coordinates for all OnForm-style marks, and computes
physically scaled biomechanical metrics for `coach-engine`.
"""

import json
import math
import os
import subprocess
import sys
import time
from pathlib import Path
import numpy as np
import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision
from golfer_scale import (
    to_px,
    ball_sign_x,
    compute_metric_scale,
    lead_side,
    shaft_plane_p1,
    target_sign_x,
)


def angle_3pts(a, b, c):
    """Interior angle in degrees at vertex b between rays b->a and b->c."""
    ba = np.array([a[0] - b[0], a[1] - b[1]], dtype=float)
    bc = np.array([c[0] - b[0], c[1] - b[1]], dtype=float)
    n1, n2 = np.linalg.norm(ba), np.linalg.norm(bc)
    if n1 < 1e-6 or n2 < 1e-6:
        return 180.0
    cos_v = np.clip(np.dot(ba, bc) / (n1 * n2), -1.0, 1.0)
    return float(math.degrees(math.acos(cos_v)))


def audio_rms_envelope(video_path: str):
    """Mono 48 kHz PCM via ffmpeg, 2.5-12 kHz band, 10 ms RMS envelope (REQ-SYNC-003). None if no audio."""
    try:
        cmd = [
            "ffmpeg", "-v", "error", "-i", video_path,
            "-vn", "-ac", "1", "-ar", "48000",
            "-af", "highpass=f=2500,lowpass=f=12000",
            "-f", "s16le", "-"
        ]
        raw = subprocess.check_output(cmd, stderr=subprocess.DEVNULL, timeout=15)
        if len(raw) < 4800:
            return None
        samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        win = 480
        n_bins = len(samples) // win
        if n_bins < 1:
            return None
        rms = np.sqrt(np.mean(samples[: n_bins * win].reshape(n_bins, win) ** 2, axis=1))
        return [float(v) for v in rms]
    except Exception:
        return None


def audio_impact_s(rms, bin_s=0.01):
    """Sharpest transient of the 10 ms RMS envelope, None below SNR 3.5 (REQ-SYNC-003)."""
    if rms is None or len(rms) < 10:
        return None
    rms = np.asarray(rms, dtype=float)
    med = float(np.median(rms)) + 1e-6
    peak_idx = int(np.argmax(rms))
    snr = float(rms[peak_idx] / med)
    if snr < 3.5:
        return None
    return round(peak_idx * bin_s, 3)


POSE_MODEL_NAME = "pose_landmarker_full.task (FP16 mobile)"


def extract_pose_track(video_path: str, model_path: str):
    """
    Pose track of a clip: per detected frame the 33 MediaPipe landmarks in % of the frame
    (2 decimals) and the 3D torso azimuth, plus the audio RMS envelope. This is the exact
    payload the on-device module (`apps/mobile/modules/kinetra-pose`) returns, so the
    post-processing (`analyze_pose_track`, ported to `swing-analysis.ts`) is shared.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    base_options = mp_python.BaseOptions(model_asset_path=model_path)
    options = mp_vision.PoseLandmarkerOptions(
        base_options=base_options,
        running_mode=mp_vision.RunningMode.VIDEO,
        num_poses=1,
        min_pose_detection_confidence=0.45,
        min_pose_presence_confidence=0.45,
        min_tracking_confidence=0.45,
    )

    frames = []
    infer_ms_list = []
    with mp_vision.PoseLandmarker.create_from_options(options) as landmarker:
        frame_idx = 0
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            ts_ms = int(round((frame_idx / fps) * 1000.0))
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

            t0 = time.perf_counter()
            result = landmarker.detect_for_video(mp_img, ts_ms)
            infer_ms_list.append((time.perf_counter() - t0) * 1000.0)

            if result.pose_landmarks and len(result.pose_landmarks) > 0:
                lm = result.pose_landmarks[0]
                flat = []
                for p in lm[:33]:
                    flat.append(round(float(p.x) * 100.0, 2))
                    flat.append(round(float(p.y) * 100.0, 2))
                # 3D torso azimuth for automatic DTL vs Face-On classification (REQ-SYNC-009)
                az_deg = None
                if result.pose_world_landmarks and len(result.pose_world_landmarks) > 0:
                    wlm = result.pose_world_landmarks[0]
                    dx = abs(wlm[12].x - wlm[11].x)
                    dz = abs(wlm[12].z - wlm[11].z)
                    az_deg = math.degrees(math.atan2(dz, dx + 1e-6))
                frames.append({"i": frame_idx, "lm": flat, "az": az_deg})
            frame_idx += 1
    cap.release()

    return {
        "version": 1,
        "source": os.path.basename(video_path),
        "model": POSE_MODEL_NAME,
        "fps": fps,
        "width": width,
        "height": height,
        "total_frames": total_frames,
        "frames": frames,
        "audio_rms_10ms": audio_rms_envelope(video_path),
        "benchmark": {
            "mean_inference_ms": round(float(np.mean(infer_ms_list)), 1) if infer_ms_list else 0.0,
            "p95_inference_ms": round(float(np.percentile(infer_ms_list, 95)), 1) if infer_ms_list else 0.0,
            "total_pass_s": round(float(np.sum(infer_ms_list)) / 1000.0, 2),
        },
    }


def analyze_video(
    video_path: str,
    model_path: str,
    golfer_height_cm: float | None = None,
    handedness: str | None = None,
    club_length_in: float | None = None,
    club_lie_deg: float | None = None,
):
    track = extract_pose_track(video_path, model_path)
    return analyze_pose_track(
        track,
        golfer_height_cm=golfer_height_cm,
        handedness=handedness,
        club_length_in=club_length_in,
        club_lie_deg=club_lie_deg,
    )


def _frame_from_landmarks(i, t, flat, az_deg):
    def pt(k):
        return [flat[2 * k], flat[2 * k + 1]]

    nose = pt(0)
    l_ear, r_ear = pt(7), pt(8)
    l_sh, r_sh = pt(11), pt(12)
    l_elb, r_elb = pt(13), pt(14)
    l_wri, r_wri = pt(15), pt(16)
    l_hip, r_hip = pt(23), pt(24)
    l_knee, r_knee = pt(25), pt(26)
    l_ank, r_ank = pt(27), pt(28)
    l_heel, r_heel = pt(29), pt(30)
    l_toe, r_toe = pt(31), pt(32)
    head = [
        round((nose[0] + l_ear[0] + r_ear[0]) / 3.0, 2),
        round((nose[1] + l_ear[1] + r_ear[1]) / 3.0, 2),
    ]
    sh_mid = [round((l_sh[0] + r_sh[0]) / 2.0, 2), round((l_sh[1] + r_sh[1]) / 2.0, 2)]
    hip_mid = [round((l_hip[0] + r_hip[0]) / 2.0, 2), round((l_hip[1] + r_hip[1]) / 2.0, 2)]
    hands = [round((l_wri[0] + r_wri[0]) / 2.0, 2), round((l_wri[1] + r_wri[1]) / 2.0, 2)]
    return {
        "i": i,
        "t": t,
        "head": head,
        "nose": nose,
        "l_sh": l_sh, "r_sh": r_sh, "sh_mid": sh_mid,
        "l_elb": l_elb, "r_elb": r_elb,
        "l_wri": l_wri, "r_wri": r_wri, "hands": hands,
        "l_hip": l_hip, "r_hip": r_hip, "hip_mid": hip_mid,
        "l_knee": l_knee, "r_knee": r_knee,
        "l_ank": l_ank, "r_ank": r_ank,
        "l_heel": l_heel, "r_heel": r_heel,
        "l_toe": l_toe, "r_toe": r_toe,
        "az_deg": round(az_deg, 1) if az_deg is not None else None,
    }


def analyze_pose_track(
    track,
    golfer_height_cm: float | None = None,
    handedness: str | None = None,
    club_length_in: float | None = None,
    club_lie_deg: float | None = None,
):
    """
    Swing analysis from a pose track (P1–P10, anchors, 2D metrics). Mirrored line by line in
    `apps/mobile/src/domain/swing-analysis.ts` (parity test on `fixtures/pose-tracks/`).
    golfer_height_cm: declared stature from the golfer profile (REQ-SYNC-011). Without it no
    centimetre metric is produced (None) — angles, tempo and phases are scale-free.
    handedness: "right" | "left" from the profile (REQ-SYNC-012); inferred from ankles if None.
    club_length_in / club_lie_deg: active club from the golfer's bag (REQ-SYNC-013).
    """
    fps = float(track["fps"]) or 30.0
    width = int(track["width"])
    height = int(track["height"])
    total_frames = int(track["total_frames"])
    frames_out = [
        _frame_from_landmarks(f["i"], round(f["i"] / fps, 3), f["lm"], f["az"]) for f in track["frames"]
    ]
    world_azimuths = [f["az"] for f in track["frames"] if f["az"] is not None]
    video_path = track.get("source", "")

    if len(frames_out) < 15:
        raise RuntimeError(f"Too few pose frames detected in {video_path}: {len(frames_out)}")

    # Compute hands velocity (percent/sec)
    n = len(frames_out)
    hands_xy = np.array([f["hands"] for f in frames_out], dtype=float)
    times = np.array([f["t"] for f in frames_out], dtype=float)
    dt = np.maximum(np.diff(times, prepend=times[0] - (1.0 / fps)), 1e-3)
    dxy = np.diff(hands_xy, axis=0, prepend=hands_xy[0:1])
    speed = np.linalg.norm(dxy, axis=1) / dt
    # Light 3-frame smoothing on hands Y and speed
    kernel = np.array([0.25, 0.5, 0.25])
    hands_y_smooth = np.convolve(hands_xy[:, 1], kernel, mode="same")
    speed_smooth = np.convolve(speed, kernel, mode="same")

    # 1. Detect Impact (P7) via peak downswing speed (hands descending then accelerating through bottom)
    # Ignore first 15% and last 12% of clip for impact search
    s_lo = max(5, int(n * 0.15))
    s_hi = min(n - 4, int(n * 0.88))

    # Search P4 (Top of Backswing): highest hands (minimum y) before the fastest downswing region
    peak_spd_idx = s_lo + int(np.argmax(speed_smooth[s_lo:s_hi]))
    p4_lo = max(2, int(peak_spd_idx - 2.2 * fps))
    p4_hi = max(p4_lo + 2, int(peak_spd_idx - 0.12 * fps))
    p4_idx = p4_lo + int(np.argmin(hands_y_smooth[p4_lo:p4_hi]))

    # Find end-of-pause at top (transition start) so downswing_ms reflects true acceleration
    p4_trans_idx = p4_idx
    top_y = hands_y_smooth[p4_idx]
    for k in range(p4_idx, min(n - 2, peak_spd_idx)):
        if hands_y_smooth[k] <= top_y + 2.5 and speed_smooth[k] < 18.0:
            p4_trans_idx = k
        else:
            break

    # Search P7 (Impact): lowest hands Y + peak downswing speed right after transition
    p7_lo = min(n - 3, int(p4_trans_idx + 0.16 * fps))
    p7_hi = min(n - 2, int(p4_trans_idx + 0.72 * fps))
    y_seg = hands_y_smooth[p7_lo:p7_hi]
    sp_seg = speed_smooth[p7_lo:p7_hi]
    if len(y_seg) > 2:
        y_norm = (y_seg - np.min(y_seg)) / (np.ptp(y_seg) + 1e-6)
        sp_norm = (sp_seg - np.min(sp_seg)) / (np.ptp(sp_seg) + 1e-6)
        p7_idx = p7_lo + int(np.argmax(0.45 * y_norm + 0.55 * sp_norm))
    else:
        p7_idx = peak_spd_idx

    # Audio cross-check (REQ-SYNC-003)
    audio_peak_s = audio_impact_s(track.get("audio_rms_10ms"))
    audio_used = False
    if audio_peak_s is not None and abs(audio_peak_s - frames_out[p7_idx]["t"]) <= 0.25:
        p7_idx = int(np.argmin(np.abs(times - audio_peak_s)))
        audio_used = True

    # Detect Takeaway start & Address (P1): walk backward from P4 until hands stabilize near bottom
    p1_idx = max(0, int(p4_idx - 1.5 * fps))
    takeaway_idx = p1_idx
    base_y = float(np.percentile(hands_y_smooth[: max(5, p4_idx)], 85))
    for k in range(p4_idx - 2, 1, -1):
        if hands_y_smooth[k] >= base_y - 2.0 and speed_smooth[k] < 12.0:
            takeaway_idx = k
            p1_idx = max(0, k - int(0.25 * fps))
            break

    # Derived P2, P3, P5, P6, P8, P9, P10
    p2_idx = int(round(takeaway_idx + 0.30 * (p4_idx - takeaway_idx)))
    p3_idx = int(round(takeaway_idx + 0.62 * (p4_idx - takeaway_idx)))
    p5_idx = int(round(p4_trans_idx + 0.42 * (p7_idx - p4_trans_idx)))
    p6_idx = int(round(p4_trans_idx + 0.72 * (p7_idx - p4_trans_idx)))
    p8_idx = min(n - 1, int(round(p7_idx + 0.13 * fps)))
    p9_idx = min(n - 1, int(round(p7_idx + 0.35 * fps)))
    p10_idx = min(n - 1, int(round(p7_idx + 0.85 * fps)))

    # Classify camera role (REQ-SYNC-009) during P1 address window
    p1_window = frames_out[max(0, p1_idx - 5): min(n, p1_idx + 6)]
    az_vals = [f["az_deg"] for f in p1_window if f["az_deg"] is not None]
    mean_az = float(np.median(az_vals)) if az_vals else 45.0
    # Also check 2D shoulder width vs body height (robust fallback for 2D video!)
    f_p1 = frames_out[p1_idx]
    f_p4 = frames_out[p4_idx]
    f_p6 = frames_out[p6_idx]
    f_p7 = frames_out[p7_idx]
    f_p8 = frames_out[p8_idx]
    f_p10 = frames_out[p10_idx]

    sh_width_2d = abs(f_p1["r_sh"][0] - f_p1["l_sh"][0])
    ankle_y = max(f_p1["l_ank"][1], f_p1["r_ank"][1])
    body_h_pct = max(25.0, ankle_y - (f_p1["head"][1] - 5.0))
    sh_ratio = sh_width_2d / body_h_pct
    if sh_ratio >= 0.17 or mean_az <= 30.0:
        detected_angle = "face_on"
    elif sh_ratio <= 0.13 or mean_az >= 60.0:
        detected_angle = "dtl"
    else:
        detected_angle = "face_on" if mean_az < 45.0 else "dtl"

    # REQ-SYNC-011 — metric scale from the declared golfer height (isotropic pixels, shank ratio)
    scale = compute_metric_scale(f_p1, width, height, golfer_height_cm) if golfer_height_cm else None
    cm_per_px = scale["cm_per_px"] if scale else None

    def cm_dx(a_pct_x, b_pct_x):
        return (a_pct_x - b_pct_x) / 100.0 * width * cm_per_px

    # Compute REAL biomechanical metrics
    # Tempo (Backswing: takeaway -> P4, Downswing: P4 transition -> P7)
    backswing_ms = max(250, int(round((frames_out[p4_idx]["t"] - frames_out[takeaway_idx]["t"]) * 1000.0)))
    downswing_ms = max(160, int(round((frames_out[p7_idx]["t"] - frames_out[p4_trans_idx]["t"]) * 1000.0)))
    tempo_ratio = round(backswing_ms / downswing_ms, 2)

    # Head displacement P1 -> P7 (cm, isotropic pixels)
    head_stability_cm = None
    if cm_per_px:
        hdx = (f_p7["head"][0] - f_p1["head"][0]) / 100.0 * width
        hdy = (f_p7["head"][1] - f_p1["head"][1]) / 100.0 * height
        head_stability_cm = round(math.hypot(hdx, hdy) * cm_per_px, 1)

    # Spine tilt from vertical (DTL forward bend, Face-On lateral tilt) — angles in pixel space
    def spine_angle_from_vertical(f):
        dx = (f["sh_mid"][0] - f["hip_mid"][0]) / 100.0 * width
        dy = (f["hip_mid"][1] - f["sh_mid"][1]) / 100.0 * height
        return round(math.degrees(math.atan2(dx, max(1.0, dy))), 1)

    spine_p1_deg = abs(spine_angle_from_vertical(f_p1))
    spine_p7_deg = abs(spine_angle_from_vertical(f_p7))

    # DTL Tush Line & Early Extension: hip_mid moving TOWARDS the ball from P1 to P7
    hip_back_p1 = min(f_p1["l_hip"][0], f_p1["r_hip"][0]) - 4.5
    to_ball = ball_sign_x(f_p1)
    early_extension_cm = (
        round(max(0.0, cm_dx(f_p7["hip_mid"][0], f_p1["hip_mid"][0]) * to_ball), 1) if cm_per_px else None
    )

    # REQ-SYNC-012 — lead side from declared handedness (Face-On Lead Ankle Wall, Pelvic Shift)
    lead = lead_side(handedness, f_p1)
    trail = "r" if lead == "l" else "l"
    lead_is_left = lead == "l"
    sign_target = target_sign_x(lead, f_p1)
    lead_ank_x = f_p1[f"{lead}_ank"][0]
    trail_hip_x = f_p1[f"{trail}_hip"][0] - 2.5 * sign_target
    lead_wall_x = round(lead_ank_x + 2.5 * sign_target, 2)
    lead_hip_p1_x = f_p1[f"{lead}_hip"][0]
    lead_hip_p7_x = f_p7[f"{lead}_hip"][0]
    pelvic_shift_cm = round(cm_dx(lead_hip_p7_x, lead_hip_p1_x) * sign_target, 1) if cm_per_px else None
    hip_to_wall_cm = round(cm_dx(lead_hip_p7_x, lead_wall_x) * sign_target, 1) if cm_per_px else None

    # REQ-SYNC-013 — DTL address shaft line from the golfer's own club (length + lie)
    shaft_plane = None
    if cm_per_px and club_length_in and club_lie_deg and detected_angle == "dtl":
        shaft_plane = shaft_plane_p1(f_p1, width, height, cm_per_px, club_length_in, club_lie_deg)

    # Face-On Shoulder & Hip Tilt at P7 (pixel space: x and y are normalised on different axes)
    def tilt_deg(a, b):
        ax, ay = to_px(a, width, height)
        bx, by = to_px(b, width, height)
        return round(abs(math.degrees(math.atan2(ay - by, abs(ax - bx) + 1e-6))), 1)

    shoulder_tilt_p7_deg = tilt_deg(f_p7["l_sh"], f_p7["r_sh"])
    hip_tilt_p7_deg = tilt_deg(f_p7["l_hip"], f_p7["r_hip"])

    # Lead Arm Extension at P8 (shoulder - elbow - wrist), lead side from handedness
    lead_arm_ext_p8_deg = round(
        angle_3pts(
            to_px(f_p8[f"{lead}_sh"], width, height),
            to_px(f_p8[f"{lead}_elb"], width, height),
            to_px(f_p8[f"{lead}_wri"], width, height),
        ),
        1,
    )

    # Real Hand Path polylines (P1 -> P4 backswing, P4 -> P8 downswing)
    hand_path_back = [frames_out[k]["hands"] for k in range(takeaway_idx, p4_idx + 1)]
    hand_path_down = [frames_out[k]["hands"] for k in range(p4_idx, p8_idx + 1)]

    # Compact per-frame landmarks for smooth browser rendering (~40 KB)
    compact_frames = [
        {
            "t": f["t"],
            "head": f["head"],
            "l_sh": f["l_sh"], "r_sh": f["r_sh"], "sh_mid": f["sh_mid"],
            "l_elb": f["l_elb"], "r_elb": f["r_elb"],
            "hands": f["hands"],
            "l_wri": f["l_wri"], "r_wri": f["r_wri"],
            "l_hip": f["l_hip"], "r_hip": f["r_hip"], "hip_mid": f["hip_mid"],
            "l_ank": f["l_ank"], "r_ank": f["r_ank"],
        }
        for f in frames_out
    ]

    return {
        "video_file": video_path,
        "model": track.get("model", POSE_MODEL_NAME),
        "fps": round(fps, 2),
        "resolution": f"{width}x{height}",
        "total_frames": total_frames,
        "detected_frames": len(frames_out),
        "benchmark": track.get("benchmark", {}),
        "camera_angle_auto": {
            "role": detected_angle,
            "torso_azimuth_deg": round(mean_az, 1),
            "shoulder_height_ratio": round(sh_ratio, 3),
        },
        "audio_impact_s": audio_peak_s,
        "audio_sync_used": audio_used,
        "phases_s": {
            "P1": frames_out[p1_idx]["t"],
            "P2": frames_out[p2_idx]["t"],
            "P3": frames_out[p3_idx]["t"],
            "P4": frames_out[p4_idx]["t"],
            "P5": frames_out[p5_idx]["t"],
            "P6": frames_out[p6_idx]["t"],
            "P7": frames_out[p7_idx]["t"],
            "P8": frames_out[p8_idx]["t"],
            "P9": frames_out[p9_idx]["t"],
            "P10": frames_out[p10_idx]["t"],
        },
        "anchors": {
            "tush_line_x": round(hip_back_p1, 2),
            "head_p1": f_p1["head"],
            "hands_p1": f_p1["hands"],
            "lead_wall_x": lead_wall_x,
            "trail_hip_x": round(trail_hip_x, 2),
            "feet_p1": [f_p1["r_ank"], f_p1["l_ank"]],
            "shoulders_p1": [f_p1["r_sh"], f_p1["l_sh"]],
        },
        "golfer_scale": scale,
        "handedness_used": handedness or "inferred",
        "lead_side": "left" if lead_is_left else "right",
        "shaft_plane_p1": shaft_plane,
        "metrics": {
            "tempo_ratio": tempo_ratio,
            "backswing_ms": backswing_ms,
            "downswing_ms": downswing_ms,
            "early_extension_cm": early_extension_cm,
            "spine_p1_deg": spine_p1_deg,
            "spine_p7_deg": spine_p7_deg,
            "spine_delta_deg": round(spine_p7_deg - spine_p1_deg, 1),
            "head_stability_cm": head_stability_cm,
            "pelvic_shift_cm": pelvic_shift_cm,
            "hip_to_lead_wall_cm": hip_to_wall_cm,
            "shoulder_tilt_p7_deg": shoulder_tilt_p7_deg,
            "hip_tilt_p7_deg": hip_tilt_p7_deg,
            "lead_arm_ext_p8_deg": lead_arm_ext_p8_deg,
        },
        "hand_path_back": hand_path_back,
        "hand_path_down": hand_path_down,
        "frames": compact_frames,
    }


def main():
    root = Path(__file__).resolve().parents[3]
    model_path = root / ".venv-ai/models/pose_landmarker_full.task"
    videos_dir = root / "fixtures/videos"
    out_path = videos_dir / "analysis/real_mediapipe_analysis.json"

    targets = {
        "dtl": videos_dir / "i7 back view.mov",
        "face_on": videos_dir / "i7 front view.mov",
        "face_on_ref": videos_dir / "6 iron.mov",
    }

    report = {
        "generated_at_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "model_file": str(model_path.name),
        "videos": {},
    }

    for key, vpath in targets.items():
        if not vpath.exists():
            print(f"[SKIP] Missing {vpath}", file=sys.stderr)
            continue
        print(f"Analyzing {key}: {vpath.name} ...")
        res = analyze_video(str(vpath), str(model_path))
        report["videos"][key] = res
        m = res["metrics"]
        ph = res["phases_s"]
        b = res["benchmark"]
        print(
            f"  -> angle={res['camera_angle_auto']['role']} (az={res['camera_angle_auto']['torso_azimuth_deg']}°) "
            f"| P1={ph['P1']}s P4={ph['P4']}s P7={ph['P7']}s (audio={res['audio_impact_s']}s) "
            f"| tempo={m['tempo_ratio']}:1 | EE={m['early_extension_cm']}cm | shift={m['pelvic_shift_cm']}cm "
            f"| wallGap={m['hip_to_lead_wall_cm']}cm | spine={m['spine_p1_deg']}->{m['spine_p7_deg']}° "
            f"| head={m['head_stability_cm']}cm | armP8={m['lead_arm_ext_p8_deg']}° "
            f"| {b['mean_inference_ms']}ms/frame"
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False)
    print(f"Saved real MediaPipe JSON ({out_path.stat().st_size // 1024} KB) -> {out_path}")


if __name__ == "__main__":
    main()

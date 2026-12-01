#!/usr/bin/env python3
"""
Mesures supplémentaires (adresse, poids, rotations 3D, séquence, poignets, coude arrière, club au sommet).
Toutes locales : MediaPipe Pose / Hand / Segmenter + OpenCV.
Les poses sont mises en cache (.npz) pour ne pas relancer le modèle à chaque rendu.
"""
import math
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision

import render_examples as R

NOSE, L_SH, R_SH, L_EL, R_EL, L_WR, R_WR = R.NOSE, R.L_SH, R.R_SH, R.L_EL, R.R_EL, R.L_WR, R.R_WR
L_HIP, R_HIP, L_KN, R_KN, L_AN, R_AN = R.L_HIP, R.R_HIP, R.L_KN, R.R_KN, R.L_AN, R.R_AN
L_PINKY, R_PINKY, L_INDEX, R_INDEX = 17, 18, 19, 20


# ---------------------------------------------------------------- cache pose
def load_video(path, cache_dir):
    frames, fps = R.read_frames(path)
    c = Path(cache_dir) / (Path(path).stem.replace(" ", "_") + "_pose.npz")
    if c.exists():
        d = np.load(c)
        P, W = d["P"], d["W"]
    else:
        P, W = R.run_pose(frames, fps)
        np.savez(c, P=P, W=W)
    ph, _ = R.phases(P, fps)
    return frames, fps, P, W, ph


def load_seg(frames, path, cache_dir):
    c = Path(cache_dir) / (Path(path).stem.replace(" ", "_") + "_seg.npz")
    if c.exists():
        m = np.load(c)["M"]
        return {i: m[i] for i in range(len(m))}
    seg = R.run_segmentation(frames, range(len(frames)))
    np.savez_compressed(c, M=np.array([seg[i] for i in range(len(frames))]))
    return seg


# ---------------------------------------------------------------- centre de masse (modèle segmentaire, Winter)
def com_2d(Pi):
    p = lambda j: Pi[j, :2]
    shm, hpm = (p(L_SH) + p(R_SH)) / 2, (p(L_HIP) + p(R_HIP)) / 2
    parts = [
        (0.081, p(NOSE)),
        (0.497, shm + (hpm - shm) * 0.5),
        (0.028, p(L_SH) + (p(L_EL) - p(L_SH)) * 0.436), (0.028, p(R_SH) + (p(R_EL) - p(R_SH)) * 0.436),
        (0.022, p(L_EL) + (p(L_WR) - p(L_EL)) * 0.6), (0.022, p(R_EL) + (p(R_WR) - p(R_EL)) * 0.6),
        (0.100, p(L_HIP) + (p(L_KN) - p(L_HIP)) * 0.433), (0.100, p(R_HIP) + (p(R_KN) - p(R_HIP)) * 0.433),
        (0.061, p(L_KN) + (p(L_AN) - p(L_KN)) * 0.5), (0.061, p(R_KN) + (p(R_AN) - p(R_KN)) * 0.5),
    ]
    m = sum(w for w, _ in parts)
    return sum(w * x for w, x in parts) / m


def weight_lead_pct(Pi, lead_ankle_x, trail_ankle_x):
    c = com_2d(Pi)
    return float(np.clip((c[0] - trail_ankle_x) / (lead_ankle_x - trail_ankle_x), 0, 1) * 100)


# ---------------------------------------------------------------- balle (face-on)
def detect_ball(frames, P, ph):
    h, w = frames[0].shape[:2]
    p1 = ph["P1"]
    la, ta = P[p1, L_AN, :2], P[p1, R_AN, :2]
    feet_y = max(la[1], ta[1])
    xmin, xmax = min(la[0], ta[0]) - 60, max(la[0], ta[0]) + 60
    scale = R.px_per_cm(P, p1)
    r_exp = 2.13 * scale
    cands = []
    for i in range(ph["P3"], ph["P4"] + 1):
        hsv = cv2.cvtColor(frames[i], cv2.COLOR_BGR2HSV)
        m = ((hsv[..., 2] > 185) & (hsv[..., 1] < 60)).astype(np.uint8) * 255
        m[: int(feet_y - 4 * r_exp), :] = 0
        m[:, : max(0, int(xmin))] = 0
        m[:, int(min(w, xmax)):] = 0
        cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in cnts:
            a = cv2.contourArea(c)
            if a < 8:
                continue
            (x, y), r = cv2.minEnclosingCircle(c)
            circ = a / (math.pi * r * r + 1e-6)
            if 0.45 * r_exp < r < 2.2 * r_exp and circ > 0.42:
                cands.append((x, y, r))
    if not cands:
        return None
    c = np.median(np.array(cands), axis=0)
    return {"xy": (float(c[0]), float(c[1])), "r": float(c[2])}


# ---------------------------------------------------------------- shaft à l'arrêt (adresse / sommet)
def detect_shaft_static(frame, hands, near_pt=None, min_len=60, max_from_hands=30):
    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    e = cv2.Canny(cv2.GaussianBlur(g, (3, 3), 0), 40, 120)
    lines = cv2.HoughLinesP(e, 1, np.pi / 360, 25, minLineLength=min_len, maxLineGap=8)
    best, bl = None, 0
    if lines is None:
        return None
    for x1, y1, x2, y2 in lines.reshape(-1, 4):
        a, b = np.array([x1, y1], float), np.array([x2, y2], float)
        d = b - a
        L = np.linalg.norm(d)
        dist = abs(R.cross2(d / L, np.asarray(hands, float) - a))
        if dist > max_from_hands:
            continue
        if near_pt is not None:
            dn = min(np.linalg.norm(a - near_pt), np.linalg.norm(b - near_pt))
            if dn > 60:
                continue
        if L > bl:
            best, bl = (a, b), L
    return best


# ---------------------------------------------------------------- rotations 3D (vue du dessus)
def yaw_series(W, a, b):
    v = W[:, a, :] - W[:, b, :]
    yaw = np.degrees(np.arctan2(v[:, 2], v[:, 0]))
    return np.degrees(np.unwrap(np.radians(yaw)))


def rotations(W, ph):
    p1 = ph["P1"]
    sh = yaw_series(W, L_SH, R_SH)
    pv = yaw_series(W, L_HIP, R_HIP)
    sh = R.smooth_seq((sh - sh[p1])[:, None], 1.2)[:, 0]
    pv = R.smooth_seq((pv - pv[p1])[:, None], 1.2)[:, 0]
    return sh, pv


def trunk_tilt_deg(Wi):
    shm, hpm = (Wi[L_SH] + Wi[R_SH]) / 2, (Wi[L_HIP] + Wi[R_HIP]) / 2
    v = shm - hpm
    return math.degrees(math.acos(np.clip(-v[1] / (np.linalg.norm(v) + 1e-9), -1, 1)))


def lateral_tilt_deg(Pi, lead_sign):
    """inclinaison latérale du buste dans l'image (vue de face) ; >0 = buste penché vers l'arrière (côté opposé à la cible)."""
    shm, hpm = (Pi[L_SH, :2] + Pi[R_SH, :2]) / 2, (Pi[L_HIP, :2] + Pi[R_HIP, :2]) / 2
    v = shm - hpm
    return math.degrees(math.atan2(-lead_sign * v[0], -v[1]))


# ---------------------------------------------------------------- poignets (proxy du lag)
def wrist_hinge(P, side="L"):
    el, wr, ix, pk = (L_EL, L_WR, L_INDEX, L_PINKY) if side == "L" else (R_EL, R_WR, R_INDEX, R_PINKY)
    out = []
    for Pi in P:
        fore = Pi[wr, :2] - Pi[el, :2]
        hand = (Pi[ix, :2] + Pi[pk, :2]) / 2 - Pi[wr, :2]
        n = np.linalg.norm(fore) * np.linalg.norm(hand)
        out.append(0.0 if n < 1e-6 else math.degrees(math.acos(np.clip(np.dot(fore, hand) / n, -1, 1))))
    return R.smooth_seq(np.array(out)[:, None], 1.0)[:, 0]


# ---------------------------------------------------------------- séquence cinématique
def angular_speeds(P, W, ph, fps):
    sh, pv = rotations(W, ph)
    arm = np.degrees(np.unwrap(np.arctan2(P[:, L_WR, 1] - P[:, L_SH, 1], P[:, L_WR, 0] - P[:, L_SH, 0])))
    hands = (P[:, L_WR, :2] + P[:, R_WR, :2]) / 2
    sp = lambda s: np.abs(np.gradient(R.smooth_seq(np.asarray(s)[:, None], 1.5)[:, 0])) * fps
    hv = np.linalg.norm(np.gradient(R.smooth_seq(hands, 1.5), axis=0), axis=1) * fps
    return {"Bassin": sp(pv), "Buste": sp(sh), "Bras": sp(arm), "Mains": hv}


# ---------------------------------------------------------------- mains (grip)
def detect_hands(frame, box, scale_up=4):
    x0, y0, x1, y1 = [int(v) for v in box]
    crop = frame[max(0, y0):y1, max(0, x0):x1]
    if crop.size == 0:
        return None
    big = cv2.resize(crop, None, fx=scale_up, fy=scale_up, interpolation=cv2.INTER_CUBIC)
    opts = mp_vision.HandLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(R.MODELS / "hand_landmarker.task")),
        num_hands=2, min_hand_detection_confidence=0.3)
    with mp_vision.HandLandmarker.create_from_options(opts) as hl:
        r = hl.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(big, cv2.COLOR_BGR2RGB)))
    if not r.hand_landmarks:
        return {"n": 0}
    hands = []
    for lm, hd, wl in zip(r.hand_landmarks, r.handedness, r.hand_world_landmarks):
        pts = np.array([[max(0, x0) + p.x * crop.shape[1], max(0, y0) + p.y * crop.shape[0]] for p in lm])
        wpts = np.array([[p.x, p.y, p.z] for p in wl])
        hands.append({"label": hd[0].category_name, "score": hd[0].score, "pts": pts, "w": wpts})
    return {"n": len(hands), "hands": hands}


def takeaway_start(P, ph, fps):
    """début réel de la montée : dernière image calme avant le sommet."""
    hands = (P[:, L_WR, :2] + P[:, R_WR, :2]) / 2
    v = np.zeros(len(P))
    v[1:] = np.linalg.norm(np.diff(R.smooth_seq(hands, 1.0), axis=0), axis=1) * fps
    seg = v[ph["P1"]:ph["P4"] + 1]
    thr = 0.12 * seg.max()
    calm = [i for i in range(ph["P1"], ph["P4"]) if v[i] < thr]
    return max(calm) if calm else ph["P1"]


def refine_impact(ph, frames, ball_xy, ball_r, fps):
    """P7 = dernière image où la balle est encore à sa place (elle disparaît juste après). Recalcule P5–P9."""
    x, y = int(round(ball_xy[0])), int(round(ball_xy[1]))
    r = max(3, int(ball_r * 0.7))
    mask = np.zeros(frames[0].shape[:2], np.uint8)
    cv2.circle(mask, (x, y), r, 255, -1)
    def white(f):
        hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV)
        return float(np.mean(((hsv[..., 2] > 170) & (hsv[..., 1] < 70))[mask > 0]))
    base = np.median([white(frames[i]) for i in range(ph["P3"], ph["P4"] + 1)])
    p4, n = ph["P4"], len(frames)
    p7 = None
    for i in range(p4 + 2, min(n, p4 + int(1.3 * fps))):
        if white(frames[i]) < 0.45 * base and (i + 1 >= n or white(frames[i + 1]) < 0.45 * base):
            p7 = i - 1
            break
    if p7 is None:
        return dict(ph), False
    sp = lambda a, b, k: int(round(a + (b - a) * k))
    out = dict(ph)
    out.update({"P5": sp(p4, p7, .45), "P6": sp(p4, p7, .75), "P7": p7,
                "P8": min(n - 1, p7 + int(.08 * fps)), "P9": min(n - 1, p7 + int(.2 * fps))})
    return out, True


def white_blobs(frame, y_min, r_lo, r_hi):
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    m = ((hsv[..., 2] > 185) & (hsv[..., 1] < 60)).astype(np.uint8) * 255
    m[: int(y_min), :] = 0
    out = []
    for c in cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]:
        a = cv2.contourArea(c)
        (x, y), r = cv2.minEnclosingCircle(c)
        if a >= 8 and r_lo < r < r_hi and a / (math.pi * r * r + 1e-6) > 0.42:
            out.append((x, y, r))
    return out


def detect_hit_ball(frames, P, ph):
    """balle frappée = tache blanche ronde présente avant le sommet et absente à la fin (les autres balles restent)."""
    p1 = ph["P1"]
    scale = R.px_per_cm(P, p1)
    r_exp = 2.13 * scale
    y_min = min(P[p1, L_KN, 1], P[p1, R_KN, 1])
    hands = (P[p1, L_WR, :2] + P[p1, R_WR, :2]) / 2
    before = []
    for i in range(ph["P3"], ph["P4"] + 1):
        before += white_blobs(frames[i], y_min, 0.45 * r_exp, 2.2 * r_exp)
    end = white_blobs(frames[-1], y_min, 0.45 * r_exp, 2.2 * r_exp) + white_blobs(frames[-5], y_min, 0.45 * r_exp, 2.2 * r_exp)
    groups = []
    for b in before:
        for g in groups:
            if math.hypot(g[0][0] - b[0], g[0][1] - b[1]) < 5:
                g.append(b)
                break
        else:
            groups.append([b])
    best, bs = None, -1
    for g in groups:
        c = np.median(np.array(g), axis=0)
        if any(math.hypot(e[0] - c[0], e[1] - c[1]) < 6 for e in end):
            continue  # balle encore là à la fin : pas la balle frappée
        score = len(g) - 0.01 * abs(c[0] - hands[0])
        if score > bs:
            best, bs = c, score
    return None if best is None else {"xy": (float(best[0]), float(best[1])), "r": float(best[2])}

#!/usr/bin/env python3
"""
Kinetra — prototype de marquage vidéo v2 (100 % local).

Utilise les mêmes modèles que ceux prévus sur le téléphone :
  - MediaPipe Pose Landmarker full  (.venv-ai/models/pose_landmarker_full.task)
  - MediaPipe Image Segmenter selfie multiclass (.venv-ai/models/selfie_multiclass_256x256.tflite)
  - OpenCV (Canny + Hough) pour l'essai de tracé de la tête de club

Produit des clips MP4 annotés + un manifest JSON dans le dossier de sortie.
Usage : .venv-ai/bin/python render_examples.py <back.mov> <front.mov> <out_dir>
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
MODELS = ROOT / ".venv-ai" / "models"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# Palette (BGR) — cyan = référence / montée, rouge = faute, vert = cible, blanc = neutre
CYAN = (248, 189, 56)
RED = (60, 40, 239)
GREEN = (94, 197, 34)
WHITE = (245, 245, 245)
DARK = (16, 10, 7)
ORANGE = (31, 90, 255)

# MediaPipe pose indices
NOSE, L_SH, R_SH, L_EL, R_EL, L_WR, R_WR = 0, 11, 12, 13, 14, 15, 16
L_HIP, R_HIP, L_KN, R_KN, L_AN, R_AN = 23, 24, 25, 26, 27, 28

ASSUMED_HEIGHT_CM = 178.0  # estimation, affichée comme « ≈ »


# ---------------------------------------------------------------- vidéo I/O
def read_frames(path):
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frames = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        frames.append(f)
    cap.release()
    return frames, fps


class Writer:
    def __init__(self, path, w, h, fps):
        self.p = subprocess.Popen(
            ["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
             "-s", f"{w}x{h}", "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "medium",
             "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)],
            stdin=subprocess.PIPE)

    def write(self, img, n=1):
        b = img.tobytes()
        for _ in range(n):
            self.p.stdin.write(b)

    def close(self):
        self.p.stdin.close()
        self.p.wait()


# ---------------------------------------------------------------- pose + lissage
class OneEuro:
    def __init__(self, freq, mincut=1.2, beta=0.04, dcut=1.0):
        self.f, self.mc, self.b, self.dc = freq, mincut, beta, dcut
        self.x = self.dx = None

    @staticmethod
    def _a(cut, f):
        tau = 1.0 / (2 * math.pi * cut)
        return 1.0 / (1.0 + tau * f)

    def __call__(self, x):
        if self.x is None:
            self.x, self.dx = x, np.zeros_like(x)
            return x
        dx = (x - self.x) * self.f
        ad = self._a(self.dc, self.f)
        self.dx = ad * dx + (1 - ad) * self.dx
        cut = self.mc + self.b * np.abs(self.dx)
        a = 1.0 / (1.0 + self.f / (2 * math.pi * cut))
        self.x = a * x + (1 - a) * self.x
        return self.x


def run_pose(frames, fps):
    opts = mp_vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(MODELS / "pose_landmarker_full.task")),
        running_mode=mp_vision.RunningMode.VIDEO, num_poses=1,
        min_pose_detection_confidence=0.5, min_tracking_confidence=0.5)
    h, w = frames[0].shape[:2]
    raw, world = [], []
    with mp_vision.PoseLandmarker.create_from_options(opts) as lm:
        for i, f in enumerate(frames):
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB))
            r = lm.detect_for_video(img, int(i * 1000 / fps))
            if r.pose_landmarks:
                raw.append(np.array([[p.x * w, p.y * h, p.visibility] for p in r.pose_landmarks[0]]))
                world.append(np.array([[p.x, p.y, p.z] for p in r.pose_world_landmarks[0]]))
            else:
                raw.append(raw[-1].copy() if raw else np.zeros((33, 3)))
                world.append(world[-1].copy() if world else np.zeros((33, 3)))
    filt = OneEuro(fps)
    out = []
    for r in raw:
        xy = filt(r[:, :2].copy())
        out.append(np.column_stack([xy, r[:, 2]]))
    wf = OneEuro(fps, mincut=1.0, beta=0.5)
    W = np.array([wf(x.copy()) for x in world])
    return np.array(out), W


def phases(P, fps):
    hands = (P[:, L_WR, :2] + P[:, R_WR, :2]) / 2
    y = hands[:, 1]
    n = len(y)
    v = np.zeros(n)
    v[1:] = np.linalg.norm(np.diff(hands, axis=0), axis=1) * fps
    fast = int(np.argmax(v))
    p4 = int(np.argmin(y[: max(5, fast)]))
    # adresse : dernière image calme avant la montée
    still = np.where(v[:p4] < np.percentile(v[:p4], 25) + 1e-6)[0]
    p1 = int(still[still < p4 - 3].max()) if len(still[still < p4 - 3]) else 0
    # impact : retour des mains au plus près de leur position d'adresse (marche de face et de derrière)
    win = range(p4 + 2, min(n, p4 + int(0.6 * fps)))
    p7 = min(win, key=lambda i: np.linalg.norm(hands[i] - hands[p1])) if len(win) else min(n - 1, p4 + 5)
    sp = lambda a, b, k: int(round(a + (b - a) * k))
    ph = {"P1": p1, "P2": sp(p1, p4, .33), "P3": sp(p1, p4, .66), "P4": p4,
          "P5": sp(p4, p7, .45), "P6": sp(p4, p7, .75), "P7": p7,
          "P8": min(n - 1, p7 + int(.08 * fps)), "P9": min(n - 1, p7 + int(.2 * fps)), "P10": n - 1}
    return ph, hands


# ---------------------------------------------------------------- courbes lisses
def smooth_seq(a, sigma=1.6):
    """Lissage gaussien le long du temps (axe 0), bords en miroir."""
    a = np.asarray(a, float)
    r = int(math.ceil(sigma * 3))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    pad = np.concatenate([a[r:0:-1], a, a[-2:-r - 2:-1]], axis=0)
    return np.stack([np.convolve(pad[:, j], k, mode="valid") for j in range(a.shape[1])], axis=1)


def spline_at(S, t):
    """Catmull-Rom uniforme sur les points par image, évalué au temps fractionnaire t (en images)."""
    n = len(S)
    t = min(max(t, 0.0), n - 1.0)
    i = min(int(t), n - 2)
    u = t - i
    p0, p1, p2, p3 = S[max(i - 1, 0)], S[i], S[i + 1], S[min(i + 2, n - 1)]
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)


def path_upto(S, t0, t1, step=0.2):
    if t1 <= t0:
        return []
    ts = list(np.arange(t0, t1, step)) + [t1]
    return [spline_at(S, t) for t in ts]


# ---------------------------------------------------------------- dessin
def glow_line(img, pts, color, thick, alpha=1.0, arrow=False, glow=True):
    if len(pts) < 2:
        return
    pts = np.round(np.asarray(pts, np.float32) * 4).astype(np.int32).reshape(-1, 1, 2)
    layer = img.copy()
    if glow:
        g = np.zeros_like(img)
        cv2.polylines(g, [pts], False, color, thick * 3, cv2.LINE_AA, shift=2)
        g = cv2.GaussianBlur(g, (0, 0), thick * 1.4)
        layer = cv2.add(layer, (g * 0.55).astype(np.uint8))
    cv2.polylines(layer, [pts], False, DARK, thick + 4, cv2.LINE_AA, shift=2)
    cv2.polylines(layer, [pts], False, color, thick, cv2.LINE_AA, shift=2)
    if arrow:
        a, b = pts[-2][0] / 4, pts[-1][0] / 4
        d = b - a
        L = np.linalg.norm(d)
        if L > 0.5:
            u = d / L
            nrm = np.array([-u[1], u[0]])
            s = thick * 3.2
            tri = np.array([b + u * s * .6, b - u * s + nrm * s * .75, b - u * s - nrm * s * .75])
            cv2.fillPoly(layer, [np.round(tri * 4).astype(np.int32)], DARK, cv2.LINE_AA, shift=2)
            tri2 = np.array([b + u * s * .35, b - u * s * .8 + nrm * s * .55, b - u * s * .8 - nrm * s * .55])
            cv2.fillPoly(layer, [np.round(tri2 * 4).astype(np.int32)], color, cv2.LINE_AA, shift=2)
    cv2.addWeighted(layer, alpha, img, 1 - alpha, 0, img)


def dashed(img, a, b, color, thick, dash=14, gap=10):
    a, b = np.array(a, float), np.array(b, float)
    L = np.linalg.norm(b - a)
    if L < 1:
        return
    u = (b - a) / L
    t = 0.0
    segs = []
    while t < L:
        segs.append((a + u * t, a + u * min(L, t + dash)))
        t += dash + gap
    for p, q in segs:
        glow_line(img, [p, q], color, thick, glow=False)


def capsule(img, a, b, color, r, alpha=0.75):
    layer = img.copy()
    pa, pb = tuple(np.round(np.array(a) * 4).astype(int)), tuple(np.round(np.array(b) * 4).astype(int))
    cv2.line(layer, pa, pb, DARK, int(r * 2 + 4), cv2.LINE_AA, shift=2)
    cv2.line(layer, pa, pb, color, int(r * 2), cv2.LINE_AA, shift=2)
    cv2.addWeighted(layer, alpha, img, 1 - alpha, 0, img)


def ring(img, c, r, color, thick=3):
    c4 = tuple(np.round(np.array(c) * 4).astype(int))
    cv2.circle(img, c4, int(r * 4), DARK, thick + 3, cv2.LINE_AA, shift=2)
    cv2.circle(img, c4, int(r * 4), color, thick, cv2.LINE_AA, shift=2)


def arc(img, c, r, a0, a1, color, thick=4):
    c4 = tuple(np.round(np.array(c) * 4).astype(int))
    cv2.ellipse(img, c4, (int(r * 4), int(r * 4)), 0, a0, a1, DARK, thick + 3, cv2.LINE_AA, shift=2)
    cv2.ellipse(img, c4, (int(r * 4), int(r * 4)), 0, a0, a1, color, thick, cv2.LINE_AA, shift=2)


def text_layer(img, items):
    """items: (text, (x,y), size, fill_bgr, anchor, box_bgr|None)"""
    pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    d = ImageDraw.Draw(pil)
    for txt, (x, y), size, fill, anchor, box in items:
        f = ImageFont.truetype(FONT_B, size)
        bb = d.textbbox((x, y), txt, font=f, anchor=anchor)
        if box is not None:
            pad = size * 0.35
            d.rounded_rectangle((bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad), radius=size * 0.4,
                                fill=box[::-1] + (215,) if len(box) == 3 else box)
        d.text((x, y), txt, font=f, anchor=anchor, fill=fill[::-1],
               stroke_width=max(2, size // 12), stroke_fill=(7, 10, 16))
    img[:] = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)


def badge(img, ok, c=None, r=34):
    h, w = img.shape[:2]
    c = c or (w - r - 22, r + 22)
    col = GREEN if ok else RED
    c4 = tuple(np.round(np.array(c) * 4).astype(int))
    cv2.circle(img, c4, int((r + 3) * 4), DARK, -1, cv2.LINE_AA, shift=2)
    cv2.circle(img, c4, int(r * 4), col, -1, cv2.LINE_AA, shift=2)
    if ok:
        pts = np.array([[c[0] - r * .45, c[1] + r * .02], [c[0] - r * .1, c[1] + r * .38], [c[0] + r * .5, c[1] - r * .35]])
        cv2.polylines(img, [np.round(pts * 4).astype(np.int32)], False, WHITE, 8, cv2.LINE_AA, shift=2)
    else:
        k = r * .38
        for s in (1, -1):
            cv2.line(img, tuple(np.round(np.array([c[0] - k, c[1] - s * k]) * 4).astype(int)),
                     tuple(np.round(np.array([c[0] + k, c[1] + s * k]) * 4).astype(int)), WHITE, 8, cv2.LINE_AA, shift=2)


def fit(txt, size, maxw):
    while size > 12 and ImageFont.truetype(FONT_B, size).getlength(txt) > maxw:
        size -= 1
    return size


def caption(img, txt, sub=None):
    h, w = img.shape[:2]
    items = [(txt, (w // 2, h - 70 if sub else h - 46), fit(txt, 30, w - 40), WHITE, "mm", None)]
    if sub:
        items.append((sub, (w // 2, h - 34), fit(sub, 21, w - 40), (215, 225, 235), "mm", None))
    text_layer(img, items)


def phase_tag(img, ph, i):
    name = "P1"
    for k, v in ph.items():
        if i >= v:
            name = k
    text_layer(img, [(name, (22, 24), 22, WHITE, "lt", (16, 10, 7))])


def crop_zoom(img, box, out_wh):
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    h, w = img.shape[:2]
    x0, y0 = max(0, x0), max(0, y0)
    x1, y1 = min(w, x1), min(h, y1)
    return cv2.resize(img[y0:y1, x0:x1], out_wh, interpolation=cv2.INTER_CUBIC)


# ---------------------------------------------------------------- mesures
WALL_LO, WALL_HI = -8.0, 3.0  # cm : >0 hanche pas encore au mur, <0 au-delà du pied avant


VIS_MIN = 0.75


def arm_visible(P, i):
    return min(P[i, L_EL, 2], P[i, L_WR, 2], P[i, L_SH, 2]) >= VIS_MIN


def wall_label(gap):
    if gap > 3:
        return f"{gap:.0f} cm avant le mur"
    if gap >= -3:
        return "au mur"
    return f"{-gap:.0f} cm au-delà"

def cross2(a, b):
    return float(a[0] * b[1] - a[1] * b[0])


def angle_at(a, b, c):
    ba, bc = np.array(a) - np.array(b), np.array(c) - np.array(b)
    n = np.linalg.norm(ba) * np.linalg.norm(bc)
    return 180.0 if n < 1e-6 else math.degrees(math.acos(np.clip(np.dot(ba, bc) / n, -1, 1)))


def px_per_cm(P, p1):
    top = P[p1, NOSE, 1]
    feet = (P[p1, L_AN, 1] + P[p1, R_AN, 1]) / 2
    return abs(feet - top) / (0.87 * ASSUMED_HEIGHT_CM)


# ---------------------------------------------------------------- segmentation
def run_segmentation(frames, idxs):
    opts = mp_vision.ImageSegmenterOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(MODELS / "selfie_multiclass_256x256.tflite")),
        running_mode=mp_vision.RunningMode.IMAGE, output_category_mask=True)
    out = {}
    with mp_vision.ImageSegmenter.create_from_options(opts) as seg:
        for i in idxs:
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frames[i], cv2.COLOR_BGR2RGB))
            m = np.squeeze(seg.segment(img).category_mask.numpy_view())
            out[i] = (m == 2) | (m == 4) | (m == 5)  # peau du corps, vêtements, autres (accessoires)
    return out


def paint_sleeve(img, Pi, m, col, k_alpha):
    if m is None:
        return
    h, w = img.shape[:2]
    sh, el, wr_ = Pi[L_SH, :2], Pi[L_EL, :2], Pi[L_WR, :2]
    r = max(6.0, np.linalg.norm(Pi[L_SH, :2] - Pi[R_SH, :2]) * 0.12)
    cap = np.zeros((h, w), np.uint8)
    ip = lambda v: tuple(np.round(v).astype(int))
    cv2.line(cap, ip(sh), ip(el), 255, int(r * 3.4))
    cv2.line(cap, ip(el), ip(wr_), 255, int(r * 3.0))
    # main entière : poignet → index / auriculaire / pouce (+ marge)
    hand_pts = [Pi[j, :2] for j in (L_WR, 17, 19, 21)]
    tip = wr_ + (np.mean(hand_pts[1:], axis=0) - wr_) * 1.6
    cv2.line(cap, ip(wr_), ip(tip), 255, int(r * 2.6))
    cv2.fillConvexPoly(cap, np.round(np.array(hand_pts + [tip])).astype(np.int32), 255)
    sleeve = ((cap > 0) & m).astype(np.uint8) * 255
    sleeve = cv2.morphologyEx(sleeve, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    sleeve = cv2.morphologyEx(sleeve, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    soft = cv2.GaussianBlur(sleeve, (0, 0), 1.2).astype(np.float32) / 255
    tint = np.zeros_like(img)
    tint[:] = col
    k = (soft * k_alpha)[..., None]
    img[:] = (img * (1 - k) + tint * k).astype(np.uint8)
    img[cv2.Canny(sleeve, 60, 120) > 0] = col


# ---------------------------------------------------------------- tête de club (vision classique)
def track_clubhead(frames, P, ph):
    h, w = frames[0].shape[:2]
    pts, conf = [], []
    prev = None
    gray_prev = None
    arm = np.median(np.linalg.norm(P[:, L_SH, :2] - P[:, L_WR, :2], axis=1))
    shaft_len = arm * 1.25
    for i, f in enumerate(frames):
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        hand = (P[i, L_WR, :2] + P[i, R_WR, :2]) / 2
        edges = cv2.Canny(cv2.GaussianBlur(g, (3, 3), 0), 40, 120)
        if gray_prev is not None:
            motion = cv2.absdiff(g, gray_prev)
            motion = cv2.dilate((motion > 18).astype(np.uint8) * 255, None, iterations=2)
            edges = cv2.bitwise_or(edges, cv2.Canny(motion, 50, 150))
        mask = np.zeros_like(edges)
        cv2.circle(mask, tuple(hand.astype(int)), int(shaft_len * 1.25), 255, -1)
        cv2.circle(mask, tuple(hand.astype(int)), int(arm * 0.18), 0, -1)
        edges = cv2.bitwise_and(edges, mask)
        lines = cv2.HoughLinesP(edges, 1, np.pi / 180, 30, minLineLength=int(shaft_len * 0.35), maxLineGap=12)
        best, bscore = None, 0.0
        if lines is not None:
            for x1, y1, x2, y2 in lines.reshape(-1, 4):
                a, b = np.array([x1, y1], float), np.array([x2, y2], float)
                da, db = np.linalg.norm(a - hand), np.linalg.norm(b - hand)
                near, far = (a, b) if da < db else (b, a)
                d = far - near
                L = np.linalg.norm(d)
                # la droite doit passer près des mains
                t = cross2(d / L, hand - near)
                if abs(t) > arm * 0.15 or min(da, db) > arm * 0.45:
                    continue
                head = hand + (far - hand) / max(1e-6, np.linalg.norm(far - hand)) * shaft_len
                score = L / shaft_len
                if prev is not None:
                    jump = np.linalg.norm(head - prev)
                    score *= math.exp(-jump / (shaft_len * 0.9))
                if score > bscore:
                    best, bscore = head, score
        c = min(1.0, bscore)
        if best is not None and c >= 0.35 and 0 <= best[0] < w and 0 <= best[1] < h:
            pts.append(best)
            prev = best
        else:
            pts.append(None)
        conf.append(c)
        gray_prev = g
    return pts, conf


# ---------------------------------------------------------------- clips
def clip_hand_path(frames, P, ph, fps, out, ball):
    """A — DTL : chemin des mains dessiné au fil de la lecture + couloir cible."""
    h, w = frames[0].shape[:2]
    hands = smooth_seq((P[:, L_WR, :2] + P[:, R_WR, :2]) / 2, 1.4)
    p1, p4, p7 = ph["P1"], ph["P4"], ph["P7"]
    # couloir : du point des mains P1 vers l'épaule arrière (haut) et vers la tête (bas)
    base = np.array(ball, float)
    sh = P[p1, R_SH, :2]
    hd = hands[p1]

    def side(pt, a, b):
        return np.sign(cross2(b - a, pt - a))

    # zone verte = entre la ligne mains→épaule arrière et la ligne mains→tête
    down = list(range(ph["P5"], ph["P7"] + 1))
    s_sh = side(hd, base, sh)  # côté où se trouve la tête par rapport à la ligne épaule
    s_hd = side(sh, base, hd)
    in_lane = [side(hands[i], base, sh) == s_sh and side(hands[i], base, hd) == s_hd for i in down]
    out_frac = 1 - sum(in_lane) / max(1, len(in_lane))
    ok = out_frac < 0.25
    wr = Writer(out, w, h, fps)
    slow = 2
    for i, f in enumerate(frames):
      reps = slow * 2 if p4 - 4 <= i <= ph["P8"] else 1
      for sub in range(reps):
        t = i + sub / reps
        img = f.copy()
        ext = lambda a, b: a + (b - a) * (1.25 if b is sh else 2.4)
        lane = np.array([base, ext(base, sh), ext(base, hd)], np.float32)
        ov = img.copy()
        cv2.fillPoly(ov, [np.round(lane * 4).astype(np.int32)], GREEN, cv2.LINE_AA, shift=2)
        cv2.addWeighted(ov, 0.16, img, 0.84, 0, img)
        dashed(img, base, ext(base, sh), WHITE, 2)
        dashed(img, base, ext(base, hd), WHITE, 2)
        if t > p1:
            glow_line(img, path_upto(hands, p1, min(t, p4)), CYAN, 5, arrow=t <= p4)
            for k in ("P2", "P3"):
                if t >= ph[k]:
                    ring(img, hands[ph[k]], 5, WHITE, 2)
        if t > p4:
            glow_line(img, path_upto(hands, p4, min(t, ph["P9"])), GREEN if ok else RED, 6, arrow=t <= ph["P9"])
            for k in ("P5", "P6", "P7"):
                if t >= ph[k]:
                    ring(img, hands[ph[k]], 5, WHITE, 2)
        phase_tag(img, ph, i)
        if i >= p4 + 2:
            badge(img, ok)
        caption(img, "Chemin des mains", "dans le couloir vert en descente" if ok else "les mains sortent du couloir (over the top)")
        wr.write(img)
        if i == ph["P6"] and sub == reps - 1:
            wr.write(img, int(fps * 1.2))
    wr.close()
    return {"in_lane_ratio": round(1 - out_frac, 2), "verdict": "ok" if ok else "faute"}


def clip_lead_arm(frames, P, W, ph, fps, out, mode, seg=None):
    """B — face-on : bras avant coloré selon l'angle du coude (capsule ou manche peinte)."""
    h, w = frames[0].shape[:2]
    wr = Writer(out, w, h, fps)
    win = range(ph["P2"], ph["P8"] + 1)
    angles = [angle_at(W[i, L_SH], W[i, L_EL], W[i, L_WR]) for i in range(len(frames))]
    judged = [i for i in win if arm_visible(P, i)]
    worst = min(angles[i] for i in judged) if judged else 180.0
    r = np.linalg.norm(P[ph["P1"], L_SH, :2] - P[ph["P1"], R_SH, :2]) * 0.11
    for i, f in enumerate(frames):
        img = f.copy()
        a = angles[i]
        active = ph["P2"] <= i <= ph["P8"] and arm_visible(P, i)
        col = GREEN if a >= 165 else (ORANGE if a >= 155 else RED)
        if not active:
            col = WHITE
        sh, el, wr_ = P[i, L_SH, :2], P[i, L_EL, :2], P[i, L_WR, :2]
        if mode == "capsule":
            capsule(img, sh, el, col, r, 0.7 if active else 0.35)
            capsule(img, el, wr_, col, r * 0.85, 0.7 if active else 0.35)
            ring(img, el, r * 0.9, WHITE, 2)
        else:
            paint_sleeve(img, P[i], seg.get(i), col, 0.86 if active else 0.3)
        phase_tag(img, ph, i)
        if active:
            text_layer(img, [(f"{a:.0f}°", tuple((el + np.array([r * 2.2, 0])).astype(int)), 24, col, "lm", (16, 10, 7))])
        elif ph["P2"] <= i <= ph["P8"]:
            text_layer(img, [("coude caché", tuple((el + np.array([r * 2.2, 0])).astype(int)), 20, WHITE, "lm", (16, 10, 7))])
        if i >= ph["P4"]:
            badge(img, worst >= 165)
        caption(img, "Bras avant tendu", f"cible > 165° (P2–P8, coude visible) · mini {worst:.0f}°")
        wr.write(img, 2 if ph["P3"] <= i <= ph["P8"] else 1)
        if i == ph["P4"]:
            wr.write(img, int(fps))
    wr.close()
    return {"min_elbow_deg": round(worst, 1)}


def sway_metrics(P, ph, scale):
    p1, p4, p7 = ph["P1"], ph["P4"], ph["P7"]
    lead_x = P[p1, L_AN, 0]
    trail_x = P[p1, R_AN, 0]
    lead_sign = np.sign(lead_x - trail_x)  # côté cible dans l'image
    hip0 = (P[p1, L_HIP, :2] + P[p1, R_HIP, :2]) / 2
    trail_hip0 = P[p1, R_HIP, 0]
    sway_px = max(0.0, -lead_sign * (P[p4, R_HIP, 0] - trail_hip0))  # dérive vers l'arrière à P4
    wall_x = lead_x
    gap_px = lead_sign * (wall_x - P[p7, L_HIP, 0])  # > 0 : hanche avant pas encore au mur
    return {"lead_sign": lead_sign, "wall_x": wall_x, "trail_wall_x": trail_hip0, "hip0": hip0,
            "sway_cm": sway_px / scale, "gap_cm": gap_px / scale}


def clip_sway(frames, P, ph, fps, out, scale, m):
    """C — face-on : axe de sway + barre « mur » jambe avant + squelette des jambes."""
    h, w = frames[0].shape[:2]
    wr = Writer(out, w, h, fps)
    sway_ok = m["sway_cm"] <= 4
    wall_ok = WALL_LO <= m["gap_cm"] <= WALL_HI
    bar_w = 16
    top_y = P[ph["P1"], L_HIP, 1] - 30
    bot_y = P[ph["P1"], L_AN, 1] + 10
    for i, f in enumerate(frames):
        img = f.copy()
        # jambes stylisées
        for a, b in ((L_HIP, L_KN), (L_KN, L_AN), (R_HIP, R_KN), (R_KN, R_AN)):
            capsule(img, P[i, a, :2], P[i, b, :2], WHITE, 5, 0.55)
        for j in (L_HIP, R_HIP, L_KN, R_KN, L_AN, R_AN):
            ring(img, P[i, j, :2], 6, WHITE, 2)
        # barre « mur » côté cible
        gap = m["lead_sign"] * (m["wall_x"] - P[i, L_HIP, 0]) / scale
        in_down = ph["P5"] <= i <= ph["P8"]
        col = WHITE if not in_down else (GREEN if WALL_LO <= gap <= WALL_HI else RED)
        x = m["wall_x"] + m["lead_sign"] * (bar_w / 2 + 6)
        ov = img.copy()
        cv2.rectangle(ov, (int(x - bar_w / 2), int(top_y)), (int(x + bar_w / 2), int(bot_y)), col, -1)
        cv2.addWeighted(ov, 0.75 if in_down else 0.35, img, 0.25 if in_down else 0.65, 0, img)
        # axe de sway : vertical de référence + axe courant hanche arrière
        ref_top, ref_bot = (m["trail_wall_x"], top_y - 40), (m["trail_wall_x"], bot_y)
        dashed(img, ref_top, ref_bot, WHITE, 2)
        cur = P[i, R_HIP, :2]
        sway_now = max(0.0, -m["lead_sign"] * (cur[0] - m["trail_wall_x"])) / scale
        scol = GREEN if sway_now <= 4 else RED
        if ph["P1"] < i <= ph["P4"] + 3:
            dashed(img, (cur[0], top_y - 40), (P[i, R_AN, 0], bot_y), scol, 4)
        if in_down:
            text_layer(img, [(wall_label(gap), (int(x + m['lead_sign'] * 20), int(P[i, L_HIP, 1])), 24, col,
                              "lm" if m["lead_sign"] > 0 else "rm", (16, 10, 7))])
        elif i > ph["P1"]:
            text_layer(img, [(f"sway {sway_now:.0f} cm", (int(cur[0] - m['lead_sign'] * 18), int(top_y - 60)), 22, scol,
                              "rm" if m["lead_sign"] > 0 else "lm", (16, 10, 7))])
        phase_tag(img, ph, i)
        if i >= ph["P7"]:
            badge(img, sway_ok and wall_ok)
        caption(img, "Sway et appui avant", f"sway ≈{m['sway_cm']:.0f} cm (cible ≤ 4) · hanche à P7 : {wall_label(m['gap_cm'])} (cible : au mur)")
        wr.write(img, 2 if ph["P2"] <= i <= ph["P8"] else 1)
        if i == ph["P7"]:
            wr.write(img, int(fps * 1.2))
    wr.close()


def clip_knees(frames, P, W, ph, fps, out):
    """D — face-on : anneaux + arcs de flexion du genou, jambes colorées."""
    h, w = frames[0].shape[:2]
    wr = Writer(out, w, h, fps)
    k0 = angle_at(W[ph["P1"], R_HIP], W[ph["P1"], R_KN], W[ph["P1"], R_AN])
    flex0 = 180 - k0
    res = {}
    for i, f in enumerate(frames):
        img = f.copy()
        for side, (hp, kn, an) in (("arr", (R_HIP, R_KN, R_AN)), ("av", (L_HIP, L_KN, L_AN))):
            ang = angle_at(W[i, hp], W[i, kn], W[i, an])
            flex = 180 - ang
            if side == "arr":
                ok = flex >= flex0 * 0.6 if i <= ph["P4"] else True
                title = "genou arrière garde sa flexion"
            else:
                ok = flex <= 12 if ph["P6"] <= i <= ph["P8"] else True
                title = "jambe avant pousse (push down)"
            active = (side == "arr" and ph["P1"] < i <= ph["P4"]) or (side == "av" and ph["P5"] <= i <= ph["P8"])
            col = (GREEN if ok else RED) if active else WHITE
            capsule(img, P[i, hp, :2], P[i, kn, :2], col, 7, 0.7 if active else 0.35)
            capsule(img, P[i, kn, :2], P[i, an, :2], col, 6, 0.7 if active else 0.35)
            ring(img, P[i, kn, :2], 15, col, 3)
            if active:
                up = P[i, hp, :2] - P[i, kn, :2]
                dn = P[i, an, :2] - P[i, kn, :2]
                a_up = math.degrees(math.atan2(up[1], up[0]))
                a_dn = math.degrees(math.atan2(dn[1], dn[0]))
                a0, a1 = sorted([a_up, a_dn])
                if a1 - a0 > 180:
                    a0, a1 = a1, a0 + 360
                arc(img, P[i, kn, :2], 28, a0, a1, col, 4)
                text_layer(img, [(f"{flex:.0f}°", tuple((P[i, kn, :2] + np.array([-70 if side == 'arr' else 40, 0])).astype(int)), 22, col, "lm", (16, 10, 7))])
                res.setdefault(side, []).append((i, round(flex, 1), ok))
        phase_tag(img, ph, i)
        caption(img, "Travail des jambes", "flexion genou arrière à la montée · extension jambe avant à l'impact")
        wr.write(img, 2 if ph["P2"] <= i <= ph["P8"] else 1)
    wr.close()
    return {"flex_trail_p1": round(flex0, 1)}


def clip_coach(frames, P, W, ph, fps, out, scale, m, seg):
    """E — mode coach : vitesse normale sans marque → ralenti recadré avec marques → pause sur P7."""
    h, w = frames[0].shape[:2]
    wr = Writer(out, w, h, fps)
    fault_wall = not (WALL_LO <= m["gap_cm"] <= WALL_HI)
    elbow = [angle_at(W[i, L_SH], W[i, L_EL], W[i, L_WR]) for i in range(len(frames))]
    judged = [i for i in range(ph["P2"], ph["P8"] + 1) if arm_visible(P, i)]
    arm_min = min(elbow[i] for i in judged) if judged else 180.0
    arm_key = min(judged, key=lambda i: elbow[i]) if judged else ph["P4"]
    focus = "wall" if fault_wall else ("arm" if arm_min < 165 else "wall")
    title = "Focus : appui sur la jambe avant" if focus == "wall" else "Focus : bras avant tendu"
    fault = fault_wall if focus == "wall" else arm_min < 165
    # 1) intro
    for i, f in enumerate(frames):
        img = f.copy()
        caption(img, "Ton swing", "vitesse réelle")
        wr.write(img)
    # 2) ralenti recadré
    J = [L_HIP, R_HIP, L_AN, R_AN] if focus == "wall" else [L_SH, R_SH, L_EL, L_WR, R_WR, NOSE, L_HIP, R_HIP]
    rng_ = slice(ph["P2"], ph["P9"] + 1)
    ys = P[rng_][:, J, 1]
    xs = P[rng_][:, J, 0]
    cy = (ys.min() + ys.max()) / 2
    cx = (xs.min() + xs.max()) / 2
    half = max(ys.max() - ys.min(), xs.max() - xs.min()) * 0.75
    box = (cx - half, cy - half, cx + half, cy + half)
    bar_w = 16
    top_y = P[ph["P1"], L_HIP, 1] - 30
    bot_y = P[ph["P1"], L_AN, 1] + 10
    for i in range(ph["P2"], ph["P9"] + 1):
        img = frames[i].copy()
        if focus == "wall":
            gap = m["lead_sign"] * (m["wall_x"] - P[i, L_HIP, 0]) / scale
            in_down = ph["P5"] <= i <= ph["P8"]
            col = WHITE if not in_down else (GREEN if WALL_LO <= gap <= WALL_HI else RED)
            x = m["wall_x"] + m["lead_sign"] * (bar_w / 2 + 6)
            ov = img.copy()
            cv2.rectangle(ov, (int(x - bar_w / 2), int(top_y)), (int(x + bar_w / 2), int(bot_y)), col, -1)
            cv2.addWeighted(ov, 0.75, img, 0.25, 0, img)
            hip = P[i, L_HIP, :2]
            ring(img, hip, 9, col, 3)
            if in_down and gap > 3:
                glow_line(img, [hip, (m["wall_x"], hip[1])], RED, 4, arrow=True, glow=False)
            val = wall_label(gap)
            sub = f"hanche avant : {val} (cible : au mur)"
        else:
            a = elbow[i]
            active = ph["P2"] <= i <= ph["P8"] and arm_visible(P, i)
            col = (GREEN if a >= 165 else (ORANGE if a >= 155 else RED)) if active else WHITE
            paint_sleeve(img, P[i], seg.get(i), col, 0.86 if active else 0.3)
            val = f"{a:.0f}°" if active else "coude caché"
            sub = f"coude bras avant : {val} (cible > 165°)"
        z = crop_zoom(img, box, (w, h))
        badge(z, not fault)
        text_layer(z, [(ph_name(ph, i), (22, 24), 22, WHITE, "lt", (16, 10, 7))])
        caption(z, title, sub)
        wr.write(z, 4)
        key = ph["P7"] if focus == "wall" else arm_key
        if i == key:
            text_layer(z, [(f"{ph_name(ph, i)} · {val}", (w // 2, 60), 34, RED if fault else GREEN, "mm", (16, 10, 7))])
            wr.write(z, int(fps * 2))
    wr.close()
    return {"focus": title, "fault": bool(fault), "arm_min_3d_deg": round(arm_min, 1)}


def ph_name(ph, i):
    name = "P1"
    for k, v in ph.items():
        if i >= v:
            name = k
    return name


def sparkline(img, series, t, lo, hi, band, title, unit="cm"):
    """Petit graphe en haut à gauche : la mesure sur tout le swing, bande cible verte, curseur."""
    x0, y0, W_, H_ = 18, 92, 250, 70
    ov = img.copy()
    cv2.rectangle(ov, (x0 - 8, y0 - 26), (x0 + W_ + 8, y0 + H_ + 8), (16, 10, 7), -1)
    cv2.addWeighted(ov, 0.78, img, 0.22, 0, img)
    n = len(series)
    sx = lambda k: x0 + W_ * k / max(1, n - 1)
    sy = lambda v: y0 + H_ * (1 - (min(max(v, lo), hi) - lo) / (hi - lo))
    cv2.rectangle(img, (x0, int(sy(band[1]))), (x0 + W_, int(sy(band[0]))), (40, 90, 30), -1)
    pts = [(sx(k), sy(v)) for k, v in enumerate(series) if k <= t]
    if len(pts) > 1:
        glow_line(img, pts, WHITE, 2, glow=False)
    cur = series[min(int(round(t)), n - 1)]
    ok = band[0] <= cur <= band[1]
    ring(img, (sx(min(t, n - 1)), sy(cur)), 4, GREEN if ok else RED, 3)
    text_layer(img, [(title, (x0, y0 - 14), 15, WHITE, "lm", None),
                     (f"{cur:+.0f} {unit}", (x0 + W_, y0 - 14), 15, GREEN if ok else RED, "rm", None)])


def clip_posture(frames, P, W, ph, fps, out, seg, ball, scale):
    """G — vue arrière : ligne des fesses + hauteur de tête pendant tout le swing (se relever / early extension)."""
    h, w = frames[0].shape[:2]
    n = len(frames)
    p1 = ph["P1"]
    hipm = (P[:, L_HIP, :2] + P[:, R_HIP, :2]) / 2
    ball_side = np.sign(ball[0] - hipm[p1, 0]) or 1.0  # les fesses sont du côté opposé à la balle
    tall = abs((P[p1, L_AN, 1] + P[p1, R_AN, 1]) / 2 - P[p1, NOSE, 1])
    butt = np.zeros((n, 2))
    for i in range(n):
        m = seg[i]
        yc = hipm[i, 1]
        ys = range(int(yc - tall * 0.03), int(yc + tall * 0.10))
        xs = []
        for y in ys:
            if 0 <= y < h:
                row = np.where(m[y])[0]
                if len(row):
                    xs.append(row.min() if ball_side > 0 else row.max())
        bx = (np.percentile(xs, 10) if ball_side > 0 else np.percentile(xs, 90)) if xs else hipm[i, 0]
        butt[i] = (bx, yc + tall * 0.03)
    butt = smooth_seq(butt, 1.5)
    head = smooth_seq(P[:, NOSE, :2], 1.5)
    ee = ball_side * (butt[:, 0] - butt[p1, 0]) / scale       # >0 : les fesses avancent vers la balle
    rise = -(head[:, 1] - head[p1, 1]) / scale                 # >0 : la tête monte
    win = range(ph["P5"], ph["P7"] + 1)
    ee_max = max(ee[i] for i in win)
    rise_max = max(rise[i] for i in win)
    ok = ee_max <= 3 and rise_max <= 4
    line_x = butt[p1, 0]
    head_y = head[p1, 1] - tall * 0.07
    wr = Writer(out, w, h, fps)
    for i, f in enumerate(frames):
        reps = 3 if ph["P3"] <= i <= ph["P8"] else 1
        for sub in range(reps):
            t = i + sub / reps
            img = f.copy()
            judge = ph["P4"] <= i <= ph["P8"]
            bpt = spline_at(butt, t)
            e_now = ball_side * (bpt[0] - line_x) / scale
            ecol = (GREEN if e_now <= 3 else RED) if judge else WHITE
            dashed(img, (line_x, butt[p1, 1] - tall * 0.25), (line_x, butt[p1, 1] + tall * 0.18), CYAN, 3)
            if abs(bpt[0] - line_x) > 2:
                glow_line(img, [(line_x, bpt[1]), bpt], ecol, 3, arrow=True, glow=False)
            ring(img, bpt, 9, ecol, 4)
            hpt = spline_at(head, t)
            r_now = -(hpt[1] - head[p1, 1]) / scale
            hcol = (GREEN if r_now <= 4 else RED) if judge else WHITE
            dashed(img, (head[p1, 0] - tall * 0.16, head_y), (head[p1, 0] + tall * 0.16, head_y), CYAN, 3)
            ring(img, (hpt[0], hpt[1] - tall * 0.07), tall * 0.07, hcol, 3)
            sparkline(img, list(ee), t, -4, 12, (-4, 3), "Fesses vers la balle")
            phase_tag(img, ph, i)
            if i >= ph["P7"]:
                badge(img, ok)
            caption(img, "Posture : rester dans ses angles",
                    f"fesses vers la balle {ee_max:+.0f} cm (cible ≤ 3) · tête {rise_max:+.0f} cm (cible ≤ 4), P5–P7")
            wr.write(img)
            if i == ph["P7"] and sub == reps - 1:
                wr.write(img, int(fps * 1.2))
    wr.close()
    return {"early_extension_max_cm": round(float(ee_max), 1), "head_rise_max_cm": round(float(rise_max), 1),
            "verdict": "ok" if ok else "faute"}


def clip_clubhead(frames, P, ph, fps, out):
    """F — essai tracé tête de club (KraftyGolf), seulement les points jugés fiables."""
    h, w = frames[0].shape[:2]
    pts, conf = track_clubhead(frames, P, ph)
    wr = Writer(out, w, h, fps)
    for i, f in enumerate(frames):
        img = f.copy()
        for lo, hi, col in ((ph["P1"], ph["P4"], CYAN), (ph["P4"], ph["P10"], RED)):
            seg, segs = [], []
            for j in range(lo, min(i, hi) + 1):
                if pts[j] is None:
                    if len(seg) > 1:
                        segs.append(seg)
                    seg = []
                else:
                    seg.append(pts[j])
            if len(seg) > 1:
                segs.append(seg)
            for k, s in enumerate(segs):
                glow_line(img, s, col, 5, arrow=(k == len(segs) - 1 and i <= hi))
        if pts[i] is not None:
            ring(img, pts[i], 7, WHITE, 2)
        phase_tag(img, ph, i)
        text_layer(img, [(f"confiance {conf[i]:.2f}", (w - 20, 24), 18, WHITE, "rt", (16, 10, 7))])
        caption(img, "Essai : tracé de la tête de club", "vision classique, points non fiables masqués")
        wr.write(img, 2 if ph["P2"] <= i <= ph["P9"] else 1)
    wr.close()
    ok = [c for c in conf[ph["P1"]:ph["P9"] + 1]]
    detected = sum(1 for j in range(ph["P1"], ph["P9"] + 1) if pts[j] is not None)
    return {"detected_ratio": round(detected / max(1, ph["P9"] - ph["P1"] + 1), 2)}


def main():
    back, front, outd = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    outd.mkdir(parents=True, exist_ok=True)
    manifest = {}

    fb, fps_b = read_frames(back)
    Pb, Wb = run_pose(fb, fps_b)
    phb, _ = phases(Pb, fps_b)
    import measures as M  # import tardif (measures importe ce module)
    bb = M.detect_hit_ball(fb, Pb, phb)
    if bb:
        phb, _ = M.refine_impact(phb, fb, bb["xy"], bb["r"], fps_b)
    manifest["back"] = {"phases": phb, "fps": fps_b}
    cpts, _ = track_clubhead(fb, Pb, phb)
    ball = np.array(bb["xy"]) if bb else cpts[phb["P1"]] if cpts[phb["P1"]] is not None else (Pb[phb["P1"], L_WR, :2] + Pb[phb["P1"], R_WR, :2]) / 2 + np.array([60, 120])
    manifest["A_hand_path"] = clip_hand_path(fb, Pb, phb, fps_b, outd / "A_chemin_mains.mp4", ball)
    manifest["F_clubhead"] = clip_clubhead(fb, Pb, phb, fps_b, outd / "F_tete_club.mp4")
    seg_b = run_segmentation(fb, range(len(fb)))
    manifest["G_posture"] = clip_posture(fb, Pb, Wb, phb, fps_b, outd / "G_posture_fesses.mp4", seg_b, ball, px_per_cm(Pb, phb["P1"]))

    ff, fps_f = read_frames(front)
    Pf, Wf = run_pose(ff, fps_f)
    phf, _ = phases(Pf, fps_f)
    bf = M.detect_hit_ball(ff, Pf, phf)
    if bf:
        phf, _ = M.refine_impact(phf, ff, bf["xy"], bf["r"], fps_f)
    scale = px_per_cm(Pf, phf["P1"])
    manifest["front"] = {"phases": phf, "fps": fps_f, "px_per_cm": round(scale, 2)}
    seg = run_segmentation(ff, range(len(ff)))
    manifest["B2_arm_sleeve"] = clip_lead_arm(ff, Pf, Wf, phf, fps_f, outd / "B2_bras_manche.mp4", "sleeve", seg)
    m = sway_metrics(Pf, phf, scale)
    manifest["C_sway"] = {"sway_cm": round(m["sway_cm"], 1), "hip_wall_gap_cm_p7": round(m["gap_cm"], 1)}
    clip_sway(ff, Pf, phf, fps_f, outd / "C_sway_mur.mp4", scale, m)
    manifest["D_knees"] = clip_knees(ff, Pf, Wf, phf, fps_f, outd / "D_genoux.mp4")
    manifest["E_coach"] = clip_coach(ff, Pf, Wf, phf, fps_f, outd / "E_mode_coach.mp4", scale, m, seg)
    (outd / "manifest.json").write_text(json.dumps(manifest, indent=2, default=float))
    print(json.dumps(manifest, indent=2, default=float))


if __name__ == "__main__":
    main()

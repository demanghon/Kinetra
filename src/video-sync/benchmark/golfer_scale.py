"""
Kinetra — Golfer-height metric scale & club geometry (REQ-SYNC-011 / REQ-SYNC-012 / REQ-SYNC-013).

Pure functions (no MediaPipe / OpenCV import) so they can be unit-tested deterministically.

Coordinates: MediaPipe landmarks are normalised per axis (x in % of frame WIDTH, y in % of
frame HEIGHT). Distances must therefore be converted to pixels per axis before any metric
computation — mixing the two axes under-estimates horizontal centimetres by height/width
(≈ 1.78× on a 1080×1920 portrait video).

Metric scale: the golfer's declared standing height H (profile) is the only physical
reference available to a single smartphone. At address (P1) the body is bent and the knees
flexed, so the full silhouette height is NOT the stature. The shank (knee → ankle joint
centres) stays close to vertical and close to the image plane in both DTL and Face-On, and
its length is a stable anthropometric fraction of stature (Drillis & Contini 1966:
knee height 0.285 H − ankle height 0.039 H = 0.246 H). The silhouette height is kept only
as a cross-check.
"""

import math

SHANK_TO_STATURE = 0.246
# Address posture: head-to-ankle silhouette ≈ 0.80–0.92 of stature (spine tilt + knee flex)
ADDRESS_SILHOUETTE_TO_STATURE = 0.86
# Distance from the butt end of the grip to the midpoint between both hands (in)
HANDS_FROM_BUTT_IN = 3.0


def to_px(pt_pct, width, height):
    return (pt_pct[0] / 100.0 * width, pt_pct[1] / 100.0 * height)


def dist_px(a_pct, b_pct, width, height):
    ax, ay = to_px(a_pct, width, height)
    bx, by = to_px(b_pct, width, height)
    return math.hypot(ax - bx, ay - by)


def compute_metric_scale(frame_p1, width, height, golfer_height_cm):
    """Returns cm-per-pixel from the shank length at address, plus a silhouette cross-check."""
    shanks = [
        dist_px(frame_p1["l_knee"], frame_p1["l_ank"], width, height),
        dist_px(frame_p1["r_knee"], frame_p1["r_ank"], width, height),
    ]
    # The longer shank is the less foreshortened one.
    shank_px = max(shanks)
    cm_per_px_shank = (SHANK_TO_STATURE * golfer_height_cm) / max(shank_px, 1.0)

    ankle_y_px = max(frame_p1["l_ank"][1], frame_p1["r_ank"][1]) / 100.0 * height
    head_y_px = frame_p1["head"][1] / 100.0 * height
    silhouette_px = max(1.0, ankle_y_px - head_y_px)
    cm_per_px_silhouette = (ADDRESS_SILHOUETTE_TO_STATURE * golfer_height_cm) / silhouette_px

    disagreement = abs(cm_per_px_shank - cm_per_px_silhouette) / cm_per_px_silhouette
    return {
        "method": "shank_anthropometric",
        "golfer_height_cm": round(float(golfer_height_cm), 1),
        "cm_per_px": round(cm_per_px_shank, 5),
        "shank_px": round(shank_px, 1),
        "silhouette_cm_per_px": round(cm_per_px_silhouette, 5),
        "cross_check_disagreement": round(disagreement, 3),
        # > 20 % disagreement ⇒ landmarks unreliable (knees hidden, golfer cropped, oblique camera)
        "confidence": "ok" if disagreement <= 0.20 else "low",
    }


def lead_side(handedness, frame_p1):
    """Lead (target-side) body side. Declared handedness wins; otherwise inferred from ankle order."""
    if handedness == "right":
        return "l"
    if handedness == "left":
        return "r"
    return "l" if frame_p1["l_ank"][0] > frame_p1["r_ank"][0] else "r"


def target_sign_x(lead, frame_p1):
    """+1 when the target is towards image +x (Face-On): lead ankle sits on the target side."""
    trail = "r" if lead == "l" else "l"
    return 1.0 if frame_p1[f"{lead}_ank"][0] >= frame_p1[f"{trail}_ank"][0] else -1.0


def ball_sign_x(frame_p1):
    """DTL: +1 when the ball is towards image +x — the torso bends forward towards the ball at address."""
    return 1.0 if frame_p1["sh_mid"][0] >= frame_p1["hip_mid"][0] else -1.0


def shaft_plane_p1(frame_p1, width, height, cm_per_px, club_length_in, club_lie_deg):
    """
    DTL address shaft line from the declared club (length & lie) and the metric scale.
    In DTL the address shaft lies close to the image plane, so its on-screen angle to the
    ground is ≈ the lie angle. Returns points in % coordinates (same space as landmarks).
    TOLERANT_ESTIMATED: shaft lean, toe-up lie at address and lens distortion are ignored.
    """
    hx, hy = to_px(frame_p1["hands"], width, height)
    shaft_cm = max(0.0, (club_length_in - HANDS_FROM_BUTT_IN) * 2.54)
    shaft_px = shaft_cm / cm_per_px
    lie = math.radians(club_lie_deg)
    sx = ball_sign_x(frame_p1)
    cx = hx + sx * math.cos(lie) * shaft_px
    cy = hy + math.sin(lie) * shaft_px
    ground_y_px = max(frame_p1["l_ank"][1], frame_p1["r_ank"][1]) / 100.0 * height
    return {
        "club_head": [round(cx / width * 100.0, 2), round(cy / height * 100.0, 2)],
        "hands": frame_p1["hands"],
        "shoulder": frame_p1["sh_mid"],
        "club_length_in": club_length_in,
        "club_lie_deg": club_lie_deg,
        # Vertical gap between the predicted club head and the ankle line: a physical sanity
        # check of the scale (should be a few cm — the ball sits on the ground near the toes line).
        "ground_gap_cm": round((ground_y_px - cy) * cm_per_px, 1),
        "provenance": "TOLERANT_ESTIMATED",
    }

"""Deterministic tests for golfer_scale.py — run: .venv-ai/bin/python -m unittest discover -s src/video-sync/benchmark"""

import math
import unittest

from golfer_scale import (
    SHANK_TO_STATURE,
    ball_sign_x,
    compute_metric_scale,
    dist_px,
    lead_side,
    shaft_plane_p1,
    target_sign_x,
)

W, H = 1080, 1920  # portrait Pixel video


def synthetic_dtl_p1(stature_cm=180.0, cm_per_px=0.2):
    """Golfer at address, facing image +x, shank exactly 0.246·H long and vertical."""
    shank_px = SHANK_TO_STATURE * stature_cm / cm_per_px
    ank_y = 85.0
    knee_y = ank_y - shank_px / H * 100.0
    return {
        "l_knee": [40.0, knee_y], "r_knee": [41.0, knee_y],
        "l_ank": [40.0, ank_y], "r_ank": [41.0, ank_y],
        "head": [50.0, ank_y - (0.86 * stature_cm / cm_per_px) / H * 100.0],
        "sh_mid": [48.0, 40.0], "hip_mid": [38.0, 55.0],
        "hands": [52.0, 60.0],
    }


class GolferScaleTest(unittest.TestCase):
    def test_distances_are_isotropic_in_pixels(self):
        # 10 % of width (108 px) is NOT 10 % of height (192 px)
        self.assertAlmostEqual(dist_px([0, 0], [10, 0], W, H), 108.0)
        self.assertAlmostEqual(dist_px([0, 0], [0, 10], W, H), 192.0)

    def test_scale_recovers_cm_per_px_from_declared_height(self):
        f = synthetic_dtl_p1(stature_cm=180.0, cm_per_px=0.2)
        s = compute_metric_scale(f, W, H, 180.0)
        self.assertAlmostEqual(s["cm_per_px"], 0.2, places=3)
        self.assertEqual(s["confidence"], "ok")

    def test_taller_declared_height_scales_metrics_up(self):
        f = synthetic_dtl_p1(stature_cm=180.0, cm_per_px=0.2)
        self.assertGreater(compute_metric_scale(f, W, H, 195.0)["cm_per_px"], compute_metric_scale(f, W, H, 165.0)["cm_per_px"])

    def test_cross_check_flags_inconsistent_landmarks(self):
        f = synthetic_dtl_p1()
        f["head"] = [50.0, 80.0]  # head almost at ankle level: cropped / bad landmarks
        self.assertEqual(compute_metric_scale(f, W, H, 180.0)["confidence"], "low")

    def test_handedness_sets_lead_side(self):
        f = {"l_ank": [40, 85], "r_ank": [60, 85]}
        self.assertEqual(lead_side("right", f), "l")
        self.assertEqual(lead_side("left", f), "r")
        self.assertEqual(lead_side(None, f), "r")  # inferred: right ankle further +x
        self.assertEqual(target_sign_x("r", f), 1.0)
        self.assertEqual(target_sign_x("l", f), -1.0)

    def test_ball_side_from_forward_bend(self):
        self.assertEqual(ball_sign_x({"sh_mid": [48, 40], "hip_mid": [38, 55]}), 1.0)
        self.assertEqual(ball_sign_x({"sh_mid": [30, 40], "hip_mid": [38, 55]}), -1.0)

    def test_shaft_plane_uses_club_length_and_lie(self):
        f = synthetic_dtl_p1(cm_per_px=0.2)
        sp = shaft_plane_p1(f, W, H, 0.2, club_length_in=37.0, club_lie_deg=63.0)
        hx, hy = 52.0 / 100 * W, 60.0 / 100 * H
        cx, cy = sp["club_head"][0] / 100 * W, sp["club_head"][1] / 100 * H
        self.assertAlmostEqual(math.hypot(cx - hx, cy - hy) * 0.2, (37.0 - 3.0) * 2.54, delta=0.5)
        self.assertAlmostEqual(math.degrees(math.atan2(cy - hy, cx - hx)), 63.0, delta=0.3)
        self.assertGreater(cx, hx)  # towards the ball (+x)
        self.assertEqual(sp["provenance"], "TOLERANT_ESTIMATED")


if __name__ == "__main__":
    unittest.main()

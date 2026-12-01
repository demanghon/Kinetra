#!/usr/bin/env python3
"""
Analyze a single uploaded swing video (.mp4 / .mov) with MediaPipe Pose Landmarker Full
and print a single compact JSON object to stdout for Kinetra Mobile (`POST /api/analyze-video`).
"""

import json
import sys
from pathlib import Path
from analyze_swing_mediapipe import analyze_video


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing video path"}))
        sys.exit(1)

    video_path = sys.argv[1]
    # Optional golfer / club context: key=value args, e.g. height_cm=182 handedness=right
    # club_length_in=37 club_lie_deg=63 (REQ-SYNC-011..013). Missing height => no cm metrics.
    ctx = dict(a.split("=", 1) for a in sys.argv[2:] if "=" in a)

    def num(key):
        try:
            return float(ctx[key]) if key in ctx else None
        except ValueError:
            return None

    handedness = ctx.get("handedness") if ctx.get("handedness") in ("right", "left") else None
    repo_root = Path(__file__).resolve().parents[3]
    model_path = str(repo_root / ".venv-ai" / "models" / "pose_landmarker_full.task")
    result = analyze_video(
        video_path,
        model_path,
        golfer_height_cm=num("height_cm"),
        handedness=handedness,
        club_length_in=num("club_length_in"),
        club_lie_deg=num("club_lie_deg"),
    )

    # Expose normalized top-level fields expected by Kinetra Mobile
    res_str = str(result.get("resolution", "1080x1920"))
    parts = res_str.split("x")
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        result["width"] = int(parts[0])
        result["height"] = int(parts[1])
    role = result.get("camera_angle_auto", {}).get("role")
    if role in ("dtl", "face_on"):
        result["camera_angle"] = role

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()

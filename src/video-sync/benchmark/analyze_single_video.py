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
    repo_root = Path(__file__).resolve().parents[3]
    model_path = str(repo_root / ".venv-ai" / "models" / "pose_landmarker_full.task")
    result = analyze_video(video_path, model_path)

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

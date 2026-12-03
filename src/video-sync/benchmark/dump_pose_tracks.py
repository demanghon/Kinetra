#!/usr/bin/env python3
"""
Parity fixtures for the on-device swing analysis (ticket 20).

For every swing video in fixtures/videos/*.mov, writes to fixtures/pose-tracks/:
  <slug>.track.json     pose track (what the Android module `kinetra-pose` returns)
  <slug>.expected.json  companion analysis of that track for each context in CONTEXTS

`apps/mobile/src/domain/swing-analysis.test.ts` replays the TypeScript port on the track and
compares it with the expected output. A track pulled from the phone (pose replay bench) can
be analysed with `--track <file>` to compare device and PC MediaPipe.
"""

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analyze_swing_mediapipe import analyze_pose_track, extract_pose_track  # noqa: E402

CONTEXTS = {
    "profile_right_i7": {"golfer_height_cm": 180.0, "handedness": "right", "club_length_in": 37.0, "club_lie_deg": 62.5},
    "no_profile": {"golfer_height_cm": None, "handedness": None, "club_length_in": 37.0, "club_lie_deg": 62.5},
}


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def expected_for(track):
    out = {}
    for key, ctx in CONTEXTS.items():
        res = analyze_pose_track(track, **ctx)
        res.pop("benchmark", None)
        res.pop("video_file", None)
        out[key] = {"context": ctx, "result": res}
    return out


def main():
    root = Path(__file__).resolve().parents[3]
    if len(sys.argv) == 3 and sys.argv[1] == "--track":
        track = json.loads(Path(sys.argv[2]).read_text())
        print(json.dumps(expected_for(track), ensure_ascii=False))
        return
    model = root / ".venv-ai/models/pose_landmarker_full.task"
    out_dir = root / "fixtures/pose-tracks"
    out_dir.mkdir(parents=True, exist_ok=True)
    for video in sorted((root / "fixtures/videos").glob("*.mov")):
        track = extract_pose_track(str(video), str(model))
        track["benchmark"] = {}  # machine dependent, kept out of versioned fixtures
        s = slug(video.stem)
        (out_dir / f"{s}.track.json").write_text(json.dumps(track, separators=(",", ":")))
        (out_dir / f"{s}.expected.json").write_text(json.dumps(expected_for(track), ensure_ascii=False, separators=(",", ":")))
        print(f"{video.name}: {len(track['frames'])}/{track['total_frames']} frames -> {s}")


if __name__ == "__main__":
    main()

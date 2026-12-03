#!/usr/bin/env python3
"""
Device vs companion MediaPipe (ticket 20). For each <clip>.track.json pulled from the phone's
pose replay bench, compares with fixtures/pose-tracks/<slug>.track.json (PC):
landmark distance per frame, phases (ms) and metrics, both analysed by analyze_pose_track
with the same golfer/club context. Prints a markdown table.

  python compare_device_tracks.py <dir with device *.track.json>
"""
import json
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from analyze_swing_mediapipe import analyze_pose_track  # noqa: E402
from dump_pose_tracks import CONTEXTS, slug  # noqa: E402

KEYS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]  # shoulders, elbows, wrists, hips, knees, ankles
METRICS = ["tempo_ratio", "backswing_ms", "downswing_ms", "spine_p1_deg", "spine_p7_deg",
           "head_stability_cm", "early_extension_cm", "pelvic_shift_cm", "lead_arm_ext_p8_deg"]


def main():
    root = Path(__file__).resolve().parents[3]
    ctx = CONTEXTS["profile_right_i7"]
    rows = []
    for dev_path in sorted(Path(sys.argv[1]).glob("*.track.json")):
        stem = re.sub(r"\.(mov|mp4)\.track\.json$", "", dev_path.name)
        pc_path = root / "fixtures/pose-tracks" / f"{slug(stem.replace('_', ' '))}.track.json"
        if not pc_path.exists():
            continue
        dev = json.loads(dev_path.read_text())
        pc = json.loads(pc_path.read_text())
        pcf = {f["i"]: f["lm"] for f in pc["frames"]}
        dists = []
        for f in dev["frames"]:
            if f["i"] in pcf:
                a = np.array(f["lm"]).reshape(33, 2)[KEYS]
                b = np.array(pcf[f["i"]]).reshape(33, 2)[KEYS]
                dists.append(np.linalg.norm(a - b, axis=1).mean())
        rd = analyze_pose_track(dev, **ctx)
        rp = analyze_pose_track(pc, **ctx)
        dph = {k: round((rd["phases_s"][k] - rp["phases_s"][k]) * 1000) for k in rp["phases_s"]}
        b = dev.get("benchmark", {})
        rows.append((stem, dev, pc, dists, rd, rp, dph, b))

    print("| Clip | Frames posées tél./PC | Écart landmarks moyen (% image) | P95 | Angle tél./PC | Phases ≠ (ms) | Délégué | Inférence moy. | Temps total |")
    print("|---|---|---|---|---|---|---|---|---|")
    for stem, dev, pc, d, rd, rp, dph, b in rows:
        diff = ", ".join(f"{k} {v:+d}" for k, v in dph.items() if v) or "aucune"
        print(f"| {stem} | {len(dev['frames'])}/{len(pc['frames'])} | {np.mean(d):.2f} | {np.percentile(d, 95):.2f} | "
              f"{rd['camera_angle_auto']['role']}/{rp['camera_angle_auto']['role']} | {diff} | {b.get('delegate')} | "
              f"{b.get('mean_inference_ms')} ms | {b.get('wall_s')} s |")
    print()
    print("| Clip | " + " | ".join(METRICS) + " |")
    print("|---|" + "---|" * len(METRICS))
    for stem, dev, pc, d, rd, rp, dph, b in rows:
        cells = [f"{rd['metrics'][m]} / {rp['metrics'][m]}" for m in METRICS]
        print(f"| {stem} (tél. / PC) | " + " | ".join(cells) + " |")


if __name__ == "__main__":
    main()

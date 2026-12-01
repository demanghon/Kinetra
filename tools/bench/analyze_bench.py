#!/usr/bin/env python3
"""Bench analysis of GeoTrick KSW1 swings (REQ-IMU-014): saturation, impact, separability, V_head.

    python3 tools/bench/analyze_bench.py fixtures/captures/<session> [--labels labels.csv]
            [--club-length-in 37.0] [--imu-height-mm 6] [--shaft-axis z] [--out-prefix path/bench_report]

Inputs: every *.ksw1 under the given paths. Per swing, club length / IMU height come from the sibling
capture.json when present (CLI values override), labels from <session>/labels.csv when present.
Outputs: <prefix>.md (Markdown report) and <prefix>.csv (one row per swing).

V_head here is the REQ-IMU-012 first-order estimate |omega_perp| x (club length - IMU height): it ignores
the hands' linear velocity and shaft kick, so it is TOLERANT_ESTIMATED and uncalibrated (REQ-IMU-013).
When a gyro axis is saturated (>= 1990 dps) near the reference instant, the value is only a lower bound.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ksw1 import ACCEL_SAT_G, GYRO_SAT_DPS, Ksw1Swing  # noqa: E402

IMPACT_JERK_G = 4.0        # |a_i[k] - a_i[k-1]| on any axis (same as the firmware)
PDM_RATIO = 4.0            # PDM peak / pre-swing baseline
PDM_MIN_ABS = 300
DRY_MIN_DPS = 600.0        # REQ-IMU-004
MPS_TO_MPH = 2.2369363
AXES = "xyz"


@dataclass
class SwingReport:
    file: str
    swing_id: int
    label: str
    club: str
    fw_class: str
    class_est: str
    peak_gx_dps: float
    peak_gy_dps: float
    peak_gz_dps: float
    peak_gnorm_dps: float
    t_peak_ms: float
    gyro_sat_ms: float
    gyro_sat_axes: str
    accel_peak_g: float
    accel_sat_ms: float
    accel_sat_before_impact: bool
    accel_sat_before_impact_ms: float
    jerk_max_g: float
    t_impact_accel_ms: Optional[float]
    impact_accel: bool
    pdm_baseline: float
    pdm_peak: float
    pdm_ratio: float
    t_pdm_peak_ms: Optional[float]
    impact_pdm: bool
    pdm_minus_accel_ms: Optional[float]
    lever_arm_m: Optional[float]
    omega_perp_ref_dps: float
    v_head_ref_mps: Optional[float]
    v_head_ref_mph: Optional[float]
    v_head_peak_mph: Optional[float]
    v_head_lower_bound: bool
    v_ref_instant: str
    temp_c: float
    battery_mv: int
    fw_gyro_sat: bool
    fw_accel_sat_before: bool
    fw_pdm_peak: bool


def _load_capture_json(ksw1_path: Path) -> Dict:
    p = ksw1_path.parent / "capture.json"
    if p.exists():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


def _load_labels(path: Optional[Path]) -> Dict[int, Dict[str, str]]:
    if not path or not path.exists():
        return {}
    out = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if (row.get("swing_id") or "").strip():
                out[int(row["swing_id"])] = {k: (v or "").strip() for k, v in row.items()}
    return out


def _norm_label(label: str) -> str:
    label = (label or "").lower()
    if label in ("ball", "ball_strike", "strike", "coup"):
        return "ball_strike"
    if label in ("dry", "dry_swing", "essai", "practice"):
        return "dry_swing"
    return label or ""


def analyze_swing(swing: Ksw1Swing, *, file: str = "", label: str = "", club: str = "",
                  club_length_in: Optional[float] = None, imu_height_mm: Optional[float] = None,
                  shaft_axis: str = "z") -> SwingReport:
    h = swing.header
    odr = float(h.odr_hz)
    raw = np.frombuffer(swing.samples.tobytes(), dtype="<i2").reshape(-1, 6).astype(np.float64)
    a = raw[:, :3] * swing.accel_g_per_lsb
    w = raw[:, 3:] * swing.gyro_dps_per_lsb
    n = a.shape[0]
    pre = h.pre_trigger_samples
    t_ms = (np.arange(n) - pre) / odr * 1000.0

    gnorm = np.linalg.norm(w, axis=1)
    i_peak = int(np.argmax(gnorm))
    gyro_sat_mask = np.abs(w) >= GYRO_SAT_DPS - 1e-9
    gyro_sat_any = gyro_sat_mask.any(axis=1)
    accel_sat_any = (np.abs(a) >= ACCEL_SAT_G - 1e-9).any(axis=1)

    jerk = np.zeros(n)
    jerk[1:] = np.max(np.abs(np.diff(a, axis=0)), axis=1)
    lo = max(1, i_peak - int(0.30 * odr))
    hi = min(n, i_peak + int(0.20 * odr))
    i_jerk = lo + int(np.argmax(jerk[lo:hi])) if hi > lo else i_peak
    jerk_max = float(jerk[i_jerk])
    impact_accel = jerk_max >= IMPACT_JERK_G
    if impact_accel:  # first sample of the shock
        above = np.nonzero(jerk[lo:hi] >= IMPACT_JERK_G)[0]
        i_jerk = lo + int(above[0])

    pdm = np.asarray(swing.pdm, dtype=np.float64)
    pdm_t_ms = (h.start_us - h.trigger_us) / 1000.0 + np.arange(len(pdm)) + 0.5
    base_n = min(len(pdm), 600)
    pdm_base = float(np.median(pdm[:base_n])) if base_n else 0.0
    ref_t = t_ms[i_jerk] if impact_accel else t_ms[i_peak]
    win = (pdm_t_ms >= ref_t - 50) & (pdm_t_ms <= ref_t + 50)
    if win.any() and len(pdm):
        j_rel = int(np.argmax(pdm[win]))
        j_pk = int(np.nonzero(win)[0][j_rel])
        pdm_peak = float(pdm[j_pk])
        t_pdm = float(pdm_t_ms[j_pk])
    else:
        pdm_peak, t_pdm = 0.0, None
    pdm_ratio = pdm_peak / max(pdm_base, 1.0)
    impact_pdm = pdm_peak >= PDM_MIN_ABS and pdm_ratio >= PDM_RATIO

    if impact_accel and impact_pdm:
        cls = "ball_strike"
    elif not impact_accel and not impact_pdm and gnorm[i_peak] >= DRY_MIN_DPS:
        cls = "dry_swing"
    else:
        cls = "unknown"

    i_ref = i_jerk if impact_accel else i_peak
    sat_before = accel_sat_any[: max(0, i_ref - 1)]  # strictly before the shock sample

    shaft = AXES.index(shaft_axis)
    perp = [k for k in range(3) if k != shaft]
    omega_perp = np.linalg.norm(w[:, perp], axis=1)
    lever = None
    if club_length_in is not None:
        lever = club_length_in * 0.0254 - (imu_height_mm or 0.0) / 1000.0
    v_ref = v_peak = None
    if lever is not None:
        # mean of the 3 samples just before the reference instant (the impact shock corrupts the gyro after it)
        k0, k1 = max(0, i_ref - 3), max(1, i_ref)
        v_ref = float(np.mean(omega_perp[k0:k1])) * math.pi / 180.0 * lever
        v_peak = float(np.max(omega_perp)) * math.pi / 180.0 * lever * MPS_TO_MPH
    near = slice(max(0, i_ref - 8), min(n, i_ref + 2))
    lower_bound = bool(gyro_sat_any[near].any() or gyro_sat_any[max(0, i_peak - 2): i_peak + 3].any())

    sat_axes = "".join(AXES[k] for k in range(3) if gyro_sat_mask[:, k].any())
    return SwingReport(
        file=file, swing_id=h.swing_id, label=_norm_label(label), club=club, fw_class=h.classification,
        class_est=cls,
        peak_gx_dps=float(np.max(np.abs(w[:, 0]))), peak_gy_dps=float(np.max(np.abs(w[:, 1]))),
        peak_gz_dps=float(np.max(np.abs(w[:, 2]))), peak_gnorm_dps=float(gnorm[i_peak]), t_peak_ms=float(t_ms[i_peak]),
        gyro_sat_ms=float(gyro_sat_any.sum() / odr * 1000.0), gyro_sat_axes=sat_axes,
        accel_peak_g=float(np.max(np.abs(a))), accel_sat_ms=float(accel_sat_any.sum() / odr * 1000.0),
        accel_sat_before_impact=bool(sat_before.any()),
        accel_sat_before_impact_ms=float(sat_before.sum() / odr * 1000.0),
        jerk_max_g=jerk_max, t_impact_accel_ms=float(t_ms[i_jerk]) if impact_accel else None, impact_accel=impact_accel,
        pdm_baseline=pdm_base, pdm_peak=pdm_peak, pdm_ratio=float(pdm_ratio), t_pdm_peak_ms=t_pdm,
        impact_pdm=impact_pdm,
        pdm_minus_accel_ms=(t_pdm - float(t_ms[i_jerk])) if (impact_accel and t_pdm is not None) else None,
        lever_arm_m=lever, omega_perp_ref_dps=float(np.mean(omega_perp[max(0, i_ref - 3):max(1, i_ref)])),
        v_head_ref_mps=v_ref, v_head_ref_mph=v_ref * MPS_TO_MPH if v_ref is not None else None,
        v_head_peak_mph=v_peak, v_head_lower_bound=lower_bound,
        v_ref_instant="impact" if impact_accel else "omega_peak",
        temp_c=h.temperature_c, battery_mv=h.battery_mv, fw_gyro_sat=h.gyro_sat_any,
        fw_accel_sat_before=h.accel_sat_before_trigger, fw_pdm_peak=h.pdm_peak,
    )


# --------------------------------------------------------------------------------------------------
# Session-level statistics
# --------------------------------------------------------------------------------------------------

def best_threshold(pos: Sequence[float], neg: Sequence[float]) -> Dict:
    """Single threshold 'feature >= t => positive' maximising accuracy; margin > 0 means perfect separation."""
    if not pos or not neg:
        return {"threshold": None, "accuracy": None, "margin": None}
    vals = sorted(set(list(pos) + list(neg)))
    best = (0.0, None)
    for t in vals:
        acc = (sum(p >= t for p in pos) + sum(q < t for q in neg)) / (len(pos) + len(neg))
        if acc > best[0]:
            best = (acc, t)
    margin = min(pos) - max(neg)
    return {"threshold": best[1], "accuracy": best[0], "margin": margin}


def session_summary(reports: List[SwingReport]) -> Dict:
    s: Dict = {"n": len(reports)}
    if not reports:
        return s
    s["gyro_sat_swings"] = sum(r.gyro_sat_ms > 0 for r in reports)
    s["accel_sat_before_impact_swings"] = sum(r.accel_sat_before_impact for r in reports)
    s["max_gnorm_dps"] = max(r.peak_gnorm_dps for r in reports)
    by_club: Dict[str, List[SwingReport]] = {}
    for r in reports:
        by_club.setdefault(r.club or "?", []).append(r)
    s["by_club"] = {
        c: {
            "n": len(rs),
            "peak_gnorm_dps_median": float(np.median([r.peak_gnorm_dps for r in rs])),
            "gyro_sat_swings": sum(r.gyro_sat_ms > 0 for r in rs),
            "accel_sat_before_impact_swings": sum(r.accel_sat_before_impact for r in rs),
            "v_head_ref_mph_median": (float(np.median([r.v_head_ref_mph for r in rs if r.v_head_ref_mph is not None]))
                                      if any(r.v_head_ref_mph is not None for r in rs) else None),
            "v_head_lower_bound_swings": sum(r.v_head_lower_bound for r in rs),
        }
        for c, rs in sorted(by_club.items())
    }
    labeled = [r for r in reports if r.label in ("ball_strike", "dry_swing")]
    s["labeled"] = len(labeled)
    if labeled:
        ball = [r for r in labeled if r.label == "ball_strike"]
        dry = [r for r in labeled if r.label == "dry_swing"]
        s["separability"] = {
            "n_ball": len(ball), "n_dry": len(dry),
            "jerk_max_g": best_threshold([r.jerk_max_g for r in ball], [r.jerk_max_g for r in dry]),
            "pdm_ratio": best_threshold([r.pdm_ratio for r in ball], [r.pdm_ratio for r in dry]),
            "analysis_accuracy": sum(r.class_est == r.label for r in labeled) / len(labeled),
            "firmware_accuracy": sum(r.fw_class == r.label for r in labeled) / len(labeled),
            "analysis_unknown": sum(r.class_est == "unknown" for r in labeled),
        }
        lags = [r.pdm_minus_accel_ms for r in ball if r.pdm_minus_accel_ms is not None]
        if lags:
            s["pdm_minus_accel_ms_median"] = float(np.median(lags))
    return s


def _fmt(v, nd=1) -> str:
    if v is None:
        return "—"
    if isinstance(v, bool):
        return "oui" if v else "non"
    if isinstance(v, float):
        return f"{v:.{nd}f}"
    return str(v)


def render_markdown(reports: List[SwingReport], summary: Dict, title: str) -> str:
    L = [f"# Rapport banc GeoTrick — {title}", "",
         "Analyse hors ligne des paquets KSW1 (`REQ-IMU-014`). Seuils : gyro saturé `|ω_i| ≥ 1990 °/s`, "
         "accéléro saturé `|a_i| ≥ 15,95 g`, impact accéléro `|Δa| ≥ 4 g` entre deux échantillons, impact PDM "
         f"pic ≥ {PDM_RATIO:g} × ligne de base et ≥ {PDM_MIN_ABS}.", "",
         "`V_head` = |ω⊥| × (longueur club − hauteur IMU), juste avant l'impact (ou au pic de ω pour un swing à vide) : "
         "**`TOLERANT_ESTIMATED`, non étalonné** (`REQ-IMU-012/013`). « borne basse » = gyro saturé à cet instant.", "",
         "## Synthèse séance", ""]
    L.append(f"- Swings analysés : **{summary.get('n', 0)}**")
    if reports:
        L.append(f"- Swings avec saturation gyro : **{summary['gyro_sat_swings']}** ; ‖ω‖ max : "
                 f"**{summary['max_gnorm_dps']:.0f} °/s**")
        L.append(f"- Swings avec accéléro saturé **avant** l'impact : **{summary['accel_sat_before_impact_swings']}**")
        if "pdm_minus_accel_ms_median" in summary:
            L.append(f"- Décalage médian pic PDM − choc accéléro : {summary['pdm_minus_accel_ms_median']:.1f} ms "
                     "(alignement horloge micro / IMU)")
        L += ["", "| Club | n | ‖ω‖ médian (°/s) | saturés gyro | accéléro saturé avant impact | V_head médiane (mph) | dont bornes basses |",
              "| :--- | ---: | ---: | ---: | ---: | ---: | ---: |"]
        for c, d in summary["by_club"].items():
            L.append(f"| {c} | {d['n']} | {d['peak_gnorm_dps_median']:.0f} | {d['gyro_sat_swings']} | "
                     f"{d['accel_sat_before_impact_swings']} | {_fmt(d['v_head_ref_mph_median'])} | {d['v_head_lower_bound_swings']} |")
    sep = summary.get("separability")
    L += ["", "## Séparabilité `ball_strike` / `dry_swing`", ""]
    if not sep:
        L.append("Aucun swing étiqueté : remplir `labels.csv` (colonne `label` = `ball` ou `dry`).")
    else:
        L.append(f"- Étiquetés : {sep['n_ball']} coups réels, {sep['n_dry']} swings à vide")
        for feat, name in (("jerk_max_g", "choc accéléro max (g/échantillon)"), ("pdm_ratio", "pic PDM / ligne de base")):
            d = sep[feat]
            if d["threshold"] is None:
                L.append(f"- {name} : pas assez de classes étiquetées")
            else:
                verdict = "séparation parfaite" if d["margin"] > 0 else "recouvrement"
                L.append(f"- {name} : meilleur seuil {d['threshold']:.2f} → exactitude {d['accuracy'] * 100:.0f} %, "
                         f"marge {d['margin']:.2f} ({verdict})")
        L.append(f"- Classification analyse vs étiquettes : {sep['analysis_accuracy'] * 100:.0f} % "
                 f"({sep['analysis_unknown']} « unknown ») ; firmware : {sep['firmware_accuracy'] * 100:.0f} %")
    L += ["", "## Détail par swing", "",
          "| id | club | étiquette | classe (analyse / fw) | ‖ω‖ max °/s (x / y / z) | gyro saturé (ms, axes) | a max (g) | a saturé avant impact (ms) | choc (g) | PDM ratio | Δt PDM−choc (ms) | V_head (mph) | T (°C) | VBAT (mV) |",
          "| ---: | :--- | :--- | :--- | :--- | :--- | ---: | :--- | ---: | ---: | ---: | :--- | ---: | ---: |"]
    for r in reports:
        v = "—" if r.v_head_ref_mph is None else f"{r.v_head_ref_mph:.1f}{' ≥ (borne basse)' if r.v_head_lower_bound else ''}"
        L.append(
            f"| {r.swing_id} | {r.club or '—'} | {r.label or '—'} | {r.class_est} / {r.fw_class} | "
            f"{r.peak_gnorm_dps:.0f} ({r.peak_gx_dps:.0f} / {r.peak_gy_dps:.0f} / {r.peak_gz_dps:.0f}) | "
            f"{r.gyro_sat_ms:.1f} {r.gyro_sat_axes or ''} | {r.accel_peak_g:.1f} | "
            f"{'oui' if r.accel_sat_before_impact else 'non'} ({r.accel_sat_before_impact_ms:.1f}) | {r.jerk_max_g:.1f} | "
            f"{r.pdm_ratio:.1f} | {_fmt(r.pdm_minus_accel_ms)} | {v} | {r.temp_c:.1f} | {r.battery_mv} |")
    L.append("")
    return "\n".join(L)


def write_csv(reports: List[SwingReport], path: Path) -> None:
    rows = [asdict(r) for r in reports]
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()) if rows else ["swing_id"])
        w.writeheader()
        w.writerows(rows)


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("paths", nargs="+", type=Path, help="session folders or .ksw1 files")
    ap.add_argument("--labels", type=Path, help="CSV swing_id,label,club,notes (default <session>/labels.csv)")
    ap.add_argument("--club-length-in", type=float, help="override club length for every swing (inches)")
    ap.add_argument("--imu-height-mm", type=float, help="override IMU height above grip end (mm)")
    ap.add_argument("--shaft-axis", choices=list(AXES), default="z",
                    help="sensor axis along the shaft (z when the XIAO lies flat on the grip end)")
    ap.add_argument("--out-prefix", type=Path, help="output prefix (default <first folder>/bench_report)")
    args = ap.parse_args(argv)

    files: List[Path] = []
    for p in args.paths:
        files += sorted(p.rglob("*.ksw1")) if p.is_dir() else [p]
    if not files:
        print("no .ksw1 file found", file=sys.stderr)
        return 1
    first_dir = args.paths[0] if args.paths[0].is_dir() else args.paths[0].parent
    labels = _load_labels(args.labels or first_dir / "labels.csv")

    reports = []
    for f in files:
        sw = Ksw1Swing.read(f)
        cap = _load_capture_json(f)
        row = labels.get(sw.header.swing_id, {})
        club_code = row.get("club") or (cap.get("club") or {}).get("code", "")
        length = args.club_length_in if args.club_length_in is not None else (cap.get("club") or {}).get("length_in")
        height = args.imu_height_mm if args.imu_height_mm is not None else \
            (cap.get("sensor_mount") or {}).get("imu_height_above_grip_end_mm")
        label = row.get("label") or ""
        if not label and (cap.get("kinetra_outputs") or {}).get("label_source") == "golfer_notes":
            label = (cap.get("imu_swing") or {}).get("classification", "")
        reports.append(analyze_swing(sw, file=str(f), label=label, club=club_code, club_length_in=length,
                                     imu_height_mm=height, shaft_axis=args.shaft_axis))
    reports.sort(key=lambda r: r.swing_id)
    summary = session_summary(reports)
    prefix = args.out_prefix or first_dir / "bench_report"
    prefix.parent.mkdir(parents=True, exist_ok=True)
    md = render_markdown(reports, summary, first_dir.name)
    Path(str(prefix) + ".md").write_text(md, encoding="utf-8")
    write_csv(reports, Path(str(prefix) + ".csv"))
    print(md)
    print(f"\n-> {prefix}.md, {prefix}.csv")
    return 0


if __name__ == "__main__":
    sys.exit(main())

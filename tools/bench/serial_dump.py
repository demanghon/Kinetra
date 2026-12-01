#!/usr/bin/env python3
"""Pull KSW1 swings from the GeoTrick bench firmware over USB serial into a capture session.

Layout written (one bundle per swing, ADR-0009 / schemas/reference-capture.schema.json):

    fixtures/captures/<session>/swing_0007/swing.ksw1      raw stream (header + samples + PDM)
    fixtures/captures/<session>/swing_0007/capture.json    schema-validated metadata (imu_swing part)

Examples:
    python3 tools/bench/serial_dump.py --status
    python3 tools/bench/serial_dump.py --settime            # before the series: date swings with PC time
    python3 tools/bench/serial_dump.py --session 2026-12-02-bench-7i --club 7i
    python3 tools/bench/serial_dump.py --session 2026-12-02-bench-7i --labels labels.csv --ack
    python3 tools/bench/serial_dump.py --import-dir some/dir --session offline-import   # .ksw1 already on disk

Requires pyserial (`python3 -m pip install --user pyserial`) for device access; --import-dir does not.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ksw1 import Ksw1Swing, crc32  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "schemas" / "reference-capture.schema.json"
DEFAULT_CAPTURES = REPO_ROOT / "fixtures" / "captures"

# Typical catalogue values; override with --club-* or a labels CSV (length_source stays "catalog" unless
# --length-measured is given, REQ-IMU-012).
CLUB_PRESETS: Dict[str, Dict] = {
    "7i": {"code": "7i", "category": "iron", "loft_deg": 34.0, "length_in": 37.0, "lie_deg": 62.5},
    "6i": {"code": "6i", "category": "iron", "loft_deg": 30.0, "length_in": 37.5, "lie_deg": 62.0},
    "pw": {"code": "pw", "category": "wedge", "loft_deg": 46.0, "length_in": 35.75, "lie_deg": 64.0},
    "driver": {"code": "driver", "category": "driver", "loft_deg": 10.5, "length_in": 45.5, "lie_deg": 58.0},
    "3w": {"code": "3w", "category": "wood", "loft_deg": 15.0, "length_in": 43.0, "lie_deg": 58.5},
}

ENCLOSURE_DEFAULTS = {  # imu height above grip end (mm), added mass (g)
    "bench-tape": (6.0, 7.0),
    "v2-round": (10.0, 28.0),
}

BEGIN_RE = re.compile(rb"^BEGIN KSW1 id=(\d+) len=(\d+)$")
END_RE = re.compile(rb"^END KSW1 id=(\d+) crc32=([0-9A-Fa-f]{8})$")


class DumpError(RuntimeError):
    pass


# --------------------------------------------------------------------------------------------------
# Serial protocol
# --------------------------------------------------------------------------------------------------

def _readline(port, timeout_s: float) -> bytes:
    deadline = time.monotonic() + timeout_s
    buf = bytearray()
    while time.monotonic() < deadline:
        b = port.read(1)
        if not b:
            continue
        if b == b"\n":
            return bytes(buf).rstrip(b"\r")
        buf += b
    raise DumpError(f"timeout waiting for a line (got {bytes(buf)[:60]!r})")


def _readexact(port, n: int, timeout_s: float) -> bytes:
    deadline = time.monotonic() + timeout_s
    buf = bytearray()
    while len(buf) < n and time.monotonic() < deadline:
        buf += port.read(n - len(buf))
    if len(buf) != n:
        raise DumpError(f"timeout: got {len(buf)} / {n} bytes")
    return bytes(buf)


def read_dump_frames(port, terminator: bytes, timeout_s: float = 20.0, log=print) -> Iterator[Tuple[int, bytes]]:
    """Yield (swing_id, stream) for each BEGIN/END frame until a line starting with `terminator`.

    Lines that are not part of the framing (EVT ..., stray output) are logged and skipped. Each frame's
    CRC-32 is verified; the stream is also parsed as KSW1 before being yielded.
    """
    while True:
        line = _readline(port, timeout_s)
        if line.startswith(terminator):
            return
        if line.startswith(b"ERR"):
            raise DumpError(line.decode(errors="replace"))
        m = BEGIN_RE.match(line)
        if not m:
            if line:
                log(f"  (device) {line.decode(errors='replace')}")
            continue
        swing_id, n = int(m.group(1)), int(m.group(2))
        data = _readexact(port, n, timeout_s)
        tail = _readline(port, timeout_s)
        if tail == b"":
            tail = _readline(port, timeout_s)
        e = END_RE.match(tail)
        if not e or int(e.group(1)) != swing_id:
            raise DumpError(f"bad END line for swing {swing_id}: {tail[:80]!r}")
        if int(e.group(2), 16) != crc32(data):
            raise DumpError(f"CRC-32 mismatch on swing {swing_id}")
        Ksw1Swing.parse(data)  # raises on a malformed stream
        yield swing_id, data


def send(port, command: str) -> None:
    port.reset_input_buffer()
    port.write((command + "\n").encode("ascii"))
    port.flush()


def read_until_ok(port, ok_prefix: bytes, timeout_s: float = 10.0) -> List[str]:
    lines = []
    while True:
        line = _readline(port, timeout_s)
        if line.startswith(b"ERR"):
            raise DumpError(line.decode(errors="replace"))
        lines.append(line.decode(errors="replace"))
        if line.startswith(ok_prefix):
            return lines


def open_port(name: Optional[str]):
    try:
        import serial  # type: ignore
        from serial.tools import list_ports  # type: ignore
    except ImportError as exc:  # pragma: no cover - environment dependent
        raise SystemExit("pyserial is required: python3 -m pip install --user pyserial") from exc
    if not name:
        candidates = [p for p in list_ports.comports()
                      if (p.vid == 0x2886) or "XIAO" in (p.description or "") or "nRF52" in (p.description or "")]
        if not candidates:
            raise SystemExit("No XIAO found; pass --port /dev/ttyACM0 (ls /dev/ttyACM*)")
        name = candidates[0].device
    port = serial.Serial(name, 115200, timeout=0.2)
    port.dtr = True  # TinyUSB CDC only transmits when DTR is set
    time.sleep(0.3)
    return port


# --------------------------------------------------------------------------------------------------
# capture.json
# --------------------------------------------------------------------------------------------------

def load_labels(path: Optional[Path]) -> Dict[int, Dict[str, str]]:
    """CSV columns: swing_id,label,club,notes  (label: ball|dry|other; club: preset key such as 7i/driver)."""
    if not path:
        return {}
    out: Dict[int, Dict[str, str]] = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row.get("swing_id", "").strip():
                out[int(row["swing_id"])] = {k: (v or "").strip() for k, v in row.items()}
    return out


def label_to_classification(label: str) -> Optional[str]:
    label = (label or "").lower()
    if label in ("ball", "ball_strike", "strike", "coup"):
        return "ball_strike"
    if label in ("dry", "dry_swing", "essai", "practice"):
        return "dry_swing"
    return None


def club_block(args, club_key: Optional[str]) -> Dict:
    key = (club_key or args.club or "7i").lower()
    if key not in CLUB_PRESETS:
        raise SystemExit(f"unknown club preset {key!r} (known: {', '.join(CLUB_PRESETS)})")
    c = dict(CLUB_PRESETS[key])
    if args.club_length_in is not None and (club_key is None or club_key == args.club):
        c["length_in"] = args.club_length_in
    return {
        "code": c["code"], "category": c["category"], "brand": args.club_brand, "model": args.club_model,
        "loft_deg": c["loft_deg"], "length_in": c["length_in"],
        "length_source": "measured" if args.length_measured else "catalog",
        "lie_deg": c["lie_deg"], "shaft_material": args.shaft_material, "shaft_flex": args.shaft_flex,
        "mount_slot_id": None,
    }


def build_capture(swing: Ksw1Swing, *, session_id: str, started_at: str, swing_index: int, club: Dict,
                  enclosure: str, imu_height_mm: float, added_mass_g: float, handedness: str,
                  height_cm: Optional[float], label: Optional[str], notes: str = "",
                  samples_file: str = "swing.ksw1") -> Dict:
    h = swing.header
    classification = label or h.classification
    offset = h.phone_to_sensor_offset_us
    club = dict(club)
    club["mount_slot_id"] = h.mount_slot_id
    capture = {
        "schema_version": "1.0.0",
        "capture_id": f"{session_id}-swing-{h.swing_id:04d}",
        "session": {"session_id": session_id, "started_at": started_at, "kind": "bench", "ball_type": "unknown",
                    "notes": notes or "GeoTrick bench (REQ-IMU-014)"},
        "swing_index": swing_index,
        "clocks": {
            "phone_wallclock_impact_ms": (h.sensor_us_to_phone_unix_ms(h.trigger_us)
                                          if h.classification == "ball_strike" else None),
            "imu_impact_us": h.trigger_us if h.classification == "ball_strike" else None,
            "phone_to_imu_offset_us": float(offset) if offset is not None else None,
            "video_impact_frame": None,
        },
        "golfer": {"height_cm": height_cm, "handedness": handedness},
        "club": club,
        "sensor_mount": {"imu_height_above_grip_end_mm": imu_height_mm, "enclosure_revision": enclosure,
                         "total_added_mass_g": added_mass_g, "face_alignment_offset_deg": None},
        "imu_swing": {
            "firmware_version": h.fw_version, "odr_hz": h.odr_hz, "accel_full_scale_g": h.accel_fs_g,
            "gyro_full_scale_dps": h.gyro_fs_dps, "temperature_c": h.temperature_c,
            "battery_mv": h.battery_mv or None, "samples_file": samples_file,
            "pdm_envelope_file": samples_file,  # embedded after the samples (KSW1, spec 01 §4.1)
            "sample_count": h.sample_count, "gyro_saturated": h.gyro_sat_any,
            "accel_saturated_before_impact": h.accel_sat_before_trigger, "classification": classification,
        },
        "video": None,
        "kinetra_outputs": {
            "algorithm_versions": {"geotrick_bench_firmware": h.fw_version, "serial_dump": "1"},
            "firmware_flags": {"classification": h.classification, "gyro_sat_any": h.gyro_sat_any,
                               "accel_sat_before_trigger": h.accel_sat_before_trigger, "pdm_peak": h.pdm_peak,
                               "swing_id": h.swing_id, "start_us": h.start_us, "trigger_us": h.trigger_us,
                               "pre_trigger_samples": h.pre_trigger_samples, "pdm_count": h.pdm_count},
            "label_source": "golfer_notes" if label else "firmware",
        },
        "reference_shot": None,
    }
    return capture


def validate_capture(capture: Dict) -> None:
    """Validate against schemas/reference-capture.schema.json (skipped with a warning without jsonschema)."""
    try:
        import jsonschema  # type: ignore
    except ImportError:
        print("warning: jsonschema not installed, capture.json not validated", file=sys.stderr)
        return
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker()).validate(capture)


def save_bundle(out_dir: Path, swing_id: int, stream: bytes, capture_kwargs: Dict) -> Path:
    swing = Ksw1Swing.parse(stream)
    bundle = out_dir / f"swing_{swing_id:04d}"
    bundle.mkdir(parents=True, exist_ok=True)
    (bundle / "swing.ksw1").write_bytes(stream)
    capture = build_capture(swing, **capture_kwargs)
    validate_capture(capture)
    (bundle / "capture.json").write_text(json.dumps(capture, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return bundle


def write_labels_template(out_dir: Path, ids: List[int], default_club: str) -> None:
    path = out_dir / "labels.csv"
    if path.exists():
        return
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["swing_id", "label", "club", "notes"])
        for i in ids:
            w.writerow([i, "", default_club, ""])


# --------------------------------------------------------------------------------------------------

def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", help="serial device (auto-detects the XIAO)")
    ap.add_argument("--session", help="session folder name (default: bench-<UTC timestamp>)")
    ap.add_argument("--out", type=Path, default=DEFAULT_CAPTURES, help="captures root (default fixtures/captures)")
    ap.add_argument("--status", action="store_true", help="print STATUS and exit")
    ap.add_argument("--list", action="store_true", help="print LIST and exit")
    ap.add_argument("--settime", action="store_true", help="send SETTIME <PC unix ms> and exit")
    ap.add_argument("--erase", action="store_true", help="ERASE all swings on the device and exit")
    ap.add_argument("--ack", action="store_true", help="ACK (free) each swing on the device once saved")
    ap.add_argument("--import-dir", type=Path, help="build bundles from existing .ksw1 files instead of a device")
    ap.add_argument("--labels", type=Path, help="CSV swing_id,label,club,notes (label ball|dry)")
    ap.add_argument("--club", default="7i", help=f"default club preset ({', '.join(CLUB_PRESETS)})")
    ap.add_argument("--club-length-in", type=float, help="override club length (inches, REQ-IMU-012)")
    ap.add_argument("--length-measured", action="store_true", help="length was measured (flat method)")
    ap.add_argument("--club-brand", default="unknown")
    ap.add_argument("--club-model", default="unknown")
    ap.add_argument("--shaft-material", default=None)
    ap.add_argument("--shaft-flex", default=None)
    ap.add_argument("--enclosure", default="bench-tape", help="bench-tape | v2-round | ...")
    ap.add_argument("--imu-height-mm", type=float, help="IMU height above grip end (mm)")
    ap.add_argument("--added-mass-g", type=float, help="total added mass at the grip end (g)")
    ap.add_argument("--handedness", choices=["right", "left"], default="right")
    ap.add_argument("--height-cm", type=float, default=None)
    ap.add_argument("--notes", default="")
    args = ap.parse_args(argv)

    if args.erase or args.status or args.list or args.settime:
        port = open_port(args.port)
        if args.status:
            send(port, "STATUS")
            print("\n".join(read_until_ok(port, b"OK STATUS")))
        if args.list:
            send(port, "LIST")
            print("\n".join(read_until_ok(port, b"OK LIST")))
        if args.settime:
            ms = int(time.time() * 1000)
            send(port, f"SETTIME {ms}")
            print("\n".join(read_until_ok(port, b"OK SETTIME")))
        if args.erase:
            send(port, "ERASE")
            print("\n".join(read_until_ok(port, b"OK ERASE", timeout_s=30)))
        return 0

    session = args.session or "bench-" + dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_dir = args.out / session
    out_dir.mkdir(parents=True, exist_ok=True)
    labels = load_labels(args.labels)
    started_at = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    default_height, default_mass = ENCLOSURE_DEFAULTS.get(args.enclosure, (6.0, 7.0))

    def kwargs_for(swing_id: int, index: int) -> Dict:
        row = labels.get(swing_id, {})
        club_key = row.get("club") or None
        return dict(session_id=session, started_at=started_at, swing_index=index,
                    club=club_block(args, club_key), enclosure=args.enclosure,
                    imu_height_mm=args.imu_height_mm if args.imu_height_mm is not None else default_height,
                    added_mass_g=args.added_mass_g if args.added_mass_g is not None else default_mass,
                    handedness=args.handedness, height_cm=args.height_cm,
                    label=label_to_classification(row.get("label", "")),
                    notes="; ".join(x for x in (args.notes, row.get("notes", "")) if x))

    saved: List[int] = []
    if args.import_dir:
        files = sorted(args.import_dir.rglob("*.ksw1"))
        for index, f in enumerate(files):
            stream = f.read_bytes()
            sid = Ksw1Swing.parse(stream).header.swing_id
            save_bundle(out_dir, sid, stream, kwargs_for(sid, index))
            saved.append(sid)
    else:
        port = open_port(args.port)
        send(port, "DUMPALL")
        frames = list(read_dump_frames(port, b"OK DUMPALL"))
        for index, (sid, stream) in enumerate(frames):
            bundle = save_bundle(out_dir, sid, stream, kwargs_for(sid, index))
            saved.append(sid)
            print(f"saved swing {sid} -> {bundle.relative_to(REPO_ROOT) if bundle.is_relative_to(REPO_ROOT) else bundle}")
            if args.ack:
                send(port, f"ACK {sid}")
                read_until_ok(port, b"OK ACK")
    write_labels_template(out_dir, saved, args.club)
    print(f"{len(saved)} swing(s) in {out_dir}")
    if not args.labels:
        print(f"fill {out_dir / 'labels.csv'} (ball / dry, club, impact zone notes) then re-run with --labels "
              f"or pass it to analyze_bench.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())

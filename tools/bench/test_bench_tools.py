"""Unit tests for the bench tools.  Run:  python3 -m unittest discover -s tools/bench -v"""

from __future__ import annotations

import io
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import ksw1  # noqa: E402
from ksw1 import ChunkReassembler, Ksw1Error, Ksw1Header, Ksw1Swing, encode_chunks, synth_swing  # noqa: E402

FIRMWARE_HEADER = Path(__file__).resolve().parents[2] / "hardware/firmware/geotrick_bench/ksw1_format.h"


class HeaderLayoutTest(unittest.TestCase):
    def test_header_is_64_bytes_with_spec_offsets(self):
        h = Ksw1Header(swing_id=0x1234, sample_count=3320, pre_trigger_samples=1992, start_us=0xA1B2C3D4,
                       trigger_us=0x01020304, temp_c_x100=-512, battery_mv=3987, mount_slot_id=7,
                       flags=ksw1.make_flags(True, False, True, "ball_strike"), pdm_count=2000,
                       phone_unix_ms_ref=1764583200123, sensor_us_at_ref=0xDEADBEEF)
        b = h.pack()
        self.assertEqual(len(b), 64)
        self.assertEqual(b[0:4], b"KSW1")
        self.assertEqual(b[4], 1)
        self.assertEqual(b[5], 64)
        self.assertEqual(struct.unpack_from("<H", b, 6)[0], 0x1234)
        self.assertEqual(b[8:16], b"gtb-0.1\0")
        self.assertEqual(struct.unpack_from("<H", b, 16)[0], 1660)
        self.assertEqual(b[18], 16)
        self.assertEqual(struct.unpack_from("<H", b, 19)[0], 2000)
        self.assertEqual(struct.unpack_from("<HH", b, 21), (3320, 1992))
        self.assertEqual(struct.unpack_from("<II", b, 25), (0xA1B2C3D4, 0x01020304))
        self.assertEqual(struct.unpack_from("<hH", b, 33), (-512, 3987))
        self.assertEqual(b[37], 7)
        self.assertEqual(b[38], 0x15)  # gyro sat | pdm peak | class 1 << 4
        self.assertEqual(struct.unpack_from("<H", b, 39)[0], 2000)
        self.assertEqual(struct.unpack_from("<QI", b, 41), (1764583200123, 0xDEADBEEF))
        self.assertEqual(b[53:64], bytes(11))
        self.assertEqual(Ksw1Header.unpack(b), h)

    def test_firmware_header_declares_the_same_offsets(self):
        src = FIRMWARE_HEADER.read_text(encoding="utf-8")
        for field, off in (("odr_hz", 16), ("start_us", 25), ("flags", 38), ("phone_unix_ms_ref", 41),
                           ("sensor_us_at_ref", 49), ("reserved", 53)):
            self.assertIn(f"offsetof(Header, {field}) == {off}", src)
        self.assertIn("kPreTriggerSamples = 1992", src)
        self.assertIn("kPostTriggerSamples = 1328", src)

    def test_flag_helpers(self):
        h = Ksw1Header(swing_id=1, flags=ksw1.make_flags(False, True, False, "dry_swing"))
        self.assertFalse(h.gyro_sat_any)
        self.assertTrue(h.accel_sat_before_trigger)
        self.assertFalse(h.pdm_peak)
        self.assertEqual(h.classification, "dry_swing")

    def test_bad_magic_and_truncation_rejected(self):
        sw = synth_swing(3)
        data = sw.to_bytes()
        with self.assertRaises(Ksw1Error):
            Ksw1Swing.parse(b"XXXX" + data[4:])
        with self.assertRaises(Ksw1Error):
            Ksw1Swing.parse(data[:-1])
        with self.assertRaises(Ksw1Error):
            Ksw1Swing.parse(data + b"\0")

    def test_time_sync_wraps(self):
        h = Ksw1Header(swing_id=1, phone_unix_ms_ref=1_000_000, sensor_us_at_ref=0xFFFFFC18)  # ref 1 ms before wrap
        self.assertAlmostEqual(h.sensor_us_to_phone_unix_ms(1000), 1_000_002.0)  # 2 ms later, after the wrap
        self.assertIsNone(Ksw1Header(swing_id=1).sensor_us_to_phone_unix_ms(5))


class RoundTripTest(unittest.TestCase):
    def test_synthetic_swing_round_trip(self):
        sw = synth_swing(42, ball=True, peak_dps=2300.0, accel_peak_g=14.0)
        data = sw.to_bytes()
        self.assertEqual(len(data), 64 + 3320 * 12 + 2000 * 2)  # 43904 B, fits an 11-sector flash slot
        back = Ksw1Swing.parse(data)
        self.assertEqual(back.header, sw.header)
        self.assertEqual(list(back.samples), list(sw.samples))
        self.assertEqual(list(back.pdm), list(sw.pdm))
        self.assertTrue(back.header.gyro_sat_any)  # 2300 dps peak saturates (clipped int16 at 2293.7 dps)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "s.ksw1"
            sw.write(p)
            self.assertEqual(Ksw1Swing.read(p).header.swing_id, 42)

    def test_units_and_times(self):
        sw = synth_swing(1, ball=False)
        self.assertAlmostEqual(sw.accel_g_per_lsb, 0.000488)
        self.assertAlmostEqual(sw.gyro_dps_per_lsb, 0.070)
        self.assertAlmostEqual(ksw1.gyro_counts_to_dps(28429), 1990.03, places=2)
        self.assertGreaterEqual(ksw1.accel_counts_to_g(32685), 15.95)
        self.assertLess(ksw1.accel_counts_to_g(32684), 15.95)
        t = sw.sample_times_s()
        self.assertEqual(t[sw.header.pre_trigger_samples], 0.0)
        self.assertGreaterEqual(-t[0], 1.0)   # >= 1.0 s before the trigger
        self.assertGreaterEqual(t[-1], 0.5)   # >= 0.5 s after
        self.assertAlmostEqual(sw.sample_time_us(1660) - sw.sample_time_us(0), 1e6)
        az = sw.accel_g()[0][2]
        self.assertAlmostEqual(az, 1.0, delta=0.01)


class ChunkTest(unittest.TestCase):
    def test_crc16_ccitt_false_check_value(self):
        self.assertEqual(ksw1.crc16_ccitt(b"123456789"), 0x29B1)
        self.assertEqual(ksw1.crc8_07(b"123456789"), 0xF4)

    def test_chunks_match_spec_layout(self):
        stream = synth_swing(7).to_bytes()
        chunks = encode_chunks(stream, 7)
        self.assertEqual(len(chunks), (len(stream) + 231) // 232)
        c0 = chunks[0]
        self.assertEqual(len(c0), 7 + 232 + 2)  # 241 B <= MTU 247 - 3
        self.assertEqual(struct.unpack_from("<HHHB", c0, 0), (7, 0, len(chunks), 232))
        self.assertEqual(struct.unpack_from("<H", c0, 239)[0], ksw1.crc16_ccitt(c0[:239]))

    def test_reassembly_with_loss_corruption_and_resume(self):
        sw = synth_swing(9, ball=False)
        stream = sw.to_bytes()
        chunks = encode_chunks(stream, 9)
        r = ChunkReassembler(9)
        # first connection: chunks 0..99 arrive, chunk 50 corrupted, then the link drops
        for i, c in enumerate(chunks[:100]):
            if i == 50:
                c = c[:20] + bytes([c[20] ^ 0xFF]) + c[21:]
            r.feed(c)
        self.assertEqual(r.rejected, 1)
        self.assertFalse(r.complete())
        self.assertEqual(r.resume_from(), 50)
        # REQUEST(9, 50): the device resends from chunk 50; a stray chunk of another swing is ignored
        r.feed(encode_chunks(stream, 10)[0])
        for c in chunks[r.resume_from():]:
            r.feed(c)
        self.assertTrue(r.complete())
        self.assertEqual(r.stream(), stream)
        self.assertEqual(r.swing().header.classification, "dry_swing")

    def test_index_parse(self):
        value = bytes([2]) + struct.pack("<HIB", 5, 123456, 0x11) + struct.pack("<HIB", 6, 999, 0x20)
        self.assertEqual(ksw1.parse_index(value), [(5, 123456, 0x11), (6, 999, 0x20)])


class SerialDumpTest(unittest.TestCase):
    def setUp(self):
        import serial_dump
        self.sd = serial_dump

    class FakePort:
        def __init__(self, data: bytes):
            self.buf = io.BytesIO(data)

        def read(self, n=1):
            return self.buf.read(n)

    def _frame(self, sid, stream, crc=None):
        crc = ksw1.crc32(stream) if crc is None else crc
        return (f"BEGIN KSW1 id={sid} len={len(stream)}\n".encode() + stream
                + f"\nEND KSW1 id={sid} crc32={crc:08X}\n".encode())

    def test_read_dump_frames(self):
        s1, s2 = synth_swing(1).to_bytes(), synth_swing(2, ball=False).to_bytes()
        data = b"EVT SWING id=3 stored=1\n" + self._frame(1, s1) + self._frame(2, s2) + b"OK DUMPALL 2\n"
        got = list(self.sd.read_dump_frames(self.FakePort(data), b"OK DUMPALL", timeout_s=2, log=lambda *_: None))
        self.assertEqual([g[0] for g in got], [1, 2])
        self.assertEqual(got[0][1], s1)
        self.assertEqual(got[1][1], s2)

    def test_crc_mismatch_detected(self):
        s1 = synth_swing(1).to_bytes()
        data = self._frame(1, s1, crc=0) + b"OK DUMPALL 1\n"
        with self.assertRaises(self.sd.DumpError):
            list(self.sd.read_dump_frames(self.FakePort(data), b"OK DUMPALL", timeout_s=2, log=lambda *_: None))

    def test_capture_json_is_schema_valid(self):
        try:
            import jsonschema  # noqa: F401
        except ImportError:
            self.skipTest("jsonschema not installed")
        sw = synth_swing(11, ball=True)
        sw.header.phone_unix_ms_ref = 1764583200000
        sw.header.sensor_us_at_ref = 5_000_000
        args = self.sd.argparse.Namespace(club="7i", club_length_in=37.25, length_measured=True, club_brand="Ping",
                                          club_model="i230", shaft_material="steel", shaft_flex="stiff")
        cap = self.sd.build_capture(
            sw, session_id="test-session", started_at="2026-12-01T10:00:00+00:00", swing_index=0,
            club=self.sd.club_block(args, None), enclosure="bench-tape", imu_height_mm=6.0, added_mass_g=7.0,
            handedness="right", height_cm=180.0, label="ball_strike")
        self.sd.validate_capture(cap)  # raises on violation
        self.assertEqual(cap["club"]["length_in"], 37.25)
        self.assertEqual(cap["club"]["length_source"], "measured")
        self.assertEqual(cap["imu_swing"]["sample_count"], 3320)
        self.assertAlmostEqual(cap["clocks"]["phone_wallclock_impact_ms"],
                               1764583200000 + (sw.header.trigger_us - 5_000_000) / 1000.0)
        with tempfile.TemporaryDirectory() as d:
            bundle = self.sd.save_bundle(Path(d), 11, sw.to_bytes(), dict(
                session_id="t", started_at="2026-12-01T10:00:00Z", swing_index=0,
                club=self.sd.club_block(args, "driver"), enclosure="v2-round", imu_height_mm=10.0, added_mass_g=28.0,
                handedness="left", height_cm=None, label=None))
            self.assertTrue((bundle / "swing.ksw1").exists())
            saved = json.loads((bundle / "capture.json").read_text())
            self.assertEqual(saved["imu_swing"]["classification"], "ball_strike")
            self.assertEqual(saved["club"]["category"], "driver")


class AnalyzeTest(unittest.TestCase):
    def setUp(self):
        import analyze_bench
        self.ab = analyze_bench

    def test_ball_strike_detected_and_vhead(self):
        r = self.ab.analyze_swing(synth_swing(1, ball=True, peak_dps=1500.0), label="ball", club="7i",
                                  club_length_in=37.0, imu_height_mm=6.0)
        self.assertEqual(r.class_est, "ball_strike")
        self.assertTrue(r.impact_accel and r.impact_pdm)
        self.assertAlmostEqual(r.t_impact_accel_ms, 0.0, delta=1.0)
        self.assertEqual(r.gyro_sat_ms, 0.0)
        self.assertFalse(r.v_head_lower_bound)
        # |omega_perp| just before impact ~ sqrt(0.15^2 + 0.95^2) * 1500 dps
        lever = 37.0 * 0.0254 - 0.006
        expected = (0.15 ** 2 + 0.95 ** 2) ** 0.5 * 1500 * 3.14159265 / 180 * lever
        self.assertAlmostEqual(r.v_head_ref_mps, expected, delta=expected * 0.02)

    def test_dry_swing_and_saturation_lower_bound(self):
        r = self.ab.analyze_swing(synth_swing(2, ball=False, peak_dps=2600.0, accel_peak_g=17.0),
                                  club_length_in=45.5, imu_height_mm=6.0)
        self.assertEqual(r.class_est, "dry_swing")
        self.assertGreater(r.gyro_sat_ms, 0.0)
        self.assertIn("y", r.gyro_sat_axes)
        self.assertTrue(r.v_head_lower_bound)
        self.assertTrue(r.accel_sat_before_impact)

    def test_session_report(self):
        reports = [self.ab.analyze_swing(synth_swing(i, ball=i % 2 == 0, seed=i), label="ball" if i % 2 == 0 else "dry",
                                         club="7i", club_length_in=37.0, imu_height_mm=6.0) for i in range(1, 7)]
        s = self.ab.session_summary(reports)
        self.assertEqual(s["separability"]["analysis_accuracy"], 1.0)
        self.assertGreater(s["separability"]["jerk_max_g"]["margin"], 0)
        md = self.ab.render_markdown(reports, s, "synthetic")
        self.assertIn("Séparabilité", md)
        with tempfile.TemporaryDirectory() as d:
            for i in range(1, 4):
                p = Path(d) / f"swing_{i:04d}"
                p.mkdir()
                synth_swing(i, ball=i != 2).write(p / "swing.ksw1")
            (Path(d) / "labels.csv").write_text("swing_id,label,club,notes\n1,ball,7i,\n2,dry,7i,\n3,ball,driver,toe\n")
            from contextlib import redirect_stdout
            with redirect_stdout(io.StringIO()):
                rc = self.ab.main([d, "--club-length-in", "37", "--imu-height-mm", "6"])
            self.assertEqual(rc, 0)
            self.assertTrue((Path(d) / "bench_report.md").exists())
            csv_text = (Path(d) / "bench_report.csv").read_text()
            self.assertEqual(len(csv_text.strip().splitlines()), 4)


if __name__ == "__main__":
    unittest.main()

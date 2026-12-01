"""KSW1 raw swing packet: parser, writer, unit helpers and BLE DATA chunk reassembly.

Mirrors spec 01 §4.1 (REQ-IMU-015, protocol v1) and the firmware header
hardware/firmware/geotrick_bench/ksw1_format.h. Standard library only, so it can be
reused by the companion server or the sim-harness without numpy.
"""

from __future__ import annotations

import math
import struct
import sys
import zlib
from array import array
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

MAGIC = b"KSW1"
VERSION = 1
HEADER_LEN = 64

# <4s B B H 8s H B H H H I I h H B B H Q I 11x  -> 64 bytes, little-endian, packed
HEADER_STRUCT = struct.Struct("<4sBBH8sHBHHHIIhHBBHQI11x")
assert HEADER_STRUCT.size == HEADER_LEN

FLAG_GYRO_SAT_ANY = 0x01
FLAG_ACCEL_SAT_BEFORE_TRIGGER = 0x02
FLAG_PDM_PEAK = 0x04
CLASS_SHIFT = 4
CLASS_MASK = 0x30
CLASSIFICATIONS = {0: "unknown", 1: "ball_strike", 2: "dry_swing"}
CLASS_CODES = {v: k for k, v in CLASSIFICATIONS.items()}

# LSM6DS3TR-C sensitivities (datasheet, typical) per full scale.
ACCEL_MG_PER_LSB = {2: 0.061, 4: 0.122, 8: 0.244, 16: 0.488}
GYRO_MDPS_PER_LSB = {125: 4.375, 250: 8.75, 500: 17.5, 1000: 35.0, 2000: 70.0}

GYRO_SAT_DPS = 1990.0    # spec 01 §3.1 / REQ-IMU-006
ACCEL_SAT_G = 15.95      # REQ-IMU-003

CHUNK_PAYLOAD_MAX = 232
CHUNK_HEADER = struct.Struct("<HHHB")  # swing_id, chunk_index, chunk_count, len


class Ksw1Error(ValueError):
    pass


@dataclass
class Ksw1Header:
    swing_id: int
    fw_version: str = "gtb-0.1"
    odr_hz: int = 1660
    accel_fs_g: int = 16
    gyro_fs_dps: int = 2000
    sample_count: int = 0
    pre_trigger_samples: int = 0
    start_us: int = 0
    trigger_us: int = 0
    temp_c_x100: int = 0
    battery_mv: int = 0
    mount_slot_id: int = 0
    flags: int = 0
    pdm_count: int = 0
    phone_unix_ms_ref: int = 0
    sensor_us_at_ref: int = 0
    version: int = VERSION
    header_len: int = HEADER_LEN

    # --- flag helpers -------------------------------------------------------------------------
    @property
    def gyro_sat_any(self) -> bool:
        return bool(self.flags & FLAG_GYRO_SAT_ANY)

    @property
    def accel_sat_before_trigger(self) -> bool:
        return bool(self.flags & FLAG_ACCEL_SAT_BEFORE_TRIGGER)

    @property
    def pdm_peak(self) -> bool:
        return bool(self.flags & FLAG_PDM_PEAK)

    @property
    def classification(self) -> str:
        return CLASSIFICATIONS.get((self.flags & CLASS_MASK) >> CLASS_SHIFT, "unknown")

    @property
    def temperature_c(self) -> float:
        return self.temp_c_x100 / 100.0

    @property
    def phone_to_sensor_offset_us(self) -> Optional[int]:
        """phone_unix_us - sensor_us at the last SET_TIME, or None when no SET_TIME was received."""
        if self.phone_unix_ms_ref == 0:
            return None
        return self.phone_unix_ms_ref * 1000 - self.sensor_us_at_ref

    def sensor_us_to_phone_unix_ms(self, sensor_us: int) -> Optional[float]:
        """Phone wall clock (unix ms) of a sensor timestamp, 32-bit wrap safe around the SET_TIME reference."""
        if self.phone_unix_ms_ref == 0:
            return None
        delta = ((sensor_us - self.sensor_us_at_ref + 2**31) % 2**32) - 2**31
        return self.phone_unix_ms_ref + delta / 1000.0

    def pack(self) -> bytes:
        fw = self.fw_version.encode("ascii")[:8].ljust(8, b"\0")
        return HEADER_STRUCT.pack(
            MAGIC, self.version, self.header_len, self.swing_id, fw, self.odr_hz, self.accel_fs_g,
            self.gyro_fs_dps, self.sample_count, self.pre_trigger_samples, self.start_us & 0xFFFFFFFF,
            self.trigger_us & 0xFFFFFFFF, self.temp_c_x100, self.battery_mv, self.mount_slot_id, self.flags,
            self.pdm_count, self.phone_unix_ms_ref, self.sensor_us_at_ref & 0xFFFFFFFF,
        )

    @classmethod
    def unpack(cls, data: bytes) -> "Ksw1Header":
        if len(data) < HEADER_LEN:
            raise Ksw1Error(f"header too short: {len(data)} bytes")
        f = HEADER_STRUCT.unpack_from(data, 0)
        if f[0] != MAGIC:
            raise Ksw1Error(f"bad magic {f[0]!r}")
        if f[1] != VERSION:
            raise Ksw1Error(f"unsupported KSW1 version {f[1]}")
        if f[2] != HEADER_LEN:
            raise Ksw1Error(f"unexpected header_len {f[2]}")
        return cls(
            version=f[1], header_len=f[2], swing_id=f[3], fw_version=f[4].rstrip(b"\0").decode("ascii", "replace"),
            odr_hz=f[5], accel_fs_g=f[6], gyro_fs_dps=f[7], sample_count=f[8], pre_trigger_samples=f[9],
            start_us=f[10], trigger_us=f[11], temp_c_x100=f[12], battery_mv=f[13], mount_slot_id=f[14],
            flags=f[15], pdm_count=f[16], phone_unix_ms_ref=f[17], sensor_us_at_ref=f[18],
        )


def make_flags(gyro_sat_any: bool = False, accel_sat_before_trigger: bool = False, pdm_peak: bool = False,
               classification: str = "unknown") -> int:
    return ((FLAG_GYRO_SAT_ANY if gyro_sat_any else 0)
            | (FLAG_ACCEL_SAT_BEFORE_TRIGGER if accel_sat_before_trigger else 0)
            | (FLAG_PDM_PEAK if pdm_peak else 0)
            | (CLASS_CODES[classification] << CLASS_SHIFT))


def _le_array(typecode: str, raw: bytes) -> array:
    a = array(typecode)
    a.frombytes(raw)
    if sys.byteorder != "little":
        a.byteswap()
    return a


@dataclass
class Ksw1Swing:
    header: Ksw1Header
    samples: array = field(default_factory=lambda: array("h"))  # flat i16: ax ay az gx gy gz per sample
    pdm: array = field(default_factory=lambda: array("H"))      # u16 1 ms RMS envelope

    # --- (de)serialisation --------------------------------------------------------------------
    @classmethod
    def parse(cls, data: bytes) -> "Ksw1Swing":
        h = Ksw1Header.unpack(data)
        n_s = h.sample_count * 12
        n_p = h.pdm_count * 2
        expected = HEADER_LEN + n_s + n_p
        if len(data) < expected:
            raise Ksw1Error(f"truncated stream: {len(data)} < {expected} bytes")
        if len(data) > expected:
            raise Ksw1Error(f"trailing bytes: {len(data)} > {expected}")
        samples = _le_array("h", data[HEADER_LEN:HEADER_LEN + n_s])
        pdm = _le_array("H", data[HEADER_LEN + n_s:expected])
        return cls(h, samples, pdm)

    @classmethod
    def read(cls, path) -> "Ksw1Swing":
        with open(path, "rb") as fh:
            return cls.parse(fh.read())

    def to_bytes(self) -> bytes:
        if len(self.samples) != self.header.sample_count * 6:
            raise Ksw1Error("samples length does not match header.sample_count")
        if len(self.pdm) != self.header.pdm_count:
            raise Ksw1Error("pdm length does not match header.pdm_count")
        s = array("h", self.samples)
        p = array("H", self.pdm)
        if sys.byteorder != "little":
            s.byteswap()
            p.byteswap()
        return self.header.pack() + s.tobytes() + p.tobytes()

    def write(self, path) -> None:
        with open(path, "wb") as fh:
            fh.write(self.to_bytes())

    # --- unit helpers -------------------------------------------------------------------------
    @property
    def accel_g_per_lsb(self) -> float:
        return ACCEL_MG_PER_LSB[self.header.accel_fs_g] / 1000.0

    @property
    def gyro_dps_per_lsb(self) -> float:
        return GYRO_MDPS_PER_LSB[self.header.gyro_fs_dps] / 1000.0

    def sample(self, i: int) -> Tuple[int, int, int, int, int, int]:
        return tuple(self.samples[i * 6:(i + 1) * 6])  # type: ignore[return-value]

    def accel_g(self) -> List[Tuple[float, float, float]]:
        k = self.accel_g_per_lsb
        s = self.samples
        return [(s[i] * k, s[i + 1] * k, s[i + 2] * k) for i in range(0, len(s), 6)]

    def gyro_dps(self) -> List[Tuple[float, float, float]]:
        k = self.gyro_dps_per_lsb
        s = self.samples
        return [(s[i + 3] * k, s[i + 4] * k, s[i + 5] * k) for i in range(0, len(s), 6)]

    def sample_time_us(self, i: int) -> float:
        """Sensor clock of sample i: start_us + i * 1e6 / odr_hz (spec 01 §4.1, no 32-bit wrap applied)."""
        return self.header.start_us + i * 1e6 / self.header.odr_hz

    def sample_times_s(self) -> List[float]:
        """Time of every sample relative to the trigger sample (seconds)."""
        pre = self.header.pre_trigger_samples
        return [(i - pre) / self.header.odr_hz for i in range(self.header.sample_count)]

    def pdm_times_s(self) -> List[float]:
        """Centre of each 1 ms PDM window relative to the trigger (seconds)."""
        t0 = (self.header.start_us - self.header.trigger_us) / 1e6
        return [t0 + (j + 0.5) / 1000.0 for j in range(self.header.pdm_count)]


def accel_counts_to_g(counts: float, fs_g: int = 16) -> float:
    return counts * ACCEL_MG_PER_LSB[fs_g] / 1000.0


def gyro_counts_to_dps(counts: float, fs_dps: int = 2000) -> float:
    return counts * GYRO_MDPS_PER_LSB[fs_dps] / 1000.0


def dps_to_rad_s(dps: float) -> float:
    return dps * math.pi / 180.0


# --------------------------------------------------------------------------------------------------
# CRC & BLE DATA chunks
# --------------------------------------------------------------------------------------------------

def crc16_ccitt(data: bytes, crc: int = 0xFFFF) -> int:
    """CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection, no xor-out)."""
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return crc


def crc8_07(data: bytes) -> int:
    """CRC-8 poly 0x07, init 0 (24-byte LIVE frame, spec 01 §4)."""
    crc = 0
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = ((crc << 1) ^ 0x07) & 0xFF if crc & 0x80 else (crc << 1) & 0xFF
    return crc


def crc32(data: bytes) -> int:
    """zlib CRC-32, used by the USB DUMP framing."""
    return zlib.crc32(data) & 0xFFFFFFFF


def encode_chunks(stream: bytes, swing_id: int, payload_len: int = CHUNK_PAYLOAD_MAX) -> List[bytes]:
    """Split a KSW1 stream into DATA notifications exactly as the firmware does (used by tests/simulators)."""
    if not 1 <= payload_len <= 255:
        raise ValueError("payload_len must fit in u8")
    count = (len(stream) + payload_len - 1) // payload_len
    out = []
    for idx in range(count):
        payload = stream[idx * payload_len:(idx + 1) * payload_len]
        head = CHUNK_HEADER.pack(swing_id, idx, count, len(payload)) + payload
        out.append(head + struct.pack("<H", crc16_ccitt(head)))
    return out


@dataclass
class Chunk:
    swing_id: int
    index: int
    count: int
    payload: bytes


def decode_chunk(packet: bytes) -> Chunk:
    if len(packet) < CHUNK_HEADER.size + 2:
        raise Ksw1Error("chunk too short")
    swing_id, index, count, n = CHUNK_HEADER.unpack_from(packet, 0)
    end = CHUNK_HEADER.size + n
    if len(packet) != end + 2:
        raise Ksw1Error(f"chunk length mismatch: len field {n}, packet {len(packet)} bytes")
    (crc,) = struct.unpack_from("<H", packet, end)
    if crc16_ccitt(packet[:end]) != crc:
        raise Ksw1Error(f"CRC mismatch on chunk {index}")
    if index >= count:
        raise Ksw1Error(f"chunk index {index} >= count {count}")
    return Chunk(swing_id, index, count, packet[CHUNK_HEADER.size:end])


class ChunkReassembler:
    """Collects DATA notifications for one swing, rejects corrupt ones and tells where to resume.

    Usage: feed() every notification; on disconnect send REQUEST(swing_id, resume_from());
    when complete(), stream() returns the KSW1 bytes (then ACK).
    """

    def __init__(self, swing_id: int):
        self.swing_id = swing_id
        self.count: Optional[int] = None
        self.chunks: Dict[int, bytes] = {}
        self.rejected = 0

    def feed(self, packet: bytes) -> bool:
        try:
            c = decode_chunk(packet)
        except Ksw1Error:
            self.rejected += 1
            return False
        if c.swing_id != self.swing_id:
            self.rejected += 1
            return False
        if self.count is None:
            self.count = c.count
        elif c.count != self.count:
            raise Ksw1Error("chunk_count changed during a transfer (MTU change between REQUESTs?)")
        self.chunks[c.index] = c.payload
        return True

    def missing(self) -> List[int]:
        if self.count is None:
            return [0]
        return [i for i in range(self.count) if i not in self.chunks]

    def resume_from(self) -> int:
        m = self.missing()
        return m[0] if m else (self.count or 0)

    def complete(self) -> bool:
        return self.count is not None and not self.missing()

    def stream(self) -> bytes:
        if not self.complete():
            raise Ksw1Error(f"incomplete transfer, missing {len(self.missing())} chunks")
        return b"".join(self.chunks[i] for i in range(self.count or 0))

    def swing(self) -> Ksw1Swing:
        return Ksw1Swing.parse(self.stream())


def parse_index(value: bytes) -> List[Tuple[int, int, int]]:
    """INDEX characteristic: u8 count, count x (u16 swing_id, u32 start_us, u8 flags)."""
    if not value:
        return []
    n = value[0]
    if len(value) < 1 + 7 * n:
        raise Ksw1Error("INDEX value truncated")
    return [struct.unpack_from("<HIB", value, 1 + 7 * i) for i in range(n)]


# --------------------------------------------------------------------------------------------------
# Synthetic swings (tests, demos)
# --------------------------------------------------------------------------------------------------

def synth_swing(swing_id: int = 1, *, ball: bool = True, peak_dps: float = 1500.0, accel_peak_g: float = 12.0,
                odr_hz: int = 1660, pre: int = 1992, post: int = 1328, pdm_count: int = 2000,
                start_us: int = 10_000_000, seed: int = 0) -> Ksw1Swing:
    """Deterministic synthetic swing: gyro ramp to a peak at the trigger, centripetal accel, optional
    impact (accel shock on +X, PDM click). Values are clipped to int16 like the real sensor."""
    n = pre + post
    g_lsb = GYRO_MDPS_PER_LSB[2000] / 1000.0
    a_lsb = ACCEL_MG_PER_LSB[16] / 1000.0
    samples = array("h")
    rng = seed * 7919 + 1

    def noise() -> int:
        nonlocal rng
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        return (rng >> 16) % 7 - 3

    def clip(v: float) -> int:
        return max(-32768, min(32767, int(round(v))))

    for i in range(n):
        t = (i - pre) / odr_hz  # seconds relative to trigger
        # downswing bell around t = 0 (width ~120 ms), plus a slow backswing bump
        w = math.exp(-0.5 * (t / 0.06) ** 2) * peak_dps - 0.25 * peak_dps * math.exp(-0.5 * ((t + 0.6) / 0.15) ** 2)
        gx, gy, gz = 0.15 * w, 0.95 * w, 0.30 * w
        centripetal = accel_peak_g * (w / peak_dps) ** 2 if peak_dps else 0.0
        ax, ay, az = 0.1, 0.2, 1.0 + centripetal
        if ball and 0 <= i - pre < 6:  # impact shock, 3.6 ms
            ax += (18.0, -15.0, 12.0, -8.0, 5.0, -3.0)[i - pre]
        samples.extend([clip(ax / a_lsb + noise()), clip(ay / a_lsb + noise()), clip(az / a_lsb + noise()),
                        clip(gx / g_lsb + noise()), clip(gy / g_lsb + noise()), clip(gz / g_lsb + noise())])
    trig_ms = int(round(pre * 1000 / odr_hz))
    pdm = array("H", [40 + (j * 13 % 11) for j in range(pdm_count)])
    if ball:
        for d, v in enumerate((2500, 1800, 900, 400)):
            if trig_ms + d < pdm_count:
                pdm[trig_ms + d] = v
    gyro_sat = any(abs(samples[k]) >= math.ceil(GYRO_SAT_DPS / g_lsb) for k in range(n * 6) if k % 6 >= 3)
    accel_sat_before = any(abs(samples[i * 6 + a]) >= math.ceil(ACCEL_SAT_G / a_lsb) for i in range(pre) for a in range(3))
    trigger_us = start_us + int(round(pre * 1e6 / odr_hz))
    h = Ksw1Header(
        swing_id=swing_id, odr_hz=odr_hz, sample_count=n, pre_trigger_samples=pre, start_us=start_us,
        trigger_us=trigger_us, temp_c_x100=2650, battery_mv=3950, mount_slot_id=0,
        flags=make_flags(gyro_sat, accel_sat_before, ball, "ball_strike" if ball else "dry_swing"),
        pdm_count=pdm_count,
    )
    return Ksw1Swing(h, samples, pdm)


if __name__ == "__main__":  # quick inspection: python3 tools/bench/ksw1.py file.ksw1
    for path in sys.argv[1:]:
        sw = Ksw1Swing.read(path)
        h = sw.header
        print(f"{path}: id={h.swing_id} fw={h.fw_version} odr={h.odr_hz} n={h.sample_count} pre={h.pre_trigger_samples} "
              f"pdm={h.pdm_count} class={h.classification} gyro_sat={h.gyro_sat_any} "
              f"accel_sat_before={h.accel_sat_before_trigger} pdm_peak={h.pdm_peak} temp={h.temperature_c:.2f}C "
              f"vbat={h.battery_mv}mV")

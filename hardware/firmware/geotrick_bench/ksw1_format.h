// Kinetra — KSW1 raw swing packet format (spec 01 §4.1, REQ-IMU-015, protocol v1).
// Single source of truth on the firmware side; mirrored by tools/bench/ksw1.py.
// All multi-byte fields are little-endian (native on Cortex-M4).
#pragma once

#include <stddef.h>
#include <stdint.h>

#define KSW1_FW_VERSION "gtb-0.4"  // char[8], zero padded

namespace ksw1 {

constexpr uint8_t kVersion = 1;
constexpr uint8_t kHeaderLen = 64;

// Acquisition configuration (LSM6DS3TR-C, REQ-IMU-014).
constexpr uint16_t kOdrHz = 1660;
constexpr uint8_t kAccelFsG = 16;
constexpr uint16_t kGyroFsDps = 2000;

// Window: >= 1.0 s before the trigger and >= 0.5 s after it, 2.0 s in total.
constexpr uint16_t kPreTriggerSamples = 1992;   // 1.2 s @ 1660 Hz
constexpr uint16_t kPostTriggerSamples = 1328;  // 0.8 s @ 1660 Hz (trigger sample included)
constexpr uint16_t kSampleCount = kPreTriggerSamples + kPostTriggerSamples;  // 3320 = 2.0 s
constexpr uint16_t kPdmCount = 2000;            // 1 ms RMS envelope over the same 2.0 s

constexpr size_t kSampleBytes = 12;  // i16[6] ax, ay, az, gx, gy, gz (raw counts, sensor frame)
constexpr size_t kStreamLen = kHeaderLen + (size_t)kSampleCount * kSampleBytes + (size_t)kPdmCount * 2;

// Header flags (spec 01 §4.1).
constexpr uint8_t kFlagGyroSatAny = 0x01;
constexpr uint8_t kFlagAccelSatBeforeTrigger = 0x02;
constexpr uint8_t kFlagPdmPeak = 0x04;
constexpr uint8_t kClassShift = 4;
constexpr uint8_t kClassMask = 0x30;
enum Classification : uint8_t { kClassUnknown = 0, kClassBallStrike = 1, kClassDrySwing = 2 };

// Raw-count thresholds. Sensitivities: accel ±16 g = 0.488 mg/LSB, gyro ±2000 dps = 70 mdps/LSB.
constexpr int32_t kGyroSatCounts = 28429;   // ceil(1990 dps / 0.070)
constexpr int32_t kAccelSatCounts = 32685;  // ceil(15.95 g / 0.000488)

#pragma pack(push, 1)
struct Header {
  char magic[4];            // "KSW1"
  uint8_t version;          // 1
  uint8_t header_len;       // 64
  uint16_t swing_id;
  char fw_version[8];
  uint16_t odr_hz;          // 1660
  uint8_t accel_fs_g;       // 16
  uint16_t gyro_fs_dps;     // 2000
  uint16_t sample_count;
  uint16_t pre_trigger_samples;
  uint32_t start_us;        // sample i is dated start_us + i * 1e6 / odr_hz
  uint32_t trigger_us;
  int16_t temp_c_x100;
  uint16_t battery_mv;
  uint8_t mount_slot_id;
  uint8_t flags;
  uint16_t pdm_count;
  uint64_t phone_unix_ms_ref;  // last SET_TIME (0 if none)
  uint32_t sensor_us_at_ref;
  uint8_t reserved[11];        // zero
};
#pragma pack(pop)

static_assert(sizeof(Header) == 64, "KSW1 header must be 64 bytes");
static_assert(offsetof(Header, odr_hz) == 16, "layout");
static_assert(offsetof(Header, start_us) == 25, "layout");
static_assert(offsetof(Header, flags) == 38, "layout");
static_assert(offsetof(Header, phone_unix_ms_ref) == 41, "layout");
static_assert(offsetof(Header, sensor_us_at_ref) == 49, "layout");
static_assert(offsetof(Header, reserved) == 53, "layout");

// BLE DATA chunk: u16 swing_id, u16 chunk_index, u16 chunk_count, u8 len, payload[len], u16 crc16.
constexpr uint16_t kChunkPayloadMax = 232;
constexpr uint16_t kChunkOverhead = 7 + 2;

// CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final xor.
inline uint16_t crc16Ccitt(const uint8_t* data, size_t len, uint16_t crc = 0xFFFF) {
  for (size_t i = 0; i < len; ++i) {
    crc ^= (uint16_t)data[i] << 8;
    for (uint8_t b = 0; b < 8; ++b) crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}

// CRC-8 poly 0x07, init 0x00 (24-byte LIVE frame, spec 01 §4, same as imu-engine).
inline uint8_t crc8(const uint8_t* data, size_t len) {
  uint8_t crc = 0;
  for (size_t i = 0; i < len; ++i) {
    crc ^= data[i];
    for (uint8_t b = 0; b < 8; ++b) crc = (crc & 0x80) ? (uint8_t)((crc << 1) ^ 0x07) : (uint8_t)(crc << 1);
  }
  return crc;
}

// CRC-32 (zlib / IEEE 802.3), used only to frame USB DUMP transfers.
inline uint32_t crc32Update(uint32_t crc, const uint8_t* data, size_t len) {
  crc = ~crc;
  for (size_t i = 0; i < len; ++i) {
    crc ^= data[i];
    for (uint8_t b = 0; b < 8; ++b) crc = (crc & 1) ? (crc >> 1) ^ 0xEDB88320u : (crc >> 1);
  }
  return ~crc;
}

}  // namespace ksw1

#pragma pack(push, 1)
// 24-byte LIVE frame (spec 01 §4).
struct LiveFrame24 {
  uint32_t seq_timestamp_us;
  int16_t accel_raw_xyz[3];
  int16_t gyro_raw_xyz[3];
  uint16_t pdm_mic_rms;
  uint16_t battery_mv;
  uint8_t mount_slot_id;
  uint8_t power_state;
  uint8_t status_flags;
  uint8_t crc8;
};
#pragma pack(pop)
static_assert(sizeof(LiveFrame24) == 24, "LIVE frame must be 24 bytes");

/**
 * Kinetra — GeoTrick bench / acquisition firmware (Seeed XIAO BLE nRF52840 Sense + LiPo 85 mAh)
 *
 * Board core: "Seeed nRF52 Boards" (Seeeduino:nrf52, Adafruit nRF52 based, NON-mbed),
 * FQBN Seeeduino:nrf52:xiaonRF52840Sense. See README.md for the rationale.
 *
 * Requirements covered (specs/01-hardware-imu-shaft.md):
 * - §3.1 / REQ-IMU-002: LSM6DS3TR-C hardware FIFO at 1660 Hz, I2C 400 kHz EasyDMA bursts (no per-sample
 *   register reads), battery read at <= 1 Hz outside the sampling task, BSP pin macros, GYRO_SAT flag.
 * - REQ-IMU-014: bench capture, >= 1.0 s pre-trigger / >= 0.5 s post-trigger (1.2 s + 0.8 s = 2.0 s),
 *   GYRO_SAT_ANY, ACCEL_SAT_BEFORE_TRIGGER, PDM peak, rough ball_strike / dry_swing classification.
 * - REQ-IMU-015 / §4.1: KSW1 packet stored in QSPI flash until ACKed, BLE GATT KinetraSwing service
 *   (LIVE / INDEX / CTRL / DATA, CRC16 chunks, resume by from_chunk), same stream over USB (DUMP).
 * - REQ-IMU-018: Nordic BLE DFU service, so the next firmware can be sent from the phone without a cable
 *   (package: <build>/geotrick_bench.ino.zip; the bench firmware advertises continuously).
 *
 * Not implemented on purpose (bench firmware): Wake-on-Use sleep states, Auto-ID pogo mounts beyond a
 * simple pulsed read of D0..D3, tare / shaft compensation (done offline / in imu-engine).
 *
 * Task layout (FreeRTOS):
 * - "acq"  (TASK_PRIO_NORMAL): IMU FIFO drain, trigger state machine, swing storage. Only task touching I2C.
 * - loop() (TASK_PRIO_LOW):    USB serial commands, BLE commands / DATA streaming / LIVE frames,
 *                              battery (1 Hz), mount id, flash pre-erase. Only task printing to Serial.
 * - PDM ISR: 1 ms RMS envelope ring.
 */

#include <Arduino.h>
#include <Adafruit_TinyUSB.h>
#include <bluefruit.h>
#include <InternalFileSystem.h>
#include <utility/bonding.h>
#include <PDM.h>
#include <Wire.h>
#include <SPI.h>
#include <Adafruit_SPIFlash.h>

#include "ksw1_format.h"
#include "bench_types.h"

// ---------------------------------------------------------------------------------------------------------
// Board pins: official BSP macros (variant.h of Seeeduino:nrf52 1.1.x)
// ---------------------------------------------------------------------------------------------------------
#if defined(HICHG)
#define KIN_PIN_HICHG HICHG
#elif defined(PIN_CHARGING_CURRENT)
#define KIN_PIN_HICHG PIN_CHARGING_CURRENT  // P0.13 "HICHG": HIGH = 50 mA charge (85 mAh cell)
#else
#error "No BSP macro for the BQ25101 charge current pin (HICHG / PIN_CHARGING_CURRENT)"
#endif

#if defined(CHG_STATUS)
#define KIN_PIN_CHG_STATUS CHG_STATUS
#elif defined(PIN_CHG_STATUS)
#define KIN_PIN_CHG_STATUS PIN_CHG_STATUS
#else
#define KIN_PIN_CHG_STATUS (23)  // D23 = P0.17 "~CHG" in variant.cpp (no BSP macro in this core version)
#endif

#if !defined(PIN_VBAT) || !defined(VBAT_ENABLE) || !defined(PIN_LSM6DS3TR_C_POWER) || !defined(PIN_QSPI_SCK)
#error "This sketch needs the XIAO nRF52840 Sense variant of the Seeeduino:nrf52 core"
#endif

// ---------------------------------------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------------------------------------
namespace cfg {
constexpr uint8_t kImuAddr = 0x6A;
constexpr uint32_t kRingCap = 4096;           // samples (>= pre + post), 48 KB
constexpr uint16_t kBurstMaxSamples = 40;     // 480 B per EasyDMA burst
constexpr uint16_t kLookaheadSamples = 498;   // 0.3 s after the gyro threshold to find impact / peak
constexpr float kGyroTriggerDps = 800.0f;     // swing detection threshold on |omega|
constexpr float kDrySwingMinDps = 600.0f;     // REQ-IMU-004
constexpr float kImpactJerkG = 4.0f;          // |a_i[k] - a_i[k-1]| on any axis, one sample apart
constexpr uint16_t kPdmMinAbs = 300;          // absolute floor of the PDM impact peak (raw RMS units)
constexpr float kPdmPeakRatio = 4.0f;         // peak / baseline
constexpr uint32_t kPdmRing = 4096;           // 1 ms envelope values (4.1 s)

constexpr uint32_t kSectorSize = 4096;
constexpr uint32_t kSlotSectors = 11;
constexpr uint32_t kSlotSize = kSlotSectors * kSectorSize;  // 45056 B >= KSW1 stream (43904 B) + trailer
constexpr uint32_t kFlashSize = 2UL * 1024UL * 1024UL;
constexpr int kNumSlots = (int)(kFlashSize / kSlotSize);    // 46
constexpr uint32_t kCommitOffset = kSlotSize - 8;
constexpr uint32_t kAckOffset = kSlotSize - 4;
constexpr uint32_t kCommitMagic = 0x314D4F43u;  // "COM1"

constexpr float kAccelGPerLsb = 0.000488f;
constexpr float kGyroDpsPerLsb = 0.070f;
}  // namespace cfg

static_assert(ksw1::kStreamLen <= cfg::kCommitOffset, "KSW1 stream must fit in a flash slot");
static_assert(cfg::kRingCap >= ksw1::kSampleCount + cfg::kBurstMaxSamples, "ring too small");

// LSM6DS3TR-C registers
namespace reg {
constexpr uint8_t FIFO_CTRL1 = 0x06, FIFO_CTRL2 = 0x07, FIFO_CTRL3 = 0x08, FIFO_CTRL4 = 0x09, FIFO_CTRL5 = 0x0A;
constexpr uint8_t WHO_AM_I = 0x0F, CTRL1_XL = 0x10, CTRL2_G = 0x11, CTRL3_C = 0x12;
constexpr uint8_t OUT_TEMP_L = 0x20, FIFO_STATUS1 = 0x3A, FIFO_DATA_OUT_L = 0x3E;
}  // namespace reg

// ---------------------------------------------------------------------------------------------------------
// Microsecond clock: TIMER4, 32-bit, 1 MHz (HFXO kept running by the PDM / BLE stack).
// One capture channel per execution context so captures never race.
// ---------------------------------------------------------------------------------------------------------
enum : uint8_t { kClkAcq = 0, kClkPdmIsr = 1, kClkLoop = 2, kClkBle = 3 };
static void usClockBegin() {
  NRF_TIMER4->TASKS_STOP = 1;
  NRF_TIMER4->MODE = TIMER_MODE_MODE_Timer;
  NRF_TIMER4->BITMODE = TIMER_BITMODE_BITMODE_32Bit;
  NRF_TIMER4->PRESCALER = 4;  // 16 MHz / 2^4 = 1 MHz
  NRF_TIMER4->TASKS_CLEAR = 1;
  NRF_TIMER4->TASKS_START = 1;
}
static inline uint32_t usNow(uint8_t ch) {
  NRF_TIMER4->TASKS_CAPTURE[ch] = 1;
  return NRF_TIMER4->CC[ch];
}

// ---------------------------------------------------------------------------------------------------------
// Shared state
// ---------------------------------------------------------------------------------------------------------
enum AcqState : uint8_t { ACQ_FILLING, ACQ_ARMED, ACQ_LOOKAHEAD, ACQ_POST, ACQ_STORING, ACQ_DISARMED, ACQ_IMU_ERROR };
static const char* const kAcqNames[] = {"FILLING", "ARMED", "LOOKAHEAD", "POST", "STORING", "DISARMED", "IMU_ERROR"};

enum SlotState : uint8_t { SLOT_FREE = 0, SLOT_STORED = 1, SLOT_ACKED = 2 };

static Adafruit_FlashTransport_QSPI g_flashTransport;
static Adafruit_SPIFlash g_flash(&g_flashTransport);
static SemaphoreHandle_t g_flashMutex;
static SlotInfo g_slots[cfg::kNumSlots];
static bool g_flashOk = false;
static volatile int g_preparedSlot = -1;      // slot being / already pre-erased by loop()
static volatile uint8_t g_preparedSectors = 0;
static int g_lastWrittenSlot = -1;
static uint16_t g_nextSwingId = 1;
static volatile bool g_indexDirty = true;
static volatile bool g_storageFull = false;

// Acquisition (written by acq task)
alignas(4) static int16_t g_ring[cfg::kRingCap][6];  // ax, ay, az, gx, gy, gz
static uint32_t g_sampleIdx = 0;                     // total samples pushed (index of next sample)
static uint32_t g_resetIdx = 0;                      // first sample index after the last FIFO reset
static volatile AcqState g_acqState = ACQ_FILLING;
static volatile bool g_armed = true;                 // bench default: armed at boot
static volatile bool g_imuOk = false;
static volatile uint32_t g_fifoOverruns = 0, g_fifoResyncs = 0, g_i2cErrors = 0, g_swingsStored = 0, g_swingsDropped = 0;
static volatile float g_odrMeasuredHz = 0.0f;
static volatile int16_t g_tempCx100 = 0;
static volatile int16_t g_latest[6];
static volatile uint32_t g_lastTriggerMs = 0;
static volatile uint8_t g_liveAccelSatMask = 0, g_liveGyroSat = 0, g_liveImpact = 0, g_livePdmPeak = 0;

// Time sync (SET_TIME)
static volatile uint64_t g_phoneUnixMsRef = 0;
static volatile uint32_t g_sensorUsAtRef = 0;

// Housekeeping (written by loop)
static volatile uint16_t g_batteryMv = 0;
static volatile bool g_usbPower = false, g_charging = false;
static volatile uint8_t g_mountSlot = 0;

// Events from acq to loop (printed on Serial by loop only)
static QueueHandle_t g_eventQueue;

// ---------------------------------------------------------------------------------------------------------
// PDM 1 ms RMS envelope (ISR context)
// ---------------------------------------------------------------------------------------------------------
static int16_t g_pdmBlock[256];
static volatile uint16_t g_pdmRing[cfg::kPdmRing];
static volatile uint32_t g_pdmCount = 0;     // total envelope values produced
static volatile uint32_t g_pdmAnchorUs = 0;  // clock at the end of value g_pdmCount - 1
static volatile uint16_t g_pdmLatest = 0;

static void onPdmData() {
  const uint32_t t = usNow(kClkPdmIsr);
  int bytes = PDM.available();
  if (bytes > (int)sizeof(g_pdmBlock)) bytes = sizeof(g_pdmBlock);
  const int n = PDM.read(g_pdmBlock, bytes) / 2;
  for (int i = 0; i + 16 <= n; i += 16) {  // 16 kHz -> 16 samples per ms
    int32_t mean = 0;
    for (int k = 0; k < 16; ++k) mean += g_pdmBlock[i + k];
    mean /= 16;  // remove DC per window
    uint32_t sumSq = 0;
    for (int k = 0; k < 16; ++k) {
      const int32_t v = g_pdmBlock[i + k] - mean;
      sumSq += (uint32_t)(v * v) >> 4;
    }
    const uint16_t rms = (uint16_t)min(65535.0f, sqrtf((float)sumSq));
    g_pdmRing[g_pdmCount % cfg::kPdmRing] = rms;
    g_pdmLatest = rms;
    g_pdmCount = g_pdmCount + 1;
  }
  g_pdmAnchorUs = t;
}

// ---------------------------------------------------------------------------------------------------------
// LSM6DS3TR-C access. Config writes use Wire1; reads use TWIM1 EasyDMA directly (Wire's RX buffer is 64 B),
// yielding the CPU while a long burst is on the bus.
// ---------------------------------------------------------------------------------------------------------
static bool imuWrite(uint8_t r, uint8_t v) {
  Wire1.beginTransmission(cfg::kImuAddr);
  Wire1.write(r);
  Wire1.write(v);
  return Wire1.endTransmission() == 0;
}

static uint8_t g_twimReg;
static bool imuRead(uint8_t r, uint8_t* dst, uint16_t len) {
  NRF_TWIM_Type* t = NRF_TWIM1;  // Wire1 = internal IMU bus (P0.07 / P0.27)
  g_twimReg = r;
  t->ADDRESS = cfg::kImuAddr;
  t->EVENTS_STOPPED = 0;
  t->EVENTS_ERROR = 0;
  t->EVENTS_LASTTX = 0;
  t->EVENTS_LASTRX = 0;
  t->EVENTS_TXSTARTED = 0;
  t->EVENTS_RXSTARTED = 0;
  t->EVENTS_SUSPENDED = 0;
  t->ERRORSRC = t->ERRORSRC;
  t->TXD.PTR = (uint32_t)&g_twimReg;
  t->TXD.MAXCNT = 1;
  t->RXD.PTR = (uint32_t)dst;
  t->RXD.MAXCNT = len;
  t->SHORTS = TWIM_SHORTS_LASTTX_STARTRX_Msk | TWIM_SHORTS_LASTRX_STOP_Msk;
  t->TASKS_RESUME = 1;
  t->TASKS_STARTTX = 1;
  bool ok = true;
  const uint32_t t0 = millis();
  while (!t->EVENTS_STOPPED) {
    if (t->EVENTS_ERROR) {
      t->EVENTS_ERROR = 0;
      t->TASKS_STOP = 1;
      ok = false;
    }
    if (millis() - t0 > 40) {
      t->TASKS_STOP = 1;
      ok = false;
      const uint32_t t1 = millis();
      while (!t->EVENTS_STOPPED && millis() - t1 < 5) {}
      break;
    }
    if (len > 48) delay(1);  // ~1 ms ticks: let loop()/USB/BLE callbacks run during long bursts
  }
  t->SHORTS = 0;
  t->EVENTS_STOPPED = 0;
  t->EVENTS_LASTTX = 0;
  t->EVENTS_LASTRX = 0;
  t->EVENTS_TXSTARTED = 0;
  t->EVENTS_RXSTARTED = 0;
  if (ok && t->RXD.AMOUNT != len) ok = false;
  if (!ok) g_i2cErrors = g_i2cErrors + 1;
  return ok;
}

static bool imuBegin() {
  pinMode(PIN_LSM6DS3TR_C_POWER, OUTPUT);
  NRF_P1->PIN_CNF[8] = (NRF_P1->PIN_CNF[8] & ~GPIO_PIN_CNF_DRIVE_Msk) |
                       (GPIO_PIN_CNF_DRIVE_H0H1 << GPIO_PIN_CNF_DRIVE_Pos);  // P1.08 powers the IMU
  digitalWrite(PIN_LSM6DS3TR_C_POWER, HIGH);
  delay(20);
  Wire1.begin();
  Wire1.setClock(400000);
  uint8_t who = 0;
  if (!imuRead(reg::WHO_AM_I, &who, 1) || who != 0x6A) return false;
  imuWrite(reg::CTRL3_C, 0x01);  // SW_RESET
  delay(20);
  bool ok = true;
  ok &= imuWrite(reg::CTRL3_C, 0x44);    // BDU | IF_INC
  ok &= imuWrite(reg::CTRL1_XL, 0x84);   // ODR_XL 1.66 kHz, FS +-16 g
  ok &= imuWrite(reg::CTRL2_G, 0x8C);    // ODR_G 1.66 kHz, FS 2000 dps
  ok &= imuWrite(reg::FIFO_CTRL1, 0x00);
  ok &= imuWrite(reg::FIFO_CTRL2, 0x00);
  ok &= imuWrite(reg::FIFO_CTRL3, 0x09);  // gyro + accel in FIFO, no decimation
  ok &= imuWrite(reg::FIFO_CTRL4, 0x00);
  ok &= imuWrite(reg::FIFO_CTRL5, 0x00);  // bypass (reset)
  ok &= imuWrite(reg::FIFO_CTRL5, 0x46);  // ODR_FIFO 1.66 kHz, continuous mode
  return ok;
}

static void imuReadTemperature() {
  uint8_t b[2];
  if (imuRead(reg::OUT_TEMP_L, b, 2)) {
    const int16_t raw = (int16_t)(b[0] | (b[1] << 8));
    g_tempCx100 = (int16_t)(2500 + ((int32_t)raw * 100) / 256);  // 256 LSB/degC, 0 = 25 degC
  }
}

// ---------------------------------------------------------------------------------------------------------
// Flash swing store
// ---------------------------------------------------------------------------------------------------------
// P25Q16H (JEDEC 85 60 15), not in the Adafruit_SPIFlash 4.2 default list.
static const SPIFlash_Device_t kP25Q16H = {
    .total_size = (1UL << 21),
    .start_up_time_us = 5000,
    .manufacturer_id = 0x85,
    .memory_type = 0x60,
    .capacity = 0x15,
    .max_clock_speed_mhz = 55,
    .quad_enable_bit_mask = 0x02,
    .has_sector_protection = false,
    .supports_fast_read = true,
    .supports_qspi = true,
    .supports_qspi_writes = true,
    .write_status_register_split = false,
    .single_status_byte = false,
    .is_fram = false,
};

static inline uint32_t slotBase(int s) { return (uint32_t)s * cfg::kSlotSize; }

static void scanSlots() {
  uint16_t maxId = 0;
  uint16_t maxIdSlot = 0;
  bool any = false;
  for (int s = 0; s < cfg::kNumSlots; ++s) {
    ksw1::Header h;
    uint32_t trailer[2];
    g_flash.readBuffer(slotBase(s), (uint8_t*)&h, sizeof(h));
    g_flash.readBuffer(slotBase(s) + cfg::kCommitOffset, (uint8_t*)trailer, sizeof(trailer));
    SlotInfo& si = g_slots[s];
    memset(&si, 0, sizeof(si));
    if (memcmp(h.magic, "KSW1", 4) != 0 || h.header_len != ksw1::kHeaderLen) continue;
    if (!any || (int16_t)(h.swing_id - maxId) > 0) {
      maxId = h.swing_id;
      maxIdSlot = s;
      any = true;
    }
    if (trailer[0] != cfg::kCommitMagic) continue;  // interrupted write: free
    si.state = (trailer[1] == 0xFFFFFFFFu) ? SLOT_STORED : SLOT_ACKED;
    si.swing_id = h.swing_id;
    si.flags = h.flags;
    si.start_us = h.start_us;
    si.trigger_us = h.trigger_us;
    si.sample_count = h.sample_count;
    si.pdm_count = h.pdm_count;
  }
  g_nextSwingId = any ? (uint16_t)(maxId + 1) : 1;
  if (g_nextSwingId == 0) g_nextSwingId = 1;
  g_lastWrittenSlot = any ? maxIdSlot : -1;
}

static int findFreeSlot() {  // caller holds the mutex
  for (int i = 1; i <= cfg::kNumSlots; ++i) {
    const int s = (g_lastWrittenSlot + i + cfg::kNumSlots) % cfg::kNumSlots;
    if (g_slots[s].state != SLOT_STORED && s != g_preparedSlot) return s;
  }
  return -1;
}

static int countSlots(uint8_t state) {
  int n = 0;
  for (int s = 0; s < cfg::kNumSlots; ++s) n += (g_slots[s].state == state);
  return n;
}

static int slotOfSwing(uint16_t id) {  // stored (not acked) swing only
  for (int s = 0; s < cfg::kNumSlots; ++s)
    if (g_slots[s].state == SLOT_STORED && g_slots[s].swing_id == id) return s;
  return -1;
}

static uint32_t streamLenOf(const SlotInfo& si) {
  return ksw1::kHeaderLen + (uint32_t)si.sample_count * ksw1::kSampleBytes + (uint32_t)si.pdm_count * 2;
}

// ---------------------------------------------------------------------------------------------------------
// Acquisition task
// ---------------------------------------------------------------------------------------------------------
alignas(4) static uint8_t g_burst[cfg::kBurstMaxSamples * 12];
alignas(4) static uint16_t g_pdmCopy[ksw1::kPdmCount];
alignas(4) static ksw1::Header g_hdr;

static uint32_t g_anchorIdx = 0, g_anchorUs = 0;      // newest sample in FIFO at last status read
static uint32_t g_odrBaseIdx = 0, g_odrBaseUs = 0;
static bool g_odrBaseValid = false;
static uint32_t g_k0 = 0, g_peakIdx = 0, g_triggerIdx = 0;
static uint32_t g_peakSq = 0;
static bool g_impactFound = false;
static int16_t g_prevA[3];
static bool g_prevValid = false;
static uint32_t g_lastTempMs = 0;

static void fifoReset() {
  imuWrite(reg::FIFO_CTRL5, 0x00);
  imuWrite(reg::FIFO_CTRL5, 0x46);
  g_resetIdx = g_sampleIdx;
  g_odrBaseValid = false;
  g_prevValid = false;
  g_acqState = g_armed ? ACQ_FILLING : ACQ_DISARMED;
}

static inline uint32_t gyroNormSq(const int16_t* s) {
  return (uint32_t)((int32_t)s[3] * s[3]) + (uint32_t)((int32_t)s[4] * s[4]) + (uint32_t)((int32_t)s[5] * s[5]);
}

static const uint32_t kTrigSq = (uint32_t)((cfg::kGyroTriggerDps / cfg::kGyroDpsPerLsb) * (cfg::kGyroTriggerDps / cfg::kGyroDpsPerLsb));
static const int32_t kJerkCounts = (int32_t)(cfg::kImpactJerkG / cfg::kAccelGPerLsb);

// Returns true when a capture window is complete.
static bool processSample(uint32_t k, const int16_t* s) {
  // LIVE accumulators
  uint8_t satMask = 0;
  for (int i = 0; i < 3; ++i)
    if (abs((int32_t)s[i]) >= ksw1::kAccelSatCounts) satMask |= (1 << i);
  bool gyroSat = false;
  for (int i = 3; i < 6; ++i)
    if (abs((int32_t)s[i]) >= ksw1::kGyroSatCounts) gyroSat = true;
  g_liveAccelSatMask |= satMask;
  if (gyroSat) g_liveGyroSat = 1;

  int32_t jerk = 0;
  if (g_prevValid)
    for (int i = 0; i < 3; ++i) jerk = max(jerk, (int32_t)abs((int32_t)s[i] - (int32_t)g_prevA[i]));
  for (int i = 0; i < 3; ++i) g_prevA[i] = s[i];
  g_prevValid = true;

  const uint32_t nsq = gyroNormSq(s);
  switch (g_acqState) {
    case ACQ_FILLING:
      if (g_armed && k - g_resetIdx >= (uint32_t)ksw1::kPreTriggerSamples + cfg::kLookaheadSamples) g_acqState = ACQ_ARMED;
      break;
    case ACQ_ARMED:
      if (!g_armed) {
        g_acqState = ACQ_DISARMED;
      } else if (nsq >= kTrigSq && g_flashOk && !g_storageFull) {
        g_k0 = g_peakIdx = k;
        g_peakSq = nsq;
        g_impactFound = false;
        g_acqState = ACQ_LOOKAHEAD;
      }
      break;
    case ACQ_LOOKAHEAD:
      if (nsq > g_peakSq) {
        g_peakSq = nsq;
        g_peakIdx = k;
      }
      if (jerk >= kJerkCounts) {
        g_triggerIdx = k;  // impact
        g_impactFound = true;
        g_acqState = ACQ_POST;
        g_lastTriggerMs = millis();
        g_liveImpact = 1;
      } else if (k - g_k0 >= cfg::kLookaheadSamples) {
        g_triggerIdx = g_peakIdx;  // dry swing: angular-velocity peak
        g_acqState = ACQ_POST;
        g_lastTriggerMs = millis();
      }
      break;
    case ACQ_POST:
      if (k >= g_triggerIdx + ksw1::kPostTriggerSamples - 1) return true;
      break;
    case ACQ_DISARMED:
      if (g_armed) g_acqState = ACQ_FILLING;
      break;
    default:
      break;
  }
  return false;
}

static void copyPdmWindow(uint32_t startUs) {
  // Value m covers the 1 ms ending at anchor - (count - 1 - m) * 1000 us; wait up to 40 ms for the tail.
  uint32_t count = 0, anchor = 0;
  int32_t m0 = 0;
  for (int attempt = 0; attempt < 10; ++attempt) {
    NVIC_DisableIRQ(PDM_IRQn);
    count = g_pdmCount;
    anchor = g_pdmAnchorUs;
    NVIC_EnableIRQ(PDM_IRQn);
    const int32_t firstEndUs = (int32_t)(startUs + 1000u - anchor);  // <= 0 when in the past
    m0 = (int32_t)count - 1 + (int32_t)lroundf(firstEndUs / 1000.0f);
    if (m0 + ksw1::kPdmCount - 1 <= (int32_t)count - 1) break;
    delay(5);
  }
  for (uint32_t j = 0; j < ksw1::kPdmCount; ++j) {
    const int32_t m = m0 + (int32_t)j;
    const bool valid = m >= 0 && m <= (int32_t)count - 1 && (int32_t)count - m <= (int32_t)cfg::kPdmRing - 64;
    g_pdmCopy[j] = valid ? g_pdmRing[(uint32_t)m % cfg::kPdmRing] : 0;
  }
}

static bool storeSwing() {
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  int s = -1;
  if (g_preparedSlot >= 0 && g_slots[g_preparedSlot].state != SLOT_STORED) {
    s = g_preparedSlot;
  } else {
    s = findFreeSlot();
    g_preparedSlot = s;
    g_preparedSectors = 0;
  }
  bool ok = s >= 0;
  if (ok) {
    g_slots[s].state = SLOT_FREE;
    for (uint32_t sec = g_preparedSectors; sec < cfg::kSlotSectors; ++sec)
      ok &= g_flash.eraseSector(slotBase(s) / cfg::kSectorSize + sec);
    const uint32_t base = slotBase(s);
    ok &= g_flash.writeBuffer(base, (const uint8_t*)&g_hdr, sizeof(g_hdr)) == sizeof(g_hdr);
    // Samples: one or two contiguous ring segments.
    const uint32_t first = (g_triggerIdx - ksw1::kPreTriggerSamples) % cfg::kRingCap;
    const uint32_t n1 = min((uint32_t)ksw1::kSampleCount, cfg::kRingCap - first);
    const uint32_t n2 = ksw1::kSampleCount - n1;
    uint32_t addr = base + ksw1::kHeaderLen;
    ok &= g_flash.writeBuffer(addr, (const uint8_t*)g_ring[first], n1 * 12) == n1 * 12;
    addr += n1 * 12;
    if (n2) {
      ok &= g_flash.writeBuffer(addr, (const uint8_t*)g_ring[0], n2 * 12) == n2 * 12;
      addr += n2 * 12;
    }
    ok &= g_flash.writeBuffer(addr, (const uint8_t*)g_pdmCopy, sizeof(g_pdmCopy)) == sizeof(g_pdmCopy);
    static uint32_t commit;
    commit = cfg::kCommitMagic;
    ok &= g_flash.writeBuffer(base + cfg::kCommitOffset, (const uint8_t*)&commit, 4) == 4;
    if (ok) {
      SlotInfo& si = g_slots[s];
      si.state = SLOT_STORED;
      si.swing_id = g_hdr.swing_id;
      si.flags = g_hdr.flags;
      si.start_us = g_hdr.start_us;
      si.trigger_us = g_hdr.trigger_us;
      si.sample_count = g_hdr.sample_count;
      si.pdm_count = g_hdr.pdm_count;
      g_lastWrittenSlot = s;
      g_indexDirty = true;
    }
    g_preparedSlot = -1;
    g_preparedSectors = 0;
  }
  xSemaphoreGive(g_flashMutex);
  return ok;
}

static void finishCapture() {
  g_acqState = ACQ_STORING;
  const uint32_t startIdx = g_triggerIdx - ksw1::kPreTriggerSamples;
  bool gyroSat = false, accelSatBefore = false;
  for (uint32_t i = 0; i < ksw1::kSampleCount; ++i) {
    const int16_t* s = g_ring[(startIdx + i) % cfg::kRingCap];
    for (int a = 3; a < 6; ++a) gyroSat |= abs((int32_t)s[a]) >= ksw1::kGyroSatCounts;
    if (i < ksw1::kPreTriggerSamples)
      for (int a = 0; a < 3; ++a) accelSatBefore |= abs((int32_t)s[a]) >= ksw1::kAccelSatCounts;
  }

  // Sensor-clock dating: anchor = newest sample at the last FIFO status read. Measured ODR is used to walk
  // back to the trigger; start_us is then defined so that start_us + pre * 1e6 / odr_hz == trigger_us.
  const float odr = (g_odrMeasuredHz > 1500.0f && g_odrMeasuredHz < 1800.0f) ? g_odrMeasuredHz : (float)ksw1::kOdrHz;
  const uint32_t triggerUs = g_anchorUs - (uint32_t)lroundf((float)(int32_t)(g_anchorIdx - g_triggerIdx) * 1e6f / odr);
  const uint32_t startUs = triggerUs - (uint32_t)lroundf(ksw1::kPreTriggerSamples * 1e6f / ksw1::kOdrHz);

  copyPdmWindow(startUs);
  uint32_t base = 0;
  for (int j = 0; j < 600; ++j) base += g_pdmCopy[j];
  base /= 600;
  const int trigMs = (int)lroundf(ksw1::kPreTriggerSamples * 1000.0f / ksw1::kOdrHz);
  uint16_t peak = 0;
  for (int j = max(0, trigMs - 30); j < min((int)ksw1::kPdmCount, trigMs + 40); ++j) peak = max(peak, g_pdmCopy[j]);
  const bool pdmPeak = peak >= cfg::kPdmMinAbs && peak >= cfg::kPdmPeakRatio * (float)max(base, (uint32_t)1);
  if (pdmPeak) g_livePdmPeak = 1;

  const float peakDps = sqrtf((float)g_peakSq) * cfg::kGyroDpsPerLsb;
  uint8_t cls = ksw1::kClassUnknown;
  if (g_impactFound && pdmPeak) cls = ksw1::kClassBallStrike;
  else if (!g_impactFound && !pdmPeak && peakDps >= cfg::kDrySwingMinDps) cls = ksw1::kClassDrySwing;

  imuReadTemperature();

  memset(&g_hdr, 0, sizeof(g_hdr));
  memcpy(g_hdr.magic, "KSW1", 4);
  g_hdr.version = ksw1::kVersion;
  g_hdr.header_len = ksw1::kHeaderLen;
  g_hdr.swing_id = g_nextSwingId;
  strncpy(g_hdr.fw_version, KSW1_FW_VERSION, sizeof(g_hdr.fw_version));
  g_hdr.odr_hz = ksw1::kOdrHz;
  g_hdr.accel_fs_g = ksw1::kAccelFsG;
  g_hdr.gyro_fs_dps = ksw1::kGyroFsDps;
  g_hdr.sample_count = ksw1::kSampleCount;
  g_hdr.pre_trigger_samples = ksw1::kPreTriggerSamples;
  g_hdr.start_us = startUs;
  g_hdr.trigger_us = triggerUs;
  g_hdr.temp_c_x100 = g_tempCx100;
  g_hdr.battery_mv = g_batteryMv;
  g_hdr.mount_slot_id = g_mountSlot;
  g_hdr.flags = (gyroSat ? ksw1::kFlagGyroSatAny : 0) | (accelSatBefore ? ksw1::kFlagAccelSatBeforeTrigger : 0) |
                (pdmPeak ? ksw1::kFlagPdmPeak : 0) | (uint8_t)(cls << ksw1::kClassShift);
  g_hdr.pdm_count = ksw1::kPdmCount;
  taskENTER_CRITICAL();
  g_hdr.phone_unix_ms_ref = g_phoneUnixMsRef;
  g_hdr.sensor_us_at_ref = g_sensorUsAtRef;
  taskEXIT_CRITICAL();

  const bool ok = storeSwing();
  SwingEvent ev = {g_hdr.swing_id, g_hdr.flags, (uint8_t)ok};
  if (ok) {
    g_nextSwingId = (uint16_t)(g_nextSwingId + 1);
    if (g_nextSwingId == 0) g_nextSwingId = 1;
    g_swingsStored = g_swingsStored + 1;
  } else {
    g_swingsDropped = g_swingsDropped + 1;
  }
  xQueueSend(g_eventQueue, &ev, 0);
  fifoReset();  // the FIFO overflowed while writing; restart a clean timeline
}

static void acqLoop() {
  if (!g_imuOk) {
    delay(200);
    return;
  }
  alignas(4) static uint8_t st[4];
  if (!imuRead(reg::FIFO_STATUS1, st, 4)) {
    delay(5);
    return;
  }
  const uint32_t tStatus = usNow(kClkAcq);
  const uint16_t diffWords = (uint16_t)(st[0] | ((st[1] & 0x07) << 8));
  const bool overrun = (st[1] & 0x40) != 0;
  const uint16_t pattern = (uint16_t)(st[2] | ((st[3] & 0x03) << 8));

  if (overrun) {
    g_fifoOverruns = g_fifoOverruns + 1;
    if (g_acqState == ACQ_LOOKAHEAD || g_acqState == ACQ_POST) g_swingsDropped = g_swingsDropped + 1;
    fifoReset();
    return;
  }
  if (pattern != 0) {  // re-align on Gx (pattern 0); FIFO order is Gx Gy Gz Ax Ay Az
    const uint16_t skip = 6 - (pattern % 6);
    if (diffWords >= skip) {
      imuRead(reg::FIFO_DATA_OUT_L, g_burst, skip * 2);
      g_fifoResyncs = g_fifoResyncs + 1;
    } else {
      delay(1);
    }
    return;
  }
  uint16_t n = diffWords / 6;
  if (n == 0) {
    delay(2);
    return;
  }
  // Newest complete sample in the FIFO was produced at ~tStatus.
  g_anchorIdx = g_sampleIdx + n - 1;
  g_anchorUs = tStatus;
  if (!g_odrBaseValid) {
    g_odrBaseIdx = g_anchorIdx;
    g_odrBaseUs = g_anchorUs;
    g_odrBaseValid = true;
  } else {
    const uint32_t dUs = g_anchorUs - g_odrBaseUs;
    if (dUs > 2000000u) g_odrMeasuredHz = (float)(g_anchorIdx - g_odrBaseIdx) * 1e6f / (float)dUs;
  }

  if (n > cfg::kBurstMaxSamples) n = cfg::kBurstMaxSamples;
  if (!imuRead(reg::FIFO_DATA_OUT_L, g_burst, n * 12)) {
    fifoReset();
    return;
  }
  bool done = false;
  for (uint16_t i = 0; i < n; ++i) {
    const int16_t* w = (const int16_t*)(g_burst + i * 12);  // gx gy gz ax ay az
    int16_t* s = g_ring[g_sampleIdx % cfg::kRingCap];
    s[0] = w[3]; s[1] = w[4]; s[2] = w[5];
    s[3] = w[0]; s[4] = w[1]; s[5] = w[2];
    if (!done) done = processSample(g_sampleIdx, s);
    g_sampleIdx++;
  }
  for (int i = 0; i < 6; ++i) g_latest[i] = g_ring[(g_sampleIdx - 1) % cfg::kRingCap][i];

  if (done) {
    // Samples after the window that were in this burst are dropped by the FIFO reset; harmless.
    finishCapture();
    return;
  }
  if (millis() - g_lastTempMs > 1000 && g_acqState != ACQ_LOOKAHEAD && g_acqState != ACQ_POST) {
    g_lastTempMs = millis();
    imuReadTemperature();
  }
  delay(n >= cfg::kBurstMaxSamples ? 1 : 6);  // ~8 ms period, ~13 samples per burst; FIFO holds ~200 ms
}

// ---------------------------------------------------------------------------------------------------------
// BLE GATT: KinetraSwing service 4b490001-6b69-6e65-7472-610000000000
// ---------------------------------------------------------------------------------------------------------
static uint8_t kUuidSvc[16] = {0x00, 0x00, 0x00, 0x00, 0x00, 0x61, 0x72, 0x74, 0x65, 0x6e, 0x69, 0x6b, 0x01, 0x00, 0x49, 0x4b};
static uint8_t kUuidLive[16] = {0x00, 0x00, 0x00, 0x00, 0x00, 0x61, 0x72, 0x74, 0x65, 0x6e, 0x69, 0x6b, 0x02, 0x00, 0x49, 0x4b};
static uint8_t kUuidIndex[16] = {0x00, 0x00, 0x00, 0x00, 0x00, 0x61, 0x72, 0x74, 0x65, 0x6e, 0x69, 0x6b, 0x03, 0x00, 0x49, 0x4b};
static uint8_t kUuidCtrl[16] = {0x00, 0x00, 0x00, 0x00, 0x00, 0x61, 0x72, 0x74, 0x65, 0x6e, 0x69, 0x6b, 0x04, 0x00, 0x49, 0x4b};
static uint8_t kUuidData[16] = {0x00, 0x00, 0x00, 0x00, 0x00, 0x61, 0x72, 0x74, 0x65, 0x6e, 0x69, 0x6b, 0x05, 0x00, 0x49, 0x4b};

static BLEService g_svc(kUuidSvc);
static BLECharacteristic g_chrLive(kUuidLive);
static BLECharacteristic g_chrIndex(kUuidIndex);
static BLECharacteristic g_chrCtrl(kUuidCtrl);
static BLECharacteristic g_chrData(kUuidData);

constexpr uint16_t kIndexMaxLen = 1 + cfg::kNumSlots * 7;

static QueueHandle_t g_ctrlQueue;

static TxState g_tx = {};

static void onCtrlWrite(uint16_t, BLECharacteristic*, uint8_t* data, uint16_t len) {
  CtrlCmd c = {};
  c.rxUs = usNow(kClkBle);
  c.len = (uint8_t)min((uint16_t)sizeof(c.data), len);
  memcpy(c.data, data, c.len);
  xQueueSend(g_ctrlQueue, &c, 0);
}

enum RadioState : uint8_t { RADIO_ON, RADIO_NOTICE, RADIO_OFF };  // ticket 26 radio sleep
static volatile RadioState g_radio = RADIO_ON;
static volatile bool g_paired = false;           // a bond is stored (the owner), REQ-IMU-020
static volatile bool g_pairedAtConnect = false;  // owner existed when this link started

static void onConnect(uint16_t connHandle) {
  g_pairedAtConnect = g_paired;
  BLEConnection* c = Bluefruit.Connection(connHandle);
  if (!c) return;
  c->requestPHY(BLE_GAP_PHY_2MBPS);
  c->requestDataLengthUpdate();
  c->requestMtuExchange(247);
  g_indexDirty = true;
}

static BLEDfu g_bleDfu;
static BLEDis g_bleDis;

// ---------------------------------------------------------------------------------------------------------
// REQ-IMU-020: one owner phone. Encrypted link (Android "Just Works" LESC bonding, no code); while a bond
// exists any new pairing is a stranger: its bond is deleted and the link dropped. The advertising carries a
// "paired" flag so Kinetra never offers a sensor that already belongs to someone. Freed only over USB-C
// (UNPAIR: bonds + stored swings erased) or by the owner ("Oublier", CTRL 0x08).
static volatile bool g_advDirty = false;
static constexpr uint16_t kManufTestId = 0xFFFF;  // Bluetooth SIG "testing" company id

static bool hasBond() {
  Adafruit_LittleFS_Namespace::File dir(BOND_DIR_PRPH, Adafruit_LittleFS_Namespace::FILE_O_READ, InternalFS);
  if (!dir) return false;
  Adafruit_LittleFS_Namespace::File f = dir.openNextFile(Adafruit_LittleFS_Namespace::FILE_O_READ);
  const bool any = (bool)f;
  if (f) f.close();
  dir.close();
  return any;
}

static void advertisingSetup() {
  Bluefruit.Advertising.stop();
  Bluefruit.Advertising.clearData();
  Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
  Bluefruit.Advertising.addService(g_svc);
  // Manufacturer data: u16 company (LE), 'K', 'N', u8 flags (bit 0 = paired to a phone)
  const uint8_t manuf[5] = {(uint8_t)(kManufTestId & 0xFF), (uint8_t)(kManufTestId >> 8), 'K', 'N', (uint8_t)(g_paired ? 0x01 : 0x00)};
  Bluefruit.Advertising.addManufacturerData(manuf, sizeof(manuf));
  if (!Bluefruit.connected() && g_radio != RADIO_OFF) Bluefruit.Advertising.start(0);
}

static void onPairComplete(uint16_t connHandle, uint8_t authStatus) {
  if (authStatus != BLE_GAP_SEC_STATUS_SUCCESS) return;
  BLEConnection* c = Bluefruit.Connection(connHandle);
  if (!c) return;
  if (g_pairedAtConnect) {  // the owner reconnects with its stored keys, never by pairing again: stranger
    c->removeBondKey();
    c->disconnect();
    return;
  }
  g_paired = true;
  g_advDirty = true;
}

static int eraseStoredSwings();

static void unpairAll() {
  if (Bluefruit.connected()) Bluefruit.disconnect(Bluefruit.connHandle());
  bond_clear_prph();
  g_paired = false;
  g_advDirty = true;
}

static void onDisconnect(uint16_t, uint8_t) {
  g_tx.active = false;
  g_pairedAtConnect = g_paired;
}

static void bleBegin() {
  Bluefruit.configPrphBandwidth(BANDWIDTH_MAX);  // MTU 247, long connection events
  Bluefruit.begin();
  Bluefruit.autoConnLed(false);
  Bluefruit.setTxPower(4);
  Bluefruit.setName("Kinetra GT Bench");
  Bluefruit.Periph.setConnectCallback(onConnect);
  Bluefruit.Periph.setDisconnectCallback(onDisconnect);
  Bluefruit.Periph.setConnInterval(6, 12);  // 7.5 - 15 ms
  // REQ-IMU-020: Just Works LESC bonding (library default: bond=1, mitm=0, lesc=1), one owner.
  Bluefruit.Security.setPairCompleteCallback(onPairComplete);
  g_paired = hasBond();
  g_pairedAtConnect = g_paired;

  // REQ-IMU-018: wireless update from the phone (nRF Device Firmware Update app or Kinetra)
  g_bleDfu.begin();
  g_bleDis.setManufacturer("Kinetra");
  g_bleDis.setModel("GeoTrick bench XIAO nRF52840 Sense");
  g_bleDis.setFirmwareRev(KSW1_FW_VERSION);
  g_bleDis.begin();

  g_svc.begin();
  g_chrLive.setProperties(CHR_PROPS_NOTIFY);
  g_chrLive.setPermission(SECMODE_ENC_NO_MITM, SECMODE_NO_ACCESS);
  g_chrLive.setFixedLen(sizeof(LiveFrame24));
  g_chrLive.begin();

  g_chrIndex.setProperties(CHR_PROPS_READ | CHR_PROPS_NOTIFY);
  g_chrIndex.setPermission(SECMODE_ENC_NO_MITM, SECMODE_NO_ACCESS);
  g_chrIndex.setMaxLen(kIndexMaxLen);
  g_chrIndex.begin();

  g_chrCtrl.setProperties(CHR_PROPS_WRITE | CHR_PROPS_WRITE_WO_RESP);
  g_chrCtrl.setPermission(SECMODE_NO_ACCESS, SECMODE_ENC_NO_MITM);
  g_chrCtrl.setMaxLen(16);
  g_chrCtrl.setWriteCallback(onCtrlWrite);
  g_chrCtrl.begin();

  g_chrData.setProperties(CHR_PROPS_NOTIFY);
  g_chrData.setPermission(SECMODE_ENC_NO_MITM, SECMODE_NO_ACCESS);
  g_chrData.setMaxLen(ksw1::kChunkPayloadMax + ksw1::kChunkOverhead);
  g_chrData.begin();

  Bluefruit.ScanResponse.addName();
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.setInterval(160, 480);
  Bluefruit.Advertising.setFastTimeout(30);
  advertisingSetup();
}

// INDEX value: u8 count, count x (u16 swing_id, u32 start_us, u8 flags), stored & non-acked, by swing_id.
static uint16_t buildIndex(uint8_t* out, uint16_t maxEntries) {
  int order[cfg::kNumSlots];
  int n = 0;
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  for (int s = 0; s < cfg::kNumSlots; ++s)
    if (g_slots[s].state == SLOT_STORED) order[n++] = s;
  for (int i = 1; i < n; ++i)  // insertion sort by swing_id (wrap-aware)
    for (int j = i; j > 0 && (int16_t)(g_slots[order[j]].swing_id - g_slots[order[j - 1]].swing_id) < 0; --j) {
      const int t = order[j];
      order[j] = order[j - 1];
      order[j - 1] = t;
    }
  if (n > maxEntries) n = maxEntries;
  out[0] = (uint8_t)n;
  uint8_t* p = out + 1;
  for (int i = 0; i < n; ++i) {
    const SlotInfo& si = g_slots[order[i]];
    memcpy(p, &si.swing_id, 2);
    memcpy(p + 2, &si.start_us, 4);
    p[6] = si.flags;
    p += 7;
  }
  xSemaphoreGive(g_flashMutex);
  return (uint16_t)(1 + n * 7);
}

static void publishIndex() {
  static uint8_t buf[kIndexMaxLen];
  if (Bluefruit.connected() && g_chrIndex.notifyEnabled()) {
    const uint16_t mtuPayload = Bluefruit.Connection(Bluefruit.connHandle())->getMtu() - 3;
    const uint16_t len = buildIndex(buf, (uint16_t)((mtuPayload - 1) / 7));
    g_chrIndex.notify(buf, len);  // one packet; may list fewer entries than READ
  }
  const uint16_t len = buildIndex(buf, cfg::kNumSlots);
  g_chrIndex.write(buf, len);  // full list for READ (long read up to 323 B)
}

static bool ackSwing(uint16_t id) {
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  const int s = slotOfSwing(id);
  bool ok = false;
  if (s >= 0) {
    static uint32_t zero;
    zero = 0;
    ok = g_flash.writeBuffer(slotBase(s) + cfg::kAckOffset, (const uint8_t*)&zero, 4) == 4;
    if (ok) g_slots[s].state = SLOT_ACKED;
  }
  xSemaphoreGive(g_flashMutex);
  if (ok) {
    if (g_tx.active && g_tx.swingId == id) g_tx.active = false;
    g_indexDirty = true;
  }
  return ok;
}

static void setTimeRef(uint64_t unixMs, uint32_t sensorUs) {
  taskENTER_CRITICAL();
  g_phoneUnixMsRef = unixMs;
  g_sensorUsAtRef = sensorUs;
  taskEXIT_CRITICAL();
}

static void handleCtrl(const CtrlCmd& c) {
  if (c.len < 1) return;
  switch (c.data[0]) {
    case 0x01:  // SET_TIME u64 phone_unix_ms
      if (c.len >= 9) {
        uint64_t ms;
        memcpy(&ms, c.data + 1, 8);
        setTimeRef(ms, c.rxUs);
      }
      break;
    case 0x02: {  // REQUEST u16 swing_id, u16 from_chunk
      if (c.len < 5) break;
      uint16_t id, from;
      memcpy(&id, c.data + 1, 2);
      memcpy(&from, c.data + 3, 2);
      xSemaphoreTake(g_flashMutex, portMAX_DELAY);
      const int s = slotOfSwing(id);
      const uint32_t total = s >= 0 ? streamLenOf(g_slots[s]) : 0;
      xSemaphoreGive(g_flashMutex);
      if (s < 0) break;
      uint16_t mtuPayload = Bluefruit.Connection(Bluefruit.connHandle())->getMtu() - 3;
      uint16_t plen = ksw1::kChunkPayloadMax;
      if (mtuPayload < plen + ksw1::kChunkOverhead) plen = mtuPayload - ksw1::kChunkOverhead;
      g_tx.swingId = id;
      g_tx.slot = s;
      g_tx.total = total;
      g_tx.payloadLen = plen;
      g_tx.count = (uint16_t)((total + plen - 1) / plen);
      g_tx.next = from;
      g_tx.active = from < g_tx.count;
      break;
    }
    case 0x03:  // ACK u16 swing_id
      if (c.len >= 3) {
        uint16_t id;
        memcpy(&id, c.data + 1, 2);
        ackSwing(id);
      }
      break;
    case 0x04: g_armed = true; break;   // ARM_BENCH
    case 0x05: g_armed = false; break;  // DISARM
    case 0x08:                          // FORGET (owner, REQ-IMU-020): phone fetched what it wanted
      eraseStoredSwings();
      unpairAll();
      break;
    default: break;
  }
}

static void serviceTx() {
  if (!g_tx.active) return;
  if (!Bluefruit.connected() || !g_chrData.notifyEnabled()) {
    g_tx.active = false;
    return;
  }
  alignas(4) static uint8_t pkt[ksw1::kChunkPayloadMax + ksw1::kChunkOverhead];
  for (int burst = 0; burst < 8 && g_tx.next < g_tx.count; ++burst) {
    const uint32_t off = (uint32_t)g_tx.next * g_tx.payloadLen;
    const uint8_t len = (uint8_t)min((uint32_t)g_tx.payloadLen, g_tx.total - off);
    memcpy(pkt + 0, &g_tx.swingId, 2);
    memcpy(pkt + 2, &g_tx.next, 2);
    memcpy(pkt + 4, &g_tx.count, 2);
    pkt[6] = len;
    xSemaphoreTake(g_flashMutex, portMAX_DELAY);
    const bool still = g_slots[g_tx.slot].state == SLOT_STORED && g_slots[g_tx.slot].swing_id == g_tx.swingId;
    if (still) g_flash.readBuffer(slotBase(g_tx.slot) + off, pkt + 7, len);
    xSemaphoreGive(g_flashMutex);
    if (!still) {
      g_tx.active = false;
      return;
    }
    const uint16_t crc = ksw1::crc16Ccitt(pkt, 7 + len);
    memcpy(pkt + 7 + len, &crc, 2);
    if (!g_chrData.notify(pkt, 7 + len + 2)) return;  // HVN queue full: retry this chunk later
    g_tx.next++;
  }
  if (g_tx.next >= g_tx.count) g_tx.active = false;
}

static uint8_t powerState() {
  if (g_tx.active) return 4;  // BurstTx
  if (g_armed) return 3;      // AddressLocked (FIFO acquisition)
  if (g_usbPower) return 5;   // UsbCharging
  return 2;                   // ActiveBle
}

static void sendLive() {
  if (!Bluefruit.connected() || !g_chrLive.notifyEnabled()) return;
  LiveFrame24 f;
  f.seq_timestamp_us = usNow(kClkLoop);
  for (int i = 0; i < 3; ++i) {
    f.accel_raw_xyz[i] = g_latest[i];
    f.gyro_raw_xyz[i] = g_latest[3 + i];
  }
  f.pdm_mic_rms = g_pdmLatest;
  f.battery_mv = g_batteryMv;
  f.mount_slot_id = g_mountSlot;
  f.power_state = powerState();
  f.status_flags = (uint8_t)((g_liveAccelSatMask & 0x07) | (g_mountSlot ? 0x08 : 0) | (g_liveImpact ? 0x10 : 0) |
                             (g_livePdmPeak ? 0x20 : 0) | (g_liveGyroSat ? 0x40 : 0) |
                             (g_radio == RADIO_NOTICE ? 0x80 : 0));  // bit 7 SLEEPING (ticket 26)
  g_liveAccelSatMask = 0;
  g_liveGyroSat = g_liveImpact = g_livePdmPeak = 0;
  f.crc8 = ksw1::crc8((const uint8_t*)&f, 23);
  g_chrLive.notify(&f, sizeof(f));
}

// ---------------------------------------------------------------------------------------------------------
// Housekeeping: battery (<= 1 Hz, never in the acq task), mount id, flash pre-erase
// ---------------------------------------------------------------------------------------------------------
static void readBattery() {
  // VBAT_ENABLE is kept LOW permanently (Seeed wiki: protects P0.31 while charging), so this is a single
  // ~40 us SAADC conversion: no settling delay, nothing blocking.
  const int raw = analogRead(PIN_VBAT);
  g_batteryMv = (uint16_t)((raw * 3600UL / 4096UL) * 1510UL / 510UL);
  uint32_t usbReg = 0;
  sd_power_usbregstatus_get(&usbReg);
  g_usbPower = (usbReg & POWER_USBREGSTATUS_VBUSDETECT_Msk) != 0;
  g_charging = digitalRead(KIN_PIN_CHG_STATUS) == LOW;
}

static uint8_t readMountSlotPulsed() {
  const uint8_t pins[4] = {D0, D1, D2, D3};
  for (uint8_t i = 0; i < 4; ++i) pinMode(pins[i], INPUT_PULLUP);
  delayMicroseconds(50);
  uint8_t code = 0;
  for (uint8_t i = 0; i < 4; ++i) {
    if (digitalRead(pins[i]) == HIGH) code |= (1 << i);
    pinMode(pins[i], INPUT);
  }
  return code == 0x0F ? 0 : (uint8_t)(15 - code);
}

static void updateMount() {
  static uint8_t candidate = 0;
  static uint32_t since = 0;
  const uint8_t v = readMountSlotPulsed();
  if (millis() - g_lastTriggerMs < 500) return;  // locked after an impact
  if (v != candidate) {
    candidate = v;
    since = millis();
  } else if (millis() - since >= 200) {
    g_mountSlot = candidate;
  }
}

static void preEraseStep() {
  if (!g_flashOk || g_acqState == ACQ_STORING) return;
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  if (g_preparedSlot < 0) {
    g_preparedSlot = findFreeSlot();
    g_preparedSectors = 0;
  }
  g_storageFull = g_preparedSlot < 0;
  if (g_preparedSlot >= 0 && g_preparedSectors < cfg::kSlotSectors) {
    g_slots[g_preparedSlot].state = SLOT_FREE;
    if (g_flash.eraseSector(slotBase(g_preparedSlot) / cfg::kSectorSize + g_preparedSectors)) g_preparedSectors++;
  }
  xSemaphoreGive(g_flashMutex);
}

// ---------------------------------------------------------------------------------------------------------
// USB serial commands: LIST, DUMP <id>, DUMPALL, ERASE, STATUS (+ ACK <id>, ARM, DISARM, SETTIME <unix_ms>)
// DUMP framing: "BEGIN KSW1 id=<id> len=<n>\n" + n raw bytes + "\nEND KSW1 id=<id> crc32=<8 hex>\n"
// ---------------------------------------------------------------------------------------------------------
static const char* className(uint8_t flags) {
  switch ((flags & ksw1::kClassMask) >> ksw1::kClassShift) {
    case 1: return "ball_strike";
    case 2: return "dry_swing";
    default: return "unknown";
  }
}

static void cmdList() {
  int n = 0;
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  for (int s = 0; s < cfg::kNumSlots; ++s) {
    const SlotInfo& si = g_slots[s];
    if (si.state == SLOT_FREE) continue;
    Serial.printf("SWING id=%u slot=%d start_us=%lu trigger_us=%lu flags=0x%02X class=%s samples=%u pdm=%u len=%lu acked=%d\n",
                  si.swing_id, s, (unsigned long)si.start_us, (unsigned long)si.trigger_us, si.flags, className(si.flags),
                  si.sample_count, si.pdm_count, (unsigned long)streamLenOf(si), si.state == SLOT_ACKED);
    ++n;
  }
  xSemaphoreGive(g_flashMutex);
  Serial.printf("OK LIST %d\n", n);
}

static bool dumpSwing(uint16_t id) {
  alignas(4) static uint8_t buf[512];
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  const int s = slotOfSwing(id);
  if (s < 0) {
    xSemaphoreGive(g_flashMutex);
    Serial.printf("ERR DUMP unknown_or_acked id=%u\n", id);
    return false;
  }
  const uint32_t total = streamLenOf(g_slots[s]);
  Serial.printf("BEGIN KSW1 id=%u len=%lu\n", id, (unsigned long)total);
  uint32_t crc = 0;
  for (uint32_t off = 0; off < total; off += sizeof(buf)) {
    const uint32_t n = min((uint32_t)sizeof(buf), total - off);
    g_flash.readBuffer(slotBase(s) + off, buf, n);
    crc = ksw1::crc32Update(crc, buf, n);
    Serial.write(buf, n);
  }
  xSemaphoreGive(g_flashMutex);
  Serial.printf("\nEND KSW1 id=%u crc32=%08lX\n", id, (unsigned long)crc);
  Serial.flush();
  return true;
}

static void cmdDumpAll() {
  uint16_t ids[cfg::kNumSlots];
  int n = 0;
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  for (int s = 0; s < cfg::kNumSlots; ++s)
    if (g_slots[s].state == SLOT_STORED) ids[n++] = g_slots[s].swing_id;
  xSemaphoreGive(g_flashMutex);
  for (int i = 1; i < n; ++i)
    for (int j = i; j > 0 && (int16_t)(ids[j] - ids[j - 1]) < 0; --j) {
      const uint16_t t = ids[j];
      ids[j] = ids[j - 1];
      ids[j - 1] = t;
    }
  int sent = 0;
  for (int i = 0; i < n; ++i) sent += dumpSwing(ids[i]);
  Serial.printf("OK DUMPALL %d\n", sent);
}

static int eraseStoredSwings() {
  int n = 0;
  g_tx.active = false;
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  for (int s = 0; s < cfg::kNumSlots; ++s) {
    if (s == g_preparedSlot) continue;  // already erased
    char magic[4];
    g_flash.readBuffer(slotBase(s), (uint8_t*)magic, 4);
    if (g_slots[s].state == SLOT_FREE && memcmp(magic, "KSW1", 4) != 0) continue;
    g_flash.eraseSector(slotBase(s) / cfg::kSectorSize);  // header sector: slot becomes free
    g_slots[s].state = SLOT_FREE;
    ++n;
  }
  xSemaphoreGive(g_flashMutex);
  g_storageFull = false;
  g_indexDirty = true;
  return n;
}

static void cmdErase() { Serial.printf("OK ERASE %d\n", eraseStoredSwings()); }

// "D4:12:..." most significant byte first, as Android shows the peripheral id.
static void bleAddrStr(char out[18]) {
  uint8_t mac[6] = {0};
  Bluefruit.getAddr(mac);
  sprintf(out, "%02X:%02X:%02X:%02X:%02X:%02X", mac[5], mac[4], mac[3], mac[2], mac[1], mac[0]);
}

static const char* u64ToStr(uint64_t v) {  // newlib-nano printf has no %llu
  static char buf[21];
  char* p = buf + sizeof(buf) - 1;
  *p = 0;
  do {
    *--p = (char)('0' + v % 10);
    v /= 10;
  } while (v);
  return p;
}

static void cmdStatus() {
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  const int stored = countSlots(SLOT_STORED);
  const int acked = countSlots(SLOT_ACKED);
  xSemaphoreGive(g_flashMutex);
  // Rest check over the last 0.5 s: |a| ~ 1.000 g when still confirms FIFO word alignment.
  double ax = 0, ay = 0, az = 0, gn = 0;
  const uint32_t end = g_sampleIdx;
  const uint32_t n = 830;
  for (uint32_t i = end - n; i != end; ++i) {
    const int16_t* s = g_ring[i % cfg::kRingCap];
    ax += s[0];
    ay += s[1];
    az += s[2];
    gn += sqrt((double)gyroNormSq(s));
  }
  const double an = sqrt(ax * ax + ay * ay + az * az) / n * cfg::kAccelGPerLsb;
  BLEConnection* c = Bluefruit.connected() ? Bluefruit.Connection(Bluefruit.connHandle()) : nullptr;
  char addr[18];
  bleAddrStr(addr);
  Serial.printf("STATUS fw=%s ble_addr=%s paired=%d radio=%s armed=%d acq=%s imu=%s flash=%s slots=%d stored=%d acked=%d next_id=%u "
                "vbat_mv=%u usb=%d charging=%d temp_c=%.2f odr_meas_hz=%.2f samples=%lu fifo_overruns=%lu "
                "resyncs=%lu i2c_errors=%lu swings_stored=%lu swings_dropped=%lu rest_accel_g=%.3f rest_gyro_dps=%.2f "
                "pdm_rms=%u mount=%u ble=%s mtu=%u time_ref_ms=%s sensor_us_at_ref=%lu now_us=%lu\n",
                KSW1_FW_VERSION, addr, (int)g_paired, g_radio == RADIO_OFF ? "asleep" : "on", (int)g_armed, kAcqNames[g_acqState], g_imuOk ? "ok" : "FAIL", g_flashOk ? "ok" : "FAIL",
                cfg::kNumSlots, stored, acked, g_nextSwingId, g_batteryMv, (int)g_usbPower, (int)g_charging,
                g_tempCx100 / 100.0, (double)g_odrMeasuredHz, (unsigned long)g_sampleIdx, (unsigned long)g_fifoOverruns,
                (unsigned long)g_fifoResyncs, (unsigned long)g_i2cErrors, (unsigned long)g_swingsStored,
                (unsigned long)g_swingsDropped, an, gn / n * cfg::kGyroDpsPerLsb, g_pdmLatest, g_mountSlot,
                c ? "connected" : "advertising", c ? c->getMtu() : 0, u64ToStr(g_phoneUnixMsRef),
                (unsigned long)g_sensorUsAtRef, (unsigned long)usNow(kClkLoop));
  Serial.println("OK STATUS");
}

static void handleLine(char* line) {
  for (char* p = line; *p; ++p) *p = (char)toupper(*p);
  char* arg = strchr(line, ' ');
  if (arg) *arg++ = 0;
  if (!strcmp(line, "LIST")) cmdList();
  else if (!strcmp(line, "DUMP") && arg) dumpSwing((uint16_t)strtoul(arg, nullptr, 10));
  else if (!strcmp(line, "DUMPALL")) cmdDumpAll();
  else if (!strcmp(line, "ERASE")) cmdErase();
  else if (!strcmp(line, "STATUS")) cmdStatus();
  else if (!strcmp(line, "PAIRING")) {
    char addr[18];
    bleAddrStr(addr);
    Serial.printf("PAIRING ble_addr=%s paired=%d\n", addr, (int)g_paired);
  } else if (!strcmp(line, "UNPAIR")) {  // REQ-IMU-020: the cable proves physical possession
    const int n = eraseStoredSwings();
    unpairAll();
    Serial.printf("OK UNPAIR erased=%d\n", n);
  }
  else if (!strcmp(line, "ACK") && arg) Serial.println(ackSwing((uint16_t)strtoul(arg, nullptr, 10)) ? "OK ACK" : "ERR ACK");
  else if (!strcmp(line, "ARM")) { g_armed = true; Serial.println("OK ARM"); }
  else if (!strcmp(line, "DISARM")) { g_armed = false; Serial.println("OK DISARM"); }
  else if (!strcmp(line, "SETTIME") && arg) {
    setTimeRef(strtoull(arg, nullptr, 10), usNow(kClkLoop));
    Serial.println("OK SETTIME");
  } else if (line[0]) Serial.println("ERR unknown command (LIST, DUMP <id>, DUMPALL, ERASE, STATUS, PAIRING, UNPAIR, ACK <id>, ARM, DISARM, SETTIME <unix_ms>)");
}

static void pollSerial() {
  static char line[48];
  static uint8_t len = 0;
  while (Serial.available()) {
    const int ch = Serial.read();
    if (ch == '\r') continue;
    if (ch == '\n') {
      line[len] = 0;
      handleLine(line);
      len = 0;
    } else if (len < sizeof(line) - 1) {
      line[len++] = (char)ch;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// LEDs (green blink = armed, blue = capture / storage / BLE transfer, red = error or flash full)
// ---------------------------------------------------------------------------------------------------------
static void led(uint8_t pin, bool on) { digitalWrite(pin, on ? LED_STATE_ON : !LED_STATE_ON); }
static void updateLeds() {
  const uint32_t t = millis();
  const AcqState st = g_acqState;
  const bool error = !g_imuOk || !g_flashOk || g_storageFull;
  const bool busy = st == ACQ_LOOKAHEAD || st == ACQ_POST || st == ACQ_STORING || g_tx.active;
  led(LED_RED, error && (t % 1000) < 500);
  led(LED_BLUE, busy);
  led(LED_GREEN, !busy && !error && st == ACQ_ARMED && (t % 2000) < 80);
}

// ---------------------------------------------------------------------------------------------------------
void setup() {
  pinMode(KIN_PIN_HICHG, OUTPUT);
  digitalWrite(KIN_PIN_HICHG, HIGH);  // BQ25101 50 mA (REQ-IMU-009), first thing at boot
  pinMode(VBAT_ENABLE, OUTPUT);
  digitalWrite(VBAT_ENABLE, LOW);     // divider permanently enabled (see readBattery)
  pinMode(KIN_PIN_CHG_STATUS, INPUT_PULLUP);
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
  analogReference(AR_DEFAULT);       // 0.6 V internal, gain 1/6 -> 3.6 V full scale
  analogReadResolution(12);

  Serial.begin(115200);
  g_flashMutex = xSemaphoreCreateMutex();
  g_eventQueue = xQueueCreate(8, sizeof(SwingEvent));
  g_ctrlQueue = xQueueCreate(8, sizeof(CtrlCmd));

  bleBegin();
  sd_clock_hfclk_request();  // HFXO: accurate TIMER4 microsecond clock
  usClockBegin();

  // QSPI flash: wake from deep power-down (0xAB) before the Adafruit driver probes the JEDEC id.
  g_flashTransport.begin();
  g_flashTransport.runCommand(0xAB);
  delayMicroseconds(50);
  g_flashTransport.end();
  g_flashOk = g_flash.begin(&kP25Q16H, 1);
  if (g_flashOk) scanSlots();

  PDM.onReceive(onPdmData);
  PDM.setBufferSize(sizeof(g_pdmBlock));  // 256 samples = 16 ms per callback
  PDM.begin(1, 16000);

  g_imuOk = imuBegin();
  fifoReset();
  readBattery();

  Scheduler.startLoop(acqLoop, 2048, TASK_PRIO_NORMAL, "acq");
}

// ---------------------------------------------------------------------------------------------------------
// Ticket 26 / REQ-IMU-008 (step 1): radio off after 20 s without motion, back on at the first motion or
// when USB-C is plugged. Never asleep on USB, never during an armed capture, and a running transfer of
// stored swings to a connected phone is finished first (2 min at most). Before cutting, LIVE frames carry
// status bit 7 (SLEEPING) for 100 ms so Kinetra shows "asleep" instead of "out of range" (icon only, no
// message). Step 2 (deep sleep: IMU wake-on-motion on INT1, MCU System ON idle, <= 25 uA) needs the LiPo
// to measure the current.
namespace sleepcfg {
constexpr uint32_t kStillMs = 20000;
constexpr uint32_t kTransferGraceMs = 120000;
constexpr uint32_t kNoticeMs = 100;
constexpr int32_t kAccelStepCounts = (int32_t)(0.03f / cfg::kAccelGPerLsb);  // 30 mg between two 20 ms looks
constexpr float kGyroMotionDps = 8.0f;                                        // above the ~2 dps bias
}  // namespace sleepcfg

static uint32_t g_lastMotionMs = 0, g_noticeSinceMs = 0;

static bool storedUnacked() {
  bool any = false;
  xSemaphoreTake(g_flashMutex, portMAX_DELAY);
  for (int s = 0; s < cfg::kNumSlots && !any; ++s) any = g_slots[s].state == SLOT_STORED;
  xSemaphoreGive(g_flashMutex);
  return any;
}

static bool detectMotion() {
  static int16_t prev[3] = {0, 0, 0};
  int16_t a[3], g[3];
  for (int i = 0; i < 3; ++i) {
    a[i] = g_latest[i];
    g[i] = g_latest[3 + i];
  }
  bool moved = false;
  for (int i = 0; i < 3; ++i) {
    if (abs((int32_t)a[i] - prev[i]) > sleepcfg::kAccelStepCounts) moved = true;
    prev[i] = a[i];
  }
  const float gdps = sqrtf((float)g[0] * g[0] + (float)g[1] * g[1] + (float)g[2] * g[2]) * cfg::kGyroDpsPerLsb;
  const AcqState st = g_acqState;
  return moved || gdps > sleepcfg::kGyroMotionDps || st == ACQ_LOOKAHEAD || st == ACQ_POST || st == ACQ_STORING;
}

static void radioOff() {
  Bluefruit.Advertising.restartOnDisconnect(false);
  Bluefruit.Advertising.stop();
  if (Bluefruit.connected()) Bluefruit.disconnect(Bluefruit.connHandle());
  g_radio = RADIO_OFF;
  if (Serial) Serial.println("EVT RADIO off");
}

static void radioOn() {
  Bluefruit.Advertising.restartOnDisconnect(true);
  g_radio = RADIO_ON;
  advertisingSetup();  // starts advertising (fast interval first)
  if (Serial) Serial.println("EVT RADIO on");
}

static void serviceSleep(uint32_t now) {
  if (detectMotion()) g_lastMotionMs = now;
  const bool usb = g_usbPower;
  if (g_radio == RADIO_OFF) {
    if (usb || now - g_lastMotionMs < sleepcfg::kStillMs) radioOn();
    return;
  }
  const bool still = now - g_lastMotionMs >= sleepcfg::kStillMs;
  if (usb || !still) {
    g_radio = RADIO_ON;  // cancels a notice in progress
    return;
  }
  // Swings still on the way to a connected phone: finish first, bounded.
  const bool transferring = Bluefruit.connected() && (g_tx.active || storedUnacked());
  if (transferring && now - g_lastMotionMs < sleepcfg::kStillMs + sleepcfg::kTransferGraceMs) return;
  if (g_radio == RADIO_ON) {
    if (!Bluefruit.connected()) {
      radioOff();  // nobody to tell
      return;
    }
    g_radio = RADIO_NOTICE;
    g_noticeSinceMs = now;
  } else if (now - g_noticeSinceMs >= sleepcfg::kNoticeMs) {
    radioOff();
  }
}

void loop() {
  static uint32_t lastBattery = 0, lastMount = 0, lastLive = 0, lastSleep = 0;
  const uint32_t now = millis();

  pollSerial();

  CtrlCmd c;
  while (xQueueReceive(g_ctrlQueue, &c, 0) == pdTRUE) handleCtrl(c);

  SwingEvent ev;
  while (xQueueReceive(g_eventQueue, &ev, 0) == pdTRUE) {
    if (Serial)
      Serial.printf("EVT SWING id=%u stored=%u flags=0x%02X class=%s\n", ev.id, ev.ok, ev.flags, className(ev.flags));
  }

  if (g_indexDirty) {
    g_indexDirty = false;
    publishIndex();
  }
  if (g_advDirty) {  // pairing state changed: refresh the "paired" flag in the advertising
    g_advDirty = false;
    advertisingSetup();
  }
  serviceTx();

  if (now - lastLive >= 20) {  // 50 Hz LIVE frames
    lastLive = now;
    sendLive();
  }
  if (now - lastSleep >= 20) {  // motion / radio sleep, same 50 Hz pace as LIVE
    lastSleep = now;
    serviceSleep(now);
  }
  if (now - lastBattery >= 1000) {  // 1 Hz battery
    lastBattery = now;
    readBattery();
  }
  if (now - lastMount >= 50) {
    lastMount = now;
    updateMount();
  }
  if (!g_tx.active) preEraseStep();
  updateLeds();
  delay(2);
}

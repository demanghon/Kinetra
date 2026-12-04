/**
 * KinetraSwing BLE transfer protocol v1 (spec 01 §4.1, REQ-IMU-015) — pure logic, no BLE I/O.
 *
 * - CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection, no xorout) on DATA chunks.
 * - CRC-8 (poly 0x07, init 0x00) on the 24-byte LIVE frame (spec 01 §4).
 * - DATA chunk = u16 swing_id, u16 chunk_index, u16 chunk_count, u8 len, payload[len ≤ 232], u16 crc.
 * - Reassembled stream = 64-byte "KSW1" header, sample_count × i16[6], pdm_count × u16.
 * - Everything little-endian. The header is read as a packed struct (no padding), fields in the
 *   order of spec 01 §4.1: bytes 53..63 are reserved.
 *
 * Node `--test` friendly: no enums, no parameter properties, explicit `.ts` imports.
 */

export const KINETRA_SWING_SERVICE_UUID = "4b490001-6b69-6e65-7472-610000000000";
export const KSW_CHAR_LIVE_UUID = "4b490002-6b69-6e65-7472-610000000000";
export const KSW_CHAR_INDEX_UUID = "4b490003-6b69-6e65-7472-610000000000";
export const KSW_CHAR_CTRL_UUID = "4b490004-6b69-6e65-7472-610000000000";
export const KSW_CHAR_DATA_UUID = "4b490005-6b69-6e65-7472-610000000000";

export const KSW1_MAGIC = "KSW1";
export const KSW1_HEADER_LEN = 64;
export const KSW1_SAMPLE_BYTES = 12; // i16[6]
export const DATA_CHUNK_OVERHEAD = 9; // 7-byte prefix + u16 crc
export const DATA_MAX_PAYLOAD = 232;
export const LIVE_FRAME_LEN = 24;

export const CTRL_SET_TIME = 0x01;
export const CTRL_REQUEST = 0x02;
export const CTRL_ACK = 0x03;
export const CTRL_ARM_BENCH = 0x04;
export const CTRL_DISARM = 0x05;

export type SwingClassification = "unknown" | "ball_strike" | "dry_swing";

// ---------------------------------------------------------------------------------------------
// CRCs
// ---------------------------------------------------------------------------------------------

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF. "123456789" → 0x29B1. */
export function crc16Ccitt(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffff;
  for (let i = start; i < end; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/** CRC-8 poly 0x07, init 0x00 (LIVE frame, spec 01 §4). "123456789" → 0xF4. */
export function crc8(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function toBytes(input: Uint8Array | number[] | ArrayLike<number>): Uint8Array {
  return input instanceof Uint8Array ? input : Uint8Array.from(input as ArrayLike<number>);
}

// ---------------------------------------------------------------------------------------------
// CTRL commands (phone → sensor)
// ---------------------------------------------------------------------------------------------

export function encodeSetTime(phoneUnixMs: number): Uint8Array {
  const out = new Uint8Array(9);
  out[0] = CTRL_SET_TIME;
  view(out).setBigUint64(1, BigInt(Math.max(0, Math.round(phoneUnixMs))), true);
  return out;
}

export function encodeRequest(swingId: number, fromChunk: number): Uint8Array {
  const out = new Uint8Array(5);
  out[0] = CTRL_REQUEST;
  view(out).setUint16(1, swingId & 0xffff, true);
  view(out).setUint16(3, fromChunk & 0xffff, true);
  return out;
}

export function encodeAck(swingId: number): Uint8Array {
  const out = new Uint8Array(3);
  out[0] = CTRL_ACK;
  view(out).setUint16(1, swingId & 0xffff, true);
  return out;
}

export function encodeArmBench(): Uint8Array {
  return Uint8Array.of(CTRL_ARM_BENCH);
}

export function encodeDisarm(): Uint8Array {
  return Uint8Array.of(CTRL_DISARM);
}

/** CTRL 0x08 FORGET (REQ-IMU-020): the owner unpairs; the sensor erases its bond and stored swings. */
export function encodeForget(): Uint8Array {
  return Uint8Array.of(0x08);
}

// ---------------------------------------------------------------------------------------------
// INDEX (sensor → phone): u8 count, count × (u16 swing_id, u32 start_us, u8 flags)
// ---------------------------------------------------------------------------------------------

export interface IndexEntry {
  swingId: number;
  startUs: number;
  flags: number;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseIndex(input: Uint8Array | number[]): ParseResult<IndexEntry[]> {
  const bytes = toBytes(input);
  if (bytes.length < 1) return { ok: false, error: "INDEX vide" };
  const count = bytes[0];
  const expected = 1 + count * 7;
  if (bytes.length < expected) {
    return { ok: false, error: `INDEX tronqué : ${bytes.length} octets pour ${count} swings (${expected} attendus)` };
  }
  const dv = view(bytes);
  const entries: IndexEntry[] = [];
  for (let i = 0; i < count; i++) {
    const o = 1 + i * 7;
    entries.push({ swingId: dv.getUint16(o, true), startUs: dv.getUint32(o + 2, true), flags: bytes[o + 6] });
  }
  return { ok: true, value: entries };
}

export function encodeIndex(entries: IndexEntry[]): Uint8Array {
  const out = new Uint8Array(1 + entries.length * 7);
  out[0] = entries.length;
  const dv = view(out);
  entries.forEach((e, i) => {
    const o = 1 + i * 7;
    dv.setUint16(o, e.swingId, true);
    dv.setUint32(o + 2, e.startUs >>> 0, true);
    out[o + 6] = e.flags & 0xff;
  });
  return out;
}

/** Stable key of a stored swing: swing ids are recycled after ACK, start_us disambiguates. */
export function swingKey(swingId: number, startUs: number): string {
  return `${swingId}@${startUs >>> 0}`;
}

// ---------------------------------------------------------------------------------------------
// DATA chunks
// ---------------------------------------------------------------------------------------------

export interface DataChunk {
  swingId: number;
  chunkIndex: number;
  chunkCount: number;
  payload: Uint8Array;
}

export function parseDataChunk(input: Uint8Array | number[]): ParseResult<DataChunk> {
  const bytes = toBytes(input);
  if (bytes.length < DATA_CHUNK_OVERHEAD) return { ok: false, error: "bloc DATA trop court" };
  const dv = view(bytes);
  const len = bytes[6];
  if (len > DATA_MAX_PAYLOAD) return { ok: false, error: `longueur de bloc ${len} > ${DATA_MAX_PAYLOAD}` };
  if (bytes.length < DATA_CHUNK_OVERHEAD + len) return { ok: false, error: "bloc DATA tronqué" };
  const crcExpected = dv.getUint16(7 + len, true);
  const crcActual = crc16Ccitt(bytes, 0, 7 + len);
  if (crcExpected !== crcActual) {
    return { ok: false, error: `CRC invalide (reçu 0x${crcExpected.toString(16)}, calculé 0x${crcActual.toString(16)})` };
  }
  const chunkIndex = dv.getUint16(2, true);
  const chunkCount = dv.getUint16(4, true);
  if (chunkCount === 0 || chunkIndex >= chunkCount) {
    return { ok: false, error: `index de bloc ${chunkIndex}/${chunkCount} incohérent` };
  }
  return {
    ok: true,
    value: { swingId: dv.getUint16(0, true), chunkIndex, chunkCount, payload: bytes.slice(7, 7 + len) },
  };
}

export function encodeDataChunk(chunk: DataChunk): Uint8Array {
  const len = chunk.payload.length;
  if (len > DATA_MAX_PAYLOAD) throw new Error("payload > 232");
  const out = new Uint8Array(DATA_CHUNK_OVERHEAD + len);
  const dv = view(out);
  dv.setUint16(0, chunk.swingId, true);
  dv.setUint16(2, chunk.chunkIndex, true);
  dv.setUint16(4, chunk.chunkCount, true);
  out[6] = len;
  out.set(chunk.payload, 7);
  dv.setUint16(7 + len, crc16Ccitt(out, 0, 7 + len), true);
  return out;
}

/** Splits a reassembled swing stream into DATA notifications (sensor-side behaviour, used by tests/simulators). */
export function splitIntoChunks(swingId: number, stream: Uint8Array, payloadSize = DATA_MAX_PAYLOAD): Uint8Array[] {
  const size = Math.min(DATA_MAX_PAYLOAD, Math.max(1, payloadSize));
  const chunkCount = Math.max(1, Math.ceil(stream.length / size));
  const out: Uint8Array[] = [];
  for (let i = 0; i < chunkCount; i++) {
    out.push(encodeDataChunk({ swingId, chunkIndex: i, chunkCount, payload: stream.slice(i * size, (i + 1) * size) }));
  }
  return out;
}

export type ChunkAddResult = "added" | "duplicate" | "wrong_swing" | "count_mismatch";

/**
 * Reassembles one swing from DATA chunks received in any order, with duplicates (re-REQUEST after a
 * loss). `firstMissing()` is the `from_chunk` to send in REQUEST to resume after a disconnection.
 */
export class SwingAssembler {
  readonly swingId: number;
  readonly startUs: number;
  chunkCount: number | null = null;
  private readonly chunks = new Map<number, Uint8Array>();
  crcErrors = 0;

  constructor(swingId: number, startUs = 0) {
    this.swingId = swingId;
    this.startUs = startUs;
  }

  add(chunk: DataChunk): ChunkAddResult {
    if (chunk.swingId !== this.swingId) return "wrong_swing";
    if (this.chunkCount === null) this.chunkCount = chunk.chunkCount;
    else if (this.chunkCount !== chunk.chunkCount) return "count_mismatch";
    if (this.chunks.has(chunk.chunkIndex)) return "duplicate";
    this.chunks.set(chunk.chunkIndex, chunk.payload);
    return "added";
  }

  /** Feeds a raw notification; CRC failures are counted and ignored (the chunk will be re-requested). */
  addRaw(input: Uint8Array | number[]): ChunkAddResult | "crc_error" {
    const parsed = parseDataChunk(input);
    if (!parsed.ok) {
      this.crcErrors += 1;
      return "crc_error";
    }
    return this.add(parsed.value);
  }

  get receivedCount(): number {
    return this.chunks.size;
  }

  get isComplete(): boolean {
    return this.chunkCount !== null && this.chunks.size === this.chunkCount;
  }

  /** Lowest chunk index not yet received (0 before the first chunk), null when complete. */
  firstMissing(): number | null {
    if (this.chunkCount === null) return 0;
    for (let i = 0; i < this.chunkCount; i++) if (!this.chunks.has(i)) return i;
    return null;
  }

  progress(): number {
    return this.chunkCount ? this.chunks.size / this.chunkCount : 0;
  }

  assemble(): Uint8Array {
    if (!this.isComplete || this.chunkCount === null) throw new Error("swing incomplet");
    let total = 0;
    for (let i = 0; i < this.chunkCount; i++) total += this.chunks.get(i)!.length;
    const out = new Uint8Array(total);
    let o = 0;
    for (let i = 0; i < this.chunkCount; i++) {
      const p = this.chunks.get(i)!;
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
}

// ---------------------------------------------------------------------------------------------
// KSW1 header
// ---------------------------------------------------------------------------------------------

export interface Ksw1Header {
  version: number;
  headerLen: number;
  swingId: number;
  fwVersion: string;
  odrHz: number;
  accelFsG: number;
  gyroFsDps: number;
  sampleCount: number;
  preTriggerSamples: number;
  startUs: number;
  triggerUs: number;
  tempC: number;
  batteryMv: number;
  mountSlotId: number;
  flags: number;
  pdmCount: number;
  phoneUnixMsRef: number;
  sensorUsAtRef: number;
  gyroSatAny: boolean;
  accelSatBeforeTrigger: boolean;
  pdmPeak: boolean;
  classification: SwingClassification;
}

const CLASSIFICATIONS: SwingClassification[] = ["unknown", "ball_strike", "dry_swing", "unknown"];

export function parseKsw1Header(input: Uint8Array | number[]): ParseResult<Ksw1Header> {
  const bytes = toBytes(input);
  if (bytes.length < KSW1_HEADER_LEN) return { ok: false, error: "en-tête KSW1 tronqué" };
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== KSW1_MAGIC) return { ok: false, error: `signature "${magic}" ≠ KSW1` };
  const dv = view(bytes);
  const version = bytes[4];
  if (version !== 1) return { ok: false, error: `version KSW1 ${version} non supportée` };
  const headerLen = bytes[5];
  if (headerLen < KSW1_HEADER_LEN) return { ok: false, error: `header_len ${headerLen} < 64` };
  let fw = "";
  for (let i = 8; i < 16 && bytes[i] !== 0; i++) fw += String.fromCharCode(bytes[i]);
  const flags = bytes[38];
  const header: Ksw1Header = {
    version,
    headerLen,
    swingId: dv.getUint16(6, true),
    fwVersion: fw.trim(),
    odrHz: dv.getUint16(16, true),
    accelFsG: bytes[18],
    gyroFsDps: dv.getUint16(19, true),
    sampleCount: dv.getUint16(21, true),
    preTriggerSamples: dv.getUint16(23, true),
    startUs: dv.getUint32(25, true),
    triggerUs: dv.getUint32(29, true),
    tempC: dv.getInt16(33, true) / 100,
    batteryMv: dv.getUint16(35, true),
    mountSlotId: bytes[37],
    flags,
    pdmCount: dv.getUint16(39, true),
    phoneUnixMsRef: Number(dv.getBigUint64(41, true)),
    sensorUsAtRef: dv.getUint32(49, true),
    gyroSatAny: Boolean(flags & 0x01),
    accelSatBeforeTrigger: Boolean(flags & 0x02),
    pdmPeak: Boolean(flags & 0x04),
    classification: CLASSIFICATIONS[(flags >> 4) & 0x03],
  };
  if (header.odrHz <= 0) return { ok: false, error: "odr_hz nul" };
  if (header.sampleCount <= 0) return { ok: false, error: "sample_count nul" };
  return { ok: true, value: header };
}

export function expectedStreamLength(h: Pick<Ksw1Header, "headerLen" | "sampleCount" | "pdmCount">): number {
  return h.headerLen + h.sampleCount * KSW1_SAMPLE_BYTES + h.pdmCount * 2;
}

/** Full check of a reassembled swing stream (header + exact length). */
export function validateKsw1Stream(input: Uint8Array): ParseResult<Ksw1Header> {
  const parsed = parseKsw1Header(input);
  if (!parsed.ok) return parsed;
  const expected = expectedStreamLength(parsed.value);
  if (input.length !== expected) {
    return { ok: false, error: `longueur ${input.length} octets ≠ ${expected} attendus (en-tête + échantillons + PDM)` };
  }
  return parsed;
}

/** Raw counts ax, ay, az, gx, gy, gz interleaved (no unit conversion: raw first, ADR-0009). */
export function readRawSamples(stream: Uint8Array, h: Ksw1Header): Int16Array {
  const out = new Int16Array(h.sampleCount * 6);
  const dv = view(stream);
  for (let i = 0; i < out.length; i++) out[i] = dv.getInt16(h.headerLen + i * 2, true);
  return out;
}

export interface Ksw1EncodeInput {
  swingId: number;
  fwVersion: string;
  odrHz: number;
  accelFsG: number;
  gyroFsDps: number;
  preTriggerSamples: number;
  startUs: number;
  triggerUs: number;
  tempC: number;
  batteryMv: number;
  mountSlotId: number;
  flags: number;
  phoneUnixMsRef: number;
  sensorUsAtRef: number;
  samples: Int16Array; // 6 × sample_count
  pdm: Uint16Array;
}

/** Sensor-side encoder (tests, simulators, bench tools in TS). */
export function encodeKsw1(input: Ksw1EncodeInput): Uint8Array {
  if (input.samples.length % 6 !== 0) throw new Error("samples doit contenir 6 × N valeurs");
  const sampleCount = input.samples.length / 6;
  const out = new Uint8Array(KSW1_HEADER_LEN + sampleCount * KSW1_SAMPLE_BYTES + input.pdm.length * 2);
  const dv = view(out);
  out.set([0x4b, 0x53, 0x57, 0x31], 0);
  out[4] = 1;
  out[5] = KSW1_HEADER_LEN;
  dv.setUint16(6, input.swingId, true);
  for (let i = 0; i < 8; i++) out[8 + i] = i < input.fwVersion.length ? input.fwVersion.charCodeAt(i) & 0x7f : 0;
  dv.setUint16(16, input.odrHz, true);
  out[18] = input.accelFsG;
  dv.setUint16(19, input.gyroFsDps, true);
  dv.setUint16(21, sampleCount, true);
  dv.setUint16(23, input.preTriggerSamples, true);
  dv.setUint32(25, input.startUs >>> 0, true);
  dv.setUint32(29, input.triggerUs >>> 0, true);
  dv.setInt16(33, Math.round(input.tempC * 100), true);
  dv.setUint16(35, input.batteryMv, true);
  out[37] = input.mountSlotId;
  out[38] = input.flags;
  dv.setUint16(39, input.pdm.length, true);
  dv.setBigUint64(41, BigInt(Math.round(input.phoneUnixMsRef)), true);
  dv.setUint32(49, input.sensorUsAtRef >>> 0, true);
  for (let i = 0; i < input.samples.length; i++) dv.setInt16(KSW1_HEADER_LEN + i * 2, input.samples[i], true);
  const pdmOffset = KSW1_HEADER_LEN + input.samples.length * 2;
  for (let i = 0; i < input.pdm.length; i++) dv.setUint16(pdmOffset + i * 2, input.pdm[i], true);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Clocks
// ---------------------------------------------------------------------------------------------

/** Signed difference a − b of two u32 µs counters (wraps every ~71.6 min). */
export function u32DeltaUs(a: number, b: number): number {
  return ((a >>> 0) - (b >>> 0)) | 0;
}

/**
 * Phone Unix ms of a sensor µs timestamp, from the last SET_TIME reference stored in the header.
 * Null when the sensor had never received SET_TIME (phone_unix_ms_ref = 0).
 */
export function sensorUsToPhoneMs(h: Pick<Ksw1Header, "phoneUnixMsRef" | "sensorUsAtRef">, sensorUs: number): number | null {
  if (!h.phoneUnixMsRef) return null;
  return h.phoneUnixMsRef + u32DeltaUs(sensorUs, h.sensorUsAtRef) / 1000;
}

/** Offset such that phone_us ≈ sensor_us + offset (reference-capture `clocks.phone_to_imu_offset_us`). */
export function phoneToImuOffsetUs(h: Pick<Ksw1Header, "phoneUnixMsRef" | "sensorUsAtRef">): number | null {
  if (!h.phoneUnixMsRef) return null;
  return h.phoneUnixMsRef * 1000 - (h.sensorUsAtRef >>> 0);
}

// ---------------------------------------------------------------------------------------------
// LIVE frame (24 bytes, spec 01 §4)
// ---------------------------------------------------------------------------------------------

export interface LiveFrame {
  seqTimestampUs: number;
  accel: [number, number, number];
  gyro: [number, number, number];
  pdmRms: number;
  batteryMv: number;
  mountSlotId: number;
  powerState: number;
  statusFlags: number;
}

export function parseLiveFrame(input: Uint8Array | number[]): ParseResult<LiveFrame> {
  const bytes = toBytes(input);
  if (bytes.length < LIVE_FRAME_LEN) return { ok: false, error: "trame LIVE tronquée" };
  if (crc8(bytes, 0, 23) !== bytes[23]) return { ok: false, error: "CRC-8 LIVE invalide" };
  const dv = view(bytes);
  return {
    ok: true,
    value: {
      seqTimestampUs: dv.getUint32(0, true),
      accel: [dv.getInt16(4, true), dv.getInt16(6, true), dv.getInt16(8, true)],
      gyro: [dv.getInt16(10, true), dv.getInt16(12, true), dv.getInt16(14, true)],
      pdmRms: dv.getUint16(16, true),
      batteryMv: dv.getUint16(18, true),
      mountSlotId: bytes[20],
      powerState: bytes[21],
      statusFlags: bytes[22],
    },
  };
}

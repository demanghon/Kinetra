import assert from "node:assert/strict";
import test from "node:test";
import {
  DATA_MAX_PAYLOAD,
  SwingAssembler,
  crc16Ccitt,
  crc8,
  encodeAck,
  encodeDataChunk,
  encodeIndex,
  encodeKsw1,
  encodeRequest,
  encodeSetTime,
  expectedStreamLength,
  parseDataChunk,
  parseIndex,
  parseKsw1Header,
  parseLiveFrame,
  phoneToImuOffsetUs,
  readRawSamples,
  sensorUsToPhoneMs,
  splitIntoChunks,
  u32DeltaUs,
  validateKsw1Stream,
  type Ksw1EncodeInput,
} from "./ksw1-protocol.ts";

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function sampleSwing(sampleCount = 3320, pdmCount = 2000): Ksw1EncodeInput {
  const samples = new Int16Array(sampleCount * 6);
  for (let i = 0; i < samples.length; i++) samples[i] = ((i * 7919) % 65536) - 32768;
  const pdm = new Uint16Array(pdmCount);
  for (let i = 0; i < pdm.length; i++) pdm[i] = (i * 31) & 0xffff;
  return {
    swingId: 42,
    fwVersion: "0.3.1",
    odrHz: 1660,
    accelFsG: 16,
    gyroFsDps: 2000,
    preTriggerSamples: 1660,
    startUs: 4_294_000_000, // close to the u32 wrap on purpose
    triggerUs: (4_294_000_000 + 1_000_000) >>> 0,
    tempC: 23.47,
    batteryMv: 3912,
    mountSlotId: 7,
    flags: 0b0001_0011, // GYRO_SAT_ANY + ACCEL_SAT_BEFORE_TRIGGER + ball_strike
    phoneUnixMsRef: 1_764_590_000_123,
    sensorUsAtRef: 4_293_500_000,
    samples,
    pdm,
  };
}

test("CRC check values (CCITT-FALSE 0x29B1, CRC-8/0x07 0xF4)", () => {
  assert.equal(crc16Ccitt(ascii("123456789")), 0x29b1);
  assert.equal(crc8(ascii("123456789")), 0xf4);
  assert.equal(crc16Ccitt(new Uint8Array(0)), 0xffff);
});

test("CTRL commands are little-endian with the spec opcodes", () => {
  assert.deepEqual([...encodeRequest(0x1234, 0x0005)], [0x02, 0x34, 0x12, 0x05, 0x00]);
  assert.deepEqual([...encodeAck(513)], [0x03, 0x01, 0x02]);
  const st = encodeSetTime(1_764_590_000_123);
  assert.equal(st.length, 9);
  assert.equal(st[0], 0x01);
  assert.equal(new DataView(st.buffer).getBigUint64(1, true), 1_764_590_000_123n);
});

test("INDEX round-trip and truncation detection", () => {
  const entries = [
    { swingId: 1, startUs: 1000, flags: 0x10 },
    { swingId: 65535, startUs: 0xffffffff, flags: 0x21 },
  ];
  const enc = encodeIndex(entries);
  assert.equal(enc.length, 15);
  const parsed = parseIndex(Array.from(enc));
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.value, entries);
  assert.equal(parseIndex(enc.slice(0, 10)).ok, false);
});

test("DATA chunk: CRC over the 7-byte prefix + payload, corruption rejected", () => {
  const payload = Uint8Array.from({ length: DATA_MAX_PAYLOAD }, (_, i) => i & 0xff);
  const enc = encodeDataChunk({ swingId: 9, chunkIndex: 3, chunkCount: 10, payload });
  assert.equal(enc.length, 7 + DATA_MAX_PAYLOAD + 2); // 241 ≤ MTU 247 − 3
  const ok = parseDataChunk(enc);
  assert.ok(ok.ok);
  assert.equal(ok.value.chunkIndex, 3);
  assert.deepEqual(ok.value.payload, payload);
  const bad = enc.slice();
  bad[100] ^= 0x01;
  const res = parseDataChunk(bad);
  assert.equal(res.ok, false);
  assert.match(res.ok ? "" : res.error, /CRC/);
  // index ≥ count is rejected even with a valid CRC
  assert.equal(parseDataChunk(encodeDataChunk({ swingId: 9, chunkIndex: 10, chunkCount: 10, payload })).ok, false);
});

test("KSW1 header round-trip (packed layout of spec 01 §4.1)", () => {
  const input = sampleSwing(10, 4);
  const stream = encodeKsw1(input);
  assert.equal(stream.length, 64 + 10 * 12 + 4 * 2);
  const h = parseKsw1Header(stream);
  assert.ok(h.ok);
  assert.equal(h.value.swingId, 42);
  assert.equal(h.value.fwVersion, "0.3.1");
  assert.equal(h.value.odrHz, 1660);
  assert.equal(h.value.accelFsG, 16);
  assert.equal(h.value.gyroFsDps, 2000);
  assert.equal(h.value.sampleCount, 10);
  assert.equal(h.value.pdmCount, 4);
  assert.equal(h.value.tempC, 23.47);
  assert.equal(h.value.batteryMv, 3912);
  assert.equal(h.value.mountSlotId, 7);
  assert.equal(h.value.gyroSatAny, true);
  assert.equal(h.value.accelSatBeforeTrigger, true);
  assert.equal(h.value.pdmPeak, false);
  assert.equal(h.value.classification, "ball_strike");
  assert.equal(h.value.phoneUnixMsRef, 1_764_590_000_123);
  assert.equal(expectedStreamLength(h.value), stream.length);
  const raw = readRawSamples(stream, h.value);
  assert.deepEqual(Array.from(raw), Array.from(input.samples));
});

test("KSW1 validation rejects bad magic, bad version and wrong length", () => {
  const stream = encodeKsw1(sampleSwing(5, 0));
  assert.ok(validateKsw1Stream(stream).ok);
  assert.equal(validateKsw1Stream(stream.slice(0, stream.length - 1)).ok, false);
  const badMagic = stream.slice();
  badMagic[0] = 0x58;
  assert.equal(parseKsw1Header(badMagic).ok, false);
  const badVersion = stream.slice();
  badVersion[4] = 2;
  assert.equal(parseKsw1Header(badVersion).ok, false);
});

test("a full 1.66 kHz swing is reassembled from shuffled, duplicated and corrupted chunks", () => {
  const stream = encodeKsw1(sampleSwing());
  const chunks = splitIntoChunks(42, stream);
  assert.equal(chunks.length, Math.ceil(stream.length / DATA_MAX_PAYLOAD));
  const asm = new SwingAssembler(42);
  assert.equal(asm.firstMissing(), 0);

  // First pass: link drops after chunk 57, chunk 20 arrives corrupted.
  for (let i = 0; i <= 57; i++) {
    const c = chunks[i].slice();
    if (i === 20) c[30] ^= 0xff;
    asm.addRaw(c);
  }
  assert.equal(asm.crcErrors, 1);
  assert.equal(asm.isComplete, false);
  assert.equal(asm.firstMissing(), 20); // resume = REQUEST(42, 20)

  // Resume from chunk 20: the sensor resends 20..end (duplicates are ignored), out of order.
  const resend = chunks.slice(20).reverse();
  let dups = 0;
  for (const c of resend) if (asm.addRaw(c) === "duplicate") dups += 1;
  assert.equal(dups, 57 - 20);
  assert.ok(asm.isComplete);
  assert.equal(asm.firstMissing(), null);
  const out = asm.assemble();
  assert.deepEqual(out, stream);
  assert.ok(validateKsw1Stream(out).ok);
});

test("assembler refuses chunks of another swing or another chunk_count", () => {
  const asm = new SwingAssembler(1);
  const p = new Uint8Array(4);
  assert.equal(asm.add({ swingId: 2, chunkIndex: 0, chunkCount: 2, payload: p }), "wrong_swing");
  assert.equal(asm.add({ swingId: 1, chunkIndex: 0, chunkCount: 2, payload: p }), "added");
  assert.equal(asm.add({ swingId: 1, chunkIndex: 1, chunkCount: 3, payload: p }), "count_mismatch");
});

test("clock conversion survives the u32 µs wrap", () => {
  const h = parseKsw1Header(encodeKsw1(sampleSwing(2, 0)));
  assert.ok(h.ok);
  // trigger (wrapped) − ref = (4_295_000_000 mod 2^32) − 4_293_500_000 = 1.5 s
  assert.equal(u32DeltaUs(h.value.triggerUs, h.value.sensorUsAtRef), 1_500_000);
  assert.equal(sensorUsToPhoneMs(h.value, h.value.triggerUs), 1_764_590_000_123 + 1500);
  assert.equal(phoneToImuOffsetUs(h.value), 1_764_590_000_123_000 - 4_293_500_000);
  assert.equal(sensorUsToPhoneMs({ phoneUnixMsRef: 0, sensorUsAtRef: 0 }, 5), null);
});

test("LIVE frame parse with CRC-8", () => {
  const f = new Uint8Array(24);
  const dv = new DataView(f.buffer);
  dv.setUint32(0, 123456, true);
  dv.setInt16(4, -2048, true);
  dv.setUint16(18, 3870, true);
  f[20] = 3;
  f[21] = 2;
  f[22] = 0x48;
  f[23] = crc8(f, 0, 23);
  const p = parseLiveFrame(f);
  assert.ok(p.ok);
  assert.equal(p.value.accel[0], -2048);
  assert.equal(p.value.batteryMv, 3870);
  assert.equal(p.value.mountSlotId, 3);
  f[5] ^= 1;
  assert.equal(parseLiveFrame(f).ok, false);
});

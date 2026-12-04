import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTIVATE_WAIT_MS,
  DFU_PACKET_MAX_SIZE,
  base64ToBytes,
  buildDfuPlan,
  bytesToBase64,
  classifyUsbSensor,
  compareFirmwareVersions,
  decideUpdate,
  eraseWaitMs,
  hciPacket,
  nordicCrc16,
  parseAckNumber,
  parseStatusFirmware,
  readAckFrame,
  runDfu,
  slipUnescape,
  type SerialPort,
} from "./usb-dfu.ts";
import { BUNDLED_FIRMWARE } from "../data/geotrick-firmware.ts";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

// Golden vectors produced by adafruit-nrfutil 0.5 (nordicsemi.dfu.dfu_transport_serial.HciPacket).
test("HCI packets are byte-identical to adafruit-nrfutil", () => {
  assert.equal(hex(hciPacket(1, Uint8Array.from([...u32(3), ...u32(4), ...u32(0), ...u32(0), ...u32(141660)]))),
    "c0d14e01e0030000000400000000000000000000005c29020057ebc0");
  const dat = Uint8Array.from([0x52, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 1, 0, 0x23, 1, 0x5d, 6]);
  assert.equal(hex(hciPacket(2, Uint8Array.from([...u32(1), ...dat, 0, 0]))),
    "c0da4e01d7010000005200ffffffffffff010023015d06000083f4c0");
  assert.equal(hex(hciPacket(3, Uint8Array.from([...u32(4), 0xc0, 0xdb, 1, 2, 3, 0xc0]))),
    "c0e3ae006f04000000dbdcdbdd010203dbdc71e0c0");
  assert.equal(hex(hciPacket(4, Uint8Array.from(u32(5)))), "c0ec4e00c605000000acfdc0");
  assert.equal(nordicCrc16(Uint8Array.from({ length: 256 }, (_, i) => i)), 0x3fbd);
});

test("DFU plan: start, init, 512-byte blocks, stop, with nrfutil waits and rolling sequence numbers", () => {
  const fw = Uint8Array.from({ length: 1300 }, (_, i) => i & 0xff);
  const plan = buildDfuPlan(fw, Uint8Array.from([1, 2]));
  assert.deepEqual(plan.map((s) => s.kind), ["start", "init", "data", "data", "data", "stop"]);
  assert.equal(plan[0].waitAfterMs, eraseWaitMs(1300));
  assert.equal(eraseWaitMs(1300), 500);
  assert.ok(Math.abs(eraseWaitMs(141660) - 35 * 89.7) < 1e-9);
  assert.ok(Math.abs(plan[2].waitAfterMs - 102.4) < 1e-9); // block 0: page write wait
  assert.equal(plan[3].waitAfterMs, 0);
  assert.ok(Math.abs(plan[4].waitAfterMs - 102.4) < 1e-9); // last block: last page write
  assert.equal(plan[5].waitAfterMs, ACTIVATE_WAIT_MS);
  assert.deepEqual(plan.map((s) => s.bytesDone), [0, 0, 512, 1024, 1300, 1300]);
  // sequence number = low 3 bits of the first header byte, 1..7 then wraps to 0
  assert.deepEqual(plan.map((s) => slipUnescape(s.packet)[1] & 0x07), [1, 2, 3, 4, 5, 6]);
  const big = buildDfuPlan(new Uint8Array(DFU_PACKET_MAX_SIZE * 10), new Uint8Array(0));
  assert.equal(slipUnescape(big[7].packet)[1] & 0x07, 0);
});

/** Fake Adafruit bootloader: checks every frame's CRC, acks it, records the firmware it receives. */
function fakeBootloader(opts: { silentAfter?: number } = {}) {
  const pending: number[] = [];
  const received: number[] = [];
  let frames = 0;
  let appSize = -1;
  const port: SerialPort = {
    async write(data) {
      const raw = slipUnescape(data);
      const body = raw.subarray(1, raw.length - 1);
      const len = body.length - 6;
      const crc = body[4 + len] | (body[5 + len] << 8);
      assert.equal(nordicCrc16(body.subarray(0, 4 + len)), crc, "bad CRC");
      const payload = body.subarray(4, 4 + len);
      const type = payload[0];
      if (type === 3) appSize = payload[16] | (payload[17] << 8) | (payload[18] << 16) | (payload[19] << 24);
      if (type === 4) received.push(...payload.subarray(4));
      frames++;
      if (opts.silentAfter != null && frames > opts.silentAfter) return;
      const seq = body[0] & 0x07;
      pending.push(...hciPacket((seq + 0) % 8, new Uint8Array(0)).slice(0, 2), 0x00, 0x00, 0xc0);
      pending[pending.length - 4] = ((seq + 1) % 8) << 3; // ack number field
    },
    async read(max) {
      return Uint8Array.from(pending.splice(0, max));
    },
  };
  return { port, received, get appSize() { return appSize; } };
}

test("runDfu sends the whole firmware to a fake bootloader, with progress", async () => {
  const fw = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) & 0xff);
  const dev = fakeBootloader();
  const phases: string[] = [];
  const waits: number[] = [];
  await runDfu(dev.port, fw, Uint8Array.from([0x52, 0]), {
    sleep: async (ms) => void waits.push(ms),
    onProgress: (p) => phases.push(`${p.phase}:${p.bytesDone}`),
  });
  assert.equal(dev.appSize, 5000);
  assert.deepEqual(Uint8Array.from(dev.received), fw);
  assert.equal(phases[0], "erase:0");
  assert.equal(phases.at(-2), "activate:5000");
  assert.equal(phases.at(-1), "done:5000");
  assert.ok(waits.includes(eraseWaitMs(5000)));
});

test("runDfu fails clearly when the sensor stops answering, and cancels only before erasing", async () => {
  const dev = fakeBootloader({ silentAfter: 3 });
  await assert.rejects(
    runDfu(dev.port, new Uint8Array(3000), new Uint8Array(2), { sleep: async () => {}, ackTimeoutMs: 30 }),
    /ne répond pas/,
  );
  const dev2 = fakeBootloader();
  await assert.rejects(runDfu(dev2.port, new Uint8Array(10), new Uint8Array(2), { isCancelled: () => true }), /annulée/);
  assert.equal(dev2.appSize, -1, "nothing erased");
});

test("readAckFrame skips noise and parses the ack number", async () => {
  const bytes = [0x41, 0x42, ...hciPacket(5, new Uint8Array(0))];
  const port: SerialPort = { write: async () => {}, read: async (max) => Uint8Array.from(bytes.splice(0, Math.min(max, 3))) };
  const frame = await readAckFrame(port, 500);
  assert.equal(frame[0], 0xc0);
  assert.equal(parseAckNumber(frame), 6);
});

test("USB identification, STATUS parsing and update decision", () => {
  assert.equal(classifyUsbSensor({ vendorId: 0x2886, productId: 0x8045 }), "application");
  assert.equal(classifyUsbSensor({ vendorId: 0x2886, productId: 0x0045 }), "bootloader");
  assert.equal(classifyUsbSensor({ vendorId: 0x1234, productId: 0x0045 }), "other");
  assert.equal(parseStatusFirmware("noise\nSTATUS fw=gtb-0.2 armed=1 acq=IDLE\nOK STATUS\n"), "gtb-0.2");
  assert.equal(parseStatusFirmware("ERR unknown"), null);
  assert.ok(compareFirmwareVersions("gtb-0.1", "gtb-0.2") < 0);
  assert.ok(compareFirmwareVersions("gtb-0.10", "gtb-0.9") > 0);
  assert.equal(compareFirmwareVersions("gtb-0.2", "gtb-0.2"), 0);
  assert.ok(compareFirmwareVersions("0.2.0-dfu", "gtb-0.2") < 0, "other firmware family -> replace");
  assert.equal(decideUpdate("bootloader", null, "gtb-0.2").action, "repair");
  assert.equal(decideUpdate("application", null, "gtb-0.2").action, "update");
  assert.equal(decideUpdate("application", "gtb-0.1", "gtb-0.2").action, "update");
  assert.equal(decideUpdate("application", "gtb-0.2", "gtb-0.2").action, "up_to_date");
});

test("bundled firmware matches its manifest CRC16 and the bench firmware version", async () => {
  const bin = base64ToBytes(BUNDLED_FIRMWARE.binBase64);
  assert.equal(bin.length, BUNDLED_FIRMWARE.binSize);
  assert.equal(nordicCrc16(bin), BUNDLED_FIRMWARE.binCrc16);
  assert.equal(bytesToBase64(bin), BUNDLED_FIRMWARE.binBase64);
  const fs = await import("node:fs");
  const header = fs.readFileSync(new URL("../../../../hardware/firmware/geotrick_bench/ksw1_format.h", import.meta.url), "utf-8");
  assert.ok(header.includes(`"${BUNDLED_FIRMWARE.version}"`), "re-run tools/firmware/bundle_mobile_firmware.py");
});

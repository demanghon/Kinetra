import assert from "node:assert/strict";
import test from "node:test";
import { ACCEL_G_PER_LSB, GYRO_DPS_PER_LSB, assessSensorHealth, countLostFrames, externallyPowered, trimHealthWindow, type TimedLiveFrame } from "./sensor-health.ts";

const G = Math.round(1 / ACCEL_G_PER_LSB); // ≈ 2049 counts = 1 g

function frames(opts: { n?: number; hz?: number; az?: number; gyroDps?: number; jitter?: number; pdm?: number; flags?: number; powerState?: number; t0?: number } = {}): TimedLiveFrame[] {
  const { n = 150, hz = 50, az = G, gyroDps = 0.5, jitter = 0, pdm = 120, flags = 0, powerState = 5, t0 = 0 } = opts;
  return Array.from({ length: n }, (_, i) => ({
    atMs: t0 + (i * 1000) / hz,
    frame: {
      seqTimestampUs: Math.round((i * 1_000_000) / hz),
      accel: [3, -2, az + (i % 2 ? jitter : -jitter)] as [number, number, number],
      gyro: [Math.round(gyroDps / GYRO_DPS_PER_LSB), 0, 0] as [number, number, number],
      pdmRms: pdm,
      batteryMv: 4180,
      mountSlotId: 0,
      powerState,
      statusFlags: flags,
    },
  }));
}

const level = (h: ReturnType<typeof assessSensorHealth>, key: string) => h.checks.find((c) => c.key === key)!.level;

test("healthy sensor lying flat on a USB charger: everything ok", () => {
  const f = frames();
  const h = assessSensorHealth(f, f.at(-1)!.atMs);
  assert.equal(h.overall, "ok", JSON.stringify(h.checks));
  assert.ok(h.still);
  assert.match(h.checks.find((c) => c.key === "accel")!.value, /1\.00\d g/);
  assert.match(h.checks.find((c) => c.key === "power")!.value, /USB/);
});

test("too few frames -> pending; slow link -> warn / bad", () => {
  const few = frames({ n: 10 });
  assert.equal(assessSensorHealth(few, few.at(-1)!.atMs).overall, "pending");
  const some = frames().filter((_, i) => i % 10 !== 5); // 10 % lost
  assert.equal(level(assessSensorHealth(some, some.at(-1)!.atMs), "link"), "warn");
  const verySlow = frames({ hz: 12, n: 36 });
  assert.equal(level(assessSensorHealth(verySlow, verySlow.at(-1)!.atMs), "link"), "bad");
});

test("dead IMU (zeros), gravity off, gyro bias, saturation at rest are flagged", () => {
  const dead = frames({ az: 0 });
  assert.equal(level(assessSensorHealth(dead, dead.at(-1)!.atMs), "accel"), "bad");
  const off = frames({ az: Math.round(1.2 * G) });
  assert.equal(level(assessSensorHealth(off, off.at(-1)!.atMs), "accel"), "bad");
  const bias = frames({ gyroDps: 3.5 });
  assert.equal(level(assessSensorHealth(bias, bias.at(-1)!.atMs), "gyro"), "warn");
  const sat = frames({ flags: 0x40 });
  const h = assessSensorHealth(sat, sat.at(-1)!.atMs);
  assert.equal(level(h, "saturation"), "bad");
  assert.equal(h.overall, "bad");
});

test("moving sensor: accel / gyro wait for stillness; silent mic warns; window trims old frames", () => {
  const moving = frames({ jitter: 400, gyroDps: 40 });
  const h = assessSensorHealth(moving, moving.at(-1)!.atMs);
  assert.equal(h.still, false);
  assert.equal(level(h, "accel"), "pending");
  assert.equal(level(h, "gyro"), "pending");
  const mute = frames({ pdm: 0 });
  assert.equal(level(assessSensorHealth(mute, mute.at(-1)!.atMs), "mic"), "warn");
  const old = frames({ n: 400 });
  assert.ok(trimHealthWindow(old, old.at(-1)!.atMs).length <= 151);
});

test("radio losses are counted from sensor timestamps, not from the arrival rate", () => {
  const all = frames();
  const half = all.filter((_, i) => i % 2 === 0); // phone got one frame out of two
  assert.equal(countLostFrames(half), 74);
  const h = assessSensorHealth(half, half.at(-1)!.atMs);
  assert.equal(level(h, "link"), "bad");
  assert.match(h.checks.find((c) => c.key === "link")!.value, /50 % perdues/);
  const ok = assessSensorHealth(all, all.at(-1)!.atMs);
  assert.match(ok.checks.find((c) => c.key === "link")!.value, /0 % perdues/);
  // u32 wrap of the sensor clock is not a loss
  const wrap = frames({ n: 3 }).map((f, i) => ({ ...f, frame: { ...f.frame, seqTimestampUs: (0xffffffff - 20000 + i * 20000) >>> 0 } }));
  assert.equal(countLostFrames(wrap), 0);
});

test("armed sensor on a wall charger without LiPo (power_state 3, 0.93 V) counts as USB-powered", () => {
  const f = frames({ powerState: 3 }).map((x) => ({ ...x, frame: { ...x.frame, batteryMv: 930 } }));
  const h = assessSensorHealth(f, f.at(-1)!.atMs);
  assert.match(h.checks.find((c) => c.key === "power")!.value, /USB/);
  assert.equal(externallyPowered({ powerState: 3, batteryMv: 3900 }), false); // real battery
  assert.equal(externallyPowered({ powerState: 5, batteryMv: 3900 }), true);
});

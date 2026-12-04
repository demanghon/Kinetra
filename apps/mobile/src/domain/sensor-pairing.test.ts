import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_REGISTRY,
  displayName,
  pairingCandidate,
  parseGeoTrickAdvert,
  parseStatusPairing,
  aggregateSensorIcon,
  sensorState,
  reconnectAction,
  usbOwnership,
  withPaired,
  withUpdated,
  withoutSensor,
  type PairedSensor,
  type SeenSensor,
} from "./sensor-pairing.ts";

const gt = (id = "D4:12:34:56:78:9A"): PairedSensor => ({ kind: "geotrick", id, name: "Kinetra GT Bench", pairedAt: 1 });
const seen = (id: string, rssi: number, paired: boolean | null): SeenSensor => ({ id, name: "Kinetra GT Bench", rssi, paired });

test("advertising flag: 'K' 'N' flags, bit 0 = paired", () => {
  assert.deepEqual(parseGeoTrickAdvert([0x4b, 0x4e, 0x00]), { paired: false });
  assert.deepEqual(parseGeoTrickAdvert([0x4b, 0x4e, 0x01]), { paired: true });
  assert.equal(parseGeoTrickAdvert([0x4c, 0x00, 0x01]), null);
  assert.equal(parseGeoTrickAdvert(undefined), null);
});

test("prompt only for a free sensor, nothing paired, not ignored, strongest first", () => {
  const s = [seen("A", -80, false), seen("B", -55, true), seen("C", -60, null)];
  assert.equal(pairingCandidate(EMPTY_REGISTRY, false, s)?.id, "C"); // B is taken, C (old firmware) is stronger than A
  assert.equal(pairingCandidate(EMPTY_REGISTRY, true, s), null); // "Ignorer" for this session
  assert.equal(pairingCandidate({ ...EMPTY_REGISTRY, prompt: "never" }, false, s), null);
  assert.equal(pairingCandidate(withPaired(EMPTY_REGISTRY, gt()), false, s), null);
  assert.equal(pairingCandidate(EMPTY_REGISTRY, false, [seen("B", -50, true)]), null);
});

test("registry: one sensor per kind, rename, forget", () => {
  let r = withPaired(EMPTY_REGISTRY, gt("A"));
  r = withPaired(r, gt("B"));
  assert.deepEqual(r.sensors.map((s) => s.id), ["B"]);
  r = withUpdated(r, "B", { customName: "GeoTrick de Julien" });
  assert.equal(displayName(r.sensors[0]), "GeoTrick de Julien");
  assert.equal(displayName({ ...r.sensors[0], customName: "  " }), "Kinetra GT Bench");
  assert.equal(withoutSensor(r, "B").sensors.length, 0);
});

test("icon: one state per configured sensor, the most important wins, nothing configured = none", () => {
  const base = { connected: true, connecting: false, paused: false, rssi: -53, batteryPct: 80, usbPowered: false, problem: false };
  assert.equal(sensorState(base), "connected");
  assert.equal(sensorState({ ...base, rssi: -90 }), "weak");
  assert.equal(sensorState({ ...base, batteryPct: 10 }), "lowbat");
  assert.equal(sensorState({ ...base, batteryPct: 0, usbPowered: true }), "connected"); // on USB, no LiPo
  assert.equal(sensorState({ ...base, problem: true, batteryPct: 10 }), "alert");
  assert.equal(sensorState({ ...base, connected: false }), "absent");
  assert.equal(sensorState({ ...base, connected: false, connecting: true }), "connecting");
  assert.equal(sensorState({ ...base, connected: false, paused: true, connecting: true }), "paused");
  assert.equal(sensorState({ ...base, connected: false, refused: true }), "alert");
  assert.equal(sensorState({ ...base, connected: false, refused: true, paused: true }), "paused");
  assert.equal(sensorState({ ...base, connected: false, asleep: true }), "asleep");
  assert.equal(sensorState({ ...base, connected: false, lost: true }), "lost");
  assert.equal(sensorState({ ...base, connected: false, asleep: true, connecting: true }), "connecting");
  assert.equal(aggregateSensorIcon(["asleep", "lost"]).kind, "lost");
  assert.equal(aggregateSensorIcon(["absent", "asleep"]).kind, "asleep");
  assert.equal(reconnectAction(false), "freed");
  assert.equal(reconnectAction(true), "connect");
  assert.equal(reconnectAction(null), "connect");
  assert.equal(aggregateSensorIcon([]).kind, "none");
  assert.equal(aggregateSensorIcon(["absent", "connected"]).kind, "connected");
  assert.equal(aggregateSensorIcon(["connected", "weak"]).kind, "weak");
  assert.equal(aggregateSensorIcon(["paused", "absent"]).kind, "paused");
  assert.equal(aggregateSensorIcon(["alert", "connected"]).kind, "alert");
});

test("USB STATUS pairing fields and ownership", () => {
  const st = parseStatusPairing("STATUS fw=gtb-0.3 ble_addr=d4:12:34:56:78:9a paired=1 armed=1");
  assert.deepEqual(st, { addr: "D4:12:34:56:78:9A", paired: true });
  assert.equal(parseStatusPairing("STATUS fw=gtb-0.2 armed=1"), null);
  assert.equal(usbOwnership(withPaired(EMPTY_REGISTRY, gt()), st!), "mine");
  assert.equal(usbOwnership(EMPTY_REGISTRY, st!), "foreign");
  assert.equal(usbOwnership(EMPTY_REGISTRY, { ...st!, paired: false }), "free");
});

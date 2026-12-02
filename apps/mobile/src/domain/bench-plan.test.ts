import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BENCH_PLAN,
  SERIES_SCRIPT,
  batteryPercent,
  clubsForSlot,
  needsCalibration,
  outingPlan,
  sensorGate,
  streamMinutesLeft,
} from "./bench-plan.ts";
import type { BagClubItem } from "./club-catalog.ts";

const club = (code: string, category: BagClubItem["category"], inBag = true) => ({ code, category, inBag }) as BagClubItem;

describe("bench plan (REQ-SIM-009)", () => {
  it("has two outings of 8 Series with unique ids", () => {
    assert.equal(outingPlan(1).length, 8);
    assert.equal(outingPlan(2).length, 8);
    assert.equal(new Set(BENCH_PLAN.map((s) => s.id)).size, 16);
  });

  it("uses the fixed script C C V C C V C C V C", () => {
    assert.equal(SERIES_SCRIPT.map((k) => (k === "ball_strike" ? "C" : "V")).join(""), "CCVCCVCCVC");
  });

  it("outing 2 compares front camera (driver, 7-iron) and rear 120/240 on the 7-iron only", () => {
    const o2 = outingPlan(2);
    assert.deepEqual([...new Set(o2.filter((s) => s.camera === "front").map((s) => s.club))], ["driver", "iron7"]);
    assert.ok(o2.filter((s) => s.fps === 120 || s.fps === 240).every((s) => s.club === "iron7" && s.camera === "rear"));
  });
});

describe("calibration inheritance (REQ-SYNC-016)", () => {
  it("asks only when view or camera changes", () => {
    assert.equal(needsCalibration({ view: "dtl", camera: "rear" }, null), true);
    assert.equal(needsCalibration({ view: "dtl", camera: "rear" }, { view: "dtl", camera: "rear" }), false);
    assert.equal(needsCalibration({ view: "face_on", camera: "rear" }, { view: "dtl", camera: "rear" }), true);
    assert.equal(needsCalibration({ view: "dtl", camera: "front" }, { view: "dtl", camera: "rear" }), true);
  });
});

describe("club slots", () => {
  it("picks the 7-iron first and wedges by category or code", () => {
    const bag = [club("6i", "iron"), club("7i", "iron"), club("PW", "iron"), club("GW", "wedge"), club("D", "driver"), club("3W", "wood", false)];
    assert.equal(clubsForSlot("iron7", bag)[0].code, "7i");
    assert.deepEqual(clubsForSlot("wedge", bag).map((c) => c.code), ["GW", "PW"]);
    assert.equal(clubsForSlot("wood", bag).length, 0);
  });
});

describe("sensor gate (REQ-SIM-010)", () => {
  it("maps LiPo voltage to a percentage", () => {
    assert.equal(batteryPercent(4200), 100);
    assert.equal(batteryPercent(3300), 0);
    assert.equal(batteryPercent(null), null);
    const mid = batteryPercent(3850)!;
    assert.ok(mid > 45 && mid < 62);
  });

  it("estimates stream minutes from the 85 mAh capacity", () => {
    assert.equal(streamMinutesLeft(100, 20), 255);
    assert.equal(streamMinutesLeft(null), null);
  });

  it("blocks without sensor, with unknown or low battery", () => {
    assert.deepEqual(sensorGate(false, 4100), { ok: false, reason: "not_connected", minutesLeft: null });
    assert.equal(sensorGate(true, null).ok, false);
    const low = sensorGate(true, 3450);
    assert.equal(low.ok, false);
    assert.equal(low.ok === false && low.reason, "battery_low");
    assert.deepEqual(sensorGate(true, 4000), { ok: true });
  });
});

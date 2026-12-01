import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDefaultBagClubs,
  withoutUntouchedDemoClubs,
  clampHeightCm,
  computeClubAverageMetrics,
  formatLoftDeg,
  getNextAvailableSlotId,
  CATALOG_BRANDS,
  clubNameForCode,
  searchCatalog,
  OFFLINE_CLUB_CATALOG,
  standardLengthLie,
} from "./club-catalog.ts";
import { INITIAL_SHOT_TELEMETRY } from "../data/telemetryPresets.ts";
import type { MobileShot } from "./metric-catalog.ts";

function makeShot(partial: Partial<MobileShot>): MobileShot {
  return {
    ...INITIAL_SHOT_TELEMETRY[0],
    cameraAngle: "dtl",
    cameraPlacement: "rear",
    favorite: false,
    isDrySwing: false,
    telemetryMode: "simulator_verified",
    earlyExtensionCm: 1.9,
    pelvicShiftCm: 5.5,
    hipToLeadWallCm: 0.2,
    spineP1Deg: 38,
    spineP7Deg: 36,
    headStabilityCm: 1.4,
    shaftLeanDeg: -3,
    lagAngleDeg: 94,
    leadArmExtP8Deg: 168,
    feelNote: "",
    ...partial,
  };
}

test("default bag initializes 11 clean clubs within 14-club USGA limit", () => {
  const bag = buildDefaultBagClubs();
  assert.equal(bag.length, 11);
  assert.ok(bag.every((c) => c.slotId >= 1 && c.slotId <= 14));
  assert.equal(getNextAvailableSlotId(bag), 3);
});

test("clampHeightCm constrains golfer height safely between 130 and 220 cm", () => {
  assert.equal(clampHeightCm(178.4), 178);
  assert.equal(clampHeightCm(90), 130);
  assert.equal(clampHeightCm(250), 220);
  assert.equal(clampHeightCm(Number.NaN), 178);
});

test("formatLoftDeg renders clean integer or 1-decimal loft labels", () => {
  assert.equal(formatLoftDeg(34), "34°");
  assert.equal(formatLoftDeg(10.5), "10.5°");
  assert.equal(formatLoftDeg(3.5), "3.5°");
});

test("computeClubAverageMetrics aggregates real shots and ignores dry swings & zero video-only carry", () => {
  const shots: MobileShot[] = [
    makeShot({ id: "s1", clubSlotId: 7, clubId: "c7", carryDistanceM: 120, tourNormalizedCarryM: 126, clubSpeedMph: 77.0, tempoRatio: 3.4, lateralDispersionM: -4.0 }),
    makeShot({ id: "s2", clubSlotId: 7, clubId: "c7", carryDistanceM: 122, tourNormalizedCarryM: 128, clubSpeedMph: 78.0, tempoRatio: 3.2, lateralDispersionM: 6.0 }),
    makeShot({ id: "dry", clubSlotId: 7, clubId: "c7", isDrySwing: true, carryDistanceM: 200, tourNormalizedCarryM: 200 }),
    makeShot({ id: "vid", clubSlotId: 6, clubId: "c6", telemetryMode: "video_only", carryDistanceM: 0, tourNormalizedCarryM: 0, clubSpeedMph: 0, tempoRatio: 2.9 }),
  ];

  const fer7 = computeClubAverageMetrics({ slotId: 7, clubId: "c7" }, shots);
  assert.equal(fer7.shotCount, 2);
  assert.equal(fer7.avgCarryM, 127);
  assert.equal(fer7.avgClubSpeedMph, 77.5);
  assert.equal(fer7.avgTempoRatio, 3.3);
  assert.equal(fer7.dispersionM, 5);

  const fer6 = computeClubAverageMetrics({ slotId: 6, clubId: "c6" }, shots);
  assert.equal(fer6.shotCount, 1);
  assert.equal(fer6.avgCarryM, null);
  assert.equal(fer6.avgTempoRatio, 2.9);

  const driver = computeClubAverageMetrics({ slotId: 1, clubId: "c1" }, shots);
  assert.equal(driver.shotCount, 0);
  assert.equal(driver.avgCarryM, null);

  // A new club reusing slot 7 never inherits the previous club's shots (bug seen 2026-12-01:
  // a gap wedge showed the old 7-iron's 147 m). Shots without identity are never attributed.
  assert.equal(computeClubAverageMetrics({ slotId: 7, clubId: "gw" }, shots).shotCount, 0);
  assert.equal(computeClubAverageMetrics({ slotId: 7 }, [makeShot({ id: "old", clubSlotId: 7, carryDistanceM: 150 })]).shotCount, 0);
});

test("embedded catalog covers the major brands with complete, plausible specs", () => {
  const brands = new Set(OFFLINE_CLUB_CATALOG.map((p) => p.brand));
  for (const b of ["Titleist", "TaylorMade", "Callaway", "Ping", "Mizuno", "Cobra", "Srixon", "Cleveland", "Scotty Cameron", "Odyssey"]) {
    assert.ok(brands.has(b), `missing brand ${b}`);
  }
  assert.ok(OFFLINE_CLUB_CATALOG.length >= 300, `only ${OFFLINE_CLUB_CATALOG.length} presets`);
  const ids = new Set<string>();
  for (const p of OFFLINE_CLUB_CATALOG) {
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`);
    ids.add(p.id);
    assert.ok(p.loftDeg >= 2 && p.loftDeg <= 64, `${p.id} loft ${p.loftDeg}`);
    assert.ok(p.lengthIn >= 32 && p.lengthIn <= 46.5, `${p.id} length ${p.lengthIn}`);
    assert.ok(p.lieDeg >= 55 && p.lieDeg <= 72, `${p.id} lie ${p.lieDeg}`);
  }
});

test("iron sets have strictly increasing lofts and decreasing lengths", () => {
  const t100 = OFFLINE_CLUB_CATALOG.filter((p) => p.familyId === "titleist-t100-2023");
  assert.deepEqual(t100.map((p) => p.code), ["3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "AW"]);
  for (let i = 1; i < t100.length; i += 1) {
    assert.ok(t100[i].loftDeg > t100[i - 1].loftDeg);
    assert.ok(t100[i].lengthIn < t100[i - 1].lengthIn);
  }
  const seven = t100.find((p) => p.code === "7i")!;
  assert.equal(seven.loftDeg, 34);
  assert.equal(seven.lengthIn, 37);
  assert.equal(seven.lieDeg, 63);
  assert.equal(seven.name, "Fer 7");
  assert.equal(t100.find((p) => p.code === "PW")!.category, "wedge");
});

test("every verified iron set: lofts strictly increase and lengths never increase down the set", () => {
  const families = new Set(OFFLINE_CLUB_CATALOG.filter((p) => p.category === "iron").map((p) => p.familyId));
  for (const id of families) {
    const set = OFFLINE_CLUB_CATALOG.filter((p) => p.familyId === id);
    for (let i = 1; i < set.length; i += 1) {
      assert.ok(set[i].loftDeg > set[i - 1].loftDeg, `${id}: ${set[i - 1].code} ${set[i - 1].loftDeg}° → ${set[i].code} ${set[i].loftDeg}°`);
      assert.ok(set[i].lengthIn <= set[i - 1].lengthIn, `${id}: ${set[i - 1].code} ${set[i - 1].lengthIn}″ → ${set[i].code} ${set[i].lengthIn}″`);
    }
  }
});

test("clubNameForCode and standardLengthLie follow the standard tables", () => {
  assert.equal(clubNameForCode("3H"), "Hybride 3");
  assert.equal(clubNameForCode("5W"), "Bois 5");
  assert.equal(clubNameForCode("56°"), "Wedge 56°");
  assert.deepEqual(standardLengthLie("driver", "DR", 10.5), { lengthIn: 45.75, lieDeg: 58.5 });
  assert.deepEqual(standardLengthLie("wedge", "58°", 58), { lengthIn: 35, lieDeg: 64 });
});

test("catalog search tolerates typos and covers the Mizuno range", () => {
  assert.ok(searchCatalog("muzino").length > 0);
  assert.ok(searchCatalog("muzino").every((p) => p.brand === "Mizuno"));
  assert.equal(searchCatalog("titlest t100 7")[0]?.familyId, "titleist-t100-2023");
  const jpx = searchCatalog("jpx 923 hot 7", 50);
  assert.ok(jpx.some((p) => p.familyId === "mizuno-jpx923-hot-metal" && p.code === "7i"));
  assert.ok(CATALOG_BRANDS.includes("Mizuno"));
  assert.deepEqual(searchCatalog("   "), []);
});

test("stored bag: untouched demo clubs are dropped, scanned or edited clubs are kept", () => {
  const demo = buildDefaultBagClubs();
  const edited = { ...demo[5], brand: "Mizuno", model: "Pro 245" };
  const kept = withoutUntouchedDemoClubs([...demo.slice(0, 5), edited]);
  assert.deepEqual(kept, [edited]);
  assert.deepEqual(withoutUntouchedDemoClubs([]), []);
});

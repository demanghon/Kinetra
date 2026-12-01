import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildManualShot,
  canonicalParam,
  getParam,
  pairShots,
  parseLaunchMonitorCsv,
  parseLocaleNumber,
  parseScreenOcr,
  parseShotTime,
  toSi,
  type OcrLine,
} from "./reference-import.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.resolve(here, "../../../../fixtures/reference-launch-monitor/synthetic");
const read = (f: string) => fs.readFileSync(path.join(fixtures, f), "utf-8");

test("locale-tolerant numbers", () => {
  assert.equal(parseLocaleNumber("94.3"), 94.3);
  assert.equal(parseLocaleNumber("94,3"), 94.3);
  assert.equal(parseLocaleNumber("-4,2", true), -4.2);
  assert.equal(parseLocaleNumber("1 234,5", true), 1234.5);
  assert.equal(parseLocaleNumber("1,234.5"), 1234.5);
  assert.equal(parseLocaleNumber("1.234,5"), 1234.5);
  assert.equal(parseLocaleNumber("6712"), 6712);
  assert.equal(parseLocaleNumber("2.1 R"), 2.1);
  assert.equal(parseLocaleNumber("L3.4"), -3.4);
  assert.equal(parseLocaleNumber("7 Iron"), null);
  assert.equal(parseLocaleNumber(""), null);
  assert.equal(parseLocaleNumber("-"), null);
});

test("header variants map to canonical parameters", () => {
  assert.equal(canonicalParam("Club Speed [mph]"), "club_speed");
  assert.equal(canonicalParam("Vitesse club (km/h)"), "club_speed");
  assert.equal(canonicalParam("Smash Fac."), "smash_factor");
  assert.equal(canonicalParam("FACE TO PATH"), "face_to_path");
  assert.equal(canonicalParam("Dyn. Loft"), "dynamic_loft");
  assert.equal(canonicalParam("Écart latéral (m)"), "side");
  assert.equal(canonicalParam("Commentaire"), null);
});

test("dates: ISO, European, US with AM/PM", () => {
  assert.equal(parseShotTime("2026-11-28 14:03:22")?.getTime(), new Date(2026, 10, 28, 14, 3, 22).getTime());
  assert.equal(parseShotTime("28/11/2026 14:03:22")?.getTime(), new Date(2026, 10, 28, 14, 3, 22).getTime());
  assert.equal(parseShotTime("11/28/2026 2:03:22 PM")?.getTime(), new Date(2026, 10, 28, 14, 3, 22).getTime());
  assert.equal(parseShotTime("03/04/2026 09:00", true)?.getMonth(), 3); // 3 April
  assert.equal(parseShotTime("03/04/2026 09:00", false)?.getMonth(), 2); // March 4
  assert.equal(parseShotTime("2026-11-28T13:03:22Z")?.toISOString(), "2026-11-28T13:03:22.000Z");
  assert.equal(parseShotTime("not a date"), null);
});

test("SYNTHETIC EN export: comma separator, unit row, every column kept", () => {
  const r = parseLaunchMonitorCsv(read("synthetic-trackman-en-comma-unit-row.csv"));
  assert.equal(r.delimiter, ",");
  assert.equal(r.decimalComma, false);
  assert.equal(r.shots.length, 4);
  assert.equal(r.columns.length, 21);
  const s1 = r.shots[0];
  assert.equal(s1.shotNumber, 1);
  assert.equal(s1.club, "7 Iron");
  assert.equal(s1.shotTime, new Date(2026, 10, 28, 14, 3, 22).toISOString());
  assert.deepEqual(s1.values["Club Speed"], { value: 84.1, unit: "mph" });
  assert.deepEqual(s1.values["Carry"], { value: 158.2, unit: "yd" });
  assert.deepEqual(s1.values["Height"], { value: 82, unit: "ft" });
  assert.deepEqual(s1.values["Smash Factor"], { value: 1.35, unit: "" });
  assert.deepEqual(s1.values["Tag"], { value: "warmup", unit: "" });
  assert.deepEqual(r.shots[2].values["Tag"], { value: "thin, toe", unit: "" }); // quoted comma
  assert.deepEqual(r.shots[1].values["Tag"], { value: null, unit: "" });
  assert.equal(Object.keys(s1.values).length, 21);
  assert.equal(r.warnings.length, 0);
  // SI helper
  const cs = getParam(s1, "club_speed")!;
  assert.ok(Math.abs(toSi(cs.value as number, cs.unit)!.value - 37.596) < 0.01);
});

test("SYNTHETIC FR export: sep= line, semicolon, decimal comma, units in header, normalization line", () => {
  const r = parseLaunchMonitorCsv(read("synthetic-trackman-fr-semicolon-decimal-comma.csv"));
  assert.equal(r.delimiter, ";");
  assert.equal(r.decimalComma, true);
  assert.equal(r.normalized, false);
  assert.equal(r.shots.length, 3);
  const s = r.shots[0];
  assert.deepEqual(s.values["Vitesse club (km/h)"], { value: 135.3, unit: "km/h" });
  assert.deepEqual(s.values["Écart latéral (m)"], { value: -3.7, unit: "m" });
  assert.deepEqual(s.values["Angle d'attaque (°)"], { value: -4.2, unit: "deg" });
  assert.deepEqual(s.values["Commentaire"], { value: "échauffement", unit: "" });
  assert.equal(s.shotTime, new Date(2026, 10, 28, 14, 3, 22).toISOString());
  assert.equal(r.shots[2].shotNumber, 3);
});

test("SYNTHETIC tab export: split Date + Time columns, duplicate column names are not overwritten", () => {
  const r = parseLaunchMonitorCsv(read("synthetic-trackman-tab-units-in-header.tsv"));
  assert.equal(r.delimiter, "\t");
  assert.equal(r.shots.length, 2);
  const s = r.shots[1];
  assert.equal(s.shotTime, new Date(2026, 10, 28, 14, 4, 5).toISOString());
  assert.deepEqual(s.values["Spin Rate [rpm]"], { value: 6540, unit: "rpm" });
  assert.deepEqual(s.values["Spin Rate [rpm] #2"], { value: 6550, unit: "rpm" });
  assert.deepEqual(s.values["Club Speed [m/s]"], { value: 38.1, unit: "m/s" });
});

test("CSV without known columns is reported, not guessed", () => {
  const r = parseLaunchMonitorCsv("a,b,c\n1,2,3\n");
  assert.equal(r.shots.length, 0);
  assert.equal(r.warnings.length, 1);
});

test("manual entry accepts decimal comma and reports invalid fields", () => {
  const { shot, errors } = buildManualShot(
    [
      { param: "club_speed", text: "84,1", unit: "mph" },
      { param: "carry", text: "145", unit: "m" },
      { param: "spin_rate", text: "abc", unit: "rpm" },
      { param: "face_angle", text: "", unit: "deg" },
    ],
    { key: "manual-1", shotNumber: 1, shotTime: null }
  );
  assert.deepEqual(shot.values, { club_speed: { value: 84.1, unit: "mph" }, carry: { value: 145, unit: "m" } });
  assert.equal(errors.length, 1);
});

test("screen OCR: tile layout label above value, inline label, direction suffix", () => {
  const box = (text: string, left: number, top: number, w = 200, h = 30, confidence = 0.9): OcrLine => ({
    text,
    left,
    top,
    right: left + w,
    bottom: top + h,
    confidence,
  });
  const lines: OcrLine[] = [
    box("CLUB SPEED", 40, 100),
    box("84.1 mph", 60, 150, 160, 60),
    box("BALL SPEED", 340, 100),
    box("113,9 mph", 360, 150, 160, 60),
    box("SMASH FAC.", 640, 100),
    box("1.35", 680, 150, 100, 60, 0.6),
    box("CLUB PATH", 40, 300),
    box("1.8 R", 60, 350, 120, 60),
    box("FACE ANG.", 340, 300),
    box("0.3 L", 360, 350, 120, 60),
    box("Carry 158.2 yds", 40, 600, 400, 30),
    box("TRACKMAN", 700, 20),
  ];
  const r = parseScreenOcr(lines);
  const by = Object.fromEntries(r.map((x) => [x.param, x]));
  assert.equal(by.club_speed.value, 84.1);
  assert.equal(by.club_speed.unit, "mph");
  assert.equal(by.ball_speed.value, 113.9);
  assert.equal(by.smash_factor.value, 1.35);
  assert.ok(by.smash_factor.confidence < by.club_speed.confidence); // weaker OCR line
  assert.equal(by.club_path.value, 1.8);
  assert.equal(by.club_path.unit, "deg");
  assert.equal(by.face_angle.value, -0.3);
  assert.equal(by.carry.value, 158.2);
  assert.equal(by.carry.unit, "yd");
  for (const x of r) assert.ok(x.confidence > 0 && x.confidence <= 1);
});

const t0 = new Date(2026, 10, 28, 14, 0, 0).getTime();

test("pairing by time: unknown clock offset, an extra swing and an orphan reference shot", () => {
  // 10 reference shots every ~45 s; the phone clock is 47.3 s ahead of the launch monitor.
  const refTimes = [0, 44, 91, 133, 180, 226, 270, 318, 361, 405].map((s) => t0 + s * 1000);
  const refs = refTimes.map((t, i) => ({ key: `r${i + 1}`, timeMs: t }));
  const offset = 47_300;
  const jitter = [400, -800, 1200, 0, -300, 900, -1100, 200, 600, -500];
  const swings = refTimes
    .map((t, i) => ({ key: `s${i + 1}`, timeMs: t + offset + jitter[i] }))
    .filter((s) => s.key !== "s6"); // the sensor missed shot 6 → orphan reference r6
  swings.splice(3, 0, { key: "sx", timeMs: t0 + 112_000 + offset }); // a swing the launch monitor did not see
  const res = pairShots(refs, swings);
  assert.equal(res.method, "time");
  assert.ok(Math.abs(res.clockOffsetMs! - offset) < 1000);
  assert.deepEqual(res.orphanRefs, ["r6"]);
  assert.deepEqual(res.extraSwings, ["sx"]);
  assert.equal(res.pairs.length, 9);
  for (const p of res.pairs) assert.equal(p.refKey.slice(1), p.swingKey.slice(1));
});

test("pairing falls back to order without timestamps and reports leftovers", () => {
  const refs = [1, 2, 3].map((i) => ({ key: `r${i}`, timeMs: null }));
  const swings = [1, 2, 3, 4].map((i) => ({ key: `s${i}`, timeMs: t0 + i * 1000 }));
  const res = pairShots(refs, swings);
  assert.equal(res.method, "order");
  assert.deepEqual(
    res.pairs.map((p) => [p.refKey, p.swingKey]),
    [
      ["r1", "s1"],
      ["r2", "s2"],
      ["r3", "s3"],
    ]
  );
  assert.deepEqual(res.extraSwings, ["s4"]);
  assert.deepEqual(res.orphanRefs, []);
});

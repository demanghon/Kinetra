import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { analyzePoseTrack, audioImpactS, pyRound, type PoseTrack } from "./swing-analysis.ts";

const dir = new URL("../../../../fixtures/pose-tracks/", import.meta.url);
const slugs = readdirSync(dir)
  .filter((f) => f.endsWith(".track.json"))
  .map((f) => f.replace(".track.json", ""));

/** Deep equality with a numeric tolerance (float summation order differs from numpy). */
function assertClose(actual: unknown, expected: unknown, path: string, eps = 1e-6): void {
  if (typeof expected === "number" && typeof actual === "number") {
    assert.ok(Math.abs(actual - expected) <= eps * Math.max(1, Math.abs(expected)), `${path}: ${actual} != ${expected}`);
    return;
  }
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path}: not an array`);
    assert.equal((actual as unknown[]).length, expected.length, `${path}: length`);
    expected.forEach((v, i) => assertClose((actual as unknown[])[i], v, `${path}[${i}]`, eps));
    return;
  }
  if (expected && typeof expected === "object") {
    for (const [k, v] of Object.entries(expected)) assertClose((actual as Record<string, unknown>)?.[k], v, `${path}.${k}`, eps);
    return;
  }
  assert.equal(actual, expected, path);
}

test("pyRound matches Python round (ties to even on the exact double)", () => {
  assert.equal(pyRound(2.5), 2);
  assert.equal(pyRound(3.5), 4);
  assert.equal(pyRound(-2.5), -2);
  assert.equal(pyRound(12.125, 2), 12.12); // exactly representable tie
  assert.equal(pyRound(2.675, 2), 2.67); // 2.67499999… in binary
  assert.equal(pyRound(0.1 + 0.2, 2), 0.3);
  assert.equal(pyRound(-1.2345, 3), -1.234);
});

test("audio impact: SNR gate and 10 ms bins", () => {
  assert.equal(audioImpactS(null), null);
  assert.equal(audioImpactS([1, 1, 1]), null);
  const flat = Array(50).fill(0.01);
  assert.equal(audioImpactS(flat), null);
  flat[37] = 0.2;
  assert.equal(audioImpactS(flat), 0.37);
});

test("parity fixtures exist", () => {
  assert.ok(slugs.length >= 4, `expected the 4 swing fixtures, got ${slugs.join(", ")}`);
});

for (const slug of slugs) {
  test(`parity with the companion analysis: ${slug}`, () => {
    const track = JSON.parse(readFileSync(new URL(`${slug}.track.json`, dir), "utf8")) as PoseTrack;
    const expected = JSON.parse(readFileSync(new URL(`${slug}.expected.json`, dir), "utf8")) as Record<
      string,
      { context: Record<string, number | string | null>; result: Record<string, unknown> }
    >;
    for (const [name, { context, result }] of Object.entries(expected)) {
      const actual = analyzePoseTrack(track, {
        golferHeightCm: context.golfer_height_cm as number | null,
        handedness: context.handedness as "right" | "left" | null,
        clubLengthIn: context.club_length_in as number | null,
        clubLieDeg: context.club_lie_deg as number | null,
      });
      assertClose(actual, result, `${slug}/${name}`);
      assert.equal(actual.camera_angle, (result.camera_angle_auto as { role: string }).role);
      assert.equal(actual.width, track.width);
    }
  });
}

test("too few pose frames is an error, like the companion", () => {
  const track: PoseTrack = { version: 1, fps: 30, width: 720, height: 1280, total_frames: 10, frames: [], audio_rms_10ms: null };
  assert.throws(() => analyzePoseTrack(track), /Too few pose frames/);
});

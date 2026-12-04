import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ISO_LIMIT,
  autoMode,
  cameraKey,
  modeExplanation,
  modeId,
  choiceId,
  lensRows,
  modeLabel,
  offeredModes,
  resolveChoice,
  resolveMode,
  type VideoMode,
} from "./video-mode.ts";

const m = (fps: number, quality: VideoMode["quality"], highSpeed = false): VideoMode => ({
  fps,
  quality,
  width: quality === "UHD" ? 3840 : quality === "FHD" ? 1920 : 1280,
  height: quality === "UHD" ? 2160 : quality === "FHD" ? 1080 : 720,
  highSpeed,
});
const pixel = [m(30, "UHD"), m(60, "FHD"), m(240, "FHD", true), m(60, "UHD"), m(120, "FHD", true), m(30, "FHD"), m(60, "FHD")];
/** Light whose feasible rate is `fps` (exposure 1/30 s at the matching ISO). */
const lightFor = (fps: number) => ({ exposureNs: 1e9 / 30, iso: (ISO_LIMIT / fps) * 30 });

describe("video mode (ticket 23)", () => {
  it("offers one 1080p mode per rate, 60 fps and up, no high-speed on 0.5× and front", () => {
    assert.deepEqual(offeredModes(pixel, "1x", "back").map(modeId), ["240@FHD", "120@FHD", "60@FHD"]);
    assert.deepEqual(offeredModes(pixel, "0.5x", "back").map(modeId), ["60@FHD"]);
    assert.deepEqual(offeredModes([m(30, "UHD"), m(30, "HD")], "1x", "front").map(modeId), ["30@HD"], "30 only without 60");
    assert.equal(cameraKey("front", "0.5x"), "front");
    assert.equal(modeLabel(m(240, "FHD")), "240 fps");
  });

  it("auto picks the fastest rate the light allows, sharpest at that rate", () => {
    const offered = offeredModes(pixel, "1x", "back");
    assert.equal(modeId(autoMode(offered, lightFor(300))!), "240@FHD");
    assert.equal(modeId(autoMode(offered, lightFor(200))!), "120@FHD");
    assert.equal(modeId(autoMode(offered, lightFor(90))!), "60@FHD");
    assert.equal(modeId(autoMode(offered, lightFor(10))!), "60@FHD", "too dark: slowest offered");
    assert.equal(modeId(autoMode(offered, null)!), "60@FHD", "no light yet: best regular mode");
  });

  it("does not flap around a threshold", () => {
    const offered = offeredModes(pixel, "1x", "back");
    const at120 = offered.find((x) => x.fps === 120)!;
    assert.equal(autoMode(offered, lightFor(250), at120)!.fps, 120, "240 barely possible: stay");
    assert.equal(autoMode(offered, lightFor(320), at120)!.fps, 240, "240 clearly possible: go up");
    assert.equal(autoMode(offered, lightFor(110), at120)!.fps, 120, "slightly darker: stay");
    assert.equal(autoMode(offered, lightFor(80), at120)!.fps, 60, "much darker: go down");
  });

  it("manual choice wins while offered, else falls back to auto", () => {
    const offered = offeredModes(pixel, "1x", "back");
    assert.deepEqual(resolveMode(offered, "60@FHD", lightFor(300)), { mode: offered[2], auto: false });
    assert.equal(resolveMode(offered, "480@FHD", lightFor(300)).auto, true);
    assert.equal(resolveMode(offered, "auto", lightFor(300)).mode!.fps, 240);
  });

  it("lens and rate are one choice: auto takes the 1×, the 0.5× only when touched", () => {
    const rows = lensRows(pixel, "back");
    assert.deepEqual(rows.map((r) => [r.lens, r.offered.map((x) => x.fps)]), [["1x", [240, 120, 60]], ["0.5x", [60]]]);
    assert.deepEqual(lensRows(pixel, "front").map((r) => r.lens), ["1x"]);
    const auto = resolveChoice(rows, "auto", lightFor(300));
    assert.deepEqual([auto.lens, auto.mode!.fps, auto.auto], ["1x", 240, true]);
    const wide = resolveChoice(rows, choiceId("0.5x", m(60, "FHD")), lightFor(300));
    assert.deepEqual([wide.lens, wide.mode!.fps, wide.auto], ["0.5x", 60, false]);
    assert.equal(resolveChoice(rows, "0.5x:240@FHD", lightFor(300)).auto, true, "impossible choice: auto");
    const ex = modeExplanation({ key: "back-0.5x", offered: rows[1].offered, mode: wide.mode, auto: false, light: lightFor(300), bestBackFps: 240 });
    assert.deepEqual(ex, { text: "Grand angle : 60 fps au maximum, moins précis au downswing. AUTO revient au 1× à 240 fps.", warn: true });
  });

  it("explains the choice like the validated mock-up", () => {
    const offered = offeredModes(pixel, "1x", "back");
    const ex = (mode: VideoMode, auto: boolean, fps: number, key = "back-1x" as const) =>
      modeExplanation({ key, offered, mode, auto, light: lightFor(fps), bestBackFps: 240 });
    assert.deepEqual(ex(offered[1], true, 200), { text: "Lumière faible : 120 fps pour une image nette. Plus de lumière permet 240.", warn: true });
    assert.deepEqual(ex(offered[0], true, 400), { text: "Bonne lumière : 240 fps, le maximum de cette caméra.", warn: false });
    assert.deepEqual(ex(offered[0], false, 100), { text: "Lumière faible : à 240 fps l’image sera sombre.", warn: true });
    assert.deepEqual(ex(offered[2], true, 20), { text: "Peu de lumière : 60 fps, image un peu sombre. Plus de lumière permet 120.", warn: true });
    assert.deepEqual(ex(offered[2], false, 400), { text: "Réglage manuel. AUTO pour laisser Kinetra choisir.", warn: false });
    const front = offeredModes(pixel, "1x", "front");
    assert.equal(
      modeExplanation({ key: "front", offered: front, mode: front[0], auto: true, light: lightFor(400), bestBackFps: 240 }).text,
      "Frontale : 60 fps au maximum. Le 1× arrière va jusqu’à 240."
    );
  });
});

import assert from "node:assert/strict";
import test from "node:test";
import { fieldsToConfirm, isIdentityConfident, matchClubFromOcr } from "./club-scan.ts";
import { createScanMemory, MAX_MEMORY_LINES, memoryUnion, rememberFrame } from "./scan-session.ts";

test("sweep: back of the head, then sole, then shaft label combine into one full identity", () => {
  const mem = createScanMemory();
  // Back of the head (script logo + model), several frames.
  for (let i = 0; i < 3; i += 1) rememberFrame(mem, ["MizunoPro", "245"]);
  // Many frames of unrelated angles in between (well beyond a 2 s window).
  for (let i = 0; i < 12; i += 1) rememberFrame(mem, []);
  // Sole: iron number.
  for (let i = 0; i < 3; i += 1) rememberFrame(mem, ["7"]);
  for (let i = 0; i < 12; i += 1) rememberFrame(mem, []);
  // Shaft label.
  const union = rememberFrame(mem, ["DYNAMIC GOLD", "S300"]);

  const r = matchClubFromOcr(union, "iron");
  assert.equal(r.fields.model?.value, "Pro 245");
  assert.equal(r.fields.code?.value, "7i");
  assert.equal(r.fields.shaftFlex?.value, "S");
  assert.ok(isIdentityConfident(r));
  assert.deepEqual(fieldsToConfirm(r), []);
});

test("the most-read number wins over a stray reading", () => {
  const mem = createScanMemory();
  rememberFrame(mem, ["5"]); // background noise, read once and first
  for (let i = 0; i < 4; i += 1) rememberFrame(mem, ["MizunoPro", "245", "7"]);
  const r = matchClubFromOcr(memoryUnion(mem), "iron");
  assert.equal(r.fields.code?.value, "7i");
});

test("lines are deduplicated case- and space-insensitively", () => {
  const mem = createScanMemory();
  rememberFrame(mem, ["Dynamic  Gold", "DYNAMIC GOLD"]);
  rememberFrame(mem, ["dynamic gold"]);
  assert.equal(memoryUnion(mem).length, 1);
  assert.equal([...mem.lines.values()][0].count, 2);
});

test("memory stays bounded and keeps the most-read lines", () => {
  const mem = createScanMemory();
  for (let i = 0; i < 5; i += 1) rememberFrame(mem, ["T100"]);
  for (let i = 0; i < MAX_MEMORY_LINES + 20; i += 1) rememberFrame(mem, [`noise ${i}`]);
  assert.equal(mem.lines.size, MAX_MEMORY_LINES);
  assert.equal(memoryUnion(mem)[0], "T100");
});

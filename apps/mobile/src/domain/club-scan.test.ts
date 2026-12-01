import assert from "node:assert/strict";
import test from "node:test";
import {
  canonOcr,
  CONFIRM_THRESHOLD,
  fieldsToConfirm,
  isIdentityConfident,
  matchClubFromOcr,
  mergeScanResults,
} from "./club-scan.ts";

test("canonOcr folds engraved-metal glyph confusions", () => {
  assert.equal(canonOcr("T100"), canonOcr("T1OO"));
  assert.equal(canonOcr("TSR 3"), canonOcr("TSR3"));
  assert.equal(canonOcr("G430"), canonOcr("G43O"));
});

test("Titleist T100 7-iron sole + Dynamic Gold S300 label → exact model, head and shaft", () => {
  const r = matchClubFromOcr(["TITLEIST", "T100", "7", "DYNAMIC GOLD", "S300"]);
  assert.equal(r.matchKind, "exact_model");
  assert.equal(r.familyId, "titleist-t100-2023");
  assert.equal(r.fields.brand?.value, "Titleist");
  assert.equal(r.fields.code?.value, "7i");
  assert.equal(r.fields.loftDeg?.value, 34);
  assert.equal(r.fields.shaftMaterial?.value, "Acier");
  assert.equal(r.fields.shaftMaterial?.source, "ocr");
  assert.equal(r.fields.shaftFlex?.value, "S");
  assert.ok(isIdentityConfident(r));
  assert.deepEqual(fieldsToConfirm(r), []);
});

test("OCR glyph noise (T1OO, 7I) still resolves the T100", () => {
  const r = matchClubFromOcr("TlTLEIST T1OO 7I");
  assert.equal(r.familyId, "titleist-t100-2023");
  assert.equal(r.fields.code?.value, "7i");
});

test("driver loft read on the sole picks the right head; flex never invented", () => {
  const r = matchClubFromOcr(["TaylorMade", "Qi10", "10.5°"]);
  assert.equal(r.familyId, "tm-qi10-dr");
  assert.equal(r.fields.loftDeg?.value, 10.5);
  assert.equal(r.fields.category?.value, "driver");
  assert.equal(r.fields.shaftFlex, undefined, "flex not read → must stay unknown");
  assert.equal(r.fields.shaftMaterial?.source, "catalog_stock");
  assert.ok(r.fields.shaftMaterial!.confidence < CONFIRM_THRESHOLD);
  assert.deepEqual(fieldsToConfirm(r), ["shaftMaterial", "shaftFlex"]);
});

test("Qi10 LS is preferred over Qi10 when both keys are engraved", () => {
  const r = matchClubFromOcr("QI10 LS 9°");
  assert.equal(r.familyId, "tm-qi10-ls-dr");
});

test("Vokey loft.bounce engraving (54.10) resolves wedge loft; Vokey implies Titleist", () => {
  const r = matchClubFromOcr(["VOKEY", "SM10", "54.10", "F"]);
  assert.equal(r.familyId, "titleist-vokey-sm10");
  assert.equal(r.fields.brand?.value, "Titleist");
  assert.equal(r.fields.loftDeg?.value, 54);
  assert.equal(r.fields.code?.value, "54°");
});

test("same engraving on fairway and hybrid (GT2 21°) is flagged ambiguous unless the category hint decides", () => {
  const amb = matchClubFromOcr("TITLEIST GT2 21°");
  assert.ok(amb.alternatives.length > 0);
  assert.ok(amb.fields.model!.confidence < CONFIRM_THRESHOLD);
  const hinted = matchClubFromOcr("TITLEIST GT2 21°", "wood");
  assert.ok(["titleist-gt2-fw", "titleist-gt2-hy"].includes(hinted.familyId!));
});

test("graphite shaft label alone gives material + flex, but no model identity", () => {
  const r = matchClubFromOcr("FUJIKURA VENTUS BLUE 6-S VELOCORE");
  assert.equal(r.matchKind, "none");
  assert.equal(r.fields.shaftMaterial?.value, "Graphite");
  assert.equal(r.fields.shaftFlex?.value, "S");
  assert.equal(r.fields.brand, undefined);
  assert.equal(r.fields.model, undefined);
});

test("Project X 6.5 maps to X flex and is never read as a loft", () => {
  const r = matchClubFromOcr("PROJECT X 6.5");
  assert.equal(r.fields.shaftFlex?.value, "X");
  assert.equal(r.fields.loftDeg, undefined);
});

test("unknown text produces no fabricated values", () => {
  const r = matchClubFromOcr("CUSTOM BLADE FORGED");
  assert.equal(r.matchKind, "none");
  assert.deepEqual(Object.keys(r.fields), []);
  assert.deepEqual(fieldsToConfirm(r), ["brand", "model", "category", "loftDeg", "shaftMaterial", "shaftFlex"]);
});

test("brand read without a catalog model → brand_only", () => {
  const r = matchClubFromOcr("MIZUNO 7");
  assert.equal(r.matchKind, "brand_only");
  assert.equal(r.fields.brand?.value, "Mizuno");
  assert.equal(r.fields.model, undefined);
});

test("mergeScanResults accumulates head reading then shaft reading across frames", () => {
  const head = matchClubFromOcr("PING G430 MAX 10.5°");
  const shaft = matchClubFromOcr("ALTA CB BLACK 55 R");
  const merged = mergeScanResults(head, shaft);
  assert.equal(merged.familyId, "ping-g430-max-dr");
  assert.equal(merged.fields.shaftMaterial?.value, "Graphite");
  assert.equal(merged.fields.shaftMaterial?.source, "ocr");
  assert.equal(merged.fields.shaftFlex?.value, "R");
  assert.deepEqual(fieldsToConfirm(merged), []);
});

test("a decimal driver loft (10.5°) is never re-read as an iron number", () => {
  const r = matchClubFromOcr("PING G430 MAX 10.5°");
  assert.equal(r.familyId, "ping-g430-max-dr");
  assert.equal(r.alternatives.length, 0);
  assert.ok(isIdentityConfident(r));
});

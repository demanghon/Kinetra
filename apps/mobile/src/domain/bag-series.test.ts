import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSeriesClubs,
  defaultSelection,
  headKey,
  lengthReference,
  planSeriesInsert,
  searchSeriesModels,
  searchShafts,
  seriesHeads,
  shaftHints,
  wedgeLoftsCovered,
  type SeriesModel,
} from "./bag-series.ts";
import type { BagClubItem } from "./club-catalog.ts";

const pro245 = (): SeriesModel => {
  const f = searchSeriesModels("pro 245", "iron")[0];
  return { brand: f.brand, model: f.model, year: f.year, family: f };
};

test("one field for brand + model, filtered by series, typos tolerated", () => {
  assert.equal(searchSeriesModels("pro 245", "iron")[0].model, "Pro 245");
  assert.equal(searchSeriesModels("mizuno 245", "iron")[0].model, "Pro 245");
  assert.equal(searchSeriesModels("muzino pro 245", "iron")[0].model, "Pro 245");
  assert.ok(searchSeriesModels("vokey", "wedge").length > 0);
  assert.equal(searchSeriesModels("vokey", "iron").length, 0);
  const pro24 = searchSeriesModels("pro 24", "iron").map((f) => f.model);
  assert.ok(["Pro 241", "Pro 243", "Pro 245"].every((m) => pro24.includes(m)));
});

test("iron series: catalog lofts, gap wedge always offered, 5 → PW + gap pre-checked", () => {
  const heads = seriesHeads("iron", pro245());
  // Mizuno spec page (verified 2026-12-01): 2i–9i, PW 43°, GW 48°.
  assert.deepEqual(heads.map((h) => h.pill), ["2", "3", "4", "5", "6", "7", "8", "9", "P", "G"]);
  const gap = heads.find((h) => h.pill === "G")!;
  assert.equal(gap.loftSource, "catalog");
  assert.equal(gap.loftDeg, 48);
  assert.equal(gap.category, "wedge");
  const sel = defaultSelection("iron", heads);
  assert.deepEqual([...sel].sort(), ["5i", "6i", "7i", "8i", "9i", "GW", "PW"].sort());

  // A set sold without a gap wedge still offers one, at a typical loft (PW + 5°).
  const f241 = searchSeriesModels("pro 241", "iron")[0];
  const h241 = seriesHeads("iron", { brand: f241.brand, model: f241.model, family: f241 });
  const g241 = h241.find((h) => h.pill === "G")!;
  assert.equal(g241.loftSource, "typical");
  assert.equal(g241.loftDeg, h241.find((h) => h.code === "PW")!.loftDeg + 5);
});

test("free-text model gets typical lofts to confirm", () => {
  const heads = seriesHeads("iron", { brand: "", model: "Old Blades" });
  assert.ok(heads.length >= 7);
  assert.ok(heads.every((h) => h.loftSource === "typical"));
});

test("building the series: one shaft for all heads, catalog length, typical-loft flag", () => {
  const model = pro245();
  const heads = seriesHeads("iron", model);
  const clubs = buildSeriesClubs({
    kind: "iron", model, heads, selected: defaultSelection("iron", heads), loftOverrides: { GW: 50 },
    shaftModel: "Nippon N.S. Pro Modus3 Tour 105", shaftMaterial: "Acier", flex: "S", flexToConfirm: false,
  });
  assert.equal(clubs.length, 7);
  assert.ok(clubs.every((c) => c.shaftModel.includes("Modus3") && c.shaftFlex === "S" && c.lengthMeasured === false));
  const gw = clubs.find((c) => c.code === "GW")!;
  assert.equal(gw.loftDeg, 50); // long-press correction wins over the catalog
  assert.equal(gw.loftTypical, undefined);
  assert.equal(clubs.find((c) => c.code === "7i")!.lengthIn, 37.25); // Mizuno published length
  assert.equal(clubs.find((c) => c.code === "7i")!.name, "Fer 7");
});

test("same code in the bag is replaced, never duplicated; 14-club limit respected", () => {
  const model = pro245();
  const heads = seriesHeads("iron", model);
  const clubs = buildSeriesClubs({
    kind: "iron", model, heads, selected: defaultSelection("iron", heads), loftOverrides: {},
    shaftModel: "KBS Tour", shaftMaterial: "Acier", flex: "R", flexToConfirm: true,
  });
  const existing = { ...clubs[2], slotId: 3, gpioBits: "0011", inBag: true, brand: "Titleist" } as BagClubItem;
  const plan = planSeriesInsert([existing], clubs);
  assert.equal(plan.updates.length, 1);
  assert.equal(plan.updates[0].slotId, 3);
  assert.equal(plan.adds.length, 6);
  const full = Array.from({ length: 10 }, (_, i) => ({ ...existing, slotId: i + 10, code: `X${i}` }));
  const tight = planSeriesInsert(full, clubs);
  assert.equal(tight.adds.length, 4);
  assert.equal(tight.overflow, 3);
  assert.equal(clubs[0].flexToConfirm, true);
});

test("wedges: lofts covered by the set's gap wedge are reported", () => {
  const bag = [{ code: "GW", category: "wedge", loftDeg: 50, inBag: true }, { code: "7i", category: "iron", loftDeg: 30, inBag: true }] as BagClubItem[];
  assert.deepEqual(wedgeLoftsCovered(bag), [50]);
  const vokey = searchSeriesModels("vokey", "wedge")[0];
  const heads = seriesHeads("wedge", { brand: vokey.brand, model: vokey.model, family: vokey });
  assert.ok(heads.some((h) => h.pill === "54°"));
  assert.equal(defaultSelection("wedge", heads).size, 0);
});

test("driver: single head, the loft closest to 10.5° pre-checked; distinct keys per loft", () => {
  const f = searchSeriesModels("tsr3", "driver")[0];
  const heads = seriesHeads("driver", { brand: f.brand, model: f.model, family: f });
  assert.ok(heads.length > 1);
  assert.equal(new Set(heads.map(headKey)).size, heads.length);
  assert.equal(defaultSelection("driver", heads).size, 1);
});

test("shaft autocomplete and flex implied by the shaft name", () => {
  assert.ok(searchShafts("modus 105", "iron").some((o) => o.model === "Nippon N.S. Pro Modus3 Tour 105"));
  assert.equal(searchShafts("ventus", "driver")[0].material, "Graphite");
  assert.deepEqual(shaftHints("True Temper Dynamic Gold S300"), { material: "Acier", flex: "S" });
  assert.equal(shaftHints("Nippon N.S. Pro Modus3 Tour 105").material, "Acier");
});

test("series length: standard by default, one offset for the whole set", () => {
  const model = pro245();
  const heads = seriesHeads("iron", model);
  const sel = defaultSelection("iron", heads);
  const base = { kind: "iron" as const, model, heads, selected: sel, loftOverrides: {}, shaftModel: "KBS Tour", shaftMaterial: "Acier" as const, flex: "S" as const, flexToConfirm: false };
  const std = buildSeriesClubs(base);
  const longer = buildSeriesClubs({ ...base, lengthOffsetIn: 0.5 });
  assert.equal(std.find((c) => c.code === "7i")!.lengthIn, 37.25);
  assert.equal(longer.find((c) => c.code === "7i")!.lengthIn, 37.75);
  assert.equal(longer.find((c) => c.code === "5i")!.lengthIn - std.find((c) => c.code === "5i")!.lengthIn, 0.5);
  assert.equal(lengthReference("iron", model, heads, sel)!.head.code, "7i");
  assert.equal(lengthReference("iron", model, heads, sel)!.standardIn, 37.25);
});

/**
 * Bag entry by series (spec 03 · REQ-BAG-009..012, ADR-0010).
 *
 * One screen per series: the model comes from the embedded catalog (or free text), the heads
 * are toggled as pills with their catalog loft, and one shaft + flex apply to the whole series.
 * Pure functions only — the screen (`app/bag-series.tsx`) renders them.
 */
import { CLUB_FAMILIES, type ClubFamilySpec } from "./club-catalog-data.ts";
import {
  archetypeDynamics,
  clubNameForCode,
  newClubId,
  standardLengthLie,
  type BagClubItem,
  type ClubCategory,
  type ShaftFlex,
  type ShaftMaterial,
} from "./club-catalog.ts";
import { readShaftText } from "./club-scan.ts";

export type SeriesKind = "iron" | "wedge" | "driver" | "wood" | "putter";
export type BagClubValues = Omit<BagClubItem, "slotId" | "gpioBits" | "inBag">;

export const SERIES_LABELS: Record<SeriesKind, string> = {
  iron: "Fers",
  wedge: "Wedges",
  driver: "Driver",
  wood: "Bois & hybrides",
  putter: "Putter",
};

/** Driver and putter: one head only. */
export function isSingleHead(kind: SeriesKind): boolean {
  return kind === "driver" || kind === "putter";
}

export interface SeriesModel {
  brand: string;
  model: string;
  year?: number;
  /** Catalog family, absent when the golfer kept free text (REQ-BAG-010). */
  family?: ClubFamilySpec;
}

export interface SeriesHead {
  code: string;
  /** Short pill label: "7", "P", "G", "54°", "B3", "H4", "10.5°". */
  pill: string;
  name: string;
  category: ClubCategory;
  loftDeg: number;
  /** OEM standard length when the catalog has it; otherwise the standard table applies. */
  oemLengthIn?: number;
  /** "catalog" = family spec sheet; "typical" = generic value for a free-text model or a missing gap wedge. */
  loftSource: "catalog" | "typical";
}

/* ───────────────────────────── model search ───────────────────────────── */

function edits(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function familyMatchesKind(f: ClubFamilySpec, kind: SeriesKind): boolean {
  return f.category === kind;
}

/**
 * Brand + model in one field (« pro 245 », « mizuno 245 », « vokey sm10 »): every term must
 * match a word (prefix, or ≤ 1 edit from 5 letters, ≤ 2 from 6). Most recent models first on ties.
 */
export function searchSeriesModels(query: string, kind: SeriesKind, limit = 6): ClubFamilySpec[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const out: Array<{ f: ClubFamilySpec; score: number }> = [];
  for (const f of CLUB_FAMILIES) {
    if (!familyMatchesKind(f, kind)) continue;
    const words = `${f.brand} ${f.model}`.toLowerCase().split(/[\s\-·]+/).filter(Boolean);
    const joined = words.join("");
    let score = 0;
    let ok = true;
    for (const t of terms) {
      if (words.some((w) => w === t)) score += 3;
      else if (words.some((w) => w.startsWith(t))) score += 2;
      else if (joined.includes(t)) score += 1;
      else if (t.length >= 5 && words.some((w) => edits(t, w) <= (t.length >= 6 ? 2 : 1))) score += 1;
      else {
        ok = false;
        break;
      }
    }
    if (ok) out.push({ f, score });
  }
  return out
    .sort((a, b) => b.score - a.score || b.f.year - a.f.year)
    .slice(0, limit)
    .map((x) => x.f);
}

/* ───────────────────────────── heads ───────────────────────────── */

const IRON_ORDER = ["2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "AW", "GW", "UW", "SW", "LW"];
const SET_WEDGES = new Set(["PW", "AW", "GW", "UW", "SW", "LW"]);
const GAP_CODES = new Set(["AW", "GW", "UW"]);
const TYPICAL_IRONS: Array<[string, number]> = [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 31], ["8i", 35], ["9i", 40], ["PW", 45], ["GW", 50]];
const TYPICAL_WEDGES = [46, 48, 50, 52, 54, 56, 58, 60];
const TYPICAL_DRIVER = [9, 10.5, 12];
const TYPICAL_WOODS: Array<[string, number]> = [["3W", 15], ["5W", 18], ["7W", 21], ["3H", 19], ["4H", 22], ["5H", 25]];

function pillFor(code: string, category: ClubCategory, loft: number): string {
  if (/^\di$/i.test(code)) return code[0];
  if (code === "PW") return "P";
  if (GAP_CODES.has(code) || code === "SW" || code === "LW") return code[0];
  if (code === "HW") return "HW";
  if (code === "3HL") return "B3HL";
  if (/^\d{1,2}W$/.test(code)) return `B${code.slice(0, -1)}`;
  if (/^\dH$/.test(code)) return `H${code[0]}`;
  if (category === "driver") return `${loft}°`;
  if (category === "putter") return "PT";
  return `${loft}°`;
}

function head(
  code: string,
  category: ClubCategory,
  loft: number,
  loftSource: SeriesHead["loftSource"],
  oemLengthIn?: number
): SeriesHead {
  const name = category === "driver" ? "Driver" : category === "putter" ? "Putter" : clubNameForCode(code);
  return { code, pill: pillFor(code, category, loft), name, category, loftDeg: loft, oemLengthIn, loftSource };
}

function standardFor(h: SeriesHead, model: SeriesModel, loftDeg = h.loftDeg) {
  const std = standardLengthLie(h.category, h.code, loftDeg, {
    lengthOffsetIn: model.family?.lengthOffsetIn,
    lieRefDeg: model.family?.lieRefDeg,
  });
  return { lengthIn: h.oemLengthIn ?? std.lengthIn, lieDeg: std.lieDeg };
}

/** Heads offered for a series. Irons always offer a gap wedge (typical loft PW + 5° if the set has none). */
export function seriesHeads(kind: SeriesKind, model: SeriesModel | null): SeriesHead[] {
  const f = model?.family;
  if (kind === "iron") {
    if (!f) return TYPICAL_IRONS.map(([c, l]) => head(c, GAP_CODES.has(c) || c === "PW" ? "wedge" : "iron", l, "typical"));
    const heads = f.heads
      .filter(([c]) => IRON_ORDER.includes(c))
      .sort((a, b) => IRON_ORDER.indexOf(a[0]) - IRON_ORDER.indexOf(b[0]))
      .map(([c, l, len]) => head(c, SET_WEDGES.has(c) ? "wedge" : "iron", l, "catalog", len));
    if (!heads.some((h) => GAP_CODES.has(h.code))) {
      const pw = heads.find((h) => h.code === "PW");
      if (pw) heads.push(head("GW", "wedge", pw.loftDeg + 5, "typical"));
    }
    return heads;
  }
  if (kind === "wedge") {
    if (f) {
      const seen = new Set<number>();
      return f.heads
        .filter(([, l]) => (seen.has(l) ? false : (seen.add(l), true)))
        .sort((a, b) => a[1] - b[1])
        .map(([, l, len]) => head(`${l}°`, "wedge", l, "catalog", len));
    }
    return TYPICAL_WEDGES.map((l) => head(`${l}°`, "wedge", l, "typical"));
  }
  if (kind === "driver") {
    if (f) {
      const seen = new Set<number>();
      return f.heads
        .filter(([, l]) => (seen.has(l) ? false : (seen.add(l), true)))
        .sort((a, b) => a[1] - b[1])
        .map(([, l, len]) => head("DR", "driver", l, "catalog", len));
    }
    return TYPICAL_DRIVER.map((l) => head("DR", "driver", l, "typical"));
  }
  if (kind === "wood") {
    if (f) return f.heads.map(([c, l, len]) => head(c, "wood", l, "catalog", len));
    return TYPICAL_WOODS.map(([c, l]) => head(c, "wood", l, "typical"));
  }
  return [head("PT", "putter", f?.heads[0]?.[1] ?? 3, f ? "catalog" : "typical", f?.heads[0]?.[2])];
}

/** Stable key of a head inside a series (driver heads share the "DR" code). */
export function headKey(h: SeriesHead): string {
  return h.category === "driver" ? `DR-${h.loftDeg}` : h.code;
}

/** Pre-checked heads (REQ-BAG-009): irons 5 → PW + gap wedge; driver closest to 10.5°; putter its head. */
export function defaultSelection(kind: SeriesKind, heads: SeriesHead[]): Set<string> {
  if (kind === "iron") {
    const want = new Set(["5i", "6i", "7i", "8i", "9i", "PW"]);
    const gap = heads.find((h) => GAP_CODES.has(h.code));
    return new Set(heads.filter((h) => want.has(h.code) || h === gap).map(headKey));
  }
  if (kind === "driver" && heads.length > 0) {
    const best = [...heads].sort((a, b) => Math.abs(a.loftDeg - 10.5) - Math.abs(b.loftDeg - 10.5))[0];
    return new Set([headKey(best)]);
  }
  if (kind === "putter") return new Set(heads.map(headKey));
  return new Set();
}

/** Wedge lofts already covered by a gap / pitching wedge of the bag (within 1°): shown struck through. */
export function wedgeLoftsCovered(bag: BagClubItem[]): number[] {
  return bag.filter((c) => c.inBag && c.category === "wedge" && (c.code === "PW" || GAP_CODES.has(c.code))).map((c) => c.loftDeg);
}

/* ───────────────────────────── shaft ───────────────────────────── */

export interface ShaftOption {
  model: string;
  material: ShaftMaterial;
}

const EXTRA_SHAFTS: ShaftOption[] = [
  ...["R300", "S300", "X100", "S400", "X7"].map((v) => ({ model: `True Temper Dynamic Gold ${v}`, material: "Acier" as const })),
  ...["S300", "X100"].map((v) => ({ model: `True Temper Dynamic Gold 105 ${v}`, material: "Acier" as const })),
  ...["105", "115", "120", "130"].map((v) => ({ model: `Nippon N.S. Pro Modus3 Tour ${v}`, material: "Acier" as const })),
  { model: "Nippon N.S. Pro 950GH Neo", material: "Acier" },
  { model: "KBS C-Taper", material: "Acier" },
  { model: "KBS $-Taper", material: "Acier" },
  { model: "KBS Tour Lite", material: "Acier" },
  { model: "Project X LZ", material: "Acier" },
  { model: "Project X IO", material: "Acier" },
  { model: "Fujikura Ventus Blue", material: "Graphite" },
  { model: "Fujikura Ventus Black", material: "Graphite" },
  { model: "Fujikura Ventus Red", material: "Graphite" },
  { model: "Fujikura Axiom", material: "Graphite" },
  { model: "Aerotech SteelFiber i95", material: "Graphite" },
  { model: "UST Mamiya Recoil", material: "Graphite" },
  { model: "Graphite Design Tour AD", material: "Graphite" },
];

export const SHAFT_OPTIONS: ShaftOption[] = (() => {
  const seen = new Map<string, ShaftOption>();
  for (const o of [...CLUB_FAMILIES.map((f) => f.stockShaft), ...EXTRA_SHAFTS]) {
    if (!seen.has(o.model.toLowerCase())) seen.set(o.model.toLowerCase(), { model: o.model, material: o.material });
  }
  return [...seen.values()];
})();

/** Shaft autocomplete; steel first for irons/wedges, graphite first for woods/driver. */
export function searchShafts(query: string, kind: SeriesKind, limit = 6): ShaftOption[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const prefer: ShaftMaterial = kind === "iron" || kind === "wedge" ? "Acier" : "Graphite";
  return SHAFT_OPTIONS.filter((o) => {
    const words = o.model.toLowerCase().replace(/\./g, "").split(/[\s\-]+/);
    return terms.every((t) => {
      const tt = t.replace(/\./g, "");
      return words.some((w) => w.startsWith(tt)) || o.model.toLowerCase().includes(t);
    });
  })
    .sort((a, b) => Number(b.material === prefer) - Number(a.material === prefer) || a.model.localeCompare(b.model))
    .slice(0, limit);
}

/** Material and flex implied by a shaft name (« Dynamic Gold S300 » → Acier, S). */
export function shaftHints(text: string): { material?: ShaftMaterial; flex?: ShaftFlex } {
  const known = SHAFT_OPTIONS.find((o) => o.model.toLowerCase() === text.trim().toLowerCase());
  const read = readShaftText(text);
  return { material: known?.material ?? read.material, flex: read.flex };
}

/* ───────────────────────────── build & insert ───────────────────────────── */

export interface SeriesDraft {
  kind: SeriesKind;
  model: SeriesModel;
  heads: SeriesHead[];
  selected: Set<string>;
  /** Loft corrections by head key (long press). */
  loftOverrides: Record<string, number>;
  /** Length change applied to every head of the series, in inches (fitting: −1″ … +1″; 0 = standard). */
  lengthOffsetIn?: number;
  shaftModel: string;
  shaftMaterial: ShaftMaterial;
  flex: ShaftFlex;
  flexToConfirm: boolean;
}

export function buildSeriesClubs(d: SeriesDraft): BagClubValues[] {
  return d.heads
    .filter((h) => d.selected.has(headKey(h)))
    .map((h) => {
      const loftDeg = d.loftOverrides[headKey(h)] ?? h.loftDeg;
      const std = standardFor(h, d.model, loftDeg);
      const lieDeg = std.lieDeg;
      const lengthIn = Math.round((std.lengthIn + (d.lengthOffsetIn ?? 0)) * 100) / 100;
      return {
        code: h.code,
        name: h.name,
        category: h.category,
        brand: d.model.brand,
        model: d.model.model,
        loftDeg,
        shaftMaterial: d.shaftMaterial,
        shaftFlex: d.flex,
        shaftModel: d.shaftModel,
        lengthIn,
        lengthMeasured: false,
        lieDeg,
        flexToConfirm: d.flexToConfirm || undefined,
        loftTypical: h.loftSource === "typical" && d.loftOverrides[headKey(h)] === undefined ? true : undefined,
        ...archetypeDynamics(h.category, loftDeg),
      };
    });
}

/** Reference head shown for the series length (7-iron, else the first selected head). */
export function lengthReference(
  kind: SeriesKind,
  model: SeriesModel,
  heads: SeriesHead[],
  selected: Set<string>
): { head: SeriesHead; standardIn: number } | null {
  const pool = heads.filter((h) => selected.has(headKey(h)));
  const head = (kind === "iron" ? pool.find((h) => h.code === "7i") : undefined) ?? pool[0];
  if (!head) return null;
  return { head, standardIn: standardFor(head, model).lengthIn };
}

/** Same code already in the bag → replaced (REQ-BAG-009); others added within the 14-club limit. */
export function planSeriesInsert(
  bag: BagClubItem[],
  clubs: BagClubValues[]
): { updates: Array<{ slotId: number; patch: Partial<BagClubItem> }>; adds: BagClubValues[]; overflow: number } {
  const updates: Array<{ slotId: number; patch: Partial<BagClubItem> }> = [];
  const adds: BagClubValues[] = [];
  let room = 14 - bag.filter((c) => c.inBag).length;
  let overflow = 0;
  for (const club of clubs) {
    const same = bag.find((c) => c.inBag && c.code === club.code && (club.category !== "driver" || c.category === "driver"));
    // Another physical club takes the slot: new identity, so the old club's shots stay with it.
    if (same) updates.push({ slotId: same.slotId, patch: { ...club, clubId: newClubId() } });
    else if (room > 0) {
      adds.push(club);
      room -= 1;
    } else overflow += 1;
  }
  return { updates, adds, overflow };
}

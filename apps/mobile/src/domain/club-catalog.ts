import type { MobileShot } from "./metric-catalog.ts";
import { CLUB_FAMILIES, type ClubFamilySpec } from "./club-catalog-data.ts";

export type ClubCategory = "driver" | "wood" | "iron" | "wedge" | "putter";
export type ShaftMaterial = "Acier" | "Graphite";
export type ShaftFlex = "L" | "A" | "R" | "S" | "X";
export type GolferGender = "male" | "female";
export type GolferHandedness = "right" | "left";

export interface GolferProfile {
  gender: GolferGender;
  handedness: GolferHandedness;
  heightCm: number;
  profileConfigured: boolean;
}

export interface BagClubItem {
  slotId: number;
  /** Stable identity of this physical club: shots are attributed by it, never by the reusable slot number. */
  clubId?: string;
  gpioBits: string;
  code: string;
  name: string;
  category: ClubCategory;
  brand: string;
  model: string;
  loftDeg: number;
  shaftMaterial: ShaftMaterial;
  shaftFlex: ShaftFlex;
  shaftModel: string;
  lengthIn: number;
  /** true once the golfer measured the club (flat method, REQ-IMU-012); otherwise catalog length. */
  lengthMeasured?: boolean;
  lieDeg: number;
  /** « Je ne sais pas » chosen for the flex (REQ-BAG-012): R stored, shown « à confirmer ». */
  flexToConfirm?: boolean;
  /** Loft is a typical value (free-text model or gap wedge missing from the catalog), not the spec sheet. */
  loftTypical?: boolean;
  shaftEI: number;
  targetSmash: number;
  targetSpinRpm: number;
  inBag: boolean;
}

export interface OfflineClubPreset {
  id: string;
  familyId: string;
  brand: string;
  model: string;
  year: number;
  category: ClubCategory;
  code: string;
  name: string;
  loftDeg: number;
  /** Stock (factory) shaft — the golfer's actual shaft may differ: confirm before saving. */
  shaftMaterial: ShaftMaterial;
  shaftModel: string;
  lengthIn: number;
  lieDeg: number;
  shaftEI: number;
  targetSmash: number;
  targetSpinRpm: number;
  /** false = compiled from OEM spec sheets, not yet line-checked (see club-catalog-data.ts). */
  verified: boolean;
}

export interface ClubAverageMetrics {
  shotCount: number;
  avgCarryM: number | null;
  avgClubSpeedMph: number | null;
  avgTempoRatio: number | null;
  dispersionM: number | null;
}

export const DEFAULT_GOLFER_PROFILE: GolferProfile = {
  gender: "male",
  handedness: "right",
  heightCm: 178,
  profileConfigured: false,
};

export const SHAFT_FLEX_LABELS: Record<ShaftFlex, string> = {
  L: "Ladies (L)",
  A: "Senior (A)",
  R: "Regular (R)",
  S: "Stiff (S)",
  X: "Extra Stiff (X)",
};

export const CATEGORY_LABELS: Record<ClubCategory, string> = {
  driver: "Driver",
  wood: "Bois / Hybride",
  iron: "Fer",
  wedge: "Wedge",
  putter: "Putter",
};

/** Club display name from its code (e.g. "7i" → "Fer 7", "3H" → "Hybride 3", "54°" → "Wedge 54°"). */
export function clubNameForCode(code: string): string {
  const c = code.trim().toUpperCase();
  if (c === "DR") return "Driver";
  if (c === "PT") return "Putter";
  if (c === "PW") return "Pitching Wedge";
  if (c === "AW" || c === "GW" || c === "UW") return "Gap Wedge";
  if (c === "SW") return "Sand Wedge";
  if (c === "LW") return "Lob Wedge";
  if (c === "HW") return "Heavenwood";
  if (c === "3HL") return "Bois 3 HL";
  let m = c.match(/^(\d{1,2})W$/);
  if (m) return `Bois ${m[1]}`;
  m = c.match(/^(\d)H$/);
  if (m) return `Hybride ${m[1]}`;
  m = c.match(/^(\d)I$/);
  if (m) return `Fer ${m[1]}`;
  m = c.match(/^(\d{2})°$/);
  if (m) return `Wedge ${m[1]}°`;
  return code;
}

const IRON_STD_LENGTH_IN: Record<string, number> = {
  "2I": 39.5, "3I": 39, "4I": 38.5, "5I": 38, "6I": 37.5, "7I": 37, "8I": 36.5, "9I": 36, PW: 35.75, AW: 35.5, GW: 35.5, UW: 35.5,
};
const IRON_LIE_STEP_FROM_7: Record<string, number> = {
  "2I": -2.5, "3I": -2, "4I": -1.5, "5I": -1, "6I": -0.5, "7I": 0, "8I": 0.5, "9I": 1, PW: 1.5, AW: 1.5, GW: 1.5, UW: 1.5,
};
const FAIRWAY_STD: Record<string, [number, number]> = { "3W": [43.25, 57], "5W": [42.5, 57.5], "7W": [42, 58], "9W": [41.5, 58.5] };
const HYBRID_STD: Record<string, [number, number]> = {
  "2H": [40.75, 57.5], "3H": [40.25, 58], "4H": [39.75, 58.5], "5H": [39.25, 59], "6H": [38.75, 59.5],
};

/**
 * Industry-standard men's length (in) and lie (°) for a club head — the REQ-BAG-005
 * archetype used when a catalog family does not override them.
 */
export function standardLengthLie(
  category: ClubCategory,
  code: string,
  loftDeg: number,
  opts: { lengthOffsetIn?: number; lieRefDeg?: number } = {}
): { lengthIn: number; lieDeg: number } {
  const c = code.trim().toUpperCase();
  const off = opts.lengthOffsetIn ?? 0;
  if (category === "driver") return { lengthIn: 45.75, lieDeg: 58.5 };
  if (category === "putter") return { lengthIn: 34, lieDeg: 70 };
  if (FAIRWAY_STD[c]) return { lengthIn: FAIRWAY_STD[c][0], lieDeg: FAIRWAY_STD[c][1] };
  if (HYBRID_STD[c]) return { lengthIn: HYBRID_STD[c][0], lieDeg: HYBRID_STD[c][1] };
  if (IRON_STD_LENGTH_IN[c] !== undefined) {
    const ref = opts.lieRefDeg ?? 62.5;
    return { lengthIn: IRON_STD_LENGTH_IN[c] + off, lieDeg: Math.min(64.5, ref + IRON_LIE_STEP_FROM_7[c]) };
  }
  // Specialty wedges by loft
  const lengthIn = loftDeg <= 50 ? 35.5 : loftDeg <= 54 ? 35.25 : 35;
  return { lengthIn, lieDeg: 64 };
}

/**
 * Archetype dynamic targets (REQ-BAG-005 fallback) used by coaching & telemetry normalisation.
 * These are *reference targets* derived from loft & category, never measurements.
 */
export function archetypeDynamics(
  category: ClubCategory,
  loftDeg: number
): { shaftEI: number; targetSmash: number; targetSpinRpm: number } {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  if (category === "driver") return { shaftEI: 68, targetSmash: 1.48, targetSpinRpm: 2450 };
  if (category === "putter") return { shaftEI: 75, targetSmash: 1.48, targetSpinRpm: 450 };
  if (category === "wood") {
    return { shaftEI: 66, targetSmash: loftDeg <= 19 ? 1.44 : 1.41, targetSpinRpm: Math.round(200 * loftDeg + 300) };
  }
  const smash = loftDeg >= 30 ? 1.35 - (loftDeg - 30) * 0.0075 : 1.35 + (30 - loftDeg) * 0.004;
  const ei = category === "wedge" ? 52 - Math.max(0, loftDeg - 46) * 0.2 : 55 + (34 - loftDeg) * 0.25;
  return { shaftEI: r1(ei), targetSmash: r2(smash), targetSpinRpm: Math.round(175 * loftDeg + 400) };
}

function presetCategory(family: ClubFamilySpec, code: string): ClubCategory {
  if (family.category === "iron" && /^(PW|AW|GW|UW|SW|LW)$/i.test(code)) return "wedge";
  return family.category;
}

/**
 * Embedded offline OEM catalog (REQ-BAG-005, zero network) — one preset per head of every
 * family in `club-catalog-data.ts`.
 */
export const OFFLINE_CLUB_CATALOG: OfflineClubPreset[] = CLUB_FAMILIES.flatMap((family) =>
  family.heads.map(([code, loftDeg, oemLengthIn]) => {
    const category = presetCategory(family, code);
    const std = standardLengthLie(category, code, loftDeg, family);
    const lengthIn = oemLengthIn ?? std.lengthIn;
    const lieDeg = std.lieDeg;
    return {
      id: `${family.id}-${code.replace("°", "deg").toLowerCase()}-${String(loftDeg).replace(".", "p")}`,
      familyId: family.id,
      brand: family.brand,
      model: family.model,
      year: family.year,
      category,
      code,
      name: clubNameForCode(code),
      loftDeg,
      shaftMaterial: family.stockShaft.material,
      shaftModel: family.stockShaft.model,
      lengthIn,
      lieDeg,
      verified: family.verified,
      ...archetypeDynamics(category, loftDeg),
    };
  })
);

/**
 * The bag starts empty (clubs are only stored once the golfer validates them). Earlier builds
 * seeded a demo bag: drops every stored club still identical to its demo entry, keeps the rest.
 */
export function withoutUntouchedDemoClubs(stored: BagClubItem[]): BagClubItem[] {
  const demo = new Map(buildDefaultBagClubs().map((c) => [c.slotId, JSON.stringify(c)]));
  return stored.filter((c) => demo.get(c.slotId) !== JSON.stringify(c));
}

/** Former demo bag (kept for tests and fixtures, never loaded as the golfer's bag). */
export function buildDefaultBagClubs(): BagClubItem[] {
  return [
    {
      slotId: 1,
      gpioBits: "0001",
      code: "DR",
      name: "Driver",
      category: "driver",
      brand: "Titleist",
      model: "TSR3",
      loftDeg: 10.5,
      shaftMaterial: "Graphite",
      shaftFlex: "S",
      shaftModel: "HZRDUS Black 4G 60",
      lengthIn: 45.5,
      lieDeg: 58.5,
      shaftEI: 68.0,
      targetSmash: 1.48,
      targetSpinRpm: 2400,
      inBag: true,
    },
    {
      slotId: 2,
      gpioBits: "0010",
      code: "3W",
      name: "Bois 3",
      category: "wood",
      brand: "TaylorMade",
      model: "Stealth 2",
      loftDeg: 15.0,
      shaftMaterial: "Graphite",
      shaftFlex: "S",
      shaftModel: "Ventus TR Red 6",
      lengthIn: 43.25,
      lieDeg: 57.0,
      shaftEI: 66.0,
      targetSmash: 1.44,
      targetSpinRpm: 3450,
      inBag: true,
    },
    {
      slotId: 6,
      gpioBits: "0110",
      code: "6i",
      name: "Fer 6",
      category: "iron",
      brand: "Titleist",
      model: "T100",
      loftDeg: 30.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S300",
      lengthIn: 37.5,
      lieDeg: 62.5,
      shaftEI: 56.0,
      targetSmash: 1.35,
      targetSpinRpm: 5850,
      inBag: true,
    },
    {
      slotId: 7,
      gpioBits: "0111",
      code: "7i",
      name: "Fer 7",
      category: "iron",
      brand: "Titleist",
      model: "T100",
      loftDeg: 34.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S300",
      lengthIn: 37.0,
      lieDeg: 63.0,
      shaftEI: 55.0,
      targetSmash: 1.34,
      targetSpinRpm: 6350,
      inBag: true,
    },
    {
      slotId: 8,
      gpioBits: "1000",
      code: "8i",
      name: "Fer 8",
      category: "iron",
      brand: "Titleist",
      model: "T100",
      loftDeg: 38.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S300",
      lengthIn: 36.5,
      lieDeg: 63.5,
      shaftEI: 54.0,
      targetSmash: 1.31,
      targetSpinRpm: 7200,
      inBag: true,
    },
    {
      slotId: 9,
      gpioBits: "1001",
      code: "9i",
      name: "Fer 9",
      category: "iron",
      brand: "Titleist",
      model: "T100",
      loftDeg: 42.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S300",
      lengthIn: 36.0,
      lieDeg: 64.0,
      shaftEI: 53.0,
      targetSmash: 1.28,
      targetSpinRpm: 8100,
      inBag: true,
    },
    {
      slotId: 10,
      gpioBits: "1010",
      code: "PW",
      name: "Pitching Wedge",
      category: "wedge",
      brand: "Titleist",
      model: "T100",
      loftDeg: 46.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S300",
      lengthIn: 35.75,
      lieDeg: 64.0,
      shaftEI: 52.0,
      targetSmash: 1.25,
      targetSpinRpm: 8900,
      inBag: true,
    },
    {
      slotId: 11,
      gpioBits: "1011",
      code: "50°",
      name: "Wedge 50°",
      category: "wedge",
      brand: "Titleist",
      model: "Vokey SM10",
      loftDeg: 50.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S200",
      lengthIn: 35.5,
      lieDeg: 64.0,
      shaftEI: 51.0,
      targetSmash: 1.22,
      targetSpinRpm: 9400,
      inBag: true,
    },
    {
      slotId: 12,
      gpioBits: "1100",
      code: "54°",
      name: "Wedge 54°",
      category: "wedge",
      brand: "Titleist",
      model: "Vokey SM10",
      loftDeg: 54.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S200",
      lengthIn: 35.25,
      lieDeg: 64.0,
      shaftEI: 50.0,
      targetSmash: 1.18,
      targetSpinRpm: 9900,
      inBag: true,
    },
    {
      slotId: 13,
      gpioBits: "1101",
      code: "58°",
      name: "Wedge 58°",
      category: "wedge",
      brand: "Titleist",
      model: "Vokey SM10",
      loftDeg: 58.0,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Dynamic Gold S200",
      lengthIn: 35.0,
      lieDeg: 64.0,
      shaftEI: 49.5,
      targetSmash: 1.14,
      targetSpinRpm: 10500,
      inBag: true,
    },
    {
      slotId: 14,
      gpioBits: "1110",
      code: "PT",
      name: "Putter",
      category: "putter",
      brand: "Scotty Cameron",
      model: "Super Select Newport 2",
      loftDeg: 3.5,
      shaftMaterial: "Acier",
      shaftFlex: "S",
      shaftModel: "Stepless Steel",
      lengthIn: 34.0,
      lieDeg: 70.0,
      shaftEI: 75.0,
      targetSmash: 1.48,
      targetSpinRpm: 450,
      inBag: true,
    },
  ];
}

export function clampHeightCm(heightCm: number): number {
  if (!Number.isFinite(heightCm)) return 178;
  return Math.max(130, Math.min(220, Math.round(heightCm)));
}

export function formatLoftDeg(loftDeg: number): string {
  const rounded = Math.round(loftDeg * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}°` : `${rounded.toFixed(1)}°`;
}

export function formatShaftSummary(club: Pick<BagClubItem, "shaftMaterial" | "shaftFlex" | "shaftModel">): string {
  const flexName = SHAFT_FLEX_LABELS[club.shaftFlex] ?? club.shaftFlex;
  if (club.shaftModel && club.shaftModel.trim().length > 0) {
    return `${club.shaftModel} · ${club.shaftMaterial} (${club.shaftFlex})`;
  }
  return `${club.shaftMaterial} · ${flexName}`;
}

export function getNextAvailableSlotId(clubs: BagClubItem[]): number {
  const used = new Set(clubs.map((c) => c.slotId));
  for (let id = 1; id <= 14; id += 1) {
    if (!used.has(id)) return id;
  }
  const maxId = clubs.reduce((m, c) => Math.max(m, c.slotId), 14);
  return maxId + 1;
}

export function formatGpioBits(slotId: number): string {
  return Math.max(1, Math.min(15, slotId)).toString(2).padStart(4, "0");
}

/**
 * Computes real per-club averages strictly from recorded non-dry shots for that club slot.
 * Never fabricates ball-flight metrics for video-only shots (carryDistanceM === 0).
 */
/** New random club identity (local only). */
export function newClubId(): string {
  return `club-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Stored clubs from earlier builds get an identity once; their slot-only shots no longer attach to them. */
export function withClubIds(clubs: BagClubItem[]): BagClubItem[] {
  return clubs.map((c) => (c.clubId ? c : { ...c, clubId: newClubId() }));
}

/**
 * Averages of the shots hit with this club. Shots are matched by `clubId`; a shot without one
 * (recorded before club identities, or demo data) is never attributed to a club — slot numbers
 * are reused when the bag changes, so matching on them showed another club's distances.
 */
export function computeClubAverageMetrics(
  club: Pick<BagClubItem, "slotId" | "clubId">,
  shots: MobileShot[]
): ClubAverageMetrics {
  const matching = shots.filter((s) => !s.isDrySwing && !!s.clubId && s.clubId === club.clubId);
  if (matching.length === 0) {
    return {
      shotCount: 0,
      avgCarryM: null,
      avgClubSpeedMph: null,
      avgTempoRatio: null,
      dispersionM: null,
    };
  }

  const carryVals = matching
    .map((s) => (s.tourNormalizedCarryM > 0 ? s.tourNormalizedCarryM : s.carryDistanceM))
    .filter((v) => v > 0);
  const speedVals = matching.map((s) => s.clubSpeedMph).filter((v) => v > 0);
  const tempoVals = matching.map((s) => s.tempoRatio).filter((v) => v > 0);
  const dispVals = matching
    .filter((s) => s.telemetryMode !== "video_only" && (s.carryDistanceM > 0 || s.tourNormalizedCarryM > 0))
    .map((s) => Math.abs(s.lateralDispersionM));

  const mean = (arr: number[]) =>
    arr.length === 0 ? null : Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1));

  const tempoMean =
    tempoVals.length === 0
      ? null
      : Number((tempoVals.reduce((a, b) => a + b, 0) / tempoVals.length).toFixed(2));

  return {
    shotCount: matching.length,
    avgCarryM: mean(carryVals),
    avgClubSpeedMph: mean(speedVals),
    avgTempoRatio: tempoMean,
    dispersionM: mean(dispVals),
  };
}


function editDistance(a: string, b: string): number {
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

/** Brands available in the embedded catalog, in catalog order. */
export const CATALOG_BRANDS: string[] = [...new Set(OFFLINE_CLUB_CATALOG.map((p) => p.brand))];

/**
 * Catalog search tolerant to typos: every query term must match a word of the preset —
 * substring, ≤ 1 edit for terms of 4–5 letters, ≤ 2 edits from 6 letters ("muzino" → Mizuno,
 * "titlest" → Titleist). Results where terms equal whole words ("7" = "7i"/"Fer 7") rank first.
 */
export function searchCatalog(query: string, limit = 10): OfflineClubPreset[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const scored: Array<{ p: OfflineClubPreset; score: number; i: number }> = [];
  OFFLINE_CLUB_CATALOG.forEach((item, i) => {
    const hay = `${item.brand} ${item.model} ${item.name} ${item.code} ${item.loftDeg}°`.toLowerCase();
    const words = hay.split(/[\s\-·]+/).filter(Boolean);
    let score = 0;
    for (const t of terms) {
      const maxEdits = t.length >= 6 ? 2 : t.length >= 4 ? 1 : 0;
      if (words.some((w) => w === t || w === `${t}i` || w === `${t}°`)) score += 2;
      else if (hay.includes(t)) score += 1;
      else if (maxEdits > 0 && words.some((w) => editDistance(t, w) <= maxEdits)) score += 1;
      else return;
    }
    scored.push({ p: item, score, i });
  });
  return scored
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.p);
}

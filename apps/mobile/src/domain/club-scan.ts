/**
 * Club recognition from on-device OCR text (spec 03 · REQ-BAG-003 / REQ-BAG-004 / REQ-BAG-005).
 *
 * Input: raw text lines read by ML Kit / Apple Vision on the club head (sole engraving) or
 * on the shaft label. Output: per-field values, each tagged with a confidence ∈ [0, 1] and
 * a source. A field is ONLY present when it was read in the text or resolved from the
 * embedded catalog — nothing is invented. Fields below CONFIRM_THRESHOLD must be
 * confirmed by the golfer with 1-tap buttons (REQ-BAG-004).
 */
import { BRAND_ALIASES, CLUB_FAMILIES, type ClubFamilySpec } from "./club-catalog-data.ts";
import {
  clubNameForCode,
  OFFLINE_CLUB_CATALOG,
  type ClubCategory,
  type OfflineClubPreset,
  type ShaftFlex,
  type ShaftMaterial,
} from "./club-catalog.ts";

export const CONFIRM_THRESHOLD = 0.85;

/** "ocr" = read in the image; "catalog" = factory spec of the recognised model; "catalog_stock" = stock shaft of that model (the golfer's may differ). */
export type ScanFieldSource = "ocr" | "catalog" | "catalog_stock";

export interface ScanField<T> {
  value: T;
  confidence: number;
  source: ScanFieldSource;
}

export interface ClubScanFields {
  brand?: ScanField<string>;
  model?: ScanField<string>;
  category?: ScanField<ClubCategory>;
  code?: ScanField<string>;
  name?: ScanField<string>;
  loftDeg?: ScanField<number>;
  lengthIn?: ScanField<number>;
  lieDeg?: ScanField<number>;
  shaftModel?: ScanField<string>;
  shaftMaterial?: ScanField<ShaftMaterial>;
  shaftFlex?: ScanField<ShaftFlex>;
}

export interface ClubScanResult {
  rawText: string;
  matchKind: "exact_model" | "brand_only" | "none";
  familyId?: string;
  presetId?: string;
  /** Other plausible catalog heads (e.g. GT2 fairway 21° vs GT2 hybrid 21°). */
  alternatives: OfflineClubPreset[];
  fields: ClubScanFields;
}

/* ───────────────────────────── text normalisation ───────────────────────────── */

/** Collapses common OCR glyph confusions on engraved metal (O↔0, I/L↔1, S↔5, B↔8, Z↔2). */
export function canonOcr(s: string): string {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/S/g, "5")
    .replace(/B/g, "8")
    .replace(/Z/g, "2");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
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

interface Tokens {
  /** Upper-case alphanumeric tokens, split on anything else ("ST-Z 230" → ST, Z, 230). */
  words: string[];
  /** canonOcr of every word and of every pair of adjacent words ("TSR 3" → "T5R3"). */
  canon: Set<string>;
  upper: string;
}

function tokenize(text: string): Tokens {
  const upper = text.toUpperCase();
  const words = upper.split(/[^A-Z0-9]+/).filter(Boolean);
  const canon = new Set<string>();
  words.forEach((w, i) => {
    canon.add(canonOcr(w));
    if (i + 1 < words.length) canon.add(canonOcr(w + words[i + 1]));
  });
  return { words, canon, upper };
}

/** Exact canonical match, or 1 edit for keys of ≥ 5 chars. Returns 1 (exact), 0.9 (fuzzy) or 0. */
function keyMatch(tokens: Tokens, key: string): number {
  const k = canonOcr(key);
  if (tokens.canon.has(k)) return 1;
  if (k.length >= 5) {
    for (const t of tokens.canon) if (Math.abs(t.length - k.length) <= 1 && levenshtein(t, k) <= 1) return 0.9;
  }
  return 0;
}

/* ───────────────────────────── field extractors ───────────────────────────── */

/** Every brand read in the text (a sweep can pick up a stray brand word; none is dropped). */
function detectBrands(tokens: Tokens): Map<string, number> {
  const found = new Map<string, number>();
  for (const { brand, tokens: aliases } of BRAND_ALIASES) {
    for (const a of aliases) {
      let s = keyMatch(tokens, a);
      // Glued engravings ("MizunoPro", "TitleistT100"): brand as a token prefix.
      if (s === 0 && a.length >= 4) {
        const k = canonOcr(a);
        for (const t of tokens.canon) if (t.length > k.length && t.startsWith(k)) s = 0.9;
      }
      if (s > (found.get(brand) ?? 0)) found.set(brand, s);
    }
  }
  return found;
}

function bestBrand(found: Map<string, number>): { brand: string; score: number } | null {
  let best: { brand: string; score: number } | null = null;
  for (const [brand, score] of found) if (!best || score > best.score) best = { brand, score };
  return best;
}

/** Lofts explicitly written: "10.5°", "56°", Vokey "54.10" / "56-12" (loft.bounce), "LOFT 9". */
function readLofts(upper: string): number[] {
  const out: number[] = [];
  const push = (v: number) => {
    if (v >= 2 && v <= 64 && !out.includes(v)) out.push(v);
  };
  for (const m of upper.matchAll(/(\d{1,2}(?:[.,]\d)?)\s*°/g)) push(Number(m[1].replace(",", ".")));
  for (const m of upper.matchAll(/\b(4[4-9]|5\d|6[0-4])\s*[.\-·]\s*(\d{2})\b/g)) push(Number(m[1])); // wedge loft.bounce
  for (const m of upper.matchAll(/\b(\d{1,2}[.,]5)\b/g)) {
    const v = Number(m[1].replace(",", "."));
    if (v >= 8) push(v); // 10.5, 16.5 — never a Project X "6.5" flex code
  }
  return out;
}

/** Club codes as engraved on irons/wedges/hybrids: "7", "7I", "#7", "P", "PW", "A", "AW", "G", "GW", "U", "UW", "3H". */
function readCodes(words: string[]): string[] {
  const out: string[] = [];
  for (const w of words) {
    let m = w.match(/^([3-9])I?$/);
    if (m) out.push(`${m[1]}i`);
    m = w.match(/^([2-6])H$/);
    if (m) out.push(`${m[1]}H`);
    m = w.match(/^([3579])W$/);
    if (m) out.push(`${m[1]}W`);
    // Lone letters (P, A, G, U) are not accepted: on-device OCR reads stray single letters from
    // shaft labels and logos (a lone "A" on a Modus3 label became « AW », recording 2026-12-01).
    if (w === "PW") out.push("PW");
    if (w === "AW") out.push("AW");
    if (w === "GW") out.push("GW");
    if (w === "UW") out.push("UW");
  }
  return out;
}

interface ShaftRead {
  model?: string;
  material?: ShaftMaterial;
  flex?: ShaftFlex;
  /** Flex taken from a lone letter next to a recognised shaft label (less certain). */
  flexLoneLetter?: boolean;
}

const STEEL_SHAFTS: Array<[RegExp, string]> = [
  [/DYNAMIC\s*GOLD|\bDG\b/, "True Temper Dynamic Gold"],
  [/\bAMT\b/, "True Temper AMT"],
  [/ELEVATE/, "True Temper Elevate"],
  [/\bKBS\b/, "KBS"],
  [/MODUS|N\.?\s*S\.?\s*PRO/, "Nippon N.S. Pro Modus3"],
  [/PROJECT\s*X(?!\s*(LS|HZRDUS|CYPHER|DENALI|RDX))/, "Project X"],
  [/\bZ-?Z\s*115|\bAWT\b/, "Ping steel"],
  [/STEPLESS/, "Stepless Steel"],
];
const GRAPHITE_SHAFTS: Array<[RegExp, string]> = [
  [/VENTUS/, "Fujikura Ventus"],
  [/HZRDUS/, "Project X HZRDUS"],
  [/TENSEI/, "Mitsubishi Tensei"],
  [/DIAMANA/, "Mitsubishi Diamana"],
  [/KAI.?LI/, "Mitsubishi Kai'li"],
  [/\bALTA\b/, "Ping Alta"],
  [/SPEEDER/, "Fujikura Speeder"],
  [/CYPHER/, "Project X Cypher"],
  [/DENALI/, "Project X Denali"],
  [/TOUR\s*AD/, "Graphite Design Tour AD"],
  [/HELIUM/, "UST Mamiya Helium"],
  [/RECOIL/, "UST Mamiya Recoil"],
  [/ASCENT|ALDILA/, "Aldila"],
  [/GRAPHITE/, "Graphite"],
];

function readShaft(upper: string): ShaftRead {
  const res: ShaftRead = {};
  for (const [re, name] of GRAPHITE_SHAFTS) if (re.test(upper)) { res.model = name; res.material = "Graphite"; break; }
  if (!res.material) for (const [re, name] of STEEL_SHAFTS) if (re.test(upper)) { res.model = name; res.material = "Acier"; break; }

  // Flex — only from unambiguous shaft markings (a lone "S" can be a Vokey grind).
  const dg = upper.match(/\b([RSX])\s*(100|200|300|400)\b/);
  if (dg) {
    res.flex = dg[1] as ShaftFlex;
    if (res.model?.startsWith("True Temper")) res.model = `${res.model} ${dg[1]}${dg[2]}`;
  }
  if (!res.flex) {
    const px = upper.match(/PROJECT\s*X[^0-9]*(5[.,]0|5[.,]5|6[.,]0|6[.,]5|7[.,]0)/);
    if (px) res.flex = ({ "5.0": "A", "5.5": "R", "6.0": "S", "6.5": "X", "7.0": "X" } as Record<string, ShaftFlex>)[px[1].replace(",", ".")];
  }
  if (!res.flex) {
    const word = upper.match(/\b(X-?STIFF|EXTRA\s*STIFF|STIFF|REGULAR|SENIOR|LADIES|TX)\b/);
    if (word) {
      const w = word[1].replace(/\s|-/g, "");
      res.flex = w === "XSTIFF" || w === "EXTRASTIFF" || w === "TX" ? "X" : w === "STIFF" ? "S" : w === "REGULAR" ? "R" : w === "SENIOR" ? "A" : "L";
    }
  }
  if (!res.flex) {
    // "FLEX S", "FLEX: R", and how engraved/printed labels are actually read:
    // "FIEX S", "FiexS", "RIEX S", "F1EX S", "1040FIEX S" (L↔I↔1, F↔R/P/E, E↔C).
    const tagged = upper.match(/[FRPE]?[LI1|][EC]X\s*[:\-]?\s*([LARSX])(?![A-Z])/);
    if (tagged) res.flex = tagged[1] as ShaftFlex;
  }
  if (!res.flex && res.model) {
    // Modus / KBS / Dynamic Gold labels often print the flex as a lone letter. Only once a shaft
    // label was recognised (a lone "S" on a bare head can be a Vokey grind), and only R/S/X
    // (a lone "A" or "L" is also an approach-wedge or lob-wedge engraving).
    if (/(^|\n)\s*[RSX]\s*(\n|$)/.test(upper)) {
      const lone = upper.match(/(?:^|\n)\s*([RSX])\s*(?=\n|$)/);
      if (lone) {
        res.flex = lone[1] as ShaftFlex;
        res.flexLoneLetter = true;
      }
    }
  }
  if (!res.flex && res.material === "Graphite") {
    const g = upper.match(/\b[4-8]\d?\s*-?\s*([LARSX])\b/); // "6-S", "6S", "55 R", "60 X"
    if (g) res.flex = g[1] as ShaftFlex;
  }
  return res;
}

/** Shaft model / material / flex read from free text (typed shaft name or OCR), REQ-BAG-010. */
export function readShaftText(text: string): { model?: string; material?: ShaftMaterial; flex?: ShaftFlex } {
  const r = readShaft(text.toUpperCase());
  return { model: r.model, material: r.material, flex: r.flex };
}

/* ───────────────────────────── family & head resolution ───────────────────────────── */

function familyKeyScore(tokens: Tokens, family: ClubFamilySpec): number {
  let sum = 0;
  for (const k of family.ocrKeys) {
    const s = keyMatch(tokens, k);
    if (s === 0) return 0; // every key is required
    sum += s;
  }
  return sum / family.ocrKeys.length;
}

function headsOf(familyId: string): OfflineClubPreset[] {
  return OFFLINE_CLUB_CATALOG.filter((p) => p.familyId === familyId);
}

function resolveHead(heads: OfflineClubPreset[], codes: string[], lofts: number[]): OfflineClubPreset | null {
  for (const loft of lofts) {
    const h = heads.find((p) => Math.abs(p.loftDeg - loft) < 0.26);
    if (h) return h;
  }
  for (const code of codes) {
    const h = heads.find((p) => p.code.toUpperCase() === code.toUpperCase());
    if (h) return h;
  }
  if (heads.length === 1) return heads[0]; // putters / single-loft models
  return null;
}

/**
 * Club number read without a resolved catalog head (unknown model, or model not read yet):
 * "6" on the sole still means « Fer 6 ». Kept below CONFIRM_THRESHOLD unless the editor is on
 * an iron, so the golfer confirms it with one tap (REQ-BAG-004). Loft stays to be confirmed.
 */
function addCodeOnly(fields: ClubScanFields, codes: string[], categoryHint?: ClubCategory): void {
  const code = codes[0];
  if (!code || fields.code) return;
  const category: ClubCategory = /^(PW|AW|GW|UW)$/.test(code)
    ? "wedge"
    : code.endsWith("H")
      ? "wood"
      : code.endsWith("W")
        ? "wood"
        : "iron";
  const conf = categoryHint === category || (categoryHint === "iron" && category === "wedge") ? 0.88 : 0.8;
  fields.code = { value: code, confidence: conf, source: "ocr" };
  fields.name = { value: clubNameForCode(code), confidence: conf, source: "ocr" };
  if (!fields.category || fields.category.confidence < conf) fields.category = { value: category, confidence: conf, source: "ocr" };
}

/**
 * Parses one OCR reading. `categoryHint` is the category currently selected in the editor
 * (used only to break ties between families sharing the same engraving, e.g. GT2 fairway vs hybrid).
 */
export function matchClubFromOcr(lines: string[] | string, categoryHint?: ClubCategory): ClubScanResult {
  const rawText = Array.isArray(lines) ? lines.join("\n") : lines;
  const tokens = tokenize(rawText);
  const brands = detectBrands(tokens);
  const lofts = readLofts(tokens.upper);
  // Numbers that are lofts ("10.5°", "54.10", "56°") must not be re-read as iron numbers.
  const codes = readCodes(
    tokens.upper
      .replace(/\d{1,2}\s*[.,\-·]\s*\d{1,2}|\d{1,2}\s*°/g, " ")
      .split(/[^A-Z0-9]+/)
      .filter(Boolean)
  );
  const shaft = readShaft(tokens.upper);
  const fields: ClubScanFields = {};

  if (shaft.model) fields.shaftModel = { value: shaft.model, confidence: 0.9, source: "ocr" };
  if (shaft.material) fields.shaftMaterial = { value: shaft.material, confidence: 0.95, source: "ocr" };
  if (shaft.flex) fields.shaftFlex = { value: shaft.flex, confidence: shaft.flexLoneLetter ? 0.86 : 0.9, source: "ocr" };
  if (lofts.length > 0) fields.loftDeg = { value: lofts[0], confidence: 0.9, source: "ocr" };

  // Rank families: all OCR keys found; brand agreement and a resolvable head weigh in.
  const ranked = CLUB_FAMILIES.map((family) => {
    const keyScore = familyKeyScore(tokens, family);
    if (keyScore === 0) return null;
    if (brands.size > 0 && !brands.has(family.brand)) return null;
    const head = resolveHead(headsOf(family.id), codes, lofts);
    const score =
      keyScore * 2 +
      family.ocrKeys.length * 0.5 +
      (head ? 3 : 0) +
      (brands.has(family.brand) ? 1 : 0) +
      (categoryHint && head?.category === categoryHint ? 1.5 : 0);
    return { family, head, keyScore, score };
  })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  if (!best) {
    const brand = bestBrand(brands);
    if (brand) fields.brand = { value: brand.brand, confidence: brand.score >= 1 ? 0.95 : 0.86, source: "ocr" };
    addCodeOnly(fields, codes, categoryHint);
    return { rawText, matchKind: brand ? "brand_only" : "none", alternatives: [], fields };
  }
  const brand = brands.has(best.family.brand) ? { brand: best.family.brand, score: brands.get(best.family.brand)! } : null;

  const modelConf = (best.keyScore >= 1 ? 0.95 : 0.87) * (brand ? 1 : 0.95);
  fields.brand = { value: best.family.brand, confidence: brand ? Math.max(0.9, modelConf) : modelConf, source: brand ? "ocr" : "catalog" };
  fields.model = { value: best.family.model, confidence: modelConf, source: "ocr" };

  const alternatives = ranked
    .slice(1)
    .filter((r) => r.head && Math.abs(r.score - best.score) < 1.6)
    .map((r) => r.head as OfflineClubPreset)
    .slice(0, 3);
  // An ambiguous family choice must be confirmed by the golfer.
  const ambiguity = alternatives.length > 0 ? 0.8 : 1;
  fields.model.confidence = Math.min(fields.model.confidence, ambiguity === 1 ? 1 : 0.8);

  if (best.head) {
    const h = best.head;
    const headConf = Math.min(modelConf, 0.93) * ambiguity;
    fields.category = { value: h.category, confidence: headConf, source: "catalog" };
    fields.code = { value: h.code, confidence: headConf, source: "catalog" };
    fields.name = { value: h.name, confidence: headConf, source: "catalog" };
    fields.loftDeg = { value: h.loftDeg, confidence: headConf, source: "catalog" };
    fields.lengthIn = { value: h.lengthIn, confidence: 0.9 * ambiguity, source: "catalog" };
    fields.lieDeg = { value: h.lieDeg, confidence: 0.9 * ambiguity, source: "catalog" };
    if (!fields.shaftModel) fields.shaftModel = { value: h.shaftModel, confidence: 0.6, source: "catalog_stock" };
    // Stock material is only a suggestion: aftermarket shafts are common (REQ-BAG-004 confirm).
    if (!fields.shaftMaterial) fields.shaftMaterial = { value: h.shaftMaterial, confidence: 0.7, source: "catalog_stock" };
  } else {
    fields.category = { value: best.family.category, confidence: 0.75, source: "catalog" };
    addCodeOnly(fields, codes, categoryHint ?? best.family.category);
  }

  return {
    rawText,
    matchKind: "exact_model",
    familyId: best.family.id,
    presetId: best.head?.id,
    alternatives,
    fields,
  };
}

/** Heads of the recognised family (for the 1-tap number picker when the number is not read). */
export function familyHeads(result: ClubScanResult | null): OfflineClubPreset[] {
  return result?.familyId ? headsOf(result.familyId) : [];
}

/**
 * The golfer picked the head (number) with one tap (REQ-BAG-004): fills the head fields from
 * the catalog as confirmed values. On-device OCR does not read a lone engraved digit on the sole.
 */
export function applyHeadChoice(result: ClubScanResult, presetId: string): ClubScanResult {
  const h = OFFLINE_CLUB_CATALOG.find((p) => p.id === presetId);
  if (!h) return result;
  const confirmed = 0.95;
  const fields: ClubScanFields = {
    ...result.fields,
    category: { value: h.category, confidence: confirmed, source: "catalog" },
    code: { value: h.code, confidence: confirmed, source: "catalog" },
    name: { value: h.name, confidence: confirmed, source: "catalog" },
    loftDeg: { value: h.loftDeg, confidence: confirmed, source: "catalog" },
    lengthIn: { value: h.lengthIn, confidence: 0.9, source: "catalog" },
    lieDeg: { value: h.lieDeg, confidence: 0.9, source: "catalog" },
  };
  if (!fields.shaftModel) fields.shaftModel = { value: h.shaftModel, confidence: 0.6, source: "catalog_stock" };
  if (!fields.shaftMaterial) fields.shaftMaterial = { value: h.shaftMaterial, confidence: 0.7, source: "catalog_stock" };
  return { ...result, presetId: h.id, alternatives: [], fields };
}

/**
 * Merges successive OCR readings of the same club (live camera loop, ~1 reading/s):
 * keeps the most confident value per field; a value read identically twice gains confidence.
 */
export function mergeScanResults(prev: ClubScanResult | null, next: ClubScanResult): ClubScanResult {
  if (!prev) return next;
  // A different model resolved with higher confidence replaces the previous one entirely.
  if (prev.familyId && next.familyId && prev.familyId !== next.familyId) {
    const pc = prev.fields.model?.confidence ?? 0;
    const nc = next.fields.model?.confidence ?? 0;
    return nc > pc ? next : prev;
  }
  const fields: ClubScanFields = { ...prev.fields };
  (Object.keys(next.fields) as Array<keyof ClubScanFields>).forEach((key) => {
    const a = prev.fields[key] as ScanField<unknown> | undefined;
    const b = next.fields[key] as ScanField<unknown> | undefined;
    if (!b) return;
    if (!a) {
      (fields as Record<string, unknown>)[key] = b;
    } else if (a.value === b.value) {
      const source: ScanFieldSource =
        a.source === "ocr" || b.source === "ocr" ? "ocr" : a.source === "catalog" || b.source === "catalog" ? "catalog" : "catalog_stock";
      const stock = source === "catalog_stock";
      (fields as Record<string, unknown>)[key] = {
        value: a.value,
        source,
        confidence: stock ? Math.max(a.confidence, b.confidence) : Math.min(0.99, Math.max(a.confidence, b.confidence) + 0.03),
      };
    } else if (b.confidence > a.confidence) {
      (fields as Record<string, unknown>)[key] = b;
    }
  });
  return {
    rawText: next.rawText,
    matchKind: next.matchKind === "exact_model" || prev.matchKind !== "exact_model" ? next.matchKind : prev.matchKind,
    familyId: next.familyId ?? prev.familyId,
    presetId: next.presetId ?? prev.presetId,
    alternatives: next.alternatives.length > 0 ? next.alternatives : prev.alternatives,
    fields,
  };
}

/** Fields required to save a club that are missing or below CONFIRM_THRESHOLD (REQ-BAG-004). */
export const REQUIRED_SCAN_FIELDS = ["brand", "model", "category", "loftDeg", "shaftMaterial", "shaftFlex"] as const;

export function fieldsToConfirm(result: ClubScanResult | null): Array<(typeof REQUIRED_SCAN_FIELDS)[number]> {
  return REQUIRED_SCAN_FIELDS.filter((k) => {
    const f = result?.fields[k];
    return !f || f.confidence < CONFIRM_THRESHOLD;
  });
}

/** Identity is settled (auto-advance, REQ-BAG-003): model + head resolved above threshold. */
export function isIdentityConfident(result: ClubScanResult | null): boolean {
  if (!result) return false;
  const f = result.fields;
  return (["brand", "model", "category", "loftDeg"] as const).every((k) => (f[k]?.confidence ?? 0) >= CONFIRM_THRESHOLD);
}

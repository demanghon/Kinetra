/**
 * Reference launch monitor import & pairing (REQ-SIM-006, ADR-0009) — pure logic.
 *
 * 1. Trackman-style CSV export, tolerant to locale: `,` `;` or tab separators, `sep=` hint line,
 *    decimal comma, units in the header (`Club Speed [mph]`, `Carry (yds)`) or in a separate
 *    unit row, header variants (EN/FR). EVERY column is kept as `{ value, unit }` under its raw
 *    header name — nothing is dropped (`reference_shot.values`).
 * 2. Manual entry of key parameters.
 * 3. Screen photo OCR lines → parameter/value pairs with a confidence (the golfer confirms).
 * 4. Pairing of reference shots with Kinetra swings by timestamp (unknown clock offset between the
 *    launch monitor and the phone is estimated by voting) and order, with orphan / extra detection.
 */
import type { ReferenceShotRecord, ReferenceValue } from "./capture-bundle.ts";

// ---------------------------------------------------------------------------------------------
// Units & canonical parameters
// ---------------------------------------------------------------------------------------------

/** Canonical unit tokens; anything else is kept verbatim. */
const UNIT_ALIASES: Record<string, string> = {
  mph: "mph",
  "mi/h": "mph",
  kmh: "km/h",
  "km/h": "km/h",
  kph: "km/h",
  "m/s": "m/s",
  mps: "m/s",
  m: "m",
  meter: "m",
  meters: "m",
  metres: "m",
  yd: "yd",
  yds: "yd",
  yard: "yd",
  yards: "yd",
  ft: "ft",
  feet: "ft",
  in: "in",
  inch: "in",
  cm: "cm",
  mm: "mm",
  deg: "deg",
  "°": "deg",
  degrees: "deg",
  degree: "deg",
  rpm: "rpm",
  "tr/min": "rpm",
  s: "s",
  sec: "s",
  ms: "ms",
  "%": "%",
};

export function normalizeUnit(raw: string): string | null {
  const t = raw.trim().replace(/^[\[(]|[\])]$/g, "").trim().toLowerCase();
  if (!t) return null;
  return UNIT_ALIASES[t] ?? null;
}

export type CanonicalParam =
  | "shot_number"
  | "shot_time"
  | "club"
  | "club_speed"
  | "ball_speed"
  | "smash_factor"
  | "launch_angle"
  | "launch_direction"
  | "spin_rate"
  | "spin_axis"
  | "carry"
  | "total"
  | "side"
  | "height"
  | "attack_angle"
  | "club_path"
  | "face_angle"
  | "face_to_path"
  | "dynamic_loft"
  | "spin_loft"
  | "swing_plane"
  | "swing_direction"
  | "low_point"
  | "landing_angle"
  | "hang_time"
  | "impact_offset"
  | "impact_height"
  | "normalized";

/** Header / screen label variants (lower-case, punctuation-stripped) → canonical parameter. */
const PARAM_ALIASES: Array<[CanonicalParam, string[]]> = [
  ["shot_number", ["shot", "shot no", "shot number", "shot #", "no", "#", "coup", "n° coup", "numero", "stroke"]],
  ["shot_time", ["date", "time", "timestamp", "date time", "datetime", "heure", "date heure"]],
  ["club", ["club", "club type", "clubtype"]],
  ["club_speed", ["club speed", "clubspeed", "club head speed", "vitesse club", "vitesse de club", "club spd"]],
  ["ball_speed", ["ball speed", "ballspeed", "vitesse balle", "vitesse de balle", "ball spd"]],
  ["smash_factor", ["smash factor", "smash", "smash fac", "smashfactor"]],
  ["launch_angle", ["launch angle", "launch ang", "vertical launch", "angle de lancement", "launch v"]],
  ["launch_direction", ["launch direction", "launch dir", "horizontal launch", "direction de lancement", "launch h"]],
  ["spin_rate", ["spin rate", "spin", "total spin", "backspin", "taux de spin", "spinrate"]],
  ["spin_axis", ["spin axis", "axe de spin", "spinaxis"]],
  ["carry", ["carry", "carry distance", "carry flat", "distance carry", "carry dist"]],
  ["total", ["total", "total distance", "total flat", "distance totale", "total dist"]],
  ["side", ["side", "carry side", "side carry", "offline", "écart latéral", "ecart lateral", "lateral"]],
  ["height", ["height", "max height", "apex", "hauteur", "hauteur max"]],
  ["attack_angle", ["attack angle", "attack ang", "angle of attack", "aoa", "angle d'attaque", "angle d attaque"]],
  ["club_path", ["club path", "path", "chemin de club", "chemin club"]],
  ["face_angle", ["face angle", "face ang", "angle de face", "face"]],
  ["face_to_path", ["face to path", "face to pth", "ftp", "face path", "face/path"]],
  ["dynamic_loft", ["dynamic loft", "dyn loft", "dyn. loft", "loft dynamique"]],
  ["spin_loft", ["spin loft", "spinloft"]],
  ["swing_plane", ["swing plane", "plan de swing"]],
  ["swing_direction", ["swing direction", "swing dir", "direction de swing"]],
  ["low_point", ["low point", "low point distance", "point bas"]],
  ["landing_angle", ["landing angle", "land ang", "angle d'atterrissage", "descent angle"]],
  ["hang_time", ["hang time", "flight time", "temps de vol"]],
  ["impact_offset", ["impact offset", "face impact lateral", "impact lateral"]],
  ["impact_height", ["impact height", "face impact vertical", "impact vertical"]],
  ["normalized", ["normalized", "normalised", "normalization", "normalisation", "normalisé", "normalise"]],
];

function simplifyLabel(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\[(][^\])]*[\])]/g, " ") // drop "[mph]" / "(yds)"
    .replace(/[_.:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ALIAS_INDEX = new Map<string, CanonicalParam>();
for (const [param, aliases] of PARAM_ALIASES) {
  for (const a of aliases) ALIAS_INDEX.set(simplifyLabel(a), param);
}

export function canonicalParam(rawLabel: string): CanonicalParam | null {
  const s = simplifyLabel(rawLabel);
  return ALIAS_INDEX.get(s) ?? ALIAS_INDEX.get(s.replace(/ /g, "")) ?? null;
}

/** Display name + default unit for the manual entry form and the OCR screen. */
export const KEY_PARAMS: Array<{ param: CanonicalParam; label: string; unit: string; units: string[] }> = [
  { param: "club_speed", label: "Vitesse club", unit: "mph", units: ["mph", "km/h", "m/s"] },
  { param: "ball_speed", label: "Vitesse balle", unit: "mph", units: ["mph", "km/h", "m/s"] },
  { param: "smash_factor", label: "Smash factor", unit: "", units: [""] },
  { param: "launch_angle", label: "Angle de lancement", unit: "deg", units: ["deg"] },
  { param: "launch_direction", label: "Direction de lancement", unit: "deg", units: ["deg"] },
  { param: "spin_rate", label: "Spin", unit: "rpm", units: ["rpm"] },
  { param: "spin_axis", label: "Axe de spin", unit: "deg", units: ["deg"] },
  { param: "carry", label: "Carry", unit: "m", units: ["m", "yd"] },
  { param: "total", label: "Total", unit: "m", units: ["m", "yd"] },
  { param: "side", label: "Écart latéral", unit: "m", units: ["m", "yd", "ft"] },
  { param: "height", label: "Hauteur max", unit: "m", units: ["m", "yd", "ft"] },
  { param: "attack_angle", label: "Angle d'attaque", unit: "deg", units: ["deg"] },
  { param: "club_path", label: "Chemin de club", unit: "deg", units: ["deg"] },
  { param: "face_angle", label: "Angle de face", unit: "deg", units: ["deg"] },
  { param: "face_to_path", label: "Face / chemin", unit: "deg", units: ["deg"] },
  { param: "dynamic_loft", label: "Loft dynamique", unit: "deg", units: ["deg"] },
];

/** Default unit when the header carries none (Trackman conventions). */
const DEFAULT_UNIT: Partial<Record<CanonicalParam, string>> = {
  smash_factor: "",
  spin_rate: "rpm",
  launch_angle: "deg",
  launch_direction: "deg",
  spin_axis: "deg",
  attack_angle: "deg",
  club_path: "deg",
  face_angle: "deg",
  face_to_path: "deg",
  dynamic_loft: "deg",
  spin_loft: "deg",
  swing_plane: "deg",
  swing_direction: "deg",
  landing_angle: "deg",
  hang_time: "s",
};

/** SI conversion for comparisons (speeds → m/s, distances → m). Unknown units → null. */
export function toSi(value: number, unit: string): { value: number; unit: string } | null {
  switch (unit) {
    case "mph":
      return { value: value * 0.44704, unit: "m/s" };
    case "km/h":
      return { value: value / 3.6, unit: "m/s" };
    case "m/s":
    case "m":
    case "deg":
    case "rpm":
    case "s":
      return { value, unit };
    case "yd":
      return { value: value * 0.9144, unit: "m" };
    case "ft":
      return { value: value * 0.3048, unit: "m" };
    case "in":
      return { value: value * 0.0254, unit: "m" };
    case "cm":
      return { value: value / 100, unit: "m" };
    case "mm":
      return { value: value / 1000, unit: "m" };
    case "ms":
      return { value: value / 1000, unit: "s" };
    case "":
      return { value, unit: "" };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Number & date parsing
// ---------------------------------------------------------------------------------------------

/**
 * Locale-tolerant number: "94.3", "94,3", "1 234,5", "1,234.5", "-2.1", "2.1 R" / "R2.1" / "2.1L"
 * (Trackman direction suffix: R = +, L = −; also "I-O"/"O-I" for paths are kept as strings
 * by the caller). Returns null when the text is not a number.
 */
export function parseLocaleNumber(raw: string, decimalComma = false): number | null {
  let t = raw.trim().replace(/[  ]/g, " ");
  if (!t || t === "-" || t === "—") return null;
  let sign = 1;
  const dir = /^([LRUD])\s*([-+]?[\d.,\s]+)$|^([-+]?[\d.,\s]+?)\s*([LRUD])$/i.exec(t);
  if (dir) {
    const letter = (dir[1] ?? dir[4]).toUpperCase();
    t = (dir[2] ?? dir[3]).trim();
    if (letter === "L" || letter === "D") sign = -1;
  }
  t = t.replace(/\s+/g, "");
  if (!/^[-+]?(\d+([.,]\d+)*|[.,]\d+)$/.test(t)) return null;
  const lastDot = t.lastIndexOf(".");
  const lastComma = t.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // both present: the last one is the decimal separator
    t = lastComma > lastDot ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const commas = (t.match(/,/g) ?? []).length;
    const decimals = t.length - lastComma - 1;
    // "94,3" → decimal; "1,234" in a decimal-point file → thousands
    t = commas === 1 && (decimalComma || decimals !== 3) ? t.replace(",", ".") : t.replace(/,/g, "");
  } else if (lastDot >= 0 && decimalComma) {
    const dots = (t.match(/\./g) ?? []).length;
    const decimals = t.length - lastDot - 1;
    if (dots > 1 || decimals === 3) t = t.replace(/\./g, ""); // "1.234" thousands in a decimal-comma file
  }
  const n = Number(t);
  return Number.isFinite(n) ? sign * n : null;
}

/**
 * Date/time: ISO ("2026-11-28 14:03:22", "2026-11-28T14:03:22Z"), "28/11/2026 14:03:22",
 * "11/28/2026 2:03:22 PM", "28.11.2026 14:03". Local time unless an offset is given.
 * `dayFirst` breaks the dd/mm vs mm/dd ambiguity (European export ⇒ true).
 */
export function parseShotTime(raw: string, dayFirst = true): Date | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(t)) {
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const m = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})[ T,]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,3}))?)?\s*(AM|PM)?$/i.exec(t);
  if (!m) return null;
  let year: number, month: number, day: number;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  if (m[1].length === 4) {
    year = a;
    month = b;
    day = c;
  } else {
    year = c < 100 ? 2000 + c : c;
    if (a > 12) [day, month] = [a, b];
    else if (b > 12) [month, day] = [a, b];
    else if (dayFirst) [day, month] = [a, b];
    else [month, day] = [a, b];
  }
  let hours = Number(m[4]);
  const ampm = m[8]?.toUpperCase();
  if (ampm === "PM" && hours < 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;
  const ms = m[7] ? Number(m[7].padEnd(3, "0")) : 0;
  const d = new Date(year, month - 1, day, hours, Number(m[5]), Number(m[6] ?? 0), ms);
  if (Number.isNaN(d.getTime()) || d.getMonth() !== month - 1) return null;
  return d;
}

// ---------------------------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------------------------

export interface ParsedRefShot {
  /** Stable key inside the import (row number). */
  key: string;
  shotNumber: number | null;
  shotTime: string | null; // ISO
  club: string | null;
  values: Record<string, ReferenceValue>;
}

export interface CsvColumn {
  raw: string;
  param: CanonicalParam | null;
  unit: string;
}

export interface CsvImportResult {
  delimiter: string;
  decimalComma: boolean;
  normalized: boolean | null;
  columns: CsvColumn[];
  shots: ParsedRefShot[];
  warnings: string[];
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function countOutsideQuotes(line: string, ch: string): number {
  let n = 0;
  let quoted = false;
  for (const c of line) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === ch) n++;
  }
  return n;
}

function detectDelimiter(headerLine: string): string {
  const candidates = [";", "\t", ","];
  let best = ",";
  let bestCount = 0;
  for (const c of candidates) {
    const n = countOutsideQuotes(headerLine, c);
    if (n > bestCount) {
      best = c;
      bestCount = n;
    }
  }
  return best;
}

function unitFromHeader(raw: string): string | null {
  const m = /[\[(]([^\])]+)[\])]\s*$/.exec(raw.trim());
  if (!m) return null;
  return normalizeUnit(m[1]) ?? m[1].trim();
}

function looksLikeUnitRow(cells: string[]): boolean {
  const nonEmpty = cells.filter((c) => c.trim() !== "");
  if (nonEmpty.length === 0) return false;
  const units = nonEmpty.filter((c) => normalizeUnit(c) !== null || /^[\[(].*[\])]$/.test(c.trim()));
  const numbers = nonEmpty.filter((c) => parseLocaleNumber(c) !== null);
  return numbers.length === 0 && units.length >= Math.max(1, Math.ceil(nonEmpty.length * 0.5));
}

function parseBoolish(raw: string): boolean | null {
  const t = raw.trim().toLowerCase();
  if (["yes", "oui", "true", "1", "on", "normalized", "normalisé"].includes(t)) return true;
  if (["no", "non", "false", "0", "off"].includes(t)) return false;
  return null;
}

/**
 * Parses a launch monitor CSV export. Unknown columns are kept verbatim (string values when not
 * numeric). Lines starting with `#` are comments; a leading `sep=;` line forces the delimiter;
 * `key;value` metadata lines before the header (e.g. `Normalized;Yes`) are read for normalization.
 */
export function parseLaunchMonitorCsv(text: string, opts: { dayFirst?: boolean } = {}): CsvImportResult {
  const warnings: string[] = [];
  const rawLines = text.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  let forced: string | null = null;
  let normalized: boolean | null = null;
  const lines: string[] = [];
  for (const l of rawLines) {
    const t = l.trim();
    if (!t || t.startsWith("#")) continue;
    const sep = /^"?sep=(.)"?$/i.exec(t);
    if (sep) {
      forced = sep[1];
      continue;
    }
    lines.push(l);
  }

  // Header = first line with ≥ 3 cells of which ≥ 2 are known parameters.
  let headerIdx = -1;
  let delimiter = forced ?? ",";
  for (let i = 0; i < lines.length; i++) {
    const d = forced ?? detectDelimiter(lines[i]);
    const cells = splitCsvLine(lines[i], d);
    const known = cells.filter((c) => canonicalParam(c) !== null).length;
    if (cells.length >= 3 && known >= 2) {
      headerIdx = i;
      delimiter = d;
      break;
    }
    // metadata line before the header
    if (cells.length >= 2 && canonicalParam(cells[0]) === "normalized") normalized = parseBoolish(cells[1]);
  }
  if (headerIdx < 0) {
    return { delimiter, decimalComma: false, normalized, columns: [], shots: [], warnings: ["En-tête introuvable (aucune colonne connue : Club Speed, Ball Speed, Carry…)"] };
  }

  const header = splitCsvLine(lines[headerIdx], delimiter);
  let dataStart = headerIdx + 1;
  let unitRow: string[] | null = null;
  if (dataStart < lines.length) {
    const cand = splitCsvLine(lines[dataStart], delimiter);
    if (looksLikeUnitRow(cand)) {
      unitRow = cand;
      dataStart += 1;
    }
  }

  const rows = lines.slice(dataStart).map((l) => splitCsvLine(l, delimiter)).filter((r) => r.some((c) => c !== ""));
  // Decimal comma: explicit with ';' / tab separators when values look like "94,3".
  const decimalComma = delimiter !== "," && rows.some((r) => r.some((c) => /^[-+]?\d+,\d+$/.test(c)));

  // De-duplicate header names (values are keyed by raw name, nothing must be overwritten).
  const seen = new Map<string, number>();
  const columns: CsvColumn[] = header.map((raw, i) => {
    let name = raw || `col_${i + 1}`;
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    if (n > 0) name = `${name} #${n + 1}`;
    const param = canonicalParam(raw);
    const unit =
      unitFromHeader(raw) ??
      (unitRow && unitRow[i] ? normalizeUnit(unitRow[i]) ?? unitRow[i].replace(/^[\[(]|[\])]$/g, "").trim() : null) ??
      (param ? DEFAULT_UNIT[param] : undefined) ??
      "";
    return { raw: name, param, unit };
  });

  const timeCols = columns.map((c, i) => (c.param === "shot_time" ? i : -1)).filter((i) => i >= 0);
  const shots: ParsedRefShot[] = [];
  rows.forEach((row, r) => {
    if (row.length !== columns.length) warnings.push(`Ligne ${dataStart + r + 1} : ${row.length} cellules pour ${columns.length} colonnes`);
    const values: Record<string, ReferenceValue> = {};
    let shotNumber: number | null = null;
    let club: string | null = null;
    columns.forEach((col, i) => {
      const cell = row[i] ?? "";
      const num = col.param === "shot_time" || col.param === "club" ? null : parseLocaleNumber(cell, decimalComma);
      values[col.raw] = { value: cell === "" ? null : num ?? cell, unit: col.unit };
      if (col.param === "shot_number" && num !== null) shotNumber = Math.round(num);
      if (col.param === "club" && cell) club = cell;
      if (col.param === "normalized" && cell) normalized = parseBoolish(cell) ?? normalized;
    });
    // Date and time may come as two columns ("Date", "Time").
    let shotTime: string | null = null;
    if (timeCols.length > 0) {
      const joined = timeCols.map((i) => row[i] ?? "").filter(Boolean).join(" ");
      const d = parseShotTime(joined, opts.dayFirst ?? decimalComma);
      if (d) shotTime = d.toISOString();
      else if (joined) warnings.push(`Ligne ${dataStart + r + 1} : date/heure illisible « ${joined} »`);
    }
    shots.push({ key: `row-${r + 1}`, shotNumber, shotTime, club, values });
  });

  return { delimiter, decimalComma, normalized, columns, shots, warnings };
}

/** Looks up a canonical parameter in a shot's raw values (first matching column). */
export function getParam(shot: Pick<ParsedRefShot, "values">, param: CanonicalParam): ReferenceValue | null {
  for (const [name, v] of Object.entries(shot.values)) if (canonicalParam(name) === param) return v;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Manual entry
// ---------------------------------------------------------------------------------------------

export interface ManualField {
  param: CanonicalParam;
  text: string;
  unit: string;
}

/** Builds a reference shot from the manual form; empty fields are skipped, invalid numbers reported. */
export function buildManualShot(
  fields: ManualField[],
  meta: { key: string; shotNumber: number | null; shotTime: string | null }
): { shot: ParsedRefShot; errors: string[] } {
  const values: Record<string, ReferenceValue> = {};
  const errors: string[] = [];
  for (const f of fields) {
    if (!f.text.trim()) continue;
    const n = parseLocaleNumber(f.text, true);
    const label = KEY_PARAMS.find((k) => k.param === f.param)?.label ?? f.param;
    if (n === null) errors.push(`${label} : « ${f.text} » n'est pas un nombre`);
    else values[f.param] = { value: n, unit: f.unit };
  }
  return { shot: { key: meta.key, shotNumber: meta.shotNumber, shotTime: meta.shotTime, club: null, values }, errors };
}

// ---------------------------------------------------------------------------------------------
// Screen photo OCR → parameter/value pairs
// ---------------------------------------------------------------------------------------------

export interface OcrLine {
  text: string;
  /** Bounding box in image pixels. */
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** ML Kit line confidence when available. */
  confidence?: number | null;
}

export interface OcrReading {
  param: CanonicalParam;
  label: string;
  value: number;
  unit: string;
  /** Combined OCR × layout confidence ∈ [0, 1]; the golfer confirms every value anyway. */
  confidence: number;
}

const VALUE_RE = /^([LRUD]?\s*[-+]?\d+(?:[.,]\d+)?\s*[LRUD]?)\s*([a-zA-Z°%/]+(?:\/[a-z]+)?)?$/i;

function splitValue(text: string): { value: number; unit: string | null } | null {
  const t = text.trim().replace(/\s+/g, " ");
  const m = VALUE_RE.exec(t);
  if (!m) return null;
  const value = parseLocaleNumber(m[1], m[1].includes(","));
  if (value === null) return null;
  return { value, unit: m[2] ? normalizeUnit(m[2]) ?? m[2] : null };
}

/**
 * Reads a photographed launch monitor screen: each parameter label is paired with the nearest
 * numeric line below/above it and horizontally overlapping (tile layout), or with a value on the
 * same line ("Club Speed 94.3 mph"). One reading per parameter (best confidence).
 */
export function parseScreenOcr(lines: OcrLine[]): OcrReading[] {
  const labels: Array<{ line: OcrLine; param: CanonicalParam }> = [];
  const values: Array<{ line: OcrLine; v: { value: number; unit: string | null } }> = [];
  const best = new Map<CanonicalParam, OcrReading>();
  const keep = (r: OcrReading) => {
    const prev = best.get(r.param);
    if (!prev || prev.confidence < r.confidence) best.set(r.param, r);
  };

  for (const line of lines) {
    const p = canonicalParam(line.text);
    if (p && p !== "shot_time" && p !== "club" && p !== "normalized") {
      labels.push({ line, param: p });
      continue;
    }
    const v = splitValue(line.text);
    if (v) {
      values.push({ line, v });
      continue;
    }
    // Same-line "Label value unit"
    const inline = /^(.*?[a-zA-Z.)\]])\s+([LRUD]?\s*[-+]?\d+(?:[.,]\d+)?\s*[LRUD]?\s*[a-zA-Z°%/]*)$/.exec(line.text.trim());
    if (inline) {
      const ip = canonicalParam(inline[1]);
      const iv = splitValue(inline[2]);
      if (ip && iv) {
        keep({
          param: ip,
          label: inline[1].trim(),
          value: iv.value,
          unit: iv.unit ?? DEFAULT_UNIT[ip] ?? "",
          confidence: round2((line.confidence ?? 0.8) * 0.95),
        });
      }
    }
  }

  const used = new Set<OcrLine>();
  const pairs: Array<{ label: (typeof labels)[number]; val: (typeof values)[number]; score: number }> = [];
  for (const label of labels) {
    const lh = Math.max(1, label.line.bottom - label.line.top);
    const lcx = (label.line.left + label.line.right) / 2;
    const lw = Math.max(lh, label.line.right - label.line.left);
    for (const val of values) {
      const vcx = (val.line.left + val.line.right) / 2;
      const dx = Math.abs(vcx - lcx);
      if (dx > lw) continue;
      const vcy = (val.line.top + val.line.bottom) / 2;
      const lcy = (label.line.top + label.line.bottom) / 2;
      const dy = Math.abs(vcy - lcy);
      if (dy > lh * 5 || dy < lh * 0.3) continue;
      const geometry = 1 - Math.min(1, (dx / lw) * 0.5 + (dy / (lh * 5)) * 0.5);
      pairs.push({ label, val, score: geometry });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const usedLabels = new Set<OcrLine>();
  for (const p of pairs) {
    if (used.has(p.val.line) || usedLabels.has(p.label.line)) continue;
    used.add(p.val.line);
    usedLabels.add(p.label.line);
    const ocr = Math.min(p.label.line.confidence ?? 0.8, p.val.line.confidence ?? 0.8);
    keep({
      param: p.label.param,
      label: p.label.line.text.trim(),
      value: p.val.v.value,
      unit: p.val.v.unit ?? DEFAULT_UNIT[p.label.param] ?? "",
      confidence: round2(ocr * (0.6 + 0.4 * p.score)),
    });
  }
  return [...best.values()].sort((a, b) => order(a.param) - order(b.param));
}

function order(p: CanonicalParam): number {
  const i = KEY_PARAMS.findIndex((k) => k.param === p);
  return i < 0 ? 99 : i;
}

function round2(x: number): number {
  return Math.round(Math.max(0, Math.min(1, x)) * 100) / 100;
}

export function ocrReadingsToValues(readings: OcrReading[]): Record<string, ReferenceValue> {
  const out: Record<string, ReferenceValue> = {};
  for (const r of readings) out[r.label || r.param] = { value: r.value, unit: r.unit, ocr_confidence: r.confidence };
  return out;
}

// ---------------------------------------------------------------------------------------------
// Pairing reference shots ↔ Kinetra swings
// ---------------------------------------------------------------------------------------------

export interface PairingRef {
  key: string;
  timeMs: number | null;
}

export interface PairingSwing {
  key: string;
  timeMs: number | null;
}

export interface PairingResult {
  method: "time" | "order";
  /** Estimated swing_time − reference_time (launch monitor vs phone clock), null in order mode. */
  clockOffsetMs: number | null;
  pairs: Array<{ refKey: string; swingKey: string; residualMs: number | null }>;
  /** Reference shots without a Kinetra swing. */
  orphanRefs: string[];
  /** Kinetra swings without a reference shot (e.g. not captured by the launch monitor). */
  extraSwings: string[];
}

/**
 * Pairs the two ordered sequences. With timestamps on both sides, the clock offset is estimated by
 * voting over all pairwise differences (max matches within `toleranceMs`, then median refinement),
 * then an order-preserving alignment (DP, gap cost = tolerance) matches shots. Without usable
 * timestamps, shots are paired by order and every leftover is reported.
 */
export function pairShots(refs: PairingRef[], swings: PairingSwing[], opts: { toleranceMs?: number } = {}): PairingResult {
  const tol = opts.toleranceMs ?? 4000;
  const timedRefs = refs.filter((r) => r.timeMs !== null);
  const timedSwings = swings.filter((s) => s.timeMs !== null);
  // Time mode only when every shot on both sides is dated (photo/manual imports → order mode).
  const enoughTime =
    refs.length > 0 && swings.length > 0 && timedRefs.length === refs.length && timedSwings.length === swings.length;

  if (!enoughTime) {
    const n = Math.min(refs.length, swings.length);
    return {
      method: "order",
      clockOffsetMs: null,
      pairs: Array.from({ length: n }, (_, i) => ({ refKey: refs[i].key, swingKey: swings[i].key, residualMs: null })),
      orphanRefs: refs.slice(n).map((r) => r.key),
      extraSwings: swings.slice(n).map((s) => s.key),
    };
  }

  // 1. Offset by voting.
  let bestOffset = 0;
  let bestCount = -1;
  let bestSpread = Infinity;
  for (const r of timedRefs) {
    for (const s of timedSwings) {
      const off = s.timeMs! - r.timeMs!;
      let count = 0;
      let spread = 0;
      for (const r2 of timedRefs) {
        let nearest = Infinity;
        for (const s2 of timedSwings) nearest = Math.min(nearest, Math.abs(s2.timeMs! - r2.timeMs! - off));
        if (nearest <= tol) {
          count++;
          spread += nearest;
        }
      }
      if (count > bestCount || (count === bestCount && spread < bestSpread)) {
        bestCount = count;
        bestSpread = spread;
        bestOffset = off;
      }
    }
  }

  // 2. Order-preserving alignment with that offset.
  const align = (offset: number) => {
    const n = refs.length;
    const m = swings.length;
    const cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    const move: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = 1; i <= n; i++) {
      cost[i][0] = i * tol;
      move[i][0] = 1;
    }
    for (let j = 1; j <= m; j++) {
      cost[0][j] = j * tol;
      move[0][j] = 2;
    }
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        const r = refs[i - 1];
        const s = swings[j - 1];
        let matchCost = Infinity;
        if (r.timeMs !== null && s.timeMs !== null) {
          const res = Math.abs(s.timeMs - r.timeMs - offset);
          if (res <= tol) matchCost = res * 0.999; // a match always beats two gaps
        }
        const options = [cost[i - 1][j - 1] + matchCost, cost[i - 1][j] + tol, cost[i][j - 1] + tol];
        let k = 0;
        if (options[1] < options[k]) k = 1;
        if (options[2] < options[k]) k = 2;
        cost[i][j] = options[k];
        move[i][j] = k;
      }
    }
    const pairs: PairingResult["pairs"] = [];
    const orphanRefs: string[] = [];
    const extraSwings: string[] = [];
    let i = n;
    let j = m;
    while (i > 0 || j > 0) {
      const k = move[i][j];
      if (i > 0 && j > 0 && k === 0) {
        const r = refs[i - 1];
        const s = swings[j - 1];
        pairs.push({ refKey: r.key, swingKey: s.key, residualMs: Math.round(s.timeMs! - r.timeMs! - offset) });
        i--;
        j--;
      } else if (i > 0 && (k === 1 || j === 0)) {
        orphanRefs.push(refs[i - 1].key);
        i--;
      } else {
        extraSwings.push(swings[j - 1].key);
        j--;
      }
    }
    return { pairs: pairs.reverse(), orphanRefs: orphanRefs.reverse(), extraSwings: extraSwings.reverse() };
  };

  let result = align(bestOffset);
  // 3. Refine the offset on the median of matched differences, realign once.
  if (result.pairs.length > 0) {
    const diffs = result.pairs.map((p) => {
      const r = refs.find((x) => x.key === p.refKey)!;
      const s = swings.find((x) => x.key === p.swingKey)!;
      return s.timeMs! - r.timeMs!;
    });
    diffs.sort((a, b) => a - b);
    const mid = Math.floor(diffs.length / 2);
    bestOffset = diffs.length % 2 ? diffs[mid] : (diffs[mid - 1] + diffs[mid]) / 2;
    result = align(bestOffset);
  }
  return { method: "time", clockOffsetMs: Math.round(bestOffset), ...result };
}

/** Reference shot record (capture-bundle) from a parsed shot + import context. */
export function toReferenceShotRecord(
  shot: ParsedRefShot,
  ctx: {
    device: string;
    importMethod: ReferenceShotRecord["importMethod"];
    normalized: boolean | null;
    pairing: ReferenceShotRecord["pairing"];
    sourceFile: string | null;
  }
): ReferenceShotRecord {
  return {
    device: ctx.device,
    importMethod: ctx.importMethod,
    shotNumber: shot.shotNumber,
    shotTime: shot.shotTime,
    normalized: ctx.normalized,
    pairing: ctx.pairing,
    sourceFile: ctx.sourceFile,
    values: shot.values,
  };
}

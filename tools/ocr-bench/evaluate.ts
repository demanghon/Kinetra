/**
 * OCR bench evaluation (dev tool, REQ-BAG-002/003): replays recorded or re-run ML Kit lines
 * through the app's own scan memory + catalog matcher, frame by frame, and reports when each
 * field locks in.
 *
 *   node tools/ocr-bench/evaluate.ts <recording dir>                 # live recording (frames.jsonl)
 *   node tools/ocr-bench/evaluate.ts <recording dir> replay-XXX.json  # every replay variant
 *   options: --hint iron
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIRM_THRESHOLD, matchClubFromOcr, type ClubScanResult } from "../../apps/mobile/src/domain/club-scan.ts";
import { createScanMemory, rememberFrame } from "../../apps/mobile/src/domain/scan-session.ts";
import type { ClubCategory } from "../../apps/mobile/src/domain/club-catalog.ts";

const args = process.argv.slice(2);
const hintIdx = args.indexOf("--hint");
const hint = (hintIdx >= 0 ? args.splice(hintIdx, 2)[1] : "iron") as ClubCategory;
const [dir, replayFile] = args;
if (!dir) throw new Error("usage: evaluate.ts <dir> [replay.json] [--hint iron]");

const FIELDS = ["brand", "model", "code", "loftDeg", "shaftModel", "shaftFlex"] as const;

function summarize(label: string, frames: string[][]) {
  const mem = createScanMemory();
  const lockedAt: Record<string, number> = {};
  let last: ClubScanResult | null = null;
  const seen = new Set<string>();
  frames.forEach((lines, i) => {
    lines.forEach((l) => seen.add(l));
    const union = rememberFrame(mem, lines);
    if (union.length === 0) return;
    last = matchClubFromOcr(union, hint);
    for (const f of FIELDS) {
      const v = last.fields[f];
      if (v && v.confidence >= CONFIRM_THRESHOLD && v.source !== "catalog_stock" && lockedAt[f] === undefined) lockedAt[f] = i;
    }
  });
  const r = last as ClubScanResult | null;
  const cells = FIELDS.map((f) => {
    const v = r?.fields[f];
    const at = lockedAt[f];
    return `${f}=${v ? `${v.value}${at !== undefined ? `@${at}` : "?"}` : "—"}`;
  });
  console.log(`${label.padEnd(18)} ${cells.join("  ")}`);
  return seen;
}

if (!replayFile) {
  const rows = readFileSync(join(dir, "frames.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const read = rows.filter((r) => !r.skipped_blurry);
  console.log(`${rows.length} frames, ${rows.length - read.length} rejected as blurry (sharpness: min ${Math.min(...rows.map((r) => r.sharpness)).toFixed(3)}, median ${rows.map((r) => r.sharpness).sort((a, b) => a - b)[Math.floor(rows.length / 2)].toFixed(3)})`);
  const frames = read.map((r) => r.readings.flatMap((x: { lines?: Array<{ text: string }> }) => (x.lines ?? []).map((l) => l.text)));
  const seen = summarize("live", frames);
  console.log("\ndistinct lines read:", [...seen].join(" | "));
} else {
  const data = JSON.parse(readFileSync(join(dir, replayFile), "utf8")) as Array<{
    file: string;
    variants: Array<{ variant: string; prep_ms: number; readings: Array<{ ms: number; lines: Array<{ text: string }> }> }>;
  }>;
  const names = data[0]?.variants.map((v) => v.variant) ?? [];
  for (const name of names) {
    const frames = data.map((d) => d.variants.find((v) => v.variant === name)!.readings.flatMap((r) => r.lines.map((l) => l.text)));
    const ms = data.map((d) => { const v = d.variants.find((x) => x.variant === name)!; return v.prep_ms + v.readings.reduce((a, r) => a + r.ms, 0); });
    summarize(`${name} (${Math.round(ms.reduce((a, b) => a + b, 0) / ms.length)}ms)`, frames);
  }
}

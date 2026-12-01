/**
 * Kinetra embedded OEM club catalog (REQ-BAG-005 · 100 % offline, bundled in the app).
 *
 * Data model: one entry per *family* (brand + model + generation). Each family lists its
 * heads (club code + static loft). Lengths and lies are derived from industry-standard
 * men's steel/graphite progressions per club type (see `standardLengthIn` / `standardLieDeg`
 * in club-catalog.ts) unless a family overrides them.
 *
 * PROVENANCE — `verified: false` means the lofts were compiled from OEM published spec
 * sheets at development time but have not yet been cross-checked line by line against the
 * manufacturer's current spec page. The UI must present these values as catalog values
 * (editable), never as measurements. Flip to `true` only after a manual check.
 */
import type { ClubCategory, ShaftMaterial } from "./club-catalog.ts";

export interface ClubFamilySpec {
  id: string;
  brand: string;
  model: string;
  year: number;
  /** Category of the family's long clubs; PW/AW/GW/UW heads in iron sets are mapped to "wedge". */
  category: ClubCategory;
  /**
   * Tokens that must ALL be read (fuzzy) on the head/sole for an exact model match,
   * e.g. ["QI10", "LS"]. The brand is matched separately.
   */
  ocrKeys: string[];
  stockShaft: { model: string; material: ShaftMaterial };
  /** [code, static loft in degrees]; codes: DR, 3W/5W/7W/9W, 2H..6H, 3i..9i, PW/AW/GW/UW, "54°", PT */
  heads: Array<[string, number]>;
  /** Optional per-family offsets on the standard length table (e.g. +0.25" for game-improvement irons). */
  lengthOffsetIn?: number;
  /** Optional 7-iron (or category reference) lie override; other heads keep the standard 0.5° step. */
  lieRefDeg?: number;
  verified: boolean;
}

const WEDGE_LOFTS_46_60 = [46, 48, 50, 52, 54, 56, 58, 60];
const WEDGE_LOFTS_46_62 = [...WEDGE_LOFTS_46_60, 62];
const wedgeHeads = (lofts: number[]): Array<[string, number]> => lofts.map((l) => [`${l}°`, l]);
const driverHeads = (lofts: number[]): Array<[string, number]> => lofts.map((l) => ["DR", l]);

/** Maps a fairway/hybrid loft to its conventional club code. */
export function woodCodeForLoft(loftDeg: number, kind: "fairway" | "hybrid"): string {
  if (kind === "fairway") {
    if (loftDeg <= 16.5) return "3W";
    if (loftDeg <= 19) return "5W";
    if (loftDeg <= 22) return "7W";
    return "9W";
  }
  if (loftDeg <= 17) return "2H";
  if (loftDeg <= 20) return "3H";
  if (loftDeg <= 23) return "4H";
  if (loftDeg <= 26) return "5H";
  return "6H";
}
const fairwayHeads = (lofts: number[]): Array<[string, number]> =>
  lofts.map((l) => [woodCodeForLoft(l, "fairway"), l]);
const hybridHeads = (lofts: number[]): Array<[string, number]> =>
  lofts.map((l) => [woodCodeForLoft(l, "hybrid"), l]);

const STEEL_TOUR = { model: "True Temper Dynamic Gold", material: "Acier" as const };
const STEEL_GI = { model: "KBS Max", material: "Acier" as const };

export const CLUB_FAMILIES: ClubFamilySpec[] = [
  // ───────────────────────────── TITLEIST ─────────────────────────────
  { id: "titleist-gt2-dr", brand: "Titleist", model: "GT2", year: 2024, category: "driver", ocrKeys: ["GT2"], stockShaft: { model: "Mitsubishi Tensei 1K Blue", material: "Graphite" }, heads: driverHeads([8, 9, 10, 11]), verified: false },
  { id: "titleist-gt3-dr", brand: "Titleist", model: "GT3", year: 2024, category: "driver", ocrKeys: ["GT3"], stockShaft: { model: "Mitsubishi Tensei 1K Black", material: "Graphite" }, heads: driverHeads([8, 9, 10, 11]), verified: false },
  { id: "titleist-gt4-dr", brand: "Titleist", model: "GT4", year: 2024, category: "driver", ocrKeys: ["GT4"], stockShaft: { model: "Mitsubishi Tensei 1K Black", material: "Graphite" }, heads: driverHeads([8, 9, 10]), verified: false },
  { id: "titleist-tsr2-dr", brand: "Titleist", model: "TSR2", year: 2022, category: "driver", ocrKeys: ["TSR2"], stockShaft: { model: "Mitsubishi Tensei AV Blue", material: "Graphite" }, heads: driverHeads([9, 10, 11]), verified: false },
  { id: "titleist-tsr3-dr", brand: "Titleist", model: "TSR3", year: 2022, category: "driver", ocrKeys: ["TSR3"], stockShaft: { model: "Project X HZRDUS Black 4G", material: "Graphite" }, heads: driverHeads([8, 9, 10, 11]), verified: false },
  { id: "titleist-tsr4-dr", brand: "Titleist", model: "TSR4", year: 2022, category: "driver", ocrKeys: ["TSR4"], stockShaft: { model: "Project X HZRDUS Black 4G", material: "Graphite" }, heads: driverHeads([8, 9, 10]), verified: false },
  { id: "titleist-gt2-fw", brand: "Titleist", model: "GT2 Fairway", year: 2024, category: "wood", ocrKeys: ["GT2"], stockShaft: { model: "Mitsubishi Tensei 1K Blue", material: "Graphite" }, heads: fairwayHeads([13, 15, 16.5, 18, 21]), verified: false },
  { id: "titleist-tsr2-fw", brand: "Titleist", model: "TSR2 Fairway", year: 2022, category: "wood", ocrKeys: ["TSR2"], stockShaft: { model: "Mitsubishi Tensei AV Blue", material: "Graphite" }, heads: fairwayHeads([13, 15, 16.5, 18, 21]), verified: false },
  { id: "titleist-gt2-hy", brand: "Titleist", model: "GT2 Hybrid", year: 2024, category: "wood", ocrKeys: ["GT2"], stockShaft: { model: "Mitsubishi Tensei 1K Blue Hybrid", material: "Graphite" }, heads: hybridHeads([18, 21, 24, 28]), verified: false },
  { id: "titleist-tsr2-hy", brand: "Titleist", model: "TSR2 Hybrid", year: 2022, category: "wood", ocrKeys: ["TSR2"], stockShaft: { model: "Mitsubishi Tensei AV Blue Hybrid", material: "Graphite" }, heads: hybridHeads([18, 21, 24]), verified: false },
  { id: "titleist-t100-2023", brand: "Titleist", model: "T100", year: 2023, category: "iron", ocrKeys: ["T100"], stockShaft: { model: "True Temper AMT Tour White", material: "Acier" }, heads: [["4i", 24], ["5i", 27], ["6i", 30], ["7i", 34], ["8i", 38], ["9i", 42], ["PW", 46]], lieRefDeg: 63, verified: false },
  { id: "titleist-t150-2023", brand: "Titleist", model: "T150", year: 2023, category: "iron", ocrKeys: ["T150"], stockShaft: { model: "True Temper AMT Tour White", material: "Acier" }, heads: [["4i", 23], ["5i", 26], ["6i", 29.5], ["7i", 33], ["8i", 37], ["9i", 41], ["PW", 45]], lieRefDeg: 63, verified: false },
  { id: "titleist-t200-2023", brand: "Titleist", model: "T200", year: 2023, category: "iron", ocrKeys: ["T200"], stockShaft: { model: "True Temper AMT Red", material: "Acier" }, heads: [["4i", 22], ["5i", 25], ["6i", 28], ["7i", 31], ["8i", 35], ["9i", 39.5], ["PW", 44], ["AW", 48]], lieRefDeg: 62.5, verified: false },
  { id: "titleist-t350-2023", brand: "Titleist", model: "T350", year: 2023, category: "iron", ocrKeys: ["T350"], stockShaft: { model: "True Temper AMT Black", material: "Acier" }, heads: [["4i", 20], ["5i", 23], ["6i", 26], ["7i", 29], ["8i", 33], ["9i", 37.5], ["PW", 42], ["AW", 47]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },
  { id: "titleist-vokey-sm10", brand: "Titleist", model: "Vokey SM10", year: 2024, category: "wedge", ocrKeys: ["SM10"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_62), verified: false },
  { id: "titleist-vokey-sm9", brand: "Titleist", model: "Vokey SM9", year: 2022, category: "wedge", ocrKeys: ["SM9"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_62), verified: false },
  { id: "scotty-newport2-ss", brand: "Scotty Cameron", model: "Super Select Newport 2", year: 2023, category: "putter", ocrKeys: ["NEWPORT", "2"], stockShaft: { model: "Stepless Steel", material: "Acier" }, heads: [["PT", 3.5]], verified: false },
  { id: "scotty-phantom-5", brand: "Scotty Cameron", model: "Phantom 5", year: 2024, category: "putter", ocrKeys: ["PHANTOM", "5"], stockShaft: { model: "Stepless Steel", material: "Acier" }, heads: [["PT", 3.5]], verified: false },
  { id: "scotty-phantom-11", brand: "Scotty Cameron", model: "Phantom 11", year: 2024, category: "putter", ocrKeys: ["PHANTOM", "11"], stockShaft: { model: "Stepless Steel", material: "Acier" }, heads: [["PT", 3.5]], verified: false },

  // ──────────────────────────── TAYLORMADE ────────────────────────────
  { id: "tm-qi35-dr", brand: "TaylorMade", model: "Qi35", year: 2025, category: "driver", ocrKeys: ["QI35"], stockShaft: { model: "Fujikura Ventus TR Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "tm-qi35-ls-dr", brand: "TaylorMade", model: "Qi35 LS", year: 2025, category: "driver", ocrKeys: ["QI35", "LS"], stockShaft: { model: "Mitsubishi Diamana D+", material: "Graphite" }, heads: driverHeads([8, 9, 10.5]), verified: false },
  { id: "tm-qi35-max-dr", brand: "TaylorMade", model: "Qi35 Max", year: 2025, category: "driver", ocrKeys: ["QI35", "MAX"], stockShaft: { model: "Fujikura Ventus TR Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "tm-qi10-dr", brand: "TaylorMade", model: "Qi10", year: 2024, category: "driver", ocrKeys: ["QI10"], stockShaft: { model: "Fujikura Ventus TR Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "tm-qi10-ls-dr", brand: "TaylorMade", model: "Qi10 LS", year: 2024, category: "driver", ocrKeys: ["QI10", "LS"], stockShaft: { model: "Mitsubishi Tensei AV Limited Black", material: "Graphite" }, heads: driverHeads([8, 9, 10.5]), verified: false },
  { id: "tm-qi10-max-dr", brand: "TaylorMade", model: "Qi10 Max", year: 2024, category: "driver", ocrKeys: ["QI10", "MAX"], stockShaft: { model: "Fujikura Ventus TR Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "tm-stealth2-dr", brand: "TaylorMade", model: "Stealth 2", year: 2023, category: "driver", ocrKeys: ["STEALTH", "2"], stockShaft: { model: "Fujikura Ventus TR Red", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "tm-stealth2-plus-dr", brand: "TaylorMade", model: "Stealth 2 Plus", year: 2023, category: "driver", ocrKeys: ["STEALTH", "2", "PLUS"], stockShaft: { model: "Mitsubishi Kai'li Red", material: "Graphite" }, heads: driverHeads([8, 9, 10.5]), verified: false },
  { id: "tm-qi10-fw", brand: "TaylorMade", model: "Qi10 Fairway", year: 2024, category: "wood", ocrKeys: ["QI10"], stockShaft: { model: "Fujikura Ventus TR Blue", material: "Graphite" }, heads: fairwayHeads([15, 16.5, 18, 21]), verified: false },
  { id: "tm-qi35-fw", brand: "TaylorMade", model: "Qi35 Fairway", year: 2025, category: "wood", ocrKeys: ["QI35"], stockShaft: { model: "Fujikura Ventus TR Blue", material: "Graphite" }, heads: fairwayHeads([15, 16.5, 18, 21]), verified: false },
  { id: "tm-stealth2-fw", brand: "TaylorMade", model: "Stealth 2 Fairway", year: 2023, category: "wood", ocrKeys: ["STEALTH", "2"], stockShaft: { model: "Fujikura Ventus TR Red", material: "Graphite" }, heads: fairwayHeads([15, 16.5, 18, 21]), verified: false },
  { id: "tm-qi10-rescue", brand: "TaylorMade", model: "Qi10 Rescue", year: 2024, category: "wood", ocrKeys: ["QI10", "RESCUE"], stockShaft: { model: "Fujikura Ventus TR Blue HB", material: "Graphite" }, heads: hybridHeads([17, 19, 22, 25, 28]), verified: false },
  { id: "tm-stealth2-rescue", brand: "TaylorMade", model: "Stealth 2 Rescue", year: 2023, category: "wood", ocrKeys: ["STEALTH", "RESCUE"], stockShaft: { model: "Fujikura Ventus TR Red HB", material: "Graphite" }, heads: hybridHeads([19, 22, 25, 28]), verified: false },
  { id: "tm-p790-2023", brand: "TaylorMade", model: "P790", year: 2023, category: "iron", ocrKeys: ["P790"], stockShaft: { model: "True Temper Dynamic Gold 105", material: "Acier" }, heads: [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 30.5], ["8i", 35], ["9i", 40], ["PW", 45], ["AW", 50]], lieRefDeg: 62.5, verified: false },
  { id: "tm-p7mc-2023", brand: "TaylorMade", model: "P7MC", year: 2023, category: "iron", ocrKeys: ["P7MC"], stockShaft: STEEL_TOUR, heads: [["4i", 24], ["5i", 27], ["6i", 30], ["7i", 34], ["8i", 38], ["9i", 42], ["PW", 46]], lieRefDeg: 62.5, verified: false },
  { id: "tm-qi-irons-2024", brand: "TaylorMade", model: "Qi Irons", year: 2024, category: "iron", ocrKeys: ["QI"], stockShaft: { model: "KBS Max MT 85", material: "Acier" }, heads: [["4i", 18.5], ["5i", 21.5], ["6i", 25], ["7i", 28], ["8i", 32.5], ["9i", 37.5], ["PW", 43], ["AW", 49]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },
  { id: "tm-stealth-irons-2022", brand: "TaylorMade", model: "Stealth Irons", year: 2022, category: "iron", ocrKeys: ["STEALTH"], stockShaft: { model: "KBS Max MT 85", material: "Acier" }, heads: [["4i", 19], ["5i", 21.5], ["6i", 25], ["7i", 28], ["8i", 32.5], ["9i", 37.5], ["PW", 43], ["AW", 49]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },
  { id: "tm-mg4", brand: "TaylorMade", model: "Milled Grind 4", year: 2023, category: "wedge", ocrKeys: ["MG4"], stockShaft: { model: "KBS Hi-Rev 2.0", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "tm-mg3", brand: "TaylorMade", model: "Milled Grind 3", year: 2021, category: "wedge", ocrKeys: ["MG3"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "tm-spider-tour", brand: "TaylorMade", model: "Spider Tour", year: 2024, category: "putter", ocrKeys: ["SPIDER", "TOUR"], stockShaft: { model: "KBS Stepless", material: "Acier" }, heads: [["PT", 3]], verified: false },

  // ───────────────────────────── CALLAWAY ─────────────────────────────
  { id: "cw-elyte-dr", brand: "Callaway", model: "Elyte", year: 2025, category: "driver", ocrKeys: ["ELYTE"], stockShaft: { model: "Mitsubishi Tensei Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cw-elyte-td-dr", brand: "Callaway", model: "Elyte Triple Diamond", year: 2025, category: "driver", ocrKeys: ["ELYTE", "DIAMOND"], stockShaft: { model: "Project X Denali Black", material: "Graphite" }, heads: driverHeads([8, 9, 10.5]), verified: false },
  { id: "cw-ai-smoke-max-dr", brand: "Callaway", model: "Paradym Ai Smoke Max", year: 2024, category: "driver", ocrKeys: ["SMOKE", "MAX"], stockShaft: { model: "Mitsubishi Tensei AV Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cw-ai-smoke-maxd-dr", brand: "Callaway", model: "Paradym Ai Smoke Max D", year: 2024, category: "driver", ocrKeys: ["SMOKE", "MAX", "D"], stockShaft: { model: "Project X Cypher 2.0", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cw-ai-smoke-td-dr", brand: "Callaway", model: "Paradym Ai Smoke Triple Diamond", year: 2024, category: "driver", ocrKeys: ["SMOKE", "DIAMOND"], stockShaft: { model: "Project X Denali Black", material: "Graphite" }, heads: driverHeads([8, 9, 10.5]), verified: false },
  { id: "cw-paradym-dr", brand: "Callaway", model: "Paradym", year: 2023, category: "driver", ocrKeys: ["PARADYM"], stockShaft: { model: "Project X HZRDUS Silver", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cw-paradym-x-dr", brand: "Callaway", model: "Paradym X", year: 2023, category: "driver", ocrKeys: ["PARADYM", "X"], stockShaft: { model: "Aldila Ascent PL Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cw-ai-smoke-fw", brand: "Callaway", model: "Paradym Ai Smoke Fairway", year: 2024, category: "wood", ocrKeys: ["SMOKE"], stockShaft: { model: "Mitsubishi Tensei AV Blue", material: "Graphite" }, heads: fairwayHeads([15, 18, 21]), verified: false },
  { id: "cw-elyte-fw", brand: "Callaway", model: "Elyte Fairway", year: 2025, category: "wood", ocrKeys: ["ELYTE"], stockShaft: { model: "Mitsubishi Tensei Blue", material: "Graphite" }, heads: fairwayHeads([15, 18, 21]), verified: false },
  { id: "cw-ai-smoke-hy", brand: "Callaway", model: "Paradym Ai Smoke Hybrid", year: 2024, category: "wood", ocrKeys: ["SMOKE", "HYBRID"], stockShaft: { model: "Mitsubishi Tensei AV Blue Hybrid", material: "Graphite" }, heads: hybridHeads([18, 21, 24, 27]), verified: false },
  { id: "cw-apex-pro-24", brand: "Callaway", model: "Apex Pro 24", year: 2024, category: "iron", ocrKeys: ["APEX", "PRO"], stockShaft: STEEL_TOUR, heads: [["4i", 23], ["5i", 26], ["6i", 29], ["7i", 33], ["8i", 37], ["9i", 41], ["PW", 46]], lieRefDeg: 62.5, verified: false },
  { id: "cw-apex-ai200", brand: "Callaway", model: "Apex Ai200", year: 2025, category: "iron", ocrKeys: ["APEX", "AI200"], stockShaft: { model: "True Temper Elevate MPH 95", material: "Acier" }, heads: [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 30.5], ["8i", 35], ["9i", 40], ["PW", 45]], lieRefDeg: 62.5, verified: false },
  { id: "cw-ai-smoke-irons", brand: "Callaway", model: "Paradym Ai Smoke Irons", year: 2024, category: "iron", ocrKeys: ["SMOKE"], stockShaft: { model: "True Temper Elevate MPH 95", material: "Acier" }, heads: [["4i", 18.5], ["5i", 21], ["6i", 24], ["7i", 28], ["8i", 32], ["9i", 37], ["PW", 42], ["AW", 47]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },
  { id: "cw-opus", brand: "Callaway", model: "Opus", year: 2024, category: "wedge", ocrKeys: ["OPUS"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "cw-jaws-raw", brand: "Callaway", model: "Jaws Raw", year: 2022, category: "wedge", ocrKeys: ["JAWS"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "odyssey-ai-one-7", brand: "Odyssey", model: "Ai-One #7", year: 2024, category: "putter", ocrKeys: ["AI", "ONE"], stockShaft: { model: "Stroke Lab", material: "Acier" }, heads: [["PT", 3]], verified: false },
  { id: "odyssey-white-hot-og-7", brand: "Odyssey", model: "White Hot OG #7", year: 2021, category: "putter", ocrKeys: ["WHITE", "HOT"], stockShaft: { model: "Steel", material: "Acier" }, heads: [["PT", 3]], verified: false },

  // ─────────────────────────────── PING ───────────────────────────────
  { id: "ping-g440-max-dr", brand: "Ping", model: "G440 Max", year: 2025, category: "driver", ocrKeys: ["G440", "MAX"], stockShaft: { model: "Ping Alta CB Blue", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "ping-g440-lst-dr", brand: "Ping", model: "G440 LST", year: 2025, category: "driver", ocrKeys: ["G440", "LST"], stockShaft: { model: "Ping Tour 2.0 Chrome", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "ping-g440-sft-dr", brand: "Ping", model: "G440 SFT", year: 2025, category: "driver", ocrKeys: ["G440", "SFT"], stockShaft: { model: "Ping Alta CB Blue", material: "Graphite" }, heads: driverHeads([10.5]), verified: false },
  { id: "ping-g430-max-dr", brand: "Ping", model: "G430 Max", year: 2023, category: "driver", ocrKeys: ["G430", "MAX"], stockShaft: { model: "Ping Alta CB Black", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "ping-g430-max10k-dr", brand: "Ping", model: "G430 Max 10K", year: 2024, category: "driver", ocrKeys: ["G430", "10K"], stockShaft: { model: "Ping Alta CB Black", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "ping-g430-lst-dr", brand: "Ping", model: "G430 LST", year: 2023, category: "driver", ocrKeys: ["G430", "LST"], stockShaft: { model: "Ping Tour 2.0 Chrome", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "ping-g430-sft-dr", brand: "Ping", model: "G430 SFT", year: 2023, category: "driver", ocrKeys: ["G430", "SFT"], stockShaft: { model: "Ping Alta CB Black", material: "Graphite" }, heads: driverHeads([10.5]), verified: false },
  { id: "ping-g440-fw", brand: "Ping", model: "G440 Max Fairway", year: 2025, category: "wood", ocrKeys: ["G440"], stockShaft: { model: "Ping Alta CB Blue", material: "Graphite" }, heads: fairwayHeads([15, 18, 21]), verified: false },
  { id: "ping-g430-fw", brand: "Ping", model: "G430 Max Fairway", year: 2023, category: "wood", ocrKeys: ["G430"], stockShaft: { model: "Ping Alta CB Black", material: "Graphite" }, heads: fairwayHeads([15, 18, 21]), verified: false },
  { id: "ping-g440-hy", brand: "Ping", model: "G440 Hybrid", year: 2025, category: "wood", ocrKeys: ["G440"], stockShaft: { model: "Ping Alta CB Blue Hybrid", material: "Graphite" }, heads: hybridHeads([17, 19, 22, 26]), verified: false },
  { id: "ping-g430-hy", brand: "Ping", model: "G430 Hybrid", year: 2023, category: "wood", ocrKeys: ["G430"], stockShaft: { model: "Ping Alta CB Black Hybrid", material: "Graphite" }, heads: hybridHeads([17, 19, 22, 26]), verified: false },
  { id: "ping-i230", brand: "Ping", model: "i230", year: 2022, category: "iron", ocrKeys: ["I230"], stockShaft: { model: "True Temper Dynamic Gold 105", material: "Acier" }, heads: [["4i", 23], ["5i", 26], ["6i", 29.5], ["7i", 33], ["8i", 37], ["9i", 41], ["PW", 45.5], ["UW", 50]], lieRefDeg: 62.8, verified: false },
  { id: "ping-i530", brand: "Ping", model: "i530", year: 2024, category: "iron", ocrKeys: ["I530"], stockShaft: { model: "True Temper Dynamic Gold 105", material: "Acier" }, heads: [["4i", 19.5], ["5i", 22.5], ["6i", 25.5], ["7i", 29], ["8i", 33], ["9i", 38], ["PW", 43], ["UW", 48]], lieRefDeg: 62.8, verified: false },
  { id: "ping-g430-irons", brand: "Ping", model: "G430 Irons", year: 2023, category: "iron", ocrKeys: ["G430"], stockShaft: { model: "Ping AWT 2.0", material: "Acier" }, heads: [["4i", 19], ["5i", 21.5], ["6i", 25], ["7i", 28.5], ["8i", 33], ["9i", 38], ["PW", 43], ["UW", 48]], lengthOffsetIn: 0.25, lieRefDeg: 62.8, verified: false },
  { id: "ping-s159", brand: "Ping", model: "s159", year: 2024, category: "wedge", ocrKeys: ["S159"], stockShaft: { model: "Ping Z-Z115", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_62), verified: false },
  { id: "ping-glide-4", brand: "Ping", model: "Glide 4.0", year: 2022, category: "wedge", ocrKeys: ["GLIDE"], stockShaft: { model: "Ping Z-Z115", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "ping-anser-2023", brand: "Ping", model: "Anser 2023", year: 2023, category: "putter", ocrKeys: ["ANSER"], stockShaft: { model: "Steel", material: "Acier" }, heads: [["PT", 3]], verified: false },

  // ────────────────────────────── MIZUNO ──────────────────────────────
  { id: "mizuno-st-max-230-dr", brand: "Mizuno", model: "ST-Max 230", year: 2023, category: "driver", ocrKeys: ["ST", "MAX", "230"], stockShaft: { model: "Mitsubishi Kai'li Blue", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "mizuno-st-z-230-dr", brand: "Mizuno", model: "ST-Z 230", year: 2023, category: "driver", ocrKeys: ["ST", "Z", "230"], stockShaft: { model: "Mitsubishi Kai'li Blue", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "mizuno-pro-241", brand: "Mizuno", model: "Pro 241", year: 2024, category: "iron", ocrKeys: ["241"], stockShaft: STEEL_TOUR, heads: [["4i", 24], ["5i", 27], ["6i", 30], ["7i", 34], ["8i", 38], ["9i", 42], ["PW", 46]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-pro-243", brand: "Mizuno", model: "Pro 243", year: 2024, category: "iron", ocrKeys: ["243"], stockShaft: STEEL_TOUR, heads: [["4i", 23], ["5i", 26], ["6i", 29], ["7i", 33], ["8i", 37], ["9i", 41], ["PW", 45]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-pro-245", brand: "Mizuno", model: "Pro 245", year: 2024, category: "iron", ocrKeys: ["245"], stockShaft: { model: "KBS Tour", material: "Acier" }, heads: [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 30], ["8i", 34], ["9i", 39], ["PW", 44]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-jpx925-forged", brand: "Mizuno", model: "JPX 925 Forged", year: 2024, category: "iron", ocrKeys: ["JPX", "925", "FORGED"], stockShaft: { model: "Nippon N.S. Pro Modus3 105", material: "Acier" }, heads: [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 30], ["8i", 34], ["9i", 39], ["PW", 44]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-jpx925-hot-metal", brand: "Mizuno", model: "JPX 925 Hot Metal", year: 2024, category: "iron", ocrKeys: ["JPX", "925", "HOT"], stockShaft: STEEL_GI, heads: [["4i", 19], ["5i", 22], ["6i", 25], ["7i", 29], ["8i", 33], ["9i", 38], ["PW", 43]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },
  { id: "mizuno-st-max-230-fw", brand: "Mizuno", model: "ST-Max 230 Fairway", year: 2023, category: "wood", ocrKeys: ["ST", "MAX", "230"], stockShaft: { model: "Mitsubishi Kai'li Blue", material: "Graphite" }, heads: fairwayHeads([15, 18, 21]), verified: false },
  { id: "mizuno-st-z-220-dr", brand: "Mizuno", model: "ST-Z 220", year: 2022, category: "driver", ocrKeys: ["ST", "Z", "220"], stockShaft: { model: "Mitsubishi Kai'li White", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "mizuno-st-x-220-dr", brand: "Mizuno", model: "ST-X 220", year: 2022, category: "driver", ocrKeys: ["ST", "X", "220"], stockShaft: { model: "Aldila Ascent", material: "Graphite" }, heads: driverHeads([10.5, 12]), verified: false },
  { id: "mizuno-st-z-220-fw", brand: "Mizuno", model: "ST-Z 220 Fairway", year: 2022, category: "wood", ocrKeys: ["ST", "Z", "220"], stockShaft: { model: "Mitsubishi Kai'li White", material: "Graphite" }, heads: fairwayHeads([15, 18]), verified: false },
  { id: "mizuno-clk-hybrid", brand: "Mizuno", model: "CLK Hybrid", year: 2022, category: "wood", ocrKeys: ["CLK"], stockShaft: { model: "Mitsubishi Kai'li White Hybrid", material: "Graphite" }, heads: hybridHeads([16, 19, 22, 25]), verified: false },
  { id: "mizuno-pro-fli-hi", brand: "Mizuno", model: "Pro Fli-Hi", year: 2023, category: "wood", ocrKeys: ["FLI", "HI"], stockShaft: { model: "Project X HZRDUS", material: "Graphite" }, heads: hybridHeads([18, 21, 24]), verified: false },
  { id: "mizuno-pro-221", brand: "Mizuno", model: "Pro 221", year: 2022, category: "iron", ocrKeys: ["221"], stockShaft: STEEL_TOUR, heads: [["4i", 24], ["5i", 27], ["6i", 30], ["7i", 34], ["8i", 38], ["9i", 42], ["PW", 46]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-pro-223", brand: "Mizuno", model: "Pro 223", year: 2022, category: "iron", ocrKeys: ["223"], stockShaft: STEEL_TOUR, heads: [["4i", 23], ["5i", 26], ["6i", 29], ["7i", 33], ["8i", 37], ["9i", 41], ["PW", 45]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-pro-225", brand: "Mizuno", model: "Pro 225", year: 2022, category: "iron", ocrKeys: ["225"], stockShaft: { model: "KBS Tour", material: "Acier" }, heads: [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 30], ["8i", 34], ["9i", 39], ["PW", 44]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-jpx923-tour", brand: "Mizuno", model: "JPX 923 Tour", year: 2022, category: "iron", ocrKeys: ["JPX", "923", "TOUR"], stockShaft: STEEL_TOUR, heads: [["4i", 23], ["5i", 26], ["6i", 30], ["7i", 34], ["8i", 38], ["9i", 42], ["PW", 46]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-jpx923-forged", brand: "Mizuno", model: "JPX 923 Forged", year: 2022, category: "iron", ocrKeys: ["JPX", "923", "FORGED"], stockShaft: { model: "Nippon N.S. Pro Modus3 105", material: "Acier" }, heads: [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 30.5], ["8i", 34.5], ["9i", 39], ["PW", 44]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-jpx923-hot-metal", brand: "Mizuno", model: "JPX 923 Hot Metal", year: 2022, category: "iron", ocrKeys: ["JPX", "923", "HOT"], stockShaft: STEEL_GI, heads: [["4i", 19.5], ["5i", 22.5], ["6i", 25.5], ["7i", 29], ["8i", 33], ["9i", 38], ["PW", 43]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },
  { id: "mizuno-jpx921-forged", brand: "Mizuno", model: "JPX 921 Forged", year: 2020, category: "iron", ocrKeys: ["JPX", "921", "FORGED"], stockShaft: { model: "Nippon N.S. Pro Modus3 105", material: "Acier" }, heads: [["4i", 21], ["5i", 24], ["6i", 27], ["7i", 31], ["8i", 35], ["9i", 39.5], ["PW", 44]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-jpx921-hot-metal", brand: "Mizuno", model: "JPX 921 Hot Metal", year: 2020, category: "iron", ocrKeys: ["JPX", "921", "HOT"], stockShaft: STEEL_GI, heads: [["4i", 20], ["5i", 23], ["6i", 26], ["7i", 29], ["8i", 33], ["9i", 38], ["PW", 43]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },
  { id: "mizuno-mp20-mb", brand: "Mizuno", model: "MP-20 MB", year: 2020, category: "iron", ocrKeys: ["MP", "20"], stockShaft: STEEL_TOUR, heads: [["4i", 24], ["5i", 27], ["6i", 31], ["7i", 35], ["8i", 39], ["9i", 43], ["PW", 47]], lieRefDeg: 62.5, verified: false },
  { id: "mizuno-t22", brand: "Mizuno", model: "T22", year: 2022, category: "wedge", ocrKeys: ["T22"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "mizuno-es21", brand: "Mizuno", model: "ES21", year: 2021, category: "wedge", ocrKeys: ["ES21"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "mizuno-t24", brand: "Mizuno", model: "T24", year: 2024, category: "wedge", ocrKeys: ["T24"], stockShaft: { model: "True Temper Dynamic Gold S200", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },

  // ─────────────────────────────── COBRA ──────────────────────────────
  { id: "cobra-ds-adapt-max-dr", brand: "Cobra", model: "DS-Adapt Max", year: 2025, category: "driver", ocrKeys: ["ADAPT", "MAX"], stockShaft: { model: "Project X HZRDUS Red", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cobra-darkspeed-max-dr", brand: "Cobra", model: "Darkspeed Max", year: 2024, category: "driver", ocrKeys: ["DARKSPEED", "MAX"], stockShaft: { model: "UST Mamiya Helium Nanocore", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cobra-darkspeed-ls-dr", brand: "Cobra", model: "Darkspeed LS", year: 2024, category: "driver", ocrKeys: ["DARKSPEED", "LS"], stockShaft: { model: "Project X HZRDUS Black", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "cobra-darkspeed-x-dr", brand: "Cobra", model: "Darkspeed X", year: 2024, category: "driver", ocrKeys: ["DARKSPEED", "X"], stockShaft: { model: "UST Mamiya Helium Nanocore", material: "Graphite" }, heads: driverHeads([9, 10.5, 12]), verified: false },
  { id: "cobra-darkspeed-fw", brand: "Cobra", model: "Darkspeed Fairway", year: 2024, category: "wood", ocrKeys: ["DARKSPEED"], stockShaft: { model: "UST Mamiya Helium Nanocore", material: "Graphite" }, heads: fairwayHeads([15, 18, 21]), verified: false },
  { id: "cobra-darkspeed-irons", brand: "Cobra", model: "Darkspeed Irons", year: 2024, category: "iron", ocrKeys: ["DARKSPEED"], stockShaft: STEEL_GI, heads: [["4i", 19], ["5i", 21.5], ["6i", 24.5], ["7i", 27.5], ["8i", 32], ["9i", 37], ["PW", 42], ["GW", 47]], lengthOffsetIn: 0.25, lieRefDeg: 62.5, verified: false },

  // ─────────────────────────── SRIXON / CLEVELAND ─────────────────────
  { id: "srixon-zx5-mk2-dr", brand: "Srixon", model: "ZX5 Mk II", year: 2023, category: "driver", ocrKeys: ["ZX5"], stockShaft: { model: "Project X HZRDUS Black", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "srixon-zx7-mk2-dr", brand: "Srixon", model: "ZX7 Mk II", year: 2023, category: "driver", ocrKeys: ["ZX7"], stockShaft: { model: "Project X HZRDUS Black", material: "Graphite" }, heads: driverHeads([9, 10.5]), verified: false },
  { id: "srixon-zx5-mk2-irons", brand: "Srixon", model: "ZX5 Mk II Irons", year: 2023, category: "iron", ocrKeys: ["ZX5"], stockShaft: { model: "Nippon N.S. Pro Modus3 Tour 105", material: "Acier" }, heads: [["4i", 22], ["5i", 25], ["6i", 28], ["7i", 31], ["8i", 35], ["9i", 39], ["PW", 44], ["AW", 49]], lieRefDeg: 62.5, verified: false },
  { id: "srixon-zx7-mk2-irons", brand: "Srixon", model: "ZX7 Mk II Irons", year: 2023, category: "iron", ocrKeys: ["ZX7"], stockShaft: { model: "Nippon N.S. Pro Modus3 Tour 120", material: "Acier" }, heads: [["4i", 23], ["5i", 26], ["6i", 29], ["7i", 33], ["8i", 37], ["9i", 41], ["PW", 46]], lieRefDeg: 62.5, verified: false },
  { id: "cleveland-rtx6-zipcore", brand: "Cleveland", model: "RTX 6 ZipCore", year: 2023, category: "wedge", ocrKeys: ["RTX", "6"], stockShaft: { model: "True Temper Dynamic Gold Spinner", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
  { id: "cleveland-cbx4-zipcore", brand: "Cleveland", model: "CBX4 ZipCore", year: 2022, category: "wedge", ocrKeys: ["CBX4"], stockShaft: { model: "True Temper Dynamic Gold Spinner", material: "Acier" }, heads: wedgeHeads(WEDGE_LOFTS_46_60), verified: false },
];

/** Brand names as engraved, plus sub-brands that imply the parent brand (Vokey → Titleist). */
export const BRAND_ALIASES: Array<{ brand: string; tokens: string[] }> = [
  { brand: "Titleist", tokens: ["TITLEIST", "VOKEY"] },
  { brand: "Scotty Cameron", tokens: ["SCOTTY", "CAMERON"] },
  { brand: "TaylorMade", tokens: ["TAYLORMADE", "TAYLOR"] },
  { brand: "Callaway", tokens: ["CALLAWAY"] },
  { brand: "Odyssey", tokens: ["ODYSSEY"] },
  { brand: "Ping", tokens: ["PING"] },
  { brand: "Mizuno", tokens: ["MIZUNO"] },
  { brand: "Cobra", tokens: ["COBRA"] },
  { brand: "Srixon", tokens: ["SRIXON"] },
  { brand: "Cleveland", tokens: ["CLEVELAND"] },
];

/**
 * Bench Test plan (ADR-0011, REQ-SIM-009, REQ-SIM-010): outings, Series, Series Script,
 * calibration inheritance and the sensor gate shown before each Series. Pure, no I/O.
 */
import type { BagClubItem } from "./club-catalog.ts";

export type BenchView = "dtl" | "face_on";
export type BenchCamera = "rear" | "front";
/** Requested frame rate; "max" = best the front camera offers (outing 2). */
export type BenchFps = 60 | 120 | 240 | "max";
export type BenchClubSlot = "driver" | "wood" | "iron7" | "wedge";

export interface BenchSeriesPlan {
  id: string;
  outing: 1 | 2;
  club: BenchClubSlot;
  view: BenchView;
  camera: BenchCamera;
  fps: BenchFps;
}

/** C C V C C V C C V C — 7 ball strikes, 3 dry swings, the same for every Series. */
export const SERIES_SCRIPT: ReadonlyArray<"ball_strike" | "dry_swing"> = [
  "ball_strike", "ball_strike", "dry_swing", "ball_strike", "ball_strike",
  "dry_swing", "ball_strike", "ball_strike", "dry_swing", "ball_strike",
];

export const CLUB_SLOT_LABEL: Record<BenchClubSlot, string> = {
  driver: "Driver",
  wood: "Bois / hybride",
  iron7: "Fer 7",
  wedge: "Wedge",
};

export const VIEW_LABEL: Record<BenchView, string> = { dtl: "DTL", face_on: "Face-On" };

function series(outing: 1 | 2, club: BenchClubSlot, camera: BenchCamera, fps: BenchFps): BenchSeriesPlan[] {
  return (["dtl", "face_on"] as const).map((view) => ({
    id: `o${outing}-${club}-${camera}-${fps}-${view}`,
    outing,
    club,
    view,
    camera,
    fps,
  }));
}

export const BENCH_PLAN: ReadonlyArray<BenchSeriesPlan> = [
  ...series(1, "driver", "rear", 60),
  ...series(1, "wood", "rear", 60),
  ...series(1, "iron7", "rear", 60),
  ...series(1, "wedge", "rear", 60),
  ...series(2, "driver", "front", "max"),
  ...series(2, "iron7", "front", "max"),
  ...series(2, "iron7", "rear", 120),
  ...series(2, "iron7", "rear", 240),
];

export function outingPlan(outing: 1 | 2): BenchSeriesPlan[] {
  return BENCH_PLAN.filter((s) => s.outing === outing);
}

export function findPlan(id: string): BenchSeriesPlan | null {
  return BENCH_PLAN.find((s) => s.id === id) ?? null;
}

export function cameraLabel(p: Pick<BenchSeriesPlan, "camera" | "fps">): string {
  const cam = p.camera === "rear" ? "arrière" : "avant";
  return p.fps === "max" ? `${cam} · max` : `${cam} · ${p.fps} i/s`;
}

export function seriesTitle(p: BenchSeriesPlan): string {
  return `${CLUB_SLOT_LABEL[p.club]} · ${VIEW_LABEL[p.view]}`;
}

/** Bag clubs that fit a Series slot, best match first. */
export function clubsForSlot(slot: BenchClubSlot, bag: BagClubItem[]): BagClubItem[] {
  const inBag = bag.filter((c) => c.inBag);
  const code = (c: BagClubItem) => c.code.toUpperCase();
  switch (slot) {
    case "driver":
      return inBag.filter((c) => c.category === "driver");
    case "wood":
      return inBag.filter((c) => c.category === "wood");
    case "iron7":
      return [...inBag.filter((c) => code(c) === "7I"), ...inBag.filter((c) => c.category === "iron" && code(c) !== "7I")];
    case "wedge":
      return [...inBag.filter((c) => c.category === "wedge"), ...inBag.filter((c) => /^(PW|GW|AW|SW|LW)$/.test(code(c)) && c.category !== "wedge")];
  }
}

/** Calibration is asked only when the view or the camera changes (REQ-SYNC-016). */
export function needsCalibration(
  next: Pick<BenchSeriesPlan, "view" | "camera">,
  last: { view: BenchView; camera: BenchCamera } | null
): boolean {
  return !last || last.view !== next.view || last.camera !== next.camera;
}

/* ───────────── sensor gate (REQ-SIM-010) ───────────── */

/** Minutes of continuous stream a Series needs (10 swings + margins). */
export const SERIES_MINUTES = 10;
export const LIPO_CAPACITY_MAH = 85;
/**
 * Assumed draw while streaming at full rate. Placeholder until measured on the board
 * (ticket 09); the gate only becomes exact once this is replaced by the measurement.
 */
export const ASSUMED_STREAM_MA = 20;

/** Rough resting LiPo curve (single cell, light load). */
const LIPO_CURVE: Array<[number, number]> = [
  [4200, 100], [4100, 90], [4000, 79], [3900, 62], [3800, 45], [3750, 35],
  [3700, 25], [3650, 15], [3600, 9], [3500, 4], [3300, 0],
];

export function batteryPercent(mv: number | null | undefined): number | null {
  if (mv == null || !Number.isFinite(mv) || mv <= 0) return null;
  if (mv >= LIPO_CURVE[0][0]) return 100;
  for (let i = 1; i < LIPO_CURVE.length; i++) {
    const [v1, p1] = LIPO_CURVE[i - 1];
    const [v2, p2] = LIPO_CURVE[i];
    if (mv >= v2) return Math.round(p2 + ((mv - v2) / (v1 - v2)) * (p1 - p2));
  }
  return 0;
}

export function streamMinutesLeft(pct: number | null, drawMa = ASSUMED_STREAM_MA): number | null {
  if (pct == null) return null;
  return Math.max(0, Math.floor(((pct / 100) * LIPO_CAPACITY_MAH * 60) / drawMa));
}

export type SensorGate =
  | { ok: true }
  | { ok: false; reason: "not_connected" | "battery_unknown" | "battery_low"; minutesLeft: number | null };

export function sensorGate(connected: boolean, batteryMv: number | null | undefined): SensorGate {
  if (!connected) return { ok: false, reason: "not_connected", minutesLeft: null };
  const minutes = streamMinutesLeft(batteryPercent(batteryMv));
  if (minutes == null) return { ok: false, reason: "battery_unknown", minutesLeft: null };
  if (minutes < SERIES_MINUTES) return { ok: false, reason: "battery_low", minutesLeft: minutes };
  return { ok: true };
}

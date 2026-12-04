/**
 * Video mode of the swing camera (ticket 23): which resolution × frame rate to film at, in auto
 * (the highest frame rate the light allows) or manual. Pure logic; the modes and the light
 * samples come from the native `kinetra-camera` module (CameraX).
 */

export type VideoQuality = "UHD" | "FHD" | "HD" | "SD";

export interface VideoMode {
  fps: number;
  quality: VideoQuality;
  width: number;
  height: number;
  /** Constrained high-speed session (120 / 240 fps): main lens only, no 0.5×. */
  highSpeed: boolean;
}

export type Facing = "back" | "front";
export type Lens = "0.5x" | "1x";
export type CameraKey = "back-1x" | "back-0.5x" | "front";
/**
 * Per camera side: "auto" (main lens, fastest rate the light allows) or a manual lens + mode
 * ("1x:240@FHD", "0.5x:60@FHD"). The lens is part of the choice: the 0.5× only films at 60 fps.
 */
export type VideoModeChoices = Partial<Record<Facing, string>>;

/** Exposure time and sensitivity the camera's auto-exposure settled on (Camera2 capture result). */
export interface LightSample {
  exposureNs: number;
  iso: number;
}

/**
 * Highest ISO accepted for a usable swing image. Feasible fps = ISO_LIMIT / (exposure_s × iso):
 * at F fps the exposure is at most 1/F s, so the ISO must rise to (exposure_s × iso) × F.
 * To be tuned on the Pixel 9 Pro (ticket 23 measurements).
 */
export const ISO_LIMIT = 3200;
/** Keep the current auto choice unless the light leaves it by this margin (no flapping). */
const HYSTERESIS = 1.25;

export const cameraKey = (facing: Facing, lens: Lens): CameraKey =>
  facing === "front" ? "front" : lens === "0.5x" ? "back-0.5x" : "back-1x";

export const modeId = (m: Pick<VideoMode, "fps" | "quality">) => `${m.fps}@${m.quality}`;

/** The frame rate is the only choice shown: the resolution is fixed (1080p when possible). */
export const modeLabel = (m: Pick<VideoMode, "fps">) => `${m.fps} fps`;

/** Preferred resolution: pose analysis works on ≤ 960 px images, 4K only costs storage and decode time. */
const QUALITY_RANK: Record<VideoQuality, number> = { FHD: 0, HD: 1, UHD: 2, SD: 3 };

/**
 * Modes offered for this lens, fastest first: one per frame rate (1080p, else 720p, else 4K),
 * 60 fps and up (30 only when the camera has nothing faster). High-speed needs the main lens.
 */
export function offeredModes(modes: VideoMode[], lens: Lens, facing: Facing): VideoMode[] {
  const usable = modes
    .filter((m) => m.quality !== "SD")
    .filter((m) => !(m.highSpeed && (lens === "0.5x" || facing === "front")));
  const minFps = usable.some((m) => m.fps >= 60) ? 60 : 30;
  const byFps = new Map<number, VideoMode>();
  for (const m of usable) {
    if (m.fps < minFps) continue;
    const cur = byFps.get(m.fps);
    if (!cur || QUALITY_RANK[m.quality] < QUALITY_RANK[cur.quality]) byFps.set(m.fps, m);
  }
  return [...byFps.values()].sort((a, b) => b.fps - a.fps);
}

/** Scene darkness index (s × ISO): the higher, the darker. Null without a sample. */
export function sceneIndex(light: LightSample | null | undefined): number | null {
  if (!light || light.exposureNs <= 0 || light.iso <= 0) return null;
  return (light.exposureNs / 1e9) * light.iso;
}

export const maxFpsForLight = (index: number) => ISO_LIMIT / index;

/**
 * Auto choice: the fastest offered rate the light allows; the slowest one when it is too dark
 * even for that. Without a light sample yet: the fastest regular mode up to 60 fps.
 */
export function autoMode(offered: VideoMode[], light: LightSample | null, previous?: VideoMode | null): VideoMode | null {
  if (offered.length === 0) return null;
  const idx = sceneIndex(light);
  if (idx === null) return offered.find((m) => m.fps <= 60) ?? offered[offered.length - 1];
  const limit = maxFpsForLight(idx);
  if (previous) {
    const prev = offered.find((m) => modeId(m) === modeId(previous));
    // Stay while the light still allows it and no faster mode is clearly allowed.
    if (prev && prev.fps <= limit * HYSTERESIS) {
      const faster = offered.find((m) => m.fps > prev.fps && m.fps * HYSTERESIS <= limit);
      if (!faster) return prev;
    }
  }
  return offered.find((m) => m.fps <= limit) ?? offered[offered.length - 1];
}

/** One line of the choice bubble: a lens and the rates it can film at, fastest first. */
export interface LensRow {
  lens: Lens;
  offered: VideoMode[];
}

/** Lines of the choice bubble: 1× then 0.5× at the back, a single line at the front. */
export function lensRows(modes: VideoMode[], facing: Facing): LensRow[] {
  if (facing === "front") return [{ lens: "1x", offered: offeredModes(modes, "1x", "front") }];
  return (["1x", "0.5x"] as const)
    .map((lens) => ({ lens, offered: offeredModes(modes, lens, "back") }))
    .filter((r) => r.offered.length > 0);
}

export const choiceId = (lens: Lens, m: Pick<VideoMode, "fps" | "quality">) => `${lens}:${modeId(m)}`;

/**
 * Lens + mode to film with on this camera side: the manual choice while still offered, else
 * auto, which always takes the main lens (the 0.5× is only used when touched).
 */
export function resolveChoice(
  rows: LensRow[],
  choice: string | undefined,
  light: LightSample | null,
  previousAuto?: VideoMode | null
): { lens: Lens; mode: VideoMode | null; auto: boolean } {
  if (choice && choice !== "auto") {
    for (const r of rows) {
      const m = r.offered.find((x) => choiceId(r.lens, x) === choice);
      if (m) return { lens: r.lens, mode: m, auto: false };
    }
  }
  const main = rows.find((r) => r.lens === "1x") ?? rows[0];
  return { lens: main?.lens ?? "1x", mode: autoMode(main?.offered ?? [], light, previousAuto), auto: true };
}

/** The mode to film with for this camera: the manual choice if still offered, else auto. */
export function resolveMode(
  offered: VideoMode[],
  choice: string | undefined,
  light: LightSample | null,
  previousAuto?: VideoMode | null
): { mode: VideoMode | null; auto: boolean } {
  if (choice && choice !== "auto") {
    const manual = offered.find((m) => modeId(m) === choice);
    if (manual) return { mode: manual, auto: false };
  }
  return { mode: autoMode(offered, light, previousAuto), auto: true };
}

const cameraName = (key: CameraKey) => (key === "front" ? "Frontale" : key === "back-0.5x" ? "Objectif 0.5×" : "Caméra 1×");

/** One line under the choices: why auto chose this mode, or what a manual choice risks. */
export function modeExplanation(args: {
  key: CameraKey;
  offered: VideoMode[];
  mode: VideoMode | null;
  auto: boolean;
  light: LightSample | null;
  /** Fastest rate of the back 1× camera, to point to it from the front or 0.5×. */
  bestBackFps?: number;
}): { text: string; warn: boolean } {
  const { key, offered, mode, auto, light } = args;
  if (!mode) return { text: "Aucun mode vidéo disponible sur cette caméra.", warn: true };
  const idx = sceneIndex(light);
  const maxFps = offered[0]?.fps ?? mode.fps;
  if (!auto) {
    if (key === "back-0.5x") {
      const back = args.bestBackFps && args.bestBackFps > mode.fps ? ` AUTO revient au 1× à ${args.bestBackFps} fps.` : "";
      return { text: `Grand angle : ${maxFps} fps au maximum, moins précis au downswing.${back}`, warn: true };
    }
    if (idx !== null && mode.fps > maxFpsForLight(idx) * HYSTERESIS) {
      return { text: `Lumière faible : à ${mode.fps} fps l’image sera sombre.`, warn: true };
    }
    return { text: "Réglage manuel. AUTO pour laisser Kinetra choisir.", warn: false };
  }
  if (idx === null) return { text: "Mesure de la lumière…", warn: false };
  if (mode.fps >= maxFps) {
    const elsewhere =
      key !== "back-1x" && args.bestBackFps && args.bestBackFps > maxFps
        ? ` Le 1× arrière va jusqu’à ${args.bestBackFps}.`
        : "";
    return key === "back-1x" || !elsewhere
      ? { text: `Bonne lumière : ${mode.fps} fps, le maximum de cette caméra.`, warn: false }
      : { text: `${cameraName(key)} : ${maxFps} fps au maximum.${elsewhere}`, warn: false };
  }
  const next = [...offered].reverse().find((m) => m.fps > mode.fps);
  const more = next ? ` Plus de lumière permet ${next.fps}.` : "";
  if (mode.fps > maxFpsForLight(idx) * HYSTERESIS) {
    return { text: `Peu de lumière : ${mode.fps} fps, image un peu sombre.${more}`, warn: true };
  }
  return { text: `Lumière faible : ${mode.fps} fps pour une image nette.${more}`, warn: true };
}

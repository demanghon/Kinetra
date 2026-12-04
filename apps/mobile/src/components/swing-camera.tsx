/**
 * Swing camera mode (ticket 23): the modes the selected camera offers, the light, and the
 * resolution × frame rate to film at (auto or manual), shared by the calibration screen and the
 * session recorder. The native camera is `kinetra-camera` (CameraX); without it (Expo Go, web)
 * the screens fall back to expo-camera and no mode can be chosen.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NativeSyntheticEvent } from "react-native";
import { KinetraCameraView, kinetraCameraAvailable } from "../../modules/kinetra-camera/index.ts";
import {
  cameraKey,
  lensRows,
  modeExplanation,
  modeId,
  offeredModes,
  resolveChoice,
  type CameraKey,
  type Facing,
  type Lens,
  type LightSample,
  type VideoMode,
} from "../domain/video-mode.ts";
import { useKinetra } from "../state/kinetra-store.tsx";

export { KinetraCameraView, kinetraCameraAvailable };

/** Modes reported by the native camera, kept for the whole app run (they never change). */
const modesCache: Partial<Record<Facing, VideoMode[]>> = {};

/** Mode used before any calibration on this camera: safe on every phone. */
export const FALLBACK_MODE: VideoMode = { fps: 60, quality: "FHD", width: 1920, height: 1080, highSpeed: false };

export const zoomForLens = (facing: Facing, lens: Lens) => (facing === "back" && lens === "0.5x" ? 0.5 : 1);

/**
 * Lens + frame rate of one camera side, chosen together (the 0.5× only films at 60 fps): auto
 * takes the 1× at the fastest rate the light allows; touching a rate of another lens selects it.
 */
export function useVideoMode(facing: Facing) {
  const { videoModeChoices, setVideoModeChoice, setCalibratedVideoMode, cameraLens, setCameraLens } = useKinetra();
  const [modes, setModes] = useState<Partial<Record<Facing, VideoMode[]>>>(() => ({ ...modesCache }));
  const [light, setLight] = useState<LightSample | null>(null);
  const prevAuto = useRef<Partial<Record<Facing, VideoMode>>>({});

  const rows = useMemo(() => lensRows(modes[facing] ?? [], facing), [modes, facing]);
  const bestBackFps = useMemo(() => offeredModes(modes.back ?? [], "1x", "back")[0]?.fps, [modes]);
  const choice = videoModeChoices[facing];
  const { lens, mode, auto } = resolveChoice(rows, choice, light, prevAuto.current[facing]);
  if (auto && mode) prevAuto.current[facing] = mode;
  const key: CameraKey = cameraKey(facing, lens);
  const offered = rows.find((r) => r.lens === lens)?.offered ?? [];
  const explanation = modeExplanation({ key, offered, mode, auto, light, bestBackFps });
  const modeKey = mode ? modeId(mode) + (mode.highSpeed ? "hs" : "") : "";

  // The session films with the lens and mode resolved here.
  useEffect(() => {
    if (facing === "back" && rows.length > 0 && lens !== cameraLens) setCameraLens(lens);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing, lens, rows.length]);
  useEffect(() => {
    if (mode) setCalibratedVideoMode(key, mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, modeKey]);

  // A new camera means a new scene exposure: measure again.
  useEffect(() => setLight(null), [facing, lens]);

  const onModes = useCallback((e: NativeSyntheticEvent<{ facing: Facing; modes: VideoMode[] }>) => {
    const { facing: f, modes: list } = e.nativeEvent;
    modesCache[f] = list;
    setModes((prev) => ({ ...prev, [f]: list }));
  }, []);
  const onLight = useCallback((e: NativeSyntheticEvent<LightSample>) => setLight(e.nativeEvent), []);
  /** "auto" or a `choiceId(lens, mode)`. */
  const choose = useCallback((id: string) => setVideoModeChoice(facing, id), [facing, setVideoModeChoice]);

  return { key, rows, lens, mode, auto, light, explanation, bestBackFps, onModes, onLight, choose };
}

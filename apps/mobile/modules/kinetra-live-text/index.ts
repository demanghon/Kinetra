/**
 * Live on-device text recognition on the camera stream (Android): CameraX ImageAnalysis +
 * bundled ML Kit, no still captures (no preview flicker), sharpness-gated (REQ-BAG-002).
 * Absent in Expo Go / web / iOS for now: `LiveTextCamera` is then null.
 */
import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { NativeModule } from "expo";
import type { ComponentType } from "react";
import type { ViewProps } from "react-native";

export interface LiveTextEvent {
  lines: string[];
  sharpness: number;
  skipped: boolean;
}

export interface LiveTextCameraProps extends ViewProps {
  active: boolean;
  minIntervalMs?: number;
  minSharpness?: number;
  /** Scan rectangle as fractions of the view [left, top, right, bottom]: only it is read. */
  cropRect?: [number, number, number, number];
  /** Phone torch (engraved metal reads better lit). */
  torch?: boolean;
  /** Dev only: save every analysed frame + crop + ML Kit lines to Android/data/<pkg>/files/scan-debug/. */
  debugRecord?: boolean;
  onText?: (e: { nativeEvent: LiveTextEvent }) => void;
  onError?: (e: { nativeEvent: { message: string } }) => void;
}

function load(): ComponentType<LiveTextCameraProps> | null {
  // The native module only exists in the Kinetra dev client / release build (not Expo Go, web, iOS yet).
  if (!requireOptionalNativeModule("KinetraLiveText")) return null;
  try {
    return requireNativeView<LiveTextCameraProps>("KinetraLiveText");
  } catch {
    return null;
  }
}

export const LiveTextCamera = load();

export interface ImageTextLine {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  confidence: number | null;
}

export interface ImageTextResult {
  width: number;
  height: number;
  lines: ImageTextLine[];
}

type LiveTextNativeModule = NativeModule & { recognizeImageAsync(uri: string): Promise<ImageTextResult> };

/**
 * One-shot on-device OCR of a still photo (bundled ML Kit, REQ-SIM-006). Null outside the
 * Kinetra dev client / Android (then the UI falls back to manual entry).
 */
export const recognizeImageAsync: ((uri: string) => Promise<ImageTextResult>) | null = (() => {
  const mod = requireOptionalNativeModule<LiveTextNativeModule>("KinetraLiveText");
  if (!mod || typeof mod.recognizeImageAsync !== "function") return null;
  return (uri: string) => mod.recognizeImageAsync(uri);
})();

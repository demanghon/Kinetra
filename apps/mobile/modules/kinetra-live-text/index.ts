/**
 * Live on-device text recognition on the camera stream (Android): CameraX ImageAnalysis +
 * bundled ML Kit, no still captures (no preview flicker), sharpness-gated (REQ-BAG-002).
 * Absent in Expo Go / web / iOS for now: `LiveTextCamera` is then null.
 */
import { requireNativeView, requireOptionalNativeModule } from "expo";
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

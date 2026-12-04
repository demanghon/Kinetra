/**
 * Swing camera (Android, ticket 23): CameraX preview + video at the chosen resolution and frame
 * rate (up to 240 fps on the main lens), the modes the selected camera really offers, the light
 * (auto-exposure) and the measured frame rate of each clip. Absent in Expo Go / web / iOS:
 * `KinetraCameraView` is then null and the app falls back to expo-camera.
 */
import type { ComponentType, Ref } from "react";
import type { NativeSyntheticEvent, ViewProps } from "react-native";
import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { LightSample, VideoMode } from "../../src/domain/video-mode.ts";

export interface RecordedClip {
  uri: string;
  startedAtMs: number;
  stoppedAtMs: number;
  requestedFps: number;
  /** From the frame timestamps of the file (what was really filmed). */
  measuredFps: number;
  width: number;
  height: number;
  durationS: number;
  hasAudio: boolean;
}

export interface KinetraCameraHandle {
  startRecording(maxDurationS: number): Promise<RecordedClip>;
  stopRecording(): Promise<void>;
}

export interface KinetraCameraProps extends ViewProps {
  ref?: Ref<KinetraCameraHandle>;
  facing: "back" | "front";
  /** Zoom ratio: 0.5 = ultra-wide on phones that have one, 1 = main lens. */
  zoom: number;
  /** 0 = let the camera choose (preview only). */
  fps: number;
  quality: VideoMode["quality"];
  highSpeed: boolean;
  torch?: boolean;
  mute?: boolean;
  active?: boolean;
  onCameraReady?: (e: NativeSyntheticEvent<{ facing: string; fps: number; quality: string; highSpeed: boolean }>) => void;
  onModes?: (e: NativeSyntheticEvent<{ facing: "back" | "front"; modes: VideoMode[] }>) => void;
  onLight?: (e: NativeSyntheticEvent<LightSample>) => void;
  onCameraError?: (e: NativeSyntheticEvent<{ message: string }>) => void;
}

export const kinetraCameraAvailable = requireOptionalNativeModule("KinetraCamera") !== null;

export const KinetraCameraView: ComponentType<KinetraCameraProps> | null = kinetraCameraAvailable
  ? requireNativeView<KinetraCameraProps>("KinetraCamera")
  : null;

/**
 * On-device pose track of a swing clip (Android, ticket 20): bundled MediaPipe Pose Landmarker
 * Full + MediaCodec decode + audio impact envelope, 100 % offline. The swing analysis itself
 * (P1–P10, marks, metrics) is `src/domain/swing-analysis.ts`.
 * Absent in Expo Go / web / iOS for now: `KinetraPose` is then null.
 */
import { requireOptionalNativeModule } from "expo";
import type { NativeModule } from "expo";

export interface PoseProgressEvent {
  id: string;
  done: number;
  total: number;
}

type Events = { onProgress: (e: PoseProgressEvent) => void };

declare class KinetraPoseNative extends NativeModule<Events> {
  /** JSON string of a `PoseTrack` (see swing-analysis.ts). */
  extractPoseTrackAsync(uri: string, id: string, preferGpu: boolean): Promise<string>;
  cancel(): void;
}

export const KinetraPose = requireOptionalNativeModule<KinetraPoseNative>("KinetraPose");

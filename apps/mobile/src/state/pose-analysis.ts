/**
 * On-device swing video analysis (ticket 20, spec 00 / ADR-0005): pose track from the native
 * module `kinetra-pose` (bundled MediaPipe), then the TypeScript swing analysis. No PC, no network.
 */
import { KinetraPose } from "../../modules/kinetra-pose/index.ts";
import type { RealMediaPipeVideoData } from "../domain/metric-catalog.ts";
import { analyzePoseTrack, type PoseTrack } from "../domain/swing-analysis.ts";
import { swingAnalysisContext, type AnalysisContext } from "../domain/video-analysis.ts";

export const onDeviceAnalysisAvailable = KinetraPose !== null;

let seq = 0;

/**
 * Null when the module is missing (Expo Go, web, iOS) or the clip cannot be analysed (too few
 * pose frames, unreadable video): the clip stays playable, metrics stay unmeasured.
 */
export async function analyzeClipOnDevice(
  uri: string,
  ctx: AnalysisContext,
  onProgress?: (fraction: number) => void
): Promise<RealMediaPipeVideoData | null> {
  if (!KinetraPose) return null;
  const id = `pose-${Date.now()}-${++seq}`;
  const sub = onProgress
    ? KinetraPose.addListener("onProgress", (e) => {
        if (e.id === id && e.total > 0) onProgress(Math.min(1, e.done / e.total));
      })
    : null;
  try {
    // CPU (XNNPACK), not GPU: as fast on the Pixel 9 Pro for an 8 s 1080p60 clip (≈ 8 s) and
    // closer to the companion's landmarks (ticket 20 measurements).
    const json = await KinetraPose.extractPoseTrackAsync(uri, id, false);
    const track = JSON.parse(json) as PoseTrack;
    return analyzePoseTrack(track, swingAnalysisContext(ctx));
  } catch (e) {
    console.warn("[kinetra-pose] analyse impossible", e);
    return null;
  } finally {
    sub?.remove();
  }
}

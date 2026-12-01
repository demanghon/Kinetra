/**
 * Test-mode upload queue planning (REQ-SIM-005, ADR-0009) — pure decisions, no I/O.
 *
 * One queue item = one capture bundle. Binary files go first (`PUT …/files/<name>`), the
 * metadata last (`POST …/meta`): the companion validates it against the schema and checks
 * that every referenced, uploaded file is present, so the metadata acts as the commit.
 * Videos may wait for Wi-Fi; the metadata is then sent with `upload_state: "deferred_wifi"`
 * and re-sent (new revision) once the video is up.
 */

export type UploadFileKind = "ksw1" | "video" | "reference";
export type NetworkKind = "wifi" | "cellular" | "other" | "none" | "unknown";

export interface QueueFile {
  name: string;
  kind: UploadFileKind;
  localUri: string;
  bytes: number;
  uploaded: boolean;
}

export interface QueueItem {
  sessionId: string;
  captureId: string;
  files: QueueFile[];
  /** Bumped whenever capture.json changes on the phone (pairing confirmed, video uploaded…). */
  metaRevision: number;
  metaUploadedRevision: number;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
  /** Schema rejection by the companion: no automatic retry until the bundle changes. */
  rejected: boolean;
  createdAt: number;
  /** false while the bundle is still being assembled (waiting for the IMU swing or the video). */
  ready: boolean;
}

export interface PlanContext {
  now: number;
  testMode: boolean;
  network: NetworkKind;
  videosWifiOnly: boolean;
  companionReachable: boolean;
}

export type UploadStep =
  | { action: "upload_file"; file: QueueFile }
  | { action: "upload_meta"; videoState: "uploaded" | "deferred_wifi" | "local_only" }
  | { action: "wait"; reason: WaitReason; until?: number }
  | { action: "done" };

export type WaitReason =
  | "test_mode_off"
  | "not_ready"
  | "rejected"
  | "offline"
  | "companion_unreachable"
  | "backoff"
  | "video_waiting_wifi";

const FILE_ORDER: Record<UploadFileKind, number> = { ksw1: 0, reference: 1, video: 2 };

export function videoAllowed(ctx: Pick<PlanContext, "network" | "videosWifiOnly">): boolean {
  if (!ctx.videosWifiOnly) return true;
  return ctx.network === "wifi" || ctx.network === "other"; // other = ethernet / VPN-only interface
}

export function videoStateFor(item: QueueItem, ctx: Pick<PlanContext, "network" | "videosWifiOnly">): "uploaded" | "deferred_wifi" | "local_only" {
  const video = item.files.find((f) => f.kind === "video");
  if (!video) return "local_only";
  if (video.uploaded) return "uploaded";
  return videoAllowed(ctx) ? "local_only" : "deferred_wifi";
}

/** What to do next for one item. Nothing is ever sent when test mode is off (REQ-SIM-005). */
export function planNextStep(item: QueueItem, ctx: PlanContext): UploadStep {
  if (!ctx.testMode) return { action: "wait", reason: "test_mode_off" };
  if (!item.ready) return { action: "wait", reason: "not_ready" };
  if (item.rejected) return { action: "wait", reason: "rejected" };
  const pendingFiles = item.files.filter((f) => !f.uploaded).sort((a, b) => FILE_ORDER[a.kind] - FILE_ORDER[b.kind]);
  const metaPending = item.metaUploadedRevision < item.metaRevision;
  if (pendingFiles.length === 0 && !metaPending) return { action: "done" };

  const sendableFiles = pendingFiles.filter((f) => f.kind !== "video" || videoAllowed(ctx));
  if (sendableFiles.length === 0 && !metaPending) return { action: "wait", reason: "video_waiting_wifi" };

  if (ctx.network === "none") return { action: "wait", reason: "offline" };
  if (!ctx.companionReachable) return { action: "wait", reason: "companion_unreachable" };
  if (item.nextAttemptAt > ctx.now) return { action: "wait", reason: "backoff", until: item.nextAttemptAt };

  if (sendableFiles.length > 0) return { action: "upload_file", file: sendableFiles[0] };
  return { action: "upload_meta", videoState: videoStateFor(item, ctx) };
}

/** Exponential backoff 2 s → 5 min, with ±20 % jitter (jitter ∈ [0,1), 0.5 = none). */
export function backoffMs(attempts: number, jitter = 0.5): number {
  const base = Math.min(5 * 60_000, 2000 * 2 ** Math.max(0, attempts - 1));
  return Math.round(base * (0.8 + 0.4 * jitter));
}

export function markFailure(item: QueueItem, error: string, now: number, opts: { rejected?: boolean; jitter?: number } = {}): QueueItem {
  const attempts = item.attempts + 1;
  return {
    ...item,
    attempts,
    lastError: error,
    rejected: Boolean(opts.rejected),
    nextAttemptAt: now + backoffMs(attempts, opts.jitter),
  };
}

export function markFileUploaded(item: QueueItem, name: string): QueueItem {
  const files = item.files.map((f) => (f.name === name ? { ...f, uploaded: true } : f));
  const wasVideo = item.files.some((f) => f.name === name && f.kind === "video" && !f.uploaded);
  return {
    ...item,
    files,
    attempts: 0,
    lastError: null,
    nextAttemptAt: 0,
    // The metadata mentions the video upload state: re-send it once the video is up.
    metaRevision: wasVideo && item.metaUploadedRevision >= item.metaRevision ? item.metaRevision + 1 : item.metaRevision,
  };
}

export function markMetaUploaded(item: QueueItem, revision: number): QueueItem {
  return { ...item, metaUploadedRevision: Math.max(item.metaUploadedRevision, revision), attempts: 0, lastError: null, nextAttemptAt: 0 };
}

/** The bundle changed on the phone (pairing, sensor mount…): re-send the metadata, clear a rejection. */
export function bumpMeta(item: QueueItem): QueueItem {
  return { ...item, metaRevision: item.metaRevision + 1, rejected: false, attempts: 0, nextAttemptAt: 0, lastError: null };
}

export interface QueueSummary {
  total: number;
  done: number;
  pending: number;
  waitingWifi: number;
  assembling: number;
  errors: number;
  pendingBytes: number;
}

export function summarizeQueue(items: QueueItem[], ctx: Pick<PlanContext, "network" | "videosWifiOnly">): QueueSummary {
  const s: QueueSummary = { total: items.length, done: 0, pending: 0, waitingWifi: 0, assembling: 0, errors: 0, pendingBytes: 0 };
  for (const item of items) {
    const pending = item.files.filter((f) => !f.uploaded);
    const metaPending = item.metaUploadedRevision < item.metaRevision;
    s.pendingBytes += pending.reduce((acc, f) => acc + f.bytes, 0);
    if (!item.ready) s.assembling += 1;
    else if (item.rejected || item.lastError) s.errors += 1;
    else if (pending.length === 0 && !metaPending) s.done += 1;
    else if (!metaPending && pending.every((f) => f.kind === "video") && !videoAllowed(ctx)) s.waitingWifi += 1;
    else s.pending += 1;
  }
  return s;
}

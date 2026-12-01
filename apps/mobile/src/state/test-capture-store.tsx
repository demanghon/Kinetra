/**
 * Test mode (ADR-0009, REQ-SIM-005/006): opt-in capture channel phone → companion over Tailscale.
 *
 * - Off by default. While off, nothing is uploaded and recorded clips are not copied into bundles.
 * - One bundle per swing: raw `.ksw1` from the KinetraSwing BLE service + the session clip +
 *   context snapshots (golfer, active club, sensor mount asked once per session, session info).
 * - Persistent upload queue (AsyncStorage index + files under <documents>/test-captures/),
 *   retried with backoff, videos optionally deferred to Wi-Fi.
 * - Reference launch monitor shots (CSV / screen photo OCR / manual) paired and confirmed by the
 *   golfer, then attached to the bundles (`reference_shot`) and re-sent.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type * as NetworkModule from "expo-network";
import { Directory, File } from "expo-file-system";
import { useKinetra } from "./kinetra-store.tsx";
import {
  CAPTURE_KSW1_FILE,
  CAPTURE_VIDEO_FILE,
  buildCaptureMetadata,
  isDraftReady,
  matchImuToVideos,
  newCaptureId,
  newSessionId,
  type CaptureVideoInput,
  type ReferenceShotRecord,
  type SensorMountInfo,
  type TestSessionInfo,
  type VideoUploadState,
} from "../domain/capture-bundle.ts";
import type { BagClubItem, GolferProfile } from "../domain/club-catalog.ts";
import { sensorUsToPhoneMs, type Ksw1Header } from "../domain/ksw1-protocol.ts";
import type { ParsedRefShot } from "../domain/reference-import.ts";
import {
  bumpMeta,
  markFailure,
  markFileUploaded,
  markMetaUploaded,
  planNextStep,
  summarizeQueue,
  type NetworkKind,
  type QueueFile,
  type QueueItem,
  type QueueSummary,
} from "../domain/upload-queue.ts";
import { Ksw1BleClient, type BleClientState } from "../services/ksw1-ble-client.ts";
import {
  bundleDir,
  capturesRoot,
  copyInto,
  fileSize,
  pingCompanion,
  uploadFile,
  uploadMeta,
  writeBytes,
  writeMeta,
} from "../services/capture-storage.ts";

const STORAGE_KEY = "kinetra.test.capture.v1";

export interface CaptureDraft {
  captureId: string;
  sessionId: string;
  swingIndex: number;
  createdAt: number;
  session: TestSessionInfo;
  mount: SensorMountInfo;
  golfer: GolferProfile;
  club: BagClubItem;
  video: null | (CaptureVideoInput & { file: string; localUri: string; isDrySwing: boolean; shotId?: string });
  imu: null | { key: string; header: Ksw1Header; file: string; localUri: string; triggerPhoneMs: number | null };
  reference: ReferenceShotRecord | null;
  queued: boolean;
}

export interface ReferenceImport {
  id: string;
  sessionId: string;
  method: ReferenceShotRecord["importMethod"];
  createdAt: number;
  /** Local copy of the CSV / photo (kept, copied into each paired bundle). */
  sourceUri: string | null;
  sourceExt: string | null;
  shots: ParsedRefShot[];
  warnings: string[];
}

interface PersistedState {
  testMode: boolean;
  videosWifiOnly: boolean;
  session: TestSessionInfo;
  mount: SensorMountInfo;
  mountConfirmedSessionId: string | null;
  nextSwingIndex: number;
  drafts: CaptureDraft[];
  queue: QueueItem[];
  referenceImports: ReferenceImport[];
  referenceDevice: string;
  referenceNormalized: boolean | null;
}

function newSession(prev?: TestSessionInfo): TestSessionInfo {
  const now = new Date();
  return {
    sessionId: newSessionId(now),
    startedAt: now.toISOString(),
    kind: prev?.kind ?? "practice",
    ballType: prev?.ballType ?? "range_ball",
    locationLabel: prev?.locationLabel,
    conditions: prev?.conditions,
  };
}

const INITIAL: PersistedState = {
  testMode: false,
  videosWifiOnly: true,
  session: newSession(),
  mount: { enclosureRevision: "bench-tape", imuHeightAboveGripEndMm: 12, totalAddedMassG: 10, faceAlignmentOffsetDeg: null },
  mountConfirmedSessionId: null,
  nextSwingIndex: 0,
  drafts: [],
  queue: [],
  referenceImports: [],
  referenceDevice: "Trackman 4",
  referenceNormalized: null,
};

export interface RuntimeStatus {
  network: NetworkKind;
  companionReachable: boolean;
  uploading: string | null;
  lastRunAt: number | null;
  lastMessage: string | null;
}

interface TestCaptureValue extends PersistedState {
  hydrated: boolean;
  setTestMode: (on: boolean) => void;
  setVideosWifiOnly: (on: boolean) => void;
  updateSession: (patch: Partial<TestSessionInfo>) => void;
  startNewSession: () => void;
  mountConfirmed: boolean;
  confirmMount: (mount: SensorMountInfo) => void;
  /** Called by the live session for every recorded clip (no-op when test mode is off). */
  registerVideo: (clip: { uri: string; startedAtMs: number; stoppedAtMs: number; isDrySwing: boolean; width?: number; height?: number; hasAudio: boolean; shotId?: string }) => void;
  ble: BleClientState | null;
  bleClient: () => Ksw1BleClient;
  queueSummary: QueueSummary;
  runtime: RuntimeStatus;
  retryNow: () => void;
  sessionDrafts: CaptureDraft[];
  // Reference launch monitor
  setReferenceDevice: (d: string) => void;
  setReferenceNormalized: (n: boolean | null) => void;
  addReferenceImport: (imp: Omit<ReferenceImport, "id" | "sessionId" | "createdAt" | "sourceUri"> & { sourceUri: string | null }) => Promise<void>;
  removeReferenceImport: (id: string) => void;
  applyReferencePairs: (pairs: Array<{ captureId: string; importId: string; shot: ParsedRefShot; pairing: ReferenceShotRecord["pairing"] }>) => Promise<number>;
}

const Ctx = createContext<TestCaptureValue | null>(null);

/** Lazy: an APK built before expo-network was added has no native module (import would throw). */
let networkModule: typeof NetworkModule | null | undefined;
async function currentNetworkKind(): Promise<NetworkKind> {
  if (networkModule === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      networkModule = require("expo-network") as typeof NetworkModule;
    } catch {
      networkModule = null;
    }
  }
  if (!networkModule) return "unknown";
  try {
    const s = await networkModule.getNetworkStateAsync();
    if (s.isConnected === false) return "none";
    // String values of NetworkStateType; VPN / unknown are treated as "not Wi-Fi" for videos (conservative).
    switch (String(s.type)) {
      case "WIFI":
        return "wifi";
      case "CELLULAR":
        return "cellular";
      case "ETHERNET":
        return "other";
      case "NONE":
        return "none";
      default:
        return "unknown";
    }
  } catch {
    return "unknown";
  }
}

export function TestCaptureProvider({ children }: { children: React.ReactNode }) {
  const { golferProfile, activeBagClub, detectedAngle, companionUrl } = useKinetra();
  const stateRef = useRef<PersistedState>(INITIAL);
  const [state, setState] = useState<PersistedState>(INITIAL);
  const [hydrated, setHydrated] = useState(false);
  const [ble, setBle] = useState<BleClientState | null>(null);
  const [runtime, setRuntime] = useState<RuntimeStatus>({ network: "unknown", companionReachable: false, uploading: null, lastRunAt: null, lastMessage: null });
  const runtimeRef = useRef(runtime);
  const clientRef = useRef<Ksw1BleClient | null>(null);
  const ctxRef = useRef({ golferProfile, activeBagClub, detectedAngle, companionUrl });
  ctxRef.current = { golferProfile, activeBagClub, detectedAngle, companionUrl };
  const runningRef = useRef(false);
  const lastPingRef = useRef(0);

  const persist = useCallback(async () => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stateRef.current));
    } catch {
      // storage full: state stays in memory
    }
  }, []);

  const update = useCallback(
    (fn: (s: PersistedState) => PersistedState) => {
      stateRef.current = fn(stateRef.current);
      setState(stateRef.current);
      void persist();
    },
    [persist]
  );

  const setRt = (patch: Partial<RuntimeStatus>) => {
    runtimeRef.current = { ...runtimeRef.current, ...patch };
    setRuntime(runtimeRef.current);
  };

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const p = JSON.parse(raw) as Partial<PersistedState>;
          stateRef.current = { ...INITIAL, ...p };
          setState(stateRef.current);
        }
      } catch {
        // first launch
      } finally {
        setHydrated(true);
      }
    })();
  }, []);

  // ---------------------------------------------------------------------------------------------
  // Bundle assembly
  // ---------------------------------------------------------------------------------------------

  const metaFor = (d: CaptureDraft, videoState?: VideoUploadState) =>
    buildCaptureMetadata({
      captureId: d.captureId,
      swingIndex: d.swingIndex,
      session: d.session,
      golfer: d.golfer,
      club: d.club,
      mount: d.mount,
      imu: d.imu ? { header: d.imu.header, file: d.imu.file } : null,
      video: d.video ? { ...d.video, uploadState: videoState ?? d.video.uploadState } : null,
      reference: d.reference,
      outputs: d.video ? { video_is_dry_swing: d.video.isDrySwing, kinetra_shot_id: d.video.shotId ?? null } : undefined,
    });

  function newDraft(s: PersistedState): CaptureDraft | null {
    const { golferProfile: golfer, activeBagClub: club } = ctxRef.current;
    if (!club) return null;
    const swingIndex = s.nextSwingIndex;
    return {
      captureId: newCaptureId(swingIndex),
      sessionId: s.session.sessionId,
      swingIndex,
      createdAt: Date.now(),
      session: s.session,
      mount: s.mount,
      golfer,
      club,
      video: null,
      imu: null,
      reference: null,
      queued: false,
    };
  }

  const registerVideo: TestCaptureValue["registerVideo"] = (clip) => {
    const s = stateRef.current;
    if (!s.testMode) return;
    void (async () => {
      const windowKey = `v-${clip.startedAtMs}`;
      // Attach to an IMU-only draft of this session whose trigger lies in the clip window.
      const candidates = s.drafts.filter((d) => d.sessionId === s.session.sessionId && d.imu && !d.video && !d.queued);
      const match = matchImuToVideos(
        candidates.map((d) => ({ key: d.captureId, triggerPhoneMs: d.imu!.triggerPhoneMs })),
        [{ key: windowKey, startMs: clip.startedAtMs, stopMs: clip.stoppedAtMs }]
      ).pairs[0];
      let draft = match ? stateRef.current.drafts.find((d) => d.captureId === match.imuKey) ?? null : newDraft(stateRef.current);
      if (!draft) return;
      const dir = bundleDir(draft.sessionId, draft.captureId);
      let localUri = clip.uri;
      try {
        localUri = (await copyInto(dir, clip.uri, CAPTURE_VIDEO_FILE)).uri;
      } catch {
        // keep the original (cache) uri; the upload will report it if it disappears
      }
      draft = {
        ...draft,
        video: {
          file: CAPTURE_VIDEO_FILE,
          localUri,
          view: ctxRef.current.detectedAngle === "face_on" ? "face_on" : "dtl",
          fps: 30,
          width: clip.width ?? 0,
          height: clip.height ?? 0,
          hasAudio: clip.hasAudio,
          uploadState: "local_only",
          recordStartUnixMs: clip.startedAtMs,
          recordStopUnixMs: clip.stoppedAtMs,
          isDrySwing: clip.isDrySwing,
          shotId: clip.shotId,
        },
      };
      const d = draft;
      update((st) => ({
        ...st,
        nextSwingIndex: match ? st.nextSwingIndex : st.nextSwingIndex + 1,
        drafts: match ? st.drafts.map((x) => (x.captureId === d.captureId ? d : x)) : [...st.drafts, d],
      }));
    })();
  };

  /** BLE swing received: written to disk and persisted before the client sends ACK. */
  const onImuSwing = async (sw: { key: string; stream: Uint8Array; header: Ksw1Header }) => {
    const s = stateRef.current;
    const triggerPhoneMs = sensorUsToPhoneMs(sw.header, sw.header.triggerUs);
    const candidates = s.drafts.filter((d) => d.sessionId === s.session.sessionId && d.video && !d.imu && !d.queued);
    const match = matchImuToVideos(
      [{ key: sw.key, triggerPhoneMs }],
      candidates.map((d) => ({ key: d.captureId, startMs: d.video!.recordStartUnixMs, stopMs: d.video!.recordStopUnixMs }))
    ).pairs[0];
    let draft = match ? s.drafts.find((d) => d.captureId === match.videoKey) ?? null : newDraft(s);
    if (!draft) throw new Error("aucun club actif dans le sac");
    const file = writeBytes(bundleDir(draft.sessionId, draft.captureId), CAPTURE_KSW1_FILE, sw.stream);
    draft = { ...draft, imu: { key: sw.key, header: sw.header, file: CAPTURE_KSW1_FILE, localUri: file.uri, triggerPhoneMs } };
    const d = draft;
    stateRef.current = {
      ...stateRef.current,
      nextSwingIndex: match ? stateRef.current.nextSwingIndex : stateRef.current.nextSwingIndex + 1,
      drafts: match ? stateRef.current.drafts.map((x) => (x.captureId === d.captureId ? d : x)) : [...stateRef.current.drafts, d],
    };
    setState(stateRef.current);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stateRef.current)); // durable before ACK
  };

  const bleClient = useCallback(() => {
    if (!clientRef.current) {
      clientRef.current = new Ksw1BleClient({
        onState: setBle,
        onSwing: onImuSwing,
        isStored: (key) => stateRef.current.drafts.some((d) => d.imu?.key === key),
      });
      setBle(clientRef.current.getState());
    }
    return clientRef.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => clientRef.current?.destroy(), []);

  /** Turns finished drafts into queue items (writes capture.json next to the files). */
  const enqueueReadyDrafts = () => {
    const s = stateRef.current;
    const sensorConnected = Boolean(clientRef.current?.getState().deviceId);
    const now = Date.now();
    const ready = s.drafts.filter(
      (d) => !d.queued && isDraftReady({ createdAt: d.createdAt, hasVideo: Boolean(d.video), hasImu: Boolean(d.imu) }, now, { sensorConnected })
    );
    if (ready.length === 0) return;
    const items: QueueItem[] = [];
    for (const d of ready) {
      try {
        writeMeta(bundleDir(d.sessionId, d.captureId), metaFor(d));
      } catch {
        // the meta is rebuilt at upload time anyway
      }
      const files: QueueFile[] = [];
      if (d.imu) files.push({ name: d.imu.file, kind: "ksw1", localUri: d.imu.localUri, bytes: fileSize(d.imu.localUri), uploaded: false });
      if (d.video) files.push({ name: d.video.file, kind: "video", localUri: d.video.localUri, bytes: fileSize(d.video.localUri), uploaded: false });
      if (d.reference?.sourceFile) {
        const uri = new File(bundleDir(d.sessionId, d.captureId), d.reference.sourceFile).uri;
        files.push({ name: d.reference.sourceFile, kind: "reference", localUri: uri, bytes: fileSize(uri), uploaded: false });
      }
      items.push({
        sessionId: d.sessionId,
        captureId: d.captureId,
        files,
        metaRevision: 1,
        metaUploadedRevision: 0,
        attempts: 0,
        nextAttemptAt: 0,
        lastError: null,
        rejected: false,
        createdAt: now,
        ready: true,
      });
    }
    const ids = new Set(ready.map((d) => d.captureId));
    update((st) => ({
      ...st,
      drafts: st.drafts.map((d) => (ids.has(d.captureId) ? { ...d, queued: true } : d)),
      queue: [...st.queue, ...items],
    }));
  };

  // ---------------------------------------------------------------------------------------------
  // Upload runner
  // ---------------------------------------------------------------------------------------------

  const patchQueueItem = (captureId: string, fn: (q: QueueItem) => QueueItem) =>
    update((st) => ({ ...st, queue: st.queue.map((q) => (q.captureId === captureId ? fn(q) : q)) }));

  const runUploads = useCallback(async (force = false) => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      enqueueReadyDrafts();
      const s = stateRef.current;
      if (!s.testMode) return; // REQ-SIM-005: nothing leaves the phone outside test mode
      const net = await currentNetworkKind();
      const url = ctxRef.current.companionUrl;
      let reachable = runtimeRef.current.companionReachable;
      const pending = s.queue.some((q) => q.ready && !q.rejected && (q.metaUploadedRevision < q.metaRevision || q.files.some((f) => !f.uploaded)));
      if (pending && (force || !reachable || Date.now() - lastPingRef.current > 30_000)) {
        reachable = net !== "none" && (await pingCompanion(url));
        lastPingRef.current = Date.now();
      }
      setRt({ network: net, companionReachable: reachable, lastRunAt: Date.now() });
      if (!pending) return;

      // Process items until nothing is actionable (one step at a time, persisted after each).
      for (let guard = 0; guard < 200; guard++) {
        const st = stateRef.current;
        if (!st.testMode) return;
        const ctx = { now: force ? Number.MAX_SAFE_INTEGER : Date.now(), testMode: st.testMode, network: net, videosWifiOnly: st.videosWifiOnly, companionReachable: reachable };
        let did = false;
        for (const item of st.queue) {
          const step = planNextStep(item, ctx);
          if (step.action === "upload_file") {
            setRt({ uploading: `${item.captureId} · ${step.file.name}` });
            const res = await uploadFile(url, item.sessionId, item.captureId, step.file);
            if (res.ok) patchQueueItem(item.captureId, (q) => markFileUploaded(q, step.file.name));
            else {
              patchQueueItem(item.captureId, (q) => markFailure(q, res.error, Date.now(), { rejected: res.rejected, jitter: Math.random() }));
              if (!res.rejected) reachable = await pingCompanion(url);
            }
            did = true;
            break;
          }
          if (step.action === "upload_meta") {
            const draft = st.drafts.find((d) => d.captureId === item.captureId);
            if (!draft) {
              patchQueueItem(item.captureId, (q) => markFailure(q, "brouillon introuvable", Date.now(), { rejected: true }));
              did = true;
              break;
            }
            setRt({ uploading: `${item.captureId} · capture.json` });
            const meta = metaFor(draft, step.videoState);
            try {
              writeMeta(bundleDir(draft.sessionId, draft.captureId), meta);
            } catch {
              // local copy best effort
            }
            const rev = item.metaRevision;
            const res = await uploadMeta(url, meta);
            if (res.ok) patchQueueItem(item.captureId, (q) => markMetaUploaded(q, rev));
            else patchQueueItem(item.captureId, (q) => markFailure(q, res.error, Date.now(), { rejected: res.rejected, jitter: Math.random() }));
            did = true;
            break;
          }
        }
        if (!did) break;
        force = false;
      }
      setRt({ companionReachable: reachable });
    } finally {
      runningRef.current = false;
      setRt({ uploading: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const t = setInterval(() => void runUploads(false), 5000);
    return () => clearInterval(t);
  }, [hydrated, runUploads]);

  // ---------------------------------------------------------------------------------------------
  // Reference launch monitor
  // ---------------------------------------------------------------------------------------------

  const addReferenceImport: TestCaptureValue["addReferenceImport"] = async (imp) => {
    const s = stateRef.current;
    const id = `ref-${Date.now()}`;
    let sourceUri: string | null = null;
    if (imp.sourceUri) {
      try {
        const dir = new Directory(capturesRoot(), s.session.sessionId, "reference-sources");
        if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
        sourceUri = (await copyInto(dir, imp.sourceUri, `${id}${imp.sourceExt ?? ""}`)).uri;
      } catch {
        sourceUri = imp.sourceUri;
      }
    }
    update((st) => ({
      ...st,
      referenceImports: [...st.referenceImports, { ...imp, id, sessionId: s.session.sessionId, createdAt: Date.now(), sourceUri }],
    }));
  };

  const applyReferencePairs: TestCaptureValue["applyReferencePairs"] = async (pairs) => {
    const s = stateRef.current;
    let applied = 0;
    const draftPatches = new Map<string, CaptureDraft>();
    const refFiles = new Map<string, QueueFile>();
    for (const p of pairs) {
      const draft = s.drafts.find((d) => d.captureId === p.captureId);
      const imp = s.referenceImports.find((i) => i.id === p.importId);
      if (!draft || !imp) continue;
      let sourceFile: string | null = null;
      if (imp.sourceUri) {
        const name = `reference${imp.sourceExt ?? ""}`;
        try {
          const copied = await copyInto(bundleDir(draft.sessionId, draft.captureId), imp.sourceUri, name);
          sourceFile = name;
          refFiles.set(draft.captureId, { name, kind: "reference", localUri: copied.uri, bytes: fileSize(copied.uri), uploaded: false });
        } catch {
          sourceFile = null;
        }
      }
      draftPatches.set(draft.captureId, {
        ...draft,
        reference: {
          device: s.referenceDevice || "unknown",
          importMethod: imp.method,
          shotNumber: p.shot.shotNumber,
          shotTime: p.shot.shotTime,
          normalized: s.referenceNormalized,
          pairing: p.pairing,
          sourceFile,
          values: p.shot.values,
        },
      });
      applied++;
    }
    update((st) => ({
      ...st,
      drafts: st.drafts.map((d) => draftPatches.get(d.captureId) ?? d),
      queue: st.queue.map((q) => {
        if (!draftPatches.has(q.captureId)) return q;
        const rf = refFiles.get(q.captureId);
        const files = rf ? [...q.files.filter((f) => f.kind !== "reference"), rf] : q.files;
        return bumpMeta({ ...q, files });
      }),
    }));
    // Drafts not queued yet get the reference with their first metadata upload.
    void runUploads(true);
    return applied;
  };

  // ---------------------------------------------------------------------------------------------

  const value: TestCaptureValue = {
    ...state,
    hydrated,
    setTestMode: (on) => update((st) => ({ ...st, testMode: on })),
    setVideosWifiOnly: (on) => update((st) => ({ ...st, videosWifiOnly: on })),
    updateSession: (patch) => update((st) => ({ ...st, session: { ...st.session, ...patch } })),
    startNewSession: () => update((st) => ({ ...st, session: newSession(st.session), nextSwingIndex: 0, mountConfirmedSessionId: null })),
    mountConfirmed: state.mountConfirmedSessionId === state.session.sessionId,
    confirmMount: (mount) => update((st) => ({ ...st, mount, mountConfirmedSessionId: st.session.sessionId })),
    registerVideo,
    ble,
    bleClient,
    queueSummary: useMemo(() => summarizeQueue(state.queue, { network: runtime.network, videosWifiOnly: state.videosWifiOnly }), [state.queue, runtime.network, state.videosWifiOnly]),
    runtime,
    retryNow: () => {
      update((st) => ({ ...st, queue: st.queue.map((q) => (q.rejected ? bumpMeta(q) : { ...q, nextAttemptAt: 0 })) }));
      void runUploads(true);
    },
    sessionDrafts: useMemo(() => state.drafts.filter((d) => d.sessionId === state.session.sessionId).sort((a, b) => a.swingIndex - b.swingIndex), [state.drafts, state.session.sessionId]),
    setReferenceDevice: (d) => update((st) => ({ ...st, referenceDevice: d })),
    setReferenceNormalized: (n) => update((st) => ({ ...st, referenceNormalized: n })),
    addReferenceImport,
    removeReferenceImport: (id) => update((st) => ({ ...st, referenceImports: st.referenceImports.filter((i) => i.id !== id) })),
    applyReferencePairs,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTestCapture() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTestCapture must be used inside TestCaptureProvider");
  return v;
}

/** Swing time on the phone clock used for reference pairing (IMU trigger, else clip middle). */
export function draftSwingTimeMs(d: CaptureDraft): number | null {
  if (d.imu?.triggerPhoneMs != null) return d.imu.triggerPhoneMs;
  if (d.video) return (d.video.recordStartUnixMs + d.video.recordStopUnixMs) / 2;
  return null;
}

/** Real strikes only (dry swings are not seen by a launch monitor). */
export function isRealStrike(d: CaptureDraft): boolean {
  if (d.imu) return d.imu.header.classification !== "dry_swing";
  return d.video ? !d.video.isDrySwing : false;
}


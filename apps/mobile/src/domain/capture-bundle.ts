/**
 * Test capture bundle (one swing) — REQ-SIM-005, ADR-0009, schemas/reference-capture.schema.json.
 *
 * Pure builders: no file system, no network. The bundle directory on the phone holds
 * `capture.json` (this metadata), `swing.ksw1` (raw bytes received over BLE), `video.mp4`
 * and, once paired, `reference.csv` / `reference.jpg`. File names inside the metadata are
 * relative to the bundle directory.
 */
import type { BagClubItem, GolferProfile } from "./club-catalog.ts";
import {
  phoneToImuOffsetUs,
  sensorUsToPhoneMs,
  type Ksw1Header,
} from "./ksw1-protocol.ts";

export const CAPTURE_SCHEMA_VERSION = "1.0.0";
export const CAPTURE_META_FILE = "capture.json";
export const CAPTURE_KSW1_FILE = "swing.ksw1";
export const CAPTURE_VIDEO_FILE = "video.mp4";

export type SessionKind = "bench" | "practice" | "reference_launch_monitor";
export type CaptureBallType = "range_ball" | "tour_ball" | "unknown";
export type VideoUploadState = "uploaded" | "deferred_wifi" | "local_only";
export type ReferenceImportMethod = "csv_export" | "screen_photo_ocr" | "manual_entry";
export type ReferencePairing = "auto_confirmed" | "manual" | "unconfirmed";

export interface ReferenceValue {
  value: number | string | null;
  unit: string;
  ocr_confidence?: number | null;
}

export interface TestSessionInfo {
  sessionId: string;
  startedAt: string; // ISO date-time
  kind: SessionKind;
  locationLabel?: string;
  ballType: CaptureBallType;
  conditions?: { indoor?: boolean; temperatureC?: number; altitudeM?: number; windNote?: string };
  notes?: string;
}

export interface SensorMountInfo {
  enclosureRevision: string;
  imuHeightAboveGripEndMm: number;
  totalAddedMassG: number;
  faceAlignmentOffsetDeg?: number | null;
}

export interface CaptureVideoInput {
  view: "dtl" | "face_on";
  /** Nominal fps (expo-camera does not report the real rate). */
  fps: number;
  width: number;
  height: number;
  hasAudio: boolean;
  uploadState: VideoUploadState;
  recordStartUnixMs: number;
  recordStopUnixMs: number;
}

export interface ReferenceShotRecord {
  device: string;
  importMethod: ReferenceImportMethod;
  shotNumber: number | null;
  shotTime: string | null;
  normalized: boolean | null;
  pairing: ReferencePairing;
  sourceFile: string | null;
  values: Record<string, ReferenceValue>;
}

/** JSON shape of schemas/reference-capture.schema.json (snake_case, as stored). */
export interface ReferenceCaptureJson {
  schema_version: "1.0.0";
  capture_id: string;
  swing_index: number;
  session: {
    session_id: string;
    started_at: string;
    kind: SessionKind;
    location_label?: string;
    ball_type?: CaptureBallType;
    conditions?: { indoor?: boolean; temperature_c?: number; altitude_m?: number; wind_note?: string };
    notes?: string;
  };
  clocks: {
    phone_wallclock_impact_ms: number | null;
    imu_impact_us?: number | null;
    phone_to_imu_offset_us?: number | null;
    video_impact_frame?: number | null;
  };
  golfer: { height_cm: number | null; handedness: "right" | "left" };
  club: {
    code: string;
    category: BagClubItem["category"];
    brand: string;
    model: string;
    loft_deg: number;
    length_in: number;
    length_source: "catalog" | "measured";
    lie_deg: number;
    shaft_material: string | null;
    shaft_flex: string | null;
    shaft_model?: string;
    mount_slot_id?: number | null;
  };
  sensor_mount: {
    imu_height_above_grip_end_mm: number;
    enclosure_revision: string;
    total_added_mass_g: number;
    face_alignment_offset_deg?: number | null;
  };
  imu_swing: null | {
    firmware_version: string;
    odr_hz: number;
    accel_full_scale_g: number;
    gyro_full_scale_dps: number;
    temperature_c: number | null;
    battery_mv: number | null;
    samples_file: string;
    pdm_envelope_file: string | null;
    sample_count: number;
    gyro_saturated: boolean;
    accel_saturated_before_impact: boolean;
    classification: "ball_strike" | "dry_swing" | "unknown";
  };
  video: null | {
    file: string;
    view: "dtl" | "face_on";
    fps: number;
    width: number;
    height: number;
    has_audio: boolean;
    upload_state: VideoUploadState;
  };
  kinetra_outputs?: Record<string, unknown> & { algorithm_versions?: Record<string, string> };
  reference_shot: null | {
    device: string;
    import_method: ReferenceImportMethod;
    shot_number: number | null;
    shot_time: string | null;
    normalized: boolean | null;
    pairing: ReferencePairing;
    source_file: string | null;
    values: Record<string, ReferenceValue>;
  };
}

export interface BuildCaptureInput {
  captureId: string;
  swingIndex: number;
  session: TestSessionInfo;
  golfer: GolferProfile;
  club: BagClubItem;
  mount: SensorMountInfo;
  imu: { header: Ksw1Header; file: string } | null;
  video: (CaptureVideoInput & { file: string }) | null;
  reference: ReferenceShotRecord | null;
  /** Free-form extra outputs (kept under kinetra_outputs). */
  outputs?: Record<string, unknown>;
}

export const CAPTURE_ALGORITHM_VERSIONS: Record<string, string> = {
  "ksw1-protocol": "1",
  "capture-bundle": "1",
};

function pad(n: number, w = 2) {
  return String(n).padStart(w, "0");
}

/** `ses-20261201-143005` (local time) — safe for directory names. */
export function newSessionId(now: Date = new Date()): string {
  return `ses-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

/** `cap-007-k3f9q2` — unique inside a session, ≥ 8 chars, [a-z0-9-]. */
export function newCaptureId(swingIndex: number, random: () => number = Math.random): string {
  let suffix = "";
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 6; i++) suffix += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return `cap-${pad(swingIndex, 3)}-${suffix}`;
}

/** Allowed id / file-name characters on both the phone and the companion (path-traversal safe). */
export const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export function isSafeId(id: string): boolean {
  return SAFE_ID_RE.test(id) && !id.includes("..");
}

function omitUndefined<T extends Record<string, unknown>>(o: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "") out[k] = v;
  return out as T;
}

export function buildCaptureMetadata(input: BuildCaptureInput): ReferenceCaptureJson {
  const { session, golfer, club, mount, imu, video, reference } = input;
  const h = imu?.header ?? null;
  const triggerPhoneMs = h ? sensorUsToPhoneMs(h, h.triggerUs) : null;
  const conditions = session.conditions
    ? omitUndefined({
        indoor: session.conditions.indoor,
        temperature_c: session.conditions.temperatureC,
        altitude_m: session.conditions.altitudeM,
        wind_note: session.conditions.windNote,
      })
    : undefined;

  return {
    schema_version: CAPTURE_SCHEMA_VERSION,
    capture_id: input.captureId,
    swing_index: input.swingIndex,
    session: omitUndefined({
      session_id: session.sessionId,
      started_at: session.startedAt,
      kind: session.kind,
      location_label: session.locationLabel,
      ball_type: session.ballType,
      conditions: conditions && Object.keys(conditions).length > 0 ? conditions : undefined,
      notes: session.notes,
    }),
    clocks: {
      // No on-phone audio impact detector yet (REQ-SYNC): null rather than a guess.
      phone_wallclock_impact_ms: null,
      imu_impact_us: h ? h.triggerUs : null,
      phone_to_imu_offset_us: h ? phoneToImuOffsetUs(h) : null,
      video_impact_frame: null,
    },
    golfer: {
      height_cm: golfer.profileConfigured ? golfer.heightCm : null,
      handedness: golfer.handedness,
    },
    club: omitUndefined({
      code: club.code,
      category: club.category,
      brand: club.brand,
      model: club.model,
      loft_deg: club.loftDeg,
      length_in: club.lengthIn,
      length_source: club.lengthMeasured ? "measured" : "catalog",
      lie_deg: club.lieDeg,
      shaft_material: club.shaftMaterial || null,
      shaft_flex: club.shaftFlex || null,
      shaft_model: club.shaftModel,
      mount_slot_id: h && h.mountSlotId > 0 && h.mountSlotId <= 14 ? h.mountSlotId : null,
    }) as ReferenceCaptureJson["club"],
    sensor_mount: {
      imu_height_above_grip_end_mm: mount.imuHeightAboveGripEndMm,
      enclosure_revision: mount.enclosureRevision,
      total_added_mass_g: mount.totalAddedMassG,
      face_alignment_offset_deg: mount.faceAlignmentOffsetDeg ?? null,
    },
    imu_swing:
      h && imu
        ? {
            firmware_version: h.fwVersion || "unknown",
            odr_hz: h.odrHz,
            accel_full_scale_g: h.accelFsG,
            gyro_full_scale_dps: h.gyroFsDps,
            temperature_c: h.tempC,
            battery_mv: h.batteryMv || null,
            samples_file: imu.file,
            // The PDM envelope is embedded at the end of the .ksw1 stream (spec 01 §4.1).
            pdm_envelope_file: null,
            sample_count: h.sampleCount,
            gyro_saturated: h.gyroSatAny,
            accel_saturated_before_impact: h.accelSatBeforeTrigger,
            classification: h.classification,
          }
        : null,
    video: video
      ? {
          file: video.file,
          view: video.view,
          fps: video.fps,
          width: Math.max(0, Math.round(video.width)),
          height: Math.max(0, Math.round(video.height)),
          has_audio: video.hasAudio,
          upload_state: video.uploadState,
        }
      : null,
    kinetra_outputs: {
      algorithm_versions: CAPTURE_ALGORITHM_VERSIONS,
      // Raw wall-clock anchors not covered by `clocks` (schema 1.0.0), kept for offline alignment.
      capture_timing: {
        video_record_start_unix_ms: video ? video.recordStartUnixMs : null,
        video_record_stop_unix_ms: video ? video.recordStopUnixMs : null,
        imu_trigger_phone_unix_ms: triggerPhoneMs,
        video_fps_is_nominal: video ? true : null,
        video_size_unknown: video ? video.width <= 0 || video.height <= 0 : null,
      },
      ...(input.outputs ?? {}),
    },
    reference_shot: reference
      ? {
          device: reference.device,
          import_method: reference.importMethod,
          shot_number: reference.shotNumber,
          shot_time: reference.shotTime,
          normalized: reference.normalized,
          pairing: reference.pairing,
          source_file: reference.sourceFile,
          values: reference.values,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------------------------
// IMU swing ↔ recorded video association (same session, phone clock)
// ---------------------------------------------------------------------------------------------

export interface VideoWindow {
  key: string;
  startMs: number;
  stopMs: number;
}

export interface ImuSwingTime {
  key: string;
  /** Trigger time converted to the phone clock (null if SET_TIME was never received). */
  triggerPhoneMs: number | null;
}

/**
 * Associates each IMU swing with the clip whose recording window (± margin) contains its trigger;
 * each clip is used once, nearest clip centre wins. Unmatched items stay alone (video-only or
 * IMU-only bundles are valid: `imu_swing` / `video` may be null).
 */
export function matchImuToVideos(
  imu: ImuSwingTime[],
  videos: VideoWindow[],
  marginMs = 1500
): { pairs: Array<{ imuKey: string; videoKey: string }>; imuOnly: string[]; videoOnly: string[] } {
  const candidates: Array<{ imuKey: string; videoKey: string; dist: number }> = [];
  for (const s of imu) {
    if (s.triggerPhoneMs === null) continue;
    for (const v of videos) {
      if (s.triggerPhoneMs >= v.startMs - marginMs && s.triggerPhoneMs <= v.stopMs + marginMs) {
        candidates.push({ imuKey: s.key, videoKey: v.key, dist: Math.abs(s.triggerPhoneMs - (v.startMs + v.stopMs) / 2) });
      }
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);
  const usedImu = new Set<string>();
  const usedVid = new Set<string>();
  const pairs: Array<{ imuKey: string; videoKey: string }> = [];
  for (const c of candidates) {
    if (usedImu.has(c.imuKey) || usedVid.has(c.videoKey)) continue;
    usedImu.add(c.imuKey);
    usedVid.add(c.videoKey);
    pairs.push({ imuKey: c.imuKey, videoKey: c.videoKey });
  }
  return {
    pairs,
    imuOnly: imu.filter((s) => !usedImu.has(s.key)).map((s) => s.key),
    videoOnly: videos.filter((v) => !usedVid.has(v.key)).map((v) => v.key),
  };
}

/**
 * A bundle is complete when it has both the IMU swing and the clip, or when its partner is no
 * longer expected (no sensor connected for a clip; `waitMs` elapsed since the last piece arrived).
 */
export function isDraftReady(
  d: { createdAt: number; hasVideo: boolean; hasImu: boolean },
  now: number,
  opts: { sensorConnected: boolean; waitMs?: number }
): boolean {
  if (d.hasVideo && d.hasImu) return true;
  if (d.hasVideo && !opts.sensorConnected) return true;
  return now - d.createdAt >= (opts.waitMs ?? 20_000);
}

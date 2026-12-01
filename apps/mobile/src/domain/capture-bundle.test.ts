import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { SchemaRegistry } from "../../../../src/sim-harness/index.ts";
import {
  CAPTURE_KSW1_FILE,
  CAPTURE_VIDEO_FILE,
  buildCaptureMetadata,
  isSafeId,
  matchImuToVideos,
  newCaptureId,
  newSessionId,
  type BuildCaptureInput,
} from "./capture-bundle.ts";
import { buildDefaultBagClubs } from "./club-catalog.ts";
import { encodeKsw1, parseKsw1Header } from "./ksw1-protocol.ts";
import { parseLaunchMonitorCsv, toReferenceShotRecord } from "./reference-import.ts";
import {
  backoffMs,
  bumpMeta,
  markFailure,
  markFileUploaded,
  markMetaUploaded,
  planNextStep,
  summarizeQueue,
  type PlanContext,
  type QueueItem,
} from "./upload-queue.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const registry = SchemaRegistry.fromDirectory(path.resolve(here, "../../../../schemas"));
const SCHEMA_ID = "https://kinetra.local/schemas/reference-capture.schema.json";

function header() {
  const samples = new Int16Array(6 * 20);
  const parsed = parseKsw1Header(
    encodeKsw1({
      swingId: 3,
      fwVersion: "0.3.1",
      odrHz: 1660,
      accelFsG: 16,
      gyroFsDps: 2000,
      preTriggerSamples: 10,
      startUs: 1_000_000,
      triggerUs: 1_006_024,
      tempC: 21.5,
      batteryMv: 3900,
      mountSlotId: 7,
      flags: 0x20, // dry swing
      phoneUnixMsRef: 1_764_590_000_000,
      sensorUsAtRef: 500_000,
      samples,
      pdm: new Uint16Array(3),
    })
  );
  assert.ok(parsed.ok);
  return parsed.value;
}

function input(): BuildCaptureInput {
  const club = buildDefaultBagClubs().find((c) => c.code === "7i") ?? buildDefaultBagClubs()[0];
  return {
    captureId: newCaptureId(4, () => 0.42),
    swingIndex: 4,
    session: {
      sessionId: newSessionId(new Date(2026, 10, 28, 14, 0, 5)),
      startedAt: new Date(2026, 10, 28, 14, 0, 5).toISOString(),
      kind: "reference_launch_monitor",
      locationLabel: "Practice couvert",
      ballType: "range_ball",
      conditions: { indoor: true, temperatureC: 12 },
    },
    golfer: { gender: "male", handedness: "right", heightCm: 181, profileConfigured: true },
    club: { ...club, lengthMeasured: true },
    mount: { enclosureRevision: "bench-tape", imuHeightAboveGripEndMm: 12, totalAddedMassG: 9.5 },
    imu: { header: header(), file: CAPTURE_KSW1_FILE },
    video: {
      file: CAPTURE_VIDEO_FILE,
      view: "dtl",
      fps: 30,
      width: 1920,
      height: 1080,
      hasAudio: true,
      uploadState: "deferred_wifi",
      recordStartUnixMs: 1_764_590_000_200,
      recordStopUnixMs: 1_764_590_006_200,
    },
    reference: null,
  };
}

test("ids are directory-safe", () => {
  assert.equal(newSessionId(new Date(2026, 10, 28, 9, 5, 7)), "ses-20261128-090507");
  const id = newCaptureId(4, () => 0.42);
  assert.match(id, /^cap-004-[a-z0-9]{6}$/);
  assert.ok(isSafeId(id));
  assert.equal(isSafeId("../etc"), false);
  assert.equal(isSafeId("a/b"), false);
});

test("a full capture bundle conforms to reference-capture.schema.json", () => {
  const meta = buildCaptureMetadata(input());
  const res = registry.validate(SCHEMA_ID, meta);
  assert.deepEqual(res.errors, []);
  assert.equal(meta.club.length_source, "measured");
  assert.equal(meta.club.mount_slot_id, 7);
  assert.equal(meta.imu_swing?.classification, "dry_swing");
  assert.equal(meta.clocks.imu_impact_us, 1_006_024);
  assert.equal(meta.clocks.phone_to_imu_offset_us, 1_764_590_000_000_000 - 500_000);
  const timing = meta.kinetra_outputs?.capture_timing as Record<string, number>;
  assert.equal(timing.imu_trigger_phone_unix_ms, 1_764_590_000_000 + 506.024);
});

test("video-only bundle with a CSV reference shot also conforms (catalog length)", () => {
  const csv = "Shot;Date;Club Speed [mph];Carry [yds];Tag\n1;28/11/2026 14:03:22;84,1;158,2;x\n";
  const shot = parseLaunchMonitorCsv(csv).shots[0];
  const base = input();
  const meta = buildCaptureMetadata({
    ...base,
    club: { ...base.club, lengthMeasured: false },
    imu: null,
    reference: toReferenceShotRecord(shot, {
      device: "Trackman 4",
      importMethod: "csv_export",
      normalized: null,
      pairing: "auto_confirmed",
      sourceFile: "reference.csv",
    }),
  });
  assert.deepEqual(registry.validate(SCHEMA_ID, meta).errors, []);
  assert.equal(meta.club.length_source, "catalog");
  assert.equal(meta.imu_swing, null);
  assert.deepEqual(meta.reference_shot?.values["Club Speed [mph]"], { value: 84.1, unit: "mph" });
});

test("the extended validator catches a bad reference value and a short capture id", () => {
  const meta = buildCaptureMetadata(input()) as any;
  meta.capture_id = "c1";
  meta.reference_shot = {
    device: "Trackman 4",
    import_method: "manual_entry",
    shot_number: 1,
    shot_time: "hier",
    normalized: null,
    pairing: "manual",
    source_file: null,
    values: { carry: { value: 145 } },
  };
  const paths = registry.validate(SCHEMA_ID, meta).errors.map((e) => e.path);
  assert.ok(paths.includes("$.capture_id"));
  assert.ok(paths.includes("$.reference_shot.values.carry.unit"));
  assert.ok(paths.includes("$.reference_shot.shot_time"));
});

test("IMU swings are associated with the clip whose window contains the trigger", () => {
  const r = matchImuToVideos(
    [
      { key: "i1", triggerPhoneMs: 10_500 },
      { key: "i2", triggerPhoneMs: 31_000 },
      { key: "i3", triggerPhoneMs: null },
    ],
    [
      { key: "v1", startMs: 8_000, stopMs: 14_000 },
      { key: "v2", startMs: 20_000, stopMs: 26_000 },
    ]
  );
  assert.deepEqual(r.pairs, [{ imuKey: "i1", videoKey: "v1" }]);
  assert.deepEqual(r.imuOnly, ["i2", "i3"]);
  assert.deepEqual(r.videoOnly, ["v2"]);
});

function item(): QueueItem {
  return {
    sessionId: "ses-1",
    captureId: "cap-001-abcdef",
    files: [
      { name: "video.mp4", kind: "video", localUri: "file:///v", bytes: 20_000_000, uploaded: false },
      { name: "swing.ksw1", kind: "ksw1", localUri: "file:///k", bytes: 40_000, uploaded: false },
    ],
    metaRevision: 1,
    metaUploadedRevision: 0,
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
    rejected: false,
    createdAt: 0,
    ready: true,
  };
}

const ctx = (patch: Partial<PlanContext> = {}): PlanContext => ({
  now: 1000,
  testMode: true,
  network: "cellular",
  videosWifiOnly: true,
  companionReachable: true,
  ...patch,
});

test("queue: nothing leaves the phone when test mode is off", () => {
  assert.deepEqual(planNextStep(item(), ctx({ testMode: false })), { action: "wait", reason: "test_mode_off" });
});

test("queue: on cellular with Wi-Fi-only videos, ksw1 then meta (deferred_wifi), then video on Wi-Fi, then meta again", () => {
  let it = item();
  let step = planNextStep(it, ctx());
  assert.equal(step.action === "upload_file" && step.file.name, "swing.ksw1");
  it = markFileUploaded(it, "swing.ksw1");
  step = planNextStep(it, ctx());
  assert.deepEqual(step, { action: "upload_meta", videoState: "deferred_wifi" });
  it = markMetaUploaded(it, it.metaRevision);
  assert.deepEqual(planNextStep(it, ctx()), { action: "wait", reason: "video_waiting_wifi" });
  assert.equal(summarizeQueue([it], ctx()).waitingWifi, 1);

  step = planNextStep(it, ctx({ network: "wifi" }));
  assert.equal(step.action === "upload_file" && step.file.name, "video.mp4");
  it = markFileUploaded(it, "video.mp4");
  assert.equal(it.metaRevision, 2); // video state changed → meta re-sent
  assert.deepEqual(planNextStep(it, ctx({ network: "wifi" })), { action: "upload_meta", videoState: "uploaded" });
  it = markMetaUploaded(it, 2);
  assert.deepEqual(planNextStep(it, ctx({ network: "wifi" })), { action: "done" });
  assert.equal(summarizeQueue([it], ctx()).done, 1);
});

test("queue: offline / unreachable / backoff / rejection", () => {
  assert.deepEqual(planNextStep(item(), ctx({ network: "none" })), { action: "wait", reason: "offline" });
  assert.deepEqual(planNextStep(item(), ctx({ companionReachable: false })), { action: "wait", reason: "companion_unreachable" });
  let it = markFailure(item(), "HTTP 502", 1000, { jitter: 0.5 });
  assert.equal(it.nextAttemptAt, 1000 + 2000);
  assert.deepEqual(planNextStep(it, ctx()), { action: "wait", reason: "backoff", until: 3000 });
  assert.equal(planNextStep(it, ctx({ now: 3000 })).action, "upload_file");
  assert.equal(backoffMs(20, 0.5), 300_000);
  it = markFailure(item(), "schéma invalide", 1000, { rejected: true });
  assert.deepEqual(planNextStep(it, ctx({ now: 1e9 })), { action: "wait", reason: "rejected" });
  it = bumpMeta(it);
  assert.equal(planNextStep(it, ctx()).action, "upload_file");
  assert.deepEqual(planNextStep({ ...item(), ready: false }, ctx()), { action: "wait", reason: "not_ready" });
});

test("draft readiness waits for the partner piece, not forever", async () => {
  const { isDraftReady } = await import("./capture-bundle.ts");
  assert.equal(isDraftReady({ createdAt: 0, hasVideo: true, hasImu: true }, 1, { sensorConnected: true }), true);
  assert.equal(isDraftReady({ createdAt: 0, hasVideo: true, hasImu: false }, 1000, { sensorConnected: true }), false);
  assert.equal(isDraftReady({ createdAt: 0, hasVideo: true, hasImu: false }, 1000, { sensorConnected: false }), true);
  assert.equal(isDraftReady({ createdAt: 0, hasVideo: false, hasImu: true }, 20_000, { sensorConnected: true }), true);
});

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createCaptureHandler } from "./companion-captures.ts";
import { buildCaptureMetadata, newCaptureId } from "./src/domain/capture-bundle.ts";
import { buildDefaultBagClubs } from "./src/domain/club-catalog.ts";
import { encodeKsw1, parseKsw1Header } from "./src/domain/ksw1-protocol.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

async function withServer(fn: (base: string, root: string) => Promise<void>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kinetra-captures-"));
  const handle = createCaptureHandler({ rootDir: root, schemasDir: path.resolve(here, "../../schemas") });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://x");
    void handle(req, res, url).then((done) => {
      if (!done) {
        res.writeHead(404);
        res.end();
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as { port: number };
  try {
    await fn(`http://127.0.0.1:${port}`, root);
  } finally {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function ksw1() {
  return encodeKsw1({
    swingId: 1,
    fwVersion: "0.3.1",
    odrHz: 1660,
    accelFsG: 16,
    gyroFsDps: 2000,
    preTriggerSamples: 5,
    startUs: 10,
    triggerUs: 3020,
    tempC: 20,
    batteryMv: 3900,
    mountSlotId: 7,
    flags: 0x10,
    phoneUnixMsRef: 1_764_590_000_000,
    sensorUsAtRef: 0,
    samples: new Int16Array(6 * 10),
    pdm: new Uint16Array(2),
  });
}

function meta(sessionId: string, captureId: string, videoState: "uploaded" | "deferred_wifi") {
  const h = parseKsw1Header(ksw1());
  assert.ok(h.ok);
  return buildCaptureMetadata({
    captureId,
    swingIndex: 0,
    session: { sessionId, startedAt: "2026-11-28T13:00:00.000Z", kind: "bench", ballType: "unknown" },
    golfer: { gender: "male", handedness: "right", heightCm: 180, profileConfigured: true },
    club: buildDefaultBagClubs()[0],
    mount: { enclosureRevision: "bench-tape", imuHeightAboveGripEndMm: 10, totalAddedMassG: 8 },
    imu: { header: h.value, file: "swing.ksw1" },
    video: { file: "video.mp4", view: "dtl", fps: 30, width: 0, height: 0, hasAudio: true, uploadState: videoState, recordStartUnixMs: 0, recordStopUnixMs: 1 },
    reference: null,
  });
}

test("companion: upload a bundle (ksw1 + meta, video deferred), list it, then commit the video", async () => {
  await withServer(async (base, root) => {
    const sid = "ses-20261128-140000";
    const cid = newCaptureId(0);
    assert.equal((await (await fetch(`${base}/api/captures/ping`)).json()).ok, true);

    // meta first: refused, the referenced ksw1 is missing
    let r = await fetch(`${base}/api/captures/${sid}/${cid}/meta`, { method: "POST", body: JSON.stringify(meta(sid, cid, "deferred_wifi")) });
    assert.equal(r.status, 422);
    assert.match(JSON.stringify(await r.json()), /swing\.ksw1/);

    const bytes = ksw1();
    r = await fetch(`${base}/api/captures/${sid}/${cid}/files/swing.ksw1`, {
      method: "PUT",
      body: bytes,
      headers: { "X-Kinetra-Sha256": crypto.createHash("sha256").update(bytes).digest("hex") },
    });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/api/captures/${sid}/${cid}/meta`, { method: "POST", body: JSON.stringify(meta(sid, cid, "deferred_wifi")) });
    assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));

    // "uploaded" video state without the video → refused
    r = await fetch(`${base}/api/captures/${sid}/${cid}/meta`, { method: "POST", body: JSON.stringify(meta(sid, cid, "uploaded")) });
    assert.equal(r.status, 422);
    r = await fetch(`${base}/api/captures/${sid}/${cid}/files/video.mp4`, { method: "PUT", body: new Uint8Array(1000) });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/api/captures/${sid}/${cid}/meta`, { method: "POST", body: JSON.stringify(meta(sid, cid, "uploaded")) });
    assert.equal(r.status, 200);

    const sessions = await (await fetch(`${base}/api/captures`)).json();
    assert.equal(sessions.sessions[0].session_id, sid);
    assert.equal(sessions.sessions[0].committed, 1);
    const caps = await (await fetch(`${base}/api/captures/${sid}`)).json();
    assert.deepEqual(caps.captures[0].files.map((f: any) => f.name).sort(), ["capture.json", "swing.ksw1", "video.mp4"]);
    assert.ok(fs.existsSync(path.join(root, sid, cid, "capture.json")));
  });
});

test("companion: rejects corrupt ksw1, bad checksum, unsafe names, unknown types and schema errors", async () => {
  await withServer(async (base) => {
    const sid = "ses-1";
    const cid = "cap-000-aaaaaa";
    const bad = ksw1().slice(0, 70);
    let r = await fetch(`${base}/api/captures/${sid}/${cid}/files/swing.ksw1`, { method: "PUT", body: bad });
    assert.equal(r.status, 422);
    r = await fetch(`${base}/api/captures/${sid}/${cid}/files/swing.ksw1`, { method: "PUT", body: ksw1(), headers: { "X-Kinetra-Sha256": "00" } });
    assert.equal(r.status, 422);
    r = await fetch(`${base}/api/captures/${sid}/${cid}/files/run.sh`, { method: "PUT", body: "x" });
    assert.equal(r.status, 400);
    r = await fetch(`${base}/api/captures/${encodeURIComponent("../etc")}/${cid}/files/a.csv`, { method: "PUT", body: "x" });
    assert.equal(r.status, 400);
    r = await fetch(`${base}/api/captures/${sid}/${cid}/files/capture.json`, { method: "PUT", body: "{}" });
    assert.equal(r.status, 400);
    const m: any = meta(sid, cid, "deferred_wifi");
    m.golfer.handedness = "ambidextrous";
    r = await fetch(`${base}/api/captures/${sid}/${cid}/meta`, { method: "POST", body: JSON.stringify(m) });
    assert.equal(r.status, 422);
    const body = await r.json();
    assert.ok(body.errors.some((e: any) => e.path === "$.golfer.handedness"));
    // session id in body ≠ URL
    r = await fetch(`${base}/api/captures/other/${cid}/meta`, { method: "POST", body: JSON.stringify(meta(sid, cid, "deferred_wifi")) });
    assert.equal(r.status, 422);
  });
});

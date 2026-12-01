import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  INITIAL_SHOT_TELEMETRY,
  KINETRA_BAG_14_CLUBS,
  type ShotTelemetry,
  buildTrajectoryCurve,
} from "./src/data/telemetryPresets.ts";
import { createCaptureHandler } from "./companion-captures.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.KINETRA_MOBILE_PORT || 4173);
const HOST = process.env.KINETRA_MOBILE_HOST || "127.0.0.1";

let simCounter = 1;

export function generateLiveBleShot(slotId: number): ShotTelemetry {
  const club =
    KINETRA_BAG_14_CLUBS.find((c) => c.slotId === slotId) ?? KINETRA_BAG_14_CLUBS[6];

  // Deterministic pseudo-random variation around club physics profile
  const phase = simCounter * 1.37;
  simCounter += 1;

  const baseClubSpeedMph = 110 - (club.loftDeg - 9) * 0.68;
  const clubSpeedMph = Number((baseClubSpeedMph + Math.sin(phase) * 2.1).toFixed(1));
  const clubSpeedKmh = Number((clubSpeedMph * 1.60934).toFixed(1));

  const strikeOffsetMm = Number((Math.cos(phase * 1.3) * 5.2).toFixed(1));
  const strikeVerticalMm = Number((Math.sin(phase * 0.9) * 3.0).toFixed(1));
  const strikeLocation: "toe" | "center" | "heel" =
    strikeOffsetMm > 7.5 ? "toe" : strikeOffsetMm < -7.5 ? "heel" : "center";

  const smashPenalty = Math.min(0.09, Math.abs(strikeOffsetMm) * 0.004);
  const smashFactor = Number((club.targetSmash - smashPenalty).toFixed(2));
  const ballSpeedMph = Number((clubSpeedMph * smashFactor).toFixed(1));
  const ballSpeedKmh = Number((ballSpeedMph * 1.60934).toFixed(1));

  const clubPathDeg = Number((1.4 + Math.sin(phase) * 2.2).toFixed(1));
  const faceAngleDeg = Number((clubPathDeg * 0.45 + Math.cos(phase) * 1.1).toFixed(1));
  const faceToPathDeg = Number((faceAngleDeg - clubPathDeg).toFixed(1));
  const attackAngleDeg = Number(
    (club.slotId === 1 ? 2.1 : -2.5 - (club.loftDeg / 60) * 2.8).toFixed(1)
  );
  const dynamicLoftDeg = Number((club.loftDeg * 0.78 + attackAngleDeg * 0.35).toFixed(1));
  const launchAngleDeg = Number((dynamicLoftDeg * 0.74).toFixed(1));

  const backspinRpm = Math.round(
    club.targetSpinRpm + (faceToPathDeg * 110 - strikeVerticalMm * 95)
  );
  const sidespinRpm = Math.round(faceToPathDeg * 165 - strikeOffsetMm * 28);

  const carryDistanceM = Number(
    (
      ballSpeedMph *
      (1.52 - (club.loftDeg - 9) * 0.0068) *
      (1 - Math.abs(faceToPathDeg) * 0.008)
    ).toFixed(1)
  );
  const apexHeightM = Number((22 + Math.sin((launchAngleDeg * Math.PI) / 55) * 9.5).toFixed(1));
  const flightTimeS = Number((3.8 + carryDistanceM * 0.012).toFixed(1));
  const lateralDispersionM = Number(((sidespinRpm / 100) * 1.35 + faceAngleDeg * 0.9).toFixed(1));

  const shotShape =
    Math.abs(faceToPathDeg) <= 1.0
      ? "Droit (Straight)"
      : faceToPathDeg < 0
        ? "Draw Contrôlé"
        : "Fade Léger";

  const axialGyroTwistDegS = Number((-strikeOffsetMm * 19.5).toFixed(0));
  const leadDeflectionMm = Number(((75 - club.shaftEI) * 0.95 + 10.5).toFixed(1));
  const toeDownDeflectionMm = Number((leadDeflectionMm * 0.29).toFixed(1));

  return {
    id: `live-ble-shot-${Date.now()}-${simCounter}`,
    label: `Coup BLE Live #${simCounter - 1} — ${club.name}`,
    badge: `LIVE #${simCounter - 1}`,
    timestamp: `XIAO 400Hz · Slot #${club.slotId}`,
    clubSlotId: club.slotId,
    clubName: club.name,
    shaftModel: "True Temper Dynamic Gold S300",
    ballType: "tour_ball",
    carryDistanceM,
    tourNormalizedCarryM: carryDistanceM,
    totalDistanceM: Number((carryDistanceM * 1.062).toFixed(1)),
    ballSpeedMph,
    ballSpeedKmh,
    clubSpeedMph,
    clubSpeedKmh,
    smashFactor,
    launchAngleDeg,
    backspinRpm,
    sidespinRpm,
    apexHeightM,
    flightTimeS,
    lateralDispersionM,
    shotShape,
    clubPathDeg,
    faceAngleDeg,
    faceToPathDeg,
    attackAngleDeg,
    dynamicLoftDeg,
    strikeLocation,
    strikeOffsetMm,
    strikeVerticalMm,
    axialGyroTwistDegS,
    impactPeakG: 16.0,
    leadDeflectionMm,
    toeDownDeflectionMm,
    dynamicLoftDeltaDeg: Number((leadDeflectionMm * 0.11).toFixed(1)),
    kickVelocityMS: Number((leadDeflectionMm * 0.088).toFixed(2)),
    backswingMs: 830,
    downswingMs: 280,
    tempoRatio: 2.96,
    trajectory: buildTrajectoryCurve(carryDistanceM, apexHeightM, lateralDispersionM, flightTimeS),
    metricInsight: `Auto-ID Slot #${club.slotId} (${club.code}) détecté en <100 ms. Impact ${strikeLocation.toUpperCase()} (${strikeOffsetMm >= 0 ? "+" : ""}${strikeOffsetMm} mm, Δωz=${axialGyroTwistDegS}°/s), Smash ${smashFactor}, ratio Face-to-Path ${faceToPathDeg >= 0 ? "+" : ""}${faceToPathDeg}° (${shotShape}).`,
  };
}

export function createMobileEmulatorServer() {
  const htmlPath = path.join(__dirname, "emulator-ui.html");
  const videosDir = path.resolve(__dirname, "../../fixtures/videos");
  const pickVideo = (fastName: string, fallbackName: string) => {
    const fastPath = path.join(videosDir, "analysis", fastName);
    return fs.existsSync(fastPath) ? fastPath : path.join(videosDir, fallbackName);
  };
  const mediaMap: Record<string, { file: string; mime: string }> = {
    "/api/video/dtl": { file: pickVideo("fast_dtl.mp4", "i7 back view.mov"), mime: "video/mp4" },
    "/api/video/dtl_ref": { file: path.join(videosDir, "fer 7 vue back.mov"), mime: "video/mp4" },
    "/api/video/face_on": { file: pickVideo("fast_face_on.mp4", "i7 front view.mov"), mime: "video/mp4" },
    "/api/video/face_on_ref": { file: pickVideo("fast_face_on_ref.mp4", "6 iron.mov"), mime: "video/mp4" },
    "/api/poster/dtl": { file: path.join(videosDir, "analysis/i7_back_impact.png"), mime: "image/png" },
    "/api/poster/face_on": { file: path.join(videosDir, "analysis/i7_front_impact.png"), mime: "image/png" },
    "/api/poster/face_on_ref": { file: path.join(videosDir, "analysis/6_iron_impact.png"), mime: "image/png" },
  };

  // Test capture bundles (REQ-SIM-005, ADR-0009): dev-only channel, stored under fixtures/captures.
  const handleCaptures = createCaptureHandler({
    rootDir: process.env.KINETRA_CAPTURES_DIR || path.resolve(__dirname, "../../fixtures/captures"),
    schemasDir: path.resolve(__dirname, "../../schemas"),
  });

  return http.createServer((req, res) => {
    const url = new URL(req.url || "/", `http://localhost:${PORT}`);

    // Allow CORS so Expo Web QA & cross-origin Tailscale clients can call APIs & load posters cleanly
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Kinetra-Sha256");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname.startsWith("/api/captures")) {
      void handleCaptures(req, res, url);
      return;
    }

    // Stream local real swing videos (with HTTP 206 Range support for smooth frame scrubbing)
    const media = mediaMap[url.pathname];
    if (req.method === "GET" && media) {
      if (!fs.existsSync(media.file)) {
        res.writeHead(404);
        res.end("Media not found");
        return;
      }
      const stat = fs.statSync(media.file);
      const range = req.headers.range;
      if (range && media.mime.startsWith("video/")) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!match) {
          res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
          res.end();
          return;
        }
        let start = match[1] ? parseInt(match[1], 10) : NaN;
        let end = match[2] ? parseInt(match[2], 10) : NaN;
        if (Number.isNaN(start) && !Number.isNaN(end)) {
          // Suffix range: last `end` bytes
          start = Math.max(0, stat.size - end);
          end = stat.size - 1;
        } else {
          if (Number.isNaN(start)) start = 0;
          if (Number.isNaN(end) || end >= stat.size) end = stat.size - 1;
        }
        if (start < 0 || start >= stat.size || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": end - start + 1,
          "Content-Type": media.mime,
          "Cache-Control": "public, max-age=86400",
        });
        const stream = fs.createReadStream(media.file, { start, end });
        stream.on("error", () => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
        res.on("close", () => stream.destroy());
        stream.pipe(res);
        return;
      }
      res.writeHead(200, {
        "Content-Length": stat.size,
        "Content-Type": media.mime,
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=86400",
      });
      const stream = fs.createReadStream(media.file);
      stream.on("error", () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      res.on("close", () => stream.destroy());
      stream.pipe(res);
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/real-ai-analysis") {
      const analysisDir = path.join(videosDir, "analysis");
      const readOpt = (fname: string) => {
        const p = path.join(analysisDir, fname);
        if (!fs.existsSync(p)) return null;
        try {
          return JSON.parse(fs.readFileSync(p, "utf-8"));
        } catch {
          return null;
        }
      };
      const mpRaw = readOpt("real_mediapipe_analysis.json");
      if (mpRaw && mpRaw.videos) {
        for (const v of Object.values(mpRaw.videos) as any[]) {
          if (v && typeof v.resolution === "string") {
            const parts = v.resolution.split("x");
            if (parts.length === 2 && !v.width && !v.height) {
              v.width = Number(parts[0]) || undefined;
              v.height = Number(parts[1]) || undefined;
            }
          }
          if (v && !v.camera_angle && v.camera_angle_auto?.role) {
            v.camera_angle = v.camera_angle_auto.role;
          }
        }
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          mediapipe: mpRaw,
          coachV1: readOpt("real_coach_v1_output.json"),
          coachV2: readOpt("real_coach_v2_llm_output.json"),
        })
      );
      return;
    }

    // Real on-demand MediaPipe Pose Full analysis for videos imported from Pixel 9 Pro gallery
    if (req.method === "POST" && url.pathname === "/api/analyze-video") {
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      const MAX_BYTES = 85 * 1024 * 1024; // 85 MB cap
      let aborted = false;

      req.on("data", (chunk: Buffer) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_BYTES) {
          aborted = true;
          res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: false, error: "Vidéo trop lourde (> 85 Mo)" }));
          return;
        }
        chunks.push(chunk);
      });

      req.on("end", () => {
        if (aborted) return;
        const repoRoot = path.resolve(__dirname, "../..");
        const pythonBin = path.join(repoRoot, ".venv-ai", "bin", "python");
        const scriptPath = path.join(repoRoot, "src/video-sync/benchmark/analyze_single_video.py");
        if (!fs.existsSync(pythonBin) || !fs.existsSync(scriptPath)) {
          res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: false, error: "Environnement MediaPipe local indisponible" }));
          return;
        }

        const tmpFile = path.join(os.tmpdir(), `kinetra-import-${Date.now()}.mp4`);
        fs.writeFileSync(tmpFile, Buffer.concat(chunks));

        // Golfer profile + active club context (REQ-SYNC-011..013), whitelisted & numeric-checked.
        const ctxArgs: string[] = [];
        for (const key of ["height_cm", "club_length_in", "club_lie_deg"]) {
          const v = Number(url.searchParams.get(key));
          if (Number.isFinite(v) && v > 0) ctxArgs.push(`${key}=${v}`);
        }
        const hand = url.searchParams.get("handedness");
        if (hand === "right" || hand === "left") ctxArgs.push(`handedness=${hand}`);

        execFile(pythonBin, [scriptPath, tmpFile, ...ctxArgs], { maxBuffer: 20 * 1024 * 1024, timeout: 60000 }, (err, stdout, stderr) => {
          try {
            fs.unlinkSync(tmpFile);
          } catch {
            // ignore cleanup
          }
          if (err) {
            res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: false, error: stderr || err.message }));
            return;
          }
          try {
            const analysis = JSON.parse(stdout.trim());
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: true, analysis }));
          } catch (parseErr) {
            res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: false, error: String(parseErr) }));
          }
        });
      });
      return;
    }

    // Serve optimized golf tile, backdrop & silhouette visuals
    if (req.method === "GET" && url.pathname.startsWith("/assets/visuals/")) {
      const fname = path.basename(url.pathname);
      const allowed = new Set([
        "tile-practice.jpg",
        "tile-bag.jpg",
        "tile-course.jpg",
        "tile-journal.jpg",
        "bg-horizon-dawn.jpg",
        "bg-fairway-aerial.jpg",
        "silhouette-dtl-orange.png",
        "silhouette-dtl-cyan.png",
        "silhouette-faceon-orange.png",
        "silhouette-faceon-cyan.png",
        "club-driver.png",
        "club-wood.png",
        "club-iron.png",
        "club-wedge.png",
        "club-putter.png",
        "profile-male-active.png",
        "profile-male-inactive.png",
        "profile-female-active.png",
        "profile-female-inactive.png",
        "profile-hand-left-active.png",
        "profile-hand-left-inactive.png",
        "profile-hand-right-active.png",
        "profile-hand-right-inactive.png",
        "profile-height-male.png",
        "profile-height-female.png",
      ]);
      const fullPath = path.join(__dirname, "assets", "visuals", fname);
      if (!allowed.has(fname) || !fs.existsSync(fullPath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Visual asset not found");
        return;
      }
      const stat = fs.statSync(fullPath);
      const contentType = fname.endsWith(".png") ? "image/png" : "image/jpeg";
      res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": stat.size,
        "Cache-Control": "public, max-age=86400",
      });
      fs.createReadStream(fullPath).pipe(res);
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/telemetry") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          shots: INITIAL_SHOT_TELEMETRY,
          clubs: KINETRA_BAG_14_CLUBS,
        })
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/simulate-shot") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        let slotId = 7;
        try {
          const parsed = JSON.parse(body || "{}");
          if (parsed.slotId) slotId = Number(parsed.slotId);
        } catch {
          // ignore
        }
        const shot = generateLiveBleShot(slotId);
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(shot));
      });
      return;
    }

    // Serve UI HTML
    const html = fs.readFileSync(htmlPath, "utf-8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createMobileEmulatorServer();
  server.listen(PORT, HOST, () => {
    console.log(`\n=============================================================`);
    console.log(`  KINETRA MOBILE EMULATOR & METRICS LAUNCH MONITOR ACTIF`);
    console.log(`  Écoute sur : http://${HOST}:${PORT}`);
    console.log(`=============================================================\n`);
  });
}

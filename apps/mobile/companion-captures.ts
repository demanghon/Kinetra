/**
 * Companion endpoints receiving test capture bundles from the phone (REQ-SIM-005, ADR-0009).
 *
 *   GET  /api/captures/ping                         → { ok, schema_version }
 *   GET  /api/captures                              → sessions list
 *   GET  /api/captures/:session                     → captures of a session
 *   GET  /api/captures/:session/:capture            → files present (+ sizes) and metadata
 *   PUT  /api/captures/:session/:capture/files/:name  raw body (≤ per-type limit), atomic write;
 *                                                     `.ksw1` checked (KSW1 header + exact length);
 *                                                     optional `X-Kinetra-Sha256` verified
 *   POST /api/captures/:session/:capture/meta        capture.json, validated against
 *                                                     schemas/reference-capture.schema.json and
 *                                                     against the files already received (commit)
 *
 * Storage: <root>/<session_id>/<capture_id>/{capture.json, swing.ksw1, video.mp4, reference.*}
 * (default root: fixtures/captures, binaries git-ignored). Ids/names are whitelisted
 * ([A-Za-z0-9._-], no "..") so no path can escape the root.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { SchemaRegistry } from "../../src/sim-harness/index.ts";
import { CAPTURE_META_FILE, isSafeId } from "./src/domain/capture-bundle.ts";
import { validateKsw1Stream } from "./src/domain/ksw1-protocol.ts";

export const REFERENCE_CAPTURE_SCHEMA_ID = "https://kinetra.local/schemas/reference-capture.schema.json";
const MB = 1024 * 1024;

/** Upload size limit per file extension (anything else is refused). */
export const CAPTURE_FILE_LIMITS: Record<string, number> = {
  ".ksw1": 4 * MB,
  ".bin": 4 * MB,
  ".mp4": 400 * MB,
  ".mov": 400 * MB,
  ".jpg": 25 * MB,
  ".jpeg": 25 * MB,
  ".png": 25 * MB,
  ".csv": 5 * MB,
  ".tsv": 5 * MB,
  ".txt": 5 * MB,
};
const META_LIMIT = 2 * MB;

export interface CaptureHandlerOptions {
  rootDir: string;
  schemasDir: string;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > limit) {
      reject(Object.assign(new Error(`corps trop lourd (${declared} > ${limit} octets)`), { status: 413 }));
      req.resume();
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let failed = false;
    req.on("data", (c: Buffer) => {
      if (failed) return;
      total += c.length;
      if (total > limit) {
        failed = true;
        reject(Object.assign(new Error(`corps trop lourd (> ${limit} octets)`), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (!failed) resolve(Buffer.concat(chunks));
    });
    req.on("error", (e) => {
      if (!failed) reject(e);
    });
  });
}

function atomicWrite(file: string, data: Buffer | string) {
  const tmp = `${file}.part-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function listFiles(dir: string) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.includes(".part-"))
    .map((d) => ({ name: d.name, bytes: fs.statSync(path.join(dir, d.name)).size }));
}

function readMeta(dir: string): any | null {
  const p = path.join(dir, CAPTURE_META_FILE);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8"));
  } catch {
    return null;
  }
}

/** Files referenced by the metadata that must already be on the companion. */
export function missingReferencedFiles(meta: any, present: Set<string>): string[] {
  const missing: string[] = [];
  const need = (name: unknown) => {
    if (typeof name === "string" && name && !present.has(name)) missing.push(name);
  };
  if (meta?.imu_swing) {
    need(meta.imu_swing.samples_file);
    need(meta.imu_swing.pdm_envelope_file);
  }
  if (meta?.video && meta.video.upload_state === "uploaded") need(meta.video.file);
  if (meta?.reference_shot) need(meta.reference_shot.source_file);
  return missing;
}

/** Returns a handler; it answers `true` when the request belonged to /api/captures. */
export function createCaptureHandler(opts: CaptureHandlerOptions) {
  const registry = SchemaRegistry.fromDirectory(opts.schemasDir);
  const root = path.resolve(opts.rootDir);

  return async function handle(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<boolean> {
    if (!url.pathname.startsWith("/api/captures")) return false;
    const parts = url.pathname.split("/").filter(Boolean).slice(2).map(decodeURIComponent); // after api/captures
    try {
      if (req.method === "GET" && parts.length === 1 && parts[0] === "ping") {
        sendJson(res, 200, { ok: true, schema_version: "1.0.0" });
        return true;
      }
      for (const p of parts.slice(0, 2)) {
        if (!isSafeId(p)) {
          sendJson(res, 400, { ok: false, error: `identifiant invalide « ${p} »` });
          return true;
        }
      }

      if (req.method === "GET" && parts.length === 0) {
        const sessions = fs.existsSync(root)
          ? fs
              .readdirSync(root, { withFileTypes: true })
              .filter((d) => d.isDirectory() && isSafeId(d.name))
              .map((d) => {
                const sdir = path.join(root, d.name);
                const caps = fs.readdirSync(sdir, { withFileTypes: true }).filter((c) => c.isDirectory());
                const withMeta = caps.filter((c) => fs.existsSync(path.join(sdir, c.name, CAPTURE_META_FILE)));
                const first = withMeta.length > 0 ? readMeta(path.join(sdir, withMeta[0].name)) : null;
                return {
                  session_id: d.name,
                  captures: caps.length,
                  committed: withMeta.length,
                  kind: first?.session?.kind ?? null,
                  started_at: first?.session?.started_at ?? null,
                  updated_at: fs.statSync(sdir).mtime.toISOString(),
                };
              })
              .sort((a, b) => b.session_id.localeCompare(a.session_id))
          : [];
        sendJson(res, 200, { ok: true, root: path.relative(process.cwd(), root) || root, sessions });
        return true;
      }

      if (req.method === "GET" && parts.length === 1) {
        const sdir = path.join(root, parts[0]);
        if (!fs.existsSync(sdir)) {
          sendJson(res, 404, { ok: false, error: "séance inconnue" });
          return true;
        }
        const captures = fs
          .readdirSync(sdir, { withFileTypes: true })
          .filter((c) => c.isDirectory() && isSafeId(c.name))
          .map((c) => {
            const meta = readMeta(path.join(sdir, c.name));
            return {
              capture_id: c.name,
              swing_index: meta?.swing_index ?? null,
              committed: Boolean(meta),
              has_reference: Boolean(meta?.reference_shot),
              files: listFiles(path.join(sdir, c.name)),
            };
          })
          .sort((a, b) => (a.swing_index ?? 1e9) - (b.swing_index ?? 1e9));
        sendJson(res, 200, { ok: true, session_id: parts[0], captures });
        return true;
      }

      if (req.method === "GET" && parts.length === 2) {
        const cdir = path.join(root, parts[0], parts[1]);
        sendJson(res, 200, { ok: true, files: listFiles(cdir), meta: readMeta(cdir) });
        return true;
      }

      if (req.method === "PUT" && parts.length === 4 && parts[2] === "files") {
        const name = parts[3];
        const ext = path.extname(name).toLowerCase();
        const limit = CAPTURE_FILE_LIMITS[ext];
        if (!isSafeId(name) || name === CAPTURE_META_FILE || limit === undefined) {
          sendJson(res, 400, { ok: false, error: `nom de fichier refusé « ${name} »` });
          return true;
        }
        const body = await readBody(req, limit);
        const sha = req.headers["x-kinetra-sha256"];
        if (typeof sha === "string" && sha) {
          const actual = crypto.createHash("sha256").update(body).digest("hex");
          if (actual !== sha.toLowerCase()) {
            sendJson(res, 422, { ok: false, error: "empreinte SHA-256 différente (transfert corrompu)" });
            return true;
          }
        }
        if (ext === ".ksw1") {
          const v = validateKsw1Stream(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
          if (!v.ok) {
            sendJson(res, 422, { ok: false, error: `KSW1 invalide : ${v.error}` });
            return true;
          }
        }
        const cdir = path.join(root, parts[0], parts[1]);
        fs.mkdirSync(cdir, { recursive: true });
        atomicWrite(path.join(cdir, name), body);
        sendJson(res, 200, { ok: true, name, bytes: body.length });
        return true;
      }

      if (req.method === "POST" && parts.length === 3 && parts[2] === "meta") {
        const body = await readBody(req, META_LIMIT);
        let meta: any;
        try {
          meta = JSON.parse(body.toString("utf-8"));
        } catch {
          sendJson(res, 400, { ok: false, error: "JSON illisible" });
          return true;
        }
        const result = registry.validate(REFERENCE_CAPTURE_SCHEMA_ID, meta);
        const errors = [...result.errors];
        if (meta?.session?.session_id !== parts[0]) errors.push({ path: "$.session.session_id", message: "différent de l'URL" });
        if (meta?.capture_id !== parts[1]) errors.push({ path: "$.capture_id", message: "différent de l'URL" });
        const cdir = path.join(root, parts[0], parts[1]);
        const present = new Set(listFiles(cdir).map((f) => f.name));
        for (const m of missingReferencedFiles(meta, present)) errors.push({ path: "$", message: `fichier référencé absent : ${m}` });
        if (errors.length > 0) {
          sendJson(res, 422, { ok: false, error: "métadonnées refusées", errors });
          return true;
        }
        fs.mkdirSync(cdir, { recursive: true });
        atomicWrite(path.join(cdir, CAPTURE_META_FILE), `${JSON.stringify(meta, null, 2)}\n`);
        sendJson(res, 200, { ok: true, capture_id: parts[1], files: [...present] });
        return true;
      }

      sendJson(res, 404, { ok: false, error: "route inconnue" });
      return true;
    } catch (e: any) {
      if (!res.headersSent) sendJson(res, e?.status ?? 500, { ok: false, error: String(e?.message ?? e) });
      return true;
    }
  };
}

/**
 * Test capture bundles on the phone (REQ-SIM-005): files under
 * `<documents>/test-captures/<session_id>/<capture_id>/` and HTTP upload to the companion.
 * Only called by the test-capture store, and only while test mode is on.
 */
import { Directory, File, Paths, UploadType } from "expo-file-system";
import { CAPTURE_META_FILE, type ReferenceCaptureJson } from "../domain/capture-bundle.ts";
import type { QueueFile } from "../domain/upload-queue.ts";

export function capturesRoot(): Directory {
  const dir = new Directory(Paths.document, "test-captures");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function bundleDir(sessionId: string, captureId: string): Directory {
  const dir = new Directory(capturesRoot(), sessionId, captureId);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function writeBytes(dir: Directory, name: string, bytes: Uint8Array): File {
  const f = new File(dir, name);
  if (f.exists) f.delete();
  f.create();
  f.write(bytes);
  return f;
}

export function writeMeta(dir: Directory, meta: ReferenceCaptureJson): File {
  const f = new File(dir, CAPTURE_META_FILE);
  if (f.exists) f.delete();
  f.create();
  f.write(`${JSON.stringify(meta, null, 2)}\n`);
  return f;
}

/** Copies a file (recorded clip, picked CSV, photo) into the bundle; returns the copy. */
export async function copyInto(dir: Directory, sourceUri: string, name: string): Promise<File> {
  const dest = new File(dir, name);
  if (dest.exists) dest.delete();
  await new File(sourceUri).copy(dest);
  return dest;
}

export function fileSize(uri: string): number {
  try {
    const f = new File(uri);
    return f.exists ? f.size : 0;
  } catch {
    return 0;
  }
}

export function fileExists(uri: string): boolean {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

export function base(companionUrl: string): string {
  return companionUrl.trim().replace(/\/$/, "");
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function pingCompanion(companionUrl: string): Promise<boolean> {
  const b = base(companionUrl);
  if (!b) return false;
  try {
    const r = await fetchWithTimeout(`${b}/api/captures/ping`, { method: "GET" }, 4000);
    return r.ok;
  } catch {
    return false;
  }
}

export type UploadOutcome = { ok: true } | { ok: false; error: string; rejected: boolean };

function seg(s: string) {
  return encodeURIComponent(s);
}

/** Streams one binary file (native upload, no JS copy) with PUT. */
export async function uploadFile(companionUrl: string, sessionId: string, captureId: string, file: QueueFile): Promise<UploadOutcome> {
  if (!fileExists(file.localUri)) return { ok: false, error: `fichier local absent : ${file.name}`, rejected: true };
  const url = `${base(companionUrl)}/api/captures/${seg(sessionId)}/${seg(captureId)}/files/${seg(file.name)}`;
  try {
    const res = await new File(file.localUri).upload(url, {
      httpMethod: "PUT",
      uploadType: UploadType.BINARY_CONTENT,
      headers: { "Content-Type": "application/octet-stream" },
    });
    if (res.status >= 200 && res.status < 300) return { ok: true };
    let msg = `HTTP ${res.status}`;
    try {
      msg = JSON.parse(res.body).error ?? msg;
    } catch {
      // non-JSON body
    }
    // 4xx = refused content (no blind retry), 5xx / 413 proxy = retry with backoff
    return { ok: false, error: msg, rejected: res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429 };
  } catch (e) {
    return { ok: false, error: String(e), rejected: false };
  }
}

export async function uploadMeta(companionUrl: string, meta: ReferenceCaptureJson): Promise<UploadOutcome> {
  const url = `${base(companionUrl)}/api/captures/${seg(meta.session.session_id)}/${seg(meta.capture_id)}/meta`;
  try {
    const r = await fetchWithTimeout(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(meta) }, 20000);
    if (r.ok) return { ok: true };
    let msg = `HTTP ${r.status}`;
    try {
      const body = await r.json();
      const first = Array.isArray(body.errors) && body.errors[0] ? ` (${body.errors[0].path} : ${body.errors[0].message})` : "";
      msg = `${body.error ?? msg}${first}`;
    } catch {
      // ignore
    }
    return { ok: false, error: msg, rejected: r.status === 422 || r.status === 400 };
  } catch (e) {
    return { ok: false, error: String(e), rejected: false };
  }
}

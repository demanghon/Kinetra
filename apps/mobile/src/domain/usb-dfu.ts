/**
 * GeoTrick firmware update over USB-C from the phone (REQ-IMU-019).
 *
 * Pure protocol layer, no React / native code: a byte-exact port of `adafruit-nrfutil dfu serial
 * --singlebank` (Nordic legacy serial DFU as spoken by the Adafruit nRF52 bootloader on the Seeed
 * XIAO nRF52840): HCI packets (4-byte header, CRC16, SLIP framing), 512-byte data blocks and the
 * same flash erase / write waits. The serial port is injected (`SerialPort`) so the whole flow is
 * testable against a fake bootloader.
 */

// ---------------------------------------------------------------------------------------------------------
// USB identification
// ---------------------------------------------------------------------------------------------------------

export const SEEED_VID = 0x2886;

/** Seeed XIAO nRF52840 (Sense) product ids: application (Arduino CDC) vs UF2/DFU bootloader. */
const APP_PIDS = new Set([0x8044, 0x8045]);
const BOOTLOADER_PIDS = new Set([0x0044, 0x0045]);

export type UsbSensorMode = "application" | "bootloader" | "other";

export interface UsbDeviceInfo {
  deviceName: string;
  vendorId: number;
  productId: number;
  productName?: string | null;
  manufacturerName?: string | null;
  hasPermission?: boolean;
}

export function isGeoTrickUsb(d: Pick<UsbDeviceInfo, "vendorId">): boolean {
  return d.vendorId === SEEED_VID;
}

export function classifyUsbSensor(d: Pick<UsbDeviceInfo, "vendorId" | "productId">): UsbSensorMode {
  if (d.vendorId !== SEEED_VID) return "other";
  if (BOOTLOADER_PIDS.has(d.productId)) return "bootloader";
  if (APP_PIDS.has(d.productId)) return "application";
  return "other";
}

// ---------------------------------------------------------------------------------------------------------
// Firmware version (bench firmware: "STATUS fw=gtb-0.2 armed=1 ..." on USB serial)
// ---------------------------------------------------------------------------------------------------------

export function parseStatusFirmware(text: string): string | null {
  const m = /(?:^|\n)STATUS\b[^\n]*?\bfw=(\S+)/.exec(text);
  return m ? m[1] : null;
}

/** "gtb-0.2" -> [0, 2]; null when the string carries no number. */
function versionNumbers(v: string): number[] | null {
  const nums = v.match(/\d+/g);
  return nums ? nums.map(Number) : null;
}

/** < 0 when a is older than b, 0 when equal, > 0 when newer. Different families compare as older. */
export function compareFirmwareVersions(a: string, b: string): number {
  const fam = (v: string) => v.replace(/[\d.]+.*$/, "");
  if (fam(a) !== fam(b)) return -1;
  const na = versionNumbers(a) ?? [];
  const nb = versionNumbers(b) ?? [];
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const d = (na[i] ?? 0) - (nb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export type UpdateDecision =
  | { action: "repair"; reason: string }
  | { action: "update"; reason: string }
  | { action: "up_to_date"; reason: string };

/**
 * What to do with a plugged sensor. `installed` is the version read by STATUS (null when the
 * running program does not answer STATUS: factory firmware, old skeleton, crashed program).
 */
export function decideUpdate(mode: UsbSensorMode, installed: string | null, bundled: string): UpdateDecision {
  if (mode === "bootloader") return { action: "repair", reason: "Capteur sans programme (bootloader seul)" };
  if (installed == null) return { action: "update", reason: "Programme inconnu (pas de réponse à STATUS)" };
  const c = compareFirmwareVersions(installed, bundled);
  if (c < 0) return { action: "update", reason: `Version ${installed} → ${bundled}` };
  return { action: "up_to_date", reason: `Version ${installed} à jour` };
}

// ---------------------------------------------------------------------------------------------------------
// Nordic legacy serial DFU: CRC16, HCI header, SLIP
// ---------------------------------------------------------------------------------------------------------

/** CRC16 exactly as nordicsemi.dfu.crc16.calc_crc16 (CCITT variant, init 0xFFFF). */
export function nordicCrc16(data: Uint8Array, init = 0xffff): number {
  let crc = init;
  for (const b of data) {
    crc = ((crc >> 8) & 0x00ff) | ((crc << 8) & 0xff00);
    crc ^= b;
    crc ^= (crc & 0x00ff) >> 4;
    crc ^= (crc << 8) << 4;
    crc ^= ((crc & 0x00ff) << 4) << 1;
    crc &= 0xffff;
  }
  return crc & 0xffff;
}

const SLIP_END = 0xc0;
const SLIP_ESC = 0xdb;

export function slipEscape(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (const b of data) {
    if (b === SLIP_END) out.push(SLIP_ESC, 0xdc);
    else if (b === SLIP_ESC) out.push(SLIP_ESC, 0xdd);
    else out.push(b);
  }
  return Uint8Array.from(out);
}

export function slipUnescape(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < data.length; i++) {
    const b = data[i];
    if (b === SLIP_ESC) {
      const n = data[++i];
      if (n === 0xdc) out.push(SLIP_END);
      else if (n === 0xdd) out.push(SLIP_ESC);
      else throw new Error("SLIP : 0xDB non suivi de 0xDC / 0xDD");
    } else out.push(b);
  }
  return Uint8Array.from(out);
}

const DATA_INTEGRITY_CHECK_PRESENT = 1;
const RELIABLE_PACKET = 1;
const HCI_PACKET_TYPE = 14;

export const DFU_INIT_PACKET = 1;
export const DFU_START_PACKET = 3;
export const DFU_DATA_PACKET = 4;
export const DFU_STOP_DATA_PACKET = 5;
export const DFU_UPDATE_MODE_APP = 4;

function u32(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}

/** One framed HCI packet (0xC0 + SLIP(header + payload + CRC16 LE) + 0xC0). `seq` is 0..7. */
export function hciPacket(seq: number, payload: Uint8Array): Uint8Array {
  const len = payload.length;
  const h0 = seq | (((seq + 1) % 8) << 3) | (DATA_INTEGRITY_CHECK_PRESENT << 6) | (RELIABLE_PACKET << 7);
  const h1 = HCI_PACKET_TYPE | ((len & 0x000f) << 4);
  const h2 = (len & 0x0ff0) >> 4;
  const h3 = (~(h0 + h1 + h2) + 1) & 0xff;
  const body = new Uint8Array(4 + len + 2);
  body.set([h0, h1, h2, h3], 0);
  body.set(payload, 4);
  const crc = nordicCrc16(body.subarray(0, 4 + len));
  body[4 + len] = crc & 0xff;
  body[5 + len] = (crc >> 8) & 0xff;
  const esc = slipEscape(body);
  const out = new Uint8Array(esc.length + 2);
  out[0] = SLIP_END;
  out.set(esc, 1);
  out[out.length - 1] = SLIP_END;
  return out;
}

/** Ack number carried by a bootloader reply frame (bytes between and including the two 0xC0). */
export function parseAckNumber(frame: Uint8Array): number {
  const data = slipUnescape(frame);
  const inner = data.subarray(1, data.length - 1);
  if (inner.length === 0) throw new Error("Réponse DFU vide");
  return (inner[0] >> 3) & 0x07;
}

// ---------------------------------------------------------------------------------------------------------
// DFU plan: packets + waits, same timings as adafruit-nrfutil (single bank, application only)
// ---------------------------------------------------------------------------------------------------------

export const DFU_PACKET_MAX_SIZE = 512;
const FLASH_PAGE_SIZE = 4096;
const FLASH_PAGE_ERASE_MS = 89.7;
const FLASH_PAGE_WRITE_MS = (FLASH_PAGE_SIZE / 4) * 0.1; // 102.4 ms

export interface DfuStep {
  kind: "start" | "init" | "data" | "stop";
  packet: Uint8Array;
  /** Wait after the packet was acknowledged, before sending the next one. */
  waitAfterMs: number;
  /** Firmware bytes acknowledged once this step is done (progress). */
  bytesDone: number;
}

export function eraseWaitMs(appSize: number): number {
  return Math.max(500, (Math.floor(appSize / FLASH_PAGE_SIZE) + 1) * FLASH_PAGE_ERASE_MS);
}

/** Single bank, application only: bootloader settings page erase + write. */
export const ACTIVATE_WAIT_MS = FLASH_PAGE_ERASE_MS + FLASH_PAGE_WRITE_MS;

export function buildDfuPlan(firmware: Uint8Array, initPacket: Uint8Array): DfuStep[] {
  let seq = 0;
  const next = (payload: number[] | Uint8Array) => {
    seq = (seq + 1) % 8;
    return hciPacket(seq, payload instanceof Uint8Array ? payload : Uint8Array.from(payload));
  };
  const steps: DfuStep[] = [];
  steps.push({
    kind: "start",
    packet: next([...u32(DFU_START_PACKET), ...u32(DFU_UPDATE_MODE_APP), ...u32(0), ...u32(0), ...u32(firmware.length)]),
    waitAfterMs: eraseWaitMs(firmware.length),
    bytesDone: 0,
  });
  steps.push({ kind: "init", packet: next([...u32(DFU_INIT_PACKET), ...initPacket, 0, 0]), waitAfterMs: 0, bytesDone: 0 });
  const blocks = Math.ceil(firmware.length / DFU_PACKET_MAX_SIZE);
  for (let i = 0; i < blocks; i++) {
    const chunk = firmware.subarray(i * DFU_PACKET_MAX_SIZE, (i + 1) * DFU_PACKET_MAX_SIZE);
    const payload = new Uint8Array(4 + chunk.length);
    payload.set(u32(DFU_DATA_PACKET), 0);
    payload.set(chunk, 4);
    // Every 8 blocks (4 KB) the nRF erases / writes a flash page with its CPU blocked.
    let wait = i % 8 === 0 ? FLASH_PAGE_WRITE_MS : 0;
    if (i === blocks - 1) wait += FLASH_PAGE_WRITE_MS; // last page write
    steps.push({ kind: "data", packet: next(payload), waitAfterMs: wait, bytesDone: Math.min(firmware.length, (i + 1) * DFU_PACKET_MAX_SIZE) });
  }
  steps.push({ kind: "stop", packet: next(u32(DFU_STOP_DATA_PACKET)), waitAfterMs: ACTIVATE_WAIT_MS, bytesDone: firmware.length });
  return steps;
}

// ---------------------------------------------------------------------------------------------------------
// Running the plan on an injected serial port
// ---------------------------------------------------------------------------------------------------------

export interface SerialPort {
  write(data: Uint8Array): Promise<void>;
  /** Up to `maxBytes`, or an empty array when nothing arrived within `timeoutMs`. */
  read(maxBytes: number, timeoutMs: number): Promise<Uint8Array>;
}

export const ACK_TIMEOUT_MS = 1000;

/** Reads one bootloader reply frame (two 0xC0). Throws when nothing at all arrives in time. */
export async function readAckFrame(port: SerialPort, timeoutMs = ACK_TIMEOUT_MS, now = () => Date.now()): Promise<Uint8Array> {
  const buf: number[] = [];
  const t0 = now();
  let ends = 0;
  while (ends < 2) {
    const left = timeoutMs - (now() - t0);
    if (left <= 0) break;
    const chunk = await port.read(64, Math.min(left, 200));
    for (const b of chunk) {
      if (ends === 0 && b !== SLIP_END) continue; // noise before the frame
      buf.push(b);
      if (b === SLIP_END) {
        ends++;
        if (ends === 2) break;
      }
    }
  }
  if (ends < 2) throw new Error("Le capteur ne répond pas (pas d'accusé DFU)");
  return Uint8Array.from(buf);
}

export interface DfuProgress {
  phase: "erase" | "upload" | "activate" | "done";
  bytesDone: number;
  bytesTotal: number;
}

export interface RunDfuOptions {
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (p: DfuProgress) => void;
  ackTimeoutMs?: number;
  isCancelled?: () => boolean;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function runDfu(port: SerialPort, firmware: Uint8Array, initPacket: Uint8Array, opts: RunDfuOptions = {}): Promise<void> {
  const sleep = opts.sleep ?? defaultSleep;
  const plan = buildDfuPlan(firmware, initPacket);
  const total = firmware.length;
  for (const step of plan) {
    // Cancelling is only allowed before the flash is erased: afterwards the sensor would be left empty.
    if (step.kind === "start" && opts.isCancelled?.()) throw new Error("Mise à jour annulée");
    await port.write(step.packet);
    await readAckFrame(port, opts.ackTimeoutMs ?? ACK_TIMEOUT_MS);
    if (step.kind === "start") opts.onProgress?.({ phase: "erase", bytesDone: 0, bytesTotal: total });
    if (step.kind === "stop") opts.onProgress?.({ phase: "activate", bytesDone: total, bytesTotal: total });
    if (step.waitAfterMs > 0) await sleep(step.waitAfterMs);
    if (step.kind === "data") opts.onProgress?.({ phase: "upload", bytesDone: step.bytesDone, bytesTotal: total });
  }
  opts.onProgress?.({ phase: "done", bytesDone: total, bytesTotal: total });
}

// ---------------------------------------------------------------------------------------------------------
// Base64 helpers (native bridge and bundled firmware)
// ---------------------------------------------------------------------------------------------------------

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

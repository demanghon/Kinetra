/**
 * BLE client for the KinetraSwing service (spec 01 §4.1, REQ-IMU-015) over react-native-ble-manager
 * (TurboModule, New Architecture). Protocol logic lives in `domain/ksw1-protocol.ts`.
 *
 * Connection: MTU 247 + high connection priority → SET_TIME(phone Unix ms) → notifications on
 * LIVE / INDEX / DATA → read INDEX. For every stored swing: REQUEST(id, first missing chunk),
 * reassemble DATA chunks (CRC-16 checked), re-REQUEST from the first missing chunk when the
 * stream stalls, hand the validated stream to `onSwing` (which stores the bundle on disk), and
 * only then ACK (the sensor erases its flash copy). Partial swings survive a disconnection and
 * resume from the last good chunk on the next connection (same app run).
 */
import { PermissionsAndroid, Platform } from "react-native";
import type BleManagerType from "react-native-ble-manager";
import type { BleScanMode, ConnectionPriority, Peripheral } from "react-native-ble-manager";
import {
  KINETRA_SWING_SERVICE_UUID as SERVICE,
  KSW_CHAR_CTRL_UUID as CTRL,
  KSW_CHAR_DATA_UUID as DATA,
  KSW_CHAR_INDEX_UUID as INDEX,
  KSW_CHAR_LIVE_UUID as LIVE,
  SwingAssembler,
  encodeAck,
  encodeArmBench,
  encodeDisarm,
  encodeForget,
  encodeRequest,
  encodeSetTime,
  parseIndex,
  parseLiveFrame,
  swingKey,
  validateKsw1Stream,
  type IndexEntry,
  type Ksw1Header,
  type LiveFrame,
} from "../domain/ksw1-protocol.ts";
import { trimHealthWindow, type TimedLiveFrame } from "../domain/sensor-health.ts";
import { GEOTRICK_MANUFACTURER_ID, parseGeoTrickAdvert } from "../domain/sensor-pairing.ts";

export type BlePhase =
  | "idle"
  | "unsupported"
  | "permission_denied"
  | "bluetooth_off"
  | "scanning"
  | "connecting"
  | "connected"
  | "transferring"
  | "error";

export interface BleDevice {
  id: string;
  name: string;
  rssi: number;
  advertisesService: boolean;
  /** REQ-IMU-020 advertising flag: already paired to a phone (null = firmware without the flag). */
  paired: boolean | null;
}

export interface BleClientState {
  phase: BlePhase;
  devices: BleDevice[];
  deviceId: string | null;
  deviceName: string | null;
  live: LiveFrame | null;
  index: IndexEntry[];
  transfer: { key: string; swingId: number; received: number; total: number | null } | null;
  swingsReceived: number;
  crcErrors: number;
  lastError: string | null;
  lastSyncAt: number | null;
  /** Firmware revision read from Device Information on connect (e.g. "gtb-0.3"). */
  firmware: string | null;
  /** Last RSSI of the connected link (dBm). */
  rssi: number | null;
  /** Ticket 26: the link ended after the sensor's SLEEPING notice (status bit 7): radio off on purpose. */
  asleep: boolean;
  /** The link dropped without notice (out of range, crash): auto-reconnect keeps trying. */
  linkLost: boolean;
}

export interface Ksw1BleHandlers {
  onState: (s: BleClientState) => void;
  /** Must persist the swing (bundle on disk) and resolve; a rejection prevents the ACK. */
  onSwing: (swing: { key: string; entry: IndexEntry; stream: Uint8Array; header: Ksw1Header; receivedAt: number }) => Promise<void>;
  /** Swing already stored locally (ACK was lost): the client only re-sends ACK. */
  isStored: (key: string) => boolean;
}

/**
 * Lazy native module: the package instantiates its manager at import time and throws when the
 * native side is absent (Expo Go, web, an APK built before this dependency), so it is only
 * required when the golfer actually opens the sensor link.
 */
let bleManager: typeof BleManagerType | null | undefined;
function ble(): typeof BleManagerType {
  if (bleManager === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      bleManager = (require("react-native-ble-manager") as { default: typeof BleManagerType }).default;
    } catch {
      bleManager = null;
    }
  }
  if (!bleManager) throw new Error("Module Bluetooth absent de ce build (recompiler le dev client)");
  return bleManager;
}
const SCAN_MODE_LOW_LATENCY = 2 as BleScanMode;
const PRIORITY_HIGH = 1 as ConnectionPriority;

const DIS_SERVICE = "180a";
const DIS_FIRMWARE_REV = "2a26";

/** LIVE status bit 7 (ticket 26): the sensor is about to switch its radio off. */
export const LIVE_FLAG_SLEEPING = 0x80;
const SLEEP_NOTICE_WINDOW_MS = 2000;

const STALL_MS = 1500;
const MAX_STALLS = 6;
const NAME_RE = /kinetra|geotrick|xiao/i;
const lower = (u: string) => u.toLowerCase();

const INITIAL: BleClientState = {
  phase: "idle",
  devices: [],
  deviceId: null,
  deviceName: null,
  live: null,
  index: [],
  transfer: null,
  swingsReceived: 0,
  crcErrors: 0,
  lastError: null,
  lastSyncAt: null,
  firmware: null,
  rssi: null,
  asleep: false,
  linkLost: false,
};

/** BLE is Android-only in V1 (ADR-0008) and needs the dev client (native module). */
export function bleSupported(): boolean {
  return Platform.OS === "android";
}

export async function requestBlePermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const api = typeof Platform.Version === "number" ? Platform.Version : Number(Platform.Version);
  const perms =
    api >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(perms);
  return perms.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED);
}

export class Ksw1BleClient {
  private state: BleClientState = { ...INITIAL };
  private readonly handlers: Ksw1BleHandlers;
  private readonly subs: Array<{ remove: () => void }> = [];
  private started = false;
  /** Partial swings kept across reconnections (resume from the first missing chunk). */
  private readonly assemblers = new Map<string, SwingAssembler>();
  private active: { key: string; asm: SwingAssembler; lastChunkAt: number; done: () => void } | null = null;
  private processing = false;
  private reprocess = false;
  private userDisconnect = false;
  private reconnectAttempts = 0;
  private sleepNoticeAt = 0;
  /** LIVE frames of the last few seconds, counted here (not per React render) for the health check. */
  private liveWindow: TimedLiveFrame[] = [];

  constructor(handlers: Ksw1BleHandlers) {
    this.handlers = handlers;
  }

  /** Every LIVE frame received in the health window, with its arrival time. */
  liveFrames(): TimedLiveFrame[] {
    return this.liveWindow;
  }

  getState(): BleClientState {
    return this.state;
  }

  private set(patch: Partial<BleClientState>) {
    this.state = { ...this.state, ...patch };
    this.handlers.onState(this.state);
  }

  async init(): Promise<boolean> {
    if (!bleSupported()) {
      this.set({ phase: "unsupported", lastError: "Bluetooth capteur : Android uniquement (V1)" });
      return false;
    }
    try {
      ble();
    } catch (e) {
      this.set({ phase: "unsupported", lastError: e instanceof Error ? e.message : String(e) });
      return false;
    }
    if (!(await requestBlePermissions())) {
      this.set({ phase: "permission_denied", lastError: "Autorisations Bluetooth refusées" });
      return false;
    }
    if (!this.started) {
      await ble().start({ showAlert: false });
      this.subs.push(
        ble().onDiscoverPeripheral((p: Peripheral) => this.onDiscover(p)),
        ble().onStopScan(() => {
          if (this.state.phase === "scanning") this.set({ phase: "idle" });
        }),
        ble().onDisconnectPeripheral((e) => {
          if (e.peripheral === this.state.deviceId) void this.onDisconnected();
        }),
        ble().onDidUpdateValueForCharacteristic((e) => this.onValue(e.characteristic, e.value)),
        ble().onDidUpdateState((e) => {
          if (String(e.state) === "off") this.set({ phase: "bluetooth_off" });
        })
      );
      this.started = true;
    }
    const st = String(await ble().checkState());
    if (st === "off") {
      try {
        await ble().enableBluetooth();
      } catch {
        this.set({ phase: "bluetooth_off", lastError: "Bluetooth désactivé" });
        return false;
      }
    }
    if (this.state.phase === "permission_denied" || this.state.phase === "bluetooth_off") this.set({ phase: "idle" });
    return true;
  }

  async scan(seconds = 6) {
    if (!(await this.init())) return;
    this.set({ phase: "scanning", devices: [], lastError: null });
    try {
      // No service filter: the advertisement may not carry the 128-bit UUID; filtered by name below.
      await ble().scan({ seconds, scanMode: SCAN_MODE_LOW_LATENCY });
    } catch (e) {
      this.set({ phase: "error", lastError: `Scan impossible : ${String(e)}` });
    }
  }

  private onDiscover(p: Peripheral) {
    const name = p.name || p.advertising?.localName || "";
    const advertisesService = (p.advertising?.serviceUUIDs ?? []).some((u) => lower(u) === SERVICE);
    if (!advertisesService && !NAME_RE.test(name)) return;
    const mfr = p.advertising?.manufacturerData?.[GEOTRICK_MANUFACTURER_ID.toString(16).padStart(4, "0")]?.bytes;
    const flag = parseGeoTrickAdvert(mfr);
    const dev: BleDevice = { id: p.id, name: name || p.id, rssi: p.rssi, advertisesService, paired: flag ? flag.paired : null };
    const others = this.state.devices.filter((d) => d.id !== p.id);
    this.set({ devices: [...others, dev].sort((a, b) => b.rssi - a.rssi) });
  }

  async connect(id: string, name?: string) {
    if (!(await this.init())) return;
    try {
      await ble().stopScan().catch(() => {});
      this.userDisconnect = false;
      this.set({ phase: "connecting", deviceId: id, deviceName: name ?? this.state.devices.find((d) => d.id === id)?.name ?? id, lastError: null });
      await ble().connect(id);
      await ble().retrieveServices(id, [SERVICE]);
      await ble().requestMTU(id, 247).catch(() => 23);
      await ble().requestConnectionPriority(id, PRIORITY_HIGH).catch(() => false);
      for (const ch of [DATA, INDEX, LIVE]) await ble().startNotification(id, SERVICE, ch);
      await this.write(encodeSetTime(Date.now()));
      this.reconnectAttempts = 0;
      const firmware = await ble()
        .read(id, DIS_SERVICE, DIS_FIRMWARE_REV)
        .then((b) => String.fromCharCode(...b).replace(/\0+$/, ""))
        .catch(() => null);
      this.sleepNoticeAt = 0;
      this.set({ phase: "connected", firmware, asleep: false, linkLost: false });
      await this.readIndex();
    } catch (e) {
      this.set({ phase: "error", lastError: `Connexion impossible : ${String(e)}` });
    }
  }

  /**
   * Auto-reconnect (REQ-IMU-020): scans until the paired sensor shows up (or `seconds` pass) and
   * returns as soon as it is seen, instead of waiting for the end of the scan.
   */
  async scanUntilSeen(id: string, seconds: number): Promise<boolean> {
    if (this.state.devices.some((d) => d.id === id) && this.state.phase === "scanning") return true;
    await this.scan(seconds);
    const t0 = Date.now();
    while (Date.now() - t0 < seconds * 1000 + 300) {
      if (this.state.devices.some((d) => d.id === id)) {
        await ble().stopScan().catch(() => {});
        return true;
      }
      if (this.state.phase !== "scanning" && Date.now() - t0 > 500) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return this.state.devices.some((d) => d.id === id);
  }

  /** Discovery list for the pairing prompt / auto-reconnect; resolves when the scan has run its time. */
  async scanFor(seconds: number): Promise<BleDevice[]> {
    await this.scan(seconds);
    await new Promise((r) => setTimeout(r, seconds * 1000 + 300));
    return this.state.devices;
  }

  /**
   * REQ-IMU-020: Android "Just Works" bonding (system "Associer ?"), then the usual connection.
   * The sensor drops the link and deletes the keys if it already belongs to another phone.
   */
  async pair(id: string, name?: string): Promise<boolean> {
    if (!(await this.init())) return false;
    await ble().stopScan().catch(() => {});
    this.set({ phase: "connecting", deviceId: id, deviceName: name ?? id, lastError: null });
    try {
      await ble().createBond(id);
    } catch (e) {
      this.set({ phase: "error", deviceId: null, lastError: `Association refusée : ${String(e)}` });
      return false;
    }
    await this.connect(id, name);
    return this.state.phase === "connected";
  }

  /**
   * "Oublier ce capteur": fetch what is still stored (the sensor erases it), then FORGET on the
   * sensor (bond + memory) and remove the bond on the phone.
   */
  async forget(timeoutMs = 60000): Promise<void> {
    const id = this.state.deviceId;
    if (id && (this.state.phase === "connected" || this.state.phase === "transferring")) {
      await this.sync().catch(() => {});
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs && (this.state.index.length > 0 || this.state.phase === "transferring")) {
        await new Promise((r) => setTimeout(r, 500));
      }
      await this.write(encodeForget()).catch(() => {});
    }
    await this.disconnect();
    if (id) await ble().removeBond(id).catch(() => {});
  }

  /** Drops the phone-side bond (stale keys after the sensor was freed). */
  async unbond(id: string): Promise<void> {
    await ble().removeBond(id).catch(() => {});
  }

  async readRssi(): Promise<void> {
    const id = this.state.deviceId;
    if (!id || this.state.phase !== "connected") return;
    const rssi = await ble().readRSSI(id).catch(() => null);
    if (typeof rssi === "number") this.set({ rssi });
  }

  async disconnect() {
    const id = this.state.deviceId;
    this.userDisconnect = true;
    this.abortActive();
    if (id) await ble().disconnect(id).catch(() => {});
    this.liveWindow = [];
    this.set({ phase: "idle", deviceId: null, deviceName: null, live: null, transfer: null, firmware: null, rssi: null, asleep: false, linkLost: false });
  }

  async armBench() {
    await this.write(encodeArmBench());
  }

  async disarm() {
    await this.write(encodeDisarm());
  }

  /** Re-sends SET_TIME and re-reads INDEX (manual "Synchroniser"). */
  async sync() {
    if (!this.state.deviceId) return;
    await this.write(encodeSetTime(Date.now()));
    await this.readIndex();
  }

  destroy() {
    this.abortActive();
    for (const s of this.subs.splice(0)) s.remove();
    if (this.state.deviceId) void ble().disconnect(this.state.deviceId).catch(() => {});
  }

  private async write(bytes: Uint8Array) {
    const id = this.state.deviceId;
    if (!id) throw new Error("capteur non connecté");
    await ble().write(id, SERVICE, CTRL, Array.from(bytes), bytes.length);
  }

  private async readIndex() {
    const id = this.state.deviceId;
    if (!id) return;
    const raw = await ble().read(id, SERVICE, INDEX);
    this.onIndex(raw);
  }

  private onIndex(raw: number[]) {
    const parsed = parseIndex(raw);
    if (!parsed.ok) {
      this.set({ lastError: parsed.error });
      return;
    }
    this.set({ index: parsed.value });
    void this.processIndex();
  }

  private onValue(characteristic: string, value: number[]) {
    const ch = lower(characteristic);
    if (ch === DATA) this.onData(value);
    else if (ch === INDEX) this.onIndex(value);
    else if (ch === LIVE) {
      const f = parseLiveFrame(value);
      if (f.ok) {
        const now = Date.now();
        this.liveWindow = trimHealthWindow(this.liveWindow, now);
        this.liveWindow.push({ atMs: now, frame: f.value });
        if (f.value.statusFlags & LIVE_FLAG_SLEEPING) this.sleepNoticeAt = now;
        this.set({ live: f.value });
      }
    }
  }

  private onData(value: number[]) {
    const a = this.active;
    if (!a) return;
    const r = a.asm.addRaw(value);
    if (r === "crc_error") {
      this.set({ crcErrors: this.state.crcErrors + 1 });
      return;
    }
    if (r !== "added") return;
    a.lastChunkAt = Date.now();
    // Throttle UI updates to every 8 chunks.
    if (a.asm.receivedCount % 8 === 0 || a.asm.isComplete) {
      this.set({ transfer: { key: a.key, swingId: a.asm.swingId, received: a.asm.receivedCount, total: a.asm.chunkCount } });
    }
    if (a.asm.isComplete) a.done();
  }

  private abortActive() {
    const a = this.active;
    this.active = null;
    a?.done();
  }

  /** Transfers every swing listed in INDEX, one at a time. */
  private async processIndex() {
    if (this.processing) {
      this.reprocess = true;
      return;
    }
    this.processing = true;
    try {
      do {
        this.reprocess = false;
        for (const entry of [...this.state.index]) {
          if (!this.state.deviceId) return;
          try {
            await this.transferOne(entry);
          } catch (e) {
            // Link lost mid-transfer: partial chunks are kept, resume on the next connection.
            this.set({ lastError: `Transfert interrompu : ${String(e)}` });
            return;
          }
        }
      } while (this.reprocess && this.state.deviceId);
      if (this.state.deviceId) this.set({ phase: "connected", transfer: null, lastSyncAt: Date.now() });
    } finally {
      this.processing = false;
    }
  }

  private async transferOne(entry: IndexEntry) {
    const key = swingKey(entry.swingId, entry.startUs);
    if (this.handlers.isStored(key)) {
      await this.write(encodeAck(entry.swingId)).catch(() => {});
      return;
    }
    const asm = this.assemblers.get(key) ?? new SwingAssembler(entry.swingId, entry.startUs);
    this.assemblers.set(key, asm);
    this.set({ phase: "transferring", transfer: { key, swingId: entry.swingId, received: asm.receivedCount, total: asm.chunkCount } });

    let stalls = 0;
    while (!asm.isComplete) {
      if (!this.state.deviceId) return; // disconnected: keep the partial swing for resume
      const from = asm.firstMissing() ?? 0;
      const finished = new Promise<void>((resolve) => {
        this.active = { key, asm, lastChunkAt: Date.now(), done: resolve };
      });
      await this.write(encodeRequest(entry.swingId, from));
      // Wait for completion or a stall (no new chunk for STALL_MS).
      const stalled = await new Promise<boolean>((resolve) => {
        let settled = false;
        void finished.then(() => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });
        const tick = () => {
          if (settled) return;
          const a = this.active;
          if (!a || a.asm !== asm) {
            settled = true;
            resolve(false);
            return;
          }
          if (Date.now() - a.lastChunkAt > STALL_MS) {
            settled = true;
            resolve(true);
            return;
          }
          setTimeout(tick, 250);
        };
        setTimeout(tick, 250);
      });
      this.active = null;
      if (stalled) {
        stalls += 1;
        if (stalls > MAX_STALLS) {
          this.set({ lastError: `Swing ${entry.swingId} : transfert bloqué au bloc ${asm.firstMissing()}` });
          return;
        }
      }
    }

    const stream = asm.assemble();
    const valid = validateKsw1Stream(stream);
    if (!valid.ok) {
      // Corrupt despite chunk CRCs (firmware bug?): drop it and re-download from scratch next time.
      this.assemblers.delete(key);
      this.set({ lastError: `Swing ${entry.swingId} invalide : ${valid.error}` });
      return;
    }
    try {
      await this.handlers.onSwing({ key, entry, stream, header: valid.value, receivedAt: Date.now() });
    } catch (e) {
      this.set({ lastError: `Swing ${entry.swingId} non enregistré : ${String(e)}` });
      return; // no ACK: the sensor keeps it
    }
    this.assemblers.delete(key);
    await this.write(encodeAck(entry.swingId));
    this.set({ swingsReceived: this.state.swingsReceived + 1, index: this.state.index.filter((e) => swingKey(e.swingId, e.startUs) !== key) });
  }

  private async onDisconnected() {
    this.abortActive();
    const id = this.state.deviceId;
    this.liveWindow = [];
    const asleep = Date.now() - this.sleepNoticeAt < SLEEP_NOTICE_WINDOW_MS;
    this.set({ phase: "idle", live: null, transfer: null, asleep, linkLost: !asleep && !this.userDisconnect });
    // Asleep: its radio is off, retrying now would only wait for Android's connect timeout.
    if (this.userDisconnect || !id || asleep || this.reconnectAttempts >= 3) {
      this.set({ deviceId: null });
      return;
    }
    // Unexpected drop: retry a few times, the transfer resumes from the first missing chunk.
    this.reconnectAttempts += 1;
    this.set({ lastError: `Connexion perdue — nouvelle tentative ${this.reconnectAttempts}/3` });
    await new Promise((r) => setTimeout(r, 2000));
    await this.connect(id, this.state.deviceName ?? undefined);
  }
}

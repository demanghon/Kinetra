/**
 * Automatic GeoTrick firmware update over USB-C (REQ-IMU-019), React-free so it can be tested
 * against a fake USB stack. Plug the sensor -> identify (STATUS / bootloader) -> compare with the
 * bundled firmware -> 3 s cancellable countdown -> 1200 bps touch -> Nordic serial DFU -> verify.
 */
import {
  base64ToBytes,
  bytesToBase64,
  classifyUsbSensor,
  decideUpdate,
  isGeoTrickUsb,
  parseStatusFirmware,
  runDfu,
  type DfuProgress,
  type SerialPort,
  type UpdateDecision,
  type UsbDeviceInfo,
  type UsbSensorMode,
} from "../domain/usb-dfu.ts";

export interface UsbNative {
  listDevices(): UsbDeviceInfo[];
  requestPermission(deviceName: string): Promise<boolean>;
  open(deviceName: string, baudRate: number, dtr: boolean): Promise<number>;
  setControlLines(handle: number, dtr: boolean, rts: boolean): Promise<void>;
  write(handle: number, base64: string, timeoutMs: number): Promise<number>;
  read(handle: number, maxBytes: number, timeoutMs: number): Promise<string>;
  close(handle: number): Promise<void>;
}

export interface BundledFirmware {
  version: string;
  binBase64: string;
  datBase64: string;
}

export type UsbUpdatePhase =
  | "idle"
  /** Manual check with no sensor on the USB port (informational, not an error). */
  | "absent"
  | "permission"
  | "checking"
  | "countdown"
  | "bootloader"
  | "erase"
  | "upload"
  | "activate"
  | "verifying"
  | "done"
  | "up_to_date"
  | "error";

export interface UsbUpdateState {
  phase: UsbUpdatePhase;
  mode: UsbSensorMode | null;
  installed: string | null;
  bundled: string;
  decision: UpdateDecision | null;
  bytesDone: number;
  bytesTotal: number;
  countdown: number;
  message: string;
  /** Last raw `STATUS` answer (pairing fields for REQ-IMU-020), null when not read. */
  statusLine: string | null;
}

/** True while the flash may be partly written: unplugging now leaves the sensor empty. */
export function isFlashing(phase: UsbUpdatePhase): boolean {
  return phase === "bootloader" || phase === "erase" || phase === "upload" || phase === "activate";
}

const COUNTDOWN_S = 3;
const DFU_BAUD = 115200;
const TOUCH_BAUD = 1200;

export class SensorUsbUpdater {
  private state: UsbUpdateState;
  private listeners = new Set<(s: UsbUpdateState) => void>();
  private busy = false;
  private cancelled = false;

  private readonly usb: UsbNative;
  private readonly firmware: BundledFirmware;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(usb: UsbNative, firmware: BundledFirmware, sleep?: (ms: number) => Promise<void>) {
    this.usb = usb;
    this.firmware = firmware;
    this.sleep = sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.state = this.initial();
  }

  private initial(): UsbUpdateState {
    return { phase: "idle", mode: null, installed: null, bundled: this.firmware.version, decision: null, bytesDone: 0, bytesTotal: 0, countdown: 0, message: "", statusLine: null };
  }

  getState(): UsbUpdateState {
    return this.state;
  }

  subscribe(fn: (s: UsbUpdateState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<UsbUpdateState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }

  isBusy(): boolean {
    return this.busy;
  }

  /** Cancels the countdown (the flash is never interrupted once erased). */
  cancel() {
    if (this.state.phase === "countdown") this.cancelled = true;
  }

  dismiss() {
    if (!this.busy) this.set(this.initial());
  }

  /** The plugged GeoTrick sensor, if any. */
  findSensor(): UsbDeviceInfo | null {
    return this.usb.listDevices().find((d) => isGeoTrickUsb(d) && classifyUsbSensor(d) !== "other") ?? null;
  }

  /**
   * Full automatic flow for a plugged sensor. `auto` = started by the plug event (countdown
   * before flashing); manual runs (button) skip the countdown but still respect "up to date".
   */
  async handle(device: UsbDeviceInfo, opts: { auto?: boolean; force?: boolean } = {}): Promise<UsbUpdateState> {
    if (this.busy) return this.state;
    this.busy = true;
    this.cancelled = false;
    try {
      this.set({ ...this.initial(), phase: "permission", message: "Autorisez l'accès USB au capteur si Android le demande" });
      if (!(await this.usb.requestPermission(device.deviceName))) throw new Error("Accès USB refusé : rebranchez le capteur et autorisez Kinetra");

      const mode = classifyUsbSensor(device);
      this.set({ phase: "checking", mode, message: "Lecture de la version du capteur…" });
      const installed = mode === "application" ? await this.readFirmwareVersion(device.deviceName) : null;
      const decision = opts.force && mode === "application" && installed != null
        ? ({ action: "update", reason: `Réinstallation ${installed} → ${this.firmware.version}` } as const)
        : decideUpdate(mode, installed, this.firmware.version);
      this.set({ installed, decision, message: decision.reason });
      if (decision.action === "up_to_date") {
        this.set({ phase: "up_to_date" });
        return this.state;
      }

      if (opts.auto) {
        for (let s = COUNTDOWN_S; s > 0; s--) {
          this.set({ phase: "countdown", countdown: s });
          await this.sleep(1000);
          if (this.cancelled) {
            this.set({ phase: "idle", countdown: 0, message: "Mise à jour annulée" });
            return this.state;
          }
        }
      }

      await this.flash(device, mode);
      return this.state;
    } catch (e) {
      this.set({ phase: "error", message: e instanceof Error ? e.message : String(e) });
      return this.state;
    } finally {
      this.busy = false;
    }
  }

  private async flash(device: UsbDeviceInfo, mode: UsbSensorMode) {
    let target = device;
    if (mode === "application") {
      this.set({ phase: "bootloader", message: "Passage du capteur en mode mise à jour…" });
      // "1200 bps touch": open at 1200 baud and drop DTR -> the Adafruit core reboots into the bootloader.
      const h = await this.usb.open(device.deviceName, TOUCH_BAUD, true).catch(() => {
        throw new Error("Le capteur ne répond pas : double appui rapide sur RST, Kinetra le réparera");
      });
      await this.sleep(100);
      await this.usb.setControlLines(h, false, false).catch(() => {});
      await this.usb.close(h).catch(() => {});
      target = await this.waitFor("bootloader", 10000);
      if (!(await this.usb.requestPermission(target.deviceName))) throw new Error("Accès USB refusé au mode mise à jour");
    } else {
      this.set({ phase: "bootloader", message: "Capteur vide : réparation…" });
    }

    const fw = base64ToBytes(this.firmware.binBase64);
    const dat = base64ToBytes(this.firmware.datBase64);
    const handle = await this.usb.open(target.deviceName, DFU_BAUD, true);
    try {
      await this.sleep(100);
      await runDfu(this.port(handle), fw, dat, {
        sleep: this.sleep,
        onProgress: (p: DfuProgress) => {
          if (p.phase === "erase") this.set({ phase: "erase", bytesDone: 0, bytesTotal: p.bytesTotal, message: "Effacement de l'ancien programme…" });
          else if (p.phase === "upload") this.set({ phase: "upload", bytesDone: p.bytesDone, bytesTotal: p.bytesTotal, message: "Envoi du firmware — ne débranchez pas" });
          else if (p.phase === "activate") this.set({ phase: "activate", bytesDone: p.bytesTotal, message: "Activation…" });
        },
      });
    } finally {
      await this.usb.close(handle).catch(() => {});
    }

    this.set({ phase: "verifying", message: "Redémarrage du capteur…" });
    const app = await this.waitFor("application", 15000);
    if (!(await this.usb.requestPermission(app.deviceName))) throw new Error("Firmware envoyé, mais accès USB refusé pour la vérification");
    const after = await this.readFirmwareVersion(app.deviceName);
    if (after !== this.firmware.version) throw new Error(`Firmware envoyé, mais le capteur annonce ${after ?? "aucune version"} au lieu de ${this.firmware.version}`);
    this.set({ phase: "done", installed: after, message: `Capteur à jour : ${after}` });
  }

  private port(handle: number): SerialPort {
    return {
      write: async (data) => {
        await this.usb.write(handle, bytesToBase64(data), 2000);
      },
      read: async (max, timeoutMs) => base64ToBytes(await this.usb.read(handle, max, Math.max(1, Math.round(timeoutMs)))),
    };
  }

  /** Waits for the sensor to re-enumerate in the given mode (new USB device after a reboot). */
  private async waitFor(mode: UsbSensorMode, timeoutMs: number): Promise<UsbDeviceInfo> {
    for (let t = 0; t < timeoutMs; t += 250) {
      const d = this.usb.listDevices().find((x) => classifyUsbSensor(x) === mode);
      if (d) return d;
      await this.sleep(250);
    }
    throw new Error(mode === "bootloader" ? "Le capteur n'est pas passé en mode mise à jour" : "Le capteur n'a pas redémarré après la mise à jour");
  }

  /** Sends STATUS to the bench firmware and reads "STATUS fw=…" (null if the program does not answer). */
  async readFirmwareVersion(deviceName: string): Promise<string | null> {
    const text = await this.serialCommand(deviceName, "STATUS", "OK STATUS");
    if (text == null) return null;
    this.set({ statusLine: text.split("\n").find((l) => l.startsWith("STATUS ")) ?? null });
    return parseStatusFirmware(text);
  }

  /**
   * REQ-IMU-020: frees a sensor that belongs to another phone (the cable proves physical possession):
   * the sensor deletes its bond and its stored swings.
   */
  async unpair(device: UsbDeviceInfo): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try {
      if (!(await this.usb.requestPermission(device.deviceName))) return false;
      const text = await this.serialCommand(device.deviceName, "UNPAIR", "OK UNPAIR");
      const ok = text != null && text.includes("OK UNPAIR");
      if (ok) await this.readFirmwareVersion(device.deviceName);
      return ok;
    } finally {
      this.busy = false;
    }
  }

  /** One line command over the CDC port; the text received until `until` (or 2 s), null if no port. */
  private async serialCommand(deviceName: string, command: string, until: string): Promise<string | null> {
    let h: number;
    try {
      h = await this.usb.open(deviceName, DFU_BAUD, true);
    } catch {
      return null; // no serial port: unknown / crashed program
    }
    try {
      await this.sleep(300); // let the firmware see DTR
      await this.usb.read(h, 4096, 50); // drain boot logs
      await this.usb.write(h, bytesToBase64(new TextEncoder().encode(`${command}\n`)), 1000);
      let text = "";
      for (let t = 0; t < 2000 && !text.includes(until); t += 200) {
        const b64 = await this.usb.read(h, 4096, 200);
        if (b64) text += new TextDecoder().decode(base64ToBytes(b64));
      }
      return text;
    } finally {
      await this.usb.close(h).catch(() => {});
    }
  }
}

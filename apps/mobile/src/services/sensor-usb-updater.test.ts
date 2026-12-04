import assert from "node:assert/strict";
import test from "node:test";
import { SensorUsbUpdater, type UsbNative, type UsbUpdatePhase } from "./sensor-usb-updater.ts";
import { base64ToBytes, bytesToBase64, hciPacket, slipUnescape } from "../domain/usb-dfu.ts";

const FW = Uint8Array.from({ length: 3000 }, (_, i) => (i * 13) & 0xff);
const BUNDLE = { version: "gtb-0.2", binBase64: bytesToBase64(FW), datBase64: bytesToBase64(Uint8Array.from([0x52, 0])) };

/**
 * Fake phone USB stack + XIAO: application (PID 0x8045, answers STATUS) -> 1200 bps touch ->
 * bootloader (PID 0x0045, acks DFU frames) -> reboot into the new application.
 */
function fakeUsb(opts: { installed: string | null; startInBootloader?: boolean; denyPermission?: boolean; unplugDuringUpload?: boolean }) {
  let n = 5;
  let installed = opts.installed;
  const app = () => ({ deviceName: `/dev/bus/usb/001/00${n}`, vendorId: 0x2886, productId: 0x8045 });
  const boot = () => ({ deviceName: `/dev/bus/usb/001/00${n}`, vendorId: 0x2886, productId: 0x0045 });
  let current: { deviceName: string; vendorId: number; productId: number } | null = opts.startInBootloader ? boot() : app();
  const handles = new Map<number, { deviceName: string; baud: number; rx: number[]; dtr: boolean }>();
  let nextH = 1;
  const received: number[] = [];
  const permissions: string[] = [];
  const log: string[] = [];

  const usb: UsbNative = {
    listDevices: () => (current ? [{ ...current, hasPermission: true }] : []),
    requestPermission: async (name) => {
      permissions.push(name);
      return !opts.denyPermission;
    },
    open: async (name, baud, dtr) => {
      if (!current || current.deviceName !== name) throw new Error("ERR_NO_DEVICE");
      const h = nextH++;
      handles.set(h, { deviceName: name, baud, rx: [], dtr });
      log.push(`open ${current.productId.toString(16)} @${baud}`);
      return h;
    },
    setControlLines: async (h, dtr) => {
      const p = handles.get(h)!;
      p.dtr = dtr;
      if (p.baud === 1200 && !dtr && current?.productId === 0x8045) {
        n++;
        current = boot(); // reboot into the bootloader
      }
    },
    write: async (h, b64) => {
      const p = handles.get(h)!;
      if (!current || current.deviceName !== p.deviceName) throw new Error("ERR_WRITE");
      const bytes = base64ToBytes(b64);
      if (current.productId === 0x8045) {
        if (new TextDecoder().decode(bytes).startsWith("STATUS"))
          p.rx.push(...new TextEncoder().encode(installed ? `STATUS fw=${installed} armed=1\nOK STATUS\n` : ""));
        return bytes.length;
      }
      const raw = slipUnescape(bytes);
      const payload = raw.subarray(5, raw.length - 3);
      if (payload[0] === 4) {
        received.push(...payload.subarray(4));
        if (opts.unplugDuringUpload && received.length > 1000) current = null;
      }
      if (payload[0] === 5) {
        installed = "gtb-0.2";
      }
      p.rx.push(...hciPacket(((raw[1] & 7) + 1) % 8, new Uint8Array(0)));
      return bytes.length;
    },
    read: async (h, max) => bytesToBase64(Uint8Array.from(handles.get(h)!.rx.splice(0, max))),
    close: async (h) => {
      const p = handles.get(h);
      handles.delete(h);
      // bootloader closes after activation -> reboots into the application
      if (p && current?.productId === 0x0045 && installed === "gtb-0.2" && received.length >= FW.length) {
        n++;
        current = app();
      }
    },
  };
  return { usb, received, permissions, log, get current() { return current; } };
}

const instant = async () => {};

test("old firmware plugged: countdown, 1200 touch, DFU, reboot and version check", async () => {
  const dev = fakeUsb({ installed: "gtb-0.1" });
  const up = new SensorUsbUpdater(dev.usb, BUNDLE, instant);
  const phases: UsbUpdatePhase[] = [];
  up.subscribe((s) => {
    if (phases.at(-1) !== s.phase) phases.push(s.phase);
  });
  const s = await up.handle(up.findSensor()!, { auto: true });
  assert.equal(s.phase, "done", s.message);
  assert.equal(s.installed, "gtb-0.2");
  assert.deepEqual(Uint8Array.from(dev.received), FW);
  assert.deepEqual(phases, ["permission", "checking", "countdown", "bootloader", "erase", "upload", "activate", "verifying", "done"]);
  assert.ok(dev.log.includes("open 8045 @1200"), "1200 bps touch");
  assert.ok(dev.log.includes("open 45 @115200"), "DFU on the bootloader port");
  assert.equal(dev.permissions.length, 3, "app, bootloader and rebooted app each need the USB permission");
});

test("empty sensor (bootloader only) is repaired without touch", async () => {
  const dev = fakeUsb({ installed: null, startInBootloader: true });
  const up = new SensorUsbUpdater(dev.usb, BUNDLE, instant);
  const s = await up.handle(up.findSensor()!, { auto: true });
  assert.equal(s.decision?.action, "repair");
  assert.equal(s.phase, "done", s.message);
  assert.ok(!dev.log.some((l) => l.includes("@1200")));
});

test("up-to-date sensor is left alone; countdown can be cancelled before anything is erased", async () => {
  const dev = fakeUsb({ installed: "gtb-0.2" });
  const up = new SensorUsbUpdater(dev.usb, BUNDLE, instant);
  assert.equal((await up.handle(up.findSensor()!, { auto: true })).phase, "up_to_date");
  assert.equal(dev.received.length, 0);

  const dev2 = fakeUsb({ installed: "gtb-0.1" });
  let up2: SensorUsbUpdater;
  up2 = new SensorUsbUpdater(dev2.usb, BUNDLE, async () => up2.cancel());
  const s = await up2.handle(up2.findSensor()!, { auto: true });
  assert.equal(s.phase, "idle");
  assert.equal(s.message, "Mise à jour annulée");
  assert.equal(dev2.current?.productId, 0x8045, "still running the old firmware");
});

test("permission refused or sensor unplugged mid-upload ends in a clear error", async () => {
  const denied = fakeUsb({ installed: "gtb-0.1", denyPermission: true });
  const up = new SensorUsbUpdater(denied.usb, BUNDLE, instant);
  const s = await up.handle(up.findSensor()!, {});
  assert.equal(s.phase, "error");
  assert.match(s.message, /Accès USB refusé/);

  const unplugged = fakeUsb({ installed: "gtb-0.1", unplugDuringUpload: true });
  const up2 = new SensorUsbUpdater(unplugged.usb, BUNDLE, instant);
  const s2 = await up2.handle(up2.findSensor()!, {});
  assert.equal(s2.phase, "error");
  assert.ok(!up2.isBusy());
});

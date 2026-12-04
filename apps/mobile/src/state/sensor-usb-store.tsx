/**
 * Automatic sensor firmware update over USB-C (REQ-IMU-019): watches USB plug events (and polls
 * while the app is in the foreground), runs SensorUsbUpdater on any GeoTrick sensor, keeps the
 * screen awake while flashing. Inert outside the Android dev client / release build.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Haptics from "expo-haptics";
import { KinetraUsbSerial } from "../../modules/kinetra-usb-serial/index.ts";
import { BUNDLED_FIRMWARE } from "../data/geotrick-firmware.ts";
import { SensorUsbUpdater, isFlashing, type UsbUpdateState } from "../services/sensor-usb-updater.ts";
import { isGeoTrickUsb } from "../domain/usb-dfu.ts";
import { parseStatusPairing, usbOwnership } from "../domain/sensor-pairing.ts";
import { useSensorRegistry } from "./sensor-registry-store.tsx";

interface SensorUsbContextValue {
  available: boolean;
  bundledVersion: string;
  state: UsbUpdateState;
  /** Checks the plugged sensor now (manual); `force` reinstalls even when up to date. */
  checkNow: (force?: boolean) => void;
  cancel: () => void;
  dismiss: () => void;
  /** REQ-IMU-020: the plugged sensor belongs to another phone (or "mine" / "free" / null = unknown). */
  ownership: "mine" | "free" | "foreign" | null;
  freeing: boolean;
  /** Frees the plugged sensor over the cable (bond + stored swings erased). */
  freeSensor: () => Promise<boolean>;
}

const updater = KinetraUsbSerial ? new SensorUsbUpdater(KinetraUsbSerial, BUNDLED_FIRMWARE) : null;
const POLL_MS = 2000;
const KEEP_AWAKE_TAG = "kinetra-usb-dfu";

const SensorUsbContext = createContext<SensorUsbContextValue | null>(null);

export function SensorUsbProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<UsbUpdateState>(
    () => updater?.getState() ?? { phase: "idle", mode: null, installed: null, bundled: BUNDLED_FIRMWARE.version, decision: null, bytesDone: 0, bytesTotal: 0, countdown: 0, message: "", statusLine: null },
  );
  /** USB device names already handled, so a plugged sensor is processed once per plug. */
  const seen = useRef(new Set<string>());

  const run = useCallback((opts: { auto?: boolean; force?: boolean }) => {
    if (!updater || updater.isBusy()) return;
    const device = updater.findSensor();
    if (!device) {
      if (!opts.auto) setState((s) => ({ ...s, phase: "absent", message: "Reliez le capteur au téléphone par un câble USB-C (le bilan de santé Bluetooth n'en a pas besoin)." }));
      return;
    }
    seen.current.add(device.deviceName);
    void updater.handle(device, opts).then(() => {
      // the sensor re-enumerates (new device names) during an update: do not re-trigger on them
      for (const d of KinetraUsbSerial?.listDevices() ?? []) seen.current.add(d.deviceName);
    });
  }, []);

  useEffect(() => {
    if (!updater || !KinetraUsbSerial) return;
    const unsub = updater.subscribe(setState);
    const scan = () => {
      const present = KinetraUsbSerial!.listDevices();
      const names = new Set(present.map((d) => d.deviceName));
      for (const n of [...seen.current]) if (!names.has(n) && !updater!.isBusy()) seen.current.delete(n);
      if (present.some((d) => isGeoTrickUsb(d) && !seen.current.has(d.deviceName))) run({ auto: true });
    };
    const attach = KinetraUsbSerial.addListener("onDeviceAttached", (d) => {
      if (isGeoTrickUsb(d)) setTimeout(scan, 300);
    });
    const detach = KinetraUsbSerial.addListener("onDeviceDetached", (d) => {
      if (!updater!.isBusy()) seen.current.delete(d.deviceName);
    });
    let timer: ReturnType<typeof setInterval> | null = setInterval(scan, POLL_MS);
    const appState = AppState.addEventListener("change", (s) => {
      if (s === "active" && !timer) {
        scan();
        timer = setInterval(scan, POLL_MS);
      } else if (s !== "active" && timer) {
        clearInterval(timer);
        timer = null;
      }
    });
    scan();
    return () => {
      unsub();
      attach.remove();
      detach.remove();
      appState.remove();
      if (timer) clearInterval(timer);
    };
  }, [run]);

  // Screen stays on while the flash is being written; tactile feedback at the end (no TTS, ADR-0006).
  const flashing = isFlashing(state.phase);
  useEffect(() => {
    if (!flashing) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => void deactivateKeepAwake(KEEP_AWAKE_TAG);
  }, [flashing]);
  useEffect(() => {
    if (state.phase === "done") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (state.phase === "error") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }, [state.phase]);

  const { registry } = useSensorRegistry();
  const [freeing, setFreeing] = useState(false);
  const pairingStatus = state.statusLine ? parseStatusPairing(state.statusLine) : null;
  const ownership = pairingStatus ? usbOwnership(registry, pairingStatus) : null;
  const freeSensor = useCallback(async () => {
    const device = updater?.findSensor();
    if (!updater || !device) return false;
    setFreeing(true);
    try {
      return await updater.unpair(device);
    } finally {
      setFreeing(false);
    }
  }, []);

  const value = useMemo<SensorUsbContextValue>(
    () => ({
      ownership,
      freeing,
      freeSensor,
      available: Boolean(updater),
      bundledVersion: BUNDLED_FIRMWARE.version,
      state,
      checkNow: (force?: boolean) => run({ force }),
      cancel: () => updater?.cancel(),
      dismiss: () => updater?.dismiss() ?? undefined,
    }),
    [state, run, ownership, freeing, freeSensor],
  );

  return <SensorUsbContext.Provider value={value}>{children}</SensorUsbContext.Provider>;
}

export function useSensorUsb(): SensorUsbContextValue {
  const ctx = useContext(SensorUsbContext);
  if (!ctx) throw new Error("useSensorUsb must be used inside SensorUsbProvider");
  return ctx;
}

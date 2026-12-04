/**
 * "Capteurs" (REQ-IMU-020, ticket 25): the paired sensors (one per kind), the pairing prompt at app
 * start, automatic reconnection while Kinetra is in the foreground, the status icon state.
 * Persisted in AsyncStorage; BLE goes through the KSW1 client of the test-capture store.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTestCapture } from "./test-capture-store.tsx";
import { bleSupported } from "../services/ksw1-ble-client.ts";
import { batteryPercent } from "../domain/bench-plan.ts";
import { assessSensorHealth, externallyPowered } from "../domain/sensor-health.ts";
import { compareFirmwareVersions } from "../domain/usb-dfu.ts";
import { BUNDLED_FIRMWARE } from "../data/geotrick-firmware.ts";
import {
  EMPTY_REGISTRY,
  REFUSED_AFTER_FAILURES,
  aggregateSensorIcon,
  pairingCandidate,
  reconnectAction,
  sensorState,
  sensorOfKind,
  withPaired,
  withUpdated,
  withoutSensor,
  type PairedSensor,
  type SeenSensor,
  type SensorIcon,
  type SensorRegistry,
} from "../domain/sensor-pairing.ts";

const STORAGE_KEY = "kinetra.sensors.v1";
const PROMPT_SCAN_S = 5;
const RECONNECT_SCAN_S = 6;
// A search stops as soon as the sensor is seen; one search start per 7 s stays under Android's
// limit of 5 scan starts per 30 s (beyond it scans are silently blocked).
const RECONNECT_EVERY_MS = 7000;
const RSSI_EVERY_MS = 5000;

interface SensorRegistryContextValue {
  loaded: boolean;
  registry: SensorRegistry;
  /** The paired GeoTrick, if any. */
  geotrick: PairedSensor | null;
  connected: boolean;
  /** "Se déconnecter": no auto-reconnect until the app is reopened (or "Se connecter"). */
  paused: boolean;
  icon: SensorIcon;
  /** Why the icon is red: failing health check and / or firmware older than the app's. */
  problems: string[];
  /** Free sensor offered by the start-up prompt. */
  candidate: SeenSensor | null;
  /** The candidate is this phone's own sensor, freed on the sensor side (USB): offer to pair again. */
  candidateFreed: boolean;
  pairing: boolean;
  error: string | null;
  pairWith: (s: SeenSensor) => Promise<boolean>;
  ignoreOnce: () => void;
  ignoreForever: () => void;
  setPromptEnabled: (on: boolean) => void;
  /** Scan for GeoTricks around (Capteurs screen). */
  searchNearby: () => Promise<SeenSensor[]>;
  disconnect: () => Promise<void>;
  connectNow: () => void;
  rename: (name: string) => void;
  /** true when the sensor itself was freed (it was connected); false = phone side only. */
  forget: () => Promise<boolean>;
  clearError: () => void;
}

const Ctx = createContext<SensorRegistryContextValue | null>(null);

export function SensorRegistryProvider({ children }: { children: React.ReactNode }) {
  const tc = useTestCapture();
  const tcRef = useRef(tc);
  tcRef.current = tc;
  const ble = tc.ble;

  const [loaded, setLoaded] = useState(false);
  const [registry, setRegistry] = useState<SensorRegistry>(EMPTY_REGISTRY);
  const registryRef = useRef(registry);
  registryRef.current = registry;
  const [active, setActive] = useState(AppState.currentState === "active");
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [ignoredThisSession, setIgnoredThisSession] = useState(false);
  const [candidate, setCandidate] = useState<SeenSensor | null>(null);
  const [candidateFreed, setCandidateFreed] = useState(false);
  const failures = useRef(0);
  const [refused, setRefused] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false); // one scan / connect at a time
  const promptChecked = useRef(false);

  const save = useCallback((next: SensorRegistry) => {
    setRegistry(next);
    registryRef.current = next;
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setRegistry({ ...EMPTY_REGISTRY, ...(JSON.parse(raw) as SensorRegistry) });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  // Reopening the app ends the "Se déconnecter" pause and re-runs the start-up prompt check.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      const nowActive = s === "active";
      setActive((was) => {
        if (nowActive && !was) {
          setPaused(false);
          promptChecked.current = false;
        }
        return nowActive;
      });
    });
    return () => sub.remove();
  }, []);

  const geotrick = sensorOfKind(registry, "geotrick");
  const connected = Boolean(ble?.deviceId) && (ble?.phase === "connected" || ble?.phase === "transferring");
  const connectedToPaired = connected && geotrick != null && ble?.deviceId === geotrick.id;

  const seenSensors = useCallback(async (seconds: number): Promise<SeenSensor[]> => {
    const devices = await tcRef.current.bleClient().scanFor(seconds);
    return devices.map((d) => ({ id: d.id, name: d.name, rssi: d.rssi, paired: d.paired }));
  }, []);

  // Start-up prompt: a short silent scan, offer a free GeoTrick if one is around.
  useEffect(() => {
    if (!bleSupported() || !loaded || !active || promptChecked.current) return;
    if (geotrick || registry.prompt === "never" || ignoredThisSession) return;
    promptChecked.current = true;
    void (async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const seen = await seenSensors(PROMPT_SCAN_S);
        setCandidate(pairingCandidate(registryRef.current, false, seen));
      } catch {
        // Bluetooth off / denied: the client state shows it
      } finally {
        busy.current = false;
      }
    })();
  }, [loaded, active, geotrick, registry.prompt, ignoredThisSession, seenSensors]);

  // Auto-reconnect while the app is in the foreground: scan for the paired id, connect when seen.
  useEffect(() => {
    if (!bleSupported() || !loaded || !active || !geotrick) return;
    const tick = async () => {
      const st = tcRef.current.bleClient().getState();
      const linkUp = st.deviceId != null && st.phase !== "idle" && st.phase !== "error";
      if (busy.current || pausedRef.current || linkUp || st.phase === "scanning") return;
      busy.current = true;
      try {
        const client = tcRef.current.bleClient();
        const seen = await client.scanUntilSeen(geotrick.id, RECONNECT_SCAN_S);
        if (pausedRef.current || !seen) return;
        const dev = client.getState().devices.find((d) => d.id === geotrick.id);
        if (dev && reconnectAction(dev.paired) === "freed") {
          // Freed over USB while this phone kept its keys: forget them, offer to pair again.
          await client.unbond(geotrick.id);
          save(withoutSensor(registryRef.current, geotrick.id));
          failures.current = 0;
          setRefused(false);
          setCandidateFreed(true);
          setCandidate({ id: dev.id, name: dev.name, rssi: dev.rssi, paired: false });
          return;
        }
        await client.connect(geotrick.id, geotrick.name);
        const ok = client.getState().phase === "connected";
        failures.current = ok ? 0 : failures.current + 1;
        setRefused(failures.current >= REFUSED_AFTER_FAILURES);
      } catch {
        // retried on the next tick
      } finally {
        busy.current = false;
      }
    };
    void tick();
    const t = setInterval(() => void tick(), RECONNECT_EVERY_MS);
    return () => clearInterval(t);
  }, [loaded, active, geotrick, save]);

  // Signal bars + firmware version of the paired sensor.
  useEffect(() => {
    if (!connectedToPaired) return;
    void tcRef.current.bleClient().readRssi();
    const t = setInterval(() => void tcRef.current.bleClient().readRssi(), RSSI_EVERY_MS);
    return () => clearInterval(t);
  }, [connectedToPaired]);
  useEffect(() => {
    if (connectedToPaired && geotrick && ble?.firmware && ble.firmware !== geotrick.firmware) {
      save(withUpdated(registryRef.current, geotrick.id, { firmware: ble.firmware }));
    }
  }, [connectedToPaired, geotrick, ble?.firmware, save]);

  const pairWith = useCallback(
    async (s: SeenSensor) => {
      setPairing(true);
      setError(null);
      setCandidate(null);
      busy.current = true;
      try {
        const client = tcRef.current.bleClient();
        const ok = await client.pair(s.id, s.name);
        if (!ok) {
          setError(
            s.paired
              ? "Ce GeoTrick appartient à un autre téléphone. Branchez-le en USB-C à celui-ci pour le libérer."
              : client.getState().lastError ?? "Association impossible. Réessayez près du capteur.",
          );
          return false;
        }
        setCandidateFreed(false);
        failures.current = 0;
        setRefused(false);
        save(withPaired(registryRef.current, { kind: "geotrick", id: s.id, name: s.name, firmware: client.getState().firmware ?? undefined, pairedAt: Date.now() }));
        setPaused(false);
        return true;
      } finally {
        busy.current = false;
        setPairing(false);
      }
    },
    [save],
  );

  // Health check in the background while connected, so a failing sensor turns the icon red.
  const [healthBad, setHealthBad] = useState(false);
  useEffect(() => {
    setHealthBad(false);
    if (!connectedToPaired) return;
    const t = setInterval(() => {
      const h = assessSensorHealth(tcRef.current.bleClient().liveFrames(), Date.now());
      if (h.overall !== "pending") setHealthBad(h.overall === "bad");
    }, 2000);
    return () => clearInterval(t);
  }, [connectedToPaired]);

  const firmware = (connectedToPaired ? ble?.firmware : null) ?? geotrick?.firmware ?? null;
  const firmwareOutdated = firmware != null && compareFirmwareVersions(firmware, BUNDLED_FIRMWARE.version) < 0;
  // Only configured sensors count (an unpaired radar is ignored); none configured → "none".
  const states = geotrick
    ? [
        sensorState({
          connected: connectedToPaired,
          connecting: ble?.deviceId === geotrick.id && ble?.phase === "connecting",
          paused,
          rssi: ble?.rssi ?? null,
          batteryPct: batteryPercent(ble?.live?.batteryMv ?? null),
          usbPowered: externallyPowered(ble?.live),
          problem: healthBad || firmwareOutdated,
          refused,
          asleep: ble?.asleep ?? false,
          lost: ble?.linkLost ?? false,
        }),
      ]
    : [];
  const icon = aggregateSensorIcon(states);
  const problems = [
    ...(connectedToPaired && healthBad ? ["Bilan de santé en défaut : voir le détail ci-dessous"] : []),
    ...(refused && !connectedToPaired
      ? ["Le capteur refuse la connexion : il est sans doute associé à un autre téléphone. Oubliez-le ici, puis branchez-le en USB-C pour le libérer."]
      : []),
    ...(firmwareOutdated ? [`Firmware ${firmware} plus ancien que celui de l’appli (${BUNDLED_FIRMWARE.version}) : branchez le capteur en USB-C`] : []),
  ];

  const value = useMemo<SensorRegistryContextValue>(
    () => ({
      loaded,
      registry,
      geotrick,
      connected: connectedToPaired,
      paused,
      icon,
      problems,
      candidate,
      candidateFreed,
      pairing,
      error,
      pairWith,
      ignoreOnce: () => {
        setIgnoredThisSession(true);
        setCandidate(null);
        setCandidateFreed(false);
      },
      ignoreForever: () => {
        save({ ...registryRef.current, prompt: "never" });
        setCandidate(null);
        setCandidateFreed(false);
      },
      setPromptEnabled: (on: boolean) => {
        save({ ...registryRef.current, prompt: on ? "ask" : "never" });
        if (on) {
          setIgnoredThisSession(false);
          promptChecked.current = false;
        }
      },
      searchNearby: async () => {
        if (busy.current) return [];
        busy.current = true;
        try {
          return await seenSensors(PROMPT_SCAN_S);
        } finally {
          busy.current = false;
        }
      },
      disconnect: async () => {
        setPaused(true);
        await tcRef.current.bleClient().disconnect();
      },
      connectNow: () => setPaused(false),
      rename: (name: string) => {
        if (geotrick) save(withUpdated(registryRef.current, geotrick.id, { customName: name.trim() || undefined }));
      },
      forget: async () => {
        if (!geotrick) return false;
        const wasConnected = connectedToPaired;
        setPaused(true);
        busy.current = true;
        try {
          await tcRef.current.bleClient().forget();
        } finally {
          busy.current = false;
        }
        save(withoutSensor(registryRef.current, geotrick.id));
        setPaused(false);
        return wasConnected;
      },
      clearError: () => setError(null),
    }),
    [loaded, registry, geotrick, connectedToPaired, paused, icon, problems.join("|"), candidate, candidateFreed, pairing, error, pairWith, save, seenSensors],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSensorRegistry(): SensorRegistryContextValue {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSensorRegistry must be used inside SensorRegistryProvider");
  return c;
}

/**
 * Sensor pairing & auto-reconnect decisions (REQ-IMU-020, ticket 25). Pure: no React, no BLE.
 * - The GeoTrick advertises manufacturer data `FFFF 'K' 'N' flags` (bit 0 = already paired to a phone).
 * - One sensor per kind in the "Capteurs" screen; one owner phone per sensor.
 */

export type SensorKind = "geotrick";

export interface PairedSensor {
  kind: SensorKind;
  /** BLE peripheral id (Android: MAC "D4:12:…", the sensor's static address). */
  id: string;
  /** Advertised name. */
  name: string;
  /** Name chosen by the golfer ("GeoTrick de Julien"). */
  customName?: string;
  firmware?: string;
  pairedAt: number;
}

export interface SensorRegistry {
  sensors: PairedSensor[];
  /** "never" = "Ignorer et ne plus proposer" (re-enabled from the Capteurs screen). */
  prompt: "ask" | "never";
}

export const EMPTY_REGISTRY: SensorRegistry = { sensors: [], prompt: "ask" };

export const GEOTRICK_MANUFACTURER_ID = 0xffff;

export interface SeenSensor {
  id: string;
  name: string;
  rssi: number;
  /** true / false from the advertising flag; null = older firmware without the flag. */
  paired: boolean | null;
}

/** Android gives the manufacturer data without the company id: ['K','N',flags]. */
export function parseGeoTrickAdvert(bytes: readonly number[] | undefined | null): { paired: boolean } | null {
  if (!bytes || bytes.length < 3) return null;
  if (bytes[0] !== 0x4b || bytes[1] !== 0x4e) return null;
  return { paired: (bytes[2] & 0x01) !== 0 };
}

export function sensorOfKind(reg: SensorRegistry, kind: SensorKind): PairedSensor | null {
  return reg.sensors.find((s) => s.kind === kind) ?? null;
}

export function displayName(s: PairedSensor): string {
  return s.customName?.trim() || s.name || "GeoTrick";
}

/** Adds or replaces the sensor of that kind (one per kind). */
export function withPaired(reg: SensorRegistry, s: PairedSensor): SensorRegistry {
  return { ...reg, sensors: [...reg.sensors.filter((x) => x.kind !== s.kind), s] };
}

export function withoutSensor(reg: SensorRegistry, id: string): SensorRegistry {
  return { ...reg, sensors: reg.sensors.filter((x) => x.id !== id) };
}

export function withUpdated(reg: SensorRegistry, id: string, patch: Partial<Omit<PairedSensor, "id" | "kind">>): SensorRegistry {
  return { ...reg, sensors: reg.sensors.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
}

/**
 * The free GeoTrick to offer at app start, or null: nothing paired yet, prompt not disabled, not
 * ignored in this app session, and a sensor that says it is free (older firmware without the flag
 * counts as free). Strongest signal first.
 */
export function pairingCandidate(reg: SensorRegistry, ignoredThisSession: boolean, seen: SeenSensor[]): SeenSensor | null {
  if (sensorOfKind(reg, "geotrick") || reg.prompt === "never" || ignoredThisSession) return null;
  const free = seen.filter((s) => s.paired !== true).sort((a, b) => b.rssi - a.rssi);
  return free[0] ?? null;
}

/** One configured sensor's state, as shown by the header icon (REQ-IMU-020). */
export type SensorIconKind = "none" | "absent" | "asleep" | "lost" | "paused" | "connecting" | "connected" | "weak" | "lowbat" | "alert";

export interface SensorIcon {
  kind: SensorIconKind;
}

/** Most important first: the header icon shows the top state among the configured sensors. */
const ICON_PRIORITY: SensorIconKind[] = ["alert", "lowbat", "weak", "connecting", "connected", "paused", "lost", "asleep", "absent"];

export const WEAK_RSSI_DBM = -82;
export const LOW_BATTERY_PCT = 20;

/** State of one configured sensor. */
export function sensorState(input: {
  connected: boolean;
  connecting: boolean;
  paused: boolean;
  rssi: number | null;
  batteryPct: number | null;
  usbPowered: boolean;
  /** Health check failed or firmware older than the one bundled in the app. */
  problem: boolean;
  /** Seen but keeps refusing the link (now owned by another phone). */
  refused?: boolean;
  /** Ticket 26: radio switched off after the SLEEPING notice. */
  asleep?: boolean;
  /** Link dropped without notice (out of range). */
  lost?: boolean;
}): SensorIconKind {
  if (input.connected) {
    if (input.problem) return "alert";
    if (!input.usbPowered && input.batteryPct != null && input.batteryPct < LOW_BATTERY_PCT) return "lowbat";
    if (input.rssi != null && input.rssi < WEAK_RSSI_DBM) return "weak";
    return "connected";
  }
  if (input.paused) return "paused";
  if (input.refused) return "alert";
  if (input.connecting) return "connecting";
  if (input.lost) return "lost";
  if (input.asleep) return "asleep";
  return "absent"; // not seen since the app opened: asleep or away, unknown
}

/** Aggregate of the configured sensors only (an unconfigured radar does not count); none → "none". */
export function aggregateSensorIcon(states: SensorIconKind[]): SensorIcon {
  for (const k of ICON_PRIORITY) if (states.includes(k)) return { kind: k };
  return { kind: "none" };
}

/**
 * What to do with the paired sensor seen during auto-reconnect: its advertising says it is free
 * while this phone still holds its keys → the sensor was freed (USB UNPAIR): drop the stale bond and
 * offer to pair again; otherwise connect. Older firmware without the flag (null) → connect.
 */
export function reconnectAction(seenPaired: boolean | null): "connect" | "freed" {
  return seenPaired === false ? "freed" : "connect";
}

export const REFUSED_AFTER_FAILURES = 3;

/** `STATUS … ble_addr=D4:12:… paired=1 …` (gtb-0.3+). */
export function parseStatusPairing(line: string): { addr: string; paired: boolean } | null {
  const a = /\bble_addr=([0-9A-F:]{17})\b/i.exec(line);
  const p = /\bpaired=([01])\b/.exec(line);
  if (!a || !p) return null;
  return { addr: a[1].toUpperCase(), paired: p[1] === "1" };
}

/** A sensor plugged in USB-C: is it ours, free, or someone else's (offer to free it)? */
export function usbOwnership(reg: SensorRegistry, status: { addr: string; paired: boolean }): "mine" | "free" | "foreign" {
  if (reg.sensors.some((s) => s.id.toUpperCase() === status.addr)) return "mine";
  return status.paired ? "foreign" : "free";
}

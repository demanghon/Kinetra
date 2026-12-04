/**
 * Sensor health check over Bluetooth, from the 50 Hz LIVE frames of the bench firmware (spec 01 §4):
 * radio link rate, accelerometer ≈ 1 g at rest, gyroscope bias, saturation flags, microphone,
 * power source. Works without a battery (sensor on a USB wall charger) and without a cable to the
 * phone. Flash / FIFO / measured ODR are only reported by the USB `STATUS` command.
 */
import type { LiveFrame } from "./ksw1-protocol.ts";

/** LSM6DS3TR-C at ±16 g and ±2000 °/s (tools/bench/ksw1.py). */
export const ACCEL_G_PER_LSB = 0.488 / 1000;
export const GYRO_DPS_PER_LSB = 70 / 1000;

export interface TimedLiveFrame {
  atMs: number;
  frame: LiveFrame;
}

export type HealthLevel = "ok" | "warn" | "bad" | "pending";

export interface HealthCheck {
  key: "link" | "accel" | "gyro" | "saturation" | "mic" | "power";
  label: string;
  level: HealthLevel;
  value: string;
  hint?: string;
}

export interface SensorHealth {
  overall: HealthLevel;
  still: boolean;
  checks: HealthCheck[];
}

export const HEALTH_WINDOW_MS = 3000;

/**
 * Sensor running from USB-C (phone, PC or wall charger). `power_state` says 5 only when nothing else
 * is going on (an armed bench sensor reports 3), so a battery reading below 3 V also means a cable:
 * a LiPo cuts off well before that, the board could not be running from it (no LiPo soldered yet).
 */
export function externallyPowered(f: Pick<LiveFrame, "powerState" | "batteryMv"> | null | undefined): boolean {
  if (!f) return false;
  return f.powerState === 5 || f.batteryMv < 3000;
}
const MIN_FRAMES = 25;
const LIVE_HZ = 50;
const LIVE_PERIOD_US = 1_000_000 / LIVE_HZ;

/** Frames the sensor sent but the phone never got, from the gaps between sensor timestamps (u32 µs, wraps). */
export function countLostFrames(w: TimedLiveFrame[]): number {
  let lost = 0;
  for (let i = 1; i < w.length; i++) {
    const dt = (w[i].frame.seqTimestampUs - w[i - 1].frame.seqTimestampUs) >>> 0;
    if (dt > 10_000_000) continue; // sensor reboot / clock jump
    lost += Math.max(0, Math.round(dt / LIVE_PERIOD_US) - 1);
  }
  return lost;
}

const norm3 = (v: readonly number[], k: number) => Math.hypot(v[0] * k, v[1] * k, v[2] * k);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const std = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

/** Keeps only the frames of the health window (call on every new frame). */
export function trimHealthWindow(frames: TimedLiveFrame[], nowMs: number): TimedLiveFrame[] {
  const from = nowMs - HEALTH_WINDOW_MS;
  let i = 0;
  while (i < frames.length && frames[i].atMs < from) i++;
  return i === 0 ? frames : frames.slice(i);
}

export function assessSensorHealth(frames: TimedLiveFrame[], nowMs: number): SensorHealth {
  const w = trimHealthWindow(frames, nowMs);
  if (w.length < MIN_FRAMES) {
    const pending = (key: HealthCheck["key"], label: string): HealthCheck => ({ key, label, level: "pending", value: "…" });
    return {
      overall: "pending",
      still: false,
      checks: [
        { key: "link", label: "Liaison Bluetooth", level: "pending", value: `${w.length} trames reçues` },
        pending("accel", "Accéléromètre"),
        pending("gyro", "Gyroscope"),
        pending("saturation", "Saturation"),
        pending("mic", "Micro"),
        pending("power", "Alimentation"),
      ],
    };
  }

  const spanS = Math.max(0.001, (w[w.length - 1].atMs - w[0].atMs) / 1000);
  const rateHz = (w.length - 1) / spanS;
  const accel = w.map((f) => norm3(f.frame.accel, ACCEL_G_PER_LSB));
  const gyro = w.map((f) => norm3(f.frame.gyro, GYRO_DPS_PER_LSB));
  const accelMean = mean(accel);
  const gyroMean = mean(gyro);
  const still = std(accel) < 0.02 && gyroMean < 10;
  const sat = w.some((f) => (f.frame.statusFlags & 0x47) !== 0);
  const pdmMax = Math.max(...w.map((f) => f.frame.pdmRms));
  const last = w[w.length - 1].frame;

  const checks: HealthCheck[] = [];

  // Loss judged on the sensor's own timestamps: a slow sender (busy loop) is not a radio problem.
  const lost = countLostFrames(w);
  const lossPct = (100 * lost) / (w.length + lost);
  checks.push({
    key: "link",
    label: "Liaison Bluetooth",
    level: lossPct <= 5 && rateHz >= 0.8 * LIVE_HZ ? "ok" : lossPct <= 20 && rateHz >= 0.4 * LIVE_HZ ? "warn" : "bad",
    value: `${rateHz.toFixed(0)} trames/s reçues (attendu ${LIVE_HZ}), ${lossPct.toFixed(0)} % perdues`,
    hint:
      lossPct > 5
        ? "Trames perdues en radio : rapprochez le téléphone ou retirez l'obstacle"
        : rateHz < 0.8 * LIVE_HZ
          ? "Le capteur envoie moins de trames que prévu (firmware occupé)"
          : undefined,
  });

  if (accelMean < 0.2) {
    checks.push({ key: "accel", label: "Accéléromètre", level: "bad", value: `${accelMean.toFixed(3)} g`, hint: "L'IMU ne renvoie rien : défaut de l'IMU ou du firmware" });
  } else if (!still) {
    checks.push({ key: "accel", label: "Accéléromètre", level: "pending", value: `${accelMean.toFixed(3)} g`, hint: "Posez le capteur à plat, immobile" });
  } else {
    const err = Math.abs(accelMean - 1);
    checks.push({
      key: "accel",
      label: "Accéléromètre",
      level: err <= 0.05 ? "ok" : err <= 0.1 ? "warn" : "bad",
      value: `${accelMean.toFixed(3)} g au repos (attendu ≈ 1,000)`,
      hint: err > 0.05 ? "Écart à la gravité : IMU mal réglée ou abîmée" : undefined,
    });
  }

  if (!still) {
    checks.push({ key: "gyro", label: "Gyroscope", level: "pending", value: `${gyroMean.toFixed(1)} °/s`, hint: "Mesuré capteur immobile" });
  } else {
    checks.push({
      key: "gyro",
      label: "Gyroscope",
      level: gyroMean < 2 ? "ok" : gyroMean < 5 ? "warn" : "bad",
      value: `${gyroMean.toFixed(2)} °/s au repos (attendu < 2)`,
    });
  }

  checks.push({
    key: "saturation",
    label: "Saturation",
    level: sat && still ? "bad" : "ok",
    value: sat ? "drapeau levé" : "aucune",
    hint: sat && still ? "Saturation au repos : capteur défaillant" : undefined,
  });

  checks.push({
    key: "mic",
    label: "Micro",
    level: pdmMax > 0 ? "ok" : "warn",
    value: pdmMax > 0 ? `niveau max ${pdmMax}` : "aucun signal",
    hint: pdmMax > 0 ? undefined : "Tapotez près du capteur : le niveau doit monter",
  });

  const usb = externallyPowered(last);
  checks.push({
    key: "power",
    label: "Alimentation",
    level: "ok",
    value: usb ? "USB (prise ou téléphone)" : `batterie ${(last.batteryMv / 1000).toFixed(2)} V`,
    hint: usb ? "Tension batterie non significative tant que la LiPo n'est pas soudée" : undefined,
  });

  const levels = checks.map((c) => c.level);
  const overall: HealthLevel = levels.includes("bad") ? "bad" : levels.includes("pending") ? "pending" : levels.includes("warn") ? "warn" : "ok";
  return { overall, still, checks };
}

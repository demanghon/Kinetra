/**
 * Sensor indicator shown at the start of a Test Session and before each Series (REQ-SIM-010):
 * detected / connected, signal, battery (voltage, %, estimated stream minutes), mount status.
 */
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useTestCapture } from "../state/test-capture-store.tsx";
import { ActionButton, KinetraCard } from "./kinetra-ui.tsx";
import { SERIES_MINUTES, batteryPercent, sensorGate, streamMinutesLeft } from "../domain/bench-plan.ts";
import { assessSensorHealth, type HealthLevel, type SensorHealth } from "../domain/sensor-health.ts";

const PHASE_LABEL: Record<string, string> = {
  idle: "NON CONNECTÉ",
  unsupported: "INDISPONIBLE",
  permission_denied: "BLUETOOTH REFUSÉ",
  bluetooth_off: "BLUETOOTH COUPÉ",
  scanning: "RECHERCHE…",
  connecting: "CONNEXION…",
  connected: "CONNECTÉ",
  transferring: "CONNECTÉ",
  error: "ERREUR",
};

export function useSensorStatus() {
  const tc = useTestCapture();
  const ble = tc.ble;
  const connected = Boolean(ble?.deviceId) && (ble?.phase === "connected" || ble?.phase === "transferring");
  const batteryMv = connected ? ble?.live?.batteryMv ?? null : null;
  const pct = batteryPercent(batteryMv);
  const minutes = streamMinutesLeft(pct);
  const rssi = ble?.devices.find((d) => d.id === ble.deviceId)?.rssi ?? null;
  // powerState 5 = UsbCharging: on a cable the sensor runs without limit; below 3 V no LiPo is attached.
  const usbPowered = connected && ble?.live?.powerState === 5;
  const noBattery = usbPowered && (batteryMv ?? 0) < 3000;
  const gate: ReturnType<typeof sensorGate> = usbPowered ? { ok: true } : sensorGate(connected, batteryMv);
  return { tc, ble, connected, batteryMv, pct, minutes, rssi, usbPowered, noBattery, gate };
}

/** Health check from the 50 Hz LIVE frames (works on a USB wall charger, no cable to the phone). */
function useSensorHealth(connected: boolean, tc: ReturnType<typeof useTestCapture>): SensorHealth | null {
  const [health, setHealth] = useState<SensorHealth | null>(null);
  // `tc` changes on every LIVE frame: keep it in a ref so the timer is not reset 25 times a second.
  const tcRef = useRef(tc);
  tcRef.current = tc;
  useEffect(() => {
    setHealth(null);
    if (!connected) return;
    // Frames are counted by the BLE client on arrival: React batches renders, so counting `live` updates undercounts.
    const t = setInterval(() => setHealth(assessSensorHealth(tcRef.current.bleClient().liveFrames(), Date.now())), 500);
    return () => clearInterval(t);
  }, [connected]);
  return health;
}

const LEVEL_ICON: Record<HealthLevel, React.ComponentProps<typeof MaterialCommunityIcons>["name"]> = {
  ok: "check-circle",
  warn: "alert",
  bad: "close-circle",
  pending: "timer-sand",
};

function SensorHealthPanel({ health }: { health: SensorHealth }) {
  const { palette } = useKinetra().resolvedTheme;
  const color = (l: HealthLevel) => (l === "ok" ? "#15803D" : l === "bad" ? palette.crimsonAlert : l === "warn" ? palette.signalText : palette.textMuted);
  const title =
    health.overall === "ok" ? "Capteur en bonne santé" : health.overall === "bad" ? "Problème détecté" : health.overall === "warn" ? "À surveiller" : "Bilan en cours…";
  return (
    <View style={[styles.health, { borderColor: palette.hairline }]}>
      <View style={styles.row}>
        <MaterialCommunityIcons name={LEVEL_ICON[health.overall]} size={18} color={color(health.overall)} />
        <Text style={[styles.strong, { color: palette.textPrimary, flex: 1 }]}>Santé : {title}</Text>
      </View>
      {!health.still && health.overall === "pending" ? (
        <Text style={[styles.note, { color: palette.signalText }]}>Posez le capteur à plat et ne le touchez plus pendant 3 s.</Text>
      ) : null}
      {health.checks.map((c) => (
        <View key={c.key} style={styles.checkRow}>
          <MaterialCommunityIcons name={LEVEL_ICON[c.level]} size={15} color={color(c.level)} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.note, { color: palette.textPrimary }]}>
              {c.label} : <Text style={{ fontWeight: "700" }}>{c.value}</Text>
            </Text>
            {c.hint ? <Text style={[styles.note, { color: palette.textSecondary }]}>{c.hint}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

export function BenchSensorCard({ showMount = true }: { showMount?: boolean }) {
  const { resolvedTheme } = useKinetra();
  const { palette } = resolvedTheme;
  const { tc, ble, connected, batteryMv, pct, minutes, rssi, usbPowered, noBattery, gate } = useSensorStatus();
  const ok = connected && gate.ok;
  const tone = !connected ? palette.textMuted : gate.ok ? "#15803D" : palette.signalText;
  const phase = ble?.phase ?? "idle";
  const health = useSensorHealth(connected, tc);

  return (
    <KinetraCard accent={ok ? undefined : "signal"}>
      <View style={styles.row}>
        <MaterialCommunityIcons name="chip" size={20} color={tone} />
        <Text style={[styles.title, { color: palette.textPrimary }]}>Capteur</Text>
        <Text style={[styles.badge, { color: connected ? "#15803D" : palette.signalText }]}>● {PHASE_LABEL[phase] ?? phase.toUpperCase()}</Text>
      </View>

      {connected ? (
        <>
          <Text style={[styles.strong, { color: palette.textPrimary }]}>
            {ble?.deviceName ?? "Capteur"}
            {rssi != null ? ` · ${rssi} dBm` : ""}
          </Text>
          {noBattery ? (
            <Text style={[styles.note, { color: palette.textSecondary }]}>
              Alimenté par USB : pas de limite de durée. Batterie non mesurée (LiPo pas encore soudée).
            </Text>
          ) : (
            <>
              <View style={styles.row}>
                <View style={[styles.track, { backgroundColor: palette.panelElevated }]}>
                  <View style={[styles.fill, { width: `${pct ?? 0}%`, backgroundColor: tone }]} />
                </View>
                <Text style={[styles.badge, { color: tone }]}>
                  {pct != null ? `${pct} %` : "—"} · {batteryMv != null ? `${(batteryMv / 1000).toFixed(2)} V` : "tension inconnue"}
                  {usbPowered ? " · en charge" : ""}
                </Text>
              </View>
              <Text style={[styles.note, { color: gate.ok ? palette.textSecondary : palette.signalText }]}>
                {usbPowered
                  ? "Alimenté par USB : pas de limite de durée"
                  : minutes != null
                    ? `≈ ${minutes} min de flux restant${gate.ok ? "" : ` : moins qu’une série (${SERIES_MINUTES} min)`}`
                    : "Batterie pas encore reçue du capteur"}
                {usbPowered ? "" : " · estimation à confirmer par la mesure de consommation"}
              </Text>
            </>
          )}
          {health ? <SensorHealthPanel health={health} /> : null}
        </>
      ) : (
        <Text style={[styles.note, { color: palette.textSecondary }]}>
          Allumez le capteur (interrupteur sur ON) puis lancez la recherche.
        </Text>
      )}

      {showMount ? (
        <Text style={[styles.note, { color: tc.mountConfirmed ? palette.textSecondary : palette.signalText }]}>
          {tc.mountConfirmed
            ? `Fixation : ${tc.mount.enclosureRevision}, ${tc.mount.imuHeightAboveGripEndMm} mm, ${tc.mount.totalAddedMassG} g ✓`
            : "Fixation à valider pour cette séance"}
        </Text>
      ) : null}

      {ble?.lastError ? <Text style={[styles.note, { color: palette.signalText }]}>{ble.lastError}</Text> : null}

      {connected ? (
        <ActionButton title="Déconnecter" icon="bluetooth-off" variant="secondary" onPress={() => void tc.bleClient().disconnect()} />
      ) : (
        <>
          <ActionButton
            title={phase === "scanning" ? "Recherche…" : "Rechercher le capteur"}
            icon="bluetooth-connect"
            disabled={phase === "scanning" || phase === "connecting"}
            onPress={() => void tc.bleClient().scan()}
          />
          {(ble?.devices ?? []).map((d) => (
            <Pressable
              key={d.id}
              accessibilityRole="button"
              onPress={() => void tc.bleClient().connect(d.id, d.name)}
              style={[styles.device, { borderColor: palette.hairline }]}
            >
              <MaterialCommunityIcons name="chip" size={18} color={palette.cobaltPrimary} />
              <Text style={[styles.strong, { color: palette.textPrimary, flex: 1 }]}>{d.name}</Text>
              <Text style={[styles.note, { color: palette.textSecondary }]}>{d.rssi} dBm</Text>
            </Pressable>
          ))}
        </>
      )}
    </KinetraCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: "800" },
  badge: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  strong: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 12.5, lineHeight: 17 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4 },
  health: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  device: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
});

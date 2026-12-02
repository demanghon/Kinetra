/**
 * Sensor indicator shown at the start of a Test Session and before each Series (REQ-SIM-010):
 * detected / connected, signal, battery (voltage, %, estimated stream minutes), mount status.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useTestCapture } from "../state/test-capture-store.tsx";
import { ActionButton, KinetraCard } from "./kinetra-ui.tsx";
import { SERIES_MINUTES, batteryPercent, sensorGate, streamMinutesLeft } from "../domain/bench-plan.ts";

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
  return { tc, ble, connected, batteryMv, pct, minutes, rssi, gate: sensorGate(connected, batteryMv) };
}

export function BenchSensorCard({ showMount = true }: { showMount?: boolean }) {
  const { resolvedTheme } = useKinetra();
  const { palette } = resolvedTheme;
  const { tc, ble, connected, batteryMv, pct, minutes, rssi, gate } = useSensorStatus();
  const ok = connected && gate.ok;
  const tone = !connected ? palette.textMuted : gate.ok ? "#15803D" : palette.signalText;
  const phase = ble?.phase ?? "idle";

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
          <View style={styles.row}>
            <View style={[styles.track, { backgroundColor: palette.panelElevated }]}>
              <View style={[styles.fill, { width: `${pct ?? 0}%`, backgroundColor: tone }]} />
            </View>
            <Text style={[styles.badge, { color: tone }]}>
              {pct != null ? `${pct} %` : "—"} · {batteryMv != null ? `${(batteryMv / 1000).toFixed(2)} V` : "tension inconnue"}
            </Text>
          </View>
          <Text style={[styles.note, { color: gate.ok ? palette.textSecondary : palette.signalText }]}>
            {minutes != null
              ? `≈ ${minutes} min de flux restant${gate.ok ? "" : ` : moins qu’une série (${SERIES_MINUTES} min)`}`
              : "Batterie pas encore reçue du capteur"}
            {" · estimation à confirmer par la mesure de consommation"}
          </Text>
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
  device: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
});

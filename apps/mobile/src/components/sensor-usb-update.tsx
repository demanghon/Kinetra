/**
 * Sensor firmware over USB-C (REQ-IMU-019): a banner shown on every screen as soon as a GeoTrick
 * sensor is plugged, and a card on the bench screen to check / reinstall by hand. Visual only.
 */
import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useSensorUsb } from "../state/sensor-usb-store.tsx";
import { isFlashing, type UsbUpdateState } from "../services/sensor-usb-updater.ts";
import { ActionButton, KinetraCard } from "./kinetra-ui.tsx";

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

function describe(s: UsbUpdateState): { icon: Icon; title: string; tone: "ok" | "work" | "warn" | "error" } {
  switch (s.phase) {
    case "permission":
    case "checking":
      return { icon: "usb-port", title: "Capteur branché", tone: "work" };
    case "countdown":
      return {
        icon: "update",
        title: s.decision?.action === "repair" ? `Réparation du capteur dans ${s.countdown} s` : `Mise à jour du capteur dans ${s.countdown} s`,
        tone: "warn",
      };
    case "bootloader":
    case "erase":
    case "upload":
    case "activate":
      return { icon: "chip", title: "Mise à jour du capteur — ne débranchez pas", tone: "warn" };
    case "verifying":
      return { icon: "progress-check", title: "Vérification…", tone: "work" };
    case "absent":
      return { icon: "usb-port", title: "Aucun capteur branché en USB-C", tone: "work" };
    case "done":
      return { icon: "check-circle", title: "Capteur mis à jour", tone: "ok" };
    case "up_to_date":
      return { icon: "check-circle-outline", title: "Capteur à jour", tone: "ok" };
    case "error":
      return { icon: "alert-circle", title: "Mise à jour impossible", tone: "error" };
    default:
      return { icon: "usb-port", title: "", tone: "work" };
  }
}

function Progress({ s }: { s: UsbUpdateState }) {
  const { palette } = useKinetra().resolvedTheme;
  if (!isFlashing(s.phase) || s.bytesTotal === 0) return null;
  const pct = Math.round((100 * s.bytesDone) / s.bytesTotal);
  return (
    <View style={styles.row}>
      <View style={[styles.track, { backgroundColor: palette.panelElevated }]}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: palette.cobaltPrimary }]} />
      </View>
      <Text style={[styles.badge, { color: palette.textPrimary }]}>{pct} %</Text>
    </View>
  );
}

/** Global banner (mounted once in the root layout). */
export function SensorUsbBanner() {
  const { resolvedTheme } = useKinetra();
  const { palette } = resolvedTheme;
  const insets = useSafeAreaInsets();
  const { state, cancel, dismiss, checkNow, ownership, freeing, freeSensor } = useSensorUsb();
  const { phase } = state;
  const foreign = ownership === "foreign" && (phase === "done" || phase === "up_to_date");

  useEffect(() => {
    if (foreign) return; // waits for the golfer's answer
    if (phase !== "done" && phase !== "up_to_date" && phase !== "absent") return;
    const t = setTimeout(dismiss, 5000);
    return () => clearTimeout(t);
  }, [phase, dismiss, foreign]);

  if (phase === "idle") return null;
  const d = describe(state);
  const color = d.tone === "ok" ? "#15803D" : d.tone === "error" ? palette.crimsonAlert : d.tone === "warn" ? palette.signalText : palette.cobaltPrimary;

  return (
    <View pointerEvents="box-none" style={[styles.overlay, { bottom: insets.bottom + 12 }]}>
      <KinetraCard accent={d.tone === "warn" || d.tone === "error" ? "signal" : "cobalt"} style={[styles.banner, { backgroundColor: palette.appBg }]}>
        <View style={styles.row}>
          <MaterialCommunityIcons name={d.icon} size={22} color={color} />
          <Text style={[styles.title, { color: palette.textPrimary }]}>{d.title}</Text>
        </View>
        {state.message ? <Text style={[styles.note, { color: palette.textSecondary }]}>{state.message}</Text> : null}
        <Progress s={state} />
        {phase === "countdown" ? <ActionButton title="Annuler" icon="close" variant="secondary" onPress={cancel} /> : null}
        {foreign ? (
          <>
            <Text style={[styles.note, { color: palette.textPrimary }]}>
              Ce GeoTrick est associé à un autre téléphone. Le libérer efface cette association et les coups encore stockés dans le capteur ;
              vous pourrez ensuite l’associer à ce téléphone.
            </Text>
            <View style={styles.row}>
              <ActionButton title={freeing ? "Libération…" : "Le libérer"} icon="link-variant-off" disabled={freeing} onPress={() => void freeSensor()} style={styles.flex} />
              <ActionButton title="Plus tard" variant="secondary" disabled={freeing} onPress={dismiss} style={styles.flex} />
            </View>
          </>
        ) : null}
        {phase === "error" ? (
          <View style={styles.row}>
            <ActionButton title="Réessayer" icon="refresh" onPress={() => checkNow()} style={styles.flex} />
            <ActionButton title="Fermer" variant="secondary" onPress={dismiss} style={styles.flex} />
          </View>
        ) : null}
      </KinetraCard>
    </View>
  );
}

/** Bench screen card: bundled version, sensor state, manual check / reinstall. */
export function SensorFirmwareCard() {
  const { resolvedTheme } = useKinetra();
  const { palette } = resolvedTheme;
  const { available, bundledVersion, state, checkNow } = useSensorUsb();
  const busy = state.phase !== "idle" && state.phase !== "done" && state.phase !== "up_to_date" && state.phase !== "error" && state.phase !== "absent";

  return (
    <KinetraCard>
      <View style={styles.row}>
        <MaterialCommunityIcons name="usb-port" size={20} color={palette.cobaltPrimary} />
        <Text style={[styles.title, { color: palette.textPrimary }]}>Firmware du capteur</Text>
        <Text style={[styles.badge, { color: palette.textSecondary }]}>APPLI : {bundledVersion}</Text>
      </View>
      {available ? (
        <>
          <Text style={[styles.note, { color: palette.textSecondary }]}>
            Branchez le capteur en USB-C : Kinetra vérifie sa version et le met à jour tout seul (ou le répare s'il est vide).
            {state.installed ? `\nDernière version lue : ${state.installed}` : ""}
          </Text>
          <ActionButton title="Vérifier le capteur branché" icon="usb-port" disabled={busy} onPress={() => checkNow()} />
          <ActionButton title={`Réinstaller ${bundledVersion}`} icon="restore" variant="secondary" disabled={busy} onPress={() => checkNow(true)} />
        </>
      ) : (
        <Text style={[styles.note, { color: palette.textSecondary }]}>
          Mise à jour USB disponible dans l'appli Kinetra installée sur Android (pas dans Expo Go ni le web).
        </Text>
      )}
    </KinetraCard>
  );
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", left: 12, right: 12 },
  banner: { shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  title: { flex: 1, fontSize: 15, fontWeight: "800" },
  badge: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  note: { fontSize: 12.5, lineHeight: 17 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4 },
});

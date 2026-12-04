/**
 * Sensor link at a glance (REQ-IMU-020, ticket 25): a discreet icon shown on every screen, like the
 * phone's network bars, and the pairing prompt offered at app start. Visual only (no TTS, ADR-0006).
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useSensorRegistry } from "../state/sensor-registry-store.tsx";
import { bleSupported } from "../services/ksw1-ble-client.ts";
import { ActionButton, KinetraCard } from "./kinetra-ui.tsx";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import type { SensorIconKind } from "../domain/sensor-pairing.ts";

const LABEL: Record<SensorIconKind, string> = {
  none: "Aucun capteur configuré",
  absent: "Capteur absent (endormi ou hors de portée)",
  asleep: "Capteur endormi",
  lost: "Capteur hors de portée",
  paused: "Capteur en pause",
  connecting: "Connexion au capteur…",
  connected: "Capteur connecté",
  weak: "Capteur connecté, signal faible",
  lowbat: "Capteur connecté, batterie faible",
  alert: "Problème sur un capteur",
};

// Two signal arcs at the top-right of the sensor disc (centre 14.2, 9.8), radii 4.8 and 8.6.
const arc = (r: number) => {
  const p = (a: number) => `${(14.2 + r * Math.cos(a)).toFixed(2)} ${(9.8 + r * Math.sin(a)).toFixed(2)}`;
  return `M${p(-1.4)}A${r} ${r} 0 0 1 ${p(-0.17)}`;
};
const ARC_IN = arc(4.8);
const ARC_OUT = arc(8.6);

/**
 * Version E: the sensor at the end of the grip (disc) + two reception arcs. One icon for all the
 * configured sensors (aggregated state). Tap: the Capteurs screen.
 */
export function SensorStatusIcon({ size = 22 }: { size?: number }) {
  const { palette, isDark } = useKinetra().resolvedTheme;
  const { icon } = useSensorRegistry();
  if (!bleSupported()) return null;
  const ok = isDark ? "#22C55E" : "#15803D";
  const mute = palette.textMuted;
  const line = palette.hairlineStrong;
  const halo = palette.headerBg;
  const k = icon.kind;
  const main = k === "alert" ? palette.crimsonAlert : k === "weak" ? palette.signalText : k === "connecting" ? palette.cobaltPrimary : k === "connected" || k === "lowbat" ? ok : mute;
  const filled = k === "connected" || k === "lowbat" || k === "weak" || k === "alert";
  const pale = k === "absent" || k === "paused" || k === "asleep" || k === "lost";
  const inner = pale ? line : main;
  const outer = pale || k === "weak" ? line : main;
  const dash = k === "connecting" ? "1.6 2.2" : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${LABEL[k]}. Ouvrir les capteurs`}
      hitSlop={8}
      onPress={() => router.push("/sensors")}
      style={({ pressed }) => [styles.icon, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={10} cy={14} r={6} fill={filled ? main : "none"} stroke={main} strokeWidth={1.8} />
        <Path d={ARC_IN} fill="none" stroke={inner} strokeWidth={1.9} strokeLinecap="round" strokeDasharray={dash} />
        <Path d={ARC_OUT} fill="none" stroke={outer} strokeWidth={1.9} strokeLinecap="round" strokeDasharray={dash} />
        {k === "paused" ? (
          <>
            <Rect x={7.5} y={10.8} width={1.8} height={6.4} rx={0.6} fill={mute} />
            <Rect x={10.7} y={10.8} width={1.8} height={6.4} rx={0.6} fill={mute} />
          </>
        ) : null}
        {k === "alert" ? (
          <>
            <Path d="M10 10.4v3.8" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
            <Circle cx={10} cy={16.6} r={1.15} fill="#fff" />
          </>
        ) : null}
        {k === "none" ? (
          <>
            <Line x1={4} y1={20} x2={20} y2={4} stroke={halo} strokeWidth={4.2} strokeLinecap="round" />
            <Line x1={4} y1={20} x2={20} y2={4} stroke={mute} strokeWidth={1.8} strokeLinecap="round" />
          </>
        ) : null}
        {k === "asleep" ? <Path d="M7.6 11.6h4.8l-4.8 4.8h4.8" fill="none" stroke={mute} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {k === "lost" ? (
          <>
            <Line x1={14} y1={1.6} x2={22.4} y2={10} stroke={halo} strokeWidth={4} strokeLinecap="round" />
            <Line x1={14} y1={1.6} x2={22.4} y2={10} stroke={mute} strokeWidth={1.7} strokeLinecap="round" />
          </>
        ) : null}
        {k === "lowbat" ? <Circle cx={4.6} cy={5} r={3.5} fill={palette.signalText} stroke={halo} strokeWidth={1.4} /> : null}
      </Svg>
    </Pressable>
  );
}

/** Start-up prompt when a free GeoTrick is around (Se connecter / Ignorer / Ne plus proposer). */
export function SensorPairingPrompt() {
  const { palette } = useKinetra().resolvedTheme;
  const insets = useSafeAreaInsets();
  const { candidate, candidateFreed, pairing, error, pairWith, ignoreOnce, ignoreForever, clearError } = useSensorRegistry();
  if (!candidate && !pairing && !error) return null;
  return (
    <View pointerEvents="box-none" style={[styles.overlay, { bottom: insets.bottom + 12 }]}>
      <KinetraCard accent={error ? "signal" : "cobalt"} style={[styles.banner, { backgroundColor: palette.appBg }]}>
        <View style={styles.row}>
          <MaterialCommunityIcons name={error ? "alert-circle" : "chip"} size={22} color={error ? palette.crimsonAlert : palette.cobaltPrimary} />
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {pairing ? "Association…" : error ? "Association impossible" : candidateFreed ? "Votre GeoTrick a été libéré" : "GeoTrick trouvé à proximité"}
          </Text>
        </View>
        {pairing ? (
          <Text style={[styles.note, { color: palette.textSecondary }]}>Acceptez « Associer » si Android le demande. Gardez le capteur près du téléphone.</Text>
        ) : error ? (
          <>
            <Text style={[styles.note, { color: palette.textSecondary }]}>{error}</Text>
            <ActionButton title="Fermer" variant="secondary" onPress={clearError} />
          </>
        ) : candidate ? (
          <>
            <Text style={[styles.note, { color: palette.textSecondary }]}>
              {candidateFreed
                ? `${candidate.name} n’est plus associé à ce téléphone (libéré par câble USB-C). L’associer à nouveau ?`
                : `${candidate.name} (${candidate.rssi} dBm) : l’associer à ce téléphone ? Kinetra s’y reconnectera ensuite toute seule, et il refusera les autres téléphones.`}
            </Text>
            <ActionButton title="Se connecter" icon="bluetooth-connect" onPress={() => void pairWith(candidate)} />
            <View style={styles.row}>
              <ActionButton title="Ignorer" variant="secondary" onPress={ignoreOnce} style={styles.flex} />
              <ActionButton title="Ne plus proposer" variant="secondary" onPress={ignoreForever} style={styles.flex} />
            </View>
          </>
        ) : null}
      </KinetraCard>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { paddingHorizontal: 6, paddingVertical: 4 },
  overlay: { position: "absolute", left: 12, right: 12 },
  banner: { shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  title: { flex: 1, fontSize: 15, fontWeight: "800" },
  note: { fontSize: 12.5, lineHeight: 17 },
});

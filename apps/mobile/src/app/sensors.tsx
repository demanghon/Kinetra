/**
 * « Capteurs » (REQ-IMU-020, ticket 25): the paired sensors, one per kind (GeoTrick today, radar
 * later). Sensor sheet: link, battery, firmware, health check, rename, disconnect, forget. Pairing
 * a new GeoTrick and re-enabling the start-up prompt. Visual only (no TTS, ADR-0006).
 */
import React, { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useTestCapture } from "../state/test-capture-store.tsx";
import { useSensorRegistry } from "../state/sensor-registry-store.tsx";
import { useSensorUsb } from "../state/sensor-usb-store.tsx";
import { bleSupported } from "../services/ksw1-ble-client.ts";
import { ActionButton, KinetraCard } from "../components/kinetra-ui.tsx";
import { SensorHealthPanel, useSensorHealth, useSensorStatus } from "../components/bench-sensor-card.tsx";
import { SensorStatusIcon } from "../components/sensor-status.tsx";
import { compareFirmwareVersions } from "../domain/usb-dfu.ts";
import { displayName, type SeenSensor } from "../domain/sensor-pairing.ts";

const OK_GREEN = "#15803D";

export default function SensorsScreen() {
  const { palette } = useKinetra().resolvedTheme;
  const reg = useSensorRegistry();
  const txt = { color: palette.textPrimary };
  const sub = { color: palette.textSecondary };

  if (!bleSupported()) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: palette.appBg }} contentContainerStyle={styles.body}>
        <KinetraCard>
          <Text style={[styles.note, sub]}>Les capteurs Bluetooth sont disponibles dans l’appli Kinetra sur Android.</Text>
        </KinetraCard>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: palette.appBg }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {reg.geotrick ? <GeoTrickSheet /> : <PairGeoTrick />}

      <KinetraCard>
        <View style={styles.row}>
          <MaterialCommunityIcons name="radar" size={20} color={palette.textMuted} />
          <Text style={[styles.title, { color: palette.textMuted }]}>Radar Doppler</Text>
          <Text style={[styles.badge, { color: palette.textMuted }]}>BIENTÔT</Text>
        </View>
      </KinetraCard>

      <KinetraCard>
        <View style={styles.row}>
          <Text style={[styles.strong, txt, styles.flex]}>Proposer l’association à l’ouverture</Text>
          <Switch value={reg.registry.prompt === "ask"} onValueChange={reg.setPromptEnabled} />
        </View>
        <Text style={[styles.note, sub]}>
          Quand un GeoTrick libre est à proximité à l’ouverture de Kinetra, l’appli propose de l’associer. Désactivé par « Ne plus proposer ».
        </Text>
      </KinetraCard>
    </ScrollView>
  );
}

function PairGeoTrick() {
  const { palette } = useKinetra().resolvedTheme;
  const reg = useSensorRegistry();
  const [found, setFound] = useState<SeenSensor[] | null>(null);
  const [searching, setSearching] = useState(false);
  const search = async () => {
    setSearching(true);
    try {
      setFound(await reg.searchNearby());
    } finally {
      setSearching(false);
    }
  };
  return (
    <KinetraCard accent="signal">
      <View style={styles.row}>
        <MaterialCommunityIcons name="chip" size={20} color={palette.textMuted} />
        <Text style={[styles.title, { color: palette.textPrimary }]}>GeoTrick</Text>
        <Text style={[styles.badge, { color: palette.signalText }]}>NON ASSOCIÉ</Text>
      </View>
      <Text style={[styles.note, { color: palette.textSecondary }]}>
        Allumez ou bougez le capteur, puis recherchez-le. Une fois associé, Kinetra s’y reconnecte toute seule et il refuse les autres téléphones.
      </Text>
      <ActionButton title={searching ? "Recherche…" : "Rechercher un GeoTrick"} icon="bluetooth-connect" disabled={searching || reg.pairing} onPress={() => void search()} />
      {found && found.length === 0 ? <Text style={[styles.note, { color: palette.signalText }]}>Aucun GeoTrick trouvé. Bougez-le pour le réveiller et réessayez.</Text> : null}
      {(found ?? []).map((d) => (
        <Pressable
          key={d.id}
          accessibilityRole="button"
          disabled={reg.pairing || d.paired === true}
          onPress={() => void reg.pairWith(d)}
          style={[styles.device, { borderColor: palette.hairline, opacity: d.paired ? 0.55 : 1 }]}
        >
          <MaterialCommunityIcons name="chip" size={18} color={d.paired ? palette.textMuted : palette.cobaltPrimary} />
          <View style={styles.flex}>
            <Text style={[styles.strong, { color: palette.textPrimary }]}>{d.name}</Text>
            <Text style={[styles.note, { color: palette.textSecondary }]}>
              {d.paired ? "Associé à un autre téléphone : branchez-le en USB-C à celui-ci pour le libérer" : `${d.rssi} dBm · toucher pour associer`}
            </Text>
          </View>
        </Pressable>
      ))}
    </KinetraCard>
  );
}

function GeoTrickSheet() {
  const { palette } = useKinetra().resolvedTheme;
  const reg = useSensorRegistry();
  const tc = useTestCapture();
  const usb = useSensorUsb();
  const { batteryMv, pct, usbPowered, noBattery } = useSensorStatus();
  const sensor = reg.geotrick!;
  const ble = tc.ble;
  const health = useSensorHealth(reg.connected, tc);
  const [name, setName] = useState(sensor.customName ?? "");
  useEffect(() => setName(sensor.customName ?? ""), [sensor.customName]);
  const [forgetting, setForgetting] = useState(false);

  const stateLabel = {
    connected: "CONNECTÉ",
    weak: "SIGNAL FAIBLE",
    lowbat: "BATTERIE FAIBLE",
    alert: "PROBLÈME",
    connecting: "CONNEXION…",
    paused: "EN PAUSE",
    asleep: "ENDORMI",
    lost: "HORS DE PORTÉE",
    absent: "ENDORMI OU HORS DE PORTÉE",
    none: "",
  }[reg.icon.kind];
  const firmware = (reg.connected ? ble?.firmware : null) ?? sensor.firmware ?? null;
  const outdated = firmware != null && compareFirmwareVersions(firmware, usb.bundledVersion) < 0;

  const confirmForget = () =>
    Alert.alert(
      "Oublier ce capteur ?",
      reg.connected
        ? "Kinetra récupère d’abord les coups encore stockés, puis efface l’association et la mémoire du capteur. Il pourra être associé à un autre téléphone."
        : "Le capteur n’est pas connecté : seul ce téléphone l’oubliera. Pour le libérer complètement, branchez-le ensuite en USB-C au téléphone qui doit l’utiliser.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Oublier",
          style: "destructive",
          onPress: () => {
            setForgetting(true);
            void reg.forget().finally(() => setForgetting(false));
          },
        },
      ],
    );

  return (
    <KinetraCard accent={reg.connected ? undefined : "signal"}>
      <View style={styles.row}>
        <SensorStatusIcon />
        <Text style={[styles.title, { color: palette.textPrimary }]}>{displayName(sensor)}</Text>
        <Text style={[styles.badge, { color: reg.connected ? OK_GREEN : palette.signalText }]}>● {stateLabel}</Text>
      </View>
      <Text style={[styles.note, { color: palette.textSecondary }]}>
        {sensor.name} · {sensor.id}
        {reg.connected && ble?.rssi != null ? ` · ${ble.rssi} dBm` : ""}
      </Text>

      {reg.connected ? (
        <Text style={[styles.note, { color: palette.textPrimary }]}>
          {noBattery
            ? "Alimenté par USB · batterie non mesurée (LiPo pas encore soudée)"
            : `Batterie ${pct != null ? `${pct} %` : "—"}${batteryMv != null ? ` · ${(batteryMv / 1000).toFixed(2)} V` : ""}${usbPowered ? " · en charge" : ""}`}
        </Text>
      ) : (
        <Text style={[styles.note, { color: palette.textSecondary }]}>
          {reg.paused
            ? "Reconnexion automatique en pause jusqu’à la prochaine ouverture de Kinetra."
            : "Kinetra se connecte toute seule dès que le capteur est réveillé (bougez-le, clipsez-le ou branchez-le)."}
        </Text>
      )}

      <Text style={[styles.note, { color: outdated ? palette.signalText : palette.textSecondary }]}>
        Firmware : {firmware ?? "inconnu"} · appli {usb.bundledVersion}
        {outdated ? " — mise à jour disponible : branchez le capteur en USB-C" : ""}
      </Text>

      {reg.problems.map((p) => (
        <Text key={p} style={[styles.note, { color: palette.crimsonAlert, fontWeight: "700" }]}>
          ● {p}
        </Text>
      ))}
      {reg.connected && health ? <SensorHealthPanel health={health} /> : null}

      <View style={styles.row}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Nom (ex. GeoTrick de Julien)"
          placeholderTextColor={palette.textMuted}
          style={[styles.input, styles.flex, { backgroundColor: palette.panelElevated, borderColor: palette.hairline, color: palette.textPrimary }]}
          onSubmitEditing={() => reg.rename(name)}
          returnKeyType="done"
        />
        <ActionButton title="Renommer" variant="secondary" disabled={name === (sensor.customName ?? "")} onPress={() => reg.rename(name)} />
      </View>

      {reg.connected ? (
        <ActionButton title="Se déconnecter" icon="bluetooth-off" variant="secondary" onPress={() => void reg.disconnect()} />
      ) : reg.paused ? (
        <ActionButton title="Se connecter" icon="bluetooth-connect" onPress={reg.connectNow} />
      ) : null}
      <ActionButton title={forgetting ? "Récupération des coups…" : "Oublier ce capteur"} icon="link-variant-off" variant="danger" disabled={forgetting} onPress={confirmForget} />
    </KinetraCard>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 14, paddingBottom: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  title: { flex: 1, fontSize: 15, fontWeight: "800" },
  badge: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  strong: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 12.5, lineHeight: 17 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  device: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
});

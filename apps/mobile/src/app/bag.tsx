import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { KINETRA_BAG_14_CLUBS } from "../data/telemetryPresets.ts";
import { useKinetra } from "../state/kinetra-store.tsx";
import { ActionButton, KinetraCard, SegmentedBar } from "../components/kinetra-ui.tsx";
import { KinetraScreenBackdrop } from "../components/screen-backdrop.tsx";

export default function BagAndSensorsScreen() {
  const {
    resolvedTheme,
    themeMode,
    setThemeMode,
    activeClubSlot,
    setActiveClubSlot,
    ballType,
    setBallType,
    devices,
    toggleDevice,
    cameraPlacement,
    setCameraPlacement,
    companionUrl,
    setCompanionUrl,
  } = useKinetra();
  const { palette, spacing, radius } = resolvedTheme;

  return (
    <View style={{ flex: 1, backgroundColor: palette.appBg }}>
      <KinetraScreenBackdrop variant="inner" />
      <ScrollView
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 40 }}
      >
      {/* 1. Active Club Grid (14 Auto-ID Slots) */}
      <KinetraCard>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          Mon sac (14 emplacements Auto-ID)
        </Text>
        <View style={styles.clubGrid}>
          {KINETRA_BAG_14_CLUBS.map((club) => {
            const selected = club.slotId === activeClubSlot;
            return (
              <Pressable
                key={club.slotId}
                onPress={() => setActiveClubSlot(club.slotId)}
                style={[
                  styles.clubPill,
                  {
                    backgroundColor: selected ? palette.cobaltPrimary : palette.panelElevated,
                    borderColor: selected ? palette.cobaltPrimary : palette.hairline,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.clubCode,
                    { color: selected ? palette.onAccent : palette.textPrimary },
                  ]}
                >
                  {club.code}
                </Text>
                <Text
                  style={[
                    styles.clubLoft,
                    { color: selected ? "rgba(255,255,255,0.85)" : palette.textSecondary },
                  ]}
                >
                  {club.loftDeg}°
                </Text>
              </Pressable>
            );
          })}
        </View>
      </KinetraCard>

      {/* 2. Sensors Tier (Progressive Measurement) */}
      <KinetraCard>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          Capteurs actifs (mesure progressive)
        </Text>
        <View style={styles.sensorRow}>
          {(
            [
              {
                key: "camera",
                label: "Caméra",
                sub: cameraPlacement === "none" ? "Désactivée" : "Active",
                icon: "camera-outline",
                isActive: cameraPlacement !== "none",
              },
              {
                key: "imu",
                label: "Capteur Club",
                sub: devices.imu ? "Connecté · 84%" : "Désactivé",
                icon: "bluetooth-connect",
                isActive: devices.imu,
              },
              {
                key: "radar",
                label: "Radar",
                sub: devices.radar ? "Connecté" : "Optionnel",
                icon: "radar",
                isActive: devices.radar,
              },
            ] as const
          ).map((dev) => {
            const active = dev.isActive;
            return (
              <Pressable
                key={dev.key}
                onPress={() => toggleDevice(dev.key)}
                style={[
                  styles.sensorCard,
                  {
                    backgroundColor: active ? palette.cobaltSurface : palette.panelElevated,
                    borderColor: active ? palette.cobaltPrimary : palette.hairline,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={dev.icon}
                  size={22}
                  color={active ? palette.cobaltPrimary : palette.textMuted}
                />
                <Text style={[styles.sensorName, { color: palette.textPrimary }]}>{dev.label}</Text>
                <Text
                  style={[
                    styles.sensorSub,
                    { color: active ? palette.cobaltPrimary : palette.textSecondary },
                  ]}
                >
                  {dev.sub}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </KinetraCard>

      {/* 3. Camera Placement, Ball Type & Theme */}
      <KinetraCard>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          Caméra &amp; Balle de practice
        </Text>
        <SegmentedBar
          value={cameraPlacement}
          onChange={setCameraPlacement}
          options={[
            { value: "rear", label: "Arrière 120" },
            { value: "front", label: "Miroir 60" },
            { value: "none", label: "Sans caméra" },
          ]}
        />
        <SegmentedBar
          value={ballType}
          onChange={setBallType}
          options={[
            { value: "range_ball", label: "Balle Practice (+8%)" },
            { value: "tour_ball", label: "Balle Parcours" },
          ]}
        />
        <SegmentedBar
          value={themeMode}
          onChange={setThemeMode}
          options={[
            { value: "light", label: "Plein soleil" },
            { value: "dark", label: "Titane sombre" },
            { value: "system", label: "Système" },
          ]}
        />
      </KinetraCard>

      <ActionButton
        title={cameraPlacement === "none" ? "Lancer la séance (IMU)" : "Lancer le calibrage AR"}
        icon="camera-iris"
        variant="signal"
        onPress={() => router.push(cameraPlacement === "none" ? "/session" : "/calibrate")}
      />

      {/* 4. Local Tailscale Companion Bridge (Optional for streaming desktop swing videos) */}
      <KinetraCard>
        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
          Serveur compagnon Tailscale (optionnel)
        </Text>
        <Text style={[styles.subText, { color: palette.textSecondary }]}>
          Utilisé uniquement dans le Studio Vidéo pour streamer tes vidéos de test locales sans les
          copier sur le cloud.
        </Text>
        <TextInput
          value={companionUrl}
          onChangeText={setCompanionUrl}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.urlInput,
            {
              backgroundColor: palette.panelElevated,
              borderColor: palette.hairline,
              color: palette.textPrimary,
              borderRadius: radius.md,
            },
          ]}
        />
      </KinetraCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 14.5, fontWeight: "800" },
  subText: { fontSize: 12, lineHeight: 17 },
  clubGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  clubPill: {
    width: "22.6%",
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
  },
  clubCode: { fontSize: 14, fontWeight: "800" },
  clubLoft: { fontSize: 10.5, fontWeight: "600", marginTop: 2 },
  sensorRow: { flexDirection: "row", gap: 8 },
  sensorCard: { flex: 1, paddingVertical: 12, paddingHorizontal: 6, alignItems: "center", borderWidth: 1, gap: 4 },
  sensorName: { fontSize: 12, fontWeight: "800", textAlign: "center" },
  sensorSub: { fontSize: 10.5, fontWeight: "700" },
  urlInput: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 12.5 },
});

import React from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { KINETRA_BAG_14_CLUBS } from "../data/telemetryPresets.ts";
import { useKinetra } from "../state/kinetra-store.tsx";
import { ActionButton, KinetraCard } from "../components/kinetra-ui.tsx";

export default function HomeScreen() {
  const {
    resolvedTheme,
    themeMode,
    setThemeMode,
    activeClubSlot,
    cameraPlacement,
    devices,
    shots,
    drySwings,
    coachEngineMode,
    importingVideo,
    importStatusText,
    importVideoFromGallery,
  } = useKinetra();

  async function handleImportVideo() {
    const created = await importVideoFromGallery();
    if (created) {
      router.push({ pathname: "/shot/[id]", params: { id: created.id } });
    }
  }
  const { palette, spacing, radius, isDark } = resolvedTheme;
  const activeClub =
    KINETRA_BAG_14_CLUBS.find((c) => c.slotId === activeClubSlot) ?? KINETRA_BAG_14_CLUBS[6];

  const tierLabel = devices.radar
    ? "Caméra + Capteur Club + Radar"
    : devices.imu
      ? "Caméra + Capteur Club (IMU)"
      : "Smartphone seul (100 % hors-ligne)";

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.appBg }]}>
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: palette.panelSurface,
            borderBottomColor: palette.hairline,
            paddingHorizontal: spacing.lg,
          },
        ]}
      >
        <View style={styles.brandRow}>
          <View style={[styles.logoDot, { backgroundColor: palette.cobaltPrimary }]} />
          <Text style={[styles.brand, { color: palette.textPrimary }]}>Kinetra</Text>
          <View
            style={[
              styles.deviceBadge,
              { backgroundColor: palette.cobaltSurface, borderRadius: radius.full },
            ]}
          >
            <Text style={[styles.deviceBadgeText, { color: palette.cobaltPrimary }]}>
              Android Native
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Basculer le thème clair ou sombre"
          onPress={() => setThemeMode(isDark ? "light" : "dark")}
          style={({ pressed }) => [
            styles.iconBtn,
            {
              backgroundColor: palette.panelElevated,
              borderColor: palette.hairline,
              borderRadius: radius.full,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={isDark ? "white-balance-sunny" : "weather-night"}
            size={19}
            color={palette.textPrimary}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Primary Action Hero */}
        <KinetraCard accent="cobalt">
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.eyebrow, { color: palette.cobaltPrimary }]}>
                SÉANCE PRACTICE · 100 % ON-DEVICE
              </Text>
              <Text style={[styles.heroTitle, { color: palette.textPrimary }]}>
                Prêt à frapper
              </Text>
              <Text style={[styles.subText, { color: palette.textSecondary }]}>
                {activeClub.name} ·{" "}
                {cameraPlacement === "rear"
                  ? "Caméra Arrière 120 FPS"
                  : cameraPlacement === "front"
                    ? "Miroir 60 FPS"
                    : "IMU seul"}
              </Text>
            </View>
            <MaterialCommunityIcons name="golf" size={34} color={palette.cobaltPrimary} />
          </View>

          <ActionButton
            title={
              cameraPlacement === "none"
                ? "Lancer la séance (IMU)"
                : "Calibrer la caméra & démarrer"
            }
            icon="camera-iris"
            variant="signal"
            onPress={() =>
              router.push(cameraPlacement === "none" ? "/session" : "/calibrate")
            }
          />

          <ActionButton
            title={`Reprendre la séance (${shots.length} coups)`}
            icon="play-circle-outline"
            variant="secondary"
            onPress={() => router.push("/session")}
          />

          <ActionButton
            title={importingVideo ? importStatusText || "Analyse en cours…" : "Importer une vidéo (Galerie)"}
            icon="video-plus-outline"
            variant="primary"
            disabled={importingVideo}
            onPress={handleImportVideo}
          />
          {importingVideo ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <ActivityIndicator size="small" color={palette.cobaltPrimary} />
              <Text style={[styles.cardSub, { color: palette.cobaltPrimary }]}>
                {importStatusText || "Extraction MediaPipe Pose Full…"}
              </Text>
            </View>
          ) : null}
        </KinetraCard>

        {/* Quick Access Grid */}
        <View style={styles.gridRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/history")}
            style={({ pressed }) => [
              styles.quickCard,
              {
                backgroundColor: palette.panelSurface,
                borderColor: palette.hairline,
                borderRadius: radius.lg,
                padding: spacing.lg,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="format-list-bulleted-square"
              size={24}
              color={palette.cobaltPrimary}
            />
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>Historique</Text>
            <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
              {shots.length} coups · {drySwings.length} essais
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/analysis")}
            style={({ pressed }) => [
              styles.quickCard,
              {
                backgroundColor: palette.panelSurface,
                borderColor: palette.hairline,
                borderRadius: radius.lg,
                padding: spacing.lg,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="chart-timeline-variant-shimmer"
              size={24}
              color={palette.signalAccent}
            />
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>Bilan Coach</Text>
            <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
              Moteur {coachEngineMode === "v2" ? "V1 + V2 Local" : "V1 Causal"}
            </Text>
          </Pressable>
        </View>

        {/* Bag & Sensors Row */}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/bag")}
          style={({ pressed }) => [
            styles.listRow,
            {
              backgroundColor: palette.panelSurface,
              borderColor: palette.hairline,
              borderRadius: radius.lg,
              padding: spacing.lg,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.rowIconBox,
              { backgroundColor: palette.cobaltSurface, borderRadius: radius.md },
            ]}
          >
            <MaterialCommunityIcons name="bag-personal-outline" size={22} color={palette.cobaltPrimary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              Sac 14 clubs &amp; Capteurs
            </Text>
            <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
              {activeClub.code} actif · {tierLabel}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={palette.textMuted} />
        </Pressable>

        {/* Latest Shot Shortcut */}
        {shots[0] ? (
          <KinetraCard>
            <View style={styles.rowBetween}>
              <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>
                DERNIER COUP ANALYSÉ
              </Text>
              <Text style={[styles.cardSub, { color: palette.cobaltPrimary }]}>
                {shots[0].cameraAngle === "face_on" ? "Face-On" : "DTL"}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.latestTitle, { color: palette.textPrimary }]}>
                  {shots[0].clubName}
                </Text>
                <Text style={[styles.cardSub, { color: palette.textSecondary }]}>
                  Portée {Math.round(shots[0].tourNormalizedCarryM)} m · Tempo{" "}
                  {shots[0].tempoRatio.toFixed(1)}:1 · Smash {shots[0].smashFactor.toFixed(2)}
                </Text>
              </View>
            </View>
            <View style={styles.gridRow}>
              <ActionButton
                title="Fiche Coup"
                icon="clipboard-pulse-outline"
                variant="primary"
                style={{ flex: 1 }}
                onPress={() =>
                  router.push({ pathname: "/shot/[id]", params: { id: shots[0].id } })
                }
              />
              <ActionButton
                title="Studio 2D"
                icon="video-outline"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() =>
                  router.push({ pathname: "/studio/[id]", params: { id: shots[0].id } })
                }
              />
            </View>
          </KinetraCard>
        ) : null}

        <Text style={[styles.footerNote, { color: palette.textMuted }]}>
          Zéro TTS (visuel &amp; haptique uniquement) · Thème {themeMode === "dark" ? "Titane" : "Plein soleil"}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  logoDot: { width: 10, height: 10, borderRadius: 5 },
  brand: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  deviceBadge: { paddingHorizontal: 8, paddingVertical: 3 },
  deviceBadgeText: { fontSize: 10.5, fontWeight: "700" },
  iconBtn: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
  heroTitle: { fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subText: { fontSize: 13, fontWeight: "500" },
  gridRow: { flexDirection: "row", gap: 12 },
  quickCard: { flex: 1, borderWidth: 1, gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: "700" },
  cardSub: { fontSize: 12, fontWeight: "500" },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1 },
  rowIconBox: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  latestTitle: { fontSize: 16, fontWeight: "800" },
  footerNote: { fontSize: 11.5, textAlign: "center", marginTop: 4 },
});

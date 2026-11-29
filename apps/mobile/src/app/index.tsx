import React, { useMemo } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { runRealSessionCoachV1 } from "../domain/coach-adapter.ts";
import { useKinetra } from "../state/kinetra-store.tsx";

export default function HomeScreen() {
  const {
    resolvedTheme,
    setThemeMode,
    cameraPlacement,
    devices,
    shots,
    drySwings,
    importingVideo,
    importStatusText,
    importVideoFromGallery,
  } = useKinetra();

  const { palette, spacing, isDark } = resolvedTheme;

  const sessionReport = useMemo(
    () => runRealSessionCoachV1("active-session", shots, drySwings, devices),
    [shots, drySwings, devices]
  );

  const currentPriorityLabel = sessionReport.primary_focus
    ? `${sessionReport.primary_focus.title_fr}`
    : "Maintien bassin P6–P7 · Drill de la chaise";

  async function handleImportVideo() {
    const created = await importVideoFromGallery();
    if (created) {
      router.push({ pathname: "/shot/[id]", params: { id: created.id } });
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.appBg }]}>
      {/* Minimal Top Bar matching Prototype */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: palette.appBg,
            paddingHorizontal: spacing.lg,
          },
        ]}
      >
        <Text style={[styles.brand, { color: palette.textPrimary }]}>Kinetra</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Changer de thème"
          onPress={() => setThemeMode(isDark ? "light" : "dark")}
          style={({ pressed }) => [
            styles.themeBtn,
            {
              backgroundColor: palette.panelSurface,
              borderColor: palette.hairline,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={isDark ? "white-balance-sunny" : "weather-night"}
            size={18}
            color={palette.textPrimary}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: 6,
          paddingBottom: 32,
          gap: 14,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Exact Prototype Editorial Heading */}
        <Text style={[styles.homeHeading, { color: palette.textPrimary }]}>
          {"Que voulez-vous\nfaire aujourd'hui ?"}
        </Text>

        {/* Exact 2x2 Hub Tiles Grid */}
        <View style={styles.tilesGrid}>
          {/* Tuile 1 : Practice -> Calibrage AR Direct */}
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push(cameraPlacement === "none" ? "/session" : "/calibrate")
            }
            style={({ pressed }) => [
              styles.hubTile,
              {
                backgroundColor: palette.cobaltPrimary,
                borderColor: palette.cobaltPrimary,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <View style={styles.tileTop}>
              <View style={styles.heroPlayBox}>
                <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
              </View>
              <View style={styles.heroTag}>
                <Text style={styles.heroTagText}>AR DIRECT</Text>
              </View>
            </View>
            <View>
              <Text style={[styles.tileTitle, { color: "#FFFFFF" }]}>Practice</Text>
              <Text style={[styles.tileSub, { color: "rgba(255,255,255,0.86)" }]}>
                Calibrage &amp; frappes
              </Text>
            </View>
          </Pressable>

          {/* Tuile 2 : Mon sac */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/bag")}
            style={({ pressed }) => [
              styles.hubTile,
              {
                backgroundColor: palette.panelSurface,
                borderColor: palette.hairline,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <View style={styles.tileTop}>
              <View style={[styles.tileIconBox, { backgroundColor: palette.panelElevated }]}>
                <MaterialCommunityIcons
                  name="golf"
                  size={20}
                  color={isDark ? palette.iceVector : palette.cobaltPrimary}
                />
              </View>
            </View>
            <View>
              <Text style={[styles.tileTitle, { color: palette.textPrimary }]}>Mon sac</Text>
              <Text style={[styles.tileSub, { color: palette.textSecondary }]}>
                Clubs &amp; capteurs
              </Text>
            </View>
          </Pressable>

          {/* Tuile 3 : Parcours GPS */}
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              Alert.alert(
                "Parcours GPS · Bientôt",
                "Le suivi parcours 18 trous et Strokes Gained hors-ligne arrive dans la prochaine étape."
              )
            }
            style={({ pressed }) => [
              styles.hubTile,
              {
                backgroundColor: palette.panelSurface,
                borderColor: palette.hairline,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <View style={styles.tileTop}>
              <View style={[styles.tileIconBox, { backgroundColor: palette.panelElevated }]}>
                <MaterialCommunityIcons
                  name="flag-outline"
                  size={20}
                  color={isDark ? palette.iceVector : palette.cobaltPrimary}
                />
              </View>
              <View style={[styles.tileTag, { backgroundColor: palette.panelElevated }]}>
                <Text style={[styles.tileTagText, { color: palette.textSecondary }]}>Bientôt</Text>
              </View>
            </View>
            <View>
              <Text style={[styles.tileTitle, { color: palette.textPrimary }]}>Parcours GPS</Text>
              <Text style={[styles.tileSub, { color: palette.textSecondary }]}>
                Strokes Gained
              </Text>
            </View>
          </Pressable>

          {/* Tuile 4 : Carnet / Historique */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/history")}
            style={({ pressed }) => [
              styles.hubTile,
              {
                backgroundColor: palette.panelSurface,
                borderColor: palette.hairline,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <View style={styles.tileTop}>
              <View style={[styles.tileIconBox, { backgroundColor: palette.panelElevated }]}>
                <MaterialCommunityIcons
                  name="book-open-page-variant-outline"
                  size={20}
                  color={isDark ? palette.iceVector : palette.cobaltPrimary}
                />
              </View>
              <View style={[styles.tileTag, { backgroundColor: palette.signalSurface }]}>
                <Text style={[styles.tileTagText, { color: palette.signalText }]}>
                  {shots.length} coups
                </Text>
              </View>
            </View>
            <View>
              <Text style={[styles.tileTitle, { color: palette.textPrimary }]}>Carnet</Text>
              <Text style={[styles.tileSub, { color: palette.textSecondary }]}>
                Notes &amp; historique
              </Text>
            </View>
          </Pressable>
        </View>

        {/* Priorité actuelle (exact prototype banner with 4px Signal Orange accent bar) */}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/analysis")}
          style={({ pressed }) => [
            styles.focusBanner,
            {
              backgroundColor: palette.panelSurface,
              borderColor: palette.hairline,
              borderLeftWidth: 4,
              borderLeftColor: palette.signalAccent,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.focusEyebrow, { color: palette.signalText }]}>
              PRIORITÉ ACTUELLE
            </Text>
            <Text style={[styles.focusTitle, { color: palette.textPrimary }]} numberOfLines={2}>
              {currentPriorityLabel}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={palette.textMuted} />
        </Pressable>

        {/* Compact Import Real Video Banner (matching subtle card styling) */}
        <Pressable
          accessibilityRole="button"
          disabled={importingVideo}
          onPress={handleImportVideo}
          style={({ pressed }) => [
            styles.focusBanner,
            {
              backgroundColor: palette.panelSurface,
              borderColor: palette.hairline,
              opacity: importingVideo ? 0.7 : pressed ? 0.78 : 1,
            },
          ]}
        >
          <View style={[styles.tileIconBox, { backgroundColor: palette.cobaltSurface }]}>
            {importingVideo ? (
              <ActivityIndicator size="small" color={palette.cobaltPrimary} />
            ) : (
              <MaterialCommunityIcons
                name="video-plus-outline"
                size={20}
                color={palette.cobaltPrimary}
              />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.focusEyebrow, { color: palette.cobaltPrimary }]}>
              TEST EN CONDITIONS RÉELLES
            </Text>
            <Text style={[styles.focusTitle, { color: palette.textPrimary }]}>
              {importingVideo
                ? importStatusText || "Analyse MediaPipe Pose en cours…"
                : "Importer une vidéo de ma galerie"}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={palette.cobaltPrimary} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: {
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  themeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  homeHeading: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.7,
    lineHeight: 33,
    paddingTop: 2,
  },
  tilesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
    marginTop: 4,
  },
  hubTile: {
    width: "48.2%",
    minHeight: 160,
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 17,
    paddingHorizontal: 16,
    justifyContent: "space-between",
  },
  tileTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heroPlayBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#FF5A1F",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTag: {
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  heroTagText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  tileIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tileTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tileTagText: {
    fontSize: 10,
    fontWeight: "700",
  },
  tileTitle: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  tileSub: {
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
    fontWeight: "500",
  },
  focusBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  focusEyebrow: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  focusTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    marginTop: 3,
  },
});

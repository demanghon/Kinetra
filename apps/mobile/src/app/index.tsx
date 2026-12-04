import React, { useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { SensorStatusIcon } from "../components/sensor-status.tsx";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { runRealSessionCoachV1 } from "../domain/coach-adapter.ts";
import { useKinetra } from "../state/kinetra-store.tsx";
import { KinetraLogo } from "../components/kinetra-logo.tsx";
import {
  KINETRA_VISUALS,
  KinetraScreenBackdrop,
  PhotoTileScrim,
} from "../components/screen-backdrop.tsx";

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
    <View style={[styles.root, { backgroundColor: palette.homeBg }]}>
      {/* P3: Horizon Matinal Brumeux (Light / Dark) */}
      <KinetraScreenBackdrop variant="home" />

      <SafeAreaView style={styles.safe}>
        {/* Minimal Transparent Top Bar over Misty Sky */}
        <View
          style={[
            styles.topBar,
            {
              paddingHorizontal: spacing.lg,
            },
          ]}
        >
          <KinetraLogo height={30} tone={isDark ? "dark" : "light"} />
          <View style={{ flex: 1 }} />
          <SensorStatusIcon />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Changer de thème"
            onPress={() => setThemeMode(isDark ? "light" : "dark")}
            style={({ pressed }) => [
              styles.themeBtn,
              {
                backgroundColor: isDark ? "rgba(15,20,30,0.68)" : "rgba(255,255,255,0.84)",
                borderColor: isDark ? "rgba(255,255,255,0.16)" : "rgba(15,23,42,0.09)",
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <MaterialCommunityIcons
              name={isDark ? "white-balance-sunny" : "weather-night"}
              size={18}
              color={isDark ? "#FBBF24" : palette.textPrimary}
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
          {/* Editorial Heading */}
          <Text style={[styles.homeHeading, { color: palette.textPrimary }]}>
            {"Que voulez-vous\nfaire aujourd'hui ?"}
          </Text>

          {/* 2x2 Version 2 (Éditorial Photo) Hub Tiles Grid */}
          <View style={styles.tilesGrid}>
            {/* Tuile 1 : Practice -> Calibrage AR Direct */}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push(cameraPlacement === "none" ? "/session" : "/calibrate")
              }
              style={({ pressed }) => [
                styles.hubTile,
                styles.heroTileBorder,
                {
                  borderColor: isDark ? "rgba(96,165,250,0.68)" : "rgba(37,99,235,0.68)",
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <Image
                source={KINETRA_VISUALS.tilePractice}
                resizeMode="cover"
                style={styles.tilePhoto}
              />
              <PhotoTileScrim variant="practice" />
              <View style={styles.tileInner}>
                <View style={styles.tileTop}>
                  <View style={styles.heroPlayBox}>
                    <MaterialCommunityIcons name="play" size={18} color="#FFFFFF" />
                  </View>
                  <View style={styles.heroTag}>
                    <Text style={styles.heroTagText}>AR DIRECT</Text>
                  </View>
                </View>
                <View>
                  <Text style={styles.tileTitle}>Practice</Text>
                  <Text style={styles.tileSub}>Calibrage &amp; frappes</Text>
                </View>
              </View>
            </Pressable>

            {/* Tuile 2 : Mon sac */}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/bag")}
              style={({ pressed }) => [
                styles.hubTile,
                {
                  borderColor: isDark ? "rgba(255,255,255,0.15)" : "rgba(15,23,42,0.10)",
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <Image
                source={KINETRA_VISUALS.tileBag}
                resizeMode="cover"
                style={styles.tilePhoto}
              />
              <PhotoTileScrim />
              <View style={styles.tileInner}>
                <View style={styles.tileTop}>
                  <View style={styles.photoIconBox}>
                    <MaterialCommunityIcons name="golf" size={20} color="#FFFFFF" />
                  </View>
                </View>
                <View>
                  <Text style={styles.tileTitle}>Mon sac</Text>
                  <Text style={styles.tileSub}>Clubs &amp; profil</Text>
                </View>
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
                  borderColor: isDark ? "rgba(255,255,255,0.15)" : "rgba(15,23,42,0.10)",
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <Image
                source={KINETRA_VISUALS.tileCourse}
                resizeMode="cover"
                style={styles.tilePhoto}
              />
              <PhotoTileScrim />
              <View style={styles.tileInner}>
                <View style={styles.tileTop}>
                  <View style={styles.photoIconBox}>
                    <MaterialCommunityIcons name="flag-outline" size={20} color="#FFFFFF" />
                  </View>
                  <View style={styles.photoMutedTag}>
                    <Text style={styles.photoMutedTagText}>Bientôt</Text>
                  </View>
                </View>
                <View>
                  <Text style={styles.tileTitle}>Parcours GPS</Text>
                  <Text style={styles.tileSub}>Strokes Gained</Text>
                </View>
              </View>
            </Pressable>

            {/* Tuile 4 : Carnet / Historique */}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/history")}
              style={({ pressed }) => [
                styles.hubTile,
                {
                  borderColor: isDark ? "rgba(255,255,255,0.15)" : "rgba(15,23,42,0.10)",
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <Image
                source={KINETRA_VISUALS.tileJournal}
                resizeMode="cover"
                style={styles.tilePhoto}
              />
              <PhotoTileScrim />
              <View style={styles.tileInner}>
                <View style={styles.tileTop}>
                  <View style={styles.photoIconBox}>
                    <MaterialCommunityIcons
                      name="book-open-page-variant-outline"
                      size={20}
                      color="#FFFFFF"
                    />
                  </View>
                  <View style={styles.photoSignalTag}>
                    <Text style={styles.photoSignalTagText}>{shots.length} coups</Text>
                  </View>
                </View>
                <View>
                  <Text style={styles.tileTitle}>Carnet</Text>
                  <Text style={styles.tileSub}>Notes &amp; historique</Text>
                </View>
              </View>
            </Pressable>
          </View>

          {/* Tuile 5 (pleine largeur) : Banc d'essai (ADR-0011) */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Banc d'essai"
            onPress={() => router.push("/bench")}
            style={({ pressed }) => [
              styles.hubTile,
              styles.wideTile,
              {
                borderColor: isDark ? "rgba(255,255,255,0.15)" : "rgba(15,23,42,0.10)",
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <Image source={KINETRA_VISUALS.tileBench} resizeMode="cover" style={styles.tilePhoto} />
            <PhotoTileScrim />
            <View style={styles.tileInner}>
              <View style={styles.tileTop}>
                <View style={styles.photoIconBox}>
                  <MaterialCommunityIcons name="chip" size={20} color="#FFFFFF" />
                </View>
                <View style={styles.photoMutedTag}>
                  <Text style={styles.photoMutedTagText}>Capteur & séries</Text>
                </View>
              </View>
              <View>
                <Text style={styles.tileTitle}>Banc d’essai</Text>
                <Text style={styles.tileSub}>Séries de 10 swings · vidéo témoin</Text>
              </View>
            </View>
          </Pressable>

          {/* Priorité actuelle (frosted banner with 4px Signal Orange accent bar) */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/analysis")}
            style={({ pressed }) => [
              styles.focusBanner,
              {
                backgroundColor: palette.panelSurface,
                borderColor: isDark ? "rgba(255,255,255,0.13)" : "rgba(255,255,255,0.88)",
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

          {/* Compact Import Real Video Banner */}
          <Pressable
            accessibilityRole="button"
            disabled={importingVideo}
            onPress={handleImportVideo}
            style={({ pressed }) => [
              styles.focusBanner,
              {
                backgroundColor: palette.panelSurface,
                borderColor: isDark ? "rgba(255,255,255,0.13)" : "rgba(255,255,255,0.88)",
                opacity: importingVideo ? 0.7 : pressed ? 0.78 : 1,
              },
            ]}
          >
            <View style={[styles.bannerIconBox, { backgroundColor: palette.cobaltSurface }]}>
              {importingVideo ? (
                <ActivityIndicator size="small" color={palette.cobaltPrimary} />
              ) : (
                <MaterialCommunityIcons
                  name="video-plus-outline"
                  size={20}
                  color={isDark ? palette.iceVector : palette.cobaltPrimary}
                />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.focusEyebrow,
                  { color: isDark ? "#60A5FA" : palette.cobaltPrimary },
                ]}
              >
                TEST EN CONDITIONS RÉELLES
              </Text>
              <Text style={[styles.focusTitle, { color: palette.textPrimary }]}>
                {importingVideo
                  ? importStatusText || "Analyse MediaPipe Pose en cours…"
                  : "Importer une vidéo de ma galerie"}
              </Text>
            </View>
            <MaterialCommunityIcons
              name="chevron-right"
              size={22}
              color={isDark ? "#60A5FA" : palette.cobaltPrimary}
            />
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, backgroundColor: "transparent" },
  topBar: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "transparent",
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
    rowGap: 13,
    marginTop: 4,
  },
  hubTile: {
    width: "48.2%",
    height: 168,
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden",
    backgroundColor: "#141A24",
    elevation: 4,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
  },
  wideTile: {
    width: "100%",
    height: 132,
  },
  heroTileBorder: {
    borderWidth: 1.5,
    shadowColor: "#1D4ED8",
    shadowOpacity: 0.26,
  },
  tilePhoto: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%",
    height: "100%",
  },
  tileInner: {
    flex: 1,
    paddingVertical: 15,
    paddingHorizontal: 15,
    justifyContent: "space-between",
    zIndex: 2,
  },
  tileTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heroPlayBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "#FF5A1F",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTag: {
    backgroundColor: "rgba(29, 78, 216, 0.92)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroTagText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  photoIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoMutedTag: {
    backgroundColor: "rgba(15, 23, 42, 0.52)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  photoMutedTagText: {
    color: "rgba(255, 255, 255, 0.92)",
    fontSize: 10,
    fontWeight: "700",
  },
  photoSignalTag: {
    backgroundColor: "rgba(255, 90, 31, 0.92)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  photoSignalTagText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
  bannerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tileTitle: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.3,
    color: "#FFFFFF",
    textShadowColor: "rgba(0, 0, 0, 0.32)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  tileSub: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
    fontWeight: "500",
    color: "rgba(241, 245, 249, 0.90)",
    textShadowColor: "rgba(0, 0, 0, 0.28)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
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
    elevation: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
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

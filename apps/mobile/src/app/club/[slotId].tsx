import React, { useMemo, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  CATEGORY_LABELS,
  computeClubAverageMetrics,
  formatLoftDeg,
  formatShaftSummary,
  SHAFT_FLEX_LABELS,
} from "../../domain/club-catalog.ts";
import { useKinetra } from "../../state/kinetra-store.tsx";
import { KinetraScreenBackdrop } from "../../components/screen-backdrop.tsx";
import {
  ClubEditorModal,
  getClubCategoryImage,
  type ClubFormValues,
} from "../../components/club-editor-modal.tsx";
import { SensorStatusIcon } from "../../components/sensor-status.tsx";

export default function ClubDetailScreen() {
  const { slotId } = useLocalSearchParams<{ slotId: string }>();
  const parsedSlotId = Number(slotId);

  const {
    resolvedTheme,
    bagClubs,
    activeClubSlot,
    setActiveClubSlot,
    updateBagClub,
    removeBagClub,
    shots,
  } = useKinetra();

  const { palette, isDark } = resolvedTheme;
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<"manual" | "video">("manual");

  const club = useMemo(
    () => bagClubs.find((c) => c.slotId === parsedSlotId) ?? bagClubs[0],
    [bagClubs, parsedSlotId]
  );

  const averages = useMemo(
    () => (club ? computeClubAverageMetrics(club, shots) : null),
    [club, shots]
  );

  if (!club) {
    return null;
  }

  const isSelectedForSession = club.slotId === activeClubSlot;
  const headerBg = isDark ? "rgba(13, 21, 18, 0.86)" : "rgba(255, 255, 255, 0.78)";
  const cardBg = isDark ? "rgba(19, 28, 43, 0.88)" : "rgba(255, 255, 255, 0.90)";
  const cardBorder = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(255, 255, 255, 0.95)";
  const subtleBg = isDark ? "#182334" : "#F3F6FA";
  const brandLine = [club.brand, club.model].filter(Boolean).join(" ") || "Non renseigné";

  function handleSave(values: ClubFormValues) {
    updateBagClub(club.slotId, values);
    setEditorOpen(false);
  }

  function handleDelete() {
    Alert.alert(
      `Retirer ${club.name} ?`,
      "Ce club sera retiré de votre sac (vos anciens coups restent conservés dans le carnet).",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Retirer",
          style: "destructive",
          onPress: () => {
            removeBagClub(club.slotId);
            if (router.canGoBack()) router.back();
            else router.replace("/bag");
          },
        },
      ]
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.appBg }]}>
      <KinetraScreenBackdrop variant="inner" />

      <SafeAreaView style={styles.safe} edges={["top"]}>
        {/* Top Bar matching Fiche Club mockup */}
        <View
          style={[
            styles.header,
            { backgroundColor: headerBg, borderBottomColor: palette.hairline },
          ]}
        >
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retour au sac"
              hitSlop={10}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/bag"))}
              style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }]}
            >
              <MaterialCommunityIcons name="arrow-left" size={22} color={palette.textPrimary} />
            </Pressable>
            <View>
              <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>{club.name}</Text>
              <Text style={[styles.headerSub, { color: palette.textSecondary }]}>
                Détail &amp; moyennes
              </Text>
            </View>
          </View>

          <View style={{ marginLeft: "auto" }}>
            <SensorStatusIcon />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setEditorTab("manual");
              setEditorOpen(true);
            }}
            style={({ pressed }) => [
              styles.editPill,
              {
                backgroundColor: isDark ? "rgba(37,99,235,0.22)" : "#EFF4FF",
                borderColor: isDark ? "rgba(96,165,250,0.4)" : "rgba(31,75,230,0.22)",
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="pencil-outline"
              size={15}
              color={isDark ? "#60A5FA" : palette.cobaltPrimary}
            />
            <Text
              style={[
                styles.editPillText,
                { color: isDark ? "#60A5FA" : palette.cobaltPrimary },
              ]}
            >
              Modifier
            </Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Hero Technical Card */}
          <View style={[styles.heroCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={[styles.heroIconTile, { backgroundColor: subtleBg }]}>
              <Image
                source={getClubCategoryImage(club.category)}
                style={styles.heroIconImg}
                resizeMode="contain"
              />
            </View>
            <View style={styles.heroInfo}>
              <Text
                style={[
                  styles.heroEyebrow,
                  { color: isDark ? "#60A5FA" : palette.cobaltPrimary },
                ]}
              >
                {CATEGORY_LABELS[club.category].toUpperCase()} · LOFT {formatLoftDeg(club.loftDeg)}
              </Text>
              <Text style={[styles.heroTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                {brandLine}
              </Text>
              <Text style={[styles.heroSub, { color: palette.textSecondary }]} numberOfLines={1}>
                {[club.shaftModel, club.shaftMaterial, SHAFT_FLEX_LABELS[club.shaftFlex]].filter(Boolean).join(" · ")}
              </Text>

              {club.flexToConfirm || club.loftTypical || !club.lengthMeasured ? (
                <View style={styles.flagRow}>
                  {!club.lengthMeasured ? <Flag text="Longueur à mesurer" /> : null}
                  {club.flexToConfirm ? <Flag text="Flex à confirmer" /> : null}
                  {club.loftTypical ? <Flag text="Loft typique" /> : null}
                </View>
              ) : null}
            </View>
          </View>

          {/* Spécifications techniques */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionEyebrow, { color: palette.textSecondary }]}>
              SPÉCIFICATIONS TECHNIQUES
            </Text>
            <View style={[styles.specsCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
              <View style={[styles.specRow, { borderBottomColor: palette.hairline }]}>
                <Text style={[styles.specKey, { color: palette.textSecondary }]}>
                  Marque &amp; modèle
                </Text>
                <Text style={[styles.specVal, { color: palette.textPrimary }]}>{brandLine}</Text>
              </View>
              <View style={[styles.specRow, { borderBottomColor: palette.hairline }]}>
                <Text style={[styles.specKey, { color: palette.textSecondary }]}>
                  Loft statique
                </Text>
                <Text style={[styles.specVal, { color: palette.textPrimary }]}>
                  {club.loftDeg.toFixed(1)}°
                </Text>
              </View>
              <View style={[styles.specRow, { borderBottomColor: palette.hairline }]}>
                <Text style={[styles.specKey, { color: palette.textSecondary }]}>Shaft</Text>
                <Text style={[styles.specVal, { color: palette.textPrimary }]} numberOfLines={1}>
                  {formatShaftSummary(club)}
                </Text>
              </View>
              <View style={[styles.specRow, { borderBottomWidth: 0 }]}>
                <Text style={[styles.specKey, { color: palette.textSecondary }]}>
                  Longueur · Lie
                </Text>
                <Text style={[styles.specVal, { color: palette.textPrimary }]}>
                  {club.lengthIn}&quot;{club.lengthMeasured ? " (mesurée)" : " (catalogue)"} · {club.lieDeg}°
                </Text>
              </View>
            </View>
          </View>

          {/* Moyennes enregistrées (2x2 grid) */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionEyebrow, { color: palette.textSecondary }]}>
                MOYENNES ENREGISTRÉES
              </Text>
              <Text
                style={[
                  styles.shotCountText,
                  { color: isDark ? "#60A5FA" : palette.cobaltPrimary },
                ]}
              >
                {averages && averages.shotCount > 0
                  ? `${averages.shotCount} ${averages.shotCount > 1 ? "coups" : "coup"}`
                  : "Aucun coup"}
              </Text>
            </View>

            <View style={styles.metricsGrid}>
              <View style={[styles.metricTile, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <Text style={[styles.metricLabel, { color: palette.textSecondary }]}>
                  Portée moyenne
                </Text>
                <View style={styles.metricValRow}>
                  <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                    {averages?.avgCarryM != null
                      ? averages.avgCarryM.toFixed(1).replace(".", ",")
                      : "—"}
                  </Text>
                  {averages?.avgCarryM != null ? (
                    <Text style={[styles.metricUnit, { color: palette.textSecondary }]}>m</Text>
                  ) : null}
                </View>
              </View>

              <View style={[styles.metricTile, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <Text style={[styles.metricLabel, { color: palette.textSecondary }]}>
                  Vitesse club
                </Text>
                <View style={styles.metricValRow}>
                  <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                    {averages?.avgClubSpeedMph != null
                      ? averages.avgClubSpeedMph.toFixed(1).replace(".", ",")
                      : "—"}
                  </Text>
                  {averages?.avgClubSpeedMph != null ? (
                    <Text style={[styles.metricUnit, { color: palette.textSecondary }]}>mph</Text>
                  ) : null}
                </View>
              </View>

              <View style={[styles.metricTile, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <Text style={[styles.metricLabel, { color: palette.textSecondary }]}>
                  Tempo moyen
                </Text>
                <View style={styles.metricValRow}>
                  <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                    {averages?.avgTempoRatio != null ? `${averages.avgTempoRatio.toFixed(1)}:1` : "—"}
                  </Text>
                </View>
              </View>

              <View style={[styles.metricTile, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <Text style={[styles.metricLabel, { color: palette.textSecondary }]}>
                  Dispersion
                </Text>
                <View style={styles.metricValRow}>
                  <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                    {averages?.dispersionM != null
                      ? `±${averages.dispersionM.toFixed(1).replace(".", ",")}`
                      : "—"}
                  </Text>
                  {averages?.dispersionM != null ? (
                    <Text style={[styles.metricUnit, { color: palette.textSecondary }]}>m</Text>
                  ) : null}
                </View>
              </View>
            </View>
          </View>

          {/* Discreet Session Selection + Remove Actions */}
          <View style={styles.footerActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setActiveClubSlot(club.slotId)}
              style={({ pressed }) => [
                styles.selectSessionBtn,
                {
                  backgroundColor: isSelectedForSession
                    ? isDark
                      ? "rgba(37,99,235,0.22)"
                      : "#EFF4FF"
                    : cardBg,
                  borderColor: isSelectedForSession ? palette.cobaltPrimary : cardBorder,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <MaterialCommunityIcons
                name={isSelectedForSession ? "check-circle" : "golf"}
                size={18}
                color={isDark ? "#60A5FA" : palette.cobaltPrimary}
              />
              <Text
                style={[
                  styles.selectSessionText,
                  { color: isDark ? "#60A5FA" : palette.cobaltPrimary },
                ]}
              >
                {isSelectedForSession ? "Club actif pour le practice" : "Utiliser ce club en séance"}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={handleDelete}
              style={({ pressed }) => [styles.deleteBtn, { opacity: pressed ? 0.65 : 1 }]}
            >
              <Text style={styles.deleteBtnText}>Retirer ce club du sac</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>

      <ClubEditorModal
        visible={editorOpen}
        mode="edit"
        initialClub={club}
        initialTab={editorTab}
        onClose={() => setEditorOpen(false)}
        onSave={handleSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  flag: { backgroundColor: "rgba(249,115,22,0.14)", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  flagText: { color: "#C2410C", fontSize: 11.5, fontWeight: "700" },
  root: { flex: 1 },
  safe: { flex: 1, backgroundColor: "transparent" },
  header: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  headerSub: { fontSize: 12, fontWeight: "600", marginTop: 1 },
  editPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  editPillText: { fontSize: 13, fontWeight: "700" },
  scroll: { flex: 1, backgroundColor: "transparent" },
  scrollContent: { padding: 16, gap: 18, paddingBottom: 42 },
  heroCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    elevation: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
  },
  heroIconTile: {
    width: 92,
    height: 92,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  heroIconImg: { width: 76, height: 76 },
  heroInfo: { flex: 1, gap: 3 },
  heroEyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.6 },
  heroTitle: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  heroSub: { fontSize: 13, fontWeight: "600" },
  videoScanBtn: {
    marginTop: 8,
    height: 38,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    alignSelf: "flex-start",
  },
  videoScanBtnText: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700" },
  sectionBlock: { gap: 9 },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    paddingHorizontal: 2,
  },
  shotCountText: { fontSize: 12.5, fontWeight: "800" },
  specsCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    elevation: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
  },
  specRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  specKey: { fontSize: 13.5, fontWeight: "600", flexShrink: 0 },
  specVal: { fontSize: 14, fontWeight: "800", flex: 1, textAlign: "right" },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 11,
  },
  metricTile: {
    width: "48.3%",
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 15,
    gap: 6,
    elevation: 1,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
  metricLabel: { fontSize: 12.5, fontWeight: "600" },
  metricValRow: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  metricVal: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  metricUnit: { fontSize: 12.5, fontWeight: "700" },
  footerActions: { gap: 10, marginTop: 4 },
  selectSessionBtn: {
    height: 48,
    borderRadius: 15,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  selectSessionText: { fontSize: 14, fontWeight: "700" },
  deleteBtn: {
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteBtnText: {
    color: "#DC2626",
    fontSize: 13,
    fontWeight: "700",
  },
});

/** Small orange tag for values still to check (REQ-BAG-012, REQ-IMU-012). */
function Flag({ text }: { text: string }) {
  return (
    <View style={styles.flag}>
      <Text style={styles.flagText}>{text}</Text>
    </View>
  );
}

/**
 * Bag entry · step 1: choose the series to add (spec 03 · REQ-BAG-009, ADR-0010).
 */
import React from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { getClubCategoryImage } from "../components/club-editor-modal.tsx";
import { SERIES_LABELS, type SeriesKind } from "../domain/bag-series.ts";
import { SensorStatusIcon } from "../components/sensor-status.tsx";

const TILES: Array<{ kind: SeriesKind; sub: string }> = [
  { kind: "iron", sub: "Toute la série en une fois" },
  { kind: "wedge", sub: "Un ou plusieurs lofts" },
  { kind: "driver", sub: "" },
  { kind: "wood", sub: "Plusieurs têtes possibles" },
  { kind: "putter", sub: "" },
];

export default function BagAddScreen() {
  const { resolvedTheme, bagClubs } = useKinetra();
  const { palette, isDark } = resolvedTheme;
  const count = bagClubs.filter((c) => c.inBag).length;
  const kindsInBag = new Set(bagClubs.filter((c) => c.inBag).map((c) => (c.code === "PW" || /^[AGU]W$/.test(c.code) ? "iron" : c.category)));
  const tileBg = isDark ? "rgba(19, 28, 43, 0.88)" : "#FFFFFF";

  return (
    <View style={[styles.root, { backgroundColor: palette.appBg }]}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={[styles.header, { backgroundColor: palette.headerBg, borderBottomColor: palette.hairline }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={10} onPress={() => router.back()} style={styles.iconBtn}>
            <MaterialCommunityIcons name="close" size={24} color={palette.textPrimary} />
          </Pressable>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Ajouter au sac</Text>
          <SensorStatusIcon />
          <View style={[styles.count, { backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "#E2E8F0" }]}>
            <Text style={[styles.countText, { color: palette.textSecondary }]}>{count}/14</Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={[styles.lead, { color: palette.textSecondary }]}>Quelle série voulez-vous ajouter ?</Text>
          <View style={styles.grid}>
            {TILES.map((t) => {
              const done = kindsInBag.has(t.kind);
              return (
                <Pressable
                  key={t.kind}
                  accessibilityRole="button"
                  accessibilityLabel={SERIES_LABELS[t.kind]}
                  onPress={() => router.push({ pathname: "/bag-series", params: { kind: t.kind } })}
                  style={({ pressed }) => [
                    styles.tile,
                    {
                      backgroundColor: tileBg,
                      borderColor: done ? palette.cobaltPrimary : palette.hairline,
                      transform: [{ scale: pressed ? 0.98 : 1 }],
                    },
                  ]}
                >
                  {done ? (
                    <View style={styles.doneBadge}>
                      <MaterialCommunityIcons name="check-circle" size={20} color={palette.cobaltPrimary} />
                    </View>
                  ) : null}
                  <Image
                    source={getClubCategoryImage(t.kind === "iron" ? "iron" : t.kind)}
                    style={styles.tileImg}
                    resizeMode="contain"
                  />
                  <Text style={[styles.tileTitle, { color: palette.textPrimary }]}>{SERIES_LABELS[t.kind]}</Text>
                  {t.sub ? <Text style={[styles.tileSub, { color: palette.textSecondary }]}>{t.sub}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { height: 58, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6, borderBottomWidth: 1 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  count: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, marginRight: 6 },
  countText: { fontSize: 13, fontWeight: "700" },
  body: { padding: 18 },
  lead: { fontSize: 14, marginBottom: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  tile: { width: "48.3%", borderRadius: 18, borderWidth: 1.5, paddingVertical: 16, paddingHorizontal: 12, alignItems: "center", gap: 6 },
  doneBadge: { position: "absolute", top: 10, right: 10 },
  tileImg: { width: 76, height: 58 },
  tileTitle: { fontSize: 16, fontWeight: "800" },
  tileSub: { fontSize: 12.5, textAlign: "center" },
});

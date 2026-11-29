import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { ActionButton, KinetraCard, SegmentedBar } from "../components/kinetra-ui.tsx";
import { KinetraScreenBackdrop } from "../components/screen-backdrop.tsx";

export default function HistoryScreen() {
  const {
    resolvedTheme,
    shots,
    drySwings,
    ballType,
    toggleFavoriteShot,
    promoteDryToReal,
    clearDrySwings,
    importingVideo,
    importStatusText,
    importVideoFromGallery,
  } = useKinetra();
  const { palette, spacing, radius } = resolvedTheme;

  async function handleImportVideo() {
    const created = await importVideoFromGallery();
    if (created) {
      router.push({ pathname: "/shot/[id]", params: { id: created.id } });
    }
  }

  const [tab, setTab] = useState<"real" | "dry">("real");
  const [angleFilter, setAngleFilter] = useState<"all" | "dtl" | "face_on">("all");
  const [favOnly, setFavOnly] = useState<boolean>(false);

  const filteredShots = useMemo(() => {
    const source = tab === "real" ? shots : drySwings;
    return source.filter((s) => {
      if (angleFilter !== "all" && s.cameraAngle !== angleFilter) return false;
      if (tab === "real" && favOnly && !s.favorite) return false;
      return true;
    });
  }, [tab, shots, drySwings, angleFilter, favOnly]);

  return (
    <View style={{ flex: 1, backgroundColor: palette.appBg }}>
      <KinetraScreenBackdrop variant="inner" />
      <ScrollView
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 36 }}
      >
      <ActionButton
        title={`Voir le bilan Coach de la séance (${shots.length} coups)`}
        icon="chart-timeline-variant-shimmer"
        variant="signal"
        onPress={() => router.push("/analysis")}
      />

      <ActionButton
        title={importingVideo ? importStatusText || "Analyse MediaPipe…" : "Importer une vidéo de la galerie"}
        icon="video-plus-outline"
        variant="primary"
        disabled={importingVideo}
        onPress={handleImportVideo}
      />

      <SegmentedBar
        value={tab}
        onChange={setTab}
        options={[
          { value: "real", label: `Coups (${shots.length})` },
          { value: "dry", label: `Essais (${drySwings.length})` },
        ]}
      />

      {/* Filter Chips */}
      <View style={styles.filterRow}>
        {(
          [
            { id: "all", label: "Tous angles" },
            { id: "dtl", label: "DTL" },
            { id: "face_on", label: "Face-On" },
          ] as const
        ).map((f) => {
          const active = angleFilter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setAngleFilter(f.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.cobaltPrimary : palette.panelSurface,
                  borderColor: active ? palette.cobaltPrimary : palette.hairline,
                  borderRadius: radius.full,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? palette.onAccent : palette.textSecondary }]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}

        {tab === "real" ? (
          <Pressable
            onPress={() => setFavOnly((v) => !v)}
            style={[
              styles.chip,
              {
                backgroundColor: favOnly ? palette.signalAccent : palette.panelSurface,
                borderColor: favOnly ? palette.signalAccent : palette.hairline,
                borderRadius: radius.full,
              },
            ]}
          >
            <MaterialCommunityIcons
              name={favOnly ? "star" : "star-outline"}
              size={14}
              color={favOnly ? palette.onAccent : palette.textSecondary}
            />
            <Text style={[styles.chipText, { color: favOnly ? palette.onAccent : palette.textSecondary }]}>
              Favoris
            </Text>
          </Pressable>
        ) : null}
      </View>

      {tab === "dry" && drySwings.length > 0 ? (
        <KinetraCard accent="cobalt">
          <View style={styles.rowBetween}>
            <Text style={[styles.subText, { color: palette.textSecondary, flex: 1 }]}>
              Coups d'essai isolés (non comptés dans le bilan). Repêchez un vrai coup ou videz le
              tiroir.
            </Text>
            <Pressable
              onPress={clearDrySwings}
              style={[
                styles.chip,
                {
                  borderColor: palette.crimsonAlert,
                  backgroundColor: palette.crimsonAlertSurface,
                  borderRadius: radius.md,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: palette.crimsonAlert }]}>Tout vider</Text>
            </Pressable>
          </View>
        </KinetraCard>
      ) : null}

      {filteredShots.length === 0 ? (
        <KinetraCard>
          <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
            Aucun swing dans ce filtre.
          </Text>
        </KinetraCard>
      ) : (
        filteredShots.map((shot, idx) => {
          const isVideoOnly = shot.telemetryMode === "video_only";
          const carry = Math.round(
            ballType === "range_ball" ? shot.tourNormalizedCarryM : shot.carryDistanceM
          );
          const isFace = shot.cameraAngle === "face_on";
          return (
            <Pressable
              key={shot.id}
              onPress={() => {
                if (tab === "real") {
                  router.push({ pathname: "/shot/[id]", params: { id: shot.id } });
                }
              }}
              style={({ pressed }) => [
                styles.shotRow,
                {
                  backgroundColor: palette.panelSurface,
                  borderColor: palette.hairline,
                  borderRadius: radius.lg,
                  padding: spacing.md,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.rowStart}>
                  <Text style={[styles.shotNum, { color: palette.textMuted }]}>
                    {tab === "dry" ? `Essai #${filteredShots.length - idx}` : `#${shots.length - idx}`}
                  </Text>
                  <Text style={[styles.shotClub, { color: palette.textPrimary }]} numberOfLines={1}>
                    {shot.clubName.split(" ").slice(0, 2).join(" ")}
                  </Text>
                  <View
                    style={[
                      styles.anglePill,
                      {
                        backgroundColor: isFace ? palette.signalSurface : palette.cobaltSurface,
                        borderRadius: radius.full,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.angleText,
                        { color: isFace ? palette.signalText : palette.cobaltPrimary },
                      ]}
                    >
                      {isFace ? "FO" : "DTL"}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.subText, { color: palette.textSecondary }]}>
                  {shot.timestamp} · {shot.cameraPlacement === "front" ? "Miroir 60" : "Arrière 120"}
                </Text>
              </View>

              {tab === "dry" ? (
                <Pressable
                  onPress={() => promoteDryToReal(shot.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: palette.cobaltSurface,
                      borderColor: palette.cobaltPrimary,
                      borderRadius: radius.md,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: palette.cobaltPrimary }]}>Vrai coup</Text>
                </Pressable>
              ) : (
                <View style={styles.rowMetrics}>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricVal, { color: isVideoOnly ? palette.textMuted : palette.textPrimary }]}>
                      {isVideoOnly ? "—" : `${carry} m`}
                    </Text>
                    <Text style={[styles.metricLbl, { color: palette.textMuted }]}>
                      {isVideoOnly ? "Vidéo" : "Portée"}
                    </Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                      {shot.tempoRatio.toFixed(1)}:1
                    </Text>
                    <Text style={[styles.metricLbl, { color: palette.textMuted }]}>Tempo</Text>
                  </View>
                  <Pressable
                    hitSlop={10}
                    onPress={() => toggleFavoriteShot(shot.id)}
                    style={{ padding: 4 }}
                  >
                    <MaterialCommunityIcons
                      name={shot.favorite ? "star" : "star-outline"}
                      size={22}
                      color={shot.favorite ? palette.signalAccent : palette.textMuted}
                    />
                  </Pressable>
                  <MaterialCommunityIcons name="chevron-right" size={20} color={palette.textMuted} />
                </View>
              )}
            </Pressable>
          );
        })
      )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  chipText: { fontSize: 12, fontWeight: "700" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowStart: { flexDirection: "row", alignItems: "center", gap: 6 },
  shotRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    gap: 10,
  },
  shotNum: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  shotClub: { fontSize: 14.5, fontWeight: "800" },
  anglePill: { paddingHorizontal: 7, paddingVertical: 2 },
  angleText: { fontSize: 10, fontWeight: "800" },
  subText: { fontSize: 11.5, fontWeight: "500" },
  rowMetrics: { flexDirection: "row", alignItems: "center", gap: 10 },
  metricCol: { alignItems: "flex-end" },
  metricVal: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
  metricLbl: { fontSize: 10, fontWeight: "600" },
  emptyText: { textAlign: "center", fontSize: 13.5, paddingVertical: 12 },
});

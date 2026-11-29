import React, { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  ALL_DETAIL_METRIC_IDS,
  DETAIL_METRIC_CATALOG,
  METRIC_GROUPS,
  formatDetailMetric,
} from "../../domain/metric-catalog.ts";
import { buildGuardedCoachV2Text, runRealShotCoachV1 } from "../../domain/coach-adapter.ts";
import { useKinetra } from "../../state/kinetra-store.tsx";
import {
  ActionButton,
  KinetraCard,
  MetricTile,
  ProvenanceBadge,
  SegmentedBar,
} from "../../components/kinetra-ui.tsx";
import { OnFormMarksSvg } from "../../components/onform-marks-svg.tsx";

export default function ShotDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    resolvedTheme,
    shots,
    devices,
    ballType,
    detailMetrics,
    toggleDetailMetric,
    setAllDetailMetrics,
    coachEngineMode,
    setCoachEngineMode,
    toggleFavoriteShot,
    marks,
    updateShotFeelNote,
  } = useKinetra();
  const { palette, spacing, radius } = resolvedTheme;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [openQaIdx, setOpenQaIdx] = useState<number | null>(null);

  const shot = useMemo(
    () => shots.find((s) => s.id === id) ?? shots[0],
    [shots, id]
  );

  const coachReport = useMemo(
    () => (shot ? runRealShotCoachV1(shot, devices) : null),
    [shot, devices]
  );

  const coachV2 = useMemo(
    () => (coachReport ? buildGuardedCoachV2Text(coachReport, shot) : null),
    [coachReport, shot]
  );

  if (!shot || !coachReport) {
    return (
      <View style={[styles.emptyBox, { backgroundColor: palette.appBg }]}>
        <Text style={{ color: palette.textSecondary }}>Coup introuvable.</Text>
      </View>
    );
  }

  const isFace = shot.cameraAngle === "face_on";
  const displayCarry = Math.round(
    ballType === "range_ball" ? shot.tourNormalizedCarryM : shot.carryDistanceM
  );
  const primaryFocus = coachReport.primary_focus;

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: palette.appBg }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 42 }}
      >
        {/* 1. Compact Video Impact Preview -> Fullscreen OnForm 2D Studio */}
        <KinetraCard>
          <View style={styles.rowBetween}>
            <View style={styles.rowStart}>
              <Text style={[styles.title, { color: palette.textPrimary }]}>{shot.clubName}</Text>
              <View
                style={[
                  styles.angleBadge,
                  {
                    backgroundColor: isFace ? palette.signalSurface : palette.cobaltSurface,
                    borderRadius: radius.full,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.angleBadgeText,
                    { color: isFace ? palette.signalText : palette.cobaltPrimary },
                  ]}
                >
                  {isFace ? "Face-On" : "DTL"}
                </Text>
              </View>
            </View>
            <Pressable hitSlop={10} onPress={() => toggleFavoriteShot(shot.id)}>
              <MaterialCommunityIcons
                name={shot.favorite ? "star" : "star-outline"}
                size={24}
                color={shot.favorite ? palette.signalAccent : palette.textMuted}
              />
            </Pressable>
          </View>

          <Pressable
            onPress={() =>
              router.push({ pathname: "/studio/[id]", params: { id: shot.id } })
            }
            style={[styles.videoPreviewBox, { borderRadius: radius.md }]}
          >
            <OnFormMarksSvg
              angle={shot.cameraAngle}
              marks={marks}
              visible
              phase={7}
              aspectRatio={1.65}
              realMp={shot.realMediaPipe ?? null}
            />
            <View style={styles.videoPreviewOverlay}>
              <View style={styles.rowBetween}>
                <View style={styles.darkGlassChip}>
                  <Text style={styles.darkGlassText}>Impact (P7) · Marques 2D prêtes</Text>
                </View>
              </View>
              <View style={styles.previewCenter}>
                <MaterialCommunityIcons name="play-circle" size={44} color="#FFFFFF" />
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <View style={styles.darkGlassChip}>
                  <Text style={styles.darkGlassText}>Analyser plein écran</Text>
                </View>
              </View>
            </View>
          </Pressable>

          <ActionButton
            title="Analyser le swing en plein écran (2D)"
            icon="video-outline"
            variant="signal"
            onPress={() =>
              router.push({ pathname: "/studio/[id]", params: { id: shot.id } })
            }
          />
        </KinetraCard>

        {/* 2. Per-Shot Coach Analysis Card (Real src/coach-engine V1 + Guarded V2) */}
        <KinetraCard accent={primaryFocus ? "signal" : "cobalt"}>
          <View style={styles.rowBetween}>
            <View style={styles.rowStart}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                Analyse par ton Coach
              </Text>
              <ProvenanceBadge
                mode={
                  primaryFocus?.provenance.accuracy_mode === "PRECISE_MEASURED"
                    ? "precise"
                    : "estimated"
                }
              />
            </View>
          </View>

          <SegmentedBar
            value={coachEngineMode}
            onChange={(m) => {
              setCoachEngineMode(m);
              setOpenQaIdx(null);
            }}
            options={[
              { value: "v1", label: "V1 Causal (Réel)" },
              { value: "v2", label: "V2 IA Local" },
            ]}
          />

          {primaryFocus ? (
            <>
              <Text style={[styles.coachHeadline, { color: palette.textPrimary }]}>
                {primaryFocus.title_fr}
              </Text>
              <View style={styles.chainBox}>
                <View style={styles.chainRow}>
                  <View style={[styles.chainTag, { backgroundColor: palette.signalSurface }]}>
                    <Text style={[styles.chainTagText, { color: palette.signalText }]}>CAUSE</Text>
                  </View>
                  <Text style={[styles.chainText, { color: palette.textSecondary }]}>
                    {primaryFocus.root_cause_explanation_fr}
                  </Text>
                </View>
                <View style={styles.chainRow}>
                  <View style={[styles.chainTag, { backgroundColor: palette.cobaltSurface }]}>
                    <Text style={[styles.chainTagText, { color: palette.cobaltPrimary }]}>EFFET</Text>
                  </View>
                  <Text style={[styles.chainText, { color: palette.textSecondary }]}>
                    {primaryFocus.observed_symptoms_fr.join(" ")}
                  </Text>
                </View>
                <View style={styles.chainRow}>
                  <View style={[styles.chainTag, { backgroundColor: palette.panelElevated }]}>
                    <Text style={[styles.chainTagText, { color: palette.textPrimary }]}>DRILL</Text>
                  </View>
                  <Text style={[styles.chainText, { color: palette.textPrimary, fontWeight: "700" }]}>
                    {primaryFocus.recommended_drill_fr}
                  </Text>
                </View>
              </View>
            </>
          ) : (
            <View style={{ gap: 4 }}>
              <Text style={[styles.coachHeadline, { color: palette.textPrimary }]}>
                Coup solide sans défaut prioritaire détecté
              </Text>
              <Text style={[styles.chainText, { color: palette.textSecondary }]}>
                Tempo ({shot.tempoRatio.toFixed(1)}:1) et biomécanique dans la zone cible. Épingle
                ce coup en favori pour le comparer en Ghost.
              </Text>
            </View>
          )}

          {coachEngineMode === "v2" && coachV2 ? (
            <View
              style={[
                styles.v2Box,
                {
                  backgroundColor: palette.cobaltSurface,
                  borderColor: palette.cobaltPrimary,
                  borderRadius: radius.md,
                },
              ]}
            >
              <Text style={[styles.v2Header, { color: palette.cobaltPrimary }]}>
                {coachV2.shortCircuited
                  ? "Synthèse Coach V2 · Garde-fou anti-hallucination actif"
                  : "Synthèse Coach V2 · Fondée strictement sur JSON V1"}
              </Text>
              <Text style={[styles.v2Body, { color: palette.textPrimary }]}>{coachV2.summary}</Text>
              <View style={{ gap: 6 }}>
                {coachV2.questions.map((qa, idx) => (
                  <View key={qa.q} style={{ gap: 4 }}>
                    <Pressable
                      onPress={() => setOpenQaIdx(openQaIdx === idx ? null : idx)}
                      style={[
                        styles.qaBtn,
                        {
                          backgroundColor: palette.panelSurface,
                          borderColor:
                            openQaIdx === idx ? palette.cobaltPrimary : palette.hairline,
                          borderRadius: radius.sm,
                        },
                      ]}
                    >
                      <Text style={[styles.qaQ, { color: palette.textPrimary }]}>{qa.q}</Text>
                      <MaterialCommunityIcons
                        name={openQaIdx === idx ? "chevron-up" : "chevron-down"}
                        size={18}
                        color={palette.textSecondary}
                      />
                    </Pressable>
                    {openQaIdx === idx ? (
                      <Text style={[styles.qaA, { color: palette.textSecondary }]}>{qa.a}</Text>
                    ) : null}
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </KinetraCard>

        {/* 3. Customizable 24 Metrics Across All 4 Groups (Persisted in AsyncStorage) */}
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            Métriques ({detailMetrics.length}/{ALL_DETAIL_METRIC_IDS.length})
          </Text>
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={[
              styles.customizeBtn,
              {
                backgroundColor: palette.cobaltSurface,
                borderColor: palette.cobaltPrimary,
                borderRadius: radius.full,
              },
            ]}
          >
            <MaterialCommunityIcons name="tune-variant" size={15} color={palette.cobaltPrimary} />
            <Text style={[styles.customizeText, { color: palette.cobaltPrimary }]}>
              Choisir les métriques
            </Text>
          </Pressable>
        </View>

        {METRIC_GROUPS.map((grp) => {
          const groupMetricIds = DETAIL_METRIC_CATALOG.filter(
            (m) => m.group === grp.id && detailMetrics.includes(m.id)
          ).map((m) => m.id);
          if (!groupMetricIds.length) return null;

          const showCarryHero = groupMetricIds.includes("carryHero");
          const showImpactFace = groupMetricIds.includes("impactFace");
          const cellIds = groupMetricIds.filter((x) => x !== "carryHero" && x !== "impactFace");

          return (
            <View key={grp.id} style={{ gap: 10 }}>
              <Text style={[styles.groupTitle, { color: palette.textSecondary }]}>
                {grp.title.toUpperCase()}
              </Text>

              {showCarryHero ? (
                <KinetraCard>
                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={[styles.groupTitle, { color: palette.textSecondary }]}>
                        {ballType === "range_ball" ? "PORTÉE ÉQUIV. PARCOURS" : "PORTÉE MESURÉE"}
                      </Text>
                      <View style={styles.rowBaseline}>
                        <Text style={[styles.heroCarry, { color: palette.textPrimary }]}>
                          {devices.imu || devices.radar ? displayCarry : "—"}
                        </Text>
                        <Text style={[styles.heroUnit, { color: palette.textSecondary }]}>m</Text>
                      </View>
                    </View>
                    <ProvenanceBadge
                      mode={devices.radar ? "precise" : devices.imu ? "estimated" : "unavailable"}
                    />
                  </View>
                  <Text style={[styles.chainText, { color: palette.textSecondary }]}>
                    {shot.shotShape} · Apex {Math.round(shot.apexHeightM)} m · Vol{" "}
                    {shot.flightTimeS.toFixed(1)} s
                  </Text>
                </KinetraCard>
              ) : null}

              {showImpactFace ? (
                <KinetraCard>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                      Zone d'impact face de club
                    </Text>
                    <Text style={[styles.customizeText, { color: palette.cobaltPrimary }]}>
                      {devices.imu
                        ? `${shot.strikeLocation.toUpperCase()} (${shot.strikeOffsetMm >= 0 ? "+" : ""}${shot.strikeOffsetMm} mm)`
                        : "Capteur requis"}
                    </Text>
                  </View>
                </KinetraCard>
              ) : null}

              {cellIds.length > 0 ? (
                <View style={styles.gridWrap}>
                  {cellIds.map((mId) => {
                    const fmt = formatDetailMetric(shot, mId, {
                      hasImu: devices.imu,
                      hasRadar: devices.radar,
                      ballType,
                    });
                    return (
                      <MetricTile
                        key={mId}
                        label={fmt.label}
                        value={fmt.value}
                        unit={fmt.unit}
                        sub={fmt.sub}
                        mode={fmt.mode}
                      />
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}

        {/* 4. Personal Feel Note */}
        <KinetraCard>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            Ressenti personnel (Carnet)
          </Text>
          <TextInput
            value={shot.feelNote}
            onChangeText={(txt) => updateShotFeelNote(shot.id, txt)}
            placeholder="Ex : contact solide, sensation bras relâchés..."
            placeholderTextColor={palette.textMuted}
            style={[
              styles.feelInput,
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

      {/* Persisted 24-Metric Picker Modal */}
      <Modal
        visible={pickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={[styles.modalRoot, { backgroundColor: palette.appBg }]}>
          <View
            style={[
              styles.modalHeader,
              {
                backgroundColor: palette.panelSurface,
                borderBottomColor: palette.hairline,
              },
            ]}
          >
            <View>
              <Text style={[styles.title, { color: palette.textPrimary }]}>
                Métriques affichées ({detailMetrics.length}/{ALL_DETAIL_METRIC_IDS.length})
              </Text>
              <Text style={[styles.chainText, { color: palette.textSecondary }]}>
                Ton choix est mémorisé automatiquement sur ce téléphone.
              </Text>
            </View>
            <Pressable onPress={() => setPickerOpen(false)} style={{ padding: 6 }}>
              <MaterialCommunityIcons name="close" size={24} color={palette.textPrimary} />
            </Pressable>
          </View>

          <View style={[styles.modalActions, { paddingHorizontal: spacing.lg }]}>
            <ActionButton
              title="Tout afficher (24)"
              variant="primary"
              style={{ flex: 1, minHeight: 42 }}
              onPress={() => setAllDetailMetrics(true)}
            />
            <ActionButton
              title="Essentiel (14)"
              variant="secondary"
              style={{ flex: 1, minHeight: 42 }}
              onPress={() => setAllDetailMetrics(false)}
            />
          </View>

          <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: 14, paddingBottom: 32 }}>
            {METRIC_GROUPS.map((grp) => (
              <View key={grp.id} style={{ gap: 8 }}>
                <Text style={[styles.groupTitle, { color: palette.textSecondary }]}>
                  {grp.title.toUpperCase()}
                </Text>
                {DETAIL_METRIC_CATALOG.filter((m) => m.group === grp.id).map((m) => {
                  const checked = detailMetrics.includes(m.id);
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => toggleDetailMetric(m.id)}
                      style={[
                        styles.pickerRow,
                        {
                          backgroundColor: palette.panelSurface,
                          borderColor: checked ? palette.cobaltPrimary : palette.hairline,
                          borderRadius: radius.md,
                        },
                      ]}
                    >
                      <Text style={[styles.pickerLabel, { color: palette.textPrimary }]}>
                        {m.label}
                      </Text>
                      <MaterialCommunityIcons
                        name={checked ? "checkbox-marked" : "checkbox-blank-outline"}
                        size={22}
                        color={checked ? palette.cobaltPrimary : palette.textMuted}
                      />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  emptyBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowStart: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  rowBaseline: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  title: { fontSize: 16.5, fontWeight: "800" },
  sectionTitle: { fontSize: 14, fontWeight: "800" },
  angleBadge: { paddingHorizontal: 9, paddingVertical: 3 },
  angleBadgeText: { fontSize: 11, fontWeight: "800" },
  videoPreviewBox: {
    height: 196,
    backgroundColor: "#0B1120",
    overflow: "hidden",
    position: "relative",
  },
  videoPreviewOverlay: {
    flex: 1,
    justifyContent: "space-between",
    padding: 10,
  },
  previewCenter: { alignItems: "center", justifyContent: "center" },
  darkGlassChip: {
    backgroundColor: "rgba(15,23,42,0.8)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  darkGlassText: { color: "#F8FAFC", fontSize: 11, fontWeight: "700" },
  coachHeadline: { fontSize: 15.5, fontWeight: "800", lineHeight: 21 },
  chainBox: { gap: 8 },
  chainRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  chainTag: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, minWidth: 52, alignItems: "center" },
  chainTagText: { fontSize: 10, fontWeight: "800" },
  chainText: { fontSize: 12.5, lineHeight: 18, flex: 1 },
  v2Box: { padding: 12, borderWidth: 1, gap: 10 },
  v2Header: { fontSize: 11, fontWeight: "800" },
  v2Body: { fontSize: 13, lineHeight: 19 },
  qaBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
  },
  qaQ: { fontSize: 12, fontWeight: "700", flex: 1 },
  qaA: { fontSize: 12, lineHeight: 17, paddingHorizontal: 8, paddingBottom: 4 },
  customizeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  customizeText: { fontSize: 12, fontWeight: "700" },
  groupTitle: { fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
  heroCarry: { fontSize: 44, fontWeight: "800", fontVariant: ["tabular-nums"] },
  heroUnit: { fontSize: 18, fontWeight: "700" },
  gridWrap: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  feelInput: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5 },
  modalRoot: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderBottomWidth: 1,
  },
  modalActions: { flexDirection: "row", gap: 10, paddingTop: 12 },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
  },
  pickerLabel: { fontSize: 13.5, fontWeight: "600" },
});

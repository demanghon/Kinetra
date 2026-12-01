import React, { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg";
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
import { KinetraScreenBackdrop } from "../../components/screen-backdrop.tsx";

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
    companionUrl,
    realAiVideos,
  } = useKinetra();
  const { palette, spacing, radius, isDark } = resolvedTheme;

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
  const isVideoOnly = shot.telemetryMode === "video_only";
  const isSimVerified = shot.telemetryMode === "simulator_verified";
  const hasBallTelemetry = !isVideoOnly && (isSimVerified || devices.imu || devices.radar);
  const demoVideoKey = shot.videoKey ?? (isFace ? "face_on" : "dtl");
  const shotIndex = shots.findIndex((s) => s.id === shot.id);
  const displayNum = shotIndex >= 0 ? shots.length - shotIndex : 1;
  const realMp = shot.realMediaPipe ?? (shot.localVideoUri ? null : realAiVideos[demoVideoKey] ?? null);
  const posterUrl = !shot.localVideoUri && companionUrl
    ? `${companionUrl.replace(/\/$/, "")}/api/poster/${demoVideoKey}`
    : null;
  const displayCarry = Math.round(
    ballType === "range_ball" ? shot.tourNormalizedCarryM : shot.carryDistanceM
  );
  const primaryFocus = coachReport.primary_focus;

  function stepShot(delta: number) {
    if (shots.length <= 1 || shotIndex < 0) return;
    const nextIdx = (shotIndex + delta + shots.length) % shots.length;
    router.replace({ pathname: "/shot/[id]", params: { id: shots[nextIdx].id } });
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.appBg }}>
      <KinetraScreenBackdrop variant="inner" />
      <ScrollView
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 42 }}
      >
        {/* 1. Compact Video Impact Preview -> Fullscreen OnForm 2D Studio */}
        <KinetraCard>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <View style={styles.rowStart}>
                <Text style={[styles.title, { color: palette.textPrimary }]}>
                  {shot.clubName.split(" ").slice(0, 2).join(" ")}
                </Text>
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
              <Text style={[styles.chainText, { color: palette.textSecondary, marginTop: 2 }]}>
                {shot.cameraPlacement === "front" ? "Miroir 60 FPS" : "Arrière 120 FPS"} · {shot.timestamp}
              </Text>
            </View>
            <View style={styles.rowStart}>
              {shots.length > 1 ? (
                <View style={styles.rowStart}>
                  <Pressable onPress={() => stepShot(1)} style={[styles.stepPill, { borderColor: palette.hairline }]}>
                    <MaterialCommunityIcons name="chevron-left" size={18} color={palette.textPrimary} />
                  </Pressable>
                  <Text style={[styles.customizeText, { color: palette.textSecondary }]}>
                    #{displayNum}/{shots.length}
                  </Text>
                  <Pressable onPress={() => stepShot(-1)} style={[styles.stepPill, { borderColor: palette.hairline }]}>
                    <MaterialCommunityIcons name="chevron-right" size={18} color={palette.textPrimary} />
                  </Pressable>
                </View>
              ) : null}
              <Pressable hitSlop={10} onPress={() => toggleFavoriteShot(shot.id)}>
                <MaterialCommunityIcons
                  name={shot.favorite ? "star" : "star-outline"}
                  size={24}
                  color={shot.favorite ? palette.signalAccent : palette.textMuted}
                />
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() =>
              router.push({ pathname: "/studio/[id]", params: { id: shot.id } })
            }
            style={[styles.videoPreviewBox, { borderRadius: radius.md }]}
          >
            {posterUrl ? (
              <Image
                source={{ uri: posterUrl }}
                style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]}
                resizeMode="cover"
              />
            ) : null}
            <OnFormMarksSvg
              angle={shot.cameraAngle}
              marks={marks}
              visible
              phase={7}
              aspectRatio={1.65}
              realMp={realMp}
              shaftLeanDeg={shot.shaftLeanDeg ?? undefined}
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
        {isVideoOnly ? (
          <View
            style={{
              backgroundColor: palette.cobaltSurface,
              borderColor: palette.cobaltPrimary,
              borderWidth: 1,
              borderRadius: radius.md,
              padding: 12,
            }}
          >
            <Text style={{ color: palette.cobaltPrimary, fontSize: 12, fontWeight: "700", lineHeight: 17 }}>
              Mode Vidéo seule (Smartphone) : seules les mesures biomécaniques MediaPipe et le tempo
              sont réels. La portée, la vitesse de balle et le spin nécessitent le capteur club ou un radar.
            </Text>
          </View>
        ) : null}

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
                        {isSimVerified
                          ? "PORTÉE SIMULATEUR (RÉELLE)"
                          : ballType === "range_ball"
                            ? "PORTÉE ÉQUIV. PARCOURS"
                            : "PORTÉE MESURÉE"}
                      </Text>
                      <View style={styles.rowBaseline}>
                        <Text style={[styles.heroCarry, { color: hasBallTelemetry ? palette.textPrimary : palette.textMuted }]}>
                          {hasBallTelemetry ? displayCarry : "—"}
                        </Text>
                        {hasBallTelemetry ? (
                          <Text style={[styles.heroUnit, { color: palette.textSecondary }]}>m</Text>
                        ) : null}
                      </View>
                      <View style={[styles.rowStart, { marginTop: 4 }]}>
                        <ProvenanceBadge
                          mode={
                            isVideoOnly
                              ? "unavailable"
                              : isSimVerified || devices.radar
                                ? "precise"
                                : devices.imu
                                  ? "estimated"
                                  : "unavailable"
                          }
                        />
                        <Text style={[styles.chainText, { color: palette.textSecondary, flex: 0 }]}>
                          {hasBallTelemetry ? shot.shotShape : "Vidéo seule · Capteur requis"}
                        </Text>
                      </View>
                    </View>
                    {hasBallTelemetry ? (
                      <Svg width={108} height={74} viewBox="0 0 116 82">
                        <Line x1={6} y1={70} x2={110} y2={70} stroke={palette.hairlineStrong} strokeWidth={1.5} />
                        <Path
                          d="M10 70 Q 58 8 102 70"
                          stroke={palette.cobaltPrimary}
                          strokeWidth={3}
                          fill={palette.cobaltSurface}
                        />
                        <Circle cx={102} cy={70} r={4.5} fill="#FF5A1F" stroke="#FFFFFF" strokeWidth={1.5} />
                        <SvgText x={58} y={18} textAnchor="middle" fill={palette.textSecondary} fontSize={10} fontWeight="700">
                          {`Apex ${Math.round(shot.apexHeightM)}m`}
                        </SvgText>
                      </Svg>
                    ) : null}
                  </View>
                </KinetraCard>
              ) : null}

              {showImpactFace ? (
                <KinetraCard>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                      Zone d'impact face de club
                    </Text>
                    <Text style={[styles.customizeText, { color: !isVideoOnly && devices.imu ? palette.cobaltPrimary : palette.textMuted }]}>
                      {!isVideoOnly && devices.imu
                        ? `${shot.strikeLocation === "center" ? "Centre" : shot.strikeLocation === "toe" ? "Pointe" : "Talon"} (${shot.strikeOffsetMm >= 0 ? "+" : ""}${shot.strikeOffsetMm} mm)`
                        : "Vidéo seule · Capteur requis"}
                    </Text>
                  </View>
                  <Svg viewBox="0 0 320 64" width="100%" height={64} opacity={!isVideoOnly && devices.imu ? 1 : 0.35}>
                    <Rect
                      x={64}
                      y={6}
                      width={192}
                      height={52}
                      rx={11}
                      fill={isDark ? "#111318" : "#F1F5F9"}
                      stroke={palette.hairlineStrong}
                      strokeWidth={1.5}
                    />
                    <Line x1={84} y1={20} x2={236} y2={20} stroke={palette.hairline} />
                    <Line x1={84} y1={32} x2={236} y2={32} stroke={palette.hairline} />
                    <Line x1={84} y1={44} x2={236} y2={44} stroke={palette.hairline} />
                    <Circle
                      cx={160}
                      cy={32}
                      r={14}
                      fill={palette.cobaltSurface}
                      stroke={palette.cobaltPrimary}
                      strokeWidth={1.5}
                      strokeDasharray="3 3"
                    />
                    {!isVideoOnly && devices.imu ? (
                      <Circle
                        cx={Math.max(82, Math.min(238, 160 + shot.strikeOffsetMm * 4.2))}
                        cy={Math.max(14, Math.min(50, 32 - shot.strikeVerticalMm * 2.2))}
                        r={6.5}
                        fill="#FF5A1F"
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      />
                    ) : null}
                    <SvgText x={14} y={36} fill={palette.textSecondary} fontSize={9.5} fontWeight="700">
                      TALON
                    </SvgText>
                    <SvgText x={264} y={36} fill={palette.textSecondary} fontSize={9.5} fontWeight="700">
                      POINTE
                    </SvgText>
                  </Svg>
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
    </View>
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
  stepPill: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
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

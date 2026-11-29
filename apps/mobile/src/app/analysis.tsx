import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { buildGuardedCoachV2Text, runRealSessionCoachV1 } from "../domain/coach-adapter.ts";
import { useKinetra } from "../state/kinetra-store.tsx";
import {
  KinetraCard,
  MetricTile,
  ProvenanceBadge,
  SegmentedBar,
} from "../components/kinetra-ui.tsx";
import { KinetraScreenBackdrop } from "../components/screen-backdrop.tsx";

export default function AnalysisScreen() {
  const {
    resolvedTheme,
    shots,
    drySwings,
    devices,
    coachEngineMode,
    setCoachEngineMode,
  } = useKinetra();
  const { palette, spacing, radius } = resolvedTheme;
  const [openQaIdx, setOpenQaIdx] = useState<number | null>(null);

  const report = useMemo(
    () => runRealSessionCoachV1("active-session", shots, drySwings, devices),
    [shots, drySwings, devices]
  );

  const v2 = useMemo(() => buildGuardedCoachV2Text(report), [report]);
  const summary = report.practice_session_summary;
  const focuses = [report.primary_focus, report.secondary_focus].filter(Boolean);

  if (!summary || summary.total_ball_strikes === 0) {
    return (
      <View style={[styles.emptyBox, { backgroundColor: palette.appBg }]}>
        <KinetraScreenBackdrop variant="inner" />
        <Text style={{ color: palette.textSecondary }}>
          Enregistrez au moins un coup pour afficher le bilan de séance.
        </Text>
      </View>
    );
  }

  const shotsWithBall = shots.filter((s) => s.telemetryMode !== "video_only" && s.carryDistanceM > 0);
  const totalCenterPct = shotsWithBall.length
    ? Math.round(
        (shotsWithBall.filter((s) => s.strikeLocation === "center").length / shotsWithBall.length) * 100
      )
    : null;
  const avgTempo =
    shots.reduce((acc, s) => acc + s.tempoRatio, 0) / Math.max(1, shots.length);
  const avgCarry = shotsWithBall.length
    ? Math.round(
        shotsWithBall.reduce((acc, s) => acc + s.carryDistanceM, 0) / shotsWithBall.length
      )
    : null;
  const avgDispersion = shotsWithBall.length
    ? shotsWithBall.reduce((acc, s) => acc + Math.abs(s.lateralDispersionM), 0) / shotsWithBall.length
    : null;
  const dryCnt = summary.ignored_dry_swings;

  return (
    <View style={{ flex: 1, backgroundColor: palette.appBg }}>
      <KinetraScreenBackdrop variant="inner" />
      <ScrollView
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 40 }}
      >
      <View style={styles.rowBetween}>
        <View>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Bilan de la séance</Text>
          <Text style={[styles.subText, { color: palette.textSecondary }]}>
            {summary.total_ball_strikes} coup{summary.total_ball_strikes > 1 ? "s" : ""} réel
            {summary.total_ball_strikes > 1 ? "s" : ""} · {dryCnt} essai{dryCnt > 1 ? "s" : ""} exclu
            {dryCnt > 1 ? "s" : ""}
          </Text>
        </View>
      </View>

      <SegmentedBar
        value={coachEngineMode}
        onChange={(m) => {
          setCoachEngineMode(m);
          setOpenQaIdx(null);
        }}
        options={[
          { value: "v1", label: "V1 Causal" },
          { value: "v2", label: "V2 IA Local" },
        ]}
      />

      {summary.total_ball_strikes < 5 ? (
        <View
          style={[
            styles.warnBanner,
            {
              backgroundColor: palette.signalSurface,
              borderColor: palette.signalAccent,
              borderRadius: radius.md,
            },
          ]}
        >
          <Text style={[styles.warnText, { color: palette.signalText }]}>
            Séance courte ({summary.total_ball_strikes} coups) : tendances « Estimé » consolidées
            dès 5 coups réels.
          </Text>
        </View>
      ) : null}

      {/* Full 2x2 Session KPIs matching validated prototype */}
      <View style={styles.gridWrap}>
        <MetricTile
          label="Frappes centrées"
          value={totalCenterPct !== null ? `${totalCenterPct}` : "—"}
          unit={totalCenterPct !== null ? "%" : ""}
          sub="Cible > 65 %"
          mode={totalCenterPct !== null ? "estimated" : "unavailable"}
        />
        <MetricTile
          label="Tempo moyen"
          value={`${avgTempo.toFixed(1)}:1`}
          sub="Zone Tour 3.0:1"
          mode={devices.imu ? "precise" : "estimated"}
        />
        <MetricTile
          label="Portée moy."
          value={avgCarry !== null ? `${avgCarry}` : "—"}
          unit={avgCarry !== null ? "m" : ""}
          sub="Coups mesurés"
          mode={avgCarry !== null ? "precise" : "unavailable"}
        />
        <MetricTile
          label="Dispersion moy."
          value={avgDispersion !== null ? `±${avgDispersion.toFixed(1)}` : "—"}
          unit={avgDispersion !== null ? "m" : ""}
          sub="Écart latéral"
          mode={avgDispersion !== null ? "precise" : "unavailable"}
        />
      </View>

      {/* Optional V2 Guarded Debrief */}
      {coachEngineMode === "v2" ? (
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
            Débrief Coach V2 · 100 % Hors-ligne (sur JSON V1)
          </Text>
          <Text style={[styles.v2Body, { color: palette.textPrimary }]}>{v2.summary}</Text>
          <View style={{ gap: 6 }}>
            {v2.questions.map((qa, idx) => (
              <View key={qa.q} style={{ gap: 4 }}>
                <Pressable
                  onPress={() => setOpenQaIdx(openQaIdx === idx ? null : idx)}
                  style={[
                    styles.qaBtn,
                    {
                      backgroundColor: palette.panelSurface,
                      borderColor: openQaIdx === idx ? palette.cobaltPrimary : palette.hairline,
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

      {/* Max 2 Session Priorities (REQ-COACH-002) */}
      <Text style={[styles.groupTitle, { color: palette.textSecondary }]}>
        PRIORITÉS COACH (MAX 2 CHANTIERS)
      </Text>

      {focuses.length === 0 ? (
        <KinetraCard accent="cobalt">
          <Text style={[styles.cardHeadline, { color: palette.textPrimary }]}>
            Aucun défaut majeur détecté sur cette séance
          </Text>
          <Text style={[styles.subText, { color: palette.textSecondary }]}>
            {summary.biggest_blocker_fr}
          </Text>
        </KinetraCard>
      ) : (
        focuses.map((focus, idx) =>
          focus ? (
            <KinetraCard key={focus.fault_code} accent={idx === 0 ? "signal" : "cobalt"}>
              <View style={styles.rowBetween}>
                <Text
                  style={[
                    styles.groupTitle,
                    { color: idx === 0 ? palette.signalText : palette.cobaltPrimary },
                  ]}
                >
                  {idx === 0 ? "PRIORITÉ #1" : "PRIORITÉ #2"} · SCORE {focus.priority_score}/100
                </Text>
                <ProvenanceBadge
                  mode={
                    focus.provenance.accuracy_mode === "PRECISE_MEASURED"
                      ? "precise"
                      : "estimated"
                  }
                />
              </View>
              <Text style={[styles.cardHeadline, { color: palette.textPrimary }]}>
                {focus.title_fr}
              </Text>
              <Text style={[styles.bodyText, { color: palette.textSecondary }]}>
                {focus.root_cause_explanation_fr}
              </Text>
              <Text style={[styles.bodyText, { color: palette.textPrimary, fontWeight: "700" }]}>
                Drill : {focus.recommended_drill_fr}
              </Text>
              <Text style={[styles.subText, { color: palette.cobaltPrimary }]}>
                Objectif mesurable : {focus.measurable_success_target_fr}
              </Text>
            </KinetraCard>
          ) : null
        )
      )}

      {/* Per-Club Breakdown */}
      <Text style={[styles.groupTitle, { color: palette.textSecondary }]}>
        SYNTHÈSE PAR CLUB ({summary.per_club_stats.length})
      </Text>

      {summary.per_club_stats.map((club) => (
        <KinetraCard key={club.club_id}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardHeadline, { color: palette.textPrimary }]}>
              {club.club_label}
            </Text>
            <Text style={[styles.subText, { color: palette.textSecondary }]}>
              {club.shots_count} coup{club.shots_count > 1 ? "s" : ""}
            </Text>
          </View>
          <View style={styles.clubKpiRow}>
            <View style={[styles.clubKpi, { backgroundColor: palette.panelElevated, borderRadius: radius.sm }]}>
              <Text style={[styles.kpiVal, { color: palette.textPrimary }]}>
                {Math.round(club.mean_carry_m)} m
              </Text>
              <Text style={[styles.kpiLbl, { color: palette.textSecondary }]}>Portée moy.</Text>
            </View>
            <View style={[styles.clubKpi, { backgroundColor: palette.panelElevated, borderRadius: radius.sm }]}>
              <Text style={[styles.kpiVal, { color: palette.textPrimary }]}>
                {club.mean_tempo_ratio.toFixed(1)}:1
              </Text>
              <Text style={[styles.kpiLbl, { color: palette.textSecondary }]}>Tempo</Text>
            </View>
            <View style={[styles.clubKpi, { backgroundColor: palette.panelElevated, borderRadius: radius.sm }]}>
              <Text style={[styles.kpiVal, { color: palette.textPrimary }]}>
                {club.center_strike_rate_pct}%
              </Text>
              <Text style={[styles.kpiLbl, { color: palette.textSecondary }]}>Centré</Text>
            </View>
          </View>
        </KinetraCard>
      ))}

      {/* Fatigue Drift Card */}
      <KinetraCard accent={summary.fatigue_drift.detected ? "signal" : undefined}>
        <View style={styles.rowBetween}>
          <Text style={[styles.cardHeadline, { color: palette.textPrimary }]}>
            Analyse fatigue (Début vs Fin)
          </Text>
          <ProvenanceBadge mode="precise" />
        </View>
        <Text style={[styles.bodyText, { color: palette.textSecondary }]}>
          {summary.fatigue_drift.summary_fr}
        </Text>
      </KinetraCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyBox: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 18, fontWeight: "800" },
  subText: { fontSize: 12, fontWeight: "500" },
  warnBanner: { padding: 12, borderWidth: 1 },
  warnText: { fontSize: 12, fontWeight: "700", lineHeight: 17 },
  gridWrap: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  groupTitle: { fontSize: 11, fontWeight: "800", letterSpacing: 0.5, marginTop: 4 },
  cardHeadline: { fontSize: 15, fontWeight: "800" },
  bodyText: { fontSize: 13, lineHeight: 19 },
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
  qaA: { fontSize: 12, lineHeight: 17, paddingHorizontal: 8 },
  clubKpiRow: { flexDirection: "row", gap: 8 },
  clubKpi: { flex: 1, paddingVertical: 10, alignItems: "center" },
  kpiVal: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  kpiLbl: { fontSize: 10.5, fontWeight: "600", marginTop: 2 },
});

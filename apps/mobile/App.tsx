import React, { useState, useMemo } from "react";
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  Pressable,
  StyleSheet,
} from "react-native";
import { colors, spacing, radius, type, getToneColors, type TelemetryTone } from "./src/theme/index.ts";
import {
  INITIAL_SHOT_TELEMETRY,
  KINETRA_BAG_14_CLUBS,
  type ShotTelemetry,
} from "./src/data/telemetryPresets.ts";

type ActiveTab = "telemetry" | "flight" | "sensor";

export default function KinetraMobileApp() {
  const [shots, setShots] = useState<ShotTelemetry[]>(INITIAL_SHOT_TELEMETRY);
  const [selectedShotId, setSelectedShotId] = useState<string>(INITIAL_SHOT_TELEMETRY[0].id);
  const [activeTab, setActiveTab] = useState<ActiveTab>("telemetry");
  const [unitSpeed, setUnitSpeed] = useState<"mph" | "kmh">("mph");
  const [ballNormMode, setBallNormMode] = useState<"as_recorded" | "tour_norm">("as_recorded");
  const [mountOffsetDeg, setMountOffsetDeg] = useState<number>(3.4);

  const activeShot = useMemo(
    () => shots.find((s) => s.id === selectedShotId) ?? shots[0],
    [shots, selectedShotId]
  );

  const activeClub = useMemo(
    () =>
      KINETRA_BAG_14_CLUBS.find((c) => c.slotId === activeShot.clubSlotId) ??
      KINETRA_BAG_14_CLUBS[6],
    [activeShot]
  );

  const displayedCarry =
    ballNormMode === "tour_norm" ? activeShot.tourNormalizedCarryM : activeShot.carryDistanceM;

  const smashTone: TelemetryTone =
    activeShot.smashFactor >= activeClub.targetSmash - 0.02
      ? "optimal"
      : activeShot.smashFactor >= activeClub.targetSmash - 0.07
        ? "caution"
        : "alert";

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Sensor & Auto-ID Bar */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brandTitle}>KINETRA TELEMETRY</Text>
          <Text style={styles.sensorStatus}>
            XIAO BLE 400Hz · Slot #{activeClub.slotId} ({activeClub.gpioBits}) · {activeClub.name}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Changer unité de vitesse"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={() => setUnitSpeed((u) => (u === "mph" ? "kmh" : "mph"))}
          style={({ pressed }) => [styles.unitPill, { opacity: pressed ? 0.72 : 1 }]}
        >
          <Text style={styles.unitPillText}>{unitSpeed.toUpperCase()}</Text>
        </Pressable>
      </View>

      {/* Shot Selector Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shotSelectorRow}
      >
        {shots.map((shot) => {
          const isSelected = shot.id === activeShot.id;
          return (
            <Pressable
              key={shot.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => setSelectedShotId(shot.id)}
              style={({ pressed }) => [
                styles.shotChip,
                isSelected && styles.shotChipSelected,
                { opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <Text style={[styles.shotChipBadge, isSelected && styles.shotChipBadgeSelected]}>
                {shot.badge}
              </Text>
              <Text style={styles.shotChipCarry}>{shot.carryDistanceM.toFixed(1)} m</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Main Content Scroll */}
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {activeTab === "telemetry" && (
          <>
            {/* Hero Carry & Ball Normalization Card */}
            <View style={styles.heroCard}>
              <View style={styles.heroHeaderRow}>
                <View>
                  <Text style={styles.heroEyebrow}>PORTÉE MESURÉE (CARRY)</Text>
                  <View style={styles.heroValueRow}>
                    <Text style={styles.heroNumber}>{displayedCarry.toFixed(1)}</Text>
                    <Text style={styles.heroUnit}>m</Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    setBallNormMode((m) => (m === "as_recorded" ? "tour_norm" : "as_recorded"))
                  }
                  style={({ pressed }) => [
                    styles.ballNormButton,
                    ballNormMode === "tour_norm" && styles.ballNormButtonActive,
                    { opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <Text style={styles.ballNormText}>
                    {ballNormMode === "tour_norm" ? "BALLE TOUR (100%)" : "BALLE PRACTICE (88%)"}
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.heroSubtext}>
                Total estimé : {activeShot.totalDistanceM.toFixed(1)} m · Apex :{" "}
                {activeShot.apexHeightM.toFixed(1)} m · Forme : {activeShot.shotShape}
              </Text>
            </View>

            {/* Primary 2x3 Ball & Club Delivery Metrics Grid */}
            <View style={styles.metricsGrid}>
              <MetricTile
                label="Vitesse Club"
                value={
                  unitSpeed === "mph"
                    ? activeShot.clubSpeedMph.toFixed(1)
                    : activeShot.clubSpeedKmh.toFixed(1)
                }
                unit={unitSpeed}
                subValue={`Tempo ${activeShot.tempoRatio.toFixed(2)}:1`}
                tone="vector"
              />
              <MetricTile
                label="Vitesse Balle"
                value={
                  unitSpeed === "mph"
                    ? activeShot.ballSpeedMph.toFixed(1)
                    : activeShot.ballSpeedKmh.toFixed(1)
                }
                unit={unitSpeed}
                subValue={`Départ +${activeShot.launchAngleDeg.toFixed(1)}°`}
                tone="optimal"
              />
              <MetricTile
                label="Smash Factor"
                value={activeShot.smashFactor.toFixed(2)}
                unit="ratio"
                subValue={`Cible ${activeClub.targetSmash.toFixed(2)}`}
                tone={smashTone}
              />
              <MetricTile
                label="Backspin"
                value={String(activeShot.backspinRpm)}
                unit="rpm"
                subValue={`Cible ${activeClub.targetSpinRpm} rpm`}
                tone={
                  Math.abs(activeShot.backspinRpm - activeClub.targetSpinRpm) <= 800
                    ? "optimal"
                    : "caution"
                }
              />
              <MetricTile
                label="Chemin (Path)"
                value={`${activeShot.clubPathDeg > 0 ? "+" : ""}${activeShot.clubPathDeg.toFixed(1)}°`}
                unit={activeShot.clubPathDeg >= 0 ? "Int-Ext" : "Ext-Int"}
                subValue={`Attaque ${activeShot.attackAngleDeg.toFixed(1)}°`}
                tone={Math.abs(activeShot.clubPathDeg) <= 3.0 ? "optimal" : "caution"}
              />
              <MetricTile
                label="Angle Face"
                value={`${activeShot.faceAngleDeg > 0 ? "+" : ""}${activeShot.faceAngleDeg.toFixed(1)}°`}
                unit={`F2P ${activeShot.faceToPathDeg > 0 ? "+" : ""}${activeShot.faceToPathDeg.toFixed(1)}°`}
                subValue={`Loft dyn. ${activeShot.dynamicLoftDeg.toFixed(1)}°`}
                tone={Math.abs(activeShot.faceAngleDeg) <= 2.0 ? "optimal" : "caution"}
              />
            </View>

            {/* Metric Insight Banner */}
            <View style={styles.insightBox}>
              <Text style={styles.insightTitle}>SYNTHÈSE TÉLÉMÉTRIQUE</Text>
              <Text style={styles.insightBody}>{activeShot.metricInsight}</Text>
            </View>
          </>
        )}

        {activeTab === "flight" && (
          <View style={styles.heroCard}>
            <Text style={styles.heroEyebrow}>TRAJECTOIRE BALISTIQUE 3D RK4 MAGNUS</Text>
            <Text style={styles.insightBody}>
              Portée : {activeShot.carryDistanceM} m · Apex : {activeShot.apexHeightM} m ·
              Dispersion latérale : {activeShot.lateralDispersionM > 0 ? "+" : ""}
              {activeShot.lateralDispersionM} m ({activeShot.flightTimeS} s)
            </Text>
          </View>
        )}

        {activeTab === "sensor" && (
          <View style={styles.heroCard}>
            <Text style={styles.heroEyebrow}>ÉTALONNAGE EMBASE & AUTO-ID 14 CLUBS</Text>
            <Text style={styles.insightBody}>
              Décalage axial mesuré : +{mountOffsetDeg.toFixed(1)}° (Auto-compensé par matrice de
              rotation gravitaire REQ-IMU-010, seuil ±12.0°).
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Bottom Tab Navigation (<= 5 tabs per ui-ux-pro-max rule #9) */}
      <View style={styles.bottomNav}>
        {(
          [
            { key: "telemetry", label: "Métriques" },
            { key: "flight", label: "Trajectoire & Face" },
            { key: "sensor", label: "Sac & Capteur" },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [
                styles.navTab,
                active && styles.navTabActive,
                { opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <Text style={[styles.navTabText, active && styles.navTabTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

function MetricTile({
  label,
  value,
  unit,
  subValue,
  tone,
}: {
  label: string;
  value: string;
  unit: string;
  subValue: string;
  tone: TelemetryTone;
}) {
  const palette = getToneColors(tone);
  return (
    <View style={[styles.metricTile, { borderColor: palette.border }]}>
      <Text style={type.metricLabel}>{label}</Text>
      <View style={styles.metricValueRow}>
        <Text style={[type.primaryMetric, { color: palette.fg }]}>{value}</Text>
        <Text style={type.unitLabel}>{unit}</Text>
      </View>
      <Text style={type.caption}>{subValue}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.carbonBg,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.panelSurface,
  },
  brandTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  sensorStatus: {
    color: colors.turfOptimal,
    fontSize: 11,
    marginTop: 2,
  },
  unitPill: {
    backgroundColor: colors.panelElevated,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  unitPillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "600",
  },
  shotSelectorRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  shotChip: {
    backgroundColor: colors.panelSurface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    marginRight: spacing.sm,
  },
  shotChipSelected: {
    backgroundColor: colors.turfOptimalSurface,
    borderColor: colors.turfOptimal,
  },
  shotChipBadge: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: "700",
  },
  shotChipBadgeSelected: {
    color: colors.turfOptimal,
  },
  shotChipCarry: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 2,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  heroCard: {
    backgroundColor: colors.panelSurface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    marginBottom: spacing.md,
  },
  heroHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  heroEyebrow: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.8,
  },
  heroValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  heroNumber: {
    ...type.heroMetric,
    color: colors.turfOptimal,
  },
  heroUnit: {
    color: colors.textSecondary,
    fontSize: 18,
    fontWeight: "600",
  },
  heroSubtext: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: spacing.sm,
  },
  ballNormButton: {
    backgroundColor: colors.panelElevated,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.amberCaution,
  },
  ballNormButtonActive: {
    borderColor: colors.turfOptimal,
    backgroundColor: colors.turfOptimalSurface,
  },
  ballNormText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: "700",
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  metricTile: {
    width: "48.5%",
    backgroundColor: colors.panelSurface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  metricValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.xs,
    marginVertical: spacing.xs,
  },
  insightBox: {
    backgroundColor: colors.panelElevated,
    borderRadius: radius.md,
    padding: spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.cyanVector,
  },
  insightTitle: {
    color: colors.cyanVector,
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 4,
  },
  insightBody: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  bottomNav: {
    flexDirection: "row",
    backgroundColor: colors.panelSurface,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  navTab: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: "center",
    borderRadius: radius.md,
  },
  navTabActive: {
    backgroundColor: colors.turfOptimalSurface,
  },
  navTabText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  navTabTextActive: {
    color: colors.turfOptimal,
  },
});

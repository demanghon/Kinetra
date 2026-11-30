import React, { useEffect, useRef } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Gyroscope } from "expo-sensors";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { KINETRA_BAG_14_CLUBS } from "../data/telemetryPresets.ts";
import { useKinetra } from "../state/kinetra-store.tsx";
import {
  ActionButton,
  KinetraCard,
  MetricTile,
  ProvenanceBadge,
  SegmentedBar,
} from "../components/kinetra-ui.tsx";
import { KinetraScreenBackdrop } from "../components/screen-backdrop.tsx";

export default function SessionScreen() {
  const {
    resolvedTheme,
    activeClubSlot,
    cameraPlacement,
    detectedAngle,
    setDetectedAngle,
    calibrationTilt,
    screenDisplayMode,
    setScreenDisplayMode,
    cueFlashEnabled,
    setCueFlashEnabled,
    isBlackoutActive,
    sessionPaused,
    pauseReason,
    pauseSession,
    resumeSession,
    shots,
    drySwings,
    recordNewShot,
    devices,
    ballType,
  } = useKinetra();

  const { palette, spacing, radius } = resolvedTheme;
  const activeClub =
    KINETRA_BAG_14_CLUBS.find((c) => c.slotId === activeClubSlot) ?? KINETRA_BAG_14_CLUBS[6];
  const lastShot = shots[0];
  const movedCooldownRef = useRef<number>(0);

  // Safe native keep-awake (no crash on web / fast unmount)
  useEffect(() => {
    if (Platform.OS === "web") return;
    let mounted = true;
    activateKeepAwakeAsync("kinetra-session").catch(() => {});
    return () => {
      if (mounted) {
        mounted = false;
        deactivateKeepAwake("kinetra-session").catch(() => {});
      }
    };
  }, []);

  // Safe hardware Gyroscope: detect phone pickup off tripod -> Smart Auto-Pause
  useEffect(() => {
    if (Platform.OS === "web") return;
    let sub: { remove: () => void } | null = null;
    let active = true;

    (async () => {
      try {
        const ok = await Gyroscope.isAvailableAsync();
        if (!active || !ok) return;
        Gyroscope.setUpdateInterval(200);
        sub = Gyroscope.addListener(({ x, y, z }) => {
          const mag = Math.sqrt(x * x + y * y + z * z);
          const now = Date.now();
          if (mag > 2.2 && !sessionPaused && now - movedCooldownRef.current > 4000) {
            movedCooldownRef.current = now;
            pauseSession("tripod_moved");
          }
        });
      } catch {
        // Ignore on sensorless devices
      }
    })();

    return () => {
      active = false;
      sub?.remove();
    };
  }, [sessionPaused, pauseSession]);

  // Real OLED Blackout Mode (when Rear Camera + Auto/Off + not paused)
  if (isBlackoutActive) {
    return (
      <View style={styles.oledRoot}>
        <View style={styles.oledTop}>
          <View style={styles.oledLiveRow}>
            <View style={styles.oledDot} />
            <Text style={styles.oledTopText}>ENREGISTREMENT ACTIF</Text>
          </View>
          <Text style={styles.oledTopText}>
            {activeClub.code} · {detectedAngle === "face_on" ? "Face-On" : "DTL"}
          </Text>
        </View>

        <View style={styles.oledCenter}>
          <Text style={styles.oledCount}>{String(shots.length).padStart(2, "0")}</Text>
          <Text style={styles.oledSub}>Coups enregistrés (contact balle)</Text>
          <Text style={styles.oledHint}>
            Mode Écran Noir OLED · Prendre le téléphone en main met en pause automatiquement
          </Text>
        </View>

        <View style={styles.oledBottom}>
          <View style={styles.oledQuickRow}>
            <Pressable
              onPress={() => recordNewShot({ isDrySwing: false })}
              style={styles.oledActionBtn}
            >
              <Text style={styles.oledBtnText}>+ Capturer frappe</Text>
            </Pressable>
            <Pressable
              onPress={() => recordNewShot({ isDrySwing: true })}
              style={styles.oledActionBtn}
            >
              <Text style={styles.oledBtnText}>+ Coup d'essai</Text>
            </Pressable>
          </View>
          <View style={styles.oledQuickRow}>
            <Pressable
              onPress={() => setScreenDisplayMode("on")}
              style={[styles.oledActionBtn, { borderColor: "rgba(56,189,248,0.45)" }]}
            >
              <Text style={[styles.oledBtnText, { color: "#BAE6FD" }]}>
                Garder écran allumé
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setCueFlashEnabled(!cueFlashEnabled)}
              style={[
                styles.oledActionBtn,
                {
                  borderColor: cueFlashEnabled
                    ? "rgba(255,122,47,0.65)"
                    : "rgba(255,255,255,0.18)",
                },
              ]}
            >
              <Text
                style={[
                  styles.oledBtnText,
                  { color: cueFlashEnabled ? "#FDBA74" : "rgba(148,163,184,0.72)" },
                ]}
              >
                Flash LED : {cueFlashEnabled ? "Activé" : "Coupé"}
              </Text>
            </Pressable>
          </View>
          <Pressable
            onPress={() => pauseSession("manual")}
            style={[styles.oledActionBtn, { borderColor: "#38BDF8" }]}
          >
            <Text style={[styles.oledBtnText, { color: "#E0F2FE" }]}>
              Réveiller l'écran &amp; mettre en pause
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const carryVal = lastShot
    ? Math.round(ballType === "range_ball" ? lastShot.tourNormalizedCarryM : lastShot.carryDistanceM)
    : 0;

  return (
    <View style={{ flex: 1, backgroundColor: palette.appBg }}>
      <KinetraScreenBackdrop variant="inner" />
      <ScrollView
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 36 }}
      >
      {/* Pause Banner (Manual vs Tripod Moved) */}
      {sessionPaused ? (
        <KinetraCard accent={pauseReason === "tripod_moved" ? "signal" : "cobalt"}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.pauseTitle, { color: palette.textPrimary }]}>
                {pauseReason === "tripod_moved"
                  ? "Téléphone déplacé · Pause intelligente"
                  : "Pause manuelle active"}
              </Text>
              <Text style={[styles.pauseSub, { color: palette.textSecondary }]}>
                {pauseReason === "tripod_moved"
                  ? "Le gyroscope du Pixel 9 Pro a détecté un mouvement : reposez-le sur le trépied ou recalibrez."
                  : "La capture reste en pause jusqu'à votre clic sur Reprendre."}
              </Text>
            </View>
          </View>

          <View style={styles.twoCol}>
            <ActionButton
              title="Reprendre"
              icon="play"
              variant="signal"
              style={{ flex: 1 }}
              onPress={resumeSession}
            />
            <ActionButton
              title="Recalibrer AR"
              icon="camera-retake-outline"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => router.push("/calibrate")}
            />
          </View>
        </KinetraCard>
      ) : null}

      {/* Live Status Strip */}
      <View
        style={[
          styles.statusPill,
          {
            backgroundColor: palette.panelSurface,
            borderColor: palette.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.rowCenter}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: sessionPaused ? palette.signalAccent : palette.cobaltPrimary },
            ]}
          />
          <Text style={[styles.statusText, { color: palette.textPrimary }]}>
            {sessionPaused
              ? `En pause · ${shots.length} coups`
              : calibrationTilt.autoCorrected
                ? "Prêt · Niveau auto-corrigé"
                : "Prêt · Auto-capture contact balle"}
          </Text>
        </View>
        <Pressable
          onPress={() => setDetectedAngle(detectedAngle === "face_on" ? "dtl" : "face_on")}
          style={{ paddingHorizontal: 8, paddingVertical: 3 }}
        >
          <Text style={[styles.statusMeta, { color: palette.cobaltPrimary }]}>
            {activeClub.code} · {detectedAngle === "face_on" ? "Face-On ⇄" : "DTL ⇄"}
          </Text>
        </Pressable>
      </View>

      {/* Screen Display & Silent LED Signal Policy (Auto / On / Off + Flash LED) */}
      <KinetraCard>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>
            ÉCRAN &amp; SIGNAL PENDANT LA CAPTURE
          </Text>
          <Text style={[styles.statusMeta, { color: palette.cobaltPrimary }]}>
            {cameraPlacement === "rear" ? "Arrière 120" : cameraPlacement === "front" ? "Frontale 60" : "IMU"}
          </Text>
        </View>
        <SegmentedBar
          value={screenDisplayMode}
          onChange={setScreenDisplayMode}
          options={[
            { value: "auto", label: cameraPlacement === "rear" ? "Auto (Noir)" : "Auto (Allumé)" },
            { value: "on", label: "Allumé" },
            { value: "off", label: "Noir OLED" },
          ]}
        />
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: cueFlashEnabled }}
          onPress={() => setCueFlashEnabled(!cueFlashEnabled)}
          style={({ pressed }) => [
            styles.ledToggleRow,
            {
              backgroundColor: cueFlashEnabled ? palette.signalSurface : palette.panelElevated,
              borderColor: cueFlashEnabled ? palette.signalAccent : palette.hairline,
              borderRadius: radius.md,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <View style={[styles.rowCenter, { flex: 1 }]}>
            <MaterialCommunityIcons
              name={cueFlashEnabled ? "flash" : "flash-off"}
              size={18}
              color={cueFlashEnabled ? palette.signalAccent : palette.textMuted}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.ledToggleTitle, { color: palette.textPrimary }]}>
                Flash LED silencieux
              </Text>
              <Text style={[styles.ledToggleSub, { color: palette.textSecondary }]}>
                Bref éclair de confirmation au départ et à l'impact
              </Text>
            </View>
          </View>
          <Text
            style={[
              styles.ledToggleState,
              { color: cueFlashEnabled ? palette.signalText : palette.textMuted, flexShrink: 0 },
            ]}
          >
            {cueFlashEnabled ? "Activé" : "Coupé"}
          </Text>
        </Pressable>
      </KinetraCard>

      {/* Latest Shot Hero HUD */}
      {lastShot ? (
        <KinetraCard>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>
              DERNIER COUP · {lastShot.clubName.toUpperCase()}
            </Text>
            <ProvenanceBadge mode={devices.radar ? "precise" : devices.imu ? "estimated" : "unavailable"} />
          </View>
          <View style={styles.rowBetween}>
            <View>
              <View style={styles.heroValRow}>
                <Text style={[styles.heroCarry, { color: palette.textPrimary }]}>
                  {devices.imu || devices.radar ? carryVal : "—"}
                </Text>
                <Text style={[styles.heroUnit, { color: palette.textSecondary }]}>m</Text>
              </View>
              <Text style={[styles.heroShape, { color: palette.cobaltPrimary, marginLeft: 0 }]}>
                {lastShot.shotShape} · Apex {Math.round(lastShot.apexHeightM)} m
              </Text>
            </View>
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
                {`Apex ${Math.round(lastShot.apexHeightM)}m`}
              </SvgText>
            </Svg>
          </View>

          <View style={styles.gridWrap}>
            <MetricTile
              label="Vitesse club"
              value={lastShot.clubSpeedMph.toFixed(1)}
              unit="mph"
              sub={`${Math.round(lastShot.clubSpeedKmh)} km/h`}
              mode={devices.radar ? "precise" : devices.imu ? "estimated" : "unavailable"}
            />
            <MetricTile
              label="Smash Factor"
              value={lastShot.smashFactor.toFixed(2)}
              sub={lastShot.smashFactor >= 1.32 ? "Bon rendement" : "Contact perfectible"}
              mode={devices.radar ? "precise" : devices.imu ? "estimated" : "unavailable"}
            />
            <MetricTile
              label="Tempo"
              value={`${lastShot.tempoRatio.toFixed(1)}:1`}
              sub={`${lastShot.backswingMs}ms / ${lastShot.downswingMs}ms`}
              mode={devices.imu ? "precise" : "estimated"}
            />
            <MetricTile
              label="Dispersion"
              value={`${lastShot.lateralDispersionM >= 0 ? "+" : ""}${lastShot.lateralDispersionM.toFixed(1)}`}
              unit="m"
              sub={lastShot.lateralDispersionM < 0 ? "Gauche" : "Droite"}
              mode={devices.radar ? "precise" : devices.imu ? "estimated" : "unavailable"}
            />
          </View>

          <ActionButton
            title="Ouvrir la fiche du coup (Vidéo & Coach)"
            icon="clipboard-pulse-outline"
            variant="primary"
            onPress={() =>
              router.push({ pathname: "/shot/[id]", params: { id: lastShot.id } })
            }
          />
        </KinetraCard>
      ) : null}

      {/* Capture / Navigation Actions */}
      <View style={styles.twoCol}>
        <ActionButton
          title="Frappe réelle"
          icon="golf-tee"
          variant="signal"
          style={{ flex: 1 }}
          onPress={() => recordNewShot({ isDrySwing: false })}
        />
        <ActionButton
          title="Coup d'essai"
          icon="weather-windy"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => recordNewShot({ isDrySwing: true })}
        />
      </View>

      <View style={styles.twoCol}>
        <ActionButton
          title={`Historique (${shots.length})`}
          icon="format-list-bulleted"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => router.push("/history")}
        />
        <ActionButton
          title="Bilan séance"
          icon="chart-box-outline"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => router.push("/analysis")}
        />
      </View>

      {!sessionPaused ? (
        <ActionButton
          title="Mettre la séance en pause"
          icon="pause-circle-outline"
          variant="secondary"
          onPress={() => pauseSession("manual")}
        />
      ) : null}

      <Text style={[styles.hintFooter, { color: palette.textMuted }]}>
        {drySwings.length} coup{drySwings.length > 1 ? "s" : ""} d'essai isolé
        {drySwings.length > 1 ? "s" : ""} (non compté dans les stats).
      </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  oledRoot: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "space-between",
    padding: 24,
  },
  oledTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 12,
  },
  oledLiveRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  oledDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#FF5A1F" },
  oledTopText: { color: "rgba(226,232,240,0.65)", fontSize: 12, fontWeight: "700" },
  oledCenter: { alignItems: "center", gap: 8 },
  oledCount: {
    color: "rgba(248,250,252,0.82)",
    fontSize: 82,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  oledSub: { color: "rgba(148,163,184,0.7)", fontSize: 14, fontWeight: "600" },
  oledHint: {
    color: "rgba(148,163,184,0.45)",
    fontSize: 12,
    textAlign: "center",
    marginTop: 6,
  },
  oledBottom: { gap: 10, paddingBottom: 16 },
  oledQuickRow: { flexDirection: "row", gap: 10 },
  oledActionBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  oledBtnText: { color: "rgba(226,232,240,0.8)", fontSize: 13, fontWeight: "700" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
  },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  statusText: { fontSize: 13, fontWeight: "700" },
  statusMeta: { fontSize: 12, fontWeight: "800" },
  pauseTitle: { fontSize: 15, fontWeight: "800" },
  pauseSub: { fontSize: 12.5, marginTop: 3, lineHeight: 18 },
  sectionLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
  heroValRow: { flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" },
  heroCarry: { fontSize: 48, fontWeight: "800", fontVariant: ["tabular-nums"] },
  heroUnit: { fontSize: 18, fontWeight: "700" },
  heroShape: { fontSize: 13, fontWeight: "700", marginLeft: 6 },
  gridWrap: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  twoCol: { flexDirection: "row", gap: 10 },
  ledToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    gap: 10,
  },
  ledToggleTitle: { fontSize: 13, fontWeight: "700" },
  ledToggleSub: { fontSize: 11, marginTop: 1 },
  ledToggleState: { fontSize: 12, fontWeight: "800" },
  hintFooter: { fontSize: 11.5, textAlign: "center" },
});

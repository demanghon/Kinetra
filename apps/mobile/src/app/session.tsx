import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Gyroscope } from "expo-sensors";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useTestCapture } from "../state/test-capture-store.tsx";
import {
  ActionButton,
  KinetraCard,
  MetricTile,
  ProvenanceBadge,
  SegmentedBar,
} from "../components/kinetra-ui.tsx";
import { KinetraScreenBackdrop } from "../components/screen-backdrop.tsx";
import { SwingRecorder, type RecordingKind, type SwingRecorderHandle } from "../components/swing-recorder.tsx";
import { hasMetricScale } from "../domain/video-analysis.ts";
import { fmtMeasured } from "../domain/metric-catalog.ts";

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
    activeBagClub,
    golferProfile,
    ballType,
  } = useKinetra();

  const { palette, spacing, radius } = resolvedTheme;
  const activeClubCode = activeBagClub?.code ?? "—";
  const lastShot = shots[0];
  const recorderRef = useRef<SwingRecorderHandle>(null);
  const [recording, setRecording] = useState<RecordingKind>(null);
  const scaleOk = hasMetricScale(golferProfile);
  const facing = cameraPlacement === "front" ? "front" : "back";
  const testCapture = useTestCapture();
  const onClip = (clip: { uri: string; isDrySwing: boolean; startedAtMs: number; stoppedAtMs: number; hasAudio: boolean }) => {
    const shotId = `shot-${Date.now()}`;
    recordNewShot({ localVideoUri: clip.uri, isDrySwing: clip.isDrySwing, shotId }).catch(() => {});
    // Test mode only (ADR-0009): the clip also goes into a capture bundle; no-op otherwise.
    testCapture.registerVideo({ ...clip, shotId });
  };
  void activeClubSlot;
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
        <SwingRecorder
          ref={recorderRef}
          facing={facing}
          blackout
          disabled={sessionPaused || !activeBagClub}
          onClip={onClip}
          onRecordingChange={setRecording}
          accent="#FF5A1F"
        />
        <View style={styles.oledTop}>
          <View style={styles.oledLiveRow}>
            <View style={styles.oledDot} />
            <Text style={styles.oledTopText}>{recording ? "ENREGISTREMENT…" : "PRÊT À FILMER"}</Text>
          </View>
          <Text style={styles.oledTopText}>
            {activeClubCode} · {detectedAngle === "face_on" ? "Face-On" : "DTL"}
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
              onPress={() => recorderRef.current?.toggle("real")}
              style={[styles.oledActionBtn, recording === "real" && { borderColor: "#EF4444" }]}
            >
              <Text style={styles.oledBtnText}>{recording === "real" ? "■ Arrêter" : "+ Filmer frappe"}</Text>
            </Pressable>
            <Pressable
              onPress={() => recorderRef.current?.toggle("dry")}
              style={[styles.oledActionBtn, recording === "dry" && { borderColor: "#EF4444" }]}
            >
              <Text style={styles.oledBtnText}>{recording === "dry" ? "■ Arrêter" : "+ Coup d'essai"}</Text>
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
                : "Prêt à filmer"}
          </Text>
        </View>
        <Pressable
          onPress={() => setDetectedAngle(detectedAngle === "face_on" ? "dtl" : "face_on")}
          style={{ paddingHorizontal: 8, paddingVertical: 3 }}
        >
          <Text style={[styles.statusMeta, { color: palette.cobaltPrimary }]}>
            {activeClubCode} · {detectedAngle === "face_on" ? "Face-On ⇄" : "DTL ⇄"}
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

      {/* Latest Shot HUD — only what was actually measured (REQ-SYNC-014) */}
      {lastShot ? (
        <KinetraCard>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>
              DERNIER COUP · {lastShot.clubName.toUpperCase()}
            </Text>
            <ProvenanceBadge mode={lastShot.realMediaPipe ? "estimated" : "unavailable"} />
          </View>
          <Text style={[styles.pauseSub, { color: palette.textSecondary }]}>{lastShot.metricInsight}</Text>
          <View style={styles.gridWrap}>
            <MetricTile
              label="Tempo"
              value={lastShot.tempoRatio > 0 ? `${lastShot.tempoRatio.toFixed(1)}:1` : "—"}
              sub={lastShot.tempoRatio > 0 ? `${lastShot.backswingMs}ms / ${lastShot.downswingMs}ms` : "Non mesuré"}
              mode={lastShot.tempoRatio > 0 ? "estimated" : "unavailable"}
            />
            <MetricTile
              label={lastShot.cameraAngle === "face_on" ? "Transfert P7" : "Avancée bassin"}
              value={fmtMeasured(lastShot.cameraAngle === "face_on" ? lastShot.pelvicShiftCm : lastShot.earlyExtensionCm, 1)}
              unit="cm"
              sub={scaleOk ? "Échelle : votre taille" : "Taille requise"}
              mode={(lastShot.cameraAngle === "face_on" ? lastShot.pelvicShiftCm : lastShot.earlyExtensionCm) === null ? "unavailable" : "estimated"}
            />
            <MetricTile
              label="Stabilité tête"
              value={fmtMeasured(lastShot.headStabilityCm, 1)}
              unit="cm"
              sub="P1 → P7"
              mode={lastShot.headStabilityCm === null ? "unavailable" : "estimated"}
            />
            <MetricTile
              label="Vol de balle"
              value="—"
              sub="Capteur ou radar requis"
              mode="unavailable"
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

      {/* Real swing capture: camera clip → local MediaPipe analysis (height, handedness, bag club) */}
      <KinetraCard>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionLabel, { color: palette.textSecondary }]}>
            FILMER UN SWING · {activeBagClub ? activeBagClub.name.toUpperCase() : "AUCUN CLUB"}
          </Text>
          <Pressable onPress={() => router.push("/bag")}>
            <Text style={[styles.statusMeta, { color: scaleOk ? palette.cobaltPrimary : palette.signalAccent }]}>
              {scaleOk
                ? `Échelle ${golferProfile.heightCm} cm · ${golferProfile.handedness === "left" ? "gaucher" : "droitier"}`
                : "Taille non renseignée ›"}
            </Text>
          </Pressable>
        </View>
        {testCapture.testMode ? (
          <Pressable onPress={() => router.push("/test-capture")}>
            <Text style={[styles.statusMeta, { color: testCapture.mountConfirmed ? palette.cobaltPrimary : palette.signalAccent }]}>
              {testCapture.mountConfirmed
                ? `MODE TEST · séance ${testCapture.session.sessionId} · ${testCapture.queueSummary.pending + testCapture.queueSummary.waitingWifi} en attente d’envoi ›`
                : "MODE TEST · fixation du capteur à renseigner ›"}
            </Text>
          </Pressable>
        ) : null}
        {!scaleOk ? (
          <Text style={[styles.pauseSub, { color: palette.textSecondary }]}>
            Sans votre taille, l’analyse donne les angles et le tempo mais aucune mesure en cm. Renseignez-la dans
            Sac › Profil.
          </Text>
        ) : null}
        <SwingRecorder
          ref={recorderRef}
          facing={facing}
          blackout={false}
          disabled={sessionPaused || !activeBagClub}
          onClip={onClip}
          onRecordingChange={setRecording}
          accent={palette.cobaltPrimary}
        />
      </KinetraCard>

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

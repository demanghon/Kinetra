/**
 * One Series of the Bench Test (ADR-0011, REQ-SIM-009/010, REQ-SYNC-016):
 * prepare (sensor gate, club, camera setup, script) → calibrate when the view or the camera
 * changes → continuous Witness Video until « Terminer » → summary (validate or redo).
 * Live detections (sensor stream, phone detector) are not wired yet: tickets 09/10/13.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { useKeepAwake } from "expo-keep-awake";
import { File } from "expo-file-system";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useBench, type BenchSeriesRecord, type SeriesCalibration } from "../state/bench-store.tsx";
import { ActionButton, KinetraCard, SegmentedBar } from "../components/kinetra-ui.tsx";
import { BenchSensorCard, useSensorStatus } from "../components/bench-sensor-card.tsx";
import {
  CLUB_SLOT_LABEL,
  SERIES_SCRIPT,
  VIEW_LABEL,
  cameraLabel,
  clubsForSlot,
  findPlan,
  needsCalibration,
  seriesTitle,
} from "../domain/bench-plan.ts";
import { bundleDir, copyInto } from "../services/capture-storage.ts";
import { SensorStatusIcon } from "../components/sensor-status.tsx";

type Step = "prepare" | "record" | "summary";

function newSeriesId(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `SER-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

function fmtDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function BenchSeriesScreen() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const plan = findPlan(String(planId ?? ""));
  const k = useKinetra();
  const { palette } = k.resolvedTheme;
  const bench = useBench();
  const sensor = useSensorStatus();
  const tc = sensor.tc;

  const [step, setStep] = useState<Step>("prepare");
  const [override, setOverride] = useState(false);
  const candidates = useMemo(() => (plan ? clubsForSlot(plan.club, k.bagClubs) : []), [plan, k.bagClubs]);
  const [clubKey, setClubKey] = useState<string | null>(null);
  const club = candidates.find((c) => (c.clubId ?? String(c.slotId)) === clubKey) ?? candidates[0] ?? null;

  const last = bench.lastSetup && bench.lastSetup.sessionId === tc.session.sessionId ? bench.lastSetup : null;
  const mustCalibrate = plan ? needsCalibration(plan, last) : true;

  // Calibration round trip: remember the snapshot before opening the calibration screen.
  const awaitingCalibration = useRef<object | null>(null);
  const [calibration, setCalibration] = useState<SeriesCalibration | null>(null);

  // Recording state.
  const startedAtRef = useRef<number>(0);
  const sensorAtStartRef = useRef<BenchSeriesRecord["sensorAtStart"] | null>(null);
  const [result, setResult] = useState<{ uri: string | null; startedAt: number; endedAt: number; error: string | null; bytes: number | null } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (awaitingCalibration.current && awaitingCalibration.current !== k.calibrationTilt) {
        setCalibration({ snapshot: k.calibrationTilt, lens: k.cameraLens, measuredAt: new Date().toISOString(), inheritedFrom: null });
        awaitingCalibration.current = null;
        setStep("record");
      } else {
        awaitingCalibration.current = null;
      }
    }, [k.calibrationTilt, k.cameraLens])
  );

  if (!plan) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.appBg }]}>
        <Text style={{ color: palette.textPrimary, padding: 20 }}>Série inconnue.</Text>
      </SafeAreaView>
    );
  }

  const gateBlocked = !sensor.gate.ok && !override;
  const canStart = Boolean(club) && !gateBlocked;

  function start() {
    if (!plan) return;
    k.setCameraPlacement(plan.camera === "rear" ? "rear" : "front");
    k.setDetectedAngle(plan.view);
    sensorAtStartRef.current = {
      connected: sensor.connected,
      deviceName: sensor.ble?.deviceName ?? null,
      batteryMv: sensor.batteryMv,
      batteryPct: sensor.pct,
      streamMinutesLeft: sensor.minutes,
      startedAnyway: !sensor.gate.ok,
    };
    if (mustCalibrate) {
      awaitingCalibration.current = k.calibrationTilt;
      router.push({ pathname: "/calibrate", params: { next: "bench" } });
    } else {
      setCalibration(last?.calibration ? { ...last.calibration, inheritedFrom: last.seriesId } : null);
      setStep("record");
    }
  }

  function finish(res: { uri: string | null; startedAt: number; endedAt: number; error: string | null }) {
    let bytes: number | null = null;
    if (res.uri) {
      try {
        bytes = new File(res.uri).size ?? null;
      } catch {
        bytes = null;
      }
    }
    setResult({ ...res, bytes });
    setStep("summary");
  }

  function save(status: BenchSeriesRecord["status"]) {
    if (!plan || !result || !club) return;
    const seriesId = newSeriesId(new Date(result.startedAt));
    const record = (videoUri: string | null): BenchSeriesRecord => ({
      seriesId,
      planId: plan.id,
      sessionId: tc.session.sessionId,
      status,
      clubId: club.clubId ?? null,
      clubCode: club.code,
      clubName: club.name,
      view: plan.view,
      camera: plan.camera,
      requestedFps: plan.fps,
      startedAt: new Date(result.startedAt).toISOString(),
      endedAt: new Date(result.endedAt).toISOString(),
      videoUri,
      hasAudio: true,
      calibration,
      sensorAtStart: sensorAtStartRef.current ?? {
        connected: false, deviceName: null, batteryMv: null, batteryPct: null, streamMinutesLeft: null, startedAnyway: true,
      },
    });
    if (status === "validated" && result.uri) {
      copyInto(bundleDir(tc.session.sessionId, seriesId), result.uri, "video.mp4")
        .then((f) => bench.addSeries(record(f.uri)))
        .catch(() => bench.addSeries(record(result.uri)))
        .finally(() => router.back());
    } else {
      bench.addSeries(record(null));
      setResult(null);
      setStep("prepare");
    }
  }

  if (step === "record") {
    return <RecordStep facing={plan.camera === "rear" ? "back" : "front"} title={seriesTitle(plan)} lens={k.cameraLens} onFinish={finish} />;
  }

  const txt = { color: palette.textPrimary };
  const sub = { color: palette.textSecondary };

  return (
    <View style={[styles.root, { backgroundColor: palette.appBg }]}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={[styles.header, { backgroundColor: palette.headerBg, borderBottomColor: palette.hairline }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={10} onPress={() => router.back()} style={styles.iconBtn}>
            <MaterialCommunityIcons name="close" size={24} color={palette.textPrimary} />
          </Pressable>
          <Text style={[styles.title, txt]} numberOfLines={1}>
            {step === "summary" ? `Bilan · ${seriesTitle(plan)}` : seriesTitle(plan)}
          </Text>
          <SensorStatusIcon />
        </View>

        {step === "prepare" ? (
          <ScrollView contentContainerStyle={styles.body}>
            <BenchSensorCard />
            {!sensor.gate.ok ? (
              <Pressable accessibilityRole="button" onPress={() => setOverride((v) => !v)} hitSlop={8}>
                <Text style={[styles.note, { color: palette.signalText, textDecorationLine: "underline" }]}>
                  {override ? "✓ Départ forcé (enregistré avec la série)" : "Démarrer quand même"}
                </Text>
              </Pressable>
            ) : null}

            <KinetraCard>
              <Text style={[styles.section, txt]}>Club · {CLUB_SLOT_LABEL[plan.club]}</Text>
              {candidates.length === 0 ? (
                <>
                  <Text style={[styles.note, { color: palette.signalText }]}>Aucun club de ce type dans le sac.</Text>
                  <ActionButton title="Ouvrir Mon sac" icon="golf" variant="secondary" onPress={() => router.push("/bag")} />
                </>
              ) : (
                candidates.map((c) => {
                  const key = c.clubId ?? String(c.slotId);
                  const on = club && (club.clubId ?? String(club.slotId)) === key;
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: Boolean(on) }}
                      onPress={() => setClubKey(key)}
                      style={[styles.clubRow, { borderColor: on ? palette.cobaltPrimary : palette.hairline }]}
                    >
                      <MaterialCommunityIcons name={on ? "radiobox-marked" : "radiobox-blank"} size={20} color={on ? palette.cobaltPrimary : palette.textMuted} />
                      <View style={styles.flex}>
                        <Text style={[styles.label, txt]}>
                          {c.name} · {c.brand} {c.model}
                        </Text>
                        <Text style={[styles.note, { color: c.lengthMeasured ? palette.textSecondary : palette.signalText }]}>
                          {c.loftDeg}° · {c.lengthIn}″ {c.lengthMeasured ? "mesurée" : "catalogue, à mesurer"}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </KinetraCard>

            <KinetraCard>
              <Text style={[styles.section, txt]}>Caméra</Text>
              <Text style={[styles.label, txt]}>
                {VIEW_LABEL[plan.view]} · {cameraLabel(plan)}
              </Text>
              {plan.camera === "rear" ? (
                <SegmentedBar
                  value={k.cameraLens}
                  onChange={k.setCameraLens}
                  options={[
                    { value: "0.5x", label: "Objectif 0,5×" },
                    { value: "1x", label: "Objectif 1×" },
                  ]}
                />
              ) : null}
              <Text style={[styles.note, { color: mustCalibrate ? palette.signalText : palette.textSecondary }]}>
                {mustCalibrate
                  ? last
                    ? "La vue ou la caméra change : calibrage demandé."
                    : "Premier départ de la séance : calibrage demandé."
                  : "Même vue et même caméra que la série précédente : calibrage repris."}
              </Text>
              {plan.fps !== 60 ? (
                <Text style={[styles.note, sub]}>
                  La cadence {plan.fps === "max" ? "maximale" : `${plan.fps} i/s`} n’est pas encore réglable : la vidéo utilise la cadence par défaut de la caméra.
                </Text>
              ) : null}
            </KinetraCard>

            <KinetraCard>
              <Text style={[styles.section, txt]}>Script</Text>
              <View style={styles.script}>
                {SERIES_SCRIPT.map((kind, i) => (
                  <View
                    key={i}
                    style={[
                      styles.scriptCell,
                      kind === "ball_strike"
                        ? { backgroundColor: palette.cobaltPrimary }
                        : { borderWidth: 1.5, borderStyle: "dashed", borderColor: palette.cobaltPrimary },
                    ]}
                  >
                    <Text style={[styles.scriptText, { color: kind === "ball_strike" ? "#FFFFFF" : palette.cobaltPrimary }]}>
                      {kind === "ball_strike" ? "C" : "V"}
                    </Text>
                  </View>
                ))}
              </View>
              <Text style={[styles.note, sub]}>
                {plan.camera === "rear"
                  ? "Mémorisez-le : pendant la série, l’écran est hors de vue. Touchez « Terminer » à la fin."
                  : "C = coup, V = swing à vide. Touchez « Terminer » à la fin."}
              </Text>
            </KinetraCard>

            <ActionButton
              title={mustCalibrate ? "Calibrer puis démarrer" : "Démarrer la série"}
              icon={mustCalibrate ? "camera-iris" : "play"}
              disabled={!canStart}
              onPress={start}
            />
            {gateBlocked ? (
              <Text style={[styles.note, { color: palette.signalText, textAlign: "center" }]}>
                {sensor.gate.ok === false && sensor.gate.reason === "not_connected"
                  ? "Connectez le capteur pour démarrer."
                  : sensor.gate.ok === false && sensor.gate.reason === "battery_low"
                    ? "Rechargez le capteur pour démarrer."
                    : "En attente du niveau de batterie du capteur."}
              </Text>
            ) : null}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.body}>
            <KinetraCard>
              <View style={styles.stats}>
                <Stat n="10" label="script" color={palette.textPrimary} />
                <Stat n="—" label="capteur" color={palette.cobaltPrimary} />
                <Stat n="—" label="téléphone" color={palette.signalText} />
              </View>
              <Text style={[styles.note, sub]}>
                Les détections en direct (flux du capteur, détecteur vidéo) ne sont pas encore branchées : les compteurs et la frise viendront avec elles.
              </Text>
            </KinetraCard>
            <KinetraCard>
              <Text style={[styles.section, txt]}>Enregistré</Text>
              <Text style={[styles.note, sub]}>
                Durée {result ? fmtDuration(result.endedAt - result.startedAt) : "—"} · vidéo{" "}
                {result?.uri ? `${result.bytes != null ? `${(result.bytes / 1024 / 1024).toFixed(0)} Mo` : "enregistrée"}` : "absente"}
              </Text>
              {result?.error ? <Text style={[styles.note, { color: palette.signalText }]}>Erreur caméra : {result.error}</Text> : null}
              <Text style={[styles.note, sub]}>
                Club {club?.name ?? "—"} · capteur au départ{" "}
                {sensorAtStartRef.current?.connected ? `connecté, ${sensorAtStartRef.current.batteryPct ?? "?"} %` : "non connecté"}
                {sensorAtStartRef.current?.startedAnyway ? " · départ forcé" : ""}
              </Text>
              <Text style={[styles.note, sub]}>
                Calibrage{" "}
                {calibration
                  ? `${calibration.inheritedFrom ? "repris" : "fait"} · roulis ${calibration.snapshot.rollDeg.toFixed(1)}° · tangage ${calibration.snapshot.pitchDeg.toFixed(1)}°${calibration.snapshot.overridden ? " · ignoré" : ""}`
                  : "absent"}
              </Text>
            </KinetraCard>
            <ActionButton title="Valider la série" icon="check" disabled={!result?.uri} onPress={() => save("validated")} />
            <ActionButton title="Refaire la série" icon="restart" variant="secondary" onPress={() => save("discarded")} />
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  );
}

function RecordStep({
  facing,
  title,
  lens,
  onFinish,
}: {
  facing: "back" | "front";
  title: string;
  lens: "0.5x" | "1x";
  onFinish: (r: { uri: string | null; startedAt: number; endedAt: number; error: string | null }) => void;
}) {
  useKeepAwake();
  const camRef = useRef<CameraView>(null);
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [now, setNow] = useState(Date.now());
  const startedAt = useRef(0);
  const sensor = useSensorStatus();
  const rear = facing === "back";

  useEffect(() => {
    if (!camPerm?.granted) void requestCam();
    if (!micPerm?.granted) void requestMic();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!ready || recording) return;
    setRecording(true);
    startedAt.current = Date.now();
    camRef.current
      ?.recordAsync({ maxDuration: 30 * 60 })
      .then((v) => onFinish({ uri: v?.uri ?? null, startedAt: startedAt.current, endedAt: Date.now(), error: null }))
      .catch((e) => onFinish({ uri: null, startedAt: startedAt.current, endedAt: Date.now(), error: e instanceof Error ? e.message : String(e) }));
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={styles.recRoot}>
      {camPerm?.granted ? (
        <CameraView
          ref={camRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          mode="video"
          mute={!micPerm?.granted}
          zoom={rear && lens === "1x" ? 0.04 : 0}
          onCameraReady={() => setReady(true)}
        />
      ) : null}
      {rear ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#05080B" }]} /> : null}
      <SafeAreaView style={styles.recOverlay}>
        <View style={styles.recTop}>
          <View style={styles.recPill}>
            <View style={styles.recDot} />
            <Text style={styles.recPillText}>{recording ? "ENREGISTREMENT" : "PRÉPARATION…"}</Text>
          </View>
          <Text style={styles.recMeta}>{title}</Text>
        </View>
        {rear ? (
          <View>
            <Text style={styles.recClock}>{recording ? fmtDuration(now - startedAt.current) : "--:--"}</Text>
            <Text style={styles.recScript}>C C V C C V C C V C</Text>
          </View>
        ) : (
          <Text style={[styles.recClock, { fontSize: 28 }]}>{recording ? fmtDuration(now - startedAt.current) : "--:--"}</Text>
        )}
        <View style={{ gap: 14 }}>
          <View style={styles.leds}>
            <Led ok={sensor.connected} text={sensor.connected ? `Capteur connecté${sensor.pct != null ? ` · ${sensor.pct} %` : ""}` : "Capteur non connecté"} />
            <Led ok={ready} text={ready ? "Caméra prête" : "Caméra…"} />
            <Led ok={Boolean(micPerm?.granted)} text={micPerm?.granted ? "Son enregistré" : "Micro non autorisé"} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Terminer la série"
            disabled={!recording}
            onPress={() => camRef.current?.stopRecording()}
            style={({ pressed }) => [styles.stopBtn, { opacity: !recording ? 0.5 : pressed ? 0.8 : 1 }]}
          >
            <MaterialCommunityIcons name="stop" size={22} color="#FFFFFF" />
            <Text style={styles.stopText}>Terminer la série</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

function Led({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View style={styles.ledRow}>
      <View style={[styles.ledDot, { backgroundColor: ok ? "#22C55E" : "#F97316" }]} />
      <Text style={styles.ledText}>{text}</Text>
    </View>
  );
}

function Stat({ n, label, color }: { n: string; label: string; color: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statN, { color }]}>{n}</Text>
      <Text style={[styles.statL, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { height: 58, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6, borderBottomWidth: 1 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  body: { padding: 16, gap: 14, paddingBottom: 48 },
  flex: { flex: 1 },
  section: { fontSize: 15, fontWeight: "800" },
  label: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 12.5, lineHeight: 17 },
  clubRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderRadius: 12, padding: 12 },
  script: { flexDirection: "row", gap: 4 },
  scriptCell: { flex: 1, height: 34, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  scriptText: { fontSize: 14, fontWeight: "800" },
  stats: { flexDirection: "row" },
  stat: { flex: 1, alignItems: "center" },
  statN: { fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },
  statL: { fontSize: 11, fontWeight: "700" },
  recRoot: { flex: 1, backgroundColor: "#05080B" },
  recOverlay: { flex: 1, justifyContent: "space-between", padding: 20 },
  recTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  recPill: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#EF4444" },
  recPillText: { color: "#F87171", fontSize: 12.5, fontWeight: "800" },
  recMeta: { color: "#CBD5E1", fontSize: 13, fontWeight: "600" },
  recClock: { color: "#F8FAFC", fontSize: 64, fontWeight: "800", textAlign: "center", fontVariant: ["tabular-nums"], letterSpacing: -1 },
  recScript: { color: "#94A3B8", fontSize: 15, textAlign: "center", fontWeight: "700", letterSpacing: 2 },
  leds: { gap: 8, backgroundColor: "rgba(0,0,0,0.45)", padding: 12, borderRadius: 14 },
  ledRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  ledDot: { width: 10, height: 10, borderRadius: 5 },
  ledText: { color: "#E2E8F0", fontSize: 13.5 },
  stopBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#EF4444", borderRadius: 18, paddingVertical: 20 },
  stopText: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
});

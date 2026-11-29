import React, { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Accelerometer } from "expo-sensors";
import * as Haptics from "expo-haptics";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Circle, Line, Path, Polygon, Text as SvgText } from "react-native-svg";
import { KINETRA_BAG_14_CLUBS } from "../data/telemetryPresets.ts";
import { useKinetra } from "../state/kinetra-store.tsx";
import { ActionButton } from "../components/kinetra-ui.tsx";

export default function CalibrateScreen() {
  const {
    activeClubSlot,
    cameraPlacement,
    setCameraPlacement,
    cameraLens,
    setCameraLens,
    detectedAngle,
    setDetectedAngle,
    resumeSession,
  } = useKinetra();

  const [permission, requestPermission] = useCameraPermissions();
  const [isFocused, setIsFocused] = useState<boolean>(true);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [rollDeg, setRollDeg] = useState<number>(0);
  const [pitchDeg, setPitchDeg] = useState<number>(0);
  const [torchFlash, setTorchFlash] = useState<boolean>(false);
  const [sensorAvailable, setSensorAvailable] = useState<boolean>(Platform.OS !== "web");

  const smoothedRollRef = useRef<number>(0);
  const smoothedPitchRef = useRef<number>(0);
  const wasLevelRef = useRef<boolean>(false);
  const askedOnceRef = useRef<boolean>(false);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeClub =
    KINETRA_BAG_14_CLUBS.find((c) => c.slotId === activeClubSlot) ?? KINETRA_BAG_14_CLUBS[6];
  const isRear = cameraPlacement !== "front";
  const facing = isRear ? "back" : "front";
  const isDtl = detectedAngle === "dtl";

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      setCameraError(null);
      return () => {
        setIsFocused(false);
        setCameraReady(false);
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
        if (startTimerRef.current) clearTimeout(startTimerRef.current);
      };
    }, [])
  );

  // Auto-request camera permission on mount
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && !askedOnceRef.current) {
      askedOnceRef.current = true;
      requestPermission().catch(() => {});
    }
  }, [permission, requestPermission]);

  useEffect(() => {
    setCameraError(null);
  }, [facing]);

  // Real hardware accelerometer with low-pass smoothing + safe Web/sensorless guard
  useEffect(() => {
    if (Platform.OS === "web") {
      setSensorAvailable(false);
      return;
    }
    let sub: { remove: () => void } | null = null;
    let active = true;

    (async () => {
      try {
        const ok = await Accelerometer.isAvailableAsync();
        if (!active) return;
        setSensorAvailable(ok);
        if (!ok) return;

        Accelerometer.setUpdateInterval(100);
        sub = Accelerometer.addListener(({ x, y, z }) => {
          const rawRoll = Math.atan2(x, Math.sqrt(y * y + z * z)) * (180 / Math.PI);
          const rawPitch = Math.atan2(z, Math.sqrt(x * x + y * y)) * (180 / Math.PI);
          // Exponential low-pass filter (alpha = 0.25) to avoid noisy horizon jitter
          smoothedRollRef.current = smoothedRollRef.current * 0.75 + rawRoll * 0.25;
          smoothedPitchRef.current = smoothedPitchRef.current * 0.75 + rawPitch * 0.25;

          const rRounded = Number(smoothedRollRef.current.toFixed(1));
          const pRounded = Number(smoothedPitchRef.current.toFixed(1));
          setRollDeg(rRounded);
          setPitchDeg(pRounded);

          // Hysteresis so haptic doesn't buzz repeatedly near the boundary
          const enterLevel = Math.abs(rRounded) <= 2.5 && Math.abs(pRounded) <= 4.5;
          const exitLevel = Math.abs(rRounded) > 3.6 || Math.abs(pRounded) > 5.8;
          if (enterLevel && !wasLevelRef.current) {
            wasLevelRef.current = true;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          } else if (exitLevel && wasLevelRef.current) {
            wasLevelRef.current = false;
          }
        });
      } catch {
        if (active) setSensorAvailable(false);
      }
    })();

    return () => {
      active = false;
      sub?.remove();
    };
  }, []);

  const levelOk = !sensorAvailable || (Math.abs(rollDeg) <= 3.0 && Math.abs(pitchDeg) <= 5.0);
  const colMain = levelOk ? "#38BDF8" : "#FF5A1F";
  const bubbleDx = Math.max(-18, Math.min(18, rollDeg * 1.8));
  const bubbleDy = Math.max(-18, Math.min(18, pitchDeg * 1.4));

  function triggerLedFlashTest() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    setTorchFlash(true);
    flashTimerRef.current = setTimeout(() => setTorchFlash(false), 300);
  }

  function handleStartSession() {
    triggerLedFlashTest();
    resumeSession();
    if (startTimerRef.current) clearTimeout(startTimerRef.current);
    // Let the LED torch flash visibly before leaving CameraView
    startTimerRef.current = setTimeout(() => {
      router.replace("/session");
    }, 240);
  }

  function handlePermissionPress() {
    if (permission && !permission.canAskAgain) {
      Linking.openSettings().catch(() => {});
    } else {
      requestPermission().catch(() => {});
    }
  }

  return (
    <View style={styles.root}>
      {/* Layer 1: Single stable CameraX Preview Surface in video mode (16:9 matching capture) */}
      <View style={styles.cameraLayer}>
        {permission?.granted && isFocused ? (
          <CameraView
            style={styles.cameraFill}
            facing={facing}
            mode="video"
            zoom={isRear && cameraLens === "1x" ? 0.04 : 0}
            enableTorch={isRear && torchFlash}
            onCameraReady={() => {
              setCameraReady(true);
              setCameraError(null);
            }}
            onMountError={(e) => {
              setCameraReady(false);
              setCameraError(e?.message || "Erreur d'initialisation CameraX");
            }}
          />
        ) : (
          <View style={styles.permBox}>
            <MaterialCommunityIcons name="camera-outline" size={44} color="#38BDF8" />
            <Text style={styles.permTitle}>
              {permission ? "Accès caméra requis" : "Chargement caméra…"}
            </Text>
            <Text style={styles.permSub}>
              Kinetra utilise la caméra de ton Pixel 9 Pro 100 % en local pour cadrer le golfeur et
              filmer le swing hors-ligne.
            </Text>
            {permission && !permission.granted ? (
              <ActionButton
                title={permission.canAskAgain ? "Autoriser la caméra" : "Ouvrir les réglages Android"}
                icon="camera"
                variant="signal"
                onPress={handlePermissionPress}
              />
            ) : null}
          </View>
        )}
      </View>

      {/* Layer 2: Transparent AR Framing Silhouette & Horizon SVG */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
          <Line
            x1={16}
            y1={422}
            x2={374}
            y2={422}
            stroke={levelOk ? "#38BDF8" : "#FF5A1F"}
            strokeWidth={1.5}
            strokeDasharray="7 6"
            opacity={0.75}
            transform={`rotate(${-rollDeg} 195 422)`}
          />
          <Line
            x1={isDtl ? 176 : 195}
            y1={155}
            x2={isDtl ? 176 : 195}
            y2={635}
            stroke="#93C5FD"
            strokeWidth={1.3}
            strokeDasharray="5 5"
            opacity={0.6}
          />
          <Path
            d="M42 182V152H72M318 152H348V182M348 612V642H318M72 642H42V612"
            stroke={colMain}
            strokeWidth={2.8}
            strokeLinecap="round"
            fill="none"
          />
          <Circle
            cx={isDtl ? 174 : 195}
            cy={340}
            r={18}
            stroke={colMain}
            strokeWidth={2.5}
            fill="rgba(56,189,248,0.12)"
          />
          <Path
            d={
              isDtl
                ? "M174 358V458M156 392L174 378L204 416M158 566L174 458L192 566"
                : "M195 358V458M156 394L195 378L234 394M166 566L195 458L224 566"
            }
            fill="none"
            stroke={colMain}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Polygon
            points="78,586 312,586 278,530 112,530"
            fill="rgba(56,189,248,0.12)"
            stroke={colMain}
            strokeWidth={2}
            strokeDasharray="6 4"
          />
          <Circle cx={isDtl ? 256 : 206} cy={562} r={6} fill="#F8FAFC" stroke="#FF5A1F" strokeWidth={2} />
          <SvgText x={195} y={606} textAnchor="middle" fill="#E2E8F0" fontSize={12} fontWeight="700">
            Zone tapis &amp; balle ({isDtl ? "DTL" : "Face-On"})
          </SvgText>
        </Svg>
      </View>

      {/* Layer 3: Floating Glass HUD */}
      <SafeAreaView style={styles.overlaySafe} pointerEvents="box-none">
        <View style={styles.topHud}>
          <View style={styles.rowBetween}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (router.canDismiss()) router.dismissAll();
                router.replace("/");
              }}
              style={styles.glassPill}
            >
              <MaterialCommunityIcons name="home-outline" size={16} color="#F8FAFC" />
              <Text style={styles.glassText}>Accueil</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/bag")}
              style={[styles.glassPill, { borderColor: "#38BDF8" }]}
            >
              <Text style={styles.glassText}>
                {activeClub.code} · {activeClub.name.split(" ")[0]}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={triggerLedFlashTest}
              style={[styles.glassPill, { borderColor: "#FF5A1F" }]}
            >
              <MaterialCommunityIcons name="flash" size={15} color="#FF7A45" />
              <Text style={styles.glassText}>Test LED</Text>
            </Pressable>
          </View>

          <View style={styles.rowBetween}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setCameraPlacement(isRear ? "front" : "rear")}
              style={styles.glassPill}
            >
              <MaterialCommunityIcons name="camera-flip-outline" size={15} color="#38BDF8" />
              <Text style={styles.glassText}>{isRear ? "Arrière 120" : "Miroir 60"}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => setDetectedAngle(isDtl ? "face_on" : "dtl")}
              style={[styles.glassPill, { borderColor: "#38BDF8" }]}
            >
              <Text style={styles.glassText}>{isDtl ? "Mode DTL" : "Mode Face-On"}</Text>
            </Pressable>

            {isRear ? (
              <View style={styles.lensGroup}>
                {(
                  [
                    { id: "0.5x", label: "Large" },
                    { id: "1x", label: "Zoom" },
                  ] as const
                ).map((lens) => (
                  <Pressable
                    key={lens.id}
                    onPress={() => setCameraLens(lens.id)}
                    style={[styles.lensBtn, cameraLens === lens.id && { backgroundColor: "#2563EB" }]}
                  >
                    <Text style={styles.glassText}>{lens.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          {cameraError ? (
            <View style={[styles.camDiagBanner, { borderColor: "#EF4444" }]}>
              <Text style={styles.camDiagText}>Caméra : {cameraError}</Text>
            </View>
          ) : permission?.granted ? (
            <View style={styles.camDiagBanner}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: cameraReady ? "#38BDF8" : "#FF5A1F" },
                ]}
              />
              <Text style={styles.camDiagText}>
                {cameraReady
                  ? `Caméra ${isRear ? "arrière" : "frontale"} active`
                  : "Initialisation du capteur caméra…"}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.bottomHud}>
          <View style={styles.levelRow}>
            <View style={[styles.bubbleArena, { borderColor: levelOk ? "#38BDF8" : "#FF5A1F" }]}>
              <View style={styles.bubbleCenterRing} />
              <View
                style={[
                  styles.bubbleDot,
                  {
                    backgroundColor: levelOk ? "#38BDF8" : "#FF5A1F",
                    transform: [{ translateX: bubbleDx }, { translateY: bubbleDy }],
                  },
                ]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.levelTitle, { color: levelOk ? "#E0F2FE" : "#FFEDD5" }]}>
                {levelOk ? "Trépied de niveau" : "Redressez le trépied"}
              </Text>
              <Text style={styles.levelCoords}>
                {sensorAvailable
                  ? `Roulis ${rollDeg >= 0 ? "+" : ""}${rollDeg}° · Inclinaison ${pitchDeg >= 0 ? "+" : ""}${pitchDeg}°`
                  : "Niveau matériel disponible sur smartphone"}
              </Text>
            </View>
          </View>

          <View style={[styles.readyCard, { borderColor: levelOk ? "#38BDF8" : "#FF5A1F" }]}>
            <Text style={styles.readySub}>
              {isRear
                ? "Caméra arrière : l'écran passera en noir OLED pendant la capture (économie batterie)."
                : "Caméra frontale : HUD Live affiché face à toi pendant la séance."}
            </Text>
            <ActionButton
              title="Démarrer la séance"
              icon="play"
              variant="signal"
              onPress={handleStartSession}
            />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#070A10" },
  cameraLayer: { flex: 1 },
  cameraFill: { flex: 1, width: "100%", height: "100%" },
  permBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 14,
    backgroundColor: "#0A0E17",
  },
  permTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "800" },
  permSub: { color: "#94A3B8", fontSize: 13.5, textAlign: "center", lineHeight: 20 },
  overlaySafe: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "space-between",
    padding: 14,
  },
  topHud: { gap: 10 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  glassPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(15,23,42,0.78)",
    borderColor: "rgba(255,255,255,0.22)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  glassText: { color: "#F8FAFC", fontSize: 12, fontWeight: "700" },
  lensGroup: {
    flexDirection: "row",
    backgroundColor: "rgba(15,23,42,0.8)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    padding: 2,
  },
  lensBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  camDiagBanner: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 7,
    backgroundColor: "rgba(15,23,42,0.8)",
    borderWidth: 1,
    borderColor: "rgba(56,189,248,0.4)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  camDiagText: { color: "#E2E8F0", fontSize: 11.5, fontWeight: "700" },
  bottomHud: { gap: 10 },
  levelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(15,23,42,0.82)",
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  bubbleArena: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(7,10,16,0.85)",
  },
  bubbleCenterRing: {
    position: "absolute",
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
  },
  bubbleDot: { width: 12, height: 12, borderRadius: 6 },
  levelTitle: { fontSize: 13.5, fontWeight: "800" },
  levelCoords: { color: "#94A3B8", fontSize: 11.5, marginTop: 2 },
  readyCard: {
    backgroundColor: "rgba(15,23,42,0.88)",
    borderWidth: 1.5,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  readySub: { color: "#CBD5E1", fontSize: 12.5, lineHeight: 18 },
});

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Accelerometer } from "expo-sensors";
import * as Haptics from "expo-haptics";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Circle, Ellipse, G, Line, Rect, Text as SvgText } from "react-native-svg";
import { useKinetra } from "../state/kinetra-store.tsx";
import { hasMetricScale } from "../domain/video-analysis.ts";
import { ActionButton } from "../components/kinetra-ui.tsx";
import { KINETRA_VISUALS } from "../components/screen-backdrop.tsx";
import {
  TRIPOD_THRESHOLDS,
  evaluateTripodAlignment,
} from "../domain/tripod-calibration.ts";

export default function CalibrateScreen() {
  // `next=bench`: opened from a Bench Test Series, return to it instead of the practice session.
  const { next } = useLocalSearchParams<{ next?: string }>();
  const forBench = next === "bench";
  const {
    cameraPlacement,
    setCameraPlacement,
    cameraLens,
    setCameraLens,
    detectedAngle,
    setDetectedAngle,
    setCalibrationTilt,
    cueFlashEnabled,
    resumeSession,
    golferProfile,
    activeBagClub,
  } = useKinetra();
  // REQ-SYNC-011 — the declared height is the metric reference of the session.
  const scaleOk = hasMetricScale(golferProfile);

  const [permission, requestPermission] = useCameraPermissions();
  const [isFocused, setIsFocused] = useState<boolean>(true);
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

  const isRear = cameraPlacement !== "front";
  const facing = isRear ? "back" : "front";
  const isDtl = detectedAngle === "dtl";

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      setCameraError(null);
      return () => {
        setIsFocused(false);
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
          smoothedRollRef.current = smoothedRollRef.current * 0.75 + rawRoll * 0.25;
          smoothedPitchRef.current = smoothedPitchRef.current * 0.75 + rawPitch * 0.25;

          const rRounded = Number(smoothedRollRef.current.toFixed(1));
          const pRounded = Number(smoothedPitchRef.current.toFixed(1));
          setRollDeg(rRounded);
          setPitchDeg(pRounded);

          // Hysteresis around the 5° roll / 10° pitch auto-corrected ready zone
          const enterReady =
            Math.abs(rRounded) <= TRIPOD_THRESHOLDS.readyRollDeg &&
            Math.abs(pRounded) <= TRIPOD_THRESHOLDS.readyPitchDeg;
          const exitReady =
            Math.abs(rRounded) > TRIPOD_THRESHOLDS.hysteresisExitRollDeg ||
            Math.abs(pRounded) > TRIPOD_THRESHOLDS.hysteresisExitPitchDeg;
          if (enterReady && !wasLevelRef.current) {
            wasLevelRef.current = true;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          } else if (exitReady && wasLevelRef.current) {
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

  const alignment = evaluateTripodAlignment(rollDeg, pitchDeg, sensorAvailable);
  const levelOk = alignment.isReady;
  const colMain = levelOk ? "#38BDF8" : "#FF7A2F";
  const pitchDy = sensorAvailable ? Math.max(-28, Math.min(28, pitchDeg * 1.4)) : 0;
  const displayRoll = sensorAvailable ? rollDeg : 0;

  // Pre-tinted Tour-Pro silhouette PNG (identical rendering on Android, iOS & Web)
  const silhouetteSource = isDtl
    ? levelOk
      ? KINETRA_VISUALS.silDtlCyan
      : KINETRA_VISUALS.silDtlOrange
    : levelOk
      ? KINETRA_VISUALS.silFaceOnCyan
      : KINETRA_VISUALS.silFaceOnOrange;

  const ballX = isDtl ? 286 : 185;
  const ballY = 608;
  const pillText = alignment.badgeText;
  const pillW = alignment.status === "level" ? 104 : 136;
  const pillX = 195 - pillW / 2;

  function handleStartSession(overridden = false) {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCalibrationTilt({
      rollDeg: alignment.rollDeg,
      pitchDeg: alignment.pitchDeg,
      status: alignment.status,
      autoCorrected: alignment.needsCompensation,
      overridden,
      golferHeightCm: scaleOk ? golferProfile.heightCm : null,
      handedness: golferProfile.handedness,
    });
    if (forBench) {
      router.back();
      return;
    }
    resumeSession();
    if (isRear && cueFlashEnabled) {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      setTorchFlash(true);
      flashTimerRef.current = setTimeout(() => setTorchFlash(false), 260);
      if (startTimerRef.current) clearTimeout(startTimerRef.current);
      startTimerRef.current = setTimeout(() => {
        router.replace("/session");
      }, 220);
    } else {
      router.replace("/session");
    }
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
      {/* Layer 1: Single stable CameraX Preview Surface in video mode (NO key={facing}) */}
      <View style={styles.cameraLayer}>
        {permission?.granted && isFocused ? (
          <CameraView
            style={styles.cameraFill}
            facing={facing}
            mode="video"
            zoom={isRear && cameraLens === "1x" ? 0.04 : 0}
            enableTorch={isRear && torchFlash}
            onCameraReady={() => setCameraError(null)}
            onMountError={(e) => {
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

      {/* Layer 2A & 2B: Tour-Pro Silhouette + Integrated Pixel-Pro Reticle (only when camera granted) */}
      {permission?.granted ? (
        <>
          <View style={styles.silhouetteWrap} pointerEvents="none">
            <Image
              source={silhouetteSource}
              resizeMode="contain"
              style={isDtl ? styles.silhouetteDtl : styles.silhouetteFaceOn}
            />
          </View>

          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
              {/* Subtle ground stance / ball marker */}
              <Ellipse
                cx={ballX}
                cy={ballY + 2}
                rx={isDtl ? 26 : 74}
                ry={isDtl ? 6 : 9}
                fill="none"
                stroke={colMain}
                strokeWidth={1.2}
                strokeDasharray="4 4"
                opacity={0.54}
              />
              <Circle cx={ballX} cy={ballY} r={4.8} fill="#FFFFFF" stroke={colMain} strokeWidth={2} />

              {/* Fixed outer horizon reference ticks */}
              <Line
                x1={26}
                y1={422}
                x2={64}
                y2={422}
                stroke={levelOk ? "#38BDF8" : "rgba(255,255,255,0.52)"}
                strokeWidth={levelOk ? 2.1 : 1.6}
                strokeLinecap="round"
              />
              <Line
                x1={326}
                y1={422}
                x2={364}
                y2={422}
                stroke={levelOk ? "#38BDF8" : "rgba(255,255,255,0.52)"}
                strokeWidth={levelOk ? 2.1 : 1.6}
                strokeLinecap="round"
              />

              {/* Fixed center target ring (roll = 0, pitch = 0) */}
              <Circle
                cx={195}
                cy={422}
                r={14}
                fill={levelOk ? "rgba(56,189,248,0.16)" : "rgba(11,15,24,0.22)"}
                stroke={levelOk ? "#38BDF8" : "rgba(255,255,255,0.44)"}
                strokeWidth={levelOk ? 1.8 : 1.4}
              />

              {/* Live moving horizon bar & pitch center dot */}
              <G transform={`translate(0 ${pitchDy}) rotate(${-displayRoll} 195 422)`}>
                <Line
                  x1={72}
                  y1={422}
                  x2={168}
                  y2={422}
                  stroke={colMain}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
                <Line
                  x1={222}
                  y1={422}
                  x2={318}
                  y2={422}
                  stroke={colMain}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
                <Circle cx={195} cy={422} r={levelOk ? 5 : 4.5} fill={colMain} />
              </G>

              {/* Compact floating level badge directly above center reticle */}
              <Rect
                x={pillX}
                y={levelOk ? 376 : 368}
                width={pillW}
                height={24}
                rx={12}
                fill="rgba(11,15,24,0.74)"
                stroke={colMain}
                strokeWidth={1.1}
              />
              <SvgText
                x={195}
                y={levelOk ? 392 : 384}
                textAnchor="middle"
                fill={levelOk ? "#E0F2FE" : "#FFEDD5"}
                fontSize={10.5}
                fontWeight="800"
                fontFamily={Platform.OS === "web" ? "system-ui, -apple-system, sans-serif" : undefined}
              >
                {pillText}
              </SvgText>
            </Svg>
          </View>
        </>
      ) : null}

      {/* Layer 3: Ultra-Clean Floating Camera HUD (Version A Épurée) */}
      <SafeAreaView style={styles.overlaySafe} pointerEvents="box-none">
        {/* Top Row: Close | Profil · DTL / Face · FO | Flip Camera */}
        <View style={styles.topHud}>
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retour à l'accueil"
              onPress={() => {
                if (forBench) {
                  router.back();
                  return;
                }
                if (router.canDismiss()) router.dismissAll();
                router.replace("/");
              }}
              style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="close" size={20} color="#F8FAFC" />
            </Pressable>

            <View style={styles.angleSeg}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: isDtl }}
                onPress={() => setDetectedAngle("dtl")}
                style={[styles.angleSegBtn, isDtl && styles.angleSegActive]}
              >
                <Text style={[styles.angleSegText, isDtl && styles.angleSegTextActive]}>
                  Profil · DTL
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: !isDtl }}
                onPress={() => setDetectedAngle("face_on")}
                style={[styles.angleSegBtn, !isDtl && styles.angleSegActive]}
              >
                <Text style={[styles.angleSegText, !isDtl && styles.angleSegTextActive]}>
                  Face · FO
                </Text>
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Basculer caméra arrière ou frontale"
              onPress={() => setCameraPlacement(isRear ? "front" : "rear")}
              style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="camera-flip-outline" size={20} color="#F8FAFC" />
            </Pressable>
          </View>

          {cameraError ? (
            <View style={styles.camErrorBanner}>
              <Text style={styles.camErrorText}>Caméra : {cameraError}</Text>
            </View>
          ) : null}
        </View>

        {/* Bottom Dock: Lens 0.5x/1x + Camera/FPS chip + Single Centered CTA */}
        <View style={styles.bottomHud}>
          <View style={styles.metaRow}>
            {isRear ? (
              <View style={styles.lensGroup}>
                {(
                  [
                    { id: "0.5x", label: "0.5×" },
                    { id: "1x", label: "1×" },
                  ] as const
                ).map((lens) => {
                  const active = cameraLens === lens.id;
                  return (
                    <Pressable
                      key={lens.id}
                      accessibilityRole="button"
                      onPress={() => setCameraLens(lens.id)}
                      style={[styles.lensBtn, active && styles.lensBtnActive]}
                    >
                      <Text style={[styles.lensText, active && styles.lensTextActive]}>
                        {lens.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View
              style={[
                styles.camBadgeMicro,
                {
                  borderColor: levelOk
                    ? "rgba(56, 189, 248, 0.58)"
                    : "rgba(255, 122, 47, 0.45)",
                },
              ]}
            >
              {levelOk ? (
                <MaterialCommunityIcons name="check" size={13} color="#38BDF8" />
              ) : (
                <View style={styles.warnDot} />
              )}
              <Text
                style={[
                  styles.camBadgeText,
                  { color: levelOk ? "#BAE6FD" : "rgba(248, 250, 252, 0.88)" },
                ]}
              >
                {isRear ? "ARRIÈRE · 120 FPS" : "FRONTALE · 60 FPS"}
              </Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/bag", params: { tab: "profil" } })}
            style={[styles.scaleChip, { borderColor: scaleOk ? "rgba(56, 189, 248, 0.5)" : "rgba(255, 122, 47, 0.7)" }]}
          >
            <MaterialCommunityIcons
              name={scaleOk ? "human-male-height" : "alert-circle-outline"}
              size={15}
              color={scaleOk ? "#7DD3FC" : "#FDBA74"}
            />
            <Text style={[styles.scaleChipText, { color: scaleOk ? "#E0F2FE" : "#FED7AA" }]} numberOfLines={1}>
              {scaleOk
                ? `Échelle ${golferProfile.heightCm} cm · ${golferProfile.handedness === "left" ? "gaucher" : "droitier"}${activeBagClub ? ` · ${activeBagClub.name}` : ""}`
                : "Renseignez votre taille pour mesurer en cm ›"}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={!levelOk}
            onPress={() => handleStartSession(false)}
            style={({ pressed }) => [
              styles.startCta,
              levelOk ? styles.startCtaReady : styles.startCtaBlocked,
              levelOk && pressed && { opacity: 0.84, transform: [{ scale: 0.985 }] },
            ]}
          >
            <MaterialCommunityIcons
              name={levelOk ? "play" : "axis-arrow-lock"}
              size={20}
              color={levelOk ? "#FFFFFF" : "#FDBA74"}
            />
            <Text style={[styles.startCtaText, !levelOk && styles.startCtaTextBlocked]}>
              {levelOk ? (forBench ? "Démarrer la série" : "Démarrer la séance") : "Redressez le trépied"}
            </Text>
          </Pressable>

          {!levelOk ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => handleStartSession(true)}
              style={({ pressed }) => [styles.overrideLink, pressed && { opacity: 0.65 }]}
            >
              <Text style={styles.overrideLinkText}>Ignorer (test sans trépied)</Text>
            </Pressable>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  scaleChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 10,
    backgroundColor: "rgba(2, 6, 23, 0.55)",
    maxWidth: "92%",
  },
  scaleChipText: { fontSize: 12.5, fontWeight: "700" },
  root: { flex: 1, backgroundColor: "#090D14" },
  cameraLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  cameraFill: { flex: 1 },
  permBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 12,
    backgroundColor: "#0B0E14",
  },
  permTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "800", textAlign: "center" },
  permSub: { color: "#94A3B8", fontSize: 13, textAlign: "center", lineHeight: 19 },

  silhouetteWrap: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 24,
  },
  silhouetteDtl: {
    width: "68%",
    height: "48%",
    opacity: 0.94,
  },
  silhouetteFaceOn: {
    width: "52%",
    height: "48%",
    opacity: 0.94,
  },

  overlaySafe: {
    flex: 1,
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  topHud: { gap: 10, paddingTop: 6 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(11, 15, 24, 0.62)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.72 },
  angleSeg: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 999,
    backgroundColor: "rgba(11, 15, 24, 0.66)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    gap: 2,
  },
  angleSegBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  angleSegActive: {
    backgroundColor: "rgba(255, 255, 255, 0.95)",
  },
  angleSegText: {
    fontSize: 12,
    fontWeight: "700",
    color: "rgba(248, 250, 252, 0.74)",
  },
  angleSegTextActive: {
    color: "#0F172A",
    fontWeight: "800",
  },
  camErrorBanner: {
    alignSelf: "center",
    backgroundColor: "rgba(127, 29, 29, 0.85)",
    borderWidth: 1,
    borderColor: "#EF4444",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  camErrorText: { color: "#FEE2E2", fontSize: 11.5, fontWeight: "700" },

  bottomHud: {
    alignItems: "center",
    gap: 14,
    paddingBottom: 6,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  lensGroup: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 999,
    backgroundColor: "rgba(11, 15, 24, 0.64)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    gap: 2,
  },
  lensBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  lensBtnActive: {
    backgroundColor: "#2563EB",
  },
  lensText: {
    color: "rgba(248, 250, 252, 0.76)",
    fontSize: 11.5,
    fontWeight: "800",
  },
  lensTextActive: {
    color: "#FFFFFF",
  },
  camBadgeMicro: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(11, 15, 24, 0.64)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  warnDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#FF7A2F",
  },
  camBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  startCta: {
    width: "100%",
    height: 54,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  startCtaReady: {
    backgroundColor: "#2563EB",
    elevation: 5,
    shadowColor: "#1D4ED8",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.36,
    shadowRadius: 16,
  },
  startCtaBlocked: {
    backgroundColor: "rgba(15, 23, 42, 0.78)",
    borderWidth: 1.5,
    borderColor: "rgba(255, 122, 47, 0.65)",
  },
  startCtaText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  startCtaTextBlocked: {
    color: "#FFEDD5",
  },
  overrideLink: {
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  overrideLinkText: {
    color: "rgba(226, 232, 240, 0.72)",
    fontSize: 12,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
});

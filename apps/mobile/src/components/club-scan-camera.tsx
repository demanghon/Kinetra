/**
 * Live club recognition camera (spec 03 · REQ-BAG-001..004).
 *
 * No capture button and no still photo: the native `KinetraLiveText` view runs CameraX
 * ImageAnalysis on the live stream, scores each frame's sharpness and sends only sharp frames
 * (REQ-BAG-002) to the bundled ML Kit recognizer, ~3 readings/s. Readings are matched against
 * the embedded catalog and merged. As soon as the identity is confident (≥ 0.85) the golfer
 * gets a haptic tick and the result is handed back. After 4 s without a confident identity
 * the 1-tap manual fallback is offered (REQ-BAG-004). Nothing leaves the device; no image is stored.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LiveTextCamera, type LiveTextEvent } from "../../modules/kinetra-live-text/index.ts";
import type { ClubCategory } from "../domain/club-catalog.ts";
import {
  CONFIRM_THRESHOLD,
  isIdentityConfident,
  matchClubFromOcr,
  mergeScanResults,
  type ClubScanResult,
} from "../domain/club-scan.ts";

const FALLBACK_AFTER_MS = 4000;
const MAX_CONSECUTIVE_ERRORS = 3;
/** Normalised Laplacian variance below which a frame is too blurry to read (REQ-BAG-002). */
const MIN_SHARPNESS = 0.08;

/** Golfer-facing message; the technical detail is only logged in dev builds. */
function friendlyScanError(raw: string): string {
  if (/NoClassDefFound|mlkit|no_lifecycle_owner/i.test(raw)) {
    return "La lecture du texte n’est pas disponible dans cette version de l’app. Saisissez le club à la main.";
  }
  if (/camera|capture|picture/i.test(raw)) {
    return "La caméra n’a pas pu prendre d’image. Réessayez ou saisissez le club à la main.";
  }
  return "Lecture impossible pour le moment. Réessayez ou saisissez le club à la main.";
}
const MIN_FRAME_INTERVAL_MS = 700;

export function ClubScanCamera({
  categoryHint,
  palette,
  onConfident,
  onManualFallback,
}: {
  categoryHint?: ClubCategory;
  palette: { cobaltPrimary: string; textPrimary: string; textSecondary: string; hairline: string };
  /** Called once when brand + model + head are resolved above threshold. */
  onConfident: (result: ClubScanResult) => void;
  /** Golfer chooses to stop scanning and confirm by hand (receives whatever was read). */
  onManualFallback: (result: ClubScanResult | null) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const extractor = LiveTextCamera;
  const LiveCam = LiveTextCamera;
  const [ready] = useState(true);
  const [blurry, setBlurry] = useState(false);
  const errorsRef = useRef(0);
  const [result, setResult] = useState<ClubScanResult | null>(null);
  const [lastLines, setLastLines] = useState<string[]>([]);
  const [showFallback, setShowFallback] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef<ClubScanResult | null>(null);
  const [stopped, setStopped] = useState(false);
  const [runId, setRunId] = useState(0);
  const doneRef = useRef(false);

  const finish = useCallback(
    (r: ClubScanResult) => {
      if (doneRef.current) return;
      doneRef.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onConfident(r);
    },
    [onConfident]
  );

  // REQ-BAG-004 — offer the tactile fallback after 4 s without a confident identity.
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setShowFallback(true), FALLBACK_AFTER_MS);
    return () => clearTimeout(t);
  }, [ready]);

  const onText = useCallback(
    (e: { nativeEvent: LiveTextEvent }) => {
      if (doneRef.current) return;
      const { lines, skipped } = e.nativeEvent;
      errorsRef.current = 0;
      setError(null);
      setBlurry(skipped);
      if (skipped) return;
      setLastLines(lines);
      if (lines.length === 0) return;
      const merged = mergeScanResults(resultRef.current, matchClubFromOcr(lines, categoryHint));
      resultRef.current = merged;
      setResult(merged);
      if (isIdentityConfident(merged)) finish(merged);
    },
    [categoryHint, finish]
  );

  const onNativeError = useCallback((e: { nativeEvent: { message: string } }) => {
    const raw = e.nativeEvent.message;
    if (__DEV__) console.warn("[club-scan]", raw);
    setError(friendlyScanError(raw));
    errorsRef.current += 1;
    if (errorsRef.current >= MAX_CONSECUTIVE_ERRORS) setStopped(true);
  }, []);

  if (!permission?.granted) {
    return (
      <View style={[styles.cameraBox, styles.center]}>
        <MaterialCommunityIcons name="camera-iris" size={34} color="#60A5FA" />
        <Text style={styles.overlayText}>Autorisez la caméra pour lire la gravure du club</Text>
        <Pressable onPress={() => requestPermission()} style={[styles.btn, { backgroundColor: palette.cobaltPrimary }]}>
          <Text style={styles.btnText}>Activer la caméra</Text>
        </Pressable>
      </View>
    );
  }

  const f = result?.fields;
  const chips: Array<{ label: string; conf: number }> = [];
  if (f?.brand) chips.push({ label: f.brand.value, conf: f.brand.confidence });
  if (f?.model) chips.push({ label: f.model.value, conf: f.model.confidence });
  if (f?.name) chips.push({ label: f.name.value, conf: f.name.confidence });
  if (f?.loftDeg) chips.push({ label: `${f.loftDeg.value}°`, conf: f.loftDeg.confidence });
  if (f?.shaftMaterial && f.shaftMaterial.source === "ocr") chips.push({ label: f.shaftMaterial.value, conf: f.shaftMaterial.confidence });
  if (f?.shaftFlex) chips.push({ label: `Flex ${f.shaftFlex.value}`, conf: f.shaftFlex.confidence });

  return (
    <View>
      <View style={styles.cameraBox}>
        {LiveCam ? (
          <LiveCam
            key={runId}
            style={StyleSheet.absoluteFill}
            active={!stopped && !doneRef.current}
            minIntervalMs={300}
            minSharpness={MIN_SHARPNESS}
            onText={onText}
            onError={onNativeError}
          />
        ) : null}
        <View pointerEvents="none" style={styles.scanFrame}>
          <Text style={styles.scanFrameText}>GRAVURE TÊTE / ÉTIQUETTE SHAFT</Text>
        </View>
        <View pointerEvents="none" style={styles.statusPill}>
          <View style={[styles.dot, { backgroundColor: extractor && !stopped ? "#22C55E" : "#F97316" }]} />
          <Text style={styles.statusText}>
            {!extractor ? "Lecture indisponible" : stopped ? "Lecture en pause" : blurry ? "Image floue · approchez ou stabilisez" : "Lecture en direct"}
          </Text>
        </View>
      </View>

      {!extractor ? (
        <Text style={[styles.note, { color: "#F97316" }]}>
          La lecture automatique n’est pas disponible ici (Expo Go ou navigateur). Saisissez le club à la main.
        </Text>
      ) : null}
      {error ? (
        <View style={styles.errorBox}>
          <MaterialCommunityIcons name="alert-circle-outline" size={18} color="#F97316" />
          <Text style={[styles.errorText, { color: palette.textPrimary }]}>{error}</Text>
        </View>
      ) : null}
      {stopped ? (
        <Pressable
          onPress={() => {
            setError(null);
            setStopped(false);
            setRunId((n) => n + 1);
          }}
          style={[styles.btn, { backgroundColor: palette.cobaltPrimary, marginTop: 10 }]}
        >
          <MaterialCommunityIcons name="refresh" size={18} color="#FFFFFF" />
          <Text style={styles.btnText}>Réessayer la lecture</Text>
        </Pressable>
      ) : null}

      <View style={styles.chipWrap}>
        {chips.length === 0 ? (
          <Text style={[styles.note, { color: palette.textSecondary }]}>
            Cadrez la semelle (marque, modèle, numéro/loft) puis l’étiquette du shaft.
          </Text>
        ) : (
          chips.map((c) => {
            const ok = c.conf >= CONFIRM_THRESHOLD;
            return (
              <View key={c.label} style={[styles.chip, { borderColor: ok ? "#22C55E" : "#F97316" }]}>
                <MaterialCommunityIcons name={ok ? "check-circle" : "help-circle"} size={13} color={ok ? "#22C55E" : "#F97316"} />
                <Text style={[styles.chipText, { color: palette.textPrimary }]}>{c.label}</Text>
              </View>
            );
          })
        )}
      </View>

      {lastLines.length > 0 ? (
        <Text style={[styles.rawText, { color: palette.textSecondary }]} numberOfLines={3}>
          Texte lu : {lastLines.join(" · ")}
        </Text>
      ) : null}

      {showFallback || !extractor ? (
        <Pressable
          onPress={() => onManualFallback(resultRef.current)}
          style={[styles.btn, styles.fallbackBtn, { borderColor: palette.cobaltPrimary }]}
        >
          <MaterialCommunityIcons name="gesture-tap" size={18} color={palette.cobaltPrimary} />
          <Text style={[styles.btnText, { color: palette.cobaltPrimary }]}>
            {result ? "Compléter et confirmer à la main" : "Saisir à la main"}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cameraBox: { height: 300, borderRadius: 18, overflow: "hidden", backgroundColor: "#05080F" },
  center: { alignItems: "center", justifyContent: "center", gap: 10, padding: 16 },
  overlayText: { color: "#E2E8F0", fontSize: 14, textAlign: "center" },
  scanFrame: {
    position: "absolute",
    left: "10%",
    right: "10%",
    top: "28%",
    bottom: "28%",
    borderWidth: 2,
    borderColor: "rgba(96,165,250,0.9)",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 6,
  },
  scanFrameText: { color: "#DBEAFE", fontSize: 11, fontWeight: "700", letterSpacing: 0.8 },
  statusPill: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(2,6,23,0.7)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { color: "#F8FAFC", fontSize: 12, fontWeight: "600" },
  note: { fontSize: 13, lineHeight: 18, marginTop: 10 },
  errorBox: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "rgba(249,115,22,0.1)",
  },
  errorText: { flex: 1, fontSize: 13.5, lineHeight: 19 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 13, fontWeight: "600" },
  rawText: { fontSize: 11, marginTop: 8, fontStyle: "italic" },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16 },
  btnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  fallbackBtn: { marginTop: 14, borderWidth: 1.5, backgroundColor: "transparent" },
});

/**
 * Live club recognition camera (spec 03 · REQ-BAG-001..004).
 *
 * No capture button and no still photo: the native `KinetraLiveText` view runs CameraX
 * ImageAnalysis on the live stream, scores each frame's sharpness and sends only sharp frames
 * (REQ-BAG-002) to the bundled ML Kit recognizer, ~3 readings/s. Free sweep: every line read
 * during the scan is remembered (`scan-session.ts`), so the golfer can move around the club
 * (back of the head, sole, shaft label) and the pieces combine. Each field that locks in gives
 * a light haptic tick; once the identity is confident (≥ 0.85) a « Valider » button appears and
 * the scan keeps reading the shaft; it closes by itself when every required field is read. After 4 s without a confident identity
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
  applyHeadChoice,
  CONFIRM_THRESHOLD,
  familyHeads,
  fieldsToConfirm,
  isIdentityConfident,
  matchClubFromOcr,
  type ClubScanFields,
  type ClubScanResult,
} from "../domain/club-scan.ts";
import { createScanMemory, rememberFrame } from "../domain/scan-session.ts";

const FALLBACK_AFTER_MS = 4000;

/** Checklist shown under the camera: what the sweep has already read. */
const CHECKLIST: Array<{ label: string; keys: Array<keyof ClubScanFields> }> = [
  { label: "Marque", keys: ["brand"] },
  { label: "Modèle", keys: ["model"] },
  { label: "N° / loft", keys: ["code", "loftDeg"] },
  { label: "Shaft", keys: ["shaftMaterial"] },
  { label: "Flex", keys: ["shaftFlex"] },
];

function lockedKeys(r: ClubScanResult | null): Set<string> {
  const out = new Set<string>();
  for (const item of CHECKLIST) {
    // Any one of the keys is enough (the number « 6 » or the loft « 28° » both identify the head).
    if (item.keys.some((k) => (r?.fields[k]?.confidence ?? 0) >= CONFIRM_THRESHOLD)) out.add(item.label);
  }
  return out;
}
const MAX_CONSECUTIVE_ERRORS = 3;
/** On-screen scan rectangle (fractions of the camera box); only this area is read natively. */
const SCAN_RECT = { left: 0.1, top: 0.28, right: 0.9, bottom: 0.72 };
const SCAN_RECT_PROP: [number, number, number, number] = [SCAN_RECT.left, SCAN_RECT.top, SCAN_RECT.right, SCAN_RECT.bottom];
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

/**
 * "club": full identity (legacy editor tab). "model" / "shaft": camera shortcut of one field of
 * the series screen (REQ-BAG-011) — closes as soon as that field is read, never reads the number.
 */
export type ScanTarget = "club" | "model" | "shaft";

/** Delay granted after the shaft model is read, to also catch the flex printed nearby. */
const SHAFT_FLEX_GRACE_MS = 2500;

function targetReached(target: ScanTarget, r: ClubScanResult, shaftSince: number | null, now: number): boolean {
  const ok = (k: keyof ClubScanFields) => {
    const f = r.fields[k];
    return !!f && f.confidence >= CONFIRM_THRESHOLD && f.source !== "catalog_stock";
  };
  if (target === "model") return ok("brand") && ok("model");
  if (target === "shaft") return ok("shaftModel") && (ok("shaftFlex") || (shaftSince !== null && now - shaftSince > SHAFT_FLEX_GRACE_MS));
  return false;
}

export function ClubScanCamera({
  categoryHint,
  palette,
  onConfident,
  onManualFallback,
  target = "club",
}: {
  target?: ScanTarget;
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
  const memoryRef = useRef(createScanMemory());
  const lockedRef = useRef<Set<string>>(new Set());
  const shaftSinceRef = useRef<number | null>(null);
  /** Head picked with one tap (the sole number is not readable by on-device OCR). */
  const chosenHeadRef = useRef<{ familyId: string; presetId: string } | null>(null);
  const [stopped, setStopped] = useState(false);
  const [torch, setTorch] = useState(false);
  /** Dev builds only: records what the OCR receives, to replay and tune detection offline. */
  const [recording, setRecording] = useState(false);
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
      // Free sweep: everything read since the scan started is matched together, so the
      // script logo (back of the head), the number (sole, read sideways or upright: the native
      // view reads each frame in 3 orientations) and the shaft label combine whatever the order.
      const union = rememberFrame(memoryRef.current, lines);
      if (union.length === 0) return;
      let next = matchClubFromOcr(union, categoryHint);
      const chosen = chosenHeadRef.current;
      if (chosen && next.familyId === chosen.familyId) next = applyHeadChoice(next, chosen.presetId);
      resultRef.current = next;
      setResult(next);
      const locked = lockedKeys(next);
      const gained = [...locked].some((k) => !lockedRef.current.has(k));
      lockedRef.current = locked;
      if (target !== "club") {
        const now = Date.now();
        const sm = next.fields.shaftModel;
        if (sm && sm.source === "ocr" && sm.confidence >= CONFIRM_THRESHOLD && shaftSinceRef.current === null) shaftSinceRef.current = now;
        if (targetReached(target, next, shaftSinceRef.current, now)) finish(next);
        else if (gained) Haptics.selectionAsync().catch(() => {});
        return;
      }
      if (isIdentityConfident(next) && fieldsToConfirm(next).length === 0) finish(next);
      else if (gained) Haptics.selectionAsync().catch(() => {});
    },
    [categoryHint, finish, target]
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

  const pickHead = (presetId: string) => {
    const r = resultRef.current;
    if (!r?.familyId) return;
    chosenHeadRef.current = { familyId: r.familyId, presetId };
    const next = applyHeadChoice(r, presetId);
    resultRef.current = next;
    setResult(next);
    Haptics.selectionAsync().catch(() => {});
    lockedRef.current = lockedKeys(next);
  };
  const restart = () => {
    chosenHeadRef.current = null;
    memoryRef.current = createScanMemory();
    lockedRef.current = new Set();
    resultRef.current = null;
    setResult(null);
    setLastLines([]);
  };
  const locked = lockedKeys(result);
  const checklist =
    target === "model"
      ? CHECKLIST.filter((c) => c.label === "Marque" || c.label === "Modèle")
      : target === "shaft"
        ? CHECKLIST.filter((c) => c.label === "Shaft" || c.label === "Flex")
        : CHECKLIST;
  const identityOk = target === "club" && isIdentityConfident(result);
  const modelLocked = (result?.fields.model?.confidence ?? 0) >= CONFIRM_THRESHOLD;
  const headMissing = target === "club" && modelLocked && !locked.has("N° / loft");
  const heads = headMissing ? familyHeads(result) : [];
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
            cropRect={SCAN_RECT_PROP}
            torch={torch}
            debugRecord={__DEV__ && recording}
            onText={onText}
            onError={onNativeError}
          />
        ) : null}
        <View pointerEvents="none" style={styles.scanFrame}>
          <Text style={styles.scanFrameText}>
            {target === "model" ? "DOS DE LA TÊTE" : target === "shaft" ? "ÉTIQUETTE DU SHAFT" : "TOURNEZ AUTOUR DU CLUB"}
          </Text>
        </View>
        {LiveCam ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel="Lampe"
            accessibilityState={{ checked: torch }}
            onPress={() => setTorch((v) => !v)}
            style={[styles.torchBtn, torch ? { backgroundColor: "#FACC15" } : null]}
          >
            <MaterialCommunityIcons name={torch ? "flashlight" : "flashlight-off"} size={20} color={torch ? "#0F172A" : "#F8FAFC"} />
          </Pressable>
        ) : null}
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

      <View style={styles.checklist}>
        {checklist.map((item) => {
          const ok = locked.has(item.label);
          return (
            <View key={item.label} style={styles.checkItem}>
              <MaterialCommunityIcons
                name={ok ? "check-circle" : "circle-outline"}
                size={16}
                color={ok ? "#22C55E" : palette.textSecondary}
              />
              <Text style={[styles.checkText, { color: ok ? palette.textPrimary : palette.textSecondary }]}>{item.label}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.chipWrap}>
        {chips.length === 0 ? (
          <Text style={[styles.note, { color: palette.textSecondary }]}>
            {target === "model"
              ? "Visez le dos de la tête : le nom du modèle. Se ferme dès qu’il est lu."
              : target === "shaft"
                ? "Visez l’étiquette du shaft, tournez-le si besoin pour lire le flex."
                : "Bougez lentement autour du club : dos de la tête, semelle, puis l’étiquette du shaft, en gardant le texte dans le cadre. Gravure peu contrastée : allumez la lampe."}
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

      {heads.length > 0 ? (
        <View style={styles.headPicker}>
          <Text style={[styles.headPickerTitle, { color: palette.textPrimary }]}>
            Quel numéro ? <Text style={{ color: palette.textSecondary, fontWeight: "500" }}>(le chiffre gravé n’est pas lisible par la caméra)</Text>
          </Text>
          <View style={styles.chipWrap}>
            {heads.map((h) => (
              <Pressable
                key={h.id}
                accessibilityRole="button"
                onPress={() => pickHead(h.id)}
                style={[styles.headChip, { borderColor: palette.cobaltPrimary }]}
              >
                <Text style={[styles.headChipText, { color: palette.textPrimary }]}>{h.code.replace(/i$/, "")}</Text>
                <Text style={[styles.headChipSub, { color: palette.textSecondary }]}>{h.loftDeg}°</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {__DEV__ && LiveCam ? (
        <Pressable
          onPress={() => setRecording((v) => !v)}
          style={[styles.restartBtn, recording ? { backgroundColor: "rgba(239,68,68,0.12)", borderRadius: 10 } : null]}
        >
          <MaterialCommunityIcons name={recording ? "record-rec" : "record-circle-outline"} size={18} color="#EF4444" />
          <Text style={[styles.restartText, { color: recording ? "#EF4444" : palette.textSecondary }]}>
            {recording ? "Enregistrement du scan (dev) · toucher pour arrêter" : "Enregistrer ce scan (dev)"}
          </Text>
        </Pressable>
      ) : null}

      {identityOk ? (
        <Pressable
          onPress={() => result && finish(result)}
          style={[styles.btn, { backgroundColor: palette.cobaltPrimary, marginTop: 14 }]}
        >
          <MaterialCommunityIcons name="check" size={18} color="#FFFFFF" />
          <Text style={styles.btnText}>
            {fieldsToConfirm(result).length > 0 ? "Valider (shaft à compléter)" : "Valider ce club"}
          </Text>
        </Pressable>
      ) : null}

      {result ? (
        <Pressable onPress={restart} style={styles.restartBtn}>
          <MaterialCommunityIcons name="restart" size={16} color={palette.textSecondary} />
          <Text style={[styles.restartText, { color: palette.textSecondary }]}>Recommencer la lecture</Text>
        </Pressable>
      ) : null}

      {target === "club" && (showFallback || !extractor) && !identityOk ? (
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
    left: `${SCAN_RECT.left * 100}%`,
    right: `${(1 - SCAN_RECT.right) * 100}%`,
    top: `${SCAN_RECT.top * 100}%`,
    bottom: `${(1 - SCAN_RECT.bottom) * 100}%`,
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
  headPicker: { marginTop: 14 },
  headPickerTitle: { fontSize: 14, fontWeight: "700" },
  headChip: { minWidth: 52, alignItems: "center", borderWidth: 1.5, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10 },
  headChipText: { fontSize: 17, fontWeight: "800" },
  headChipSub: { fontSize: 11 },
  torchBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(2,6,23,0.7)",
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
  checklist: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  checkItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  checkText: { fontSize: 13, fontWeight: "600" },
  restartBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10, paddingVertical: 6 },
  restartText: { fontSize: 13, fontWeight: "600" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 13, fontWeight: "600" },
  rawText: { fontSize: 11, marginTop: 8, fontStyle: "italic" },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16 },
  btnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  fallbackBtn: { marginTop: 14, borderWidth: 1.5, backgroundColor: "transparent" },
});

/**
 * Real swing clip recorder for the live session (REQ-SYNC-001, REQ-SYNC-014).
 *
 * Tap "Frappe réelle" / "Coup d'essai" → the camera records a clip (auto-stop after
 * MAX_CLIP_S, or tap again to stop) → the clip is handed to `onClip` which runs the local
 * MediaPipe analysis with the golfer's height, handedness and active bag club.
 * The audio track is kept (silent technical sensor for impact sync, ADR-0006).
 */
import React, { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { KinetraCameraHandle } from "../../modules/kinetra-camera/index.ts";
import { FALLBACK_MODE, KinetraCameraView, zoomForLens } from "./swing-camera.tsx";
import { cameraKey } from "../domain/video-mode.ts";
import { useKinetra } from "../state/kinetra-store.tsx";

const MAX_CLIP_S = 8;

export type RecordingKind = null | "real" | "dry";
export interface SwingRecorderHandle {
  /** Starts a clip of this kind, or stops the clip in progress. */
  toggle: (kind: "real" | "dry") => void;
}

export const SwingRecorder = forwardRef<
  SwingRecorderHandle,
  {
    facing: "back" | "front";
    /** OLED mode: camera keeps recording under a black overlay; controls are rendered by the parent. */
    blackout: boolean;
    disabled?: boolean;
    /** Wall-clock bounds of the recording (phone Unix ms) for IMU / reference alignment (test mode). */
    onClip: (clip: {
      uri: string;
      isDrySwing: boolean;
      startedAtMs: number;
      stoppedAtMs: number;
      hasAudio: boolean;
      /** Ticket 23: frame rate asked for vs measured on the file (native camera only). */
      video?: { requestedFps: number; measuredFps: number; width: number; height: number };
    }) => void;
    onRecordingChange?: (kind: RecordingKind) => void;
    accent: string;
  }
>(function SwingRecorder({ facing, blackout, disabled, onClip, onRecordingChange, accent }, ref) {
  const camRef = useRef<CameraView>(null);
  const nativeRef = useRef<KinetraCameraHandle>(null);
  const { cameraLens, calibratedVideoModes } = useKinetra();
  const lens = facing === "back" ? cameraLens : "1x";
  // Ticket 23: the mode resolved at calibration for this camera + lens (auto or manual).
  const mode = calibratedVideoModes[cameraKey(facing, lens)] ?? FALLBACK_MODE;
  const [slowNote, setSlowNote] = useState<string | null>(null);
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const [ready, setReady] = useState(false);
  const [recording, setRecordingState] = useState<RecordingKind>(null);
  const setRecording = (k: RecordingKind) => {
    setRecordingState(k);
    onRecordingChange?.(k);
  };
  const [error, setError] = useState<string | null>(null);

  async function start(kind: "real" | "dry") {
    if (recording) {
      if (KinetraCameraView) nativeRef.current?.stopRecording().catch(() => {});
      else camRef.current?.stopRecording();
      return;
    }
    if (!ready || disabled) return;
    setError(null);
    setRecording(kind);
    try {
      if (KinetraCameraView) {
        const clip = await nativeRef.current?.startRecording(MAX_CLIP_S);
        if (clip?.uri) {
          const { requestedFps, measuredFps, width, height } = clip;
          setSlowNote(
            requestedFps > 0 && measuredFps > 0 && measuredFps < requestedFps * 0.9
              ? `Filmé à ${Math.round(measuredFps)} fps au lieu de ${requestedFps} : sans doute trop peu de lumière.`
              : null
          );
          onClip({
            uri: clip.uri,
            isDrySwing: kind === "dry",
            startedAtMs: clip.startedAtMs,
            stoppedAtMs: clip.stoppedAtMs,
            hasAudio: clip.hasAudio,
            video: { requestedFps, measuredFps, width, height },
          });
        }
        return;
      }
      const startedAtMs = Date.now();
      const video = await camRef.current?.recordAsync({ maxDuration: MAX_CLIP_S });
      if (video?.uri) {
        onClip({ uri: video.uri, isDrySwing: kind === "dry", startedAtMs, stoppedAtMs: Date.now(), hasAudio: Boolean(micPerm?.granted) });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRecording(null);
    }
  }

  useImperativeHandle(ref, () => ({ toggle: (kind) => void start(kind) }));

  if (!camPerm?.granted) {
    return (
      <Pressable onPress={() => requestCam()} style={[styles.permBtn, { borderColor: accent }]}>
        <MaterialCommunityIcons name="camera" size={18} color={accent} />
        <Text style={[styles.permText, { color: accent }]}>Autoriser la caméra pour filmer les swings</Text>
      </Pressable>
    );
  }

  const micOk = Boolean(micPerm?.granted);

  return (
    <View style={blackout ? StyleSheet.absoluteFill : null}>
      <View style={[styles.camBox, blackout && StyleSheet.absoluteFill]}>
        {KinetraCameraView ? (
          <KinetraCameraView
            ref={nativeRef}
            style={StyleSheet.absoluteFill}
            facing={facing}
            zoom={zoomForLens(facing, lens)}
            fps={mode.fps}
            quality={mode.quality}
            highSpeed={mode.highSpeed}
            mute={!micOk}
            onCameraReady={() => setReady(true)}
            onCameraError={(e) => setError(e.nativeEvent.message)}
          />
        ) : (
          <CameraView
            ref={camRef}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mode="video"
            mute={!micOk}
            onCameraReady={() => setReady(true)}
          />
        )}
        {blackout ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }]} /> : null}
        {recording ? (
          <View pointerEvents="none" style={styles.recPill}>
            <View style={styles.recDot} />
            <Text style={styles.recText}>
              REC · {recording === "dry" ? "essai" : "frappe"} · {KinetraCameraView ? `${mode.fps} fps · ` : ""}max {MAX_CLIP_S} s
            </Text>
          </View>
        ) : null}
      </View>

      {!blackout ? (
        <>
          {!micOk ? (
            <Pressable onPress={() => requestMic()}>
              <Text style={styles.note}>
                Micro non autorisé : la synchro d’impact par le son est désactivée. Toucher pour autoriser.
              </Text>
            </Pressable>
          ) : null}
          {error ? <Text style={[styles.note, { color: "#F97316" }]}>Erreur enregistrement : {error}</Text> : null}
          {slowNote ? <Text style={[styles.note, { color: "#FDBA74" }]}>{slowNote}</Text> : null}
          <View style={styles.row}>
            <RecButton label={recording === "real" ? "Arrêter" : "Frappe réelle"} icon={recording === "real" ? "stop" : "record-rec"} active={recording === "real"} disabled={!ready || disabled || recording === "dry"} onPress={() => start("real")} accent={accent} />
            <RecButton label={recording === "dry" ? "Arrêter" : "Coup d’essai"} icon={recording === "dry" ? "stop" : "weather-windy"} active={recording === "dry"} disabled={!ready || disabled || recording === "real"} onPress={() => start("dry")} accent={accent} />
          </View>
        </>
      ) : null}
    </View>
  );
});

function RecButton({
  label,
  icon,
  active,
  disabled,
  onPress,
  accent,
}: {
  label: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  accent: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.recBtn,
        { borderColor: accent, backgroundColor: active ? accent : "transparent", opacity: disabled ? 0.45 : 1 },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={18} color={active ? "#FFFFFF" : accent} />
      <Text style={[styles.recBtnText, { color: active ? "#FFFFFF" : accent }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  camBox: { height: 260, borderRadius: 16, overflow: "hidden", backgroundColor: "#05080F" },
  recPill: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(2,6,23,0.75)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#EF4444" },
  recText: { color: "#F8FAFC", fontSize: 12, fontWeight: "700" },
  row: { flexDirection: "row", gap: 10, marginTop: 12 },
  recBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 13,
  },
  recBtnText: { fontSize: 15, fontWeight: "700" },
  permBtn: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderRadius: 14, padding: 14 },
  permText: { fontSize: 14, fontWeight: "700" },
  note: { fontSize: 12.5, color: "#94A3B8", marginTop: 8 },
});

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { INITIAL_SHOT_TELEMETRY, KINETRA_BAG_14_CLUBS, buildTrajectoryCurve } from "../data/telemetryPresets.ts";
import {
  ALL_DETAIL_METRIC_IDS,
  DEFAULT_DETAIL_METRIC_IDS,
  type CameraAngle,
  type CameraPlacement,
  type MobileShot,
  type RealMediaPipeVideoData,
} from "../domain/metric-catalog.ts";
import {
  BUILTIN_MARK_PRESETS,
  DEFAULT_MARKS_STATE,
  buildAllMarksState,
  type MarkKey,
  type MarkPreset,
  type MarksState,
} from "../domain/marks-catalog.ts";
import {
  compensateAngleForRoll,
  compensateVerticalCmForPitch,
  type TripodCalibrationSnapshot,
} from "../domain/tripod-calibration.ts";
import { useSystemResolvedTheme, type ThemeMode } from "../theme/use-kinetra-theme.ts";

const STORAGE_KEY_PREFS = "kinetra.native.prefs.v1";
const STORAGE_KEY_DETAIL_METRICS = "kinetra.native.detailMetrics.v1";
const STORAGE_KEY_CUSTOM_PRESETS = "kinetra.native.markPresets.v1";

export type ScreenDisplayMode = "auto" | "on" | "off";
export type CoachEngineMode = "v1" | "v2";
export type PauseReason = "none" | "manual" | "browsing" | "tripod_moved";

export interface DevicesState {
  camera: boolean;
  imu: boolean;
  radar: boolean;
}

function buildInitialMobileShots(): MobileShot[] {
  const realIron7 = INITIAL_SHOT_TELEMETRY[0];
  const realIron6 = INITIAL_SHOT_TELEMETRY[1];
  return [
    // 1. i7 back view.mov — REAL simulator numbers visible on screen (113.4m, 76.8/96.5 mph, 1.26, 7640 rpm)
    {
      ...realIron7,
      id: "user-iron7-dec2024",
      label: "Fer 7 · Vue DTL (i7 back view)",
      badge: "SIMULATEUR",
      timestamp: "Simulateur · Fer 7 DTL",
      cameraAngle: "dtl",
      cameraPlacement: "rear",
      favorite: true,
      isDrySwing: false,
      telemetryMode: "simulator_verified",
      videoKey: "dtl",
      earlyExtensionCm: 1.9,
      pelvicShiftCm: 6.1,
      hipToLeadWallCm: 0.4,
      spineP1Deg: 38,
      spineP7Deg: 36,
      headStabilityCm: 1.4,
      shaftLeanDeg: -3,
      lagAngleDeg: 94,
      leadArmExtP8Deg: 168,
      feelNote: "",
    },
    // 2. i7 front view.mov — same Fer 7 simulator session (Face-On)
    {
      ...realIron7,
      id: "user-iron7-faceon",
      label: "Fer 7 · Vue Face-On (i7 front view)",
      badge: "SIMULATEUR",
      timestamp: "Simulateur · Fer 7 Face-On",
      cameraAngle: "face_on",
      cameraPlacement: "front",
      favorite: false,
      isDrySwing: false,
      telemetryMode: "simulator_verified",
      videoKey: "face_on",
      earlyExtensionCm: 1.8,
      pelvicShiftCm: 4.8,
      hipToLeadWallCm: -1.6,
      spineP1Deg: 38,
      spineP7Deg: 35,
      headStabilityCm: 1.3,
      shaftLeanDeg: 2,
      lagAngleDeg: 94,
      leadArmExtP8Deg: 161,
      feelNote: "",
    },
    // 3. 6 iron.mov — Video-only real swing (no simulator screen -> only MediaPipe biomechanics & tempo!)
    {
      ...realIron6,
      id: "user-iron6-apr2025",
      label: "Fer 6 · Vue Face-On (6 iron.mov)",
      badge: "VIDÉO SEULE",
      timestamp: "Practice · Fer 6 Face-On",
      cameraAngle: "face_on",
      cameraPlacement: "front",
      favorite: false,
      isDrySwing: false,
      telemetryMode: "video_only",
      videoKey: "face_on_ref",
      earlyExtensionCm: 1.7,
      pelvicShiftCm: 4.5,
      hipToLeadWallCm: -2.2,
      spineP1Deg: 37,
      spineP7Deg: 35,
      headStabilityCm: 1.4,
      shaftLeanDeg: 1,
      lagAngleDeg: 93,
      leadArmExtP8Deg: 150.3,
      feelNote: "",
    },
  ];
}

function buildInitialDrySwings(): MobileShot[] {
  const base = INITIAL_SHOT_TELEMETRY[0];
  return [
    {
      ...base,
      id: "dry-swing-1",
      label: "Coup d'essai #1 · Fer 7",
      badge: "ESSAI",
      timestamp: "09:47",
      cameraAngle: "face_on",
      cameraPlacement: "front",
      favorite: false,
      isDrySwing: true,
      telemetryMode: "video_only",
      videoKey: "face_on",
      clubSpeedMph: 80.5,
      clubSpeedKmh: 129.5,
      tempoRatio: 3.1,
      earlyExtensionCm: 1.6,
      pelvicShiftCm: 5.5,
      hipToLeadWallCm: -0.5,
      spineP1Deg: 38,
      spineP7Deg: 37,
      headStabilityCm: 1.2,
      shaftLeanDeg: -2,
      lagAngleDeg: 92,
      leadArmExtP8Deg: 168,
      feelNote: "",
    },
  ];
}

interface KinetraContextValue {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  resolvedTheme: ReturnType<typeof useSystemResolvedTheme>;

  activeClubSlot: number;
  setActiveClubSlot: (slotId: number) => void;
  ballType: "range_ball" | "tour_ball";
  setBallType: (b: "range_ball" | "tour_ball") => void;
  devices: DevicesState;
  toggleDevice: (key: keyof DevicesState) => void;

  cameraPlacement: CameraPlacement;
  setCameraPlacement: (p: CameraPlacement) => void;
  cameraLens: "0.5x" | "1x";
  setCameraLens: (l: "0.5x" | "1x") => void;
  detectedAngle: CameraAngle;
  setDetectedAngle: (a: CameraAngle) => void;
  calibrationTilt: TripodCalibrationSnapshot;
  setCalibrationTilt: (snap: TripodCalibrationSnapshot) => void;
  screenDisplayMode: ScreenDisplayMode;
  setScreenDisplayMode: (m: ScreenDisplayMode) => void;
  isBlackoutActive: boolean;
  cueFlashEnabled: boolean;
  setCueFlashEnabled: (v: boolean) => void;
  cueBeepEnabled: boolean;
  setCueBeepEnabled: (v: boolean) => void;
  showDryInHud: boolean;
  setShowDryInHud: (v: boolean) => void;

  sessionPaused: boolean;
  pauseReason: PauseReason;
  pauseSession: (reason: PauseReason) => void;
  resumeSession: () => void;

  shots: MobileShot[];
  drySwings: MobileShot[];
  recordNewShot: (opts: { isDrySwing?: boolean; localVideoUri?: string }) => MobileShot;
  toggleFavoriteShot: (id: string) => void;
  promoteDryToReal: (id: string) => void;
  clearDrySwings: () => void;
  deleteShot: (id: string) => void;
  updateShotFeelNote: (id: string, note: string) => void;

  detailMetrics: string[];
  toggleDetailMetric: (id: string) => void;
  setAllDetailMetrics: (all: boolean) => void;

  coachEngineMode: CoachEngineMode;
  setCoachEngineMode: (m: CoachEngineMode) => void;

  marks: MarksState;
  marksVisible: boolean;
  setMarksVisible: (v: boolean) => void;
  activeMarkPreset: string;
  customMarkPresets: MarkPreset[];
  toggleSingleMark: (key: MarkKey) => void;
  applyMarkPreset: (presetId: string) => void;
  saveCustomMarkPreset: (name: string) => void;
  deleteCustomMarkPreset: (presetId: string) => void;

  companionUrl: string;
  setCompanionUrl: (u: string) => void;
  realAiVideos: Record<string, RealMediaPipeVideoData>;
  importingVideo: boolean;
  importStatusText: string;
  importVideoFromGallery: () => Promise<MobileShot | null>;
}

const KinetraContext = createContext<KinetraContextValue | null>(null);

export function KinetraProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>("light");
  const [activeClubSlot, setActiveClubSlotState] = useState<number>(7);
  const [ballType, setBallTypeState] = useState<"range_ball" | "tour_ball">("range_ball");
  const [devices, setDevices] = useState<DevicesState>({ camera: true, imu: true, radar: false });
  const [cameraPlacement, setCameraPlacementState] = useState<CameraPlacement>("rear");
  const [cameraLens, setCameraLensState] = useState<"0.5x" | "1x">("0.5x");
  const [detectedAngle, setDetectedAngleState] = useState<CameraAngle>("dtl");
  const [calibrationTilt, setCalibrationTilt] = useState<TripodCalibrationSnapshot>({
    rollDeg: 0,
    pitchDeg: 0,
    status: "level",
    autoCorrected: false,
    overridden: false,
  });
  const [screenDisplayMode, setScreenDisplayModeState] = useState<ScreenDisplayMode>("auto");
  const [cueFlashEnabled, setCueFlashEnabled] = useState<boolean>(true);
  const [cueBeepEnabled, setCueBeepEnabled] = useState<boolean>(false);
  const [showDryInHud, setShowDryInHud] = useState<boolean>(false);
  const [sessionPaused, setSessionPaused] = useState<boolean>(false);
  const [pauseReason, setPauseReason] = useState<PauseReason>("none");

  const [shots, setShots] = useState<MobileShot[]>(() => buildInitialMobileShots());
  const [drySwings, setDrySwings] = useState<MobileShot[]>(() => buildInitialDrySwings());
  const [detailMetrics, setDetailMetrics] = useState<string[]>(DEFAULT_DETAIL_METRIC_IDS);
  const [coachEngineMode, setCoachEngineModeState] = useState<CoachEngineMode>("v1");

  const [marks, setMarks] = useState<MarksState>(DEFAULT_MARKS_STATE);
  const [marksVisible, setMarksVisible] = useState<boolean>(true);
  const [activeMarkPreset, setActiveMarkPreset] = useState<string>("essentiel");
  const [customMarkPresets, setCustomMarkPresets] = useState<MarkPreset[]>([]);
  const [companionUrl, setCompanionUrl] = useState<string>(
    "https://demanghon-20qd003mmz.tail33bc2e.ts.net:8443"
  );
  const [realAiVideos, setRealAiVideos] = useState<Record<string, RealMediaPipeVideoData>>({});
  const [importingVideo, setImportingVideo] = useState<boolean>(false);
  const [importStatusText, setImportStatusText] = useState<string>("");

  const resolvedTheme = useSystemResolvedTheme(themeMode);

  // Fetch real MediaPipe Pose Full coordinates for built-in swing videos from Tailscale companion server
  useEffect(() => {
    let cancelled = false;
    const base = companionUrl.replace(/\/$/, "");
    if (!base) return;
    fetch(`${base}/api/real-ai-analysis`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.mediapipe?.videos) {
          setRealAiVideos(data.mediapipe.videos);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [companionUrl]);

  // Hydrate persisted preferences from Pixel 9 Pro local storage
  useEffect(() => {
    (async () => {
      try {
        const [rawPrefs, rawMetrics, rawPresets] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_PREFS),
          AsyncStorage.getItem(STORAGE_KEY_DETAIL_METRICS),
          AsyncStorage.getItem(STORAGE_KEY_CUSTOM_PRESETS),
        ]);
        if (rawPrefs) {
          const p = JSON.parse(rawPrefs);
          if (p.themeMode) setThemeModeState(p.themeMode);
          if (typeof p.activeClubSlot === "number") setActiveClubSlotState(p.activeClubSlot);
          if (p.ballType) setBallTypeState(p.ballType);
          if (p.cameraPlacement) setCameraPlacementState(p.cameraPlacement);
          if (p.cameraLens) setCameraLensState(p.cameraLens);
          if (p.detectedAngle) setDetectedAngleState(p.detectedAngle);
          if (p.screenDisplayMode) setScreenDisplayModeState(p.screenDisplayMode);
          if (typeof p.cueFlashEnabled === "boolean") setCueFlashEnabled(p.cueFlashEnabled);
          if (p.coachEngineMode) setCoachEngineModeState(p.coachEngineMode);
          if (typeof p.companionUrl === "string") setCompanionUrl(p.companionUrl);
        }
        if (rawMetrics) {
          const parsed = JSON.parse(rawMetrics);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setDetailMetrics(parsed.filter((id: string) => ALL_DETAIL_METRIC_IDS.includes(id)));
          }
        }
        if (rawPresets) {
          const parsed = JSON.parse(rawPresets);
          if (Array.isArray(parsed)) setCustomMarkPresets(parsed);
        }
      } catch {
        // Ignore storage errors on first launch
      } finally {
        setHydrated(true);
      }
    })();
  }, []);

  // Persist user preferences cleanly
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(
      STORAGE_KEY_PREFS,
      JSON.stringify({
        themeMode,
        activeClubSlot,
        ballType,
        cameraPlacement,
        cameraLens,
        detectedAngle,
        screenDisplayMode,
        cueFlashEnabled,
        coachEngineMode,
        companionUrl,
      })
    ).catch(() => {});
  }, [
    hydrated,
    themeMode,
    activeClubSlot,
    ballType,
    cameraPlacement,
    cameraLens,
    detectedAngle,
    screenDisplayMode,
    cueFlashEnabled,
    coachEngineMode,
    companionUrl,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY_DETAIL_METRICS, JSON.stringify(detailMetrics)).catch(() => {});
  }, [hydrated, detailMetrics]);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY_CUSTOM_PRESETS, JSON.stringify(customMarkPresets)).catch(() => {});
  }, [hydrated, customMarkPresets]);

  const isBlackoutActive = useMemo(() => {
    if (sessionPaused) return false;
    if (screenDisplayMode === "off") return true;
    if (screenDisplayMode === "on") return false;
    return cameraPlacement === "rear";
  }, [sessionPaused, screenDisplayMode, cameraPlacement]);

  function hapticTick() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }

  function toggleDevice(key: keyof DevicesState) {
    if (key === "camera") return;
    hapticTick();
    setDevices((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function recordNewShot(opts: { isDrySwing?: boolean; localVideoUri?: string }): MobileShot {
    Haptics.notificationAsync(
      opts.isDrySwing
        ? Haptics.NotificationFeedbackType.Warning
        : Haptics.NotificationFeedbackType.Success
    ).catch(() => {});

    const club =
      KINETRA_BAG_14_CLUBS.find((c) => c.slotId === activeClubSlot) ?? KINETRA_BAG_14_CLUBS[6];
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const clubSpeedMph = Number((78 + (14 - club.slotId) * 2.1 + (Math.random() - 0.5) * 3.5).toFixed(1));
    const smashFactor = Number((club.targetSmash - 0.04 + (Math.random() - 0.5) * 0.06).toFixed(2));
    const ballSpeedMph = Number((clubSpeedMph * smashFactor).toFixed(1));
    const carryDistanceM = Number((ballSpeedMph * 1.18).toFixed(1));
    const tourNormalizedCarryM = Number((carryDistanceM * 1.08).toFixed(1));
    const apexHeightM = Number((22 + Math.random() * 6).toFixed(1));
    const lateralDispersionM = Number(((Math.random() - 0.5) * 7.2).toFixed(1));
    const flightTimeS = Number((4.8 + Math.random() * 0.8).toFixed(1));
    const strikeOptions: ("heel" | "center" | "toe")[] = ["center", "center", "toe", "heel"];
    const strikeLocation = strikeOptions[Math.floor(Math.random() * strikeOptions.length)];
    const strikeOffsetMm = strikeLocation === "center" ? 2 : strikeLocation === "toe" ? 8 : -7;
    const isFace = detectedAngle === "face_on";
    const newShot: MobileShot = {
      id: `shot-${Date.now()}`,
      label: `${club.name} · ${isFace ? "Face-On" : "DTL"}`,
      badge: opts.isDrySwing ? "ESSAI" : `COUP #${shots.length + 1}`,
      timestamp: hhmm,
      clubSlotId: club.slotId,
      clubName: club.name,
      shaftModel: "Standard",
      ballType,
      carryDistanceM,
      tourNormalizedCarryM,
      totalDistanceM: Number((tourNormalizedCarryM * 1.07).toFixed(1)),
      ballSpeedMph,
      ballSpeedKmh: Number((ballSpeedMph * 1.609).toFixed(1)),
      clubSpeedMph,
      clubSpeedKmh: Number((clubSpeedMph * 1.609).toFixed(1)),
      smashFactor,
      launchAngleDeg: Number((club.loftDeg * 0.55).toFixed(1)),
      backspinRpm: Math.round(club.targetSpinRpm + (Math.random() - 0.5) * 700),
      sidespinRpm: lateralDispersionM < 0 ? -320 : 280,
      apexHeightM,
      flightTimeS,
      lateralDispersionM,
      shotShape:
        Math.abs(lateralDispersionM) < 1.5
          ? "Droit"
          : lateralDispersionM < 0
            ? "Draw léger"
            : "Fade léger",
      clubPathDeg: Number(((Math.random() - 0.35) * 4.2).toFixed(1)),
      faceAngleDeg: Number(((Math.random() - 0.5) * 3.0).toFixed(1)),
      faceToPathDeg: Number(((Math.random() - 0.5) * 2.6).toFixed(1)),
      attackAngleDeg: Number((-3.2 + (Math.random() - 0.5) * 1.4).toFixed(1)),
      dynamicLoftDeg: Number((club.loftDeg - 7.5).toFixed(1)),
      strikeLocation,
      strikeOffsetMm,
      strikeVerticalMm: -1.2,
      axialGyroTwistDegS: Math.round(-strikeOffsetMm * 18),
      impactPeakG: 15.8,
      leadDeflectionMm: 11.2,
      toeDownDeflectionMm: 3.1,
      dynamicLoftDeltaDeg: 1.2,
      kickVelocityMS: 0.98,
      backswingMs: 840,
      downswingMs: 280,
      tempoRatio: Number((2.8 + Math.random() * 0.45).toFixed(2)),
      trajectory: buildTrajectoryCurve(tourNormalizedCarryM, apexHeightM, lateralDispersionM, flightTimeS),
      metricInsight: "Capture on-device Pixel 9 Pro.",
      cameraAngle: detectedAngle,
      cameraPlacement,
      favorite: false,
      isDrySwing: Boolean(opts.isDrySwing),
      telemetryMode: devices.radar ? "radar_live" : devices.imu ? "imu_live" : "video_only",
      localVideoUri: opts.localVideoUri,
      calibrationRollDeg: calibrationTilt.rollDeg,
      calibrationPitchDeg: calibrationTilt.pitchDeg,
      calibrationAutoCorrected: calibrationTilt.autoCorrected,
      earlyExtensionCm: calibrationTilt.autoCorrected
        ? compensateVerticalCmForPitch(
            isFace ? 1.8 : Number((1.9 + Math.random() * 2.1).toFixed(1)),
            calibrationTilt.pitchDeg
          )
        : isFace
          ? 1.8
          : Number((1.9 + Math.random() * 2.1).toFixed(1)),
      pelvicShiftCm: isFace ? Number((4.5 + Math.random() * 2.2).toFixed(1)) : 6.0,
      hipToLeadWallCm: isFace ? Number((-2.4 + Math.random() * 2.5).toFixed(1)) : 0.3,
      spineP1Deg: calibrationTilt.autoCorrected
        ? compensateAngleForRoll(38, calibrationTilt.rollDeg)
        : 38,
      spineP7Deg: calibrationTilt.autoCorrected
        ? compensateAngleForRoll(35, calibrationTilt.rollDeg)
        : 35,
      headStabilityCm: calibrationTilt.autoCorrected
        ? compensateVerticalCmForPitch(1.3, calibrationTilt.pitchDeg)
        : 1.3,
      shaftLeanDeg: isFace ? (Math.random() > 0.5 ? 2 : -3) : -4,
      lagAngleDeg: 93,
      leadArmExtP8Deg: isFace ? 156 : 168,
      feelNote: "",
    };

    if (opts.isDrySwing) {
      setDrySwings((prev) => [newShot, ...prev]);
    } else {
      setShots((prev) => [newShot, ...prev]);
    }
    return newShot;
  }

  function toggleFavoriteShot(id: string) {
    hapticTick();
    setShots((prev) => prev.map((s) => (s.id === id ? { ...s, favorite: !s.favorite } : s)));
  }

  function promoteDryToReal(id: string) {
    hapticTick();
    setDrySwings((prev) => {
      const target = prev.find((d) => d.id === id);
      if (target) {
        setShots((sPrev) => [{ ...target, isDrySwing: false, badge: `COUP #${sPrev.length + 1}` }, ...sPrev]);
      }
      return prev.filter((d) => d.id !== id);
    });
  }

  function clearDrySwings() {
    hapticTick();
    setDrySwings([]);
  }

  function deleteShot(id: string) {
    hapticTick();
    setShots((prev) => prev.filter((s) => s.id !== id));
  }

  function updateShotFeelNote(id: string, note: string) {
    setShots((prev) => prev.map((s) => (s.id === id ? { ...s, feelNote: note } : s)));
  }

  function toggleDetailMetric(id: string) {
    hapticTick();
    setDetailMetrics((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  }

  function setAllDetailMetrics(all: boolean) {
    hapticTick();
    setDetailMetrics(all ? [...ALL_DETAIL_METRIC_IDS] : [...DEFAULT_DETAIL_METRIC_IDS]);
  }

  function toggleSingleMark(key: MarkKey) {
    hapticTick();
    setMarksVisible(true);
    setActiveMarkPreset("custom");
    setMarks((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function applyMarkPreset(presetId: string) {
    hapticTick();
    setMarksVisible(true);
    if (presetId === "all") {
      setMarks(buildAllMarksState(true));
      setActiveMarkPreset("all");
      return;
    }
    if (presetId === "none") {
      setMarks(buildAllMarksState(false));
      setActiveMarkPreset("none");
      return;
    }
    const found = [...BUILTIN_MARK_PRESETS, ...customMarkPresets].find((p) => p.id === presetId);
    if (found) {
      setMarks({ ...buildAllMarksState(false), ...found.marks });
      setActiveMarkPreset(found.id);
    }
  }

  function saveCustomMarkPreset(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    hapticTick();
    const created: MarkPreset = {
      id: `user-${Date.now()}`,
      name: trimmed,
      marks: { ...marks },
    };
    setCustomMarkPresets((prev) => [...prev, created]);
    setActiveMarkPreset(created.id);
  }

  function deleteCustomMarkPreset(presetId: string) {
    hapticTick();
    setCustomMarkPresets((prev) => prev.filter((p) => p.id !== presetId));
    if (activeMarkPreset === presetId) setActiveMarkPreset("custom");
  }

  async function importVideoFromGallery(): Promise<MobileShot | null> {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        return null;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        quality: 1,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return null;
      }

      const asset = result.assets[0];
      setImportingVideo(true);
      setImportStatusText("Analyse MediaPipe Pose en cours…");

      let mpData: RealMediaPipeVideoData | null = null;
      const base = companionUrl.replace(/\/$/, "");
      if (base) {
        try {
          const localResp = await fetch(asset.uri);
          const blob = await localResp.blob();
          const upResp = await fetch(`${base}/api/analyze-video`, {
            method: "POST",
            headers: { "Content-Type": asset.mimeType || "video/mp4" },
            body: blob,
          });
          if (upResp.ok) {
            const payload = await upResp.json();
            if (payload?.ok && payload.analysis) {
              mpData = payload.analysis as RealMediaPipeVideoData;
            }
          }
        } catch {
          // Offline fallback: keep local video playable with exact native aspect ratio
        }
      }

      const club =
        KINETRA_BAG_14_CLUBS.find((c) => c.slotId === activeClubSlot) ?? KINETRA_BAG_14_CLUBS[6];
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const angle: CameraAngle = mpData?.camera_angle === "face_on" ? "face_on" : mpData?.camera_angle === "dtl" ? "dtl" : detectedAngle;
      const m = mpData?.metrics;
      const tempo = m?.tempo_ratio ?? 3.0;
      const videoW = mpData?.width || asset.width || 1080;
      const videoH = mpData?.height || asset.height || 1920;

      const importedShot: MobileShot = {
        ...INITIAL_SHOT_TELEMETRY[0],
        id: `import-${Date.now()}`,
        label: `Vidéo importée · ${club.name}`,
        badge: mpData ? "MEDIAPIPE RÉEL" : "VIDÉO SEULE",
        timestamp: hhmm,
        clubSlotId: club.slotId,
        clubName: club.name,
        ballType,
        // Never fabricate ball flight / radar / IMU metrics on a smartphone-only video!
        telemetryMode: "video_only",
        carryDistanceM: 0,
        tourNormalizedCarryM: 0,
        totalDistanceM: 0,
        ballSpeedMph: 0,
        ballSpeedKmh: 0,
        clubSpeedMph: 0,
        clubSpeedKmh: 0,
        smashFactor: 0,
        launchAngleDeg: 0,
        backspinRpm: 0,
        sidespinRpm: 0,
        apexHeightM: 0,
        flightTimeS: 0,
        lateralDispersionM: 0,
        shotShape: "Vidéo seule",
        cameraAngle: angle,
        cameraPlacement: angle === "face_on" ? "front" : "rear",
        favorite: false,
        isDrySwing: false,
        localVideoUri: asset.uri,
        videoWidth: videoW,
        videoHeight: videoH,
        realMediaPipe: mpData,
        tempoRatio: tempo,
        backswingMs: m?.backswing_ms ?? 840,
        downswingMs: m?.downswing_ms ?? 280,
        earlyExtensionCm: m?.early_extension_cm ?? 2.1,
        pelvicShiftCm: m?.pelvic_shift_cm ?? 5.4,
        hipToLeadWallCm: m?.hip_to_lead_wall_cm ?? -1.2,
        spineP1Deg: m?.spine_p1_deg ?? 38,
        spineP7Deg: m?.spine_p7_deg ?? 36,
        headStabilityCm: m?.head_stability_cm ?? 1.4,
        shaftLeanDeg: angle === "face_on" ? 1 : -3,
        lagAngleDeg: 94,
        leadArmExtP8Deg: m?.lead_arm_ext_p8_deg ?? 162,
        feelNote: mpData
          ? `Vidéo importée et analysée par MediaPipe Pose Full (${angle === "face_on" ? "Face-On" : "DTL"}).`
          : "Vidéo importée depuis la galerie (mode hors-ligne).",
      };

      setShots((prev) => [importedShot, ...prev]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return importedShot;
    } finally {
      setImportingVideo(false);
      setImportStatusText("");
    }
  }

  const value: KinetraContextValue = {
    themeMode,
    setThemeMode: (m) => {
      hapticTick();
      setThemeModeState(m);
    },
    resolvedTheme,
    activeClubSlot,
    setActiveClubSlot: (slotId) => {
      hapticTick();
      setActiveClubSlotState(slotId);
    },
    ballType,
    setBallType: (b) => {
      hapticTick();
      setBallTypeState(b);
    },
    devices,
    toggleDevice,
    cameraPlacement,
    setCameraPlacement: (p) => {
      hapticTick();
      setCameraPlacementState(p);
    },
    cameraLens,
    setCameraLens: (l) => {
      hapticTick();
      setCameraLensState(l);
    },
    detectedAngle,
    setDetectedAngle: (a) => {
      hapticTick();
      setDetectedAngleState(a);
    },
    calibrationTilt,
    setCalibrationTilt,
    screenDisplayMode,
    setScreenDisplayMode: (m) => {
      hapticTick();
      setScreenDisplayModeState(m);
    },
    isBlackoutActive,
    cueFlashEnabled,
    setCueFlashEnabled,
    cueBeepEnabled,
    setCueBeepEnabled,
    showDryInHud,
    setShowDryInHud,
    sessionPaused,
    pauseReason,
    pauseSession: (reason) => {
      hapticTick();
      setSessionPaused(true);
      setPauseReason(reason);
    },
    resumeSession: () => {
      hapticTick();
      setSessionPaused(false);
      setPauseReason("none");
    },
    shots,
    drySwings,
    recordNewShot,
    toggleFavoriteShot,
    promoteDryToReal,
    clearDrySwings,
    deleteShot,
    updateShotFeelNote,
    detailMetrics,
    toggleDetailMetric,
    setAllDetailMetrics,
    coachEngineMode,
    setCoachEngineMode: (m) => {
      hapticTick();
      setCoachEngineModeState(m);
    },
    marks,
    marksVisible,
    setMarksVisible,
    activeMarkPreset,
    customMarkPresets,
    toggleSingleMark,
    applyMarkPreset,
    saveCustomMarkPreset,
    deleteCustomMarkPreset,
    companionUrl,
    setCompanionUrl,
    realAiVideos,
    importingVideo,
    importStatusText,
    importVideoFromGallery,
  };

  return <KinetraContext.Provider value={value}>{children}</KinetraContext.Provider>;
}

export function useKinetra() {
  const ctx = useContext(KinetraContext);
  if (!ctx) throw new Error("useKinetra must be used inside KinetraProvider");
  return ctx;
}

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import type { CameraKey, Facing, VideoMode, VideoModeChoices } from "../domain/video-mode.ts";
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
import {
  clampHeightCm,
  DEFAULT_GOLFER_PROFILE,
  formatGpioBits,
  getNextAvailableSlotId,
  type BagClubItem,
  type GolferProfile,
  newClubId,
  withClubIds,
  withoutUntouchedDemoClubs,
} from "../domain/club-catalog.ts";
import { buildVideoShot } from "../domain/video-analysis.ts";
import { analyzeClipOnDevice } from "./pose-analysis.ts";
import { useSystemResolvedTheme, type ThemeMode } from "../theme/use-kinetra-theme.ts";

const STORAGE_KEY_PREFS = "kinetra.native.prefs.v1";
const STORAGE_KEY_DETAIL_METRICS = "kinetra.native.detailMetrics.v1";
const STORAGE_KEY_CUSTOM_PRESETS = "kinetra.native.markPresets.v1";
const STORAGE_KEY_BAG_CLUBS = "kinetra.native.bagClubs.v1";
const STORAGE_KEY_GOLFER_PROFILE = "kinetra.native.golferProfile.v1";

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
  bagClubs: BagClubItem[];
  addBagClub: (club: Omit<BagClubItem, "slotId" | "gpioBits" | "inBag">) => BagClubItem;
  updateBagClub: (slotId: number, patch: Partial<BagClubItem>) => void;
  removeBagClub: (slotId: number) => void;
  /** Several slot updates + additions in one state change (iron set sync). */
  applyBagChanges: (
    updates: Array<{ slotId: number; patch: Partial<BagClubItem> }>,
    adds: Array<Omit<BagClubItem, "slotId" | "gpioBits" | "inBag">>
  ) => void;
  resetBagToDefault: () => void;
  golferProfile: GolferProfile;
  updateGolferProfile: (patch: Partial<GolferProfile>) => void;
  ballType: "range_ball" | "tour_ball";
  setBallType: (b: "range_ball" | "tour_ball") => void;
  devices: DevicesState;
  toggleDevice: (key: keyof DevicesState) => void;

  cameraPlacement: CameraPlacement;
  setCameraPlacement: (p: CameraPlacement) => void;
  cameraLens: "0.5x" | "1x";
  setCameraLens: (l: "0.5x" | "1x") => void;
  /** Ticket 23: per camera side, "auto" (default) or a manual lens + mode ("1x:240@FHD", "0.5x:60@FHD"). */
  videoModeChoices: VideoModeChoices;
  setVideoModeChoice: (facing: Facing, choice: string) => void;
  /** Ticket 23: mode to film with per camera + lens, as resolved at calibration (auto or manual). */
  calibratedVideoModes: Partial<Record<CameraKey, VideoMode>>;
  setCalibratedVideoMode: (key: CameraKey, mode: VideoMode) => void;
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
  /** Records a real swing clip: the shot appears immediately ("ANALYSE…") and is filled by the local analysis. */
  recordNewShot: (opts: { isDrySwing?: boolean; localVideoUri: string; videoWidth?: number; videoHeight?: number; shotId?: string }) => Promise<MobileShot>;
  /** Golfer's own bag club currently selected for the session. */
  activeBagClub: BagClubItem | null;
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
  const [bagClubs, setBagClubs] = useState<BagClubItem[]>([]);
  const [golferProfile, setGolferProfile] = useState<GolferProfile>(DEFAULT_GOLFER_PROFILE);
  const [ballType, setBallTypeState] = useState<"range_ball" | "tour_ball">("range_ball");
  // No BLE integration yet: sensors start disconnected (the toggles are demo switches only).
  const [devices, setDevices] = useState<DevicesState>({ camera: true, imu: false, radar: false });
  const [cameraPlacement, setCameraPlacementState] = useState<CameraPlacement>("rear");
  const [cameraLens, setCameraLensState] = useState<"0.5x" | "1x">("0.5x");
  const [videoModeChoices, setVideoModeChoices] = useState<VideoModeChoices>({});
  const [calibratedVideoModes, setCalibratedVideoModes] = useState<Partial<Record<CameraKey, VideoMode>>>({});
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
        const [rawPrefs, rawMetrics, rawPresets, rawBag, rawProfile] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_PREFS),
          AsyncStorage.getItem(STORAGE_KEY_DETAIL_METRICS),
          AsyncStorage.getItem(STORAGE_KEY_CUSTOM_PRESETS),
          AsyncStorage.getItem(STORAGE_KEY_BAG_CLUBS),
          AsyncStorage.getItem(STORAGE_KEY_GOLFER_PROFILE),
        ]);
        if (rawPrefs) {
          const p = JSON.parse(rawPrefs);
          if (p.themeMode) setThemeModeState(p.themeMode);
          if (typeof p.activeClubSlot === "number") setActiveClubSlotState(p.activeClubSlot);
          if (p.ballType) setBallTypeState(p.ballType);
          if (p.cameraPlacement) setCameraPlacementState(p.cameraPlacement);
          if (p.cameraLens) setCameraLensState(p.cameraLens);
          if (p.videoModeChoices && typeof p.videoModeChoices === "object") setVideoModeChoices(p.videoModeChoices);
          if (p.calibratedVideoModes && typeof p.calibratedVideoModes === "object") setCalibratedVideoModes(p.calibratedVideoModes);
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
        if (rawBag) {
          const parsed = JSON.parse(rawBag);
          // The bag starts empty: demo clubs from earlier builds that the golfer never
          // touched are dropped once; scanned / edited clubs are kept.
          if (Array.isArray(parsed)) setBagClubs(withClubIds(withoutUntouchedDemoClubs(parsed)));
        }
        if (rawProfile) {
          const parsed = JSON.parse(rawProfile);
          if (parsed && typeof parsed === "object") {
            setGolferProfile({
              gender: parsed.gender === "female" ? "female" : "male",
              handedness: parsed.handedness === "left" ? "left" : "right",
              heightCm: clampHeightCm(parsed.heightCm ?? 178),
              profileConfigured: Boolean(parsed.profileConfigured),
            });
          }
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
        videoModeChoices,
        calibratedVideoModes,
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
    videoModeChoices,
    calibratedVideoModes,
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

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY_BAG_CLUBS, JSON.stringify(bagClubs)).catch(() => {});
  }, [hydrated, bagClubs]);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY_GOLFER_PROFILE, JSON.stringify(golferProfile)).catch(() => {});
  }, [hydrated, golferProfile]);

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

  function addBagClub(club: Omit<BagClubItem, "slotId" | "gpioBits" | "inBag">): BagClubItem {
    hapticTick();
    const slotId = getNextAvailableSlotId(bagClubs);
    const created: BagClubItem = {
      ...club,
      clubId: newClubId(),
      slotId,
      gpioBits: formatGpioBits(slotId),
      inBag: true,
    };
    setBagClubs((prev) => [...prev, created].sort((a, b) => a.slotId - b.slotId));
    return created;
  }

  function updateBagClub(slotId: number, patch: Partial<BagClubItem>) {
    hapticTick();
    setBagClubs((prev) => prev.map((c) => (c.slotId === slotId ? { ...c, ...patch } : c)));
  }

  function removeBagClub(slotId: number) {
    hapticTick();
    setBagClubs((prev) => {
      const next = prev.filter((c) => c.slotId !== slotId);
      if (activeClubSlot === slotId && next.length > 0) {
        setActiveClubSlotState(next[0].slotId);
      }
      return next;
    });
  }

  function applyBagChanges(
    updates: Array<{ slotId: number; patch: Partial<BagClubItem> }>,
    adds: Array<Omit<BagClubItem, "slotId" | "gpioBits" | "inBag">>
  ) {
    hapticTick();
    setBagClubs((prev) => {
      let next = prev.map((c) => {
        const u = updates.find((x) => x.slotId === c.slotId);
        return u ? { ...c, ...u.patch } : c;
      });
      for (const club of adds) {
        const slotId = getNextAvailableSlotId(next);
        next = [...next, { clubId: newClubId(), ...club, slotId, gpioBits: formatGpioBits(slotId), inBag: true }];
      }
      return next.sort((a, b) => a.slotId - b.slotId);
    });
  }

  function resetBagToDefault() {
    hapticTick();
    setBagClubs([]);
  }

  function updateGolferProfile(patch: Partial<GolferProfile>) {
    hapticTick();
    setGolferProfile((prev) => ({
      ...prev,
      ...patch,
      heightCm: patch.heightCm !== undefined ? clampHeightCm(patch.heightCm) : prev.heightCm,
      profileConfigured: true,
    }));
  }

  const activeBagClub = useMemo(
    () => bagClubs.find((c) => c.slotId === activeClubSlot && c.inBag) ?? bagClubs.find((c) => c.inBag) ?? null,
    [bagClubs, activeClubSlot]
  );

  /** On-device MediaPipe analysis with golfer + club context (ticket 20, REQ-SYNC-011..013). */
  async function analyzeClip(
    uri: string,
    club: BagClubItem,
    onProgress?: (fraction: number) => void
  ): Promise<RealMediaPipeVideoData | null> {
    return analyzeClipOnDevice(uri, { profile: golferProfile, club }, onProgress);
  }

  function nowHHMM() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }

  async function recordNewShot(opts: {
    isDrySwing?: boolean;
    localVideoUri: string;
    videoWidth?: number;
    videoHeight?: number;
    shotId?: string;
  }): Promise<MobileShot> {
    const club = activeBagClub;
    if (!club) throw new Error("Aucun club dans le sac");
    const isDry = Boolean(opts.isDrySwing);
    const id = opts.shotId ?? `shot-${Date.now()}`;
    const angleLabel = detectedAngle === "face_on" ? "Face-On" : "DTL";
    const common = {
      base: INITIAL_SHOT_TELEMETRY[0] as MobileShot,
      id,
      label: `${club.name} · ${angleLabel}`,
      timestamp: nowHHMM(),
      ctx: { profile: golferProfile, club },
      fallbackAngle: detectedAngle,
      isDrySwing: isDry,
      localVideoUri: opts.localVideoUri,
      videoWidth: opts.videoWidth,
      videoHeight: opts.videoHeight,
      ballType,
      calibration: {
        rollDeg: calibrationTilt.rollDeg,
        pitchDeg: calibrationTilt.pitchDeg,
        autoCorrected: calibrationTilt.autoCorrected,
      },
    };
    const badge = isDry ? "ESSAI" : `COUP #${shots.length + 1}`;
    const pending = buildVideoShot({ ...common, badge: "ANALYSE…", mp: null });
    pending.metricInsight = "Analyse vidéo locale en cours…";
    const put = (shot: MobileShot) =>
      (isDry ? setDrySwings : setShots)((prev) => [shot, ...prev.filter((x) => x.id !== shot.id)]);
    put(pending);

    const mp = await analyzeClip(opts.localVideoUri, club);
    const done = buildVideoShot({ ...common, badge, mp });
    put(done);
    Haptics.notificationAsync(
      mp ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning
    ).catch(() => {});
    return done;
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
      setImportStatusText("Analyse sur le téléphone…");

      const club = activeBagClub;
      if (!club) return null;
      const mpData = await analyzeClip(asset.uri, club, (f) =>
        setImportStatusText(`Analyse sur le téléphone… ${Math.round(f * 100)} %`)
      );
      const importedShot = buildVideoShot({
        base: INITIAL_SHOT_TELEMETRY[0] as MobileShot,
        id: `import-${Date.now()}`,
        label: `Vidéo importée · ${club.name}`,
        badge: mpData ? "MEDIAPIPE RÉEL" : "VIDÉO SEULE",
        timestamp: nowHHMM(),
        ctx: { profile: golferProfile, club },
        mp: mpData,
        fallbackAngle: detectedAngle,
        isDrySwing: false,
        localVideoUri: asset.uri,
        videoWidth: asset.width || undefined,
        videoHeight: asset.height || undefined,
        ballType,
      });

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
    bagClubs,
    addBagClub,
    updateBagClub,
    removeBagClub,
    applyBagChanges,
    resetBagToDefault,
    golferProfile,
    updateGolferProfile,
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
    videoModeChoices,
    setVideoModeChoice: (facing, choice) => {
      hapticTick();
      setVideoModeChoices((prev) => ({ ...prev, [facing]: choice }));
    },
    calibratedVideoModes,
    setCalibratedVideoMode: (key, mode) =>
      setCalibratedVideoModes((prev) => {
        const cur = prev[key];
        if (cur && cur.fps === mode.fps && cur.quality === mode.quality && cur.highSpeed === mode.highSpeed) return prev;
        return { ...prev, [key]: mode };
      }),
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
    activeBagClub,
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

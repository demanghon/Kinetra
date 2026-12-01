import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { VideoView, useVideoPlayer } from "expo-video";
import { File, Paths } from "expo-file-system";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BUILTIN_MARK_PRESETS, getMarkItemsForAngle } from "../../domain/marks-catalog.ts";
import { useKinetra } from "../../state/kinetra-store.tsx";
import { OnFormMarksSvg } from "../../components/onform-marks-svg.tsx";

export default function StudioFullscreenScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    shots,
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
    realAiVideos,
    importingVideo,
    importVideoFromGallery,
  } = useKinetra();

  const shot = useMemo(() => shots.find((s) => s.id === id) ?? shots[0], [shots, id]);
  const isFace = shot?.cameraAngle === "face_on";
  const demoVideoKey = shot?.videoKey ?? (isFace ? "face_on" : "dtl");

  const realMp = useMemo(() => {
    if (shot?.realMediaPipe) return shot.realMediaPipe;
    if (shot?.localVideoUri) return null;
    return realAiVideos[demoVideoKey] ?? realAiVideos[isFace ? "face_on" : "dtl"] ?? null;
  }, [shot, realAiVideos, demoVideoKey, isFace]);

  const swingPhases = useMemo(() => {
    const p = realMp?.phases_s;
    if (p && typeof p.P7 === "number") {
      return [
        { p: 1, label: "P1", t: p.P1 ?? 0.2 },
        { p: 4, label: "P4", t: p.P4 ?? Math.max(0.2, p.P7 - 0.6) },
        { p: 6, label: "P6", t: p.P6 ?? Math.max(0.2, p.P7 - 0.1) },
        { p: 7, label: "P7", t: p.P7, isImpact: true },
        { p: 10, label: "P10", t: p.P10 ?? p.P7 + 0.45 },
      ];
    }
    return [
      { p: 1, label: "P1", t: 2.2 },
      { p: 4, label: "P4", t: 3.6 },
      { p: 6, label: "P6", t: 4.13 },
      { p: 7, label: "P7", t: 4.23, isImpact: true },
      { p: 10, label: "P10", t: 4.65 },
    ];
  }, [realMp]);

  // Trust MediaPipe/ImagePicker post-rotation display dimensions first (avoids Android ExoPlayer unrotated codec bug)
  const knownDisplayAspect = useMemo(() => {
    if (shot?.videoWidth && shot?.videoHeight) {
      return shot.videoWidth / shot.videoHeight;
    }
    if (realMp?.width && realMp?.height) {
      return realMp.width / realMp.height;
    }
    return null;
  }, [shot, realMp]);

  const [videoAspect, setVideoAspect] = useState<number>(knownDisplayAspect ?? 1);
  const [vpSize, setVpSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [phase, setPhase] = useState<number>(7);
  const [currentTime, setCurrentTime] = useState<number>(swingPhases[3].t);
  const [speed, setSpeed] = useState<number>(0.5);
  const [playing, setPlaying] = useState<boolean>(false);
  const [loopSwing, setLoopSwing] = useState<boolean>(true);
  const [durationS, setDurationS] = useState<number>(5.0);
  const [scrubWidth, setScrubWidth] = useState<number>(0);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [cachingLocal, setCachingLocal] = useState<boolean>(false);
  const [isLocalFile, setIsLocalFile] = useState<boolean>(Boolean(shot?.localVideoUri));
  const [resolvedSource, setResolvedSource] = useState<string | null>(() => {
    if (shot?.localVideoUri) return shot.localVideoUri;
    if (Platform.OS === "web") {
      const base = companionUrl.replace(/\/$/, "");
      return `${base}/api/video/${demoVideoKey}`;
    }
    return null;
  });
  const [marksSheetOpen, setMarksSheetOpen] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>("");
  const didInitialSeekRef = useRef<boolean>(false);

  useEffect(() => {
    if (knownDisplayAspect) {
      setVideoAspect(knownDisplayAspect);
    }
  }, [knownDisplayAspect]);

  // Cache demo videos ONCE onto Pixel 9 Pro flash storage (file://) for instant 0ms local scrub & replay!
  useEffect(() => {
    let cancelled = false;
    setVideoError(null);

    if (shot?.localVideoUri) {
      setResolvedSource(shot.localVideoUri);
      setIsLocalFile(true);
      setCachingLocal(false);
      return;
    }

    const base = companionUrl.replace(/\/$/, "");
    const remoteUrl = `${base}/api/video/${demoVideoKey}`;

    if (Platform.OS === "web") {
      setResolvedSource(remoteUrl);
      setIsLocalFile(false);
      setCachingLocal(false);
      return;
    }

    (async () => {
      try {
        const cacheName = `kinetra-fast-${demoVideoKey}-v2.mp4`;
        const cachedFile = new File(Paths.cache, cacheName);
        if (cachedFile.exists && cachedFile.size > 50_000) {
          if (!cancelled) {
            setResolvedSource(cachedFile.uri);
            setIsLocalFile(true);
            setCachingLocal(false);
          }
          return;
        }
        if (!cancelled) setCachingLocal(true);
        const downloaded = await File.downloadFileAsync(remoteUrl, cachedFile, { idempotent: true });
        if (!cancelled) {
          setResolvedSource(downloaded.uri);
          setIsLocalFile(true);
          setCachingLocal(false);
        }
      } catch {
        // Fallback to direct stream if caching fails
        if (!cancelled) {
          setResolvedSource(remoteUrl);
          setIsLocalFile(false);
          setCachingLocal(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shot?.localVideoUri, companionUrl, demoVideoKey]);

  useEffect(() => {
    didInitialSeekRef.current = false;
  }, [resolvedSource]);

  const player = useVideoPlayer(resolvedSource, (p) => {
    p.loop = true;
    p.muted = true;
    p.playbackRate = 0.5;
    p.timeUpdateEventInterval = 0.05;
  });

  // Reliable P7 initial seek once ExoPlayer/Web is actually ready + real-time playhead tracking
  useEffect(() => {
    const impactTime = swingPhases[3].t;

    const tryInitialSeek = () => {
      if (didInitialSeekRef.current) return;
      didInitialSeekRef.current = true;
      try {
        player.currentTime = impactTime;
        setCurrentTime(impactTime);
        setPhase(7);
      } catch {
        // ignore
      }
    };

    const subStatus = player.addListener("statusChange", ({ status, error }) => {
      if (status === "error") {
        setVideoError(error?.message || "Impossible de lire cette vidéo");
      } else if (status === "readyToPlay") {
        setVideoError(null);
        tryInitialSeek();
      }
    });
    const subLoad = player.addListener("sourceLoad", ({ availableVideoTracks, duration }) => {
      if (Number.isFinite(duration) && duration > 0.2) {
        setDurationS(duration);
      }
      tryInitialSeek();
      // Only use track.size when we don't already have reliable post-rotation display dimensions
      if (!knownDisplayAspect) {
        const track = availableVideoTracks?.[0];
        if (track?.size?.width && track?.size?.height) {
          setVideoAspect(track.size.width / track.size.height);
        }
      }
    });
    const subTime = player.addListener("timeUpdate", ({ currentTime: ct }) => {
      const p1Start = Math.max(0, swingPhases[0].t);
      const p10End = swingPhases[4].t + 0.25;
      if (loopSwing && player.playing && ct >= p10End) {
        try {
          player.currentTime = p1Start;
          setCurrentTime(p1Start);
          setPhase(1);
          return;
        } catch {
          // ignore
        }
      }
      setCurrentTime(ct);
      // Dynamically highlight nearest phase pill instead of freezing on P7
      let bestP = swingPhases[0].p;
      let bestD = Math.abs(ct - swingPhases[0].t);
      for (let i = 1; i < swingPhases.length; i++) {
        const d = Math.abs(ct - swingPhases[i].t);
        if (d < bestD) {
          bestD = d;
          bestP = swingPhases[i].p;
        }
      }
      setPhase(bestP);
    });
    const subPlay = player.addListener("playingChange", ({ isPlaying }) => {
      setPlaying(isPlaying);
    });
    const subEnd = player.addListener("playToEnd", () => {
      try {
        const restartT = loopSwing ? Math.max(0, swingPhases[0].t) : 0;
        player.currentTime = restartT;
        player.playbackRate = speed;
        player.play();
      } catch {
        // ignore
      }
    });
    return () => {
      subStatus.remove();
      subLoad.remove();
      subTime.remove();
      subPlay.remove();
      subEnd.remove();
    };
  }, [player, swingPhases, knownDisplayAspect, speed, loopSwing]);

  // If realMp resolves asynchronously while paused at start, align to real P7
  useEffect(() => {
    if (realMp && !playing) {
      const impactT = swingPhases[3].t;
      try {
        player.currentTime = impactT;
        setCurrentTime(impactT);
        setPhase(7);
      } catch {
        // ignore
      }
    }
  }, [realMp]);

  function onViewportLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setVpSize({ w: width, h: height });
    }
  }

  const fittedBox = useMemo(() => {
    if (vpSize.w <= 0 || vpSize.h <= 0) return { width: "100%" as const, height: "100%" as const };
    const safeAspect = Number.isFinite(videoAspect) && videoAspect > 0.25 && videoAspect < 4 ? videoAspect : 1;
    const vpAspect = vpSize.w / vpSize.h;
    if (vpAspect > safeAspect) {
      return { width: Math.round(vpSize.h * safeAspect), height: Math.round(vpSize.h) };
    }
    return { width: Math.round(vpSize.w), height: Math.round(vpSize.w / safeAspect) };
  }, [vpSize, videoAspect]);

  function clampTime(t: number): number {
    const dur = player.duration;
    if (Number.isFinite(dur) && dur > 0.2) {
      return Math.max(0, Math.min(dur - 0.04, t));
    }
    return Math.max(0, t);
  }

  function seekPhase(ph: (typeof swingPhases)[number], autoPlay = false) {
    const safeT = clampTime(ph.t);
    setPhase(ph.p);
    setCurrentTime(safeT);
    try {
      player.currentTime = safeT;
      if (autoPlay) {
        player.playbackRate = speed;
        player.play();
        setPlaying(true);
      } else {
        player.pause();
        setPlaying(false);
      }
    } catch {
      // ignore
    }
  }

  function togglePlayback() {
    try {
      if (playing) {
        player.pause();
        setPlaying(false);
      } else {
        const dur = player.duration > 0.2 ? player.duration : durationS;
        const p1Start = Math.max(0, swingPhases[0].t);
        const p10End = swingPhases[4].t + 0.15;
        // If at/past end of swing (or end of clip), restart cleanly from P1
        if ((loopSwing && currentTime >= p10End) || currentTime >= dur - 0.12) {
          player.currentTime = p1Start;
          setCurrentTime(p1Start);
          setPhase(1);
        }
        player.playbackRate = speed;
        player.play();
        setPlaying(true);
      }
    } catch {
      setPlaying(false);
    }
  }

  function handleTimelinePress(locationX: number) {
    if (scrubWidth <= 0) return;
    const dur = player.duration > 0.2 ? player.duration : durationS;
    const ratio = Math.max(0, Math.min(1, locationX / scrubWidth));
    const targetT = clampTime(ratio * dur);
    setCurrentTime(targetT);
    try {
      player.pause();
      setPlaying(false);
      player.currentTime = targetT;
    } catch {
      // ignore
    }
  }

  function cycleSpeed() {
    const speeds = [0.25, 0.5, 1.0];
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    try {
      player.playbackRate = next;
    } catch {
      // ignore
    }
  }

  function stepFrame(delta: number) {
    try {
      player.pause();
      setPlaying(false);
      const fps = realMp?.fps && realMp.fps > 10 ? realMp.fps : 30;
      const nextT = clampTime(player.currentTime + delta * (1 / fps));
      player.currentTime = nextT;
      setCurrentTime(nextT);
    } catch {
      // ignore
    }
  }

  function handleCloseStudio() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }

  async function handleImportInsideStudio() {
    const imported = await importVideoFromGallery();
    if (imported) {
      router.replace({ pathname: "/studio/[id]", params: { id: imported.id } });
    }
  }

  if (!shot) return null;
  const markItems = getMarkItemsForAngle(shot.cameraAngle);
  const activeCount = markItems.filter((item) => marks[item.key]).length;
  const cm = (v: number | null, signed = false) => (v === null ? "—" : `${signed && v >= 0 ? "+" : ""}${v} cm`);
  const deg = (v: number | null) => (v === null ? "—" : `${v >= 0 ? "+" : ""}${v}°`);
  const videoOnly = shot.telemetryMode === "video_only";
  const bottomTiles = isFace
    ? [
        { label: "TRANSFERT P7", val: cm(shot.hipToLeadWallCm, true), sub: "Mur pied avant", warn: shot.hipToLeadWallCm !== null && shot.hipToLeadWallCm < 0 },
        { label: "SHAFT LEAN", val: deg(shot.shaftLeanDeg), sub: "Impact P7", warn: shot.shaftLeanDeg !== null && shot.shaftLeanDeg > 0 },
        { label: "TEMPO", val: `${shot.tempoRatio.toFixed(1)}:1`, sub: "Arc bicolore", warn: false },
      ]
    : [
        { label: "BASSIN P7", val: cm(shot.earlyExtensionCm, true), sub: "Ligne fessière", warn: shot.earlyExtensionCm !== null && shot.earlyExtensionCm > 2.8 },
        {
          label: "PLAN CLUB",
          val: videoOnly ? "—" : `${shot.clubPathDeg >= 0 ? "+" : ""}${shot.clubPathDeg.toFixed(1)}°`,
          sub: videoOnly ? "Capteur requis" : shot.clubPathDeg >= 0 ? "Int. → Ext." : "Ext. → Int.",
          warn: false,
        },
        { label: "TÊTE P4", val: cm(shot.headStabilityCm), sub: "Stabilité", warn: shot.headStabilityCm !== null && shot.headStabilityCm > 3.0 },
      ];

  return (
    <View style={styles.root}>
      {/* Centered Viewport — Video & 2D SVG Marks share the EXACT fitted box once viewport layout is measured */}
      <View style={styles.viewport} onLayout={onViewportLayout}>
        {vpSize.w > 0 && vpSize.h > 0 ? (
          <View style={[styles.fittedMediaBox, fittedBox]}>
            <VideoView
              player={player}
              style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]}
              contentFit="contain"
              useExoShutter
              nativeControls={false}
            />
            <OnFormMarksSvg
              angle={shot.cameraAngle}
              marks={marks}
              visible={marksVisible}
              phase={phase}
              currentTime={currentTime}
              aspectRatio={videoAspect}
              realMp={realMp}
              shaftLeanDeg={shot.shaftLeanDeg ?? undefined}
            />
          </View>
        ) : null}
        {cachingLocal ? (
          <View style={styles.cachePill}>
            <ActivityIndicator size="small" color="#38BDF8" />
            <Text style={styles.cacheText}>Mise en cache locale sur Pixel…</Text>
          </View>
        ) : null}
        {videoError ? (
          <View style={styles.errorPill}>
            <Text style={styles.errorText}>Vidéo : {videoError}</Text>
          </View>
        ) : null}
      </View>

      {/* Floating Top Glass Controls */}
      <SafeAreaView style={styles.topSafe} pointerEvents="box-none">
        <View style={styles.topBar}>
          <View style={styles.rowGap}>
            <Pressable
              accessibilityRole="button"
              onPress={handleCloseStudio}
              style={styles.glassIcon}
            >
              <MaterialCommunityIcons name="close" size={20} color="#F8FAFC" />
            </Pressable>
            <View style={styles.glassPill}>
              <Text style={styles.glassText}>
                {shot.clubName.split(" ").slice(0, 2).join(" ")} · {isFace ? "Face-On" : "DTL"}
              </Text>
              {isLocalFile ? <Text style={styles.mpBadge}>● Local</Text> : realMp ? <Text style={styles.mpBadge}>● MediaPipe</Text> : null}
            </View>
          </View>

          <View style={styles.rowGap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Importer une vidéo de la galerie"
              onPress={handleImportInsideStudio}
              disabled={importingVideo}
              style={styles.glassIcon}
            >
              {importingVideo ? (
                <ActivityIndicator size="small" color="#38BDF8" />
              ) : (
                <MaterialCommunityIcons name="video-plus-outline" size={19} color="#F8FAFC" />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMarksSheetOpen((v) => !v)}
              style={[styles.glassIcon, marksSheetOpen && styles.glassActive]}
            >
              <MaterialCommunityIcons name="auto-fix" size={19} color="#F8FAFC" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMarksVisible(!marksVisible)}
              style={[styles.glassIcon, !marksVisible && styles.glassSignal]}
            >
              <MaterialCommunityIcons
                name={marksVisible ? "eye-outline" : "eye-off-outline"}
                size={19}
                color="#F8FAFC"
              />
            </Pressable>
          </View>
        </View>

        {marksSheetOpen ? (
          <ScrollView style={styles.popoverScroll} contentContainerStyle={styles.popover} keyboardShouldPersistTaps="handled">
            <View style={styles.rowBetween}>
              <Text style={styles.popTitle}>
                Marques 2D ({isFace ? "Face-On" : "DTL"} · {activeCount}/{markItems.length})
              </Text>
              <Pressable onPress={() => setMarksSheetOpen(false)}>
                <Text style={styles.popClose}>Fermer</Text>
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowGap}>
              {BUILTIN_MARK_PRESETS.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => applyMarkPreset(p.id)}
                  style={[styles.presetBtn, activeMarkPreset === p.id && styles.presetActive]}
                >
                  <Text style={styles.presetText}>{p.name}</Text>
                </Pressable>
              ))}
              {customMarkPresets.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => applyMarkPreset(p.id)}
                  onLongPress={() => deleteCustomMarkPreset(p.id)}
                  style={[styles.presetBtn, activeMarkPreset === p.id && styles.presetActive]}
                >
                  <Text style={styles.presetText}>{p.name}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => applyMarkPreset("all")} style={styles.presetBtn}>
                <Text style={styles.presetText}>Tout</Text>
              </Pressable>
              <Pressable onPress={() => applyMarkPreset("none")} style={styles.presetBtn}>
                <Text style={styles.presetText}>Aucun</Text>
              </Pressable>
            </ScrollView>

            <View style={styles.marksWrap}>
              {markItems.map((item) => {
                const enabled = marks[item.key];
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => toggleSingleMark(item.key)}
                    style={[styles.markChip, enabled && styles.markChipActive]}
                  >
                    <Text style={styles.markChipText}>
                      {enabled ? "✓ " : ""}
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.rowGap}>
              <TextInput
                value={newPresetName}
                onChangeText={setNewPresetName}
                placeholder="Nom de mon préréglage (illimité)..."
                placeholderTextColor="#94A3B8"
                style={styles.presetInput}
              />
              <Pressable
                onPress={() => {
                  saveCustomMarkPreset(newPresetName);
                  setNewPresetName("");
                }}
                style={[styles.presetBtn, styles.presetActive]}
              >
                <Text style={styles.presetText}>+ Sauver</Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : null}
      </SafeAreaView>

      {/* Bottom Floating Deck (Phases + Interactive Scrubber + Playback + 3-Tile Telemetry Strip) */}
      <SafeAreaView edges={["bottom"]} style={styles.bottomDeck}>
        <View style={styles.phaseRow}>
          {swingPhases.map((ph) => {
            const active = phase === ph.p;
            return (
              <Pressable
                key={ph.p}
                onPress={() => seekPhase(ph, false)}
                onLongPress={() => seekPhase(ph, true)}
                style={[
                  styles.phasePill,
                  ph.isImpact && styles.impactPill,
                  active && styles.phaseActive,
                ]}
              >
                <Text style={styles.phaseText}>{ph.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Interactive Touch Timeline Bar (Tap anywhere to seek, orange marker = P7 Impact) */}
        <Pressable
          onLayout={(e) => setScrubWidth(e.nativeEvent.layout.width)}
          onPress={(e) => handleTimelinePress(e.nativeEvent.locationX)}
          style={styles.timelineTouch}
        >
          <View style={styles.timelineTrack}>
            {(() => {
              const dur = Math.max(0.5, durationS);
              const p1Pct = Math.min(100, Math.max(0, (swingPhases[0].t / dur) * 100));
              const p10Pct = Math.min(100, Math.max(p1Pct + 2, ((swingPhases[4].t + 0.25) / dur) * 100));
              const p7Pct = Math.min(100, Math.max(0, (swingPhases[3].t / dur) * 100));
              const curPct = Math.min(100, Math.max(0, (currentTime / dur) * 100));
              return (
                <>
                  <View
                    style={[
                      styles.timelineSwingRange,
                      { left: `${p1Pct}%`, width: `${p10Pct - p1Pct}%` },
                    ]}
                  />
                  <View style={[styles.timelineImpactTick, { left: `${p7Pct}%` }]} />
                  <View style={[styles.timelineThumb, { left: `${curPct}%` }]} />
                </>
              );
            })()}
          </View>
        </Pressable>

        <View style={styles.scrubRow}>
          <Pressable onPress={cycleSpeed} style={styles.glassPill}>
            <Text style={styles.glassText}>{speed}x</Text>
          </Pressable>
          <Pressable onPress={() => stepFrame(-1)} style={styles.glassIcon}>
            <MaterialCommunityIcons name="step-backward" size={18} color="#F8FAFC" />
          </Pressable>
          <Pressable onPress={togglePlayback} style={[styles.glassIcon, styles.glassActive]}>
            <MaterialCommunityIcons name={playing ? "pause" : "play"} size={20} color="#F8FAFC" />
          </Pressable>
          <Pressable onPress={() => stepFrame(1)} style={styles.glassIcon}>
            <MaterialCommunityIcons name="step-forward" size={18} color="#F8FAFC" />
          </Pressable>
          <Pressable
            onPress={() => seekPhase(swingPhases[0], true)}
            style={[styles.glassPill, { borderColor: "#38BDF8", paddingHorizontal: 10 }]}
          >
            <MaterialCommunityIcons name="play-circle-outline" size={14} color="#38BDF8" />
            <Text style={[styles.glassText, { fontSize: 11.5 }]}>Depuis P1</Text>
          </Pressable>
          <Pressable
            onPress={() => setLoopSwing((v) => !v)}
            style={[styles.loopBtn, loopSwing && styles.loopBtnActive]}
          >
            <MaterialCommunityIcons name="repeat" size={14} color={loopSwing ? "#FFFFFF" : "#94A3B8"} />
          </Pressable>
        </View>

        <View style={styles.trioRow}>
          {bottomTiles.map((t) => (
            <Pressable
              key={t.label}
              onPress={() => seekPhase(swingPhases[3])}
              style={[styles.trioTile, t.warn && styles.trioTileWarn]}
            >
              <Text style={styles.trioLabel}>{t.label}</Text>
              <Text style={[styles.trioVal, { color: t.warn ? "#FF7A45" : "#38BDF8" }]}>{t.val}</Text>
              <Text style={styles.trioSub}>{t.sub}</Text>
            </Pressable>
          ))}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#05070C" },
  viewport: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  fittedMediaBox: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#05070C",
  },
  errorPill: {
    position: "absolute",
    bottom: 14,
    backgroundColor: "rgba(220,38,38,0.9)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  errorText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  cachePill: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(15,23,42,0.88)",
    borderWidth: 1,
    borderColor: "rgba(56,189,248,0.45)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  cacheText: { color: "#E0F2FE", fontSize: 12.5, fontWeight: "700" },
  topSafe: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 14, gap: 10 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 6,
  },
  rowGap: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  glassIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15,23,42,0.8)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  glassPill: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(15,23,42,0.8)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  glassActive: { backgroundColor: "#2563EB", borderColor: "#60A5FA" },
  glassSignal: { backgroundColor: "#FF5A1F", borderColor: "#FF7A45" },
  glassText: { color: "#F8FAFC", fontSize: 12, fontWeight: "700" },
  mpBadge: { color: "#38BDF8", fontSize: 10.5, fontWeight: "800" },
  popoverScroll: { maxHeight: 360 },
  popover: {
    backgroundColor: "rgba(11,15,25,0.94)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    padding: 12,
    gap: 10,
  },
  popTitle: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  popClose: { color: "#38BDF8", fontSize: 12, fontWeight: "700" },
  presetBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "rgba(30,41,59,0.9)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  presetActive: { backgroundColor: "#FF5A1F", borderColor: "#FF7A45" },
  presetText: { color: "#F8FAFC", fontSize: 11.5, fontWeight: "700" },
  marksWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  markChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "rgba(30,41,59,0.75)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  markChipActive: { backgroundColor: "rgba(37,99,235,0.85)", borderColor: "#60A5FA" },
  markChipText: { color: "#F8FAFC", fontSize: 11.5, fontWeight: "600" },
  presetInput: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(7,10,16,0.85)",
    color: "#F8FAFC",
    paddingHorizontal: 10,
    fontSize: 12,
  },
  bottomDeck: {
    backgroundColor: "rgba(7,10,16,0.92)",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 9,
  },
  phaseRow: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  phasePill: {
    flex: 1,
    height: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(30,41,59,0.85)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  impactPill: { borderColor: "#FF5A1F" },
  phaseActive: { backgroundColor: "#FF5A1F", borderColor: "#FF7A45" },
  phaseText: { color: "#F8FAFC", fontSize: 12, fontWeight: "800" },
  timelineTouch: {
    height: 22,
    justifyContent: "center",
  },
  timelineTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(148,163,184,0.22)",
    position: "relative",
    overflow: "visible",
  },
  timelineSwingRange: {
    position: "absolute",
    top: 0,
    bottom: 0,
    borderRadius: 3,
    backgroundColor: "rgba(56,189,248,0.45)",
  },
  timelineImpactTick: {
    position: "absolute",
    top: -3,
    width: 3,
    height: 12,
    borderRadius: 2,
    backgroundColor: "#FF5A1F",
    marginLeft: -1.5,
  },
  timelineThumb: {
    position: "absolute",
    top: -5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 2.5,
    borderColor: "#2563EB",
    marginLeft: -8,
  },
  scrubRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  loopBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(30,41,59,0.75)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  loopBtnActive: {
    backgroundColor: "#2563EB",
    borderColor: "#60A5FA",
  },
  timePill: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(15,23,42,0.88)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  timeText: { color: "#F8FAFC", fontSize: 12, fontWeight: "800", fontVariant: ["tabular-nums"] },
  trioRow: { flexDirection: "row", gap: 8 },
  trioTile: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.88)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  trioTileWarn: { borderColor: "rgba(255,90,31,0.55)" },
  trioLabel: { color: "#94A3B8", fontSize: 9.5, fontWeight: "800" },
  trioVal: { fontSize: 14, fontWeight: "800", marginTop: 2, fontVariant: ["tabular-nums"] },
  trioSub: { color: "#64748B", fontSize: 9.5, fontWeight: "600", marginTop: 1 },
});

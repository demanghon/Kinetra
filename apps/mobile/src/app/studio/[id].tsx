import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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

  // Resolve real MediaPipe data (attached to imported shot OR fetched for built-in swing)
  const realMp = useMemo(() => {
    if (shot?.realMediaPipe) return shot.realMediaPipe;
    if (shot?.localVideoUri) return null;
    return realAiVideos[isFace ? "face_on" : "dtl"] ?? null;
  }, [shot, realAiVideos, isFace]);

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

  const initialAspect = useMemo(() => {
    if (shot?.videoWidth && shot?.videoHeight) {
      return shot.videoWidth / shot.videoHeight;
    }
    if (realMp?.width && realMp?.height) {
      return realMp.width / realMp.height;
    }
    // Built-in simulator clips are square (1:1)
    return 1;
  }, [shot, realMp]);

  const [videoAspect, setVideoAspect] = useState<number>(initialAspect);
  const [vpSize, setVpSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [phase, setPhase] = useState<number>(7);
  const [currentTime, setCurrentTime] = useState<number>(swingPhases[3].t);
  const [speed, setSpeed] = useState<number>(0.5);
  const [playing, setPlaying] = useState<boolean>(false);
  const [marksSheetOpen, setMarksSheetOpen] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>("");

  useEffect(() => {
    setVideoAspect(initialAspect);
  }, [initialAspect]);

  // Stream either local imported video URI on Pixel 9 Pro or real swing video from Tailscale companion server
  const videoSource = useMemo(() => {
    if (shot?.localVideoUri) return shot.localVideoUri;
    const base = companionUrl.replace(/\/$/, "");
    return `${base}/api/video/${isFace ? "face_on" : "dtl"}`;
  }, [shot, companionUrl, isFace]);

  const player = useVideoPlayer(videoSource, (p) => {
    p.loop = true;
    p.muted = true;
    p.playbackRate = 0.5;
    p.timeUpdateEventInterval = 0.05;
    p.currentTime = swingPhases[3].t;
  });

  // Read exact video natural dimensions from ExoPlayer & sync real-time playhead for MediaPipe marks
  useEffect(() => {
    const subLoad = player.addListener("sourceLoad", ({ availableVideoTracks }) => {
      const track = availableVideoTracks?.[0];
      if (track?.size?.width && track?.size?.height) {
        setVideoAspect(track.size.width / track.size.height);
      }
    });
    const subTrack = player.addListener("videoTrackChange", ({ videoTrack }) => {
      if (videoTrack?.size?.width && videoTrack?.size?.height) {
        setVideoAspect(videoTrack.size.width / videoTrack.size.height);
      }
    });
    const subTime = player.addListener("timeUpdate", ({ currentTime: ct }) => {
      setCurrentTime(ct);
    });
    const subPlay = player.addListener("playingChange", ({ isPlaying }) => {
      setPlaying(isPlaying);
    });
    return () => {
      subLoad.remove();
      subTrack.remove();
      subTime.remove();
      subPlay.remove();
    };
  }, [player]);

  function onViewportLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setVpSize({ w: width, h: height });
    }
  }

  // Exact fitted video rectangle inside the viewport (0% letterbox overlap!)
  const fittedBox = useMemo(() => {
    if (vpSize.w <= 0 || vpSize.h <= 0) return { width: "100%" as const, height: "100%" as const };
    const safeAspect = Number.isFinite(videoAspect) && videoAspect > 0.25 && videoAspect < 4 ? videoAspect : 1;
    const vpAspect = vpSize.w / vpSize.h;
    if (vpAspect > safeAspect) {
      return { width: Math.round(vpSize.h * safeAspect), height: Math.round(vpSize.h) };
    }
    return { width: Math.round(vpSize.w), height: Math.round(vpSize.w / safeAspect) };
  }, [vpSize, videoAspect]);

  function seekPhase(ph: (typeof swingPhases)[number]) {
    setPhase(ph.p);
    setCurrentTime(ph.t);
    try {
      player.pause();
      setPlaying(false);
      player.currentTime = ph.t;
    } catch {
      // Ignore if stream unavailable offline
    }
  }

  function togglePlayback() {
    try {
      if (playing) {
        player.pause();
        setPlaying(false);
      } else {
        player.playbackRate = speed;
        player.play();
        setPlaying(true);
      }
    } catch {
      setPlaying(false);
    }
  }

  function cycleSpeed() {
    const speeds = [0.25, 0.5, 1.0];
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    try {
      player.playbackRate = next;
    } catch {
      // Ignore
    }
  }

  function stepFrame(delta: number) {
    try {
      player.pause();
      setPlaying(false);
      const nextT = Math.max(0, player.currentTime + delta * (1 / 30));
      player.currentTime = nextT;
      setCurrentTime(nextT);
    } catch {
      // Ignore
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

  return (
    <View style={styles.root}>
      {/* Centered Viewport — Video & 2D SVG Marks share the EXACT fitted video box (ZERO distortion!) */}
      <View style={styles.viewport} onLayout={onViewportLayout}>
        <View style={[styles.fittedMediaBox, fittedBox]}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            surfaceType="textureView"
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
          />
        </View>
      </View>

      {/* Floating Top Glass Controls */}
      <SafeAreaView style={styles.topSafe} pointerEvents="box-none">
        <View style={styles.topBar}>
          <View style={styles.rowGap}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.glassIcon}
            >
              <MaterialCommunityIcons name="close" size={20} color="#F8FAFC" />
            </Pressable>
            <View style={styles.glassPill}>
              <Text style={styles.glassText}>
                {shot.clubName.split(" ").slice(0, 2).join(" ")} · {isFace ? "Face-On" : "DTL"}
              </Text>
              {realMp ? <Text style={styles.mpBadge}>● MediaPipe</Text> : null}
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

        {/* Non-Destructive Marks & Unlimited Presets Popover */}
        {marksSheetOpen ? (
          <View style={styles.popover}>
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
          </View>
        ) : null}
      </SafeAreaView>

      {/* Bottom Floating Phase & Frame Deck */}
      <SafeAreaView edges={["bottom"]} style={styles.bottomDeck}>
        <View style={styles.phaseRow}>
          {swingPhases.map((ph) => {
            const active = phase === ph.p;
            return (
              <Pressable
                key={ph.p}
                onPress={() => seekPhase(ph)}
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
          <View style={styles.infoStrip}>
            <Text style={styles.infoText}>
              {isFace
                ? `Mur ${shot.hipToLeadWallCm} cm · Lean ${shot.shaftLeanDeg >= 0 ? "+" : ""}${shot.shaftLeanDeg}°`
                : `Bassin +${shot.earlyExtensionCm} cm · Plan ${shot.clubPathDeg >= 0 ? "+" : ""}${shot.clubPathDeg}°`}
            </Text>
          </View>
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
    gap: 10,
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
  scrubRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  infoStrip: { flex: 1, alignItems: "flex-end" },
  infoText: { color: "#CBD5E1", fontSize: 11.5, fontWeight: "600" },
});

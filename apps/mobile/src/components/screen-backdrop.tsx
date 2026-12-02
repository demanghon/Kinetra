import React from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useKinetra } from "../state/kinetra-store.tsx";

export const KINETRA_VISUALS = {
  tilePractice: require("../../assets/visuals/tile-practice.jpg"),
  tileBag: require("../../assets/visuals/tile-bag.jpg"),
  tileCourse: require("../../assets/visuals/tile-course.jpg"),
  tileJournal: require("../../assets/visuals/tile-journal.jpg"),
  tileBench: require("../../assets/visuals/tile-bench.jpg"),
  bgHorizonDawn: require("../../assets/visuals/bg-horizon-dawn.jpg"),
  bgFairwayAerial: require("../../assets/visuals/bg-fairway-aerial.jpg"),
  silDtlOrange: require("../../assets/visuals/silhouette-dtl-orange.png"),
  silDtlCyan: require("../../assets/visuals/silhouette-dtl-cyan.png"),
  silFaceOnOrange: require("../../assets/visuals/silhouette-faceon-orange.png"),
  silFaceOnCyan: require("../../assets/visuals/silhouette-faceon-cyan.png"),
  clubDriver: require("../../assets/visuals/club-driver.png"),
  clubWood: require("../../assets/visuals/club-wood.png"),
  clubIron: require("../../assets/visuals/club-iron.png"),
  clubWedge: require("../../assets/visuals/club-wedge.png"),
  clubPutter: require("../../assets/visuals/club-putter.png"),
  profileMaleActive: require("../../assets/visuals/profile-male-active.png"),
  profileMaleInactive: require("../../assets/visuals/profile-male-inactive.png"),
  profileFemaleActive: require("../../assets/visuals/profile-female-active.png"),
  profileFemaleInactive: require("../../assets/visuals/profile-female-inactive.png"),
  profileHandLeftActive: require("../../assets/visuals/profile-hand-left-active.png"),
  profileHandLeftInactive: require("../../assets/visuals/profile-hand-left-inactive.png"),
  profileHandRightActive: require("../../assets/visuals/profile-hand-right-active.png"),
  profileHandRightInactive: require("../../assets/visuals/profile-hand-right-inactive.png"),
  profileHeightMale: require("../../assets/visuals/profile-height-male.png"),
  profileHeightFemale: require("../../assets/visuals/profile-height-female.png"),
} as const;

/**
 * Full-bleed discreet photorealistic screen backdrop:
 * - "home": P3 (Horizon Matinal Brumeux — bright misty sky top, rolling golf hills bottom)
 * - "inner": P2 (Fairway Vu du Ciel — mowed diagonal stripes & subtle sand bunker curve)
 */
export function KinetraScreenBackdrop({ variant }: { variant: "home" | "inner" }) {
  const { resolvedTheme } = useKinetra();
  const { isDark } = resolvedTheme;

  const isHome = variant === "home";
  const source = isHome ? KINETRA_VISUALS.bgHorizonDawn : KINETRA_VISUALS.bgFairwayAerial;

  // Tuned opacities & veils for WCAG AAA outdoor legibility + rich calm dark mode
  const imgOpacity = isHome
    ? isDark
      ? 0.34
      : 0.72
    : isDark
      ? 0.34
      : 0.40;

  const gradId = `kinetra-bg-veil-${variant}-${isDark ? "dark" : "light"}`;

  const stops = isHome
    ? isDark
      ? [
          { offset: "0%", color: "#0B1018", opacity: 0.80 },
          { offset: "48%", color: "#0C121A", opacity: 0.54 },
          { offset: "100%", color: "#090F12", opacity: 0.66 },
        ]
      : [
          { offset: "0%", color: "#F4F7FA", opacity: 0.62 },
          { offset: "46%", color: "#F2F6F9", opacity: 0.30 },
          { offset: "100%", color: "#EBF1EE", opacity: 0.22 },
        ]
    : isDark
      ? [
          { offset: "0%", color: "#0A120F", opacity: 0.72 },
          { offset: "48%", color: "#0A1310", opacity: 0.48 },
          { offset: "100%", color: "#080E0C", opacity: 0.72 },
        ]
      : [
          { offset: "0%", color: "#F4F8F5", opacity: 0.80 },
          { offset: "42%", color: "#F0F6F2", opacity: 0.52 },
          { offset: "100%", color: "#ECF2EE", opacity: 0.32 },
        ];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={source}
        resizeMode="cover"
        style={[
          StyleSheet.absoluteFill,
          { width: "100%", height: "100%", opacity: imgOpacity },
        ]}
      />
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            {stops.map((s) => (
              <Stop
                key={s.offset}
                offset={s.offset}
                stopColor={s.color}
                stopOpacity={s.opacity}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
      </Svg>
    </View>
  );
}

/**
 * Version 2 (Éditorial Photo) gradient scrim overlay for Accueil 2x2 hub tiles.
 * Preserves natural photography in the upper half while guaranteeing crisp white
 * title & subtitle contrast along the lower edge.
 */
export function PhotoTileScrim({ variant = "default" }: { variant?: "practice" | "default" }) {
  const gradId = `kinetra-tile-scrim-${variant}`;
  const isPractice = variant === "practice";

  return (
    <Svg
      pointerEvents="none"
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={StyleSheet.absoluteFill}
    >
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#0F172A" stopOpacity={isPractice ? 0.16 : 0.10} />
          <Stop
            offset="48%"
            stopColor={isPractice ? "#1D4ED8" : "#0F172A"}
            stopOpacity={isPractice ? 0.28 : 0.24}
          />
          <Stop
            offset="100%"
            stopColor={isPractice ? "#0F1738" : "#0F172A"}
            stopOpacity={0.86}
          />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradId})`} />
    </Svg>
  );
}

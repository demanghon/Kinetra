/**
 * Kinetra Telemetry Design System — Dual Theme Color Tokens (Zero Green)
 * - Light (Default — Daylight Cobalt & Signal): optimized for direct sunlight readability (>= 7:1 contrast).
 * - Dark (Stealth Titanium & Cobalt): optimized for indoor bays, simulators, and low-light sessions.
 */
export const lightColors = {
  appBg: "#E9EFEA",
  homeBg: "#EDF1F4",
  headerBg: "#F4F8F5",
  panelSurface: "rgba(255, 255, 255, 0.88)",
  panelElevated: "rgba(241, 245, 249, 0.88)",
  panelInteractive: "#E2E8F0",
  hairline: "rgba(15, 23, 42, 0.09)",
  hairlineStrong: "#CBD5E1",
  crossGridLine: "#DCE3ED",

  // Semantic Telemetry Status Colors (Cobalt + Signal Orange)
  cobaltPrimary: "#1D4ED8",
  cobaltSurface: "#DBEAFE",
  signalAccent: "#FF5A1F",
  signalSurface: "#FFF1EB",
  signalText: "#C2410C",
  crimsonAlert: "#DC2626",
  crimsonAlertSurface: "rgba(220, 38, 38, 0.12)",
  iceVector: "#0284C7",
  iceVectorSurface: "rgba(2, 132, 199, 0.12)",

  // Text Hierarchy
  textPrimary: "#0F172A",
  textSecondary: "#64748B",
  textMuted: "#94A3B8",
  onAccent: "#FFFFFF",
} as const;

export const darkColors = {
  appBg: "#0A1310",
  homeBg: "#0B1117",
  headerBg: "#0C1512",
  panelSurface: "rgba(15, 22, 26, 0.84)",
  panelElevated: "rgba(26, 35, 42, 0.86)",
  panelInteractive: "#262C3A",
  hairline: "rgba(255, 255, 255, 0.11)",
  hairlineStrong: "#364054",
  crossGridLine: "#2A3142",

  // Semantic Telemetry Status Colors (Titanium + Cobalt/Ice + Signal Orange)
  cobaltPrimary: "#2563EB",
  cobaltSurface: "rgba(56, 189, 248, 0.14)",
  signalAccent: "#FF5A1F",
  signalSurface: "rgba(255, 90, 31, 0.14)",
  signalText: "#FF7A45",
  crimsonAlert: "#EF4444",
  crimsonAlertSurface: "rgba(239, 68, 68, 0.14)",
  iceVector: "#38BDF8",
  iceVectorSurface: "rgba(56, 189, 248, 0.14)",

  // Text Hierarchy
  textPrimary: "#F8FAFC",
  textSecondary: "#94A3B8",
  textMuted: "#64748B",
  onAccent: "#FFFFFF",
} as const;

// Backwards-compatible alias for existing mobile theme consumers
export const colors = {
  carbonBg: "#111318",
  panelSurface: darkColors.panelSurface,
  panelElevated: darkColors.panelElevated,
  panelInteractive: darkColors.panelInteractive,
  hairline: darkColors.hairline,
  hairlineStrong: darkColors.hairlineStrong,

  turfOptimal: lightColors.cobaltPrimary,
  turfOptimalSurface: darkColors.cobaltSurface,
  amberCaution: lightColors.signalAccent,
  amberCautionSurface: darkColors.signalSurface,
  crimsonAlert: darkColors.crimsonAlert,
  crimsonAlertSurface: darkColors.crimsonAlertSurface,
  cyanVector: darkColors.iceVector,
  cyanVectorSurface: darkColors.iceVectorSurface,

  textPrimary: darkColors.textPrimary,
  textSecondary: darkColors.textSecondary,
  textMuted: darkColors.textMuted,
  onAccent: darkColors.onAccent,
} as const;

export type TelemetryTone = "optimal" | "caution" | "alert" | "vector" | "neutral";

export function getToneColors(tone: TelemetryTone, mode: "light" | "dark" = "light") {
  const palette = mode === "dark" ? darkColors : lightColors;
  switch (tone) {
    case "optimal":
      return { fg: palette.cobaltPrimary, bg: palette.cobaltSurface, border: palette.cobaltPrimary };
    case "caution":
      return { fg: palette.signalText, bg: palette.signalSurface, border: palette.signalAccent };
    case "alert":
      return { fg: palette.crimsonAlert, bg: palette.crimsonAlertSurface, border: palette.crimsonAlert };
    case "vector":
      return { fg: palette.iceVector, bg: palette.iceVectorSurface, border: palette.iceVector };
    default:
      return { fg: palette.textPrimary, bg: palette.panelElevated, border: palette.hairline };
  }
}

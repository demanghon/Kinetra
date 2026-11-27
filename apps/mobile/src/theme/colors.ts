/**
 * Kinetra Telemetry Design System — Color Tokens
 * Grounded in outdoor driving range + indoor launch monitor readability (contrast >= 7:1 on primary readouts).
 */
export const colors = {
  carbonBg: "#0A0F16",
  panelSurface: "#111924",
  panelElevated: "#182332",
  panelInteractive: "#1E2D40",
  hairline: "#243247",
  hairlineStrong: "#334763",

  // Semantic Telemetry Status Colors
  turfOptimal: "#10B981",
  turfOptimalSurface: "rgba(16, 185, 129, 0.12)",
  amberCaution: "#F59E0B",
  amberCautionSurface: "rgba(245, 158, 11, 0.12)",
  crimsonAlert: "#EF4444",
  crimsonAlertSurface: "rgba(239, 68, 68, 0.14)",
  cyanVector: "#38BDF8",
  cyanVectorSurface: "rgba(56, 189, 248, 0.12)",

  // Text Hierarchy
  textPrimary: "#F8FAFC",
  textSecondary: "#94A3B8",
  textMuted: "#64748B",
  onAccent: "#06110C",
} as const;

export type TelemetryTone = "optimal" | "caution" | "alert" | "vector" | "neutral";

export function getToneColors(tone: TelemetryTone) {
  switch (tone) {
    case "optimal":
      return { fg: colors.turfOptimal, bg: colors.turfOptimalSurface, border: "#059669" };
    case "caution":
      return { fg: colors.amberCaution, bg: colors.amberCautionSurface, border: "#D97706" };
    case "alert":
      return { fg: colors.crimsonAlert, bg: colors.crimsonAlertSurface, border: "#DC2626" };
    case "vector":
      return { fg: colors.cyanVector, bg: colors.cyanVectorSurface, border: "#0284C7" };
    default:
      return { fg: colors.textPrimary, bg: colors.panelElevated, border: colors.hairline };
  }
}

import { colors } from "./colors.ts";

/**
 * Kinetra Telemetry Design System — Typography Ramp
 * Tabular numerals for telemetry counters so numbers never jitter across live BLE updates.
 */
export const type = {
  heroMetric: {
    fontSize: 44,
    fontWeight: "700" as const,
    fontFamily: "Fira Code",
    color: colors.textPrimary,
    letterSpacing: -1.2,
  },
  primaryMetric: {
    fontSize: 26,
    fontWeight: "700" as const,
    fontFamily: "Fira Code",
    color: colors.textPrimary,
    letterSpacing: -0.6,
  },
  secondaryMetric: {
    fontSize: 18,
    fontWeight: "600" as const,
    fontFamily: "Fira Code",
    color: colors.textPrimary,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "600" as const,
    fontFamily: "Fira Sans",
    color: colors.textPrimary,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: "500" as const,
    fontFamily: "Fira Sans",
    color: colors.textSecondary,
  },
  unitLabel: {
    fontSize: 12,
    fontWeight: "400" as const,
    fontFamily: "Fira Code",
    color: colors.textMuted,
  },
  caption: {
    fontSize: 11,
    fontWeight: "400" as const,
    fontFamily: "Fira Sans",
    color: colors.textSecondary,
  },
} as const;

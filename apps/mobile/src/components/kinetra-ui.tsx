import React from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";

export function KinetraCard({
  children,
  accent,
  style,
}: {
  children: React.ReactNode;
  accent?: "cobalt" | "signal";
  style?: StyleProp<ViewStyle>;
}) {
  const { resolvedTheme } = useKinetra();
  const { palette, radius, spacing } = resolvedTheme;
  const borderColor =
    accent === "signal"
      ? palette.signalAccent
      : accent === "cobalt"
        ? palette.cobaltPrimary
        : palette.hairline;

  return (
    <View
      style={[
        {
          backgroundColor: palette.panelSurface,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor,
          padding: spacing.lg,
          gap: spacing.md,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ProvenanceBadge({ mode }: { mode: "precise" | "estimated" | "unavailable" }) {
  const { resolvedTheme } = useKinetra();
  const { palette, radius } = resolvedTheme;
  if (mode === "unavailable") {
    return (
      <View
        style={[
          styles.badge,
          { backgroundColor: palette.panelElevated, borderColor: palette.hairline, borderRadius: radius.full },
        ]}
      >
        <Text style={[styles.badgeText, { color: palette.textMuted }]}>—</Text>
      </View>
    );
  }
  const isPrecise = mode === "precise";
  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: isPrecise ? palette.cobaltSurface : palette.signalSurface,
          borderColor: isPrecise ? palette.cobaltPrimary : palette.signalAccent,
          borderRadius: radius.full,
        },
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          { color: isPrecise ? palette.cobaltPrimary : palette.signalText },
        ]}
      >
        {isPrecise ? "Précis" : "Estimé"}
      </Text>
    </View>
  );
}

export function ActionButton({
  title,
  icon,
  variant = "primary",
  onPress,
  disabled,
  style,
}: {
  title: string;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  variant?: "primary" | "signal" | "secondary" | "danger";
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { resolvedTheme } = useKinetra();
  const { palette, radius, spacing } = resolvedTheme;
  const bg =
    variant === "signal"
      ? palette.signalAccent
      : variant === "primary"
        ? palette.cobaltPrimary
        : variant === "danger"
          ? palette.crimsonAlertSurface
          : palette.panelElevated;
  const fg =
    variant === "secondary"
      ? palette.textPrimary
      : variant === "danger"
        ? palette.crimsonAlert
        : palette.onAccent;
  const borderColor =
    variant === "secondary"
      ? palette.hairlineStrong
      : variant === "danger"
        ? palette.crimsonAlert
        : bg;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 48,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor,
          backgroundColor: bg,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.sm,
          opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
        },
        style,
      ]}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function MetricTile({
  label,
  value,
  unit,
  sub,
  mode,
}: {
  label: string;
  value: string;
  unit?: string;
  sub: string;
  mode: "precise" | "estimated" | "unavailable";
}) {
  const { resolvedTheme } = useKinetra();
  const { palette, radius, spacing } = resolvedTheme;
  const dim = mode === "unavailable";

  return (
    <View
      style={[
        styles.metricTile,
        {
          backgroundColor: palette.panelSurface,
          borderColor: palette.hairline,
          borderRadius: radius.md,
          padding: spacing.md,
          opacity: dim ? 0.55 : 1,
        },
      ]}
    >
      <View style={styles.metricHead}>
        <Text style={[styles.metricLabel, { color: palette.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
        <ProvenanceBadge mode={mode} />
      </View>
      <View style={styles.metricValRow}>
        <Text
          style={[
            styles.metricValue,
            { color: dim ? palette.textMuted : palette.textPrimary },
          ]}
        >
          {dim ? "—" : value}
        </Text>
        {!dim && unit ? (
          <Text style={[styles.metricUnit, { color: palette.textSecondary }]}>{unit}</Text>
        ) : null}
      </View>
      <Text style={[styles.metricSub, { color: palette.textSecondary }]} numberOfLines={1}>
        {dim ? "Capteur requis" : sub}
      </Text>
    </View>
  );
}

export function SegmentedBar<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { resolvedTheme } = useKinetra();
  const { palette, radius } = resolvedTheme;

  return (
    <View
      style={[
        styles.segTrack,
        {
          backgroundColor: palette.panelElevated,
          borderColor: palette.hairline,
          borderRadius: radius.md,
        },
      ]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            style={({ pressed }) => [
              styles.segBtn,
              {
                borderRadius: radius.sm,
                backgroundColor: active ? palette.cobaltPrimary : "transparent",
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.segText,
                { color: active ? palette.onAccent : palette.textSecondary },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  btnText: {
    fontSize: 14,
    fontWeight: "700",
  },
  metricTile: {
    width: "48.3%",
    borderWidth: 1,
    gap: 4,
  },
  metricHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  metricLabel: {
    fontSize: 11.5,
    fontWeight: "600",
    flex: 1,
  },
  metricValRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 3,
    marginTop: 2,
  },
  metricValue: {
    fontSize: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  metricUnit: {
    fontSize: 12,
    fontWeight: "600",
  },
  metricSub: {
    fontSize: 11,
    fontWeight: "500",
  },
  segTrack: {
    flexDirection: "row",
    padding: 3,
    borderWidth: 1,
    gap: 3,
  },
  segBtn: {
    flex: 1,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  segText: {
    fontSize: 12,
    fontWeight: "700",
  },
});

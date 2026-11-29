import { useColorScheme, type ColorSchemeName } from "react-native";
import { darkColors, lightColors, spacing, radius, motion } from "./index.ts";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedThemeMode = "light" | "dark";
export type KinetraPalette = typeof lightColors | typeof darkColors;

export function resolvePalette(mode: ThemeMode, systemScheme: ColorSchemeName | null | undefined) {
  const resolved: ResolvedThemeMode =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;
  return {
    mode: resolved,
    isDark: resolved === "dark",
    palette: resolved === "dark" ? darkColors : lightColors,
    spacing,
    radius,
    motion,
  };
}

export function useSystemResolvedTheme(mode: ThemeMode) {
  const systemScheme = useColorScheme();
  return resolvePalette(mode, systemScheme);
}

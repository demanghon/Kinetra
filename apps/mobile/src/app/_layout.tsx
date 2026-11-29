import React from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KinetraProvider, useKinetra } from "../state/kinetra-store.tsx";

function RootNavigator() {
  const { resolvedTheme } = useKinetra();
  const { palette, isDark } = resolvedTheme;

  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.panelSurface },
          headerTintColor: palette.textPrimary,
          headerTitleStyle: { fontWeight: "700" },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.appBg },
        }}
      >
        <Stack.Screen name="index" options={{ title: "Kinetra", headerShown: false }} />
        <Stack.Screen
          name="calibrate"
          options={{ title: "Calibrage Caméra AR", headerShown: false }}
        />
        <Stack.Screen name="session" options={{ title: "Séance Practice" }} />
        <Stack.Screen name="history" options={{ title: "Historique" }} />
        <Stack.Screen name="analysis" options={{ title: "Bilan de séance" }} />
        <Stack.Screen name="shot/[id]" options={{ title: "Fiche Coup" }} />
        <Stack.Screen
          name="studio/[id]"
          options={{ title: "Studio Vidéo", headerShown: false, presentation: "fullScreenModal" }}
        />
        <Stack.Screen name="bag" options={{ title: "Sac & Capteurs" }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <KinetraProvider>
        <RootNavigator />
      </KinetraProvider>
    </SafeAreaProvider>
  );
}

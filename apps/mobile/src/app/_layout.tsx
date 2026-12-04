import React from "react";
import { Pressable, View } from "react-native";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { KinetraProvider, useKinetra } from "../state/kinetra-store.tsx";
import { TestCaptureProvider } from "../state/test-capture-store.tsx";
import { BenchProvider } from "../state/bench-store.tsx";
import { SensorUsbProvider } from "../state/sensor-usb-store.tsx";
import { SensorUsbBanner } from "../components/sensor-usb-update.tsx";
import { SensorRegistryProvider } from "../state/sensor-registry-store.tsx";
import { SensorPairingPrompt, SensorStatusIcon } from "../components/sensor-status.tsx";

export const unstable_settings = {
  anchor: "index",
};

function HomeHeaderButton({ tint }: { tint: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Retour à l'accueil"
      hitSlop={10}
      onPress={() => {
        if (router.canDismiss()) {
          router.dismissAll();
        }
        router.replace("/");
      }}
      style={({ pressed }) => ({
        paddingHorizontal: 8,
        paddingVertical: 4,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <MaterialCommunityIcons name="home-outline" size={22} color={tint} />
    </Pressable>
  );
}

function RootNavigator() {
  const { resolvedTheme } = useKinetra();
  const { palette, isDark } = resolvedTheme;

  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.headerBg },
          headerTintColor: palette.textPrimary,
          headerTitleStyle: { fontWeight: "700" },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.appBg },
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              {/* REQ-IMU-020: sensor link at a glance on every screen */}
              <SensorStatusIcon />
              <HomeHeaderButton tint={palette.textPrimary} />
            </View>
          ),
        }}
      >
        <Stack.Screen name="index" options={{ title: "Accueil", headerShown: false }} />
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
        <Stack.Screen name="bag" options={{ title: "Mon sac", headerShown: false }} />
        <Stack.Screen name="club/[slotId]" options={{ title: "Détail club", headerShown: false }} />
        <Stack.Screen name="bag-add" options={{ title: "Ajouter au sac", headerShown: false }} />
        <Stack.Screen name="bag-series" options={{ title: "Série", headerShown: false }} />
        <Stack.Screen name="bench" options={{ title: "Banc d’essai" }} />
        <Stack.Screen name="bench-series" options={{ title: "Série", headerShown: false }} />
        <Stack.Screen name="reference-session" options={{ title: "Séance de référence" }} />
        <Stack.Screen name="sensors" options={{ title: "Capteurs" }} />
      </Stack>
      {/* REQ-IMU-019: plugging the sensor in USB-C checks / updates its firmware from any screen */}
      <SensorUsbBanner />
      {/* REQ-IMU-020: offer to pair a free GeoTrick seen at app start */}
      <SensorPairingPrompt />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <KinetraProvider>
        <TestCaptureProvider>
          <BenchProvider>
            <SensorRegistryProvider>
              <SensorUsbProvider>
                <RootNavigator />
              </SensorUsbProvider>
            </SensorRegistryProvider>
          </BenchProvider>
        </TestCaptureProvider>
      </KinetraProvider>
    </SafeAreaProvider>
  );
}

import React, { useEffect, useRef } from "react";
import { Pressable } from "react-native";
import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { KinetraProvider, useKinetra } from "../state/kinetra-store.tsx";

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
      style={({ pressed }) => ({ paddingHorizontal: 8, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}
    >
      <MaterialCommunityIcons name="home-outline" size={22} color={tint} />
    </Pressable>
  );
}

function RootNavigator() {
  const { resolvedTheme } = useKinetra();
  const { palette, isDark } = resolvedTheme;
  const pathname = usePathname();
  const didBootRef = useRef(false);

  // Guarantee cold boot / Expo Go Reload ALWAYS lands cleanly on Accueil ("/")
  useEffect(() => {
    if (didBootRef.current) return;
    didBootRef.current = true;
    console.log("[Kinetra] App mounted on route:", pathname);
    if (pathname && pathname !== "/") {
      if (router.canDismiss()) {
        router.dismissAll();
      }
      router.replace("/");
    }
  }, [pathname]);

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
          headerRight: () => <HomeHeaderButton tint={palette.textPrimary} />,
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

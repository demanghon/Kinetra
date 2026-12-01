import React, { useMemo, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  computeClubAverageMetrics,
  formatLoftDeg,
} from "../domain/club-catalog.ts";
import { useKinetra } from "../state/kinetra-store.tsx";
import { ActionButton, KinetraCard, SegmentedBar } from "../components/kinetra-ui.tsx";
import { KINETRA_VISUALS, KinetraScreenBackdrop } from "../components/screen-backdrop.tsx";
import { getClubCategoryImage } from "../components/club-editor-modal.tsx";

type BagTab = "clubs" | "profil";

export default function BagScreen() {
  const {
    resolvedTheme,
    themeMode,
    setThemeMode,
    activeClubSlot,
    setActiveClubSlot,
    bagClubs,
    resetBagToDefault,
    golferProfile,
    updateGolferProfile,
    shots,
    ballType,
    setBallType,
    devices,
    toggleDevice,
    cameraPlacement,
    setCameraPlacement,
    companionUrl,
    setCompanionUrl,
  } = useKinetra();

  const { palette, isDark } = resolvedTheme;

  // The bag always opens on the clubs list; the profile is one tap away.
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<BagTab>(tab === "profil" ? "profil" : "clubs");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const visibleClubs = useMemo(
    () => bagClubs.filter((c) => c.inBag).sort((a, b) => a.slotId - b.slotId),
    [bagClubs]
  );

  const averagesBySlot = useMemo(() => {
    const map = new Map<number, ReturnType<typeof computeClubAverageMetrics>>();
    for (const club of visibleClubs) {
      map.set(club.slotId, computeClubAverageMetrics(club, shots));
    }
    return map;
  }, [visibleClubs, shots]);


  // Bag entry by series (REQ-BAG-009, ADR-0010).
  const openAddSeries = () => router.push("/bag-add");

  const headerBg = isDark ? "rgba(13, 21, 18, 0.86)" : "rgba(255, 255, 255, 0.78)";
  const cardBg = isDark ? "rgba(19, 28, 43, 0.88)" : "rgba(255, 255, 255, 0.88)";
  const cardBorder = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(255, 255, 255, 0.94)";
  const tileIdleBg = isDark ? "#182334" : "#F4F7FB";
  const tileActiveBg = isDark ? "rgba(37, 99, 235, 0.22)" : "#EBF2FF";
  const activeBorder = palette.cobaltPrimary;

  return (
    <View style={[styles.root, { backgroundColor: palette.appBg }]}>
      <KinetraScreenBackdrop variant="inner" />

      <SafeAreaView style={styles.safe} edges={["top"]}>
        {/* Clean Minimal Header */}
        <View style={[styles.header, { backgroundColor: headerBg }]}>
          <View style={styles.headerLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retour"
              hitSlop={10}
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
              style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }]}
            >
              <MaterialCommunityIcons name="arrow-left" size={22} color={palette.textPrimary} />
            </Pressable>
            <View>
              <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>Mon sac</Text>
              <Text style={[styles.headerSub, { color: palette.textSecondary }]}>
                {activeTab === "clubs"
                  ? `${visibleClubs.length} / 14 clubs`
                  : "Profil calibrage vidéo"}
              </Text>
            </View>
          </View>

          <View style={styles.headerRight}>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Capteurs et réglages"
              hitSlop={8}
              onPress={() => setSettingsOpen(true)}
              style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }]}
            >
              <MaterialCommunityIcons name="cog-outline" size={22} color={palette.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* 2-Tab Bar: Clubs | Profil */}
        <View
          style={[
            styles.tabBar,
            { backgroundColor: headerBg, borderBottomColor: palette.hairline },
          ]}
        >
          {(
            [
              { id: "clubs", label: "Clubs" },
              { id: "profil", label: "Profil" },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <Pressable
                key={t.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setActiveTab(t.id)}
                style={styles.tabItem}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? palette.textPrimary : palette.textSecondary },
                  ]}
                >
                  {t.label}
                </Text>
                {active ? (
                  <View style={[styles.tabUnderline, { backgroundColor: palette.cobaltPrimary }]} />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {/* TAB 1: VUE CARDS ÉPURÉE (2 COLONNES) */}
        {activeTab === "clubs" ? (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.cardsScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {visibleClubs.length === 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={openAddSeries}
                style={[styles.emptyBag, { borderColor: palette.hairline }]}
              >
                <MaterialCommunityIcons name="golf" size={34} color={palette.cobaltPrimary} />
                <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>Votre sac est vide</Text>
                <Text style={[styles.emptySub, { color: palette.textSecondary }]}>
                  Ajoutez vos clubs par série : tous les fers d’un coup, puis les wedges, le driver… Chaque
                  série validée est enregistrée sur ce téléphone.
                </Text>
                <View style={[styles.emptyBtn, { backgroundColor: palette.cobaltPrimary }]}>
                  <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
                  <Text style={styles.emptyBtnText}>Ajouter des clubs</Text>
                </View>
              </Pressable>
            ) : null}
            <View style={styles.cardsGrid}>
              {visibleClubs.map((club) => {
                const isSelected = club.slotId === activeClubSlot;
                const avg = averagesBySlot.get(club.slotId);
                const hasCarry = avg?.avgCarryM != null;
                return (
                  <Pressable
                    key={club.slotId}
                    accessibilityRole="button"
                    accessibilityLabel={`${club.name}, loft ${formatLoftDeg(club.loftDeg)}`}
                    onPress={() =>
                      router.push({
                        pathname: "/club/[slotId]",
                        params: { slotId: String(club.slotId) },
                      })
                    }
                    onLongPress={() => setActiveClubSlot(club.slotId)}
                    style={({ pressed }) => [
                      styles.clubCard,
                      {
                        backgroundColor: isSelected ? tileActiveBg : cardBg,
                        borderColor: isSelected ? activeBorder : cardBorder,
                        transform: [{ scale: pressed ? 0.98 : 1 }],
                      },
                    ]}
                  >
                    <View style={styles.clubCardTop}>
                      <Image
                        source={getClubCategoryImage(club.category)}
                        style={styles.clubIcon}
                        resizeMode="contain"
                      />
                      <View
                        style={[
                          styles.loftPill,
                          {
                            backgroundColor: isSelected
                              ? palette.cobaltPrimary
                              : isDark
                                ? "rgba(255,255,255,0.10)"
                                : "#EEF2F7",
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.loftPillText,
                            {
                              color: isSelected
                                ? "#FFFFFF"
                                : isDark
                                  ? palette.textSecondary
                                  : "#475569",
                            },
                          ]}
                        >
                          {formatLoftDeg(club.loftDeg)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.clubCardBottom}>
                      <Text
                        style={[styles.clubName, { color: palette.textPrimary }]}
                        numberOfLines={1}
                      >
                        {club.name}
                      </Text>
                      <Text
                        style={[
                          styles.clubDist,
                          {
                            color: hasCarry
                              ? isDark
                                ? "#60A5FA"
                                : palette.cobaltPrimary
                              : palette.textMuted,
                          },
                        ]}
                      >
                        {hasCarry ? `${Math.round(avg!.avgCarryM!)} m` : "—"}
                      </Text>
                    </View>
                    <View style={styles.clubCardMeta}>
                      <Text style={[styles.clubMeta, { color: palette.textSecondary, flex: 1 }]} numberOfLines={1}>
                        {club.model || club.brand || " "}
                      </Text>
                      {avg?.avgClubSpeedMph != null ? (
                        <Text style={[styles.clubMeta, { color: palette.textSecondary }]}>
                          {Math.round(avg.avgClubSpeedMph)} mph
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}

              {/* Discreet Add Card when < 14 clubs */}
              {visibleClubs.length > 0 && visibleClubs.length < 14 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Ajouter des clubs au sac"
                  onPress={openAddSeries}
                  style={({ pressed }) => [
                    styles.clubCard,
                    styles.addCard,
                    {
                      backgroundColor: isDark
                        ? "rgba(19, 28, 43, 0.52)"
                        : "rgba(255, 255, 255, 0.56)",
                      borderColor: isDark ? "rgba(255,255,255,0.16)" : "rgba(15,23,42,0.12)",
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.addCircle,
                      { backgroundColor: isDark ? "rgba(96,165,250,0.16)" : "#EFF4FF" },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name="plus"
                      size={24}
                      color={isDark ? "#60A5FA" : palette.cobaltPrimary}
                    />
                  </View>
                  <Text style={[styles.addCardLabel, { color: palette.textSecondary }]}>
                    Ajouter des clubs
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </ScrollView>
        ) : (
          /* TAB 2: PROFIL 100 % UNIFIÉ EN SILHOUETTES (SANS BOUTON CONTINUER) */
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.profilScrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.guideNote, { color: palette.textSecondary }]}>
              Ces 3 repères calibrent automatiquement la silhouette AR et l’échelle réelle en cm sur
              vos vidéos.
            </Text>

            {/* 1. GENRE — Silhouettes Golfeur / Golfeuse décontractées sur club */}
            <View
              style={[
                styles.profilCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
              ]}
            >
              <Text style={[styles.sectionEyebrow, { color: palette.textSecondary }]}>GENRE</Text>
              <View style={styles.choiceGrid}>
                {(
                  [
                    {
                      value: "male",
                      label: "Homme",
                      activeImg: KINETRA_VISUALS.profileMaleActive,
                      idleImg: KINETRA_VISUALS.profileMaleInactive,
                    },
                    {
                      value: "female",
                      label: "Femme",
                      activeImg: KINETRA_VISUALS.profileFemaleActive,
                      idleImg: KINETRA_VISUALS.profileFemaleInactive,
                    },
                  ] as const
                ).map((opt) => {
                  const selected = golferProfile.gender === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => updateGolferProfile({ gender: opt.value })}
                      style={({ pressed }) => [
                        styles.choiceTile,
                        {
                          backgroundColor: selected ? tileActiveBg : tileIdleBg,
                          borderColor: selected ? activeBorder : palette.hairline,
                          transform: [{ scale: pressed ? 0.98 : 1 }],
                        },
                      ]}
                    >
                      <Image
                        source={selected ? opt.activeImg : opt.idleImg}
                        style={styles.silhouetteImg}
                        resizeMode="contain"
                      />
                      <Text
                        style={[
                          styles.choiceLabel,
                          {
                            color: selected
                              ? isDark
                                ? "#60A5FA"
                                : palette.cobaltPrimary
                              : palette.textSecondary,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 2. LATÉRALITÉ — Mains anatomiques en silhouette assortie */}
            <View
              style={[
                styles.profilCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
              ]}
            >
              <Text style={[styles.sectionEyebrow, { color: palette.textSecondary }]}>
                LATÉRALITÉ
              </Text>
              <View style={styles.choiceGrid}>
                {(
                  [
                    {
                      value: "left",
                      label: "Gaucher",
                      activeImg: KINETRA_VISUALS.profileHandLeftActive,
                      idleImg: KINETRA_VISUALS.profileHandLeftInactive,
                    },
                    {
                      value: "right",
                      label: "Droitier",
                      activeImg: KINETRA_VISUALS.profileHandRightActive,
                      idleImg: KINETRA_VISUALS.profileHandRightInactive,
                    },
                  ] as const
                ).map((opt) => {
                  const selected = golferProfile.handedness === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => updateGolferProfile({ handedness: opt.value })}
                      style={({ pressed }) => [
                        styles.choiceTile,
                        {
                          backgroundColor: selected ? tileActiveBg : tileIdleBg,
                          borderColor: selected ? activeBorder : palette.hairline,
                          transform: [{ scale: pressed ? 0.98 : 1 }],
                        },
                      ]}
                    >
                      <Image
                        source={selected ? opt.activeImg : opt.idleImg}
                        style={styles.handSilhouetteImg}
                        resizeMode="contain"
                      />
                      <Text
                        style={[
                          styles.choiceLabel,
                          {
                            color: selected
                              ? isDark
                                ? "#60A5FA"
                                : palette.cobaltPrimary
                              : palette.textSecondary,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 3. TAILLE — Silhouette dynamique cohérente avec le genre + règle graduée */}
            <View
              style={[
                styles.profilCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
              ]}
            >
              <Text style={[styles.sectionEyebrow, { color: palette.textSecondary }]}>TAILLE</Text>
              <View style={styles.heightRow}>
                <View
                  style={[
                    styles.heightIconBox,
                    {
                      backgroundColor: tileActiveBg,
                      borderColor: isDark ? "rgba(96,165,250,0.28)" : "rgba(31,75,230,0.18)",
                    },
                  ]}
                >
                  <Image
                    source={
                      golferProfile.gender === "female"
                        ? KINETRA_VISUALS.profileHeightFemale
                        : KINETRA_VISUALS.profileHeightMale
                    }
                    style={styles.heightIconImg}
                    resizeMode="contain"
                  />
                </View>

                <View
                  style={[
                    styles.heightStepper,
                    { backgroundColor: tileIdleBg, borderColor: palette.hairline },
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Diminuer la taille d'un centimètre"
                    onPress={() =>
                      updateGolferProfile({ heightCm: golferProfile.heightCm - 1 })
                    }
                    onLongPress={() =>
                      updateGolferProfile({ heightCm: golferProfile.heightCm - 5 })
                    }
                    style={({ pressed }) => [
                      styles.stepBtn,
                      {
                        backgroundColor: isDark ? "#1E293B" : "#FFFFFF",
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepBtnText,
                        { color: isDark ? "#60A5FA" : palette.cobaltPrimary },
                      ]}
                    >
                      −
                    </Text>
                  </Pressable>

                  <View style={styles.heightValueWrap}>
                    <Text style={[styles.heightValue, { color: palette.textPrimary }]}>
                      {golferProfile.heightCm}
                    </Text>
                    <Text style={[styles.heightUnit, { color: palette.textSecondary }]}>cm</Text>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Augmenter la taille d'un centimètre"
                    onPress={() =>
                      updateGolferProfile({ heightCm: golferProfile.heightCm + 1 })
                    }
                    onLongPress={() =>
                      updateGolferProfile({ heightCm: golferProfile.heightCm + 5 })
                    }
                    style={({ pressed }) => [
                      styles.stepBtn,
                      {
                        backgroundColor: isDark ? "#1E293B" : "#FFFFFF",
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepBtnText,
                        { color: isDark ? "#60A5FA" : palette.cobaltPrimary },
                      ]}
                    >
                      +
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </ScrollView>
        )}
      </SafeAreaView>


      {/* Capteurs & Réglages Modal (accessible via Gear icon without cluttering Mon sac) */}
      <Modal
        visible={settingsOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <SafeAreaView style={[styles.root, { backgroundColor: palette.appBg }]}>
          <View
            style={[
              styles.settingsHeader,
              { backgroundColor: headerBg, borderBottomColor: palette.hairline },
            ]}
          >
            <Text style={[styles.settingsTitle, { color: palette.textPrimary }]}>
              Capteurs &amp; réglages
            </Text>
            <Pressable
              onPress={() => setSettingsOpen(false)}
              hitSlop={10}
              style={styles.iconBtn}
            >
              <MaterialCommunityIcons name="close" size={22} color={palette.textPrimary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.settingsBody}>
            <KinetraCard>
              <Text style={[styles.settingsSection, { color: palette.textPrimary }]}>
                Capteurs actifs (mesure progressive)
              </Text>
              <View style={styles.sensorRow}>
                {(
                  [
                    {
                      key: "camera",
                      label: "Caméra",
                      sub: cameraPlacement === "none" ? "Désactivée" : "Active",
                      icon: "camera-outline",
                      isActive: cameraPlacement !== "none",
                    },
                    {
                      key: "imu",
                      label: "Capteur Club",
                      sub: devices.imu ? "Démo · non connecté" : "Bientôt (Bluetooth)",
                      icon: "bluetooth-connect",
                      isActive: devices.imu,
                    },
                    {
                      key: "radar",
                      label: "Radar",
                      sub: devices.radar ? "Démo · non connecté" : "Bientôt (Bluetooth)",
                      icon: "radar",
                      isActive: devices.radar,
                    },
                  ] as const
                ).map((dev) => (
                  <Pressable
                    key={dev.key}
                    onPress={() => toggleDevice(dev.key)}
                    style={[
                      styles.sensorCard,
                      {
                        backgroundColor: dev.isActive
                          ? palette.cobaltSurface
                          : palette.panelElevated,
                        borderColor: dev.isActive ? palette.cobaltPrimary : palette.hairline,
                      },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={dev.icon}
                      size={22}
                      color={dev.isActive ? palette.cobaltPrimary : palette.textMuted}
                    />
                    <Text style={[styles.sensorName, { color: palette.textPrimary }]}>
                      {dev.label}
                    </Text>
                    <Text
                      style={[
                        styles.sensorSub,
                        { color: dev.isActive ? palette.cobaltPrimary : palette.textSecondary },
                      ]}
                    >
                      {dev.sub}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </KinetraCard>

            <KinetraCard>
              <Text style={[styles.settingsSection, { color: palette.textPrimary }]}>
                Caméra, Balle &amp; Apparence
              </Text>
              <SegmentedBar
                value={cameraPlacement}
                onChange={setCameraPlacement}
                options={[
                  { value: "rear", label: "Arrière 120" },
                  { value: "front", label: "Miroir 60" },
                  { value: "none", label: "Sans caméra" },
                ]}
              />
              <SegmentedBar
                value={ballType}
                onChange={setBallType}
                options={[
                  { value: "range_ball", label: "Practice (+8%)" },
                  { value: "tour_ball", label: "Parcours" },
                ]}
              />
              <SegmentedBar
                value={themeMode}
                onChange={setThemeMode}
                options={[
                  { value: "light", label: "Plein soleil" },
                  { value: "dark", label: "Titane sombre" },
                  { value: "system", label: "Système" },
                ]}
              />
            </KinetraCard>

            <KinetraCard>
              <Text style={[styles.settingsSection, { color: palette.textPrimary }]}>
                Serveur compagnon Tailscale (optionnel)
              </Text>
              <TextInput
                value={companionUrl}
                onChangeText={setCompanionUrl}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.urlInput,
                  {
                    backgroundColor: palette.panelElevated,
                    borderColor: palette.hairline,
                    color: palette.textPrimary,
                  },
                ]}
              />
            </KinetraCard>

            <KinetraCard>
              <Text style={[styles.settingsSection, { color: palette.textPrimary }]}>
                Mode test (développeur)
              </Text>
              <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
                Désactivé par défaut. Une fois activé, chaque swing (capteur brut + vidéo + contexte) est envoyé
                au serveur compagnon Tailscale, avec les coups Trackman de référence. Rien n’est envoyé sinon.
              </Text>
              <ActionButton
                title="Ouvrir le mode test"
                icon="flask-outline"
                variant="secondary"
                onPress={() => {
                  setSettingsOpen(false);
                  router.push("/test-capture");
                }}
              />
            </KinetraCard>

            <ActionButton
              title="Vider le sac"
              icon="restore"
              variant="secondary"
              onPress={() => {
                Alert.alert(
                  "Vider le sac ?",
                  "Tous les clubs enregistrés sur ce téléphone seront supprimés.",
                  [
                    { text: "Annuler", style: "cancel" },
                    {
                      text: "Vider",
                      style: "destructive",
                      onPress: () => {
                        resetBagToDefault();
                        setSettingsOpen(false);
                      },
                    },
                  ]
                );
              }}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyBag: { alignItems: "center", gap: 8, padding: 24, borderWidth: 1.5, borderStyle: "dashed", borderRadius: 18, marginBottom: 12 },
  emptyTitle: { fontSize: 17, fontWeight: "800" },
  emptySub: { fontSize: 13.5, lineHeight: 19, textAlign: "center" },
  emptyBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 16, marginTop: 6 },
  emptyBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  root: { flex: 1 },
  safe: { flex: 1, backgroundColor: "transparent" },
  header: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  headerSub: { fontSize: 12, fontWeight: "600", marginTop: 1 },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: 1,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 11,
    position: "relative",
  },
  tabText: { fontSize: 14, fontWeight: "700" },
  tabUnderline: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: -1,
    height: 2.5,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  scroll: { flex: 1, backgroundColor: "transparent" },
  cardsScrollContent: {
    padding: 16,
    paddingBottom: 42,
  },
  cardsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
  },
  clubCard: {
    width: "48.3%",
    height: 148,
    borderRadius: 20,
    borderWidth: 1.5,
    paddingVertical: 12,
    paddingHorizontal: 13,
    justifyContent: "space-between",
    elevation: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
  },
  clubCardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  clubIcon: {
    width: 64,
    height: 64,
  },
  loftPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  loftPillText: {
    fontSize: 11.5,
    fontWeight: "800",
  },
  clubCardBottom: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 6,
  },
  clubCardMeta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: -6 },
  clubMeta: { fontSize: 11.5, fontWeight: "500" },
  clubName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  clubDist: {
    fontSize: 14,
    fontWeight: "800",
    flexShrink: 0,
  },
  addCard: {
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  addCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  addCardLabel: {
    fontSize: 13,
    fontWeight: "700",
  },
  profilScrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 42,
  },
  guideNote: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "500",
    paddingHorizontal: 2,
  },
  profilCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 14,
    elevation: 2,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 14,
  },
  sectionEyebrow: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  choiceGrid: {
    flexDirection: "row",
    gap: 11,
  },
  choiceTile: {
    flex: 1,
    borderRadius: 17,
    borderWidth: 1.5,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  silhouetteImg: {
    width: 84,
    height: 118,
  },
  handSilhouetteImg: {
    width: 78,
    height: 90,
  },
  choiceLabel: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  heightRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },
  heightIconBox: {
    width: 78,
    height: 78,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  heightIconImg: {
    width: 64,
    height: 64,
  },
  heightStepper: {
    flex: 1,
    height: 64,
    borderRadius: 17,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    elevation: 1,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  stepBtnText: {
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 24,
  },
  heightValueWrap: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 3,
  },
  heightValue: {
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  heightUnit: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  settingsHeader: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  settingsTitle: { fontSize: 17, fontWeight: "800" },
  settingsBody: { padding: 16, gap: 14, paddingBottom: 40 },
  settingsSection: { fontSize: 14.5, fontWeight: "800" },
  sensorRow: { flexDirection: "row", gap: 8 },
  sensorCard: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  sensorName: { fontSize: 12, fontWeight: "800", textAlign: "center" },
  sensorSub: { fontSize: 10.5, fontWeight: "700" },
  urlInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 12.5 },
});

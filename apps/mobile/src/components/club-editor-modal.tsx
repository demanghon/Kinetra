import React, { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  archetypeDynamics,
  CATALOG_BRANDS,
  CATEGORY_LABELS,
  OFFLINE_CLUB_CATALOG,
  searchCatalog,
  standardLengthLie,
  type BagClubItem,
  type ClubCategory,
  type OfflineClubPreset,
  type ShaftFlex,
  type ShaftMaterial,
} from "../domain/club-catalog.ts";
import { fieldsToConfirm, type ClubScanResult } from "../domain/club-scan.ts";
import { ClubScanCamera } from "./club-scan-camera.tsx";
import { KINETRA_VISUALS } from "./screen-backdrop.tsx";
import { useKinetra } from "../state/kinetra-store.tsx";

export function getClubCategoryImage(category: ClubCategory) {
  switch (category) {
    case "driver":
      return KINETRA_VISUALS.clubDriver;
    case "wood":
      return KINETRA_VISUALS.clubWood;
    case "wedge":
      return KINETRA_VISUALS.clubWedge;
    case "putter":
      return KINETRA_VISUALS.clubPutter;
    default:
      return KINETRA_VISUALS.clubIron;
  }
}

export interface ClubFormValues {
  code: string;
  name: string;
  category: ClubCategory;
  brand: string;
  model: string;
  loftDeg: number;
  shaftMaterial: ShaftMaterial;
  shaftFlex: ShaftFlex;
  shaftModel: string;
  lengthIn: number;
  lieDeg: number;
  shaftEI: number;
  targetSmash: number;
  targetSpinRpm: number;
}

const CATEGORIES: ClubCategory[] = ["driver", "wood", "iron", "wedge", "putter"];
const FLEXES: ShaftFlex[] = ["L", "A", "R", "S", "X"];
const MATERIALS: ShaftMaterial[] = ["Acier", "Graphite"];

/** Fields the golfer must explicitly confirm before saving (REQ-BAG-004). */
type ConfirmKey = "brand" | "model" | "category" | "loftDeg" | "shaftMaterial" | "shaftFlex";
const CONFIRM_LABELS: Record<ConfirmKey, string> = {
  brand: "marque",
  model: "modèle",
  category: "type de club",
  loftDeg: "loft",
  shaftMaterial: "matière du shaft",
  shaftFlex: "flex",
};
const SOURCE_LABELS = { ocr: "lu par la caméra", catalog: "catalogue", catalog_stock: "shaft d’origine (à confirmer)" } as const;

export function ClubEditorModal({
  visible,
  mode,
  initialClub,
  initialTab = "manual",
  onClose,
  onSave,
}: {
  visible: boolean;
  mode: "add" | "edit";
  initialClub?: BagClubItem | null;
  initialTab?: "manual" | "video";
  onClose: () => void;
  onSave: (values: ClubFormValues) => void;
}) {
  const { resolvedTheme } = useKinetra();
  const { palette, isDark } = resolvedTheme;
  const [tab, setTab] = useState<"manual" | "video">(initialTab);

  const [category, setCategory] = useState<ClubCategory>("iron");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [loftStr, setLoftStr] = useState("");
  const [shaftMaterial, setShaftMaterial] = useState<ShaftMaterial | null>(null);
  const [shaftFlex, setShaftFlex] = useState<ShaftFlex | null>(null);
  const [shaftModel, setShaftModel] = useState("");
  const [lengthStr, setLengthStr] = useState("");
  const [lieStr, setLieStr] = useState("");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [scanResultMsg, setScanResultMsg] = useState<string | null>(null);
  const [toConfirm, setToConfirm] = useState<Set<ConfirmKey>>(new Set());
  const [formError, setFormError] = useState<string | null>(null);

  const needs = (k: ConfirmKey) => toConfirm.has(k);
  const confirm = (k: ConfirmKey) =>
    setToConfirm((prev) => {
      if (!prev.has(k)) return prev;
      const next = new Set(prev);
      next.delete(k);
      return next;
    });

  useEffect(() => {
    if (!visible) return;
    setTab(initialTab);
    setScanResultMsg(null);
    setCatalogQuery("");
    setFormError(null);
    setToConfirm(new Set());
    if (initialClub) {
      setCategory(initialClub.category);
      setName(initialClub.name);
      setCode(initialClub.code);
      setBrand(initialClub.brand);
      setModel(initialClub.model);
      setLoftStr(String(initialClub.loftDeg));
      setShaftMaterial(initialClub.shaftMaterial);
      setShaftFlex(initialClub.shaftFlex);
      setShaftModel(initialClub.shaftModel);
      setLengthStr(String(initialClub.lengthIn));
      setLieStr(String(initialClub.lieDeg));
    } else {
      // New club: nothing pre-filled — values come from the camera, the catalog or the golfer.
      setCategory("iron");
      setName("");
      setCode("");
      setBrand("");
      setModel("");
      setLoftStr("");
      setShaftMaterial(null);
      setShaftFlex(null);
      setShaftModel("");
      setLengthStr("");
      setLieStr("");
    }
  }, [visible, initialClub, initialTab]);

  function applyPreset(preset: OfflineClubPreset) {
    setCategory(preset.category);
    setName(preset.name);
    setCode(preset.code);
    setBrand(preset.brand);
    setModel(preset.model);
    setLoftStr(String(preset.loftDeg));
    setShaftModel(preset.shaftModel);
    setLengthStr(String(preset.lengthIn));
    setLieStr(String(preset.lieDeg));
    // Stock shaft only: the golfer's own shaft material & flex must be confirmed.
    setShaftMaterial(preset.shaftMaterial);
    setShaftFlex(null);
    setToConfirm(new Set<ConfirmKey>(["shaftMaterial", "shaftFlex"]));
    setFormError(null);
    setScanResultMsg(
      `Catalogue : ${preset.brand} ${preset.model} · ${preset.name} ${preset.loftDeg}° (spécs constructeur${preset.verified ? "" : ", non revérifiées"})`
    );
  }

  function applyScan(result: ClubScanResult | null, auto: boolean) {
    const f = result?.fields;
    if (f?.category) setCategory(f.category.value);
    if (f?.name && mode === "add") setName(f.name.value);
    if (f?.code && mode === "add") setCode(f.code.value);
    if (f?.brand) setBrand(f.brand.value);
    if (f?.model) setModel(f.model.value);
    if (f?.loftDeg) setLoftStr(String(f.loftDeg.value));
    if (f?.lengthIn) setLengthStr(String(f.lengthIn.value));
    if (f?.lieDeg) setLieStr(String(f.lieDeg.value));
    if (f?.shaftModel) setShaftModel(f.shaftModel.value);
    setShaftMaterial(f?.shaftMaterial ? f.shaftMaterial.value : null);
    setShaftFlex(f?.shaftFlex ? f.shaftFlex.value : null);
    setToConfirm(new Set<ConfirmKey>(fieldsToConfirm(result)));
    setFormError(null);

    if (result && f?.model) {
      const parts = [
        `${f.brand?.value ?? ""} ${f.model.value}`.trim(),
        f.name ? `${f.name.value}${f.loftDeg ? ` ${f.loftDeg.value}°` : ""}` : null,
        f.shaftMaterial ? `${f.shaftMaterial.value} (${SOURCE_LABELS[f.shaftMaterial.source]})` : null,
        f.shaftFlex ? `flex ${f.shaftFlex.value}` : null,
      ].filter(Boolean);
      setScanResultMsg(`${auto ? "Reconnu" : "Lecture partielle"} : ${parts.join(" · ")}`);
    } else if (result && Object.keys(f ?? {}).length > 0) {
      setScanResultMsg("Lecture partielle : modèle non trouvé dans le catalogue — complétez les champs en orange.");
    } else {
      setScanResultMsg(null);
    }
    setTab("manual");
  }

  function handleSubmit() {
    const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
    const loft = num(loftStr);
    const len = num(lengthStr);
    const lie = num(lieStr);

    const missing: string[] = [];
    if (loft === null || !Number.isFinite(loft) || loft < 1 || loft > 70) missing.push("loft (1–70°)");
    if (!shaftMaterial) missing.push("matière du shaft");
    if (!shaftFlex) missing.push("flex");
    if (len !== null && (!Number.isFinite(len) || len < 28 || len > 48)) missing.push("longueur (28–48\")");
    if (lie !== null && (!Number.isFinite(lie) || lie < 50 || lie > 78)) missing.push("lie (50–78°)");
    toConfirm.forEach((k) => {
      const label = CONFIRM_LABELS[k];
      if (!missing.some((m) => m.startsWith(label))) missing.push(`${label} à confirmer`);
    });
    if (missing.length > 0 || loft === null || !shaftMaterial || !shaftFlex) {
      setFormError(`À compléter : ${missing.join(", ")}`);
      return;
    }

    const cleanName = name.trim() || CATEGORY_LABELS[category];
    const cleanCode = code.trim() || cleanName.slice(0, 3).toUpperCase();
    // Empty length / lie → REQ-BAG-005 archetype (industry standard for this club type).
    const std = standardLengthLie(category, cleanCode, loft);

    onSave({
      code: cleanCode,
      name: cleanName,
      category,
      brand: brand.trim(),
      model: model.trim(),
      loftDeg: loft,
      shaftMaterial,
      shaftFlex,
      shaftModel: shaftModel.trim(),
      lengthIn: len ?? std.lengthIn,
      lieDeg: lie ?? std.lieDeg,
      ...archetypeDynamics(category, loft),
    });
  }

  const filteredCatalog = searchCatalog(catalogQuery, 10);
  const warnBorder = "#F97316";
  const inputStyle = (k?: ConfirmKey) => [
    styles.input,
    {
      backgroundColor: subtleBg,
      borderColor: k && needs(k) ? warnBorder : palette.hairline,
      color: palette.textPrimary,
    },
  ];

  const cardBg = isDark ? "#131C2B" : "#FFFFFF";
  const subtleBg = isDark ? "#1B2638" : "#F4F7FB";

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.modalRoot, { backgroundColor: isDark ? "#0B111C" : "#F2F5F8" }]}>
        {/* Top Modal Header */}
        <View
          style={[
            styles.modalHeader,
            {
              backgroundColor: cardBg,
              borderBottomColor: palette.hairline,
            },
          ]}
        >
          <Pressable onPress={onClose} hitSlop={10} style={styles.headerActionBtn}>
            <MaterialCommunityIcons name="close" size={22} color={palette.textPrimary} />
          </Pressable>
          <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
            {mode === "add" ? "Ajouter un club" : `Modifier · ${initialClub?.name ?? "Club"}`}
          </Text>
          <Pressable
            onPress={handleSubmit}
            style={[styles.savePill, { backgroundColor: palette.cobaltPrimary }]}
          >
            <Text style={styles.savePillText}>Valider</Text>
          </Pressable>
        </View>

        {/* Mode Tabs: Saisie & Catalogue vs Scan Vidéo */}
        <View style={[styles.tabBar, { backgroundColor: cardBg, borderBottomColor: palette.hairline }]}>
          {(
            [
              { id: "manual", label: "Saisie & catalogue", icon: "pencil-outline" },
              { id: "video", label: "Scan vidéo / OCR", icon: "camera-outline" },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setTab(t.id)}
                style={[
                  styles.tabBtn,
                  active && { borderBottomWidth: 2.5, borderBottomColor: palette.cobaltPrimary },
                ]}
              >
                <MaterialCommunityIcons
                  name={t.icon}
                  size={16}
                  color={active ? palette.cobaltPrimary : palette.textSecondary}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? palette.textPrimary : palette.textSecondary },
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === "video" ? (
          <ScrollView contentContainerStyle={styles.bodyPad} showsVerticalScrollIndicator={false}>
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: palette.hairline }]}>
              <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>
                LECTURE CAMÉRA EN DIRECT · 100 % SUR L’APPAREIL
              </Text>
              <Text style={[styles.helperText, { color: palette.textSecondary }]}>
                Visez la semelle du club (marque, modèle, numéro ou loft), puis l’étiquette du shaft.
                La lecture est automatique, sans bouton.
              </Text>
              <ClubScanCamera
                categoryHint={category}
                palette={palette}
                onConfident={(r) => applyScan(r, true)}
                onManualFallback={(r) => applyScan(r, false)}
              />
            </View>
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.bodyPad} showsVerticalScrollIndicator={false}>
            {scanResultMsg ? (
              <View
                style={[
                  styles.scanBanner,
                  {
                    backgroundColor: isDark ? "rgba(37,99,235,0.22)" : "#EFF4FF",
                    borderColor: palette.cobaltPrimary,
                  },
                ]}
              >
                <MaterialCommunityIcons name="check-circle" size={18} color={palette.cobaltPrimary} />
                <Text style={[styles.scanBannerText, { color: palette.textPrimary }]}>
                  {scanResultMsg}
                </Text>
              </View>
            ) : null}

            {formError || toConfirm.size > 0 ? (
              <View style={[styles.scanBanner, { backgroundColor: isDark ? "rgba(249,115,22,0.16)" : "#FFF4EB", borderColor: warnBorder }]}>
                <MaterialCommunityIcons name="gesture-tap" size={18} color={warnBorder} />
                <Text style={[styles.scanBannerText, { color: palette.textPrimary }]}>
                  {formError ??
                    `À confirmer d’un geste : ${Array.from(toConfirm).map((k) => CONFIRM_LABELS[k]).join(", ")}`}
                </Text>
              </View>
            ) : null}

            {/* Offline OEM Catalog Quick Auto-Fill */}
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: palette.hairline }]}>
              <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>
                CATALOGUE HORS-LIGNE · {OFFLINE_CLUB_CATALOG.length} CLUBS
              </Text>
              <TextInput
                value={catalogQuery}
                onChangeText={setCatalogQuery}
                placeholder="Ex. T100 7, Qi10 10.5, Vokey 56, G430…"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: subtleBg, borderColor: palette.hairline, color: palette.textPrimary },
                ]}
              />
              {catalogQuery.trim() === "" ? (
                <View style={styles.chipWrap}>
                  {CATALOG_BRANDS.map((b) => (
                    <Pressable
                      key={b}
                      onPress={() => setCatalogQuery(`${b} `)}
                      style={[styles.presetChip, { backgroundColor: subtleBg, borderColor: palette.hairline }]}
                    >
                      <Text style={[styles.presetChipText, { color: palette.textPrimary }]}>{b}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : filteredCatalog.length === 0 ? (
                <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>
                  Aucun club trouvé — essayez la marque seule, ou saisissez le club à la main ci-dessous.
                </Text>
              ) : null}
              <View style={styles.chipWrap}>
                {filteredCatalog.map((preset) => (
                  <Pressable
                    key={preset.id}
                    onPress={() => applyPreset(preset)}
                    style={[
                      styles.presetChip,
                      { backgroundColor: subtleBg, borderColor: palette.hairline },
                    ]}
                  >
                    <Image source={getClubCategoryImage(preset.category)} style={styles.miniIcon} />
                    <Text style={[styles.presetChipText, { color: palette.textPrimary }]}>
                      {preset.brand} {preset.model} · {preset.name} ({preset.loftDeg}°)
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* Category Selector with Photorealistic Icons */}
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: palette.hairline }]}>
              <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>TYPE DE CLUB</Text>
              <View style={styles.catRow}>
                {CATEGORIES.map((cat) => {
                  const active = cat === category;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => {
                        setCategory(cat);
                        confirm("category");
                      }}
                      style={[
                        styles.catTile,
                        {
                          backgroundColor: active
                            ? isDark
                              ? "rgba(37,99,235,0.22)"
                              : "#EFF4FF"
                            : subtleBg,
                          borderColor: active ? palette.cobaltPrimary : palette.hairline,
                        },
                      ]}
                    >
                      <Image source={getClubCategoryImage(cat)} style={styles.catIcon} />
                      <Text
                        style={[
                          styles.catLbl,
                          { color: active ? palette.cobaltPrimary : palette.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {cat === "wood" ? "Bois" : CATEGORY_LABELS[cat]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Technical Specs Inputs */}
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: palette.hairline }]}>
              <Text style={[styles.eyebrow, { color: palette.textSecondary }]}>
                IDENTITÉ &amp; SPÉCIFICATIONS
              </Text>
              <View style={styles.row2}>
                <View style={{ flex: 2 }}>
                  <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>Nom affiché</Text>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    style={[
                      styles.input,
                      { backgroundColor: subtleBg, borderColor: palette.hairline, color: palette.textPrimary },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>Code</Text>
                  <TextInput
                    value={code}
                    onChangeText={setCode}
                    style={[
                      styles.input,
                      { backgroundColor: subtleBg, borderColor: palette.hairline, color: palette.textPrimary },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>Marque</Text>
                  <TextInput
                    value={brand}
                    onChangeText={(v) => {
                      setBrand(v);
                      confirm("brand");
                    }}
                    placeholder="Titleist, Ping…"
                    placeholderTextColor={palette.textMuted}
                    style={inputStyle("brand")}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>Modèle</Text>
                  <TextInput
                    value={model}
                    onChangeText={(v) => {
                      setModel(v);
                      confirm("model");
                    }}
                    placeholder="T100, Qi10…"
                    placeholderTextColor={palette.textMuted}
                    style={inputStyle("model")}
                  />
                </View>
              </View>

              <View style={styles.row3}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>Loft (°)</Text>
                  <TextInput
                    value={loftStr}
                    onChangeText={(v) => {
                      setLoftStr(v);
                      confirm("loftDeg");
                    }}
                    keyboardType="decimal-pad"
                    style={inputStyle("loftDeg")}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>Longueur (&quot;)</Text>
                  <TextInput
                    value={lengthStr}
                    placeholder="Standard"
                    placeholderTextColor={palette.textMuted}
                    onChangeText={setLengthStr}
                    keyboardType="decimal-pad"
                    style={[
                      styles.input,
                      { backgroundColor: subtleBg, borderColor: palette.hairline, color: palette.textPrimary },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>Lie (°)</Text>
                  <TextInput
                    value={lieStr}
                    placeholder="Standard"
                    placeholderTextColor={palette.textMuted}
                    onChangeText={setLieStr}
                    keyboardType="decimal-pad"
                    style={[
                      styles.input,
                      { backgroundColor: subtleBg, borderColor: palette.hairline, color: palette.textPrimary },
                    ]}
                  />
                </View>
              </View>

              {/* Shaft Material & Flex */}
              <Text style={[styles.fieldLbl, { color: palette.textSecondary, marginTop: 4 }]}>
                Shaft · Matière &amp; Flex
                {needs("shaftMaterial") || needs("shaftFlex") || !shaftMaterial || !shaftFlex ? (
                  <Text style={{ color: warnBorder }}>  · à confirmer</Text>
                ) : null}
              </Text>
              <View style={styles.row2}>
                {MATERIALS.map((mat) => {
                  const active = shaftMaterial === mat;
                  return (
                    <Pressable
                      key={mat}
                      onPress={() => {
                        setShaftMaterial(mat);
                        confirm("shaftMaterial");
                      }}
                      style={[
                        styles.segBtn,
                        {
                          backgroundColor: active ? palette.cobaltPrimary : subtleBg,
                          borderColor: needs("shaftMaterial") ? warnBorder : active ? palette.cobaltPrimary : palette.hairline,
                          opacity: needs("shaftMaterial") && active ? 0.75 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segBtnText,
                          { color: active ? "#FFFFFF" : palette.textPrimary },
                        ]}
                      >
                        {mat}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.flexRow}>
                {FLEXES.map((fx) => {
                  const active = shaftFlex === fx;
                  return (
                    <Pressable
                      key={fx}
                      onPress={() => {
                        setShaftFlex(fx);
                        confirm("shaftFlex");
                      }}
                      style={[
                        styles.flexBtn,
                        {
                          backgroundColor: active ? palette.cobaltPrimary : subtleBg,
                          borderColor: !shaftFlex || needs("shaftFlex") ? warnBorder : active ? palette.cobaltPrimary : palette.hairline,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segBtnText,
                          { color: active ? "#FFFFFF" : palette.textPrimary },
                        ]}
                      >
                        {fx}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ marginTop: 4 }}>
                <Text style={[styles.fieldLbl, { color: palette.textSecondary }]}>
                  Modèle du shaft (optionnel)
                </Text>
                <TextInput
                  value={shaftModel}
                  onChangeText={setShaftModel}
                  placeholder="Dynamic Gold S300, Ventus TR…"
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: subtleBg, borderColor: palette.hairline, color: palette.textPrimary },
                  ]}
                />
              </View>
            </View>
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1 },
  modalHeader: {
    height: 56,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  headerActionBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  modalTitle: { fontSize: 16.5, fontWeight: "800", letterSpacing: -0.3 },
  savePill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  savePillText: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "700" },
  tabBar: { flexDirection: "row", borderBottomWidth: 1 },
  tabBtn: {
    flex: 1,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  tabLabel: { fontSize: 13.5, fontWeight: "700" },
  bodyPad: { padding: 16, gap: 14, paddingBottom: 40 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  eyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.7 },
  helperText: { fontSize: 12.5, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "600",
  },
  fieldLbl: { fontSize: 11.5, fontWeight: "700", marginBottom: 4 },
  row2: { flexDirection: "row", gap: 10 },
  row3: { flexDirection: "row", gap: 8 },
  flexRow: { flexDirection: "row", gap: 8 },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  flexBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  segBtnText: { fontSize: 13.5, fontWeight: "700" },
  catRow: { flexDirection: "row", gap: 6 },
  catTile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    gap: 4,
  },
  catIcon: { width: 34, height: 34, resizeMode: "contain" },
  catLbl: { fontSize: 11, fontWeight: "700" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniIcon: { width: 18, height: 18, resizeMode: "contain" },
  presetChipText: { fontSize: 12, fontWeight: "700" },
  scanBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  scanBannerText: { flex: 1, fontSize: 12.5, fontWeight: "700" },
});

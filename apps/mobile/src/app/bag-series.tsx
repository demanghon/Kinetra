/**
 * Bag entry · step 2: one series on one screen (spec 03 · REQ-BAG-009..012, ADR-0010).
 *
 * Model (catalog autocomplete or free text, camera shortcut) → head pills (catalog lofts,
 * long press to correct) → one shaft + flex for the whole series → one validation.
 */
import React, { useMemo, useState } from "react";
import {
  Alert,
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
import * as Haptics from "expo-haptics";
import { useKinetra } from "../state/kinetra-store.tsx";
import { ClubScanCamera, type ScanTarget } from "../components/club-scan-camera.tsx";
import { CLUB_FAMILIES, type ClubFamilySpec } from "../domain/club-catalog-data.ts";
import { CATALOG_BRANDS, type ShaftFlex, type ShaftMaterial } from "../domain/club-catalog.ts";
import { CONFIRM_THRESHOLD, type ClubScanResult } from "../domain/club-scan.ts";
import {
  buildSeriesClubs,
  defaultSelection,
  headKey,
  isSingleHead,
  lengthReference,
  planSeriesInsert,
  searchSeriesModels,
  searchShafts,
  SERIES_LABELS,
  seriesHeads,
  shaftHints,
  wedgeLoftsCovered,
  type SeriesHead,
  type SeriesKind,
  type SeriesModel,
} from "../domain/bag-series.ts";
import { SensorStatusIcon } from "../components/sensor-status.tsx";

const FLEXES: ShaftFlex[] = ["L", "A", "R", "S", "X"];
const FLEX_HELP: Array<[ShaftFlex, string]> = [
  ["L", "Ladies · swing très lent"],
  ["A", "Senior · swing lent"],
  ["R", "Regular · driver < 95 mph"],
  ["S", "Stiff · driver 95–105 mph"],
  ["X", "Extra stiff · driver > 105 mph"],
];

function asKind(v: unknown): SeriesKind {
  return v === "wedge" || v === "driver" || v === "wood" || v === "putter" ? v : "iron";
}

/** Free text « titleist 620 mb » → brand Titleist + model « 620 MB » when the first word is a known brand. */
function freeModel(text: string): SeriesModel {
  const t = text.trim();
  const [first, ...rest] = t.split(/\s+/);
  const brand = CATALOG_BRANDS.find((b) => b.toLowerCase() === first?.toLowerCase());
  return brand ? { brand, model: rest.join(" ") || t } : { brand: "", model: t };
}

function fromFamily(f: ClubFamilySpec): SeriesModel {
  return { brand: f.brand, model: f.model, year: f.year, family: f };
}

function ctaLabel(kind: SeriesKind, n: number): string {
  if (kind === "driver") return "Ajouter le driver";
  if (kind === "putter") return "Ajouter le putter";
  const noun = kind === "iron" ? "fer" : kind === "wedge" ? "wedge" : "club";
  return `Ajouter ${n} ${noun}${n > 1 ? "s" : ""} au sac`;
}

export default function BagSeriesScreen() {
  const kind = asKind(useLocalSearchParams<{ kind?: string }>().kind);
  const { resolvedTheme, bagClubs, applyBagChanges } = useKinetra();
  const { palette, isDark } = resolvedTheme;

  const [query, setQuery] = useState("");
  const [model, setModel] = useState<SeriesModel | null>(null);
  const [modelRead, setModelRead] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loftOverrides, setLoftOverrides] = useState<Record<string, number>>({});
  const [shaftQuery, setShaftQuery] = useState("");
  const [shaftModel, setShaftModel] = useState<string | null>(null);
  const [shaftMaterial, setShaftMaterial] = useState<ShaftMaterial | null>(null);
  const [shaftRead, setShaftRead] = useState(false);
  const [flex, setFlex] = useState<ShaftFlex | null>(null);
  const [flexRead, setFlexRead] = useState(false);
  const [flexToConfirm, setFlexToConfirm] = useState(false);
  const [scan, setScan] = useState<ScanTarget | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [loftEdit, setLoftEdit] = useState<{ key: string; text: string } | null>(null);
  const [lengthOffset, setLengthOffset] = useState(0);

  const ironsInBag = bagClubs.filter((c) => c.inBag && (c.category === "iron" || c.code === "PW"));
  const ironShaft = ironsInBag[0];
  const [sameAsIrons, setSameAsIrons] = useState(kind === "wedge" && !!ironShaft);

  const heads = useMemo(() => (model ? seriesHeads(kind, model) : []), [kind, model]);
  const covered = kind === "wedge" ? wedgeLoftsCovered(bagClubs) : [];
  const isCovered = (h: SeriesHead) => covered.some((l) => Math.abs(l - h.loftDeg) <= 1);
  const suggestions = useMemo(() => (model ? [] : searchSeriesModels(query, kind)), [query, kind, model]);
  const shaftSuggestions = useMemo(
    () => (shaftModel ? [] : searchShafts(shaftQuery, kind)),
    [shaftQuery, kind, shaftModel]
  );
  const count = bagClubs.filter((c) => c.inBag).length;
  const needsShaft = kind !== "putter";
  const useIronShaft = kind === "wedge" && sameAsIrons && !!ironShaft;
  const effShaftModel = useIronShaft ? ironShaft!.shaftModel : shaftModel;
  const effMaterial = useIronShaft ? ironShaft!.shaftMaterial : shaftMaterial;
  const effFlex = useIronShaft ? ironShaft!.shaftFlex : flex;
  const ready =
    !!model && selected.size > 0 && (!needsShaft || (!!effShaftModel && !!effMaterial && !!effFlex));

  const cardBg = isDark ? "rgba(19, 28, 43, 0.92)" : "#FFFFFF";
  const fieldBorder = isDark ? "rgba(255,255,255,0.16)" : "#CBD5E1";
  const muted = palette.textMuted;

  function chooseModel(m: SeriesModel, read = false) {
    setModel(m);
    setModelRead(read);
    setLoftOverrides({});
    const hs = seriesHeads(kind, m);
    setSelected(new Set([...defaultSelection(kind, hs)].filter((k) => !(kind === "wedge" && isCovered(hs.find((h) => headKey(h) === k)!)))));
    Haptics.selectionAsync().catch(() => {});
  }

  function chooseShaft(name: string, material?: ShaftMaterial, read = false, readFlex?: ShaftFlex) {
    const hints = shaftHints(name);
    setShaftModel(name);
    setShaftRead(read);
    setShaftMaterial(material ?? hints.material ?? null);
    const f = readFlex ?? hints.flex;
    if (f) {
      setFlex(f);
      setFlexRead(true);
      setFlexToConfirm(false);
    }
  }

  function toggleHead(h: SeriesHead) {
    const key = headKey(h);
    setSelected((prev) => {
      if (isSingleHead(kind)) return new Set([key]);
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    Haptics.selectionAsync().catch(() => {});
  }

  function onScanRead(r: ClubScanResult) {
    const target = scan;
    setScan(null);
    if (target === "model") {
      const fam = r.familyId ? CLUB_FAMILIES.find((f) => f.id === r.familyId) : undefined;
      const brand = r.fields.brand?.value ?? fam?.brand ?? "";
      const name = r.fields.model?.value ?? fam?.model ?? "";
      const same =
        fam && fam.category === kind
          ? fam
          : searchSeriesModels(`${brand} ${name}`, kind).find((f) => f.brand === brand && f.model === name);
      chooseModel(same ? fromFamily(same) : { brand, model: name }, true);
    } else if (target === "shaft") {
      const sm = r.fields.shaftModel;
      if (!sm) return;
      const fl = r.fields.shaftFlex;
      chooseShaft(sm.value, r.fields.shaftMaterial?.value, true, fl && fl.confidence >= CONFIRM_THRESHOLD ? fl.value : undefined);
    }
  }

  function save() {
    if (!model) return;
    const clubs = buildSeriesClubs({
      kind,
      model,
      heads,
      selected,
      loftOverrides,
      lengthOffsetIn: lengthOffset,
      shaftModel: needsShaft ? effShaftModel ?? "" : "",
      shaftMaterial: needsShaft ? effMaterial ?? "Acier" : "Acier",
      flex: needsShaft ? effFlex ?? "R" : "R",
      flexToConfirm: needsShaft && !useIronShaft && flexToConfirm,
    });
    const plan = planSeriesInsert(bagClubs, clubs);
    const commit = () => {
      applyBagChanges(plan.updates, plan.adds);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (router.canDismiss()) router.dismissTo("/bag");
      else router.replace("/bag");
    };
    if (plan.overflow > 0) {
      Alert.alert(
        "Sac limité à 14 clubs",
        `${plan.overflow} club${plan.overflow > 1 ? "s" : ""} ne peu${plan.overflow > 1 ? "vent" : "t"} pas être ajouté${plan.overflow > 1 ? "s" : ""}. Retirez des clubs du sac ou décochez-en ici.`,
        [{ text: "Revenir", style: "cancel" }, ...(plan.adds.length + plan.updates.length > 0 ? [{ text: "Ajouter les autres", onPress: commit }] : [])]
      );
      return;
    }
    commit();
  }

  const lengthRef = model ? lengthReference(kind, model, heads, selected) : null;
  const fmtIn = (v: number) => `${v.toFixed(2).replace(/0$/, "").replace(".", ",")}″`;
  const stepLength = (d: number) => {
    setLengthOffset((o) => Math.max(-2, Math.min(2, Math.round((o + d) * 4) / 4)));
    Haptics.selectionAsync().catch(() => {});
  };
  const typicalShown = heads.some((h) => selected.has(headKey(h)) && h.loftSource === "typical" && loftOverrides[headKey(h)] === undefined);
  const stock = model?.family?.stockShaft;

  return (
    <View style={[styles.root, { backgroundColor: palette.appBg }]}>
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        <View style={[styles.header, { backgroundColor: palette.headerBg, borderBottomColor: palette.hairline }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Retour" hitSlop={10} onPress={() => router.back()} style={styles.iconBtn}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={palette.textPrimary} />
          </Pressable>
          <Text style={[styles.title, { color: palette.textPrimary }]}>{SERIES_LABELS[kind]}</Text>
          <SensorStatusIcon />
          <View style={[styles.count, { backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "#E2E8F0" }]}>
            <Text style={[styles.countText, { color: palette.textSecondary }]}>{count}/14</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* ── Modèle ── */}
          <View style={styles.labelRow}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>MARQUE ET MODÈLE</Text>
            {model && modelRead ? <ReadTag text="lu par la caméra" palette={palette} /> : null}
          </View>
          {model ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Changer de modèle"
              onPress={() => {
                setModel(null);
                setSelected(new Set());
                setQuery(model.family ? "" : [model.brand, model.model].filter(Boolean).join(" "));
              }}
              style={[styles.chosen, { backgroundColor: cardBg, borderColor: fieldBorder }]}
            >
              <MaterialCommunityIcons name="check-circle" size={22} color={palette.cobaltPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.chosenTitle, { color: palette.textPrimary }]}>
                  {[model.brand, model.model].filter(Boolean).join(" ")}
                </Text>
                <Text style={[styles.chosenSub, { color: palette.textSecondary }]}>
                  {model.family ? `${SERIES_LABELS[kind]} · ${model.year}` : "Hors catalogue · lofts typiques à vérifier"}
                </Text>
              </View>
              <MaterialCommunityIcons name="pencil-outline" size={20} color={muted} />
            </Pressable>
          ) : (
            <>
              <View style={styles.fieldRow}>
                <View style={[styles.input, { backgroundColor: cardBg, borderColor: query ? palette.cobaltPrimary : fieldBorder }]}>
                  <MaterialCommunityIcons name="magnify" size={22} color={palette.textSecondary} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder={kind === "iron" ? "Ex. mizuno pro 245" : kind === "wedge" ? "Ex. vokey sm10" : "Marque et modèle"}
                    placeholderTextColor={muted}
                    autoCorrect={false}
                    autoCapitalize="none"
                    style={[styles.inputText, { color: palette.textPrimary }]}
                  />
                </View>
                <ScanButton onPress={() => setScan("model")} palette={palette} />
              </View>
              {query.trim().length > 0 ? (
                <View style={[styles.sugg, { backgroundColor: cardBg, borderColor: palette.hairline }]}>
                  {suggestions.map((f) => (
                    <Pressable
                      key={f.id}
                      onPress={() => chooseModel(fromFamily(f))}
                      style={({ pressed }) => [styles.suggRow, { borderBottomColor: palette.hairline, opacity: pressed ? 0.6 : 1 }]}
                    >
                      <MaterialCommunityIcons name="golf" size={18} color={palette.cobaltPrimary} />
                      <Text style={[styles.suggText, { color: palette.textPrimary }]}>
                        {f.brand} {f.model}
                      </Text>
                      <Text style={[styles.suggYear, { color: muted }]}>{f.year}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => chooseModel(freeModel(query))}
                    style={({ pressed }) => [styles.suggRow, { borderBottomWidth: 0, opacity: pressed ? 0.6 : 1 }]}
                  >
                    <MaterialCommunityIcons name="pencil-outline" size={18} color={muted} />
                    <Text style={[styles.suggFree, { color: palette.textSecondary }]}>
                      Utiliser « {query.trim()} » (hors catalogue)
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={[styles.hintText, { color: palette.textSecondary, marginTop: 8 }]}>
                  Tapez la marque ou le modèle, ou visez le dos de la tête avec la caméra.
                </Text>
              )}
            </>
          )}

          {/* ── Têtes ── */}
          {model ? (
            <>
              <Text style={[styles.label, { color: palette.textSecondary }]}>
                {kind === "iron" ? "FERS DANS LE SAC" : kind === "wedge" ? "LOFTS DANS LE SAC" : kind === "driver" ? "LOFT" : kind === "wood" ? "TÊTES DANS LE SAC" : "PUTTER"}
              </Text>
              <View style={styles.pills}>
                {heads.map((h) => {
                  const key = headKey(h);
                  const on = selected.has(key);
                  const dis = kind === "wedge" && isCovered(h);
                  const loft = loftOverrides[key] ?? h.loftDeg;
                  const showLoft = kind === "iron" || kind === "wood";
                  return (
                    <Pressable
                      key={key}
                      disabled={dis}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on, disabled: dis }}
                      accessibilityLabel={`${h.name} ${loft}°`}
                      onPress={() => toggleHead(h)}
                      onLongPress={() => setLoftEdit({ key, text: String(loft) })}
                      style={[
                        styles.pill,
                        showLoft ? styles.pillTall : null,
                        {
                          backgroundColor: on ? palette.cobaltPrimary : dis ? (isDark ? "#111827" : "#F1F5F9") : cardBg,
                          borderColor: on ? palette.cobaltPrimary : fieldBorder,
                          borderStyle: dis ? "dashed" : "solid",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pillMain,
                          { color: on ? "#FFFFFF" : dis ? muted : palette.textPrimary, textDecorationLine: dis ? "line-through" : "none" },
                        ]}
                      >
                        {showLoft ? h.pill : kind === "putter" ? "PT" : `${loft}°`}
                      </Text>
                      {showLoft ? (
                        <Text style={[styles.pillSub, { color: on ? "rgba(255,255,255,0.85)" : palette.textSecondary }]}>
                          {h.loftSource === "typical" && loftOverrides[key] === undefined ? "≈" : ""}
                          {loft}°
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
              {kind === "iron" ? (
                <Hint icon="gesture-tap" text="P = pitching · G = gap wedge · appui long pour corriger un loft" palette={palette} />
              ) : null}
              {covered.length > 0 && kind === "wedge" ? (
                <Hint icon="check-circle-outline" text={`${covered.map((l) => `${l}°`).join(", ")} : déjà dans votre série de fers`} palette={palette} />
              ) : null}
              {typicalShown ? (
                <Hint icon="approximately-equal" text="≈ loft typique (hors catalogue) : appui long pour mettre le vôtre" palette={palette} warn />
              ) : null}
            </>
          ) : null}

          {/* ── Shaft ── */}
          {model && needsShaft ? (
            <>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  SHAFT{kind === "iron" || kind === "wood" ? " · TOUTE LA SÉRIE" : ""}
                </Text>
                {shaftModel && shaftRead && !useIronShaft ? <ReadTag text="lu" palette={palette} /> : null}
              </View>
              {kind === "wedge" && ironShaft ? (
                <View style={[styles.seg, { marginBottom: 8 }]}>
                  {[true, false].map((v) => (
                    <Pressable
                      key={String(v)}
                      onPress={() => setSameAsIrons(v)}
                      style={[
                        styles.segItem,
                        {
                          backgroundColor: sameAsIrons === v ? palette.cobaltPrimary : cardBg,
                          borderColor: sameAsIrons === v ? palette.cobaltPrimary : fieldBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.segText, { color: sameAsIrons === v ? "#FFFFFF" : palette.textPrimary, fontSize: 14 }]}>
                        {v ? "Comme mes fers" : "Autre shaft"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {useIronShaft ? (
                <Hint icon="check" text={`${ironShaft!.shaftModel || ironShaft!.shaftMaterial} · ${ironShaft!.shaftFlex}`} palette={palette} />
              ) : shaftModel ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Changer de shaft"
                  onPress={() => {
                    setShaftQuery(shaftModel);
                    setShaftModel(null);
                    setShaftRead(false);
                  }}
                  style={[styles.chosen, { backgroundColor: cardBg, borderColor: fieldBorder }]}
                >
                  <MaterialCommunityIcons name="check-circle" size={22} color={palette.cobaltPrimary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.chosenTitle, { color: palette.textPrimary }]}>{shaftModel}</Text>
                    <Text style={[styles.chosenSub, { color: palette.textSecondary }]}>{shaftMaterial ?? "Matière à choisir"}</Text>
                  </View>
                  <MaterialCommunityIcons name="pencil-outline" size={20} color={muted} />
                </Pressable>
              ) : (
                <>
                  <View style={styles.fieldRow}>
                    <View style={[styles.input, { backgroundColor: cardBg, borderColor: shaftQuery ? palette.cobaltPrimary : fieldBorder }]}>
                      <TextInput
                        value={shaftQuery}
                        onChangeText={setShaftQuery}
                        placeholder="Modèle du shaft…"
                        placeholderTextColor={muted}
                        autoCorrect={false}
                        autoCapitalize="none"
                        style={[styles.inputText, { color: palette.textPrimary }]}
                      />
                    </View>
                    <ScanButton onPress={() => setScan("shaft")} palette={palette} />
                  </View>
                  {shaftQuery.trim().length > 0 ? (
                    <View style={[styles.sugg, { backgroundColor: cardBg, borderColor: palette.hairline }]}>
                      {shaftSuggestions.map((o) => (
                        <Pressable
                          key={o.model}
                          onPress={() => chooseShaft(o.model, o.material)}
                          style={({ pressed }) => [styles.suggRow, { borderBottomColor: palette.hairline, opacity: pressed ? 0.6 : 1 }]}
                        >
                          <Text style={[styles.suggText, { color: palette.textPrimary }]}>{o.model}</Text>
                          <Text style={[styles.suggYear, { color: muted }]}>{o.material}</Text>
                        </Pressable>
                      ))}
                      <Pressable
                        onPress={() => chooseShaft(shaftQuery.trim())}
                        style={({ pressed }) => [styles.suggRow, { borderBottomWidth: 0, opacity: pressed ? 0.6 : 1 }]}
                      >
                        <MaterialCommunityIcons name="pencil-outline" size={18} color={muted} />
                        <Text style={[styles.suggFree, { color: palette.textSecondary }]}>Utiliser « {shaftQuery.trim()} »</Text>
                      </Pressable>
                    </View>
                  ) : stock ? (
                    <Pressable onPress={() => chooseShaft(stock.model, stock.material)}>
                      <Hint icon="information-outline" text={`De série : ${stock.model} · toucher pour l’utiliser`} palette={palette} />
                    </Pressable>
                  ) : null}
                </>
              )}

              {!useIronShaft && shaftModel && !shaftHints(shaftModel).material && !SHAFT_KNOWN(shaftModel) ? (
                <View style={[styles.seg, { marginTop: 10 }]}>
                  {(["Acier", "Graphite"] as ShaftMaterial[]).map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => setShaftMaterial(m)}
                      style={[
                        styles.segItem,
                        { backgroundColor: shaftMaterial === m ? palette.cobaltPrimary : cardBg, borderColor: shaftMaterial === m ? palette.cobaltPrimary : fieldBorder },
                      ]}
                    >
                      <Text style={[styles.segText, { color: shaftMaterial === m ? "#FFFFFF" : palette.textPrimary }]}>{m}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {!useIronShaft ? (
                <>
                  <View style={styles.labelRow}>
                    <Text style={[styles.label, { color: palette.textSecondary }]}>FLEX</Text>
                    {flex && flexRead ? <ReadTag text={shaftRead ? "lu sur l’étiquette" : "d’après le nom"} palette={palette} /> : null}
                    {flex && flexToConfirm ? <ReadTag text="à confirmer" palette={palette} warn /> : null}
                  </View>
                  <View style={styles.seg}>
                    {FLEXES.map((f) => (
                      <Pressable
                        key={f}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: flex === f }}
                        onPress={() => {
                          setFlex(f);
                          setFlexRead(false);
                          setFlexToConfirm(false);
                        }}
                        style={[
                          styles.segItem,
                          { backgroundColor: flex === f ? palette.cobaltPrimary : cardBg, borderColor: flex === f ? palette.cobaltPrimary : fieldBorder },
                        ]}
                      >
                        <Text style={[styles.segText, { color: flex === f ? "#FFFFFF" : palette.textPrimary }]}>{f}</Text>
                      </Pressable>
                    ))}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setHelpOpen(true)}
                      style={[styles.segItem, styles.helpItem, { borderColor: palette.cobaltPrimary, backgroundColor: "transparent" }]}
                    >
                      <MaterialCommunityIcons name="help-circle-outline" size={16} color={palette.cobaltPrimary} />
                      <Text style={[styles.helpText, { color: palette.cobaltPrimary }]}>aide</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </>
          ) : null}

          {/* ── Longueur (standard par défaut, REQ-BAG-009) ── */}
          {model && lengthRef ? (
            <>
              <Text style={[styles.label, { color: palette.textSecondary }]}>
                LONGUEUR{isSingleHead(kind) ? "" : " · TOUTE LA SÉRIE"}
              </Text>
              <View style={[styles.lengthRow, { backgroundColor: cardBg, borderColor: fieldBorder }]}>
                <Pressable accessibilityRole="button" accessibilityLabel="Raccourcir d’un quart de pouce" onPress={() => stepLength(-0.25)} style={[styles.stepBtn, { borderColor: fieldBorder }]}>
                  <MaterialCommunityIcons name="minus" size={22} color={palette.textPrimary} />
                </Pressable>
                <View style={{ flex: 1, alignItems: "center" }}>
                  <Text style={[styles.lengthVal, { color: palette.textPrimary }]}>
                    {isSingleHead(kind) ? "" : `${lengthRef.head.name} · `}
                    {fmtIn(lengthRef.standardIn + lengthOffset)}
                  </Text>
                  <Text style={[styles.lengthSub, { color: lengthOffset === 0 ? palette.textSecondary : palette.cobaltPrimary }]}>
                    {lengthOffset === 0
                      ? "standard"
                      : `${lengthOffset > 0 ? "+" : "−"}${fmtIn(Math.abs(lengthOffset))} par rapport au standard`}
                  </Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Allonger d’un quart de pouce" onPress={() => stepLength(0.25)} style={[styles.stepBtn, { borderColor: fieldBorder }]}>
                  <MaterialCommunityIcons name="plus" size={22} color={palette.textPrimary} />
                </Pressable>
              </View>
              <Hint
                icon="ruler"
                text={
                  isSingleHead(kind)
                    ? "Valeur standard par défaut. Si votre club a été coupé ou rallongé, ajustez-la : c’est la donnée qui compte le plus pour le capteur."
                    : "Valeur standard par défaut ; le décalage s’applique à toute la série. C’est la donnée qui compte le plus pour le capteur."
                }
                palette={palette}
              />
            </>
          ) : null}
          <View style={{ height: 110 }} />
        </ScrollView>

        <View style={[styles.footer, { backgroundColor: palette.appBg }]}>
          <Pressable
            accessibilityRole="button"
            disabled={!ready}
            onPress={save}
            style={({ pressed }) => [
              styles.cta,
              { backgroundColor: ready ? palette.cobaltPrimary : isDark ? "#1F2937" : "#CBD5E1", opacity: pressed ? 0.85 : 1 },
            ]}
          >
            {ready ? <MaterialCommunityIcons name="check" size={22} color="#FFFFFF" /> : null}
            <Text style={styles.ctaText}>{ctaLabel(kind, selected.size)}</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* Camera shortcut (REQ-BAG-011) */}
      <Modal visible={scan !== null} transparent animationType="slide" onRequestClose={() => setScan(null)}>
        <View style={styles.scrim}>
          <SafeAreaView edges={["bottom"]} style={[styles.sheet, { backgroundColor: cardBg }]}>
            <View style={[styles.grab, { backgroundColor: palette.hairline }]} />
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>
                {scan === "shaft" ? "Visez l’étiquette du shaft" : "Visez le dos de la tête"}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={10} onPress={() => setScan(null)}>
                <MaterialCommunityIcons name="close" size={24} color={palette.textSecondary} />
              </Pressable>
            </View>
            {scan ? (
              <ClubScanCamera
                target={scan}
                categoryHint={kind === "wood" ? "wood" : kind}
                palette={palette}
                onConfident={onScanRead}
                onManualFallback={() => setScan(null)}
              />
            ) : null}
          </SafeAreaView>
        </View>
      </Modal>

      {/* Flex help (REQ-BAG-012) */}
      <Modal visible={helpOpen} transparent animationType="slide" onRequestClose={() => setHelpOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setHelpOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: cardBg }]} onPress={() => {}}>
            <View style={[styles.grab, { backgroundColor: palette.hairline }]} />
            <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>Le flex, c’est la rigidité du shaft</Text>
            <Text style={[styles.hintText, { color: palette.textSecondary, marginTop: 6 }]}>
              La lettre est imprimée sur l’étiquette du shaft ou sur la bague sous le grip.
            </Text>
            <View style={{ marginTop: 14, gap: 10 }}>
              {FLEX_HELP.map(([f, t]) => (
                <Pressable
                  key={f}
                  onPress={() => {
                    setFlex(f);
                    setFlexRead(false);
                    setFlexToConfirm(false);
                    setHelpOpen(false);
                  }}
                  style={styles.helpRow}
                >
                  <Text style={[styles.helpLetter, { color: palette.cobaltPrimary }]}>{f}</Text>
                  <Text style={[styles.helpLine, { color: palette.textPrimary }]}>{t}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setFlex("R");
                setFlexRead(false);
                setFlexToConfirm(true);
                setHelpOpen(false);
              }}
              style={[styles.ctaSecondary, { borderColor: palette.cobaltPrimary }]}
            >
              <Text style={[styles.ctaSecondaryText, { color: palette.cobaltPrimary }]}>Je ne sais pas · mettre R (à confirmer)</Text>
            </Pressable>
            <Text style={[styles.hintText, { color: palette.textSecondary, textAlign: "center", marginTop: 10, marginBottom: 18 }]}>
              Une lettre d’écart change peu les estimations.
            </Text>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Loft correction (long press on a pill) */}
      <Modal visible={loftEdit !== null} transparent animationType="fade" onRequestClose={() => setLoftEdit(null)}>
        <View style={[styles.scrim, { justifyContent: "center", padding: 32 }]}>
          <View style={[styles.dialog, { backgroundColor: cardBg }]}>
            <Text style={[styles.sheetTitle, { color: palette.textPrimary }]}>Corriger le loft</Text>
            <TextInput
              value={loftEdit?.text ?? ""}
              onChangeText={(t) => setLoftEdit((e) => (e ? { ...e, text: t } : e))}
              keyboardType="decimal-pad"
              autoFocus
              style={[styles.input, styles.dialogInput, { color: palette.textPrimary, borderColor: palette.cobaltPrimary, backgroundColor: cardBg }]}
            />
            <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
              <Pressable onPress={() => setLoftEdit(null)} style={[styles.dialogBtn, { borderColor: fieldBorder }]}>
                <Text style={[styles.segText, { color: palette.textPrimary }]}>Annuler</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const v = Number((loftEdit?.text ?? "").replace(",", "."));
                  if (loftEdit && Number.isFinite(v) && v >= 1 && v <= 70) {
                    setLoftOverrides((o) => ({ ...o, [loftEdit.key]: v }));
                  }
                  setLoftEdit(null);
                }}
                style={[styles.dialogBtn, { backgroundColor: palette.cobaltPrimary, borderColor: palette.cobaltPrimary }]}
              >
                <Text style={[styles.segText, { color: "#FFFFFF" }]}>OK</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SHAFT_KNOWN(name: string): boolean {
  return searchShafts(name, "iron", 50).some((o) => o.model.toLowerCase() === name.toLowerCase());
}

type Palette = ReturnType<typeof useKinetra>["resolvedTheme"]["palette"];

function ScanButton({ onPress, palette }: { onPress: () => void; palette: Palette }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Lire avec la caméra"
      onPress={onPress}
      style={({ pressed }) => [styles.scanBtn, { backgroundColor: palette.cobaltPrimary, opacity: pressed ? 0.8 : 1 }]}
    >
      <MaterialCommunityIcons name="camera-outline" size={24} color="#FFFFFF" />
    </Pressable>
  );
}

function ReadTag({ text, palette, warn }: { text: string; palette: Palette; warn?: boolean }) {
  return (
    <View style={[styles.readTag, { backgroundColor: warn ? "rgba(249,115,22,0.14)" : "rgba(37,99,235,0.14)" }]}>
      {warn ? null : <MaterialCommunityIcons name="camera-outline" size={12} color={palette.cobaltPrimary} />}
      <Text style={[styles.readTagText, { color: warn ? "#C2410C" : palette.cobaltPrimary }]}>{text}</Text>
    </View>
  );
}

function Hint({ icon, text, palette, warn }: { icon: string; text: string; palette: Palette; warn?: boolean }) {
  return (
    <View style={styles.hintRow}>
      <MaterialCommunityIcons
        name={icon as React.ComponentProps<typeof MaterialCommunityIcons>["name"]}
        size={16}
        color={warn ? "#C2410C" : palette.textSecondary}
      />
      <Text style={[styles.hintText, { color: warn ? "#C2410C" : palette.textSecondary }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { height: 58, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 4, borderBottomWidth: 1 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  count: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, marginRight: 8 },
  countText: { fontSize: 13, fontWeight: "700" },
  body: { paddingHorizontal: 18, paddingTop: 8 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { fontSize: 12, fontWeight: "700", letterSpacing: 0.9, marginTop: 18, marginBottom: 8 },
  fieldRow: { flexDirection: "row", gap: 8 },
  input: { flex: 1, minHeight: 52, borderWidth: 1.5, borderRadius: 14, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 10 },
  inputText: { flex: 1, fontSize: 16, paddingVertical: 10 },
  scanBtn: { width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  sugg: { marginTop: 8, borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  suggRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1 },
  suggText: { flex: 1, fontSize: 15.5, fontWeight: "600" },
  suggYear: { fontSize: 13 },
  suggFree: { flex: 1, fontSize: 14 },
  chosen: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  chosenTitle: { fontSize: 16.5, fontWeight: "700" },
  chosenSub: { fontSize: 12.5, marginTop: 2 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  pill: { minWidth: 40, height: 46, paddingHorizontal: 6, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  pillTall: { width: 40, height: 60, paddingHorizontal: 0 },
  pillMain: { fontSize: 17, fontWeight: "800" },
  pillSub: { fontSize: 10.5, marginTop: 2 },
  hintRow: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 8 },
  hintText: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  seg: { flexDirection: "row", gap: 7 },
  segItem: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  segText: { fontSize: 16, fontWeight: "700" },
  helpItem: { flex: 1.1, flexDirection: "row", gap: 3, borderStyle: "dashed" },
  helpText: { fontSize: 14, fontWeight: "700" },
  readTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, marginTop: 10 },
  readTagText: { fontSize: 11.5, fontWeight: "700" },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 18 },
  cta: { height: 56, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  ctaText: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  ctaSecondary: { marginTop: 20, height: 52, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  ctaSecondaryText: { fontSize: 15, fontWeight: "700" },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2,6,23,0.55)" },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  sheetHead: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  sheetTitle: { flex: 1, fontSize: 18, fontWeight: "800" },
  helpRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 4 },
  helpLetter: { width: 24, fontSize: 18, fontWeight: "800" },
  helpLine: { fontSize: 15 },
  lengthRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderRadius: 14, padding: 8 },
  stepBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  lengthVal: { fontSize: 18, fontWeight: "800" },
  lengthSub: { fontSize: 12.5, marginTop: 2 },
  dialog: { borderRadius: 20, padding: 18 },
  dialogInput: { marginTop: 12, flex: 0, fontSize: 20, fontWeight: "700" },
  dialogBtn: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});

/**
 * « Séance de référence » (REQ-SIM-006, ADR-0009): import reference launch monitor shots (CSV
 * export, screen photo + on-device OCR, manual entry), pair them with the session's Kinetra swings
 * (timestamp + order), let the golfer confirm / fix the pairing, then attach them to the capture
 * bundles and mark those for upload. Visual only, all values confirmed by the golfer.
 */
import React, { useMemo, useState } from "react";
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { draftSwingTimeMs, isRealStrike, useTestCapture, type CaptureDraft } from "../state/test-capture-store.tsx";
import { ActionButton, KinetraCard, SegmentedBar } from "../components/kinetra-ui.tsx";
import {
  KEY_PARAMS,
  buildManualShot,
  getParam,
  pairShots,
  parseLaunchMonitorCsv,
  parseLocaleNumber,
  parseScreenOcr,
  type CanonicalParam,
  type ParsedRefShot,
} from "../domain/reference-import.ts";
import type { ReferenceValue } from "../domain/capture-bundle.ts";
import { recognizeImageAsync } from "../../modules/kinetra-live-text/index.ts";

type Draft = { param: CanonicalParam; label: string; text: string; unit: string; confidence: number | null; edited: boolean };

const MANUAL_PARAMS: CanonicalParam[] = ["club_speed", "ball_speed", "smash_factor", "launch_angle", "spin_rate", "carry", "total", "side", "attack_angle", "club_path", "face_angle", "dynamic_loft"];

function hhmmss(ms: number | null) {
  if (ms == null) return "—";
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function summary(values: Record<string, ReferenceValue>) {
  const pick = (p: CanonicalParam) => {
    const v = getParam({ values }, p);
    return v && typeof v.value === "number" ? `${v.value}${v.unit ? ` ${v.unit}` : ""}` : null;
  };
  return [pick("club_speed") && `club ${pick("club_speed")}`, pick("ball_speed") && `balle ${pick("ball_speed")}`, pick("carry") && `carry ${pick("carry")}`].filter(Boolean).join(" · ") || `${Object.keys(values).length} valeurs`;
}

export default function ReferenceSessionScreen() {
  const { resolvedTheme } = useKinetra();
  const { palette } = resolvedTheme;
  const tc = useTestCapture();
  const txt = { color: palette.textPrimary };
  const sub = { color: palette.textSecondary };
  const input = [styles.input, { backgroundColor: palette.panelElevated, borderColor: palette.hairline, color: palette.textPrimary }];

  const [busy, setBusy] = useState<string | null>(null);
  const [editor, setEditor] = useState<null | { method: "screen_photo_ocr" | "manual_entry"; photoUri: string | null; rows: Draft[]; takenAt: number | null }>(null);
  const [overrides, setOverrides] = useState<Record<string, string | null>>({});
  const [picker, setPicker] = useState<string | null>(null);
  const [speedUnit, setSpeedUnit] = useState<"mph" | "km/h">("mph");
  const [distUnit, setDistUnit] = useState<"m" | "yd">("m");

  const imports = tc.referenceImports.filter((i) => i.sessionId === tc.session.sessionId);
  const refs = useMemo(
    () =>
      imports.flatMap((imp) =>
        imp.shots.map((shot, i) => ({
          key: `${imp.id}:${shot.key}`,
          importId: imp.id,
          method: imp.method,
          ordinal: i,
          shot,
          timeMs: imp.method === "csv_export" && shot.shotTime ? Date.parse(shot.shotTime) : null,
        }))
      ),
    [imports]
  );
  const swings = useMemo(() => tc.sessionDrafts.filter(isRealStrike), [tc.sessionDrafts]);
  const pairing = useMemo(
    () => pairShots(refs.map((r) => ({ key: r.key, timeMs: r.timeMs })), swings.map((s) => ({ key: s.captureId, timeMs: draftSwingTimeMs(s) }))),
    [refs, swings]
  );

  // Effective assignment ref → swing after the golfer's fixes (a swing is used at most once).
  const assignment = useMemo(() => {
    const map = new Map<string, { swing: string | null; manual: boolean; residualMs: number | null }>();
    for (const r of refs) map.set(r.key, { swing: null, manual: false, residualMs: null });
    for (const p of pairing.pairs) map.set(p.refKey, { swing: p.swingKey, manual: false, residualMs: p.residualMs });
    for (const [refKey, swing] of Object.entries(overrides)) {
      if (!map.has(refKey)) continue;
      if (swing) for (const [k, v] of map) if (v.swing === swing && k !== refKey) map.set(k, { swing: null, manual: true, residualMs: null });
      map.set(refKey, { swing, manual: true, residualMs: null });
    }
    return map;
  }, [refs, pairing, overrides]);
  const usedSwings = new Set([...assignment.values()].map((a) => a.swing).filter(Boolean) as string[]);
  const extra = swings.filter((s) => !usedSwings.has(s.captureId));
  const orphans = refs.filter((r) => !assignment.get(r.key)?.swing);
  const swingLabel = (d: CaptureDraft | undefined) =>
    d ? `Swing ${d.swingIndex + 1} · ${hhmmss(draftSwingTimeMs(d))} · ${d.imu && d.video ? "capteur + vidéo" : d.imu ? "capteur" : "vidéo"}` : "—";

  async function importCsv() {
    try {
      const picked = await File.pickFileAsync({ mimeTypes: ["text/*", "text/csv", "text/comma-separated-values", "text/tab-separated-values", "application/vnd.ms-excel", "application/octet-stream"] });
      if (picked.canceled) return;
      setBusy("Lecture du CSV…");
      const file = picked.result;
      const text = await file.text();
      const parsed = parseLaunchMonitorCsv(text);
      if (parsed.shots.length === 0) {
        Alert.alert("CSV non reconnu", parsed.warnings.join("\n") || "Aucun coup trouvé.");
        return;
      }
      if (parsed.normalized !== null) tc.setReferenceNormalized(parsed.normalized);
      const ext = /\.tsv$/i.test(file.uri) ? ".tsv" : ".csv";
      await tc.addReferenceImport({ method: "csv_export", sourceUri: file.uri, sourceExt: ext, shots: parsed.shots, warnings: parsed.warnings });
    } catch (e) {
      Alert.alert("Import impossible", String(e));
    } finally {
      setBusy(null);
    }
  }

  function emptyRows(): Draft[] {
    return MANUAL_PARAMS.map((p) => {
      const k = KEY_PARAMS.find((x) => x.param === p)!;
      const unit = k.units.includes(speedUnit) ? speedUnit : k.units.includes(distUnit) ? distUnit : k.unit;
      return { param: p, label: k.label, text: "", unit, confidence: null, edited: false };
    });
  }

  async function photoOcr() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return;
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (shot.canceled || !shot.assets?.[0]) return;
    const uri = shot.assets[0].uri;
    const takenAt = Date.now();
    const rows = emptyRows();
    if (!recognizeImageAsync) {
      Alert.alert("OCR indisponible", "Lecture embarquée absente de ce build : saisissez les valeurs, la photo est conservée.");
      setEditor({ method: "manual_entry", photoUri: uri, rows, takenAt });
      return;
    }
    setBusy("Lecture de l’écran (OCR embarqué)…");
    try {
      const res = await recognizeImageAsync(uri);
      const readings = parseScreenOcr(res.lines);
      for (const r of readings) {
        const i = rows.findIndex((x) => x.param === r.param);
        const row: Draft = { param: r.param, label: r.label, text: String(r.value), unit: r.unit, confidence: r.confidence, edited: false };
        if (i >= 0) rows[i] = row;
        else rows.push(row);
      }
      setEditor({ method: "screen_photo_ocr", photoUri: uri, rows, takenAt });
    } catch (e) {
      Alert.alert("OCR impossible", `${String(e)}\nSaisissez les valeurs à la main.`);
      setEditor({ method: "manual_entry", photoUri: uri, rows, takenAt });
    } finally {
      setBusy(null);
    }
  }

  async function saveEditor() {
    if (!editor) return;
    const nextNumber = imports.reduce((n, i) => n + i.shots.length, 0) + 1;
    const { shot, errors } = buildManualShot(
      editor.rows.map((r) => ({ param: r.param, text: r.text, unit: r.unit })),
      { key: `shot-${Date.now()}`, shotNumber: nextNumber, shotTime: editor.takenAt ? new Date(editor.takenAt).toISOString() : null }
    );
    if (errors.length > 0) {
      Alert.alert("Valeurs à corriger", errors.join("\n"));
      return;
    }
    if (Object.keys(shot.values).length === 0) {
      Alert.alert("Aucune valeur", "Renseignez au moins une valeur.");
      return;
    }
    // Keep the label read on screen and the OCR confidence (null once corrected by the golfer).
    const values: Record<string, ReferenceValue> = {};
    for (const r of editor.rows) {
      const v = shot.values[r.param];
      if (!v) continue;
      values[editor.method === "screen_photo_ocr" ? r.label : r.param] =
        editor.method === "screen_photo_ocr" ? { ...v, ocr_confidence: r.edited ? null : r.confidence } : v;
    }
    const finalShot: ParsedRefShot = { ...shot, values };
    await tc.addReferenceImport({
      method: editor.method,
      sourceUri: editor.photoUri,
      sourceExt: editor.photoUri ? ".jpg" : null,
      shots: [finalShot],
      warnings: [],
    });
    setEditor(null);
  }

  async function confirmPairing() {
    const pairs: Array<{ captureId: string; importId: string; shot: ParsedRefShot; pairing: "auto_confirmed" | "manual" }> = [];
    for (const r of refs) {
      const a = assignment.get(r.key);
      if (!a?.swing) continue;
      pairs.push({ captureId: a.swing, importId: r.importId, shot: r.shot, pairing: a.manual ? "manual" : "auto_confirmed" });
    }
    if (pairs.length === 0) return;
    setBusy("Mise à jour des paquets…");
    try {
      const n = await tc.applyReferencePairs(pairs);
      setOverrides({});
      Alert.alert("Appariement confirmé", `${n} swing(s) complétés avec le coup de référence et marqués pour l’envoi.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: palette.appBg }} contentContainerStyle={styles.body}>
      {!tc.testMode ? (
        <KinetraCard accent="signal">
          <Text style={[styles.note, { color: palette.signalText }]}>
            Envoi au compagnon désactivé (Banc d’essai) : les imports restent sur le téléphone et rien n’est envoyé.
          </Text>
        </KinetraCard>
      ) : null}

      <KinetraCard>
        <Text style={[styles.section, txt]}>Appareil de référence</Text>
        <TextInput value={tc.referenceDevice} onChangeText={tc.setReferenceDevice} placeholder="Trackman 4, Garmin R10…" placeholderTextColor={palette.textMuted} style={input} />
        <Text style={[styles.label, txt]}>Normalisation des valeurs (réglage Trackman)</Text>
        <SegmentedBar
          value={tc.referenceNormalized === null ? "unknown" : tc.referenceNormalized ? "yes" : "no"}
          onChange={(v) => tc.setReferenceNormalized(v === "unknown" ? null : v === "yes")}
          options={[
            { value: "no", label: "Mesure réelle" },
            { value: "yes", label: "Normalisée" },
            { value: "unknown", label: "Inconnue" },
          ]}
        />
        <Text style={[styles.note, sub]}>
          Séance {tc.session.sessionId} · balle {tc.session.ballType === "tour_ball" ? "premium" : tc.session.ballType === "range_ball" ? "practice" : "inconnue"} (réglable dans Banc d’essai).
        </Text>
      </KinetraCard>

      <KinetraCard>
        <Text style={[styles.section, txt]}>Importer les coups</Text>
        <ActionButton title="Fichier CSV exporté" icon="file-delimited-outline" disabled={Boolean(busy)} onPress={() => void importCsv()} />
        <ActionButton title="Photo de l’écran (lecture embarquée)" icon="camera-outline" variant="secondary" disabled={Boolean(busy)} onPress={() => void photoOcr()} />
        <ActionButton title="Saisie manuelle" icon="pencil-outline" variant="secondary" disabled={Boolean(busy)} onPress={() => setEditor({ method: "manual_entry", photoUri: null, rows: emptyRows(), takenAt: null })} />
        <View style={styles.btnRow}>
          <View style={styles.flex}>
            <SegmentedBar value={speedUnit} onChange={setSpeedUnit} options={[{ value: "mph", label: "mph" }, { value: "km/h", label: "km/h" }]} />
          </View>
          <View style={styles.flex}>
            <SegmentedBar value={distUnit} onChange={setDistUnit} options={[{ value: "m", label: "m" }, { value: "yd", label: "yd" }]} />
          </View>
        </View>
        {busy ? <Text style={[styles.note, { color: palette.cobaltPrimary }]}>{busy}</Text> : null}
        {imports.map((imp) => (
          <View key={imp.id} style={[styles.row, { borderColor: palette.hairline }]}>
            <MaterialCommunityIcons
              name={imp.method === "csv_export" ? "file-delimited-outline" : imp.method === "screen_photo_ocr" ? "camera-outline" : "pencil-outline"}
              size={18}
              color={palette.cobaltPrimary}
            />
            <View style={styles.flex}>
              <Text style={[styles.label, txt]}>
                {imp.method === "csv_export" ? "CSV" : imp.method === "screen_photo_ocr" ? "Photo + OCR" : "Saisie"} · {imp.shots.length} coup(s)
              </Text>
              {imp.shots.length === 1 ? <Text style={[styles.note, sub]}>{summary(imp.shots[0].values)}</Text> : null}
              {imp.warnings.length > 0 ? <Text style={[styles.note, { color: palette.signalText }]}>{imp.warnings.length} avertissement(s) : {imp.warnings[0]}</Text> : null}
            </View>
            <Pressable onPress={() => tc.removeReferenceImport(imp.id)} hitSlop={10} accessibilityLabel="Supprimer l'import">
              <MaterialCommunityIcons name="trash-can-outline" size={20} color={palette.textMuted} />
            </Pressable>
          </View>
        ))}
      </KinetraCard>

      <KinetraCard accent={refs.length > 0 ? "cobalt" : undefined}>
        <Text style={[styles.section, txt]}>Appariement</Text>
        <Text style={[styles.note, sub]}>
          {refs.length} coup(s) de référence · {swings.length} frappe(s) Kinetra ·{" "}
          {pairing.method === "time"
            ? `par l’heure (décalage d’horloge estimé ${((pairing.clockOffsetMs ?? 0) / 1000).toFixed(1)} s)`
            : "par l’ordre des coups (heures indisponibles)"}
        </Text>
        {refs.map((r) => {
          const a = assignment.get(r.key)!;
          const d = swings.find((s) => s.captureId === a.swing);
          return (
            <Pressable key={r.key} onPress={() => setPicker(r.key)} style={[styles.pairRow, { borderColor: a.swing ? palette.hairline : palette.signalAccent }]}>
              <View style={styles.flex}>
                <Text style={[styles.label, txt]}>
                  Réf #{r.shot.shotNumber ?? r.ordinal + 1} {r.shot.shotTime ? `· ${hhmmss(Date.parse(r.shot.shotTime))}` : ""}
                </Text>
                <Text style={[styles.note, sub]}>{summary(r.shot.values)}</Text>
              </View>
              <MaterialCommunityIcons name="arrow-right" size={18} color={palette.textMuted} />
              <View style={styles.flex}>
                <Text style={[styles.label, { color: a.swing ? palette.textPrimary : palette.signalText }]}>{a.swing ? swingLabel(d) : "Orphelin"}</Text>
                <Text style={[styles.note, sub]}>
                  {a.manual ? "corrigé à la main" : a.residualMs != null ? `écart ${(a.residualMs / 1000).toFixed(1)} s` : a.swing ? "par l’ordre" : "aucun swing"}
                  {d?.reference ? " · déjà apparié" : ""}
                </Text>
              </View>
            </Pressable>
          );
        })}
        {orphans.length > 0 ? <Text style={[styles.note, { color: palette.signalText }]}>{orphans.length} coup(s) de référence sans swing Kinetra.</Text> : null}
        {extra.length > 0 ? (
          <Text style={[styles.note, { color: palette.signalText }]}>
            {extra.length} swing(s) Kinetra sans coup de référence : {extra.map((s) => s.swingIndex + 1).join(", ")}.
          </Text>
        ) : null}
        <ActionButton
          title="Confirmer et marquer pour l’envoi"
          icon="check-all"
          disabled={Boolean(busy) || refs.length === 0 || refs.every((r) => !assignment.get(r.key)?.swing)}
          onPress={() => void confirmPairing()}
        />
      </KinetraCard>

      {/* Swing picker to fix a pairing */}
      <Modal visible={picker !== null} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPicker(null)}>
          <View style={[styles.sheet, { backgroundColor: palette.headerBg }]}>
            <Text style={[styles.section, txt]}>Associer à…</Text>
            <ScrollView style={{ maxHeight: 380 }}>
              {[null, ...swings].map((s) => (
                <Pressable
                  key={s?.captureId ?? "none"}
                  style={[styles.row, { borderColor: palette.hairline }]}
                  onPress={() => {
                    if (picker) setOverrides((o) => ({ ...o, [picker]: s?.captureId ?? null }));
                    setPicker(null);
                  }}
                >
                  <Text style={[styles.label, txt]}>{s ? swingLabel(s) : "Aucun swing (coup orphelin)"}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* OCR / manual editor: the golfer confirms every value */}
      <Modal visible={editor !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setEditor(null)}>
        {editor ? (
          <ScrollView style={{ flex: 1, backgroundColor: palette.appBg }} contentContainerStyle={styles.body}>
            <Text style={[styles.section, txt]}>{editor.method === "screen_photo_ocr" ? "Valeurs lues sur l’écran" : "Saisie du coup"}</Text>
            {editor.photoUri ? <Image source={{ uri: editor.photoUri }} style={styles.photo} resizeMode="contain" /> : null}
            {editor.method === "screen_photo_ocr" ? (
              <Text style={[styles.note, sub]}>Vérifiez chaque valeur : celles sous 85 % de confiance sont signalées. La photo est conservée dans le paquet.</Text>
            ) : null}
            {editor.rows.map((r, i) => {
              const low = r.confidence !== null && r.confidence < 0.85 && !r.edited;
              const invalid = r.text.trim() !== "" && parseLocaleNumber(r.text, true) === null;
              return (
                <View key={`${r.param}-${i}`} style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <Text style={[styles.label, txt]}>{r.label}</Text>
                    {r.confidence !== null ? (
                      <Text style={[styles.note, { color: low ? palette.signalText : palette.textSecondary }]}>
                        {r.edited ? "corrigée" : `confiance ${Math.round(r.confidence * 100)} %${low ? " · à confirmer" : ""}`}
                      </Text>
                    ) : null}
                  </View>
                  <TextInput
                    keyboardType="numbers-and-punctuation"
                    value={r.text}
                    onChangeText={(t) => setEditor((e) => (e ? { ...e, rows: e.rows.map((x, j) => (j === i ? { ...x, text: t, edited: true } : x)) } : e))}
                    style={[input, styles.small, { borderColor: invalid ? palette.crimsonAlert : low ? palette.signalAccent : palette.hairline }]}
                  />
                  <Text style={[styles.unit, sub]}>{r.unit || "—"}</Text>
                </View>
              );
            })}
            <ActionButton title="Valider ce coup" icon="check" onPress={() => void saveEditor()} />
            <ActionButton title="Annuler" variant="secondary" onPress={() => setEditor(null)} />
          </ScrollView>
        ) : null}
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 14, paddingBottom: 48 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  btnRow: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
  section: { fontSize: 15, fontWeight: "800" },
  label: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 12.5, lineHeight: 17 },
  unit: { width: 44, fontSize: 12.5, fontWeight: "700" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  small: { width: 96, textAlign: "right" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, paddingVertical: 10 },
  pairRow: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, padding: 10 },
  backdrop: { flex: 1, backgroundColor: "rgba(2,6,23,0.55)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 18, gap: 8 },
  photo: { width: "100%", height: 220, borderRadius: 12, backgroundColor: "#000" },
});

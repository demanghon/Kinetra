/**
 * « Banc d'essai » (ADR-0011, REQ-SIM-009/010): Test Session made of Series. Opened from the
 * home tile. Sensor indicator first, then the session, the sensor mount, the outing plan and
 * the upload settings. Visual only (no TTS, ADR-0006).
 */
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useTestCapture } from "../state/test-capture-store.tsx";
import { useBench } from "../state/bench-store.tsx";
import { ActionButton, KinetraCard, SegmentedBar } from "../components/kinetra-ui.tsx";
import { BenchSensorCard } from "../components/bench-sensor-card.tsx";
import { SensorFirmwareCard } from "../components/sensor-usb-update.tsx";
import { SERIES_SCRIPT, cameraLabel, outingPlan, seriesTitle } from "../domain/bench-plan.ts";
import { parseLocaleNumber } from "../domain/reference-import.ts";

const ENCLOSURES = ["bench-tape", "v2-round"] as const;

export default function BenchScreen() {
  const { resolvedTheme, companionUrl } = useKinetra();
  const { palette } = resolvedTheme;
  const tc = useTestCapture();
  const bench = useBench();
  const txt = { color: palette.textPrimary };
  const sub = { color: palette.textSecondary };
  const input = [styles.input, { backgroundColor: palette.panelElevated, borderColor: palette.hairline, color: palette.textPrimary }];

  // A Bench Test is a Test Session of kind "bench".
  useEffect(() => {
    if (tc.hydrated && tc.session.kind !== "bench") tc.updateSession({ kind: "bench" });
  }, [tc.hydrated, tc.session.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const [editMount, setEditMount] = useState(false);
  const [mountRev, setMountRev] = useState(tc.mount.enclosureRevision);
  const [mountH, setMountH] = useState(String(tc.mount.imuHeightAboveGripEndMm));
  const [mountMass, setMountMass] = useState(String(tc.mount.totalAddedMassG));
  useEffect(() => {
    setMountRev(tc.mount.enclosureRevision);
    setMountH(String(tc.mount.imuHeightAboveGripEndMm));
    setMountMass(String(tc.mount.totalAddedMassG));
  }, [tc.hydrated]); // eslint-disable-line react-hooks/exhaustive-deps
  const h = parseLocaleNumber(mountH, true);
  const mass = parseLocaleNumber(mountMass, true);
  const mountValid = Boolean(mountRev.trim()) && h !== null && h >= 0 && mass !== null && mass >= 0;
  const showMountForm = editMount || !tc.mountConfirmed;

  const plan = outingPlan(bench.outing);
  const done = bench.doneFor(tc.session.sessionId);
  const next = plan.find((p) => !done.has(p.id));
  const conditions = tc.session.conditions ?? {};

  return (
    <ScrollView style={{ flex: 1, backgroundColor: palette.appBg }} contentContainerStyle={styles.body}>
      <BenchSensorCard showMount={false} />
      <SensorFirmwareCard />

      {/* Séance */}
      <KinetraCard>
        <View style={styles.row}>
          <Text style={[styles.section, txt]}>Séance</Text>
          <Text style={[styles.mono, sub]}>{tc.session.sessionId}</Text>
        </View>
        <SegmentedBar
          value={String(bench.outing) as "1" | "2"}
          onChange={(v) => bench.setOuting(v === "2" ? 2 : 1)}
          options={[
            { value: "1", label: "Sortie 1 · capteur" },
            { value: "2", label: "Sortie 2 · caméras" },
          ]}
        />
        <TextInput
          placeholder="Lieu (ex. practice couvert)"
          placeholderTextColor={palette.textMuted}
          value={tc.session.locationLabel ?? ""}
          onChangeText={(locationLabel) => tc.updateSession({ locationLabel })}
          style={input}
        />
        <SegmentedBar
          value={tc.session.ballType}
          onChange={(ballType) => tc.updateSession({ ballType })}
          options={[
            { value: "range_ball", label: "Balle practice" },
            { value: "tour_ball", label: "Balle premium" },
            { value: "unknown", label: "Inconnue" },
          ]}
        />
        <View style={styles.row}>
          <Text style={[styles.label, txt, styles.flex]}>Intérieur (practice couvert)</Text>
          <Switch value={Boolean(conditions.indoor)} onValueChange={(indoor) => tc.updateSession({ conditions: { ...conditions, indoor } })} />
        </View>
        <TextInput
          placeholder="Surface, vent, notes…"
          placeholderTextColor={palette.textMuted}
          value={tc.session.notes ?? ""}
          onChangeText={(notes) => tc.updateSession({ notes })}
          style={input}
        />
        <ActionButton title="Nouvelle séance" icon="plus-circle-outline" variant="secondary" onPress={tc.startNewSession} />
      </KinetraCard>

      {/* Fixation (once per session) */}
      <KinetraCard accent={tc.mountConfirmed ? undefined : "signal"}>
        <View style={styles.row}>
          <Text style={[styles.section, txt]}>Fixation du capteur</Text>
          <Text style={[styles.badge, { color: tc.mountConfirmed ? "#15803D" : palette.signalText }]}>
            {tc.mountConfirmed ? "VALIDÉE" : "À VALIDER"}
          </Text>
        </View>
        {showMountForm ? (
          <>
            <SegmentedBar
              value={(ENCLOSURES as readonly string[]).includes(mountRev) ? mountRev : "autre"}
              onChange={(v) => setMountRev(v === "autre" ? "" : v)}
              options={[
                { value: "bench-tape", label: "Scotch (v1)" },
                { value: "v2-round", label: "Boîtier v2" },
                { value: "autre", label: "Autre" },
              ]}
            />
            {!(ENCLOSURES as readonly string[]).includes(mountRev) ? (
              <TextInput placeholder="Révision" placeholderTextColor={palette.textMuted} value={mountRev} onChangeText={setMountRev} style={input} />
            ) : null}
            <Field label="Hauteur IMU au-dessus du grip (mm)" value={mountH} onChange={setMountH} input={input} txt={txt} />
            <Field label="Masse ajoutée (g)" value={mountMass} onChange={setMountMass} input={input} txt={txt} />
            <ActionButton
              title="Valider la fixation pour cette séance"
              icon="check"
              disabled={!mountValid}
              onPress={() => {
                tc.confirmMount({ enclosureRevision: mountRev.trim(), imuHeightAboveGripEndMm: h ?? 0, totalAddedMassG: mass ?? 0, faceAlignmentOffsetDeg: null });
                setEditMount(false);
              }}
            />
          </>
        ) : (
          <View style={styles.row}>
            <Text style={[styles.note, sub, styles.flex]}>
              {tc.mount.enclosureRevision} · IMU {tc.mount.imuHeightAboveGripEndMm} mm · {tc.mount.totalAddedMassG} g
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setEditMount(true)} hitSlop={10}>
              <Text style={[styles.link, { color: palette.cobaltPrimary }]}>Modifier</Text>
            </Pressable>
          </View>
        )}
      </KinetraCard>

      {/* Séries */}
      <KinetraCard accent="cobalt">
        <View style={styles.row}>
          <Text style={[styles.section, txt]}>Séries</Text>
          <Text style={[styles.badge, { color: "#15803D" }]}>
            {plan.filter((p) => done.has(p.id)).length} / {plan.length}
          </Text>
        </View>
        <View style={styles.script}>
          {SERIES_SCRIPT.map((k, i) => (
            <View
              key={i}
              style={[
                styles.scriptCell,
                k === "ball_strike"
                  ? { backgroundColor: palette.cobaltPrimary }
                  : { borderWidth: 1.5, borderStyle: "dashed", borderColor: palette.cobaltPrimary },
              ]}
            >
              <Text style={[styles.scriptText, { color: k === "ball_strike" ? "#FFFFFF" : palette.cobaltPrimary }]}>{k === "ball_strike" ? "C" : "V"}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.note, sub]}>Le même script pour chaque série : C = coup, V = swing à vide.</Text>
        {plan.map((p) => {
          const rec = done.get(p.id);
          const isNext = p.id === next?.id;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={seriesTitle(p)}
              onPress={() => router.push({ pathname: "/bench-series", params: { planId: p.id } })}
              style={({ pressed }) => [styles.seriesRow, { borderColor: palette.hairline, opacity: pressed ? 0.7 : 1 }]}
            >
              <MaterialCommunityIcons
                name={rec ? "check-circle" : isNext ? "record-circle-outline" : "circle-outline"}
                size={20}
                color={rec ? "#15803D" : isNext ? palette.cobaltPrimary : palette.textMuted}
              />
              <View style={styles.flex}>
                <Text style={[styles.label, txt, isNext && { fontWeight: "800" }]}>{seriesTitle(p)}</Text>
                <Text style={[styles.note, sub]}>
                  {cameraLabel(p)}
                  {rec ? ` · ${rec.clubName} · ${new Date(rec.endedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : ""}
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={palette.textMuted} />
            </Pressable>
          );
        })}
        {next ? (
          <ActionButton
            title={`Préparer : ${seriesTitle(next)}`}
            icon="play"
            onPress={() => router.push({ pathname: "/bench-series", params: { planId: next.id } })}
          />
        ) : (
          <Text style={[styles.note, { color: "#15803D" }]}>Toutes les séries de cette sortie sont faites.</Text>
        )}
      </KinetraCard>

      {/* Envoi */}
      <KinetraCard>
        <View style={styles.row}>
          <Text style={[styles.section, txt, styles.flex]}>Envoi au compagnon</Text>
          <Switch value={tc.testMode} onValueChange={tc.setTestMode} accessibilityLabel="Activer le mode test" />
        </View>
        <Text style={[styles.note, sub]}>
          Mode test (ADR-0009) : rien ne part tant qu’il est coupé. Compagnon : {companionUrl || "non configuré (Mon sac › Réglages)"}
          {tc.testMode ? (tc.runtime.companionReachable ? " · joignable" : " · injoignable") : ""}
        </Text>
        <View style={styles.row}>
          <Text style={[styles.label, txt, styles.flex]}>Vidéos seulement en Wi-Fi</Text>
          <Switch value={tc.videosWifiOnly} onValueChange={tc.setVideosWifiOnly} />
        </View>
        <Text style={[styles.note, { color: palette.signalText }]}>
          L’envoi des séries n’est pas encore branché : elles restent enregistrées sur le téléphone.
        </Text>
      </KinetraCard>

      <ActionButton title="Séance de référence (Trackman…)" icon="target" variant="secondary" onPress={() => router.push("/reference-session")} />
    </ScrollView>
  );
}

function Field({ label, value, onChange, input, txt }: { label: string; value: string; onChange: (v: string) => void; input: any; txt: any }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, txt, styles.flex]}>{label}</Text>
      <TextInput keyboardType="numeric" value={value} onChangeText={onChange} style={[input, styles.small]} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 14, paddingBottom: 48 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  flex: { flex: 1 },
  section: { fontSize: 15, fontWeight: "800" },
  label: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 12.5, lineHeight: 17 },
  link: { fontSize: 13, fontWeight: "700" },
  mono: { fontSize: 12, fontVariant: ["tabular-nums"], fontWeight: "700" },
  badge: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  small: { width: 90, textAlign: "right" },
  script: { flexDirection: "row", gap: 4 },
  scriptCell: { flex: 1, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  scriptText: { fontSize: 13, fontWeight: "800" },
  seriesRow: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, paddingTop: 10 },
});

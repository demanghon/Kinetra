/**
 * « Mode test » (ADR-0009, REQ-SIM-005): opt-in capture channel to the companion over Tailscale.
 * Visual only (no TTS). Sensor link (KinetraSwing BLE), session context, sensor mount (once per
 * session), measured club length, upload queue status.
 */
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKinetra } from "../state/kinetra-store.tsx";
import { useTestCapture } from "../state/test-capture-store.tsx";
import { ActionButton, KinetraCard, SegmentedBar } from "../components/kinetra-ui.tsx";
import { parseLocaleNumber } from "../domain/reference-import.ts";
import { planNextStep, type QueueItem, type WaitReason } from "../domain/upload-queue.ts";

const ENCLOSURES = ["bench-tape", "v2-round", "v3"] as const;

const WAIT_LABEL: Record<WaitReason, string> = {
  test_mode_off: "mode test désactivé",
  not_ready: "assemblage",
  rejected: "refusé par le compagnon",
  offline: "hors ligne",
  companion_unreachable: "compagnon injoignable",
  backoff: "nouvelle tentative bientôt",
  video_waiting_wifi: "vidéo en attente du Wi-Fi",
};

const PHASE_LABEL: Record<string, string> = {
  idle: "Non connecté",
  unsupported: "Indisponible (Android + dev client uniquement)",
  permission_denied: "Autorisation Bluetooth refusée",
  bluetooth_off: "Bluetooth désactivé",
  scanning: "Recherche…",
  connecting: "Connexion…",
  connected: "Connecté",
  transferring: "Transfert d’un swing…",
  error: "Erreur",
};

function fmtBytes(n: number) {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} Mo`;
  if (n >= 1024) return `${Math.round(n / 1024)} Ko`;
  return `${n} o`;
}

export default function TestCaptureScreen() {
  const { resolvedTheme, activeBagClub, updateBagClub, companionUrl } = useKinetra();
  const { palette } = resolvedTheme;
  const tc = useTestCapture();
  const ble = tc.ble;

  const [mountRev, setMountRev] = useState(tc.mount.enclosureRevision);
  const [mountH, setMountH] = useState(String(tc.mount.imuHeightAboveGripEndMm));
  const [mountMass, setMountMass] = useState(String(tc.mount.totalAddedMassG));
  const [mountFace, setMountFace] = useState(tc.mount.faceAlignmentOffsetDeg == null ? "" : String(tc.mount.faceAlignmentOffsetDeg));
  const [lengthText, setLengthText] = useState(activeBagClub ? String(activeBagClub.lengthIn) : "");
  const [tempText, setTempText] = useState(tc.session.conditions?.temperatureC == null ? "" : String(tc.session.conditions.temperatureC));

  useEffect(() => {
    setLengthText(activeBagClub ? String(activeBagClub.lengthIn) : "");
  }, [activeBagClub?.slotId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setMountRev(tc.mount.enclosureRevision);
    setMountH(String(tc.mount.imuHeightAboveGripEndMm));
    setMountMass(String(tc.mount.totalAddedMassG));
  }, [tc.hydrated]); // eslint-disable-line react-hooks/exhaustive-deps

  const h = parseLocaleNumber(mountH, true);
  const mass = parseLocaleNumber(mountMass, true);
  const face = mountFace.trim() ? parseLocaleNumber(mountFace, true) : null;
  const mountValid = Boolean(mountRev.trim()) && h !== null && h >= 0 && mass !== null && mass >= 0 && (mountFace.trim() === "" || face !== null);
  const lengthIn = parseLocaleNumber(lengthText, true);
  const lengthValid = lengthIn !== null && lengthIn >= 28 && lengthIn <= 48;

  const txt = { color: palette.textPrimary };
  const sub = { color: palette.textSecondary };
  const input = [styles.input, { backgroundColor: palette.panelElevated, borderColor: palette.hairline, color: palette.textPrimary }];
  const conditions = tc.session.conditions ?? {};

  const queueCtx = {
    now: Date.now(),
    testMode: tc.testMode,
    network: tc.runtime.network,
    videosWifiOnly: tc.videosWifiOnly,
    companionReachable: tc.runtime.companionReachable,
  };
  const itemStatus = (q: QueueItem): { label: string; tone: string } => {
    const step = planNextStep(q, queueCtx);
    if (step.action === "done") return { label: "envoyé", tone: palette.cobaltPrimary };
    if (q.rejected) return { label: `refusé : ${q.lastError ?? ""}`, tone: palette.crimsonAlert };
    if (step.action === "wait") return { label: q.lastError && step.reason === "backoff" ? `erreur : ${q.lastError}` : WAIT_LABEL[step.reason], tone: palette.signalText };
    return { label: "prêt à envoyer", tone: palette.textSecondary };
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: palette.appBg }} contentContainerStyle={styles.body}>
      <KinetraCard accent={tc.testMode ? "signal" : undefined}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, txt]}>Mode test</Text>
            <Text style={[styles.note, sub]}>
              Canal de développement (ADR-0009) : swings bruts, vidéos et contexte envoyés uniquement à votre serveur
              compagnon par Tailscale. Désactivé = rien n’est envoyé.
            </Text>
          </View>
          <Switch value={tc.testMode} onValueChange={tc.setTestMode} accessibilityLabel="Activer le mode test" />
        </View>
        <Text style={[styles.note, sub]} numberOfLines={1}>
          Compagnon : {companionUrl || "non configuré (Sac › Réglages)"}
        </Text>
      </KinetraCard>

      {/* Session */}
      <KinetraCard>
        <View style={styles.rowBetween}>
          <Text style={[styles.section, txt]}>Séance</Text>
          <Text style={[styles.mono, sub]}>{tc.session.sessionId}</Text>
        </View>
        <SegmentedBar
          value={tc.session.kind}
          onChange={(kind) => tc.updateSession({ kind })}
          options={[
            { value: "bench", label: "Banc" },
            { value: "practice", label: "Practice" },
            { value: "reference_launch_monitor", label: "Launch monitor" },
          ]}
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
        <TextInput
          placeholder="Lieu (ex. practice couvert)"
          placeholderTextColor={palette.textMuted}
          value={tc.session.locationLabel ?? ""}
          onChangeText={(locationLabel) => tc.updateSession({ locationLabel })}
          style={input}
        />
        <View style={styles.rowBetween}>
          <Text style={[styles.label, txt]}>Intérieur</Text>
          <Switch value={Boolean(conditions.indoor)} onValueChange={(indoor) => tc.updateSession({ conditions: { ...conditions, indoor } })} />
        </View>
        <View style={styles.rowBetween}>
          <Text style={[styles.label, txt]}>Température (°C)</Text>
          <TextInput
            keyboardType="numeric"
            value={tempText}
            onChangeText={(t) => {
              setTempText(t);
              const v = parseLocaleNumber(t, true);
              tc.updateSession({ conditions: { ...conditions, temperatureC: v ?? undefined } });
            }}
            style={[input, styles.small]}
          />
        </View>
        <TextInput
          placeholder="Vent, notes…"
          placeholderTextColor={palette.textMuted}
          value={tc.session.notes ?? ""}
          onChangeText={(notes) => tc.updateSession({ notes })}
          style={input}
        />
        <ActionButton title="Nouvelle séance" icon="plus-circle-outline" variant="secondary" onPress={tc.startNewSession} />
      </KinetraCard>

      {/* Sensor mount, once per session */}
      <KinetraCard accent={tc.mountConfirmed ? undefined : "signal"}>
        <View style={styles.rowBetween}>
          <Text style={[styles.section, txt]}>Fixation du capteur</Text>
          <Text style={[styles.badge, { color: tc.mountConfirmed ? palette.cobaltPrimary : palette.signalText }]}>
            {tc.mountConfirmed ? "VALIDÉE" : "À VALIDER POUR CETTE SÉANCE"}
          </Text>
        </View>
        <SegmentedBar
          value={(ENCLOSURES as readonly string[]).includes(mountRev) ? mountRev : "autre"}
          onChange={(v) => setMountRev(v === "autre" ? "" : v)}
          options={[
            { value: "bench-tape", label: "Banc (scotch)" },
            { value: "v2-round", label: "Boîtier v2" },
            { value: "v3", label: "Boîtier v3" },
            { value: "autre", label: "Autre" },
          ]}
        />
        {!(ENCLOSURES as readonly string[]).includes(mountRev) ? (
          <TextInput placeholder="Révision du boîtier" placeholderTextColor={palette.textMuted} value={mountRev} onChangeText={setMountRev} style={input} />
        ) : null}
        <Field label="Hauteur de l’IMU au-dessus du bout du grip (mm)" value={mountH} onChange={setMountH} input={input} txt={txt} />
        <Field label="Masse ajoutée totale (g)" value={mountMass} onChange={setMountMass} input={input} txt={txt} />
        <Field label="Décalage d’alignement face (°, optionnel)" value={mountFace} onChange={setMountFace} input={input} txt={txt} />
        <ActionButton
          title={tc.mountConfirmed ? "Mettre à jour la fixation" : "Valider la fixation pour cette séance"}
          icon="check"
          disabled={!mountValid}
          onPress={() =>
            tc.confirmMount({
              enclosureRevision: mountRev.trim(),
              imuHeightAboveGripEndMm: h ?? 0,
              totalAddedMassG: mass ?? 0,
              faceAlignmentOffsetDeg: face,
            })
          }
        />
      </KinetraCard>

      {/* Active club length (REQ-IMU-012) */}
      <KinetraCard>
        <Text style={[styles.section, txt]}>Club actif</Text>
        {activeBagClub ? (
          <>
            <Text style={[styles.label, txt]}>
              {activeBagClub.name} · {activeBagClub.brand} {activeBagClub.model} · {activeBagClub.loftDeg}°
            </Text>
            <Text style={[styles.note, sub]}>
              Longueur {activeBagClub.lengthIn}″ ({activeBagClub.lengthMeasured ? "mesurée" : "catalogue"}). Mesure à plat,
              talon au sol, jusqu’au bout du grip.
            </Text>
            <View style={styles.rowBetween}>
              <TextInput keyboardType="numeric" value={lengthText} onChangeText={setLengthText} style={[input, styles.small]} />
              <ActionButton
                title="Enregistrer comme mesurée"
                variant="secondary"
                disabled={!lengthValid}
                onPress={() => updateBagClub(activeBagClub.slotId, { lengthIn: lengthIn ?? activeBagClub.lengthIn, lengthMeasured: true })}
                style={{ flex: 1, marginLeft: 10 }}
              />
            </View>
          </>
        ) : (
          <Text style={[styles.note, sub]}>Aucun club dans le sac.</Text>
        )}
      </KinetraCard>

      {/* BLE sensor */}
      <KinetraCard>
        <View style={styles.rowBetween}>
          <Text style={[styles.section, txt]}>Capteur KinetraSwing</Text>
          <Text style={[styles.badge, { color: ble?.deviceId && ble.phase !== "idle" ? palette.cobaltPrimary : palette.textMuted }]}>
            {PHASE_LABEL[ble?.phase ?? "idle"]}
          </Text>
        </View>
        {ble?.deviceName ? (
          <Text style={[styles.label, txt]}>
            {ble.deviceName}
            {ble.live ? ` · ${(ble.live.batteryMv / 1000).toFixed(2)} V · embase ${ble.live.mountSlotId || "—"}` : ""}
          </Text>
        ) : null}
        {ble?.transfer ? (
          <View>
            <Text style={[styles.note, sub]}>
              Swing #{ble.transfer.swingId} : {ble.transfer.received}/{ble.transfer.total ?? "?"} blocs
            </Text>
            <View style={[styles.bar, { backgroundColor: palette.panelElevated }]}>
              <View style={[styles.barFill, { backgroundColor: palette.cobaltPrimary, width: `${ble.transfer.total ? (100 * ble.transfer.received) / ble.transfer.total : 0}%` }]} />
            </View>
          </View>
        ) : null}
        <Text style={[styles.note, sub]}>
          {ble ? `${ble.swingsReceived} swing(s) reçus · ${ble.index.length} en attente sur le capteur · ${ble.crcErrors} bloc(s) CRC rejeté(s)` : "Le capteur envoie ses swings stockés après connexion ; ils sont acquittés une fois enregistrés sur le téléphone."}
        </Text>
        {ble?.lastError ? <Text style={[styles.note, { color: palette.signalText }]}>{ble.lastError}</Text> : null}
        {ble?.deviceId ? (
          <View style={styles.btnRow}>
            <ActionButton title="Synchroniser" icon="sync" variant="secondary" onPress={() => void tc.bleClient().sync()} style={styles.flex} />
            <ActionButton title="Déconnecter" icon="bluetooth-off" variant="secondary" onPress={() => void tc.bleClient().disconnect()} style={styles.flex} />
          </View>
        ) : (
          <ActionButton title={ble?.phase === "scanning" ? "Recherche…" : "Rechercher le capteur"} icon="bluetooth-connect" disabled={ble?.phase === "scanning"} onPress={() => void tc.bleClient().scan()} />
        )}
        {!ble?.deviceId
          ? (ble?.devices ?? []).map((d) => (
              <Pressable key={d.id} onPress={() => void tc.bleClient().connect(d.id, d.name)} style={[styles.deviceRow, { borderColor: palette.hairline }]}>
                <MaterialCommunityIcons name="chip" size={20} color={palette.cobaltPrimary} />
                <Text style={[styles.label, txt, styles.flex]}>{d.name}</Text>
                <Text style={[styles.note, sub]}>{d.rssi} dBm</Text>
              </Pressable>
            ))
          : null}
        {ble?.deviceId && tc.session.kind === "bench" ? (
          <View style={styles.btnRow}>
            <ActionButton title="Armer le banc" icon="play" variant="secondary" onPress={() => void tc.bleClient().armBench()} style={styles.flex} />
            <ActionButton title="Désarmer" icon="stop" variant="secondary" onPress={() => void tc.bleClient().disarm()} style={styles.flex} />
          </View>
        ) : null}
      </KinetraCard>

      {/* Upload queue */}
      <KinetraCard>
        <View style={styles.rowBetween}>
          <Text style={[styles.section, txt]}>File d’envoi</Text>
          <Text style={[styles.badge, { color: tc.runtime.companionReachable ? palette.cobaltPrimary : palette.signalText }]}>
            {tc.runtime.companionReachable ? "COMPAGNON JOIGNABLE" : "COMPAGNON INJOIGNABLE"}
          </Text>
        </View>
        <Text style={[styles.note, sub]}>
          Réseau : {tc.runtime.network === "wifi" ? "Wi-Fi" : tc.runtime.network === "cellular" ? "données mobiles" : tc.runtime.network === "none" ? "aucun" : "inconnu / VPN"}
          {tc.runtime.uploading ? ` · envoi ${tc.runtime.uploading}` : ""}
        </Text>
        <View style={styles.statRow}>
          <Stat n={tc.queueSummary.done} label="envoyés" color={palette.cobaltPrimary} />
          <Stat n={tc.queueSummary.pending} label="en attente" color={palette.textPrimary} />
          <Stat n={tc.queueSummary.waitingWifi} label="attente Wi-Fi" color={palette.signalText} />
          <Stat n={tc.queueSummary.errors} label="erreurs" color={palette.crimsonAlert} />
          <Stat n={tc.queueSummary.assembling} label="assemblage" color={palette.textSecondary} />
        </View>
        <Text style={[styles.note, sub]}>Reste à envoyer : {fmtBytes(tc.queueSummary.pendingBytes)}</Text>
        <View style={styles.rowBetween}>
          <Text style={[styles.label, txt, styles.flex]}>Vidéos seulement en Wi-Fi</Text>
          <Switch value={tc.videosWifiOnly} onValueChange={tc.setVideosWifiOnly} />
        </View>
        <ActionButton title="Réessayer maintenant" icon="cloud-upload-outline" variant="secondary" disabled={!tc.testMode} onPress={tc.retryNow} />
        {tc.queue
          .slice(-12)
          .reverse()
          .map((q) => {
            const st = itemStatus(q);
            return (
              <View key={q.captureId} style={[styles.queueRow, { borderColor: palette.hairline }]}>
                <Text style={[styles.mono, txt]}>{q.captureId}</Text>
                <Text style={[styles.note, { color: st.tone }]} numberOfLines={2}>
                  {q.files.map((f) => `${f.name}${f.uploaded ? " ✓" : ""}`).join(" · ")} — {st.label}
                </Text>
              </View>
            );
          })}
      </KinetraCard>

      <ActionButton title="Séance de référence (Trackman…)" icon="target" onPress={() => router.push("/reference-session")} />
      <Text style={[styles.note, sub, { textAlign: "center" }]}>
        {tc.sessionDrafts.length} swing(s) dans cette séance · {tc.referenceImports.filter((i) => i.sessionId === tc.session.sessionId).length} import(s) de référence
      </Text>
    </ScrollView>
  );
}

function Field({ label, value, onChange, input, txt }: { label: string; value: string; onChange: (v: string) => void; input: any; txt: any }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={[styles.label, txt, styles.flex]}>{label}</Text>
      <TextInput keyboardType="numeric" value={value} onChangeText={onChange} style={[input, styles.small]} />
    </View>
  );
}

function Stat({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statN, { color }]}>{n}</Text>
      <Text style={[styles.statL, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 14, paddingBottom: 48 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  btnRow: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
  title: { fontSize: 20, fontWeight: "800" },
  section: { fontSize: 15, fontWeight: "800" },
  label: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 12.5, lineHeight: 17 },
  mono: { fontSize: 12, fontVariant: ["tabular-nums"], fontWeight: "700" },
  badge: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  small: { width: 90, textAlign: "right" },
  bar: { height: 6, borderRadius: 3, overflow: "hidden", marginTop: 6 },
  barFill: { height: 6 },
  deviceRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
  statRow: { flexDirection: "row", justifyContent: "space-between" },
  stat: { alignItems: "center", flex: 1 },
  statN: { fontSize: 20, fontWeight: "800", fontVariant: ["tabular-nums"] },
  statL: { fontSize: 10.5, fontWeight: "700" },
  queueRow: { borderTopWidth: 1, paddingTop: 8, gap: 2 },
});

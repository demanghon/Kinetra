/**
 * Bench Test state (ADR-0011, REQ-SIM-009/010): chosen outing, recorded Series of the current
 * Test Session, and the last camera setup used to decide whether calibration is needed.
 * The Test Session itself (id, conditions, sensor mount) lives in the test-capture store.
 * Phone only (AsyncStorage + files under <documents>/test-captures/<session>/<series>/).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BenchCamera, BenchView } from "../domain/bench-plan.ts";
import type { TripodCalibrationSnapshot } from "../domain/tripod-calibration.ts";

const STORAGE_KEY = "kinetra.bench.v1";

export interface SensorAtStart {
  connected: boolean;
  deviceName: string | null;
  batteryMv: number | null;
  batteryPct: number | null;
  streamMinutesLeft: number | null;
  startedAnyway: boolean;
}

export interface SeriesCalibration {
  snapshot: TripodCalibrationSnapshot;
  lens: "0.5x" | "1x";
  measuredAt: string;
  /** Series whose calibration was reused (same view and camera). */
  inheritedFrom: string | null;
}

export interface BenchSeriesRecord {
  seriesId: string;
  planId: string;
  sessionId: string;
  status: "validated" | "discarded";
  clubId: string | null;
  clubCode: string;
  clubName: string;
  view: BenchView;
  camera: BenchCamera;
  requestedFps: number | "max";
  startedAt: string;
  endedAt: string;
  videoUri: string | null;
  hasAudio: boolean;
  calibration: SeriesCalibration | null;
  sensorAtStart: SensorAtStart;
}

interface Persisted {
  outing: 1 | 2;
  series: BenchSeriesRecord[];
  lastSetup: { sessionId: string; view: BenchView; camera: BenchCamera; seriesId: string; calibration: SeriesCalibration | null } | null;
}

const INITIAL: Persisted = { outing: 1, series: [], lastSetup: null };

interface BenchValue extends Persisted {
  hydrated: boolean;
  setOuting: (o: 1 | 2) => void;
  addSeries: (r: BenchSeriesRecord) => void;
  setSeriesStatus: (seriesId: string, status: BenchSeriesRecord["status"]) => void;
  /** Validated Series of a session, latest first per plan entry. */
  doneFor: (sessionId: string) => Map<string, BenchSeriesRecord>;
}

const Ctx = createContext<BenchValue | null>(null);

export function BenchProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Persisted>(INITIAL);
  const [hydrated, setHydrated] = useState(false);
  const ref = useRef(state);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<Persisted>;
          const next = { ...INITIAL, ...parsed, series: parsed.series ?? [] };
          ref.current = next;
          setState(next);
        }
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  const update = useCallback((fn: (s: Persisted) => Persisted) => {
    const next = fn(ref.current);
    ref.current = next;
    setState(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const value = useMemo<BenchValue>(
    () => ({
      ...state,
      hydrated,
      setOuting: (outing) => update((s) => ({ ...s, outing })),
      addSeries: (r) =>
        update((s) => ({
          ...s,
          series: [...s.series, r],
          lastSetup: { sessionId: r.sessionId, view: r.view, camera: r.camera, seriesId: r.seriesId, calibration: r.calibration },
        })),
      setSeriesStatus: (seriesId, status) =>
        update((s) => ({ ...s, series: s.series.map((x) => (x.seriesId === seriesId ? { ...x, status } : x)) })),
      doneFor: (sessionId) => {
        const m = new Map<string, BenchSeriesRecord>();
        for (const r of state.series) if (r.sessionId === sessionId && r.status === "validated") m.set(r.planId, r);
        return m;
      },
    }),
    [state, hydrated, update]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBench() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBench must be used inside BenchProvider");
  return v;
}

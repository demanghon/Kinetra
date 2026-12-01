export interface TrajectoryPoint3D {
  t_s: number;
  x_m: number; // downrange
  y_m: number; // height (apex)
  z_m: number; // lateral (+ right, - left)
}

export interface ShotTelemetry {
  id: string;
  label: string;
  badge: string;
  timestamp: string;
  clubSlotId: number;
  /** Identity of the bag club that hit the shot (stable when a slot is reused by another club). */
  clubId?: string;
  clubName: string;
  shaftModel: string;
  ballType: "range_ball" | "tour_ball";

  // Primary Ball Flight Metrics
  carryDistanceM: number;
  tourNormalizedCarryM: number;
  totalDistanceM: number;
  ballSpeedMph: number;
  ballSpeedKmh: number;
  clubSpeedMph: number;
  clubSpeedKmh: number;
  smashFactor: number;
  launchAngleDeg: number;
  backspinRpm: number;
  sidespinRpm: number;
  apexHeightM: number;
  flightTimeS: number;
  lateralDispersionM: number; // - left (draw/pull), + right (fade/slice)
  shotShape: string;

  // Club Delivery Metrics
  clubPathDeg: number;
  faceAngleDeg: number;
  faceToPathDeg: number;
  attackAngleDeg: number;
  dynamicLoftDeg: number;

  // Impact & Shaft Physics (GeoTrick IMU)
  strikeLocation: "toe" | "center" | "heel";
  strikeOffsetMm: number; // + toe, - heel
  strikeVerticalMm: number; // + high, - low
  axialGyroTwistDegS: number;
  impactPeakG: number;
  leadDeflectionMm: number;
  toeDownDeflectionMm: number;
  dynamicLoftDeltaDeg: number;
  kickVelocityMS: number;

  // Tempo & Biomechanics
  backswingMs: number;
  downswingMs: number;
  tempoRatio: number;

  // 3D Trajectory curve
  trajectory: TrajectoryPoint3D[];

  // Diagnostic Note (Metrics-Focused)
  metricInsight: string;
}

export interface ClubMountSlot {
  slotId: number;
  gpioBits: string;
  code: string;
  name: string;
  loftDeg: number;
  lengthIn: number;
  shaftEI: number;
  targetSmash: number;
  targetSpinRpm: number;
}

export const KINETRA_BAG_14_CLUBS: ClubMountSlot[] = [
  { slotId: 1, gpioBits: "0001", code: "DR", name: "Driver TSR3 9.0°", loftDeg: 9.0, lengthIn: 45.5, shaftEI: 68.0, targetSmash: 1.48, targetSpinRpm: 2400 },
  { slotId: 2, gpioBits: "0010", code: "3W", name: "Bois 3 Stealth 15°", loftDeg: 15.0, lengthIn: 43.25, shaftEI: 66.0, targetSmash: 1.44, targetSpinRpm: 3450 },
  { slotId: 3, gpioBits: "0011", code: "3H", name: "Hybride 3 19°", loftDeg: 19.0, lengthIn: 40.5, shaftEI: 63.0, targetSmash: 1.41, targetSpinRpm: 4100 },
  { slotId: 4, gpioBits: "0100", code: "4i", name: "Fer 4 T100 24°", loftDeg: 24.0, lengthIn: 38.5, shaftEI: 59.0, targetSmash: 1.38, targetSpinRpm: 4650 },
  { slotId: 5, gpioBits: "0101", code: "5i", name: "Fer 5 T100 27°", loftDeg: 27.0, lengthIn: 38.0, shaftEI: 57.5, targetSmash: 1.37, targetSpinRpm: 5200 },
  { slotId: 6, gpioBits: "0110", code: "6i", name: "Fer 6 T100 30°", loftDeg: 30.0, lengthIn: 37.5, shaftEI: 56.0, targetSmash: 1.35, targetSpinRpm: 5850 },
  { slotId: 7, gpioBits: "0111", code: "7i", name: "Fer 7 T100 34°", loftDeg: 34.0, lengthIn: 37.0, shaftEI: 55.0, targetSmash: 1.34, targetSpinRpm: 6350 },
  { slotId: 8, gpioBits: "1000", code: "8i", name: "Fer 8 T100 38°", loftDeg: 38.0, lengthIn: 36.5, shaftEI: 54.0, targetSmash: 1.31, targetSpinRpm: 7200 },
  { slotId: 9, gpioBits: "1001", code: "9i", name: "Fer 9 T100 42°", loftDeg: 42.0, lengthIn: 36.0, shaftEI: 53.0, targetSmash: 1.28, targetSpinRpm: 8100 },
  { slotId: 10, gpioBits: "1010", code: "PW", name: "Pitching Wedge 46°", loftDeg: 46.0, lengthIn: 35.75, shaftEI: 52.0, targetSmash: 1.25, targetSpinRpm: 8900 },
  { slotId: 11, gpioBits: "1011", code: "GW", name: "Gap Wedge SM10 50°", loftDeg: 50.0, lengthIn: 35.5, shaftEI: 51.0, targetSmash: 1.22, targetSpinRpm: 9400 },
  { slotId: 12, gpioBits: "1100", code: "SW", name: "Sand Wedge SM10 56°", loftDeg: 56.0, lengthIn: 35.25, shaftEI: 50.0, targetSmash: 1.17, targetSpinRpm: 10100 },
  { slotId: 13, gpioBits: "1101", code: "LW", name: "Lob Wedge SM10 60°", loftDeg: 60.0, lengthIn: 35.0, shaftEI: 49.5, targetSmash: 1.13, targetSpinRpm: 10600 },
  { slotId: 14, gpioBits: "1110", code: "PT", name: "Putter Scotty Cameron", loftDeg: 3.5, lengthIn: 34.0, shaftEI: 75.0, targetSmash: 1.48, targetSpinRpm: 450 },
];

export function buildTrajectoryCurve(
  carryM: number,
  apexM: number,
  lateralM: number,
  flightTimeS: number
): TrajectoryPoint3D[] {
  const steps = 40;
  const pts: TrajectoryPoint3D[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t_s = Number((u * flightTimeS).toFixed(2));
    // Skewed ballistic parabola (apex reached around u = 0.56 due to aerodynamic drag)
    const x_m = Number((carryM * Math.pow(u, 0.92)).toFixed(2));
    const y_m = Number((apexM * Math.sin(Math.PI * Math.pow(u, 0.88))).toFixed(2));
    const z_m = Number((lateralM * Math.pow(u, 1.45)).toFixed(2));
    pts.push({ t_s, x_m, y_m, z_m });
  }
  return pts;
}

export const INITIAL_SHOT_TELEMETRY: ShotTelemetry[] = [
  {
    id: "user-iron7-dec2024",
    label: "Votre Fer 7 — Session Indoor (i7 back/front view)",
    badge: "VOTRE SWING #1",
    timestamp: "Session Simulateur · Fer 7",
    clubSlotId: 7,
    clubName: "Fer 7 T100 34°",
    shaftModel: "True Temper Dynamic Gold S300",
    ballType: "range_ball",
    carryDistanceM: 113.4,
    tourNormalizedCarryM: 121.8,
    totalDistanceM: 120.2,
    ballSpeedMph: 96.5,
    ballSpeedKmh: 155.3,
    clubSpeedMph: 76.8,
    clubSpeedKmh: 123.6,
    smashFactor: 1.26,
    launchAngleDeg: 19.4,
    backspinRpm: 7640,
    sidespinRpm: -310,
    apexHeightM: 25.8,
    flightTimeS: 5.1,
    lateralDispersionM: -2.4,
    shotShape: "Draw Haut",
    clubPathDeg: 1.8,
    faceAngleDeg: -0.8,
    faceToPathDeg: -2.6,
    attackAngleDeg: -3.4,
    dynamicLoftDeg: 28.2,
    strikeLocation: "center",
    strikeOffsetMm: 2.8,
    strikeVerticalMm: 4.5,
    axialGyroTwistDegS: -42.0,
    impactPeakG: 16.0,
    leadDeflectionMm: 16.4,
    toeDownDeflectionMm: 5.2,
    dynamicLoftDeltaDeg: 3.1,
    kickVelocityMS: 1.42,
    backswingMs: 1370,
    downswingMs: 380,
    tempoRatio: 3.61,
    trajectory: buildTrajectoryCurve(113.4, 25.8, -2.4, 5.1),
    metricInsight:
      "Chemin Int-Ext idéal (+1.8°) et face contrôlée (-0.8°). Le Smash Factor (1.26 vs cible 1.34) et le spin élevé (7640 rpm) indiquent un loft dynamique élevé à l'impact (+28.2°).",
  },
  {
    id: "user-iron6-apr2025",
    label: "Votre Fer 6 — Session T-Shirt Blanc (6 iron.mov)",
    badge: "VOTRE SWING #2",
    timestamp: "Session Practice · Fer 6",
    clubSlotId: 6,
    clubName: "Fer 6 T100 30°",
    shaftModel: "True Temper Dynamic Gold S300",
    ballType: "tour_ball",
    carryDistanceM: 146.5,
    tourNormalizedCarryM: 146.5,
    totalDistanceM: 154.8,
    ballSpeedMph: 109.2,
    ballSpeedKmh: 175.7,
    clubSpeedMph: 81.5,
    clubSpeedKmh: 131.2,
    smashFactor: 1.34,
    launchAngleDeg: 16.2,
    backspinRpm: 5820,
    sidespinRpm: -240,
    apexHeightM: 27.4,
    flightTimeS: 5.4,
    lateralDispersionM: -1.9,
    shotShape: "Draw Pénétrant",
    clubPathDeg: 1.6,
    faceAngleDeg: 0.4,
    faceToPathDeg: -1.2,
    attackAngleDeg: -4.1,
    dynamicLoftDeg: 21.8,
    strikeLocation: "center",
    strikeOffsetMm: 1.1,
    strikeVerticalMm: 0.4,
    axialGyroTwistDegS: -18.0,
    impactPeakG: 16.0,
    leadDeflectionMm: 21.2,
    toeDownDeflectionMm: 6.1,
    dynamicLoftDeltaDeg: 2.0,
    kickVelocityMS: 1.95,
    backswingMs: 800,
    downswingMs: 280,
    tempoRatio: 2.86,
    trajectory: buildTrajectoryCurve(146.5, 27.4, -1.9, 5.4),
    metricInsight:
      "Tempo Tour 2.86:1 (800ms / 280ms) et transfert avant engagé : compression optimale (Smash 1.34, Spin 5820 rpm) avec +12.7 mph de vitesse de balle.",
  },
  {
    id: "sim-01-pure-7iron-draw",
    label: "Scénario SDD #01 — Fer 7 Tour Draw (Référence)",
    badge: "SIM #01",
    timestamp: "Fixture SDD 01 · Fer 7",
    clubSlotId: 7,
    clubName: "Fer 7 T100 34°",
    shaftModel: "True Temper Dynamic Gold S300",
    ballType: "tour_ball",
    carryDistanceM: 156.4,
    tourNormalizedCarryM: 156.4,
    totalDistanceM: 163.9,
    ballSpeedMph: 118.4,
    ballSpeedKmh: 190.5,
    clubSpeedMph: 88.4,
    clubSpeedKmh: 142.2,
    smashFactor: 1.34,
    launchAngleDeg: 16.8,
    backspinRpm: 6250,
    sidespinRpm: -350,
    apexHeightM: 29.1,
    flightTimeS: 5.7,
    lateralDispersionM: -3.2,
    shotShape: "Push-Draw",
    clubPathDeg: 2.4,
    faceAngleDeg: 0.9,
    faceToPathDeg: -1.5,
    attackAngleDeg: -4.2,
    dynamicLoftDeg: 22.4,
    strikeLocation: "center",
    strikeOffsetMm: 0.5,
    strikeVerticalMm: -0.2,
    axialGyroTwistDegS: 12.0,
    impactPeakG: 16.0,
    leadDeflectionMm: 22.8,
    toeDownDeflectionMm: 6.4,
    dynamicLoftDeltaDeg: 2.1,
    kickVelocityMS: 2.15,
    backswingMs: 840,
    downswingMs: 280,
    tempoRatio: 3.0,
    trajectory: buildTrajectoryCurve(156.4, 29.1, -3.2, 5.7),
    metricInsight:
      "Impact Sweet-Spot parfait (Δωz = 12°/s < 150°/s), ratio Face-to-Path de -1.5° générant un draw contrôlé de -3.2 m.",
  },
  {
    id: "sim-02-driver-slice-toe",
    label: "Scénario SDD #02 — Driver Toe Strike & Slice",
    badge: "SIM #02",
    timestamp: "Fixture SDD 02 · Driver",
    clubSlotId: 1,
    clubName: "Driver TSR3 9.0°",
    shaftModel: " Fujikura Ventus Black 6X",
    ballType: "tour_ball",
    carryDistanceM: 228.5,
    tourNormalizedCarryM: 228.5,
    totalDistanceM: 244.0,
    ballSpeedMph: 152.1,
    ballSpeedKmh: 244.8,
    clubSpeedMph: 107.8,
    clubSpeedKmh: 173.5,
    smashFactor: 1.41,
    launchAngleDeg: 13.4,
    backspinRpm: 3420,
    sidespinRpm: 1280,
    apexHeightM: 33.6,
    flightTimeS: 6.5,
    lateralDispersionM: 21.4,
    shotShape: "Slice / Toe Gear",
    clubPathDeg: -4.1,
    faceAngleDeg: 2.3,
    faceToPathDeg: 6.4,
    attackAngleDeg: 1.8,
    dynamicLoftDeg: 15.2,
    strikeLocation: "toe",
    strikeOffsetMm: 16.5,
    strikeVerticalMm: 5.0,
    axialGyroTwistDegS: -315.0,
    impactPeakG: 16.0,
    leadDeflectionMm: 34.2,
    toeDownDeflectionMm: 11.4,
    dynamicLoftDeltaDeg: 3.8,
    kickVelocityMS: 3.1,
    backswingMs: 910,
    downswingMs: 270,
    tempoRatio: 3.37,
    trajectory: buildTrajectoryCurve(228.5, 33.6, 21.4, 6.5),
    metricInsight:
      "Impact en pointe (+16.5 mm, torsion axiale Δωz = -315°/s) couplé à un chemin Ext-Int (-4.1°) et une face ouverte (+2.3°) : dispersion droite +21.4 m.",
  },
];

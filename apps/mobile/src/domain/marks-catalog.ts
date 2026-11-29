import type { CameraAngle } from "./metric-catalog.ts";

export type MarkKey =
  // Shared
  | "clubArc"
  | "headCircle"
  | "spineLine"
  // DTL (8 total)
  | "shaftPlane"
  | "tushLine"
  | "handPath"
  | "handLineP1"
  | "alignmentP1"
  // Face-On (10 total)
  | "leadWall"
  | "swayBox"
  | "shaftLean"
  | "shoulderHipTilt"
  | "ballLineP1"
  | "lagAngle"
  | "leadArmExt";

export type MarksState = Record<MarkKey, boolean>;

export interface MarkPreset {
  id: string;
  name: string;
  builtin?: boolean;
  marks: Partial<MarksState>;
}

export const DTL_MARK_ITEMS: { key: MarkKey; label: string }[] = [
  { key: "clubArc", label: "Trace club bicolore" },
  { key: "shaftPlane", label: "Double plan shaft" },
  { key: "tushLine", label: "Ligne fessière" },
  { key: "headCircle", label: "Cercle tête" },
  { key: "spineLine", label: "Colonne (°)" },
  { key: "handPath", label: "Chemin des mains" },
  { key: "handLineP1", label: "Verticale mains (P1)" },
  { key: "alignmentP1", label: "Alignement (P1)" },
];

export const FACE_ON_MARK_ITEMS: { key: MarkKey; label: string }[] = [
  { key: "leadWall", label: "Mur pied avant" },
  { key: "swayBox", label: "Sway Box (2 murs)" },
  { key: "shaftLean", label: "Shaft Lean (P7)" },
  { key: "clubArc", label: "Arc bicolore club" },
  { key: "headCircle", label: "Cercle tête" },
  { key: "spineLine", label: "Axe colonne" },
  { key: "shoulderHipTilt", label: "Épaules & Hanches (°)" },
  { key: "ballLineP1", label: "Ligne balle (P1)" },
  { key: "lagAngle", label: "Angle Lag (P5–P7)" },
  { key: "leadArmExt", label: "Extension bras (P8)" },
];

export const DEFAULT_MARKS_STATE: MarksState = {
  clubArc: true,
  shaftPlane: true,
  tushLine: true,
  headCircle: true,
  spineLine: false,
  handPath: false,
  handLineP1: false,
  alignmentP1: false,
  leadWall: true,
  swayBox: false,
  shaftLean: true,
  shoulderHipTilt: false,
  ballLineP1: false,
  lagAngle: false,
  leadArmExt: false,
};

export const BUILTIN_MARK_PRESETS: MarkPreset[] = [
  {
    id: "essentiel",
    name: "Essentiel",
    builtin: true,
    marks: { ...DEFAULT_MARKS_STATE },
  },
  {
    id: "posture",
    name: "Posture & Appuis",
    builtin: true,
    marks: {
      clubArc: false,
      shaftPlane: false,
      tushLine: true,
      headCircle: true,
      spineLine: true,
      handPath: false,
      handLineP1: true,
      alignmentP1: true,
      leadWall: true,
      swayBox: true,
      shaftLean: false,
      shoulderHipTilt: true,
      ballLineP1: true,
      lagAngle: false,
      leadArmExt: false,
    },
  },
  {
    id: "plan_club",
    name: "Plan & Mains",
    builtin: true,
    marks: {
      clubArc: true,
      shaftPlane: true,
      tushLine: false,
      headCircle: false,
      spineLine: false,
      handPath: true,
      handLineP1: true,
      alignmentP1: false,
      leadWall: false,
      swayBox: false,
      shaftLean: true,
      shoulderHipTilt: false,
      ballLineP1: false,
      lagAngle: true,
      leadArmExt: true,
    },
  },
];

export function getMarkItemsForAngle(angle: CameraAngle) {
  return angle === "face_on" ? FACE_ON_MARK_ITEMS : DTL_MARK_ITEMS;
}

export function buildAllMarksState(enabled: boolean): MarksState {
  return {
    clubArc: enabled,
    shaftPlane: enabled,
    tushLine: enabled,
    headCircle: enabled,
    spineLine: enabled,
    handPath: enabled,
    handLineP1: enabled,
    alignmentP1: enabled,
    leadWall: enabled,
    swayBox: enabled,
    shaftLean: enabled,
    shoulderHipTilt: enabled,
    ballLineP1: enabled,
    lagAngle: enabled,
    leadArmExt: enabled,
  };
}

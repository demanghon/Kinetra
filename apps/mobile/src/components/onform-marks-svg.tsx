import React from "react";
import Svg, { Circle, Line, Path, Polygon, Rect, Text as SvgText } from "react-native-svg";
import type { CameraAngle } from "../domain/metric-catalog.ts";
import type { MarksState } from "../domain/marks-catalog.ts";

/**
 * Non-destructive OnForm-style 2D Vector Marks Overlay (Zero 3D skeleton)
 * Supports all 8 DTL marks and 10 Face-On marks driven by phase progress.
 */
export function OnFormMarksSvg({
  angle,
  marks,
  visible,
  phase,
}: {
  angle: CameraAngle;
  marks: MarksState;
  visible: boolean;
  phase: number;
}) {
  if (!visible) return null;
  const isFace = angle === "face_on";
  const atImpact = phase === 7;
  const inDownswing = phase >= 5;

  if (!isFace) {
    const hipX = inDownswing ? 24.0 : 22.0;
    const spineDeg = inDownswing ? 35 : 38;
    return (
      <Svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        pointerEvents="none"
      >
        {marks.tushLine && (
          <>
            <Line
              x1={22}
              y1={26}
              x2={22}
              y2={88}
              stroke="#38BDF8"
              strokeWidth={1.1}
              strokeDasharray="2.5 2"
            />
            <Circle cx={hipX} cy={44} r={1.6} fill={inDownswing ? "#FF5A1F" : "#38BDF8"} stroke="#FFF" strokeWidth={0.5} />
            <Rect x={4} y={24} width={16.5} height={5.2} rx={1.6} fill="rgba(7,10,16,0.82)" stroke="#38BDF8" strokeWidth={0.4} />
            <SvgText x={12.2} y={27.5} textAnchor="middle" fill="#E0F2FE" fontSize={2.6} fontWeight="700">
              Bassin
            </SvgText>
          </>
        )}

        {marks.shaftPlane && (
          <>
            <Polygon points="64.5,88.5 25,14.5 39,14.5" fill="rgba(56,189,248,0.11)" />
            <Line x1={64.5} y1={88.5} x2={25} y2={14.5} stroke="#38BDF8" strokeWidth={1.0} />
            <Line x1={64.5} y1={88.5} x2={39} y2={14.5} stroke="#93C5FD" strokeWidth={0.75} strokeDasharray="2.2 2" />
          </>
        )}

        {marks.clubArc && (
          <>
            <Path
              d="M 64.5 88.5 Q 46 60 35 35 Q 29 18 26 6"
              fill="none"
              stroke="#38BDF8"
              strokeWidth={1.5}
              strokeLinecap="round"
            />
            {inDownswing && (
              <Path
                d="M 26 6 Q 40 36 54 66 Q 62 82 66.5 85"
                fill="none"
                stroke="#FF5A1F"
                strokeWidth={1.7}
                strokeLinecap="round"
              />
            )}
            {atImpact && <Circle cx={65.5} cy={84.5} r={2.3} fill="#FF5A1F" stroke="#FFF" strokeWidth={0.6} />}
          </>
        )}

        {marks.headCircle && (
          <>
            <Circle cx={52} cy={14} r={8.0} fill="none" stroke="#38BDF8" strokeWidth={1.1} />
            <Circle cx={51.5} cy={14.6} r={1.3} fill="#FF5A1F" stroke="#FFF" strokeWidth={0.4} />
          </>
        )}

        {marks.spineLine && (
          <>
            <Line x1={29.5} y1={39} x2={45} y2={16} stroke="#F8FAFC" strokeWidth={1.2} strokeLinecap="round" />
            <Rect x={32} y={24} width={10.5} height={5} rx={1.4} fill="rgba(7,10,16,0.84)" stroke="#F8FAFC" strokeWidth={0.35} />
            <SvgText x={37.2} y={27.5} textAnchor="middle" fill="#F8FAFC" fontSize={2.7} fontWeight="700">
              {spineDeg}°
            </SvgText>
          </>
        )}

        {marks.handPath && (
          <>
            <Path d="M 46 54 Q 36 45 31 28 Q 29 18 32 10" fill="none" stroke="#93C5FD" strokeWidth={1.1} strokeDasharray="2.4 1.5" />
            <Path d="M 32 10 Q 37 28 45 48 Q 49 54 53 47" fill="none" stroke="#FDBA74" strokeWidth={1.2} />
          </>
        )}

        {marks.handLineP1 && (
          <>
            <Line x1={46} y1={20} x2={46} y2={85} stroke="#CBD5E1" strokeWidth={0.8} strokeDasharray="1.8 2" />
            <Circle cx={46} cy={54} r={1.5} fill="none" stroke="#CBD5E1" strokeWidth={0.7} />
          </>
        )}

        {marks.alignmentP1 && (
          <>
            <Line x1={25} y1={86} x2={46} y2={77} stroke="#38BDF8" strokeWidth={1.2} strokeLinecap="round" />
            <Line x1={36} y1={21} x2={50} y2={17} stroke="#38BDF8" strokeWidth={1.0} strokeDasharray="2 1.5" />
          </>
        )}
      </Svg>
    );
  }

  // Face-On 10 non-destructive marks
  return (
    <Svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      pointerEvents="none"
    >
      {(marks.leadWall || marks.swayBox) && (
        <>
          <Line x1={63} y1={20} x2={63} y2={89} stroke="#38BDF8" strokeWidth={1.1} strokeDasharray="2.4 2" />
          <Line x1={59.5} y1={49} x2={63} y2={49} stroke="#FF5A1F" strokeWidth={1.2} />
          <Circle cx={59.5} cy={49} r={1.5} fill="#FF5A1F" stroke="#FFF" strokeWidth={0.45} />
          <Rect x={65} y={21} width={23} height={5.2} rx={1.6} fill="rgba(7,10,16,0.82)" stroke="#38BDF8" strokeWidth={0.4} />
          <SvgText x={76.5} y={24.6} textAnchor="middle" fill="#E0F2FE" fontSize={2.5} fontWeight="700">
            {marks.swayBox ? "Sway Box" : "Mur pied avant"}
          </SvgText>
        </>
      )}

      {marks.swayBox && (
        <>
          <Rect x={42} y={20} width={21} height={69} fill="rgba(56,189,248,0.08)" />
          <Line x1={42} y1={20} x2={42} y2={89} stroke="#38BDF8" strokeWidth={0.95} strokeDasharray="2.4 2" />
        </>
      )}

      {marks.clubArc && (
        <>
          <Path d="M 53 92 Q 18 80 15 44 Q 18 14 54 11 Q 72 10 83 12" fill="none" stroke="#38BDF8" strokeWidth={1.4} />
          {inDownswing && (
            <Path d="M 52 13 Q 21 34 22 68 Q 34 90 61 88 Q 78 82 86 64" fill="none" stroke="#FF5A1F" strokeWidth={1.6} />
          )}
        </>
      )}

      {marks.shaftLean && (
        <>
          <Line x1={58.5} y1={49} x2={62.2} y2={86.5} stroke="#FF5A1F" strokeWidth={1.35} opacity={atImpact ? 1 : 0.45} />
          <Line x1={58.5} y1={49} x2={53.7} y2={86.5} stroke="#38BDF8" strokeWidth={0.9} strokeDasharray="2 2" opacity={atImpact ? 0.9 : 0.35} />
          {atImpact && (
            <>
              <Rect x={64} y={65} width={22} height={5.2} rx={1.6} fill="rgba(7,10,16,0.84)" stroke="#FF5A1F" strokeWidth={0.45} />
              <SvgText x={75} y={68.5} textAnchor="middle" fill="#FFEDD5" fontSize={2.5} fontWeight="700">
                Shaft Lean +2°
              </SvgText>
            </>
          )}
        </>
      )}

      {marks.headCircle && (
        <>
          <Circle cx={51} cy={14} r={8.0} fill="none" stroke="#38BDF8" strokeWidth={1.1} />
          <Circle cx={51.2} cy={14.5} r={1.3} fill="#FF5A1F" stroke="#FFF" strokeWidth={0.4} />
        </>
      )}

      {marks.spineLine && <Line x1={50.5} y1={43} x2={51.5} y2={20} stroke="#F8FAFC" strokeWidth={1.15} />}

      {marks.shoulderHipTilt && (
        <>
          <Line x1={41} y1={25} x2={62} y2={19} stroke="#38BDF8" strokeWidth={1.2} />
          <Line x1={44} y1={47} x2={63} y2={42} stroke="#FDBA74" strokeWidth={1.2} />
        </>
      )}

      {marks.ballLineP1 && (
        <>
          <Line x1={53} y1={22} x2={53} y2={94} stroke="#F8FAFC" strokeWidth={0.8} strokeDasharray="1.8 2" />
          <Circle cx={53} cy={94} r={1.5} fill="none" stroke="#F8FAFC" strokeWidth={0.7} />
        </>
      )}

      {marks.lagAngle && (
        <Path d="M 60 36 L 58.5 49 L 62.5 73" fill="none" stroke="#FDBA74" strokeWidth={1.15} />
      )}

      {marks.leadArmExt && (
        <>
          <Line x1={60.5} y1={22} x2={60.5} y2={36} stroke="#38BDF8" strokeWidth={1.3} />
          <Line x1={60.5} y1={36} x2={58.5} y2={49} stroke="#38BDF8" strokeWidth={1.3} />
          <Circle cx={60.5} cy={36} r={1.5} fill="#38BDF8" stroke="#FFF" strokeWidth={0.45} />
        </>
      )}
    </Svg>
  );
}

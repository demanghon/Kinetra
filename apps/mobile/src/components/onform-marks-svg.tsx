import React from "react";
import { StyleSheet } from "react-native";
import Svg, { Circle, Line, Path, Polygon, Rect, Text as SvgText } from "react-native-svg";
import type {
  CameraAngle,
  RealMediaPipeFrame,
  RealMediaPipeVideoData,
} from "../domain/metric-catalog.ts";
import type { MarksState } from "../domain/marks-catalog.ts";

function findNearestFrame(
  frames: RealMediaPipeFrame[] | undefined,
  t: number
): RealMediaPipeFrame | null {
  if (!frames || frames.length === 0) return null;
  let best = frames[0];
  let bestDiff = Math.abs(best.t - t);
  for (let i = 1; i < frames.length; i++) {
    const d = Math.abs(frames[i].t - t);
    if (d < bestDiff) {
      bestDiff = d;
      best = frames[i];
    }
  }
  return best;
}

/**
 * Non-destructive OnForm-style 2D Vector Marks Overlay (Zero 3D skeleton).
 *
 * Uses a proportional viewBox `0 0 100 ${vbH}` (`vbH = 100 / aspectRatio`)
 * so that circles are ALWAYS perfect circles, labels are NEVER vertically stretched,
 * and every mark sits strictly inside the exact fitted video rectangle!
 */
export function OnFormMarksSvg({
  angle,
  marks,
  visible,
  phase,
  currentTime = 4.23,
  aspectRatio = 1,
  realMp = null,
  shaftLeanDeg = 2,
}: {
  angle: CameraAngle;
  marks: MarksState;
  visible: boolean;
  phase: number;
  currentTime?: number;
  aspectRatio?: number;
  realMp?: RealMediaPipeVideoData | null;
  shaftLeanDeg?: number;
}) {
  if (!visible) return null;

  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.25 && aspectRatio < 4 ? aspectRatio : 1;
  const vbW = 100;
  const vbH = 100 / safeAspect;
  // Convert normalized 0..100 coordinates into proportional SVG units
  const px = (xPct: number) => xPct;
  const py = (yPct: number) => (yPct / 100) * vbH;
  const toPath = (pts: [number, number][]) =>
    pts.length >= 2
      ? pts.map((p, i) => `${i === 0 ? "M" : "L"} ${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join(" ")
      : "";

  const isFace = angle === "face_on";
  const rf = findNearestFrame(realMp?.frames, currentTime);
  const anc = realMp?.anchors ?? null;
  const impactT = realMp?.phases_s?.P7 ?? 4.23;
  const p4T = realMp?.phases_s?.P4 ?? 3.6;
  const atImpact = realMp ? Math.abs(currentTime - impactT) <= 0.14 : phase === 7;
  const inDownswing = realMp ? currentTime >= p4T : phase >= 5;

  // Uniform visual sizing independent of aspect ratio
  const headR = Math.min(8.2, vbH * 0.082);

  if (!isFace) {
    const tushX = anc ? anc.tush_line_x : 22;
    const hipNowX = rf ? Math.min(rf.l_hip[0], rf.r_hip[0]) - 4.0 : inDownswing ? 24.0 : 22.0;
    const hipNowY = rf ? rf.hip_mid[1] : 44;

    const head0X = anc ? anc.head_p1[0] : 52;
    const head0Y = anc ? anc.head_p1[1] : 14;
    const headNowX = rf ? rf.head[0] : head0X;
    const headNowY = rf ? rf.head[1] : head0Y;

    const hipMidX = rf ? rf.hip_mid[0] : 29.5;
    const hipMidY = rf ? rf.hip_mid[1] : 39;
    const shMidX = rf ? rf.sh_mid[0] : 45;
    const shMidY = rf ? rf.sh_mid[1] : 16;
    const spineDeg = Math.round(
      Math.abs((Math.atan2(px(shMidX) - px(hipMidX), Math.max(1, py(hipMidY) - py(shMidY))) * 180) / Math.PI)
    );

    const h1X = anc ? anc.hands_p1[0] : 46;
    const h1Y = anc ? anc.hands_p1[1] : 54;
    const f0 = anc ? anc.feet_p1[0] : [25, 86];
    const f1 = anc ? anc.feet_p1[1] : [46, 77];
    const s0 = anc ? anc.shoulders_p1[0] : [36, 21];
    const s1 = anc ? anc.shoulders_p1[1] : [50, 17];

    const backPath =
      realMp && realMp.hand_path_back.length >= 2
        ? toPath(realMp.hand_path_back)
        : `M ${px(46)} ${py(54)} Q ${px(36)} ${py(45)} ${px(31)} ${py(28)} Q ${px(29)} ${py(18)} ${px(32)} ${py(10)}`;
    const downPath =
      realMp && realMp.hand_path_down.length >= 2
        ? toPath(realMp.hand_path_down)
        : `M ${px(32)} ${py(10)} Q ${px(37)} ${py(28)} ${px(45)} ${py(48)} Q ${px(49)} ${py(54)} ${px(53)} ${py(47)}`;

    return (
      <Svg
        viewBox={`0 0 ${vbW} ${vbH.toFixed(2)}`}
        preserveAspectRatio="xMidYMid meet"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        {marks.tushLine && (
          <>
            <Line
              x1={px(tushX)}
              y1={py(25)}
              x2={px(tushX)}
              y2={py(88)}
              stroke="#38BDF8"
              strokeWidth={1.0}
              strokeDasharray="2.5 2"
            />
            <Circle
              cx={px(hipNowX)}
              cy={py(hipNowY)}
              r={1.6}
              fill={inDownswing ? "#FF5A1F" : "#38BDF8"}
              stroke="#FFFFFF"
              strokeWidth={0.5}
            />
            <Rect
              x={Math.max(2, px(tushX) - 18)}
              y={py(23)}
              width={16}
              height={5.2}
              rx={1.5}
              fill="rgba(7,10,16,0.82)"
              stroke="#38BDF8"
              strokeWidth={0.4}
            />
            <SvgText
              x={Math.max(2, px(tushX) - 18) + 8}
              y={py(23) + 3.5}
              textAnchor="middle"
              fill="#E0F2FE"
              fontSize={2.6}
              fontWeight="700"
            >
              Bassin
            </SvgText>
          </>
        )}

        {marks.shaftPlane && realMp?.shaft_plane_p1 ? (
          // REQ-SYNC-013 — real address shaft line from the golfer's club (length + lie) at the
          // height-derived scale, extended through the hands; dashed line through the shoulders.
          (() => {
            const sp = realMp.shaft_plane_p1;
            const [cx, cy] = sp.club_head;
            const [hx, hy] = sp.hands;
            const [sx, sy] = sp.shoulder;
            const ext = (ax: number, ay: number, bx: number, by: number) => {
              // extend the ray club_head → (bx, by) up to the top of the frame
              const t = by - ay !== 0 ? (0 - ay) / (by - ay) : 1;
              return [ax + (bx - ax) * Math.max(1, t), ay + (by - ay) * Math.max(1, t)] as const;
            };
            const [tx1, ty1] = ext(cx, cy, hx, hy);
            const [tx2, ty2] = ext(cx, cy, sx, sy);
            return (
              <>
                <Polygon
                  points={`${px(cx)},${py(cy)} ${px(tx1)},${py(ty1)} ${px(tx2)},${py(ty2)}`}
                  fill="rgba(56,189,248,0.11)"
                />
                <Line x1={px(cx)} y1={py(cy)} x2={px(tx1)} y2={py(ty1)} stroke="#38BDF8" strokeWidth={0.95} />
                <Line
                  x1={px(cx)}
                  y1={py(cy)}
                  x2={px(tx2)}
                  y2={py(ty2)}
                  stroke="#93C5FD"
                  strokeWidth={0.7}
                  strokeDasharray="2.2 2"
                />
                <Line x1={px(hx)} y1={py(hy)} x2={px(cx)} y2={py(cy)} stroke="#F8FAFC" strokeWidth={0.6} />
              </>
            );
          })()
        ) : marks.shaftPlane && !realMp ? (
          // Demo videos without analysis: illustrative geometry only.
          <>
            <Polygon
              points={`${px(64.5)},${py(88.5)} ${px(25)},${py(14.5)} ${px(39)},${py(14.5)}`}
              fill="rgba(56,189,248,0.11)"
            />
            <Line
              x1={px(64.5)}
              y1={py(88.5)}
              x2={px(25)}
              y2={py(14.5)}
              stroke="#38BDF8"
              strokeWidth={0.95}
            />
            <Line
              x1={px(64.5)}
              y1={py(88.5)}
              x2={px(39)}
              y2={py(14.5)}
              stroke="#93C5FD"
              strokeWidth={0.7}
              strokeDasharray="2.2 2"
            />
          </>
        ) : null}

        {marks.clubArc && (
          <>
            <Path
              d={`M ${px(64.5)} ${py(88.5)} Q ${px(46)} ${py(60)} ${px(35)} ${py(35)} Q ${px(29)} ${py(18)} ${px(26)} ${py(7)}`}
              fill="none"
              stroke="#38BDF8"
              strokeWidth={1.35}
              strokeLinecap="round"
            />
            {inDownswing && (
              <Path
                d={`M ${px(26)} ${py(7)} Q ${px(40)} ${py(36)} ${px(54)} ${py(66)} Q ${px(62)} ${py(82)} ${px(66.5)} ${py(85)}`}
                fill="none"
                stroke="#FF5A1F"
                strokeWidth={1.55}
                strokeLinecap="round"
              />
            )}
            {atImpact && (
              <Circle cx={px(65.5)} cy={py(84.5)} r={2.2} fill="#FF5A1F" stroke="#FFFFFF" strokeWidth={0.6} />
            )}
          </>
        )}

        {marks.headCircle && (
          <>
            <Circle cx={px(head0X)} cy={py(head0Y)} r={headR} fill="none" stroke="#38BDF8" strokeWidth={1.05} />
            <Circle cx={px(headNowX)} cy={py(headNowY)} r={1.35} fill="#FF5A1F" stroke="#FFFFFF" strokeWidth={0.45} />
          </>
        )}

        {marks.spineLine && (
          <>
            <Line
              x1={px(hipMidX)}
              y1={py(hipMidY)}
              x2={px(shMidX)}
              y2={py(shMidY)}
              stroke="#F8FAFC"
              strokeWidth={1.15}
              strokeLinecap="round"
            />
            <Rect
              x={(px(hipMidX) + px(shMidX)) / 2 - 5.2}
              y={(py(hipMidY) + py(shMidY)) / 2 - 2.6}
              width={10.4}
              height={5.0}
              rx={1.4}
              fill="rgba(7,10,16,0.85)"
              stroke="#F8FAFC"
              strokeWidth={0.35}
            />
            <SvgText
              x={(px(hipMidX) + px(shMidX)) / 2}
              y={(py(hipMidY) + py(shMidY)) / 2 + 0.9}
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize={2.6}
              fontWeight="700"
            >
              {spineDeg}°
            </SvgText>
          </>
        )}

        {marks.handPath && (
          <>
            <Path d={backPath} fill="none" stroke="#93C5FD" strokeWidth={1.05} strokeDasharray="2.4 1.5" />
            <Path d={downPath} fill="none" stroke="#FDBA74" strokeWidth={1.2} />
            {rf && (
              <Circle cx={px(rf.hands[0])} cy={py(rf.hands[1])} r={1.55} fill="#FF5A1F" stroke="#FFFFFF" strokeWidth={0.45} />
            )}
          </>
        )}

        {marks.handLineP1 && (
          <>
            <Line x1={px(h1X)} y1={py(20)} x2={px(h1X)} y2={py(86)} stroke="#CBD5E1" strokeWidth={0.8} strokeDasharray="1.8 2" />
            <Circle cx={px(h1X)} cy={py(h1Y)} r={1.5} fill="none" stroke="#CBD5E1" strokeWidth={0.7} />
          </>
        )}

        {marks.alignmentP1 && (
          <>
            <Line x1={px(f0[0])} y1={py(f0[1])} x2={px(f1[0])} y2={py(f1[1])} stroke="#38BDF8" strokeWidth={1.15} strokeLinecap="round" />
            <Line x1={px(s0[0])} y1={py(s0[1])} x2={px(s1[0])} y2={py(s1[1])} stroke="#38BDF8" strokeWidth={1.0} strokeDasharray="2 1.5" />
          </>
        )}
      </Svg>
    );
  }

  // Face-On: 10 non-destructive proportional marks
  const lwX = anc ? anc.lead_wall_x : 63;
  const thX = anc ? anc.trail_hip_x : 42;
  const lHipX = rf ? rf.l_hip[0] : 59.5;
  const lHipY = rf ? rf.l_hip[1] : 49;
  const head0X = anc ? anc.head_p1[0] : 51;
  const head0Y = anc ? anc.head_p1[1] : 14;
  const headNowX = rf ? rf.head[0] : head0X;
  const headNowY = rf ? rf.head[1] : head0Y;
  const handsX = rf ? rf.hands[0] : 58.5;
  const handsY = rf ? rf.hands[1] : 49;
  const rSh = rf ? rf.r_sh : [41, 25];
  const lSh = rf ? rf.l_sh : [62, 19];
  const rHip = rf ? rf.r_hip : [44, 47];
  const lHip = rf ? rf.l_hip : [63, 42];
  const lElb = rf ? rf.l_elb : [60.5, 36];
  const lWri = rf ? rf.l_wri : [58.5, 49];

  return (
    <Svg
      viewBox={`0 0 ${vbW} ${vbH.toFixed(2)}`}
      preserveAspectRatio="xMidYMid meet"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      {(marks.leadWall || marks.swayBox) && (
        <>
          <Line x1={px(lwX)} y1={py(20)} x2={px(lwX)} y2={py(90)} stroke="#38BDF8" strokeWidth={1.0} strokeDasharray="2.4 2" />
          <Line x1={px(lHipX)} y1={py(lHipY)} x2={px(lwX)} y2={py(lHipY)} stroke="#FF5A1F" strokeWidth={1.2} />
          <Circle cx={px(lHipX)} cy={py(lHipY)} r={1.55} fill="#FF5A1F" stroke="#FFFFFF" strokeWidth={0.45} />
          <Rect
            x={Math.min(75, px(lwX) + 2)}
            y={py(20)}
            width={22.5}
            height={5.2}
            rx={1.5}
            fill="rgba(7,10,16,0.82)"
            stroke="#38BDF8"
            strokeWidth={0.4}
          />
          <SvgText
            x={Math.min(75, px(lwX) + 2) + 11.2}
            y={py(20) + 3.5}
            textAnchor="middle"
            fill="#E0F2FE"
            fontSize={2.45}
            fontWeight="700"
          >
            {marks.swayBox ? "Sway Box" : "Mur pied avant"}
          </SvgText>
        </>
      )}

      {marks.swayBox && (
        <>
          <Rect
            x={Math.min(px(thX), px(lwX))}
            y={py(20)}
            width={Math.abs(px(lwX) - px(thX))}
            height={py(70)}
            fill="rgba(56,189,248,0.08)"
          />
          <Line x1={px(thX)} y1={py(20)} x2={px(thX)} y2={py(90)} stroke="#38BDF8" strokeWidth={0.9} strokeDasharray="2.4 2" />
        </>
      )}

      {marks.clubArc && (
        <>
          <Path
            d={`M ${px(53)} ${py(92)} Q ${px(18)} ${py(80)} ${px(15)} ${py(44)} Q ${px(18)} ${py(14)} ${px(54)} ${py(11)} Q ${px(72)} ${py(10)} ${px(83)} ${py(12)}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={1.35}
          />
          {inDownswing && (
            <Path
              d={`M ${px(52)} ${py(13)} Q ${px(21)} ${py(34)} ${px(22)} ${py(68)} Q ${px(34)} ${py(90)} ${px(61)} ${py(88)} Q ${px(78)} ${py(82)} ${px(86)} ${py(64)}`}
              fill="none"
              stroke="#FF5A1F"
              strokeWidth={1.55}
            />
          )}
        </>
      )}

      {marks.shaftLean && (
        <>
          <Line
            x1={px(handsX)}
            y1={py(handsY)}
            x2={px(handsX + 3.7)}
            y2={py(86.5)}
            stroke="#FF5A1F"
            strokeWidth={1.3}
            opacity={atImpact ? 1 : 0.45}
          />
          <Line
            x1={px(handsX)}
            y1={py(handsY)}
            x2={px(handsX - 4.8)}
            y2={py(86.5)}
            stroke="#38BDF8"
            strokeWidth={0.85}
            strokeDasharray="2 2"
            opacity={atImpact ? 0.9 : 0.35}
          />
          {atImpact && (
            <>
              <Rect
                x={Math.min(76, px(handsX) + 5)}
                y={py(65)}
                width={22}
                height={5.2}
                rx={1.5}
                fill="rgba(7,10,16,0.84)"
                stroke="#FF5A1F"
                strokeWidth={0.45}
              />
              <SvgText
                x={Math.min(76, px(handsX) + 5) + 11}
                y={py(65) + 3.5}
                textAnchor="middle"
                fill="#FFEDD5"
                fontSize={2.45}
                fontWeight="700"
              >
                {`Shaft Lean ${shaftLeanDeg >= 0 ? "+" : ""}${shaftLeanDeg}°`}
              </SvgText>
            </>
          )}
        </>
      )}

      {marks.headCircle && (
        <>
          <Circle cx={px(head0X)} cy={py(head0Y)} r={headR} fill="none" stroke="#38BDF8" strokeWidth={1.05} />
          <Circle cx={px(headNowX)} cy={py(headNowY)} r={1.35} fill="#FF5A1F" stroke="#FFFFFF" strokeWidth={0.45} />
        </>
      )}

      {marks.spineLine && (
        <Line
          x1={px(rf ? rf.hip_mid[0] : 50.5)}
          y1={py(rf ? rf.hip_mid[1] : 43)}
          x2={px(rf ? rf.sh_mid[0] : 51.5)}
          y2={py(rf ? rf.sh_mid[1] : 20)}
          stroke="#F8FAFC"
          strokeWidth={1.15}
        />
      )}

      {marks.shoulderHipTilt && (
        <>
          <Line x1={px(rSh[0])} y1={py(rSh[1])} x2={px(lSh[0])} y2={py(lSh[1])} stroke="#38BDF8" strokeWidth={1.15} />
          <Line x1={px(rHip[0])} y1={py(rHip[1])} x2={px(lHip[0])} y2={py(lHip[1])} stroke="#FDBA74" strokeWidth={1.15} />
        </>
      )}

      {marks.ballLineP1 && (
        <>
          <Line x1={px(53)} y1={py(22)} x2={px(53)} y2={py(94)} stroke="#F8FAFC" strokeWidth={0.8} strokeDasharray="1.8 2" />
          <Circle cx={px(53)} cy={py(94)} r={1.5} fill="none" stroke="#F8FAFC" strokeWidth={0.7} />
        </>
      )}

      {marks.lagAngle && (
        <Path
          d={`M ${px(lElb[0])} ${py(lElb[1])} L ${px(lWri[0])} ${py(lWri[1])} L ${px(lWri[0] + 4)} ${py(lWri[1] + 24)}`}
          fill="none"
          stroke="#FDBA74"
          strokeWidth={1.1}
        />
      )}

      {marks.leadArmExt && (
        <>
          <Line x1={px(lSh[0])} y1={py(lSh[1])} x2={px(lElb[0])} y2={py(lElb[1])} stroke="#38BDF8" strokeWidth={1.25} />
          <Line x1={px(lElb[0])} y1={py(lElb[1])} x2={px(lWri[0])} y2={py(lWri[1])} stroke="#38BDF8" strokeWidth={1.25} />
          <Circle cx={px(lElb[0])} cy={py(lElb[1])} r={1.5} fill="#38BDF8" stroke="#FFFFFF" strokeWidth={0.45} />
        </>
      )}
    </Svg>
  );
}

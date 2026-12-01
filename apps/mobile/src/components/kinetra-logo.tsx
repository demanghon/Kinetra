import Svg, { Circle, G, Line, Path } from "react-native-svg";

// Kinetra lockup: the "arc monoligne" mark stands in for the K, followed by
// "inetra" set in Space Grotesk Medium and outlined to paths (no runtime font).
// Source SVGs: assets/brand/kinetra-lockup*.svg.
const INETRA_D =
  "M7.6 70V20.7H17.9V70ZM12.8 14Q9.8 14 7.75 12.05Q5.7 10.1 5.7 7Q5.7 3.9 7.75 1.95Q9.8 0 12.8 0Q15.9 0 17.9 1.95Q19.9 3.9 19.9 7Q19.9 10.1 17.9 12.05Q15.9 14 12.8 14ZM34.2 70V20.7H44.3V28.1H45.9Q47.3 25.1 50.9 22.5Q54.5 19.9 61.6 19.9Q67.2 19.9 71.55 22.4Q75.9 24.9 78.4 29.45Q80.9 34 80.9 40.4V70H70.6V41.2Q70.6 34.8 67.4 31.75Q64.2 28.7 58.6 28.7Q52.2 28.7 48.35 32.9Q44.5 37.1 44.5 45.1V70ZM119.3 71.4Q111.8 71.4 106.2 68.25Q100.6 65.1 97.45 59.35Q94.3 53.6 94.3 46V44.8Q94.3 37.1 97.4 31.35Q100.5 25.6 106.05 22.45Q111.6 19.3 118.9 19.3Q126 19.3 131.35 22.45Q136.7 25.6 139.7 31.2Q142.7 36.8 142.7 44.3V48.2H104.8Q105 54.7 109.15 58.55Q113.3 62.4 119.5 62.4Q125.3 62.4 128.25 59.8Q131.2 57.2 132.8 53.8L141.3 58.2Q139.9 61 137.25 64.1Q134.6 67.2 130.3 69.3Q126 71.4 119.3 71.4ZM104.9 40.3H132.2Q131.8 34.7 128.2 31.55Q124.6 28.4 118.8 28.4Q113 28.4 109.35 31.55Q105.7 34.7 104.9 40.3ZM174.6 70Q170.1 70 167.45 67.3Q164.8 64.6 164.8 60.1V29.4H151.2V20.7H164.8V4.4H175.1V20.7H189.8V29.4H175.1V58.3Q175.1 61.3 177.9 61.3H188.2V70ZM202.9 70V20.7H213V26.5H214.6Q215.8 23.4 218.45 21.95Q221.1 20.5 225 20.5H230.9V29.8H224.6Q219.6 29.8 216.4 32.55Q213.2 35.3 213.2 41V70ZM257.9 71.4Q252.6 71.4 248.45 69.6Q244.3 67.8 241.85 64.3Q239.4 60.8 239.4 55.8Q239.4 50.7 241.85 47.35Q244.3 44 248.55 42.3Q252.8 40.6 258.2 40.6H273.2V37.4Q273.2 33.1 270.6 30.5Q268 27.9 262.6 27.9Q257.3 27.9 254.5 30.4Q251.7 32.9 250.8 36.9L241.2 33.8Q242.4 29.8 245.05 26.55Q247.7 23.3 252.1 21.3Q256.5 19.3 262.7 19.3Q272.3 19.3 277.8 24.2Q283.3 29.1 283.3 38.1V58.4Q283.3 61.4 286.1 61.4H290.3V70H282.6Q279.1 70 276.9 68.2Q274.7 66.4 274.7 63.3V63H273.2Q272.4 64.5 270.8 66.5Q269.2 68.5 266.1 69.95Q263 71.4 257.9 71.4ZM259.4 62.9Q265.6 62.9 269.4 59.35Q273.2 55.8 273.2 49.6V48.6H258.8Q254.7 48.6 252.2 50.35Q249.7 52.1 249.7 55.5Q249.7 58.9 252.3 60.9Q254.9 62.9 259.4 62.9Z";

const VIEW_W = 371.17;
const VIEW_H = 90;

type Props = {
  /** Rendered height in dp; width follows the aspect ratio. */
  height?: number;
  tone?: "dark" | "light";
};

export function KinetraLogo({ height = 26, tone = "light" }: Props) {
  const onDark = tone === "dark";
  const ink = onDark ? "#F8FAFC" : "#0B111C";
  const accent = onDark ? "#38BDF8" : "#2563EB";
  return (
    <Svg
      width={(height * VIEW_W) / VIEW_H}
      height={height}
      viewBox="-4 -10 371.17 90"
      accessibilityRole="image"
      accessibilityLabel="Kinetra"
    >
      <G transform="translate(-30.33 -23.33) scale(1.1667)">
        <Line x1={30} y1={20} x2={30} y2={80} stroke={ink} strokeWidth={8.0} strokeLinecap="round" />
        <Path
          d="M77 20 C 58 26, 42 38, 37 50 C 46 60, 56 70, 63 80"
          fill="none"
          stroke={accent}
          strokeWidth={8.0}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={71.5} cy={80} r={5.2} fill="#FF5A1F" />
      </G>
      <Path transform="translate(70.47 0)" fill={ink} d={INETRA_D} />
    </Svg>
  );
}

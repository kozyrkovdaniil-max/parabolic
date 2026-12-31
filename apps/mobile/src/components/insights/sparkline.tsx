import Svg, { Circle, Path } from 'react-native-svg';

/** A tiny trend line for a list row. Gaps are skipped, not drawn as zero. Decorative: the row says the numbers. */
export function Sparkline({ values, color, width = 56, height = 22, dot = false }: { values: (number | undefined)[]; color: string; width?: number; height?: number; /** Marks the last reading. */ dot?: boolean }) {
  const pts = values.map((v, i) => (v == null ? null : [i, v] as const)).filter((p): p is readonly [number, number] => p != null);
  if (pts.length < 2) return <Svg width={width} height={height} />;
  const lo = Math.min(...pts.map(p => p[1]));
  const hi = Math.max(...pts.map(p => p[1]));
  const span = hi - lo || 1;
  const pad = 3;
  const at = pts.map(([i, v]) => [pad + (i / (values.length - 1)) * (width - pad * 2), height - pad - ((v - lo) / span) * (height - pad * 2)] as const);
  const d = at.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const end = at[at.length - 1]!;
  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={d} fill="none" stroke={color} strokeWidth={dot ? 1.6 : 2} strokeLinecap="round" strokeLinejoin="round" />
      {dot && <Circle cx={end[0]} cy={end[1]} r={3} fill="#FFFFFF" />}
    </Svg>
  );
}

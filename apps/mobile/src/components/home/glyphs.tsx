import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { paper } from '@/design/paper-tokens';

/** Glyphs drawn to match the mockup. Replace with exported Figma icons when the file is connected. */

export function SunGlyph({ size = 35, color = paper.color.textPrimary }: { size?: number; color?: string }) {
  const c = 12;
  const rays = Array.from({ length: 8 }).map((_, i) => {
    const a = (i * Math.PI) / 4;
    return { x1: c + 7.4 * Math.cos(a), y1: c + 7.4 * Math.sin(a), x2: c + 11 * Math.cos(a), y2: c + 11 * Math.sin(a) };
  });
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={c} cy={c} r={4.6} stroke={color} strokeWidth={1.8} fill="none" />
      {rays.map((r, i) => <Line key={i} {...r} stroke={color} strokeWidth={1.8} strokeLinecap="round" />)}
    </Svg>
  );
}

export function MoonGlyph({ size = 35, color = paper.color.textPrimary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.6 6.6 0 0 0 10.5 10.5z" stroke={color} strokeWidth={1.8} strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

export function CloudGlyph({ size = 35, color = paper.color.textPrimary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 18.5h9.5a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5z" stroke={color} strokeWidth={1.8} strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

export function RainGlyph({ size = 35, color = paper.color.textPrimary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 15h9.5a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 6.6 6.1 4.5 4.5 0 0 0 7 15z" stroke={color} strokeWidth={1.8} strokeLinejoin="round" fill="none" />
      <Path d="M8.5 18.5l-1 2.2M12.5 18.5l-1 2.2M16.5 18.5l-1 2.2" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

export function LocationGlyph({ size = 14, color = paper.color.textTertiary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M20.5 3.5L3.8 10.6c-.7.3-.6 1.3.1 1.5l6.6 1.5 1.5 6.6c.2.7 1.2.8 1.5.1L20.5 3.5z" fill={color} />
    </Svg>
  );
}

/** Rounded calendar square with the count inside, as in "[2] events". */
export function CountGlyph({ n, width = 30, height = 29, color = paper.color.textPrimary }: { n: number; width?: number; height?: number; color?: string }) {
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={width} height={height} viewBox="1 1.5 22 21" preserveAspectRatio="none" style={{ position: 'absolute', width, height }}>
        <Rect x={2} y={2.5} width={20} height={19} rx={4} stroke={color} strokeWidth={1.8} fill="none" />
        <Line x1={2.5} y1={6.6} x2={21.5} y2={6.6} stroke={color} strokeWidth={1.4} />
      </Svg>
      <Text style={{ color, fontSize: Math.round(height * 0.5), fontWeight: '600', marginTop: 4, fontVariant: ['tabular-nums'] }}>{n > 99 ? '99' : n}</Text>
    </View>
  );
}

/** Person inside a viewfinder frame: meetings. */
export function MeetingGlyph({ size = 27, color = paper.color.textPrimary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="2 2 20 20" style={{ width: size, height: size }}>
      <Path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16"
        stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Circle cx={12} cy={9.6} r={2.7} stroke={color} strokeWidth={1.9} fill="none" />
      <Path d="M7.4 17.2c.8-2.3 2.6-3.4 4.6-3.4s3.8 1.1 4.6 3.4" stroke={color} strokeWidth={1.9} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

export function CheckGlyph({ size = 25, color = paper.color.textPrimary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="2 2 20 20" style={{ width: size, height: size }}>
      <Rect x={3} y={3} width={18} height={18} rx={4} stroke={color} strokeWidth={2} fill="none" />
      <Path d="M7.5 12.3l3 3 6-6.3" stroke={color} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}


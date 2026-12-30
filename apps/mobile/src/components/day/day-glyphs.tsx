import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { day } from '@/design/day-tokens';
import { paper } from '@/design/paper-tokens';

type G = { size?: number; color?: string };

export function StackGlyph({ size = 12, color = paper.color.textTertiary }: G) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 4l8 4-8 4-8-4zM4 12.5l8 4 8-4M4 16.5l8 4 8-4" stroke={color} strokeWidth={2.5} strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/**
 * Marker glyphs. Time runs down the screen and energy pushes the curve right,
 * so a rise points down-right and a dip down-left, as in the mockup.
 */
export function MarkerGlyph({ kind, size = 11, color }: { kind: 'inertia_end' | 'rise' | 'dip' | 'wind_down'; size?: number; color: string }) {
  if (kind === 'inertia_end') {
    return (
      <Svg width={size} height={size} viewBox="0 0 12 12">
        <Rect x={1} y={7} width={2} height={4} rx={0.6} fill={color} />
        <Rect x={5} y={4} width={2} height={7} rx={0.6} fill={color} />
        <Rect x={9} y={1} width={2} height={10} rx={0.6} fill={color} />
      </Svg>
    );
  }
  const d = kind === 'rise' ? 'M2.5 2.5l7 7M9.5 4.5v5h-5' : 'M9.5 2.5l-7 7M2.5 4.5v5h5';
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12">
      <Path d={d} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/* Block glyphs from Paper "Timeline / Today". */

/** Read-only: the event comes from the phone's calendar. */
export function LockGlyph({ size = 13, color = day.color.lockIcon }: G) {
  return (
    <Svg width={size} height={size * 15 / 13} viewBox="0 0 24 24" fill="none">
      <Path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M7.5 10.5h9a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2z" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** A meal. */
export function ForkGlyph({ size = 18, color = paper.color.textPrimary }: G) {
  return (
    <Svg width={size} height={size * 20 / 18} viewBox="0 0 24 24" fill="none">
      <Path d="M6 3v7a2 2 0 0 0 4 0V3M8 3v18M17 3c-2 2-3 5-3 8h3v10" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Training: a standing figure. */
export function FigureGlyph({ size = 20, color = paper.color.textPrimary }: G) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={5} r={2} stroke={color} strokeWidth={2.5} />
      <Path d="M5 9h14M12 9v6M9 21l3-6 3 6" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Six dots: this block can be picked up and moved. */
export function GripGlyph({ color = day.color.grip }: { color?: string }) {
  return (
    <Svg width={10} height={14} viewBox="0 0 10 14">
      {[2, 7, 12].flatMap(y => [2, 8].map(x => <Circle key={`${x}${y}`} cx={x} cy={y} r={1.3} fill={color} />))}
    </Svg>
  );
}

/** Done: a white disc with a dark check. */
export function CheckDiscGlyph() {
  return (
    <Svg width={22} height={22} viewBox="0 0 22 22">
      <Circle cx={11} cy={11} r={11} fill={paper.color.textPrimary} />
      <Path d="M6.4 11.4l2.9 2.9 6.3-6.6" stroke={day.color.doneCheck} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

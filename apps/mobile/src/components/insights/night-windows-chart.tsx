import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import type { SleepNight } from '@parabolic/scheduler';
import { MONTH_NAMES, addDays, toWall, type Instant } from '@parabolic/shared';
import { useChartHold } from '@/components/insights/parts/use-chart-hold';
import { holdOpacity } from '@/components/insights/parts/motion';
import { flow } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { NIGHTS_SHOWN, nightPlacement, nightAsleepSpan, nightTicks, hasAwakeTime, type Band, type NightAxis } from '@/state/insights-sleep';

/** A night is a column 10 wide; time runs down 210 pt beside a 46 pt column of hours, with the dates under it. */
const BAR = 10, LABEL = 46, PLOT_H = 210, TOP = 8, DATES_H = 34;
const LAST = NIGHTS_SHOWN - 1;
/** The middle of night `i`'s column in a chart `w` wide. */
export const nightX = (i: number, w: number) => LABEL + ((i + 0.5) * Math.max(0, w - LABEL)) / NIGHTS_SHOWN;
const minuteY = (min: number, axis: NightAxis) => TOP + ((Math.max(axis.from, Math.min(axis.to, min)) - axis.from) / (axis.to - axis.from)) * PLOT_H;

/** A night's bar as it is drawn here. Its phases start from this shape when the night opens (`NightChart`). */
export interface BarShape { top: number; height: number; width: number }
export function barShape(n: SleepNight | null, tz: string, axis: NightAxis): BarShape | null {
  const s = n && nightPlacement(n, tz, axis);
  if (!s) return null;
  const top = minuteY(s.from, axis);
  return { top, height: minuteY(s.to, axis) - top, width: BAR };
}

export interface NightWindowsChartProps {
  nights: (SleepNight | null)[];
  axis: NightAxis;
  usualOnset: Band | null;
  usualWake: Band | null;
  now: Instant;
  tz: string;
  /** The held night, or null once the finger lifts. */
  onHold(i: number | null): void;
  held: number | null;
}

/** Grows down from its bedtime, one night a moment after the other, and widens while it is held. */
function Bar({ i, x, top, height, color, grow, shared }: { i: number; x: number; top: number; height: number; color: string; grow: SharedValue<number>; shared: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, grow.get() * 1.7 - i * 0.05));
    return { opacity: holdOpacity(shared.get(), i), transform: [{ scaleY: Math.max(0.001, 1 - (1 - p) ** 3) }, { scaleX: withSpring(shared.get() === i ? 1.5 : 1, flow.wake) }] };
  }, [i]);
  return <Animated.View pointerEvents="none" style={[styles.bar, { left: x - BAR / 2, top, height, backgroundColor: color }, style]} />;
}

/**
 * The last 14 nights as columns, bedtime at the top and waking at the bottom, over a band from your usual bedtime to
 * your usual waking. A solid bar is time asleep at its true length; a faint one behind it is the longer time in bed.
 * A night with no reading is a dashed line. Hold and slide to read a night. Reduce Motion shows it finished.
 */
export function NightWindowsChart({ nights, axis, usualOnset, usualWake, now, tz, onHold, held }: NightWindowsChartProps) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  const x = useCallback((i: number) => nightX(i, w), [w]);
  const { gesture, held: shared } = useChartHold({ count: NIGHTS_SHOWN, x, onChange: onHold });
  const grow = useSharedValue(0);
  useEffect(() => { grow.set(withDelay(120, withSpring(1, flow.draw))); }, [grow]);
  const y = (min: number) => minuteY(min, axis);
  const date = (i: number) => toWall(addDays(now, i - LAST, tz), tz);

  return (
    <GestureDetector gesture={gesture}>
      <View onLayout={onLayout} style={{ height: TOP + PLOT_H + DATES_H }}>
        {w > 0 && (
          <>
            <Svg width={w} height={TOP + PLOT_H + DATES_H} style={StyleSheet.absoluteFill}>
              {usualOnset && usualWake ? <Rect x={LABEL - 4} y={y(usualOnset.lo)} width={w - LABEL + 4} height={Math.max(2, y(usualWake.hi) - y(usualOnset.lo))} rx={8} fill="#2F7CE8" fillOpacity={0.13} /> : null}
              {nightTicks(axis).map(t => <Line key={`l${t.at}`} x1={LABEL - 4} x2={w} y1={y(t.at)} y2={y(t.at)} stroke="#A0BEF0" strokeOpacity={0.1} />)}
              {nightTicks(axis).map(t => <SvgText key={t.at} x={0} y={y(t.at) + 4} fontSize={12} fill={INK}>{t.label}</SvgText>)}
              <SvgText x={0} y={TOP + PLOT_H + 24} fontSize={12} fill={INK}>{MONTH_NAMES[date(LAST).month - 1]!.slice(0, 3)}</SvgText>
              {[0, 7, LAST].map(i => <SvgText key={i} x={x(i)} y={TOP + PLOT_H + 24} textAnchor="middle" fontSize={12} fill={INK}>{date(i).day}</SvgText>)}
              {nights.map((n, i) => (n ? null : <Line key={i} x1={x(i)} x2={x(i)} y1={TOP + 12} y2={TOP + PLOT_H - 12} stroke={paper.color.textTertiary} strokeOpacity={0.45} strokeLinecap="round" strokeDasharray="2 6" />))}
            </Svg>
            {nights.map((n, i) => {
              const shape = barShape(n, tz, axis);
              if (!n || !shape) return null;
              const a = nightAsleepSpan(n, tz, axis);
              const asleep = a && hasAwakeTime(n) ? y(a.to) - y(a.from) : shape.height;
              const color = held === i || (i === LAST && held == null) ? '#FFFFFF' : '#4796F0';
              return (
                <View key={i} pointerEvents="none" style={StyleSheet.absoluteFill}>
                  {hasAwakeTime(n) && <Bar i={i} x={x(i)} top={shape.top} height={shape.height} color="#4796F040" grow={grow} shared={shared} />}
                  <Bar i={i} x={x(i)} top={shape.top} height={asleep} color={color} grow={grow} shared={shared} />
                </View>
              );
            })}
          </>
        )}
      </View>
    </GestureDetector>
  );
}

const INK = '#9FB0CD';
const styles = StyleSheet.create({ bar: { position: 'absolute', width: BAR, borderRadius: BAR / 2, transformOrigin: 'top' } });

import { useCallback, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import type { SleepNight } from '@parabolic/scheduler';
import type { Instant } from '@parabolic/shared';
import { useChartHold } from '@/components/insights/parts/use-chart-hold';
import { holdOpacity } from '@/components/insights/parts/motion';
import { paper } from '@/design/paper-tokens';
import { NIGHTS_SHOWN, nightShort, nightPlacement, nightAsleepSpan, nightTicks, hasAwakeTime, type Band, type NightAxis } from '@/state/insights-sleep';

/** Geometry from the "Sleep" frame: rows 17 tall, bars 9 tall with radius 4, a 44 wide label column, a 22 tall time axis. */
const ROW = 17, BAR = 9, BAR_TOP = 4, LABEL = 44, AXIS_H = 22;
const PLOT_H = ROW * NIGHTS_SHOWN;
const rowX = (i: number) => i * ROW + ROW / 2;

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

function Bar({ i, held, shared, left, width, color, faint }: { i: number; held: number | null; shared: ReturnType<typeof useChartHold>['held']; left: number; width: number; color: string; faint?: boolean }) {
  return (
    <HeldView i={i} shared={shared} style={[styles.bar, { top: i * ROW + BAR_TOP, left, width, backgroundColor: held === i && !faint ? paper.color.textPrimary : color }]} />
  );
}

function HeldView({ i, shared, style }: { i: number; shared: ReturnType<typeof useChartHold>['held']; style: object }) {
  const anim = useAnimatedStyle(() => ({ opacity: holdOpacity(shared.get(), i) }));
  return <Animated.View pointerEvents="none" style={[style, anim]} />;
}

/** Last 14 nights as rows against an axis that fits when they began and ended. A solid bar is time asleep at its true length; a faint track behind it is the longer time in bed. With the usual bed and wake times as two vertical bands. Hold and slide to read a night. */
export function NightWindowsChart({ nights, axis, usualOnset, usualWake, now, tz, onHold, held }: NightWindowsChartProps) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  const plotW = Math.max(0, w - LABEL);
  const px = (min: number) => LABEL + ((Math.max(axis.from, Math.min(axis.to, min)) - axis.from) / (axis.to - axis.from)) * plotW;
  const ticks = nightTicks(axis);
  const x = useCallback((i: number) => rowX(i), []);
  const { gesture, held: shared } = useChartHold({ count: NIGHTS_SHOWN, x, onChange: onHold, axis: 'y' });
  const last = NIGHTS_SHOWN - 1;

  return (
    <GestureDetector gesture={gesture}>
      <View onLayout={onLayout} style={{ height: PLOT_H + AXIS_H }}>
        {w > 0 && (
          <>
            <Svg width={w} height={PLOT_H + AXIS_H} style={StyleSheet.absoluteFill}>
              {[usualOnset, usualWake].map((b, k) => b ? (
                <Rect key={k} x={px(b.lo)} y={0} width={Math.max(2, px(b.hi) - px(b.lo))} height={PLOT_H} rx={4} fill={paper.color.accentCobalt} fillOpacity={0.24} />
              ) : null)}
              {ticks.map(t => <Line key={t.at} x1={px(t.at)} x2={px(t.at)} y1={0} y2={PLOT_H} stroke={paper.color.surfaceChip} />)}
              {ticks.map(t => <SvgText key={t.at} x={px(t.at)} y={PLOT_H + 18} textAnchor="middle" fontSize={13} fill={paper.color.textTertiary}>{t.label}</SvgText>)}
              {held != null && <Rect x={LABEL - 4} y={held * ROW} width={w - LABEL + 4} height={ROW} rx={4} fill={paper.color.surfaceChip} />}
              {nights.map((n, i) => {
                const on = i === last || i === held;
                const showLabel = i === 0 || i === 7 || i === last || i === held;
                return (
                  <G key={i}>
                    {showLabel ? <SvgText x={0} y={i * ROW + 12.5} fontSize={13} fontWeight={on ? '700' : '400'} fill={on ? paper.color.textPrimary : paper.color.textTertiary}>{nightShort(i - last, now, tz)}</SvgText> : null}
                    {n === null ? <Line x1={LABEL + 10} x2={w - 10} y1={rowX(i)} y2={rowX(i)} stroke={paper.color.textTertiary} strokeOpacity={0.55} strokeLinecap="round" strokeDasharray="2 5" /> : null}
                  </G>
                );
              })}
            </Svg>
            {nights.map((n, i) => {
              if (!n) return null;
              const s = nightPlacement(n, tz, axis);
              if (!s) return null;
              const left = px(s.from), right = px(s.to);
              const a = nightAsleepSpan(n, tz, axis);
              const asleepW = a ? Math.max(0, px(a.to) - px(a.from)) : 0;
              const color = i === last && held == null ? paper.color.textPrimary : paper.color.accentCobalt;
              // The window (in bed) is a faint track; the solid bar is the time asleep, at its own length.
              return hasAwakeTime(n) ? (
                <View key={i} pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Bar i={i} held={held} shared={shared} left={left} width={Math.max(0, right - left)} color={`${paper.color.accentCobalt}40`} faint />
                  <Bar i={i} held={held} shared={shared} left={left} width={asleepW} color={color} />
                </View>
              ) : <Bar key={i} i={i} held={held} shared={shared} left={left} width={Math.max(0, right - left)} color={color} />;
            })}
          </>
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', height: BAR, borderRadius: 4 },
});

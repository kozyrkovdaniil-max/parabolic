import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { MONTH_NAMES, addDays, toWall, type Instant } from '@parabolic/shared';
import { holdOpacity } from '@/components/insights/parts/motion';
import { useChartHold } from '@/components/insights/parts/use-chart-hold';
import { flow } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { SIGNAL_DAYS, curvePath, type SignalPage } from '@/state/insights-signal';

/** 196 tall with a 30 tall day axis; the band's two ends are written in the 40 left of the line. */
const H = 196, AXIS_H = 30, LEFT = 48, RIGHT = 10, DOT = 9;
const LAST = SIGNAL_DAYS - 1;
const INK = '#9FB0CD';

export interface SignalChartProps {
  page: Pick<SignalPage, 'series' | 'range' | 'usual'>;
  now: Instant;
  tz: string;
  onHold(i: number | null): void;
  held: number | null;
}

/** Fourteen days against the person's own usual range. The line is drawn once on arrival; hold and slide to read a day. Reduce Motion shows it finished. */
export function SignalChart({ page, now, tz, onHold, held }: SignalChartProps) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  const step = Math.max(0, (w - LEFT - RIGHT) / LAST);
  const x = useCallback((i: number) => LEFT + i * step, [step]);
  const { gesture, held: shared } = useChartHold({ count: SIGNAL_DAYS, x, onChange: onHold });
  const t = useSharedValue(0);
  useEffect(() => { t.set(withDelay(120, withSpring(1, flow.draw))); }, [t]);
  const wipe = useAnimatedStyle(() => ({ width: LEFT + (w - LEFT) * Math.min(1, t.get()) }), [w]);

  const line = useMemo(() => {
    const vals = page.series.filter((v): v is number => v != null);
    if (!w || !vals.length) return null;
    const lo = Math.min(...vals, page.range?.lo ?? Infinity);
    const hi = Math.max(...vals, page.range?.hi ?? -Infinity);
    const pad = Math.max(2, (hi - lo) * 0.2);
    const y = (v: number) => 8 + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (H - 16);
    return { ...curvePath(page.series, x, y, H), y };
  }, [w, page.series, page.range, x]);
  const date = (i: number) => toWall(addDays(now, i - LAST, tz), tz);

  return (
    <GestureDetector gesture={gesture}>
      <View onLayout={onLayout} style={{ height: H + AXIS_H }}>
        {w > 0 && (
          <>
            <Svg width={w} height={H + AXIS_H} style={StyleSheet.absoluteFill}>
              {line && page.range ? (
                <>
                  <Rect x={LEFT - 10} y={line.y(page.range.hi)} width={w - LEFT + 10} height={Math.max(2, line.y(page.range.lo) - line.y(page.range.hi))} rx={8} fill="#2F7CE8" fillOpacity={0.14} />
                  <SvgText x={0} y={line.y(page.range.hi) + 5} fontSize={12} fill={INK}>{Math.round(page.range.hi)}</SvgText>
                  <SvgText x={0} y={line.y(page.range.lo) + 5} fontSize={12} fill={INK}>{Math.round(page.range.lo)}</SvgText>
                </>
              ) : null}
              {held != null ? <Rect x={x(held) - 0.6} y={8} width={1.2} height={H - 8} fill="#FFFFFF" fillOpacity={0.7} /> : null}
              <SvgText x={0} y={H + 21} fontSize={12} fill={INK}>{MONTH_NAMES[date(LAST).month - 1]!.slice(0, 3)}</SvgText>
              {[0, 7, LAST].map(i => <SvgText key={i} x={x(i)} y={H + 21} textAnchor="middle" fontSize={12} fill={INK}>{date(i).day}</SvgText>)}
            </Svg>
            {line ? (
              <>
                <Animated.View pointerEvents="none" style={[styles.wipe, wipe]}>
                  <Svg width={w} height={H}>
                    <Defs>
                      <LinearGradient id="under" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#57A9FF" stopOpacity={0.3} /><Stop offset="1" stopColor="#57A9FF" stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Path d={line.area} fill="url(#under)" />
                    <Path d={line.d} fill="none" stroke="#57A9FF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                </Animated.View>
                {page.series.map((v, i) => (v == null ? null : <Dot key={i} i={i} x={x(i)} y={line.y(v)} lit={i === held || (i === LAST && held == null)} last={i === LAST} t={t} shared={shared} />))}
              </>
            ) : null}
          </>
        )}
      </View>
    </GestureDetector>
  );
}

function Dot({ i, x, y, lit, last, t, shared }: { i: number; x: number; y: number; lit: boolean; last: boolean; t: SharedValue<number>; shared: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({
    opacity: holdOpacity(shared.get(), i),
    // Two scales: how far the line has been drawn, and how big a dot this one is now.
    transform: [{ scale: Math.max(0, Math.min(1, t.get() * 1.3 - i * 0.02 - 0.02)) }, { scale: withSpring(shared.get() === i ? 1.5 : last ? 1 : 0.62, flow.wake) }],
  }), [i, last]);
  return <Animated.View pointerEvents="none" style={[styles.dot, { left: x - DOT / 2, top: y - DOT / 2, backgroundColor: lit ? paper.color.textPrimary : '#57A9FF' }, style]} />;
}

const styles = StyleSheet.create({
  wipe: { position: 'absolute', left: 0, top: 0, height: H, overflow: 'hidden' },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2 },
});

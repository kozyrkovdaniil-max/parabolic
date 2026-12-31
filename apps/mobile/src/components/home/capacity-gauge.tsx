import { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { Press } from '@/components/press';
import { FlowNumber } from '@/components/flow-number';
import { home } from '@/design/home-tokens';
import { flow, haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The arc's colours by level: strong is cobalt to ice, steady is steel, low is amber. A low score is not a danger. */
export function gaugeColors(v: number): [string, string] {
  return v >= 65 ? [paper.color.accentCobalt, '#9ADBFF'] : v >= 50 ? [paper.color.textTertiary, paper.color.icon] : [paper.color.accentYellow, '#FFD98A'];
}

/** The level colour on its own, for other screens that draw readiness (Health). */
export function gaugeColor(v: number) {
  return gaugeColors(v)[0];
}

/** The arc is 3 pt on a 38 pt ring. */
const STROKE = 3 / 38;

/**
 * The capacity ring in the shared top: a white arc with the score inside. It fills from empty when the app opens and
 * springs to each new value, with a light at its head that shines only while it moves. The figure rolls once to the
 * score. Nothing loops; Reduce Motion shows it finished.
 */
export const CapacityGauge = memo(function CapacityGauge({ value, onPress, size = home.layout.gauge, actions, onAction }: {
  value: number; onPress?: () => void; size?: number;
  /** Extra screen-reader actions, such as "Review suggestions" while there are some. */
  actions?: { name: string; label: string }[]; onAction?(name: string): void;
}) {
  const v = Math.max(0, Math.min(100, value));
  const stroke = size * STROKE;
  const c = size / 2;
  const r = c - stroke / 2 - 1;
  const circ = 2 * Math.PI * r;
  const p = useSharedValue(0); // 0..1 of the circle that is drawn
  const shine = useSharedValue(0);
  // Start at 0 so the first paint can roll to the score; later changes also set the target once, not per arc tick.
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const far = Math.min(1, Math.abs(v / 100 - p.get()) * 4);
    p.set(withSpring(v / 100, flow.ring));
    shine.set(withSequence(withTiming(far, { duration: 80, reduceMotion: ReduceMotion.System }), withTiming(0, { duration: 620, reduceMotion: ReduceMotion.System })));
  }, [v, p, shine]);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(Math.round(v)));
    return () => cancelAnimationFrame(id);
  }, [v]);

  const arc = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - Math.max(0.001, Math.min(1, p.get()))) }), [circ]);
  const head = useAnimatedStyle(() => {
    const a = -Math.PI / 2 + p.get() * 2 * Math.PI;
    return { opacity: shine.get(), transform: [{ translateX: r * Math.cos(a) }, { translateY: r * Math.sin(a) }] };
  }, [r]);

  return (
    <Press to={0.92} accessibilityRole="button" accessibilityLabel={`Readiness ${Math.round(v)} of 100. Open Health.`} onPress={() => { haptic.tap(); onPress?.(); }} hitSlop={6}
      accessibilityActions={actions} onAccessibilityAction={e => onAction?.(e.nativeEvent.actionName)}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c} r={r} fill="none" stroke="#FFFFFF" strokeOpacity={0.15} strokeWidth={stroke} />
        <AnimatedCircle cx={c} cy={c} r={r} fill="none" stroke="#FFFFFF" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ}
          animatedProps={arc} rotation={-90} origin={`${c}, ${c}`} />
      </Svg>
      <Animated.View pointerEvents="none" style={[styles.shine, { left: c - SHINE / 2, top: c - SHINE / 2 }, head]} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle]}>
        <FlowNumber value={shown} style={{ color: paper.color.textPrimary, fontVariant: ['tabular-nums'], fontWeight: '700', fontSize: size * 0.32, lineHeight: size * 0.42, textAlign: 'center', includeFontPadding: false }} />
      </View>
    </Press>
  );
});

const SHINE = 14;
const styles = StyleSheet.create({
  middle: { alignItems: 'center', justifyContent: 'center' },
  shine: { position: 'absolute', width: SHINE, height: SHINE, borderRadius: SHINE / 2, backgroundColor: '#BEE1FF66', boxShadow: '0 0 8px 3px #8FC8FF99' },
});

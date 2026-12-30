import { memo, useEffect, useId, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, interpolate, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { Press } from '@/components/press';
import { FlowNumber } from '@/components/flow-number';
import { home } from '@/design/home-tokens';
import { haptic, spring } from '@/design/motion';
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

const SWEEP_MS = 700;

/**
 * The readiness ring: one continuous arc with a bright head where the value ends (Paper: "Round 4 / Readiness ring and FAB").
 * It sweeps in from empty when Home appears, springs to a new value, and pulses its halo once when the
 * value lands. The figure rolls once to the final score (it does not tick with the arc). Touch scales it, and a tap
 * sends one ring outward before it opens Health. Nothing loops; Reduce Motion shows it finished.
 */
export const CapacityGauge = memo(function CapacityGauge({ value, onPress, size = home.layout.gauge, actions, onAction }: {
  value: number; onPress?: () => void; size?: number;
  /** Extra screen-reader actions, such as "Review suggestions" while the stack sits behind the ring. */
  actions?: { name: string; label: string }[]; onAction?(name: string): void;
}) {
  const id = useId().replace(/:/g, '');
  const v = Math.max(0, Math.min(100, value));
  const stroke = size * 0.098;
  const r = size / 2 - stroke / 2 - 1;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  const [from, to] = gaugeColors(v);
  const p = useSharedValue(0); // 0..1 of the circle that is drawn
  const pulse = useSharedValue(0);
  const ping = useSharedValue(0);
  // Start at 0 so the first paint can roll to the score; later changes also set the target once, not per arc tick.
  const [shown, setShown] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      p.set(withTiming(v / 100, { duration: SWEEP_MS, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }));
      pulse.set(withSequence(withTiming(0, { duration: SWEEP_MS }), withTiming(1, { duration: 450, reduceMotion: ReduceMotion.System })));
    } else {
      p.set(withSpring(v / 100, spring.gauge));
      pulse.set(0);
      pulse.set(withTiming(1, { duration: 450, reduceMotion: ReduceMotion.System }));
    }
  }, [v, p, pulse]);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(Math.round(v)));
    return () => cancelAnimationFrame(id);
  }, [v]);

  const arc = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - p.get()) }));
  const head = useAnimatedProps(() => {
    const a = -Math.PI / 2 + p.get() * 2 * Math.PI;
    return { cx: c + r * Math.cos(a), cy: c + r * Math.sin(a), opacity: Math.min(1, p.get() * 20) };
  });
  const halo = useAnimatedProps(() => {
    const a = -Math.PI / 2 + p.get() * 2 * Math.PI;
    return { cx: c + r * Math.cos(a), cy: c + r * Math.sin(a), r: stroke * 0.55 + stroke * 1.3 * pulse.get(), opacity: 0.55 * (1 - pulse.get()) + 0.12 };
  });
  const pingStyle = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - ping.get()) * (ping.get() > 0 ? 1 : 0), transform: [{ scale: 1 + 0.5 * ping.get() }] }));
  const glow = useAnimatedStyle(() => ({ opacity: interpolate(p.get(), [0, 0.1], [0, 1], 'clamp') }));

  const press = () => {
    haptic.tap();
    ping.set(0);
    ping.set(withTiming(1, { duration: 300, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }));
    onPress?.();
  };

  return (
    <Press to={0.94} accessibilityRole="button" accessibilityLabel={`Readiness ${Math.round(v)} of 100. Open Health.`} onPress={press} hitSlop={6}
      accessibilityActions={actions} onAccessibilityAction={e => onAction?.(e.nativeEvent.actionName)}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[styles.ping, { width: size, height: size, borderRadius: size / 2, borderColor: from }, pingStyle]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glow]}>
        <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, shadowColor: from, shadowOpacity: 0.45, shadowRadius: 7, shadowOffset: { width: 0, height: 0 } }} />
      </Animated.View>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Circle cx={c} cy={c} r={r - stroke / 2 - 1.5} fill={paper.color.surfaceBadge} />
        <Circle cx={c} cy={c} r={r} fill="none" stroke={paper.color.gaugeOff} strokeWidth={stroke} />
        <AnimatedCircle cx={c} cy={c} r={r} fill="none" stroke={`url(#g${id})`} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ}
          animatedProps={arc} rotation={-90} origin={`${c}, ${c}`} />
        <AnimatedCircle fill={from} animatedProps={halo} />
        <AnimatedCircle r={stroke * 0.55} fill={paper.color.textPrimary} animatedProps={head} />
      </Svg>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <FlowNumber value={shown} style={[home.type.gauge, { color: paper.color.textPrimary, fontVariant: ['tabular-nums'], fontWeight: '800', fontSize: size * 0.33, lineHeight: size * 0.4, textAlign: 'center', includeFontPadding: false }]} />
      </View>
    </Press>
  );
});

const styles = StyleSheet.create({
  ping: { position: 'absolute', borderWidth: 1.5 },
});

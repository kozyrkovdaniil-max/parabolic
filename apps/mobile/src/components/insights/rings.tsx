import { StyleSheet, Text, View } from 'react-native';
import Animated, { interpolate, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withSpring, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { flow, haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { type RingData } from '@/state/insights';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const SIZE = 98;
const STROKE = 6;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;
/** Each ring starts this long after the one before it. */
const STAGGER_MS = 80;

/**
 * The three rings (Readiness, Focus, Rest). They fill on one spring, a beat apart, each time Health arrives
 * (`pos` nears 0), and empty again once it is gone. A ring with no reading stays an empty track: unknown is never
 * drawn as low. Why a ring stands where it does is said below them, and to a screen reader on the ring itself.
 */
export function InsightRings({ rings, pos }: { rings: RingData[]; pos: SharedValue<number> }) {
  return (
    <View style={styles.row}>
      {rings.map((r, i) => (
        <Ring key={r.key} data={r} index={i} last={i === rings.length - 1} pos={pos}
          color={r.key === 'readiness' ? '#E8F1FF' : r.key === 'focus' ? paper.color.accentCobalt : '#A9D2FF'} />
      ))}
    </View>
  );
}

function Ring({ data, index, last, pos, color }: { data: RingData; index: number; last: boolean; pos: SharedValue<number>; color: string }) {
  const draw = useSharedValue(0);
  const fraction = data.fraction;
  useAnimatedReaction(() => pos.get(), (cur, prev) => {
    if (cur < 0.2 && (prev == null || prev >= 0.2)) {
      draw.set(withDelay(120 + index * STAGGER_MS, withSpring(1, flow.ring, done => {
        if (done && last) scheduleOnRN(haptic.tap);
      })));
    } else if (cur > 0.85 && (prev == null || prev <= 0.85)) {
      draw.set(0);
    }
  });
  const arc = useAnimatedProps(() => ({ strokeDashoffset: C * (1 - Math.max(0.001, Math.min(1, (fraction ?? 0) * draw.get()))) }), [fraction]);
  const fade = useAnimatedStyle(() => ({ opacity: interpolate(draw.get(), [0, 0.35], [0, 1], 'clamp') }));
  const unknown = fraction == null;
  return (
    <View style={styles.col} accessible accessibilityLabel={`${data.label} ${unknown ? 'unknown' : data.value}. ${data.caption}`}>
      <View style={styles.ring}>
        <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke="#A0BEEB" strokeOpacity={0.17} strokeWidth={STROKE} fill="none" />
          {!unknown && (
            <AnimatedCircle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={color} strokeWidth={STROKE} fill="none" strokeLinecap="round"
              strokeDasharray={C} animatedProps={arc} rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`} />
          )}
        </Svg>
        <Animated.Text numberOfLines={1} adjustsFontSizeToFit
          style={[styles.value, data.key === 'readiness' && styles.valueBig, unknown && { color: paper.color.textTertiary }, fade]}>{data.value}</Animated.Text>
      </View>
      <Text style={styles.label}>{data.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 6, marginBottom: 6 },
  col: { width: '32%', alignItems: 'center' },
  ring: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  value: { color: paper.color.textPrimary, width: SIZE - 18, textAlign: 'center', fontSize: 18, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  valueBig: { fontSize: 26, lineHeight: 34, letterSpacing: -0.6 },
  label: { color: paper.color.textPrimary, fontSize: 14, lineHeight: 19, fontWeight: '600' },
});

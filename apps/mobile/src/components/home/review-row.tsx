import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Press } from '@/components/press';
import { home } from '@/design/home-tokens';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import type { ReviewItem, ReviewTone } from '@/state/review';

/**
 * Geometry of the review pull, in points from the top-left of Home's header row
 * (Paper: "Round 6d / Home · wordmark · 1 Rest" and "· 2 Row open").
 */
export const REVIEW = {
  /** Pull at which the row is fully open; everything below the header moves down by the pull. */
  row: 100,
  /** Release past this and the row opens; short of it, it closes. */
  commit: 48,
  /** Pull past the open row that arms the first suggestion: release opens its card. */
  arm: 48,
  /** Past the open row the header follows the finger at this rate. */
  rubber: 0.6,
  /** Header row height and the readiness ring's centre in it. */
  header: 46,
  ring: { x: home.layout.gaugeLeft + home.layout.gauge / 2, y: 23 },
  /** The stack behind the ring: dot k sits at dotX(k), 30 pt across. */
  dot: 30,
  stackWidth: 88,
  /** Row circles: 60 pt, in 64 pt slots 12 apart, starting at the side inset. Slot 0 is the readiness ring. */
  circle: 60,
  slot: 64,
  gap: 12,
  circleY: 46 + 12 + 6 + 30,
  labelY: 46 + 12 + 6 + 60 + 6,
} as const;

/** Centre x of stack dot k at rest. Worklet: animated styles call it on the UI thread. */
export function dotX(k: number) {
  'worklet';
  return home.layout.gaugeLeft + 28 + 15 * Math.min(k, 2) + REVIEW.dot / 2;
}
/** Centre x of row slot i (0 is the readiness ring). Worklet: animated styles call it on the UI thread. */
export function slotX(i: number) {
  'worklet';
  return home.layout.sideInset + i * (REVIEW.slot + REVIEW.gap) + REVIEW.slot / 2;
}

/** Finger travel → pull: 1:1 up to the open row, then the rubber band. Worklet. */
export function rubber(finger: number) {
  'worklet';
  const f = Math.max(0, finger);
  return f <= REVIEW.row ? f : REVIEW.row + (f - REVIEW.row) * REVIEW.rubber;
}
/** The finger travel that gives a pull; the inverse of `rubber`. Worklet. */
export function unrubber(pull: number) {
  'worklet';
  return pull <= REVIEW.row ? pull : REVIEW.row + (pull - REVIEW.row) / REVIEW.rubber;
}

export const TONE: Record<ReviewTone, { ring: string; fill: string }> = {
  move: { ring: paper.color.accentYellow, fill: paper.color.surfaceBadge },
  later: { ring: paper.color.accentYellow, fill: paper.color.surfaceBadge },
  start: { ring: paper.color.accentYellow, fill: paper.color.surfaceBadge },
};

/**
 * The suggestions. At rest the first three peek out from behind the readiness ring as small dots; as Home is pulled
 * down each one travels to its own slot in a row under the header and grows to 60 pt, the rest come out from behind
 * the stack, and times and labels fade in last. Pulled past the open row, the first suggestion swells and the others
 * give way. Every value is a function of `pull`, so it follows the finger and reverses exactly.
 */
export const ReviewLayer = memo(function ReviewLayer({ items, pull, strain, open, onOpen }: {
  items: ReviewItem[]; pull: SharedValue<number>;
  /** 0 to 1 while the pull strains against its detent; the dots stretch with it. */
  strain: Readonly<SharedValue<number>>;
  open: boolean; onOpen(index: number): void;
}) {
  const insightsLabel = useAnimatedStyle(() => {
    const p = Math.min(1, pull.get() / REVIEW.row);
    const e = armOf(pull.get());
    return { opacity: interpolate(p, [0.7, 1], [0, 1], Extrapolation.CLAMP) * (1 - 0.7 * e) };
  });
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {items.map((it, k) => <ReviewCircle key={it.rec.id} item={it} k={k} pull={pull} strain={strain} open={open} onPress={() => onOpen(k)} />)}
      <Animated.Text pointerEvents="none" style={[styles.label, styles.insights, { left: slotX(0) - 36, top: REVIEW.labelY }, insightsLabel]}>Health</Animated.Text>
      {items.length === 0 && (
        <Animated.View pointerEvents="none" style={[styles.empty, { left: slotX(1) - REVIEW.slot / 2, top: REVIEW.circleY - 22 }, insightsLabel]}>
          <Text style={styles.emptyTitle}>Nothing to review right now</Text>
          <Text style={styles.emptySub}>Suggestions for your day gather here.</Text>
        </Animated.View>
      )}
    </View>
  );
});

/** 0 until the row is open, 1 once the first suggestion is armed. Worklet. */
export function armOf(pull: number) {
  'worklet';
  return Math.max(0, Math.min(1, (pull - REVIEW.row) / REVIEW.arm));
}

function ReviewCircle({ item, k, pull, strain, open, onPress }: {
  item: ReviewItem; k: number; pull: SharedValue<number>; strain: Readonly<SharedValue<number>>; open: boolean; onPress(): void;
}) {
  const tone = TONE[item.tone];
  const sx = dotX(k);
  const ex = slotX(k + 1);
  const hidden = k > 2; // starts behind the stack, not as a visible dot
  const circle = useAnimatedStyle(() => {
    const p = Math.min(1, pull.get() / REVIEW.row);
    const e = armOf(pull.get());
    // x follows the pull; y leads it a little, so each dot drops and then spreads, as in Telegram.
    const py = 1 - (1 - p) * (1 - p);
    const swell = k === 0 ? 1 + 0.33 * e : 1 - 0.12 * e;
    // Each dot further back strains a little less, so the stack reads as being dragged from the front.
    const s = strain.get() * (1 - 0.25 * Math.min(k, 2));
    return {
      opacity: (hidden ? interpolate(p, [0.35, 0.8], [0, 1], Extrapolation.CLAMP) : 1) * (k === 0 ? 1 : 1 - 0.55 * e),
      transform: [
        { translateX: (sx - ex) * (1 - p) + (k === 0 ? 0 : 14 * e) },
        { translateY: (REVIEW.ring.y - REVIEW.circleY) * (1 - py) + (k === 0 ? 10 * e : 0) },
        { scale: interpolate(p, [0, 1], [REVIEW.dot / REVIEW.circle, 1]) * swell },
        { scaleX: 1 - 0.06 * s }, { scaleY: 1 + 0.12 * s },
      ],
    };
  });
  const badge = useAnimatedStyle(() => ({ opacity: interpolate(pull.get() / REVIEW.row, [0.55, 1], [0, 1], Extrapolation.CLAMP) }));
  const label = useAnimatedStyle(() => {
    const p = Math.min(1, pull.get() / REVIEW.row);
    const e = armOf(pull.get());
    return {
      opacity: interpolate(p, [0.7, 1], [0, 1], Extrapolation.CLAMP) * (k === 0 ? 1 - e : 1 - 0.55 * e),
      transform: [{ translateX: k === 0 ? 0 : 14 * e }],
    };
  });
  const armed = useAnimatedStyle(() => {
    const e = armOf(pull.get());
    return { opacity: k === 0 ? e : 0, transform: [{ translateY: 18 * e }] };
  });
  const what = item.tone === 'start' ? 'Start now' : `Move to ${item.badge === 'Tmrw' ? 'tomorrow' : item.badge}`;
  return (
    <>
      <Animated.View style={[styles.circleBox, { left: ex - REVIEW.circle / 2, top: REVIEW.circleY - REVIEW.circle / 2 }, circle]}
        pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
        <Press to={0.94} accessibilityRole="button" accessibilityLabel={`${item.task.title}. ${what}. ${item.rec.reason} Review.`}
          onPress={() => { haptic.tap(); onPress(); }} style={[styles.ring, { borderColor: tone.ring }]}>
          <View style={[styles.disk, { backgroundColor: tone.fill }]}>
            <Animated.Text style={[styles.badge, badge]} numberOfLines={1}>{item.badge}</Animated.Text>
          </View>
        </Press>
      </Animated.View>
      <Animated.Text pointerEvents="none" style={[styles.label, { left: ex - 36, top: REVIEW.labelY }, label]} numberOfLines={1}>{item.label}</Animated.Text>
      {k === 0 && (
        <Animated.Text pointerEvents="none" style={[styles.label, styles.armed, { left: ex - 64, top: REVIEW.labelY, width: 128 }, armed]} numberOfLines={1}>Release to review</Animated.Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  circleBox: { position: 'absolute', width: REVIEW.circle, height: REVIEW.circle },
  ring: { flex: 1, borderRadius: 999, borderWidth: 3, padding: 3 },
  disk: { flex: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  badge: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 18, fontWeight: '800', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  label: { position: 'absolute', width: 72, textAlign: 'center', color: paper.color.textPrimary, fontSize: 13, lineHeight: 16 },
  insights: { fontWeight: '700' },
  armed: { color: paper.color.accentYellow, fontWeight: '700' },
  empty: { position: 'absolute', right: home.layout.sideInset, gap: 2 },
  emptyTitle: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  emptySub: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 18 },
});

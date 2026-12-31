import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { MONTH_NAMES, startOfDay, toWall } from '@parabolic/shared';
import { CapacityGauge } from '@/components/home/capacity-gauge';
import { HomeCalendar } from '@/components/home/home-sections';
import { REVIEW, ReviewLayer, armOf, slotX } from '@/components/home/review-row';
import { FlowNumber } from '@/components/flow-number';
import { PAGE } from '@/components/pages';
import { Press } from '@/components/press';
import { home } from '@/design/home-tokens';
import { flow, haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { Icon } from '@/design/primitives';
import { presence } from '@/design/transitions';
import { useCapacityValue, useReviewQueue } from '@/state/engine';
import { nameInitial, useStore } from '@/state/store';
import { useHeadingDay } from './heading-day';
import { TOP } from './layout';
import { Say } from './say';
import type { Stage } from './stage';

const REVIEW_ACTIONS = [{ name: 'review', label: 'Review suggestions' }];
const openProfile = () => { haptic.tap(); router.push('/you'); };
const goToday = () => { haptic.tick(); const st = useStore.getState(); st.selectDay(startOfDay(st.now, st.settings.timeZone)); };

/**
 * The top of every main page: the ring, the date, the way to your profile, and the week that opens into the month.
 * There is one, over the pager, so it stays put while the pages under it change. Off Home the wordmark leaves and the
 * rest rises into its place.
 */
export const TopBar = memo(function TopBar({ stage, onHealth, onReview, live }: {
  stage: Stage; onHealth(): void; onReview(i: number): void;
  /** False while Home shows Today or Due, which have no top of their own. */
  live: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { pos, leap, vpos, pull } = stage;
  // Each style reads the shared values itself: through a helper Reanimated would not see them, and nothing would move.
  const whole = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - vpos.get() * 2.2), transform: [{ translateY: -90 * vpos.get() }] }));
  const brand = useAnimatedStyle(() => { const p = presence(pos.get(), PAGE.home, leap.get()); return { opacity: Math.max(0, p * 2 - 1), transform: [{ translateY: -30 * (1 - p) }] }; });
  const row = useAnimatedStyle(() => ({ transform: [{ translateY: -TOP.lift * (1 - presence(pos.get(), PAGE.home, leap.get())) }] }));
  const week = useAnimatedStyle(() => ({ transform: [{ translateY: pull.get() - TOP.lift * (1 - presence(pos.get(), PAGE.home, leap.get())) }] }));
  return (
    <Animated.View pointerEvents={live ? 'box-none' : 'none'} importantForAccessibility={live ? 'auto' : 'no-hide-descendants'} style={[styles.whole, { top: insets.top }, whole]}>
      <Animated.View pointerEvents="none" style={[styles.brand, brand]}>
        <Text style={styles.brandText} accessibilityRole="header">Parabolic</Text>
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={[styles.week, week]}>
        <HomeCalendar collapse={stage.collapse} lock={stage.lock} extra={stage.extra} heading={stage.heading} />
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={[styles.date, row]}>
        <DateRow stage={stage} onHealth={onHealth} onReview={onReview} />
      </Animated.View>
    </Animated.View>
  );
});

/** The ring, the date and the profile button, with the suggestions that fan out from the ring when Home is pulled down. */
const DateRow = memo(function DateRow({ stage, onHealth, onReview }: { stage: Stage; onHealth(): void; onReview(i: number): void }) {
  const { pull, strain, hasQueue } = stage;
  const queue = useReviewQueue();
  const some = queue.length > 0;
  useLayoutEffect(() => { hasQueue.set(some ? 1 : 0); }, [some, hasQueue]);
  const [open, setOpen] = useState(false);
  useAnimatedReaction(() => pull.get() > REVIEW.row * 0.9, (cur, prev) => { if (cur !== prev) scheduleOnRN(setOpen, cur); });
  const openRow = useCallback((a: string) => { if (a === 'review') { haptic.tick(); pull.set(withSpring(REVIEW.row, flow.wake)); } }, [pull]);
  // The ring leaves for the first slot of the row, and the date slides into the space it left.
  const ring = useAnimatedStyle(() => {
    const p = Math.min(1, pull.get() / REVIEW.row);
    const e = armOf(pull.get());
    const s = strain.get();
    return {
      opacity: 1 - 0.7 * e,
      transform: [
        { translateX: (slotX(0) - REVIEW.ring.x) * p },
        { translateY: (REVIEW.circleY - REVIEW.ring.y) * p + 3 * s },
        { scale: (1 + (REVIEW.circle / home.layout.gauge - 1) * p) * (1 - 0.14 * e) },
        { scaleX: 1 - 0.06 * s }, { scaleY: 1 + 0.12 * s },
      ],
    };
  });
  const date = useAnimatedStyle(() => ({ transform: [{ translateX: -(home.layout.gauge + home.layout.gaugeToDate) * Math.min(1, pull.get() / REVIEW.row) }] }));
  const mark = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - pull.get() / 24) }));
  return (
    <>
      <ReviewLayer items={queue} pull={pull} strain={strain} open={open} onOpen={onReview} />
      <View style={styles.row} pointerEvents="box-none">
        <Animated.View style={ring}>
          <Gauge onPress={onHealth} actions={some ? REVIEW_ACTIONS : undefined} onAction={openRow} />
          {some && <Animated.View pointerEvents="none" style={[styles.mark, mark]} />}
        </Animated.View>
        <Animated.View style={[styles.dateBox, date]}><DateLine stage={stage} /></Animated.View>
        <Press to={0.92} accessibilityRole="button" accessibilityLabel="You" onPress={openProfile} style={styles.you}>
          <View style={styles.avatar}><Avatar style={styles.initial} size={16} /></View>
        </Press>
      </View>
    </>
  );
});

/** Reads only the score, so finishing a task does not draw it again. */
const Gauge = memo(function Gauge({ onPress, actions, onAction }: { onPress(): void; actions?: { name: string; label: string }[]; onAction(name: string): void }) {
  return <CapacityGauge value={useCapacityValue()} onPress={onPress} actions={actions} onAction={onAction} />;
});

/** The date: the figure goes back to today, the month opens the month. */
const DateLine = memo(function DateLine({ stage }: { stage: Stage }) {
  const { collapse } = stage;
  const tz = useStore(s => s.settings.timeZone);
  const day = useHeadingDay(stage.heading);
  const w = useMemo(() => toWall(day, tz), [day, tz]);
  const [open, setOpen] = useState(false);
  useAnimatedReaction(() => collapse.get() < 0.5, (now, prev) => { if (now !== prev) scheduleOnRN(setOpen, now); });
  const toggle = useCallback(() => { haptic.tick(); collapse.set(withSpring(collapse.get() < 0.5 ? 1 : 0, flow.month)); }, [collapse]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${180 * (1 - collapse.get())}deg` }] }));
  const month = MONTH_NAMES[w.month - 1]!;
  return (
    <View style={styles.dateLine}>
      <Press accessibilityRole="button" accessibilityLabel={`${w.day} ${month}. Go to today.`} onPress={goToday} hitSlop={{ left: 4 }}>
        <FlowNumber value={w.day} style={{ ...home.type.date, color: paper.color.textPrimary }} />
      </Press>
      <Press accessibilityRole="button" accessibilityLabel={open ? 'Show the week' : `Show the month, ${month}`} accessibilityState={{ expanded: open }} onPress={toggle} style={styles.month}>
        <Say text={month} style={[home.type.month, styles.monthText]} />
        <Animated.View style={turn}><Icon n="down" s={13} c={paper.color.textSecondary} /></Animated.View>
      </Press>
    </View>
  );
});

/** The person's initial, or a plain person glyph until they add a name in Profile. */
const Avatar = memo(function Avatar({ style, size }: { style: StyleProp<TextStyle>; size: number }) {
  const letter = useStore(st => nameInitial(st.name));
  return letter ? <Text style={style}>{letter}</Text> : <Icon n="person" s={size} c={paper.color.textPrimary} />;
});

/** The glow recedes and rises as the pages leave Home, and swells open once when the app starts. */
export function useSkyStyle(stage: Stage) {
  const { pos, leap, pull } = stage;
  const open = useSharedValue(0);
  useEffect(() => { open.set(withSpring(1, flow.aurora)); }, [open]);
  return useAnimatedStyle(() => {
    const at = pos.get(), to = leap.get();
    const day = presence(at, PAGE.timeline, to), health = presence(at, PAGE.health, to);
    const o = open.get();
    return {
      opacity: (0.1 + 0.9 * Math.min(1, o)) * (1 - 0.62 * day - 0.3 * health),
      transform: [{ translateY: pull.get() * 0.35 - 70 * (day + health) }, { scale: 0.72 + 0.28 * o + pull.get() * 0.001 }],
    };
  });
}

const styles = StyleSheet.create({
  // Tall enough to hold the open month and the open review row: Android sends no touches outside a parent.
  whole: { position: 'absolute', left: 0, right: 0, height: 520 },
  brand: { position: 'absolute', left: home.layout.sideInset, top: TOP.brand },
  brandText: { color: paper.color.textPrimary, fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.3 },
  date: { position: 'absolute', left: 0, right: 0, top: TOP.date, height: REVIEW.labelY + 20 },
  week: { position: 'absolute', left: 0, right: 0, top: TOP.week, height: 400 },
  row: { height: TOP.dateHeight, flexDirection: 'row', alignItems: 'center', paddingLeft: home.layout.gaugeLeft, paddingRight: home.layout.sideInset - 4 },
  mark: { position: 'absolute', right: -1, top: -1, width: 9, height: 9, borderRadius: 5, backgroundColor: paper.color.accentYellow, borderWidth: 1.5, borderColor: '#0D3F96' },
  dateBox: { flex: 1, marginLeft: home.layout.gaugeToDate },
  dateLine: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  month: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingTop: 7, paddingRight: 12 },
  monthText: { color: '#C7D3EA' },
  you: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: home.layout.avatar, height: home.layout.avatar, borderRadius: home.layout.avatar / 2, backgroundColor: '#FFFFFF14', alignItems: 'center', justifyContent: 'center' },
  initial: { color: paper.color.textPrimary, fontSize: 15, fontWeight: '700' },
});

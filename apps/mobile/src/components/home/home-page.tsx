import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { HomeActivity, HomeGreeting, HomeNotSaved, HomeWeather } from './home-sections';
import { PAGE } from '../pages';
import { DuePage, TodayPage, useEdgeScroll, type Edge } from './vertical-pages';
import { REVIEW, rubber, slotX, unrubber } from './review-row';
import { ReviewCard } from './review-card';
import { openFocus, type Point } from '@/components/focus/open';
import { HOME_TOP, TOP } from '@/components/top/layout';
import { TopCover } from '@/components/top/top-cover';
import { monthPush, type Stage } from '@/components/top/stage';
import { home } from '@/design/home-tokens';
import { blockStyle, presence } from '@/design/transitions';
import { paper } from '@/design/paper-tokens';
import { Press } from '@/components/press';
import { detent, flow, haptic, landing, spring } from '@/design/motion';
import { DETENT_STEPS, frictionStep, give, tensionOf } from '@/state/detent';
import { useReviewQueue } from '@/state/engine';
import { pendingTitle } from '@/state/next-actions';
import type { ReviewItem } from '@/state/review';
import { useStore } from '@/state/store';

const openFeed = () => { haptic.tap(); router.push('/feed'); };
/**
 * The day's brief: the first page of the main pager (Paper: "Round 6d / Home · wordmark").
 * Below it, a swipe up away, sit Today and then Due and waiting. Pulling Home down opens the review row:
 * the suggestions waiting behind the readiness ring fan out under the header, and pulling further opens the first one.
 */
export const HomePage = memo(function HomePage({ stage, reviewRef, onVPage, onPage }: {
  stage: Stage;
  /** Set by Home: opens the review card on suggestion `i`. The shared top calls it from its row. */
  reviewRef: RefObject<((i: number) => void) | null>;
  onVPage(n: number): void; onPage(n: number): void;
}) {
  const { lock, vpos, pull, strain: strainSV, hasQueue } = stage;
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  // The vertical pager: Home, then Today and Due below. A drag is the pager's only at an edge of the page's own scroll.
  // The page's own measured height, not the window's: with a system bar the two differ and the neighbouring page would show.
  const win = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  const H = measured || win.height;
  const hSV = useSharedValue(H);
  useLayoutEffect(() => { hSV.set(H); }, [H, hSV]);
  const homeEdge = useEdge();
  const todayEdge = useEdge();
  const dueEdge = useEdge();
  const homeScroll = useEdgeScroll(homeEdge, scrollY);
  const [warm, setWarm] = useState(false);
  // Build the neighbouring pages shortly after Home appears, so the first swipe never finds an empty page.
  useEffect(() => { const t = setTimeout(() => setWarm(true), 1200); return () => clearTimeout(t); }, []);
  const startV = useSharedValue(1);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const goV = useCallback((n: number) => { haptic.tick(); setWarm(true); vpos.set(withSpring(n, spring.settle)); onVPage(n); }, [vpos, onVPage]);

  // `pull` is the review pull, in points. 0 closed, REVIEW.row open, more while the first suggestion is being armed.
  const pullStart = useSharedValue(0);
  const mode = useSharedValue(0); // what the current drag moves: 1 the vertical pager, 2 the review pull
  // Opening from rest pulls against a detent first (`detent` in motion.ts): stiff, ticking, then it snaps free.
  const held = useSharedValue(0); // 1 while the detent still holds
  const tension = useSharedValue(0); // 0 to 1, how close the pull is to breaking free
  const catching = useSharedValue(0); // 1 while Home springs to catch up with the finger after the break
  const reduce = useReducedMotion();
  const [card, setCard] = useState<number | null>(null);
  useEffect(() => { reviewRef.current = setCard; return () => { reviewRef.current = null; }; }, [reviewRef]);
  // A tick when the row will open on release, a firmer one when the first suggestion is armed.
  useAnimatedReaction(() => pull.get(), (cur, prev) => {
    if (prev == null || mode.get() !== 2) return;
    if (prev < REVIEW.commit && cur >= REVIEW.commit) scheduleOnRN(haptic.tick);
    if (prev < REVIEW.row + REVIEW.arm && cur >= REVIEW.row + REVIEW.arm) scheduleOnRN(haptic.firm);
  });
  // Friction: a soft tick each sixth of the way to the break, both ways, like dragging over notches.
  useAnimatedReaction(() => frictionStep(tension.get()), (n, prev) => {
    if (prev == null || n === prev || n >= DETENT_STEPS || held.get() !== 1 || mode.get() !== 2) return;
    scheduleOnRN(haptic.friction);
  });
  // Scrolling Home's content folds the row away, as Telegram does.
  useAnimatedReaction(() => scrollY.get() > 12, (cur, prev) => {
    if (cur && !prev && mode.get() !== 2 && pull.get() > 0) pull.set(withSpring(0, spring.settle));
  });
  const vpan = usePanGesture(useMemo(() => ({
    manualActivation: true,
    onTouchesDown: e => {
      'worklet';
      const t = e.allTouches[0];
      if (t) { sx.set(t.x); sy.set(t.y); }
    },
    onTouchesMove: e => {
      'worklet';
      const t = e.allTouches[0];
      if (!t || e.numberOfTouches !== 1 || lock.get()) { GestureStateManager.fail(e.handlerTag); return; }
      const dx = t.x - sx.get();
      const dy = t.y - sy.get();
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) { GestureStateManager.fail(e.handlerTag); return; }
      const at = Math.round(vpos.get());
      // On Home, at the top of its scroll: down pulls the review row open, up folds an open row away. It claims the
      // drag after 6 pt, before Android's scroll view (8 dp of slop) can take it for itself.
      if (at === 0 && homeEdge.top.get() === 1 && Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx) && (dy > 0 || pull.get() > 1)) {
        mode.set(2);
        GestureStateManager.activate(e.handlerTag);
        return;
      }
      if (Math.abs(dy) < 14) return;
      const mine = at === 0 ? dy < 0 && homeEdge.bottom.get() === 1
        : at === 1 ? (dy > 0 ? todayEdge.top.get() === 1 : todayEdge.bottom.get() === 1)
        : dy > 0 && dueEdge.top.get() === 1;
      if (mine) { mode.set(1); GestureStateManager.activate(e.handlerTag); }
      else GestureStateManager.fail(e.handlerTag);
    },
    onActivate: () => {
      'worklet';
      if (mode.get() === 2) {
        pullStart.set(pull.get());
        held.set(pull.get() < 1 ? 1 : 0); // only from rest: an open row moves freely
        tension.set(0);
        catching.set(0);
        return;
      }
      startV.set(vpos.get());
      if (pull.get() > 0) pull.set(withSpring(0, spring.settle));
      scheduleOnRN(setWarm, true);
    },
    onUpdate: e => {
      'worklet';
      if (mode.get() === 2) {
        const finger = unrubber(pullStart.get()) + e.translationY;
        if (held.get() === 1) {
          if (finger < detent.breakPt) {
            tension.set(tensionOf(finger, detent.breakPt));
            pull.set(give(finger, detent.givePt));
            return;
          }
          // Snapped free: one crisp click, and Home springs after the finger.
          held.set(0);
          tension.set(0);
          catching.set(1);
          scheduleOnRN(haptic.snap);
        } else if (finger <= 2 && pullStart.get() < 1) {
          held.set(1); // pushed back to rest in the same drag: the detent holds again
        }
        // Nothing to arm: past the open row it only stretches a little.
        const p = Math.min(rubber(finger), hasQueue.get() === 1 ? Infinity : REVIEW.row + 16);
        if (catching.get() === 1) {
          if (Math.abs(pull.get() - p) > 1) { pull.set(withSpring(p, spring.snappy)); return; }
          catching.set(0);
        }
        pull.set(p);
        return;
      }
      const s = startV.get();
      vpos.set(Math.max(Math.max(0, s - 1), Math.min(Math.min(2, s + 1), s - e.translationY / hSV.get())));
    },
    onDeactivate: e => {
      'worklet';
      if (mode.get() === 2) {
        mode.set(0);
        tension.set(0);
        catching.set(0);
        if (held.get() === 1) {
          // Never broke free: it bounces back, however fast the flick.
          held.set(0);
          pull.set(withSpring(0, landing(spring.morph))); // the strain wobbles; Home itself stops at rest
          return;
        }
        const p = pull.get();
        if (hasQueue.get() === 1 && p >= REVIEW.row + REVIEW.arm) {
          pull.set(withSpring(REVIEW.row, spring.settle));
          scheduleOnRN(setCard, 0);
          return;
        }
        let target = p >= REVIEW.commit ? REVIEW.row : 0;
        if (e.velocityY > 600) target = REVIEW.row;
        if (e.velocityY < -600) target = 0;
        pull.set(withSpring(target, { ...spring.settle, velocity: e.velocityY }));
        return;
      }
      mode.set(0);
      const s = startV.get();
      let n = Math.round(vpos.get());
      if (e.velocityY < -450) n = Math.min(2, Math.floor(s) + 1);
      if (e.velocityY > 450) n = Math.max(0, Math.ceil(s) - 1);
      n = Math.max(Math.max(0, Math.round(s) - 1), Math.min(Math.min(2, Math.round(s) + 1), n));
      vpos.set(withSpring(n, spring.settle));
      scheduleOnRN(onVPage, n);
    },
  }), [sx, sy, lock, vpos, homeEdge, todayEdge, dueEdge, pull, pullStart, mode, held, tension, catching, startV, hasQueue, hSV, onVPage]));
  const track = useAnimatedStyle(() => ({ transform: [{ translateY: -vpos.get() * hSV.get() }] }));
  // One sky sits behind all three pages. The pages themselves slide at full opacity: fading both halves of a drag
  // dimmed the whole screen mid-swipe.
  // Against the detent the ring and the dots behind it stretch down towards the finger (up to 12% taller, 6%
  // narrower); the spring wobbles them back into circles when the pull snaps free or lets go.
  useAnimatedReaction(() => (reduce ? 0 : tension.get()), (t, prev) => { if (t !== prev) strainSV.set(withSpring(t, spring.morph)); });
  const belowStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.get() + monthPush(stage) }] }));
  const coverStyle = useAnimatedStyle(() => ({ opacity: blockStyle(presence(stage.pos.get(), PAGE.home, stage.leap.get()), 0).opacity }));
  // What the memoised children below are handed stays the same between renders, so a render of the shell passes them by.
  const goTimeline = useCallback(() => { haptic.tap(); onPage(PAGE.timeline); }, [onPage]);
  const closeCard = useCallback(() => setCard(null), []);
  const cardOrigin = useCallback((i: number) => ({ x: slotX(i + 1), y: insets.top + TOP.date + REVIEW.circleY }), [insets.top]);
  const decide = useCallback((item: ReviewItem, decision: 'approved' | 'dismissed', at?: Point) => {
    const st = useStore.getState();
    const title = pendingTitle(item.rec, st.tasks, st.now, st.settings.timeZone);
    try {
      st.decideRecommendation(item.rec, decision);
      if (decision === 'approved' && item.tone === 'start') {
        haptic.firm();
        setCard(null);
        openFocus(item.task.id, at);
        return true;
      }
      if (decision === 'approved') {
        haptic.success();
        st.showToast(`${title}. Fixed events untouched.`, () => st.decideRecommendation({ ...item.rec, decision: 'approved' }, 'undone'));
      }
      return true;
    } catch (err) {
      haptic.warn();
      st.showToast(err instanceof Error ? err.message : 'That move no longer fits.');
      return false;
    }
  }, []);

  return (
    <GestureDetector gesture={vpan}>
      <View style={styles.root} onLayout={e => setMeasured(Math.round(e.nativeEvent.layout.height))}>
        <Animated.View style={[{ height: H * 3 }, track]}>
          <Animated.View style={{ height: H, overflow: 'hidden' }}>
    <View style={styles.screen}>
      <Animated.ScrollView {...homeScroll} overScrollMode="never" showsVerticalScrollIndicator={false} scrollEventThrottle={16} contentContainerStyle={{ paddingTop: insets.top + HOME_TOP + 14, paddingBottom: 170 }}>
        <Animated.View style={belowStyle}>
          <HomeBlock i={0} stage={stage}><HomeWeather /></HomeBlock>
          <HomeBlock i={1} stage={stage} style={styles.greeting}><HomeGreeting onEvents={goTimeline} onTasks={openFeed} /></HomeBlock>
          <HomeBlock i={3} stage={stage} style={styles.below}><HomeActivity /></HomeBlock>
        </Animated.View>
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, coverStyle]}><TopCover height={insets.top + HOME_TOP} scrollY={scrollY} stage={stage} /></Animated.View>
    </View>
          </Animated.View>
          <Animated.View pointerEvents="box-none" style={{ height: H, overflow: 'hidden' }}>{warm && <TodayPage edge={todayEdge} />}</Animated.View>
          <Animated.View pointerEvents="box-none" style={{ height: H, overflow: 'hidden' }}>{warm && <DuePage edge={dueEdge} />}</Animated.View>
        </Animated.View>
        <VerticalRail vpos={vpos} onGo={goV} />
        <HomeNotSaved />
        {card != null && (
          <HomeReviewCardHost index={card} onIndex={setCard} onDecide={decide} onClose={closeCard} origin={cardOrigin} />
        )}
      </View>
    </GestureDetector>
  );
});

/**
 * One block of Home. When the app opens, blocks rise into place one after another; when another page comes, they lift
 * away, the lower ones further; and picking a day sends a small ripple down them.
 */
const HomeBlock = memo(function HomeBlock({ i, stage, style, children }: { i: number; stage: Stage; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { pos, leap } = stage;
  const y = useSharedValue(36 + i * 5);
  const o = useSharedValue(0);
  useEffect(() => {
    y.set(withDelay(60 + i * 42, withSpring(0, flow.wake)));
    o.set(withDelay(60 + i * 42, withSpring(1, flow.say)));
  }, [i, y, o]);
  const day = useStore(s => s.selectedDay);
  const last = useRef(day);
  useEffect(() => {
    if (last.current === day) return;
    const dir = day > last.current ? -1 : 1;
    last.current = day;
    y.set(withDelay(i * 18, withSpring(0, { ...flow.wake, velocity: dir * 90 })));
  }, [day, i, y]);
  const move = useAnimatedStyle(() => {
    const b = blockStyle(presence(pos.get(), PAGE.home, leap.get()), i);
    return { opacity: b.opacity * o.get(), transform: [{ translateY: b.y + y.get() }] };
  }, [i]);
  return <Animated.View style={[style, move]}>{children}</Animated.View>;
});

/** Mounted only while a review card is open, keeping ReviewCard's Modal and pan gesture off the hot path at rest. */
const HomeReviewCardHost = memo(function HomeReviewCardHost({ index, onIndex, onDecide, onClose, origin }: {
  index: number; onIndex(i: number): void;
  onDecide(item: ReviewItem, decision: 'approved' | 'dismissed', at?: Point): boolean;
  onClose(): void; origin(i: number): { x: number; y: number };
}) {
  const queue = useReviewQueue();
  const { now, tz } = useStore(useShallow(st => ({ now: st.now, tz: st.settings.timeZone })));
  return <ReviewCard items={queue} index={index} now={now} tz={tz} onIndex={onIndex} onDecide={onDecide} onClose={onClose} origin={origin} />;
});

/** Three dots at the right edge: Home, Today, Due. They show only while you move between them, and stay there for screen readers. */
const VerticalRail = memo(function VerticalRail({ vpos, onGo }: { vpos: SharedValue<number>; onGo(n: number): void }) {
  const names = ['Home', 'Today', 'Due'];
  const dot = (i: number) => useAnimatedStyle(() => ({ // eslint-disable-line react-hooks/rules-of-hooks
    height: interpolate(Math.abs(vpos.get() - i), [0, 1], [16, 5], Extrapolation.CLAMP),
    opacity: interpolate(Math.abs(vpos.get() - i), [0, 1], [0.95, 0.3], Extrapolation.CLAMP),
  }));
  const d0 = dot(0);
  const d1 = dot(1);
  const d2 = dot(2);
  const seen = useAnimatedStyle(() => ({ opacity: Math.min(1, vpos.get() * 5) }));
  return (
    <Animated.View pointerEvents="box-none" style={[styles.rail, seen]}>
      {[d0, d1, d2].map((st, i) => (
        <Press key={names[i]} accessibilityRole="button" accessibilityLabel={`Go to ${names[i]}`} hitSlop={{ left: 14, right: 8, top: 2, bottom: 2 }} onPress={() => onGo(i)} style={styles.railHit}>
          <Animated.View style={[styles.railDot, st]} />
        </Press>
      ))}
    </Animated.View>
  );
});

function useEdge(): Edge {
  const top = useSharedValue(1);
  const bottom = useSharedValue(1);
  return useMemo(() => ({ top, bottom }), [top, bottom]);
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  screen: { flex: 1, overflow: 'hidden' },
  rail: { position: 'absolute', right: 2, top: 0, bottom: 0, width: 14, justifyContent: 'center', alignItems: 'center' },
  railHit: { width: 14, height: 22, alignItems: 'center', justifyContent: 'center' },
  railDot: { width: 4, borderRadius: 2, backgroundColor: paper.color.textPrimary },
  below: { paddingHorizontal: home.layout.sideInset, marginTop: 20, gap: 20 },
  greeting: { paddingHorizontal: home.layout.sideInset, marginTop: 10 },
});

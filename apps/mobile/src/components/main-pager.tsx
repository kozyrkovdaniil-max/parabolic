import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { BackHandler, Dimensions, Platform, StyleSheet, View, useWindowDimensions, type DimensionsPayload } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, type PanGestureConfig } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurTargetView } from 'expo-blur';
import type { Instant } from '@parabolic/shared';
import { DayPage } from './day/day-page';
import { VoiceFab } from './fab/voice-fab';
import { HealthPage } from './health-page';
import { GlowBackground } from './home/glow-background';
import { HomePage } from './home/home-page';
import { EDGE_ONLY_PAGES, EDGE_WIDTH, FIRST_PAGE, LAST_PAGE, PAGE, homeEdge } from './pages';
import { PagerIndicator } from './pager-indicator';
import { DAY_TOP } from './top/layout';
import type { Stage } from './top/stage';
import { TopBar, useSkyStyle } from './top/top-bar';
import { home } from '@/design/home-tokens';
import { paper } from '@/design/paper-tokens';
import { flow, haptic, landing, spring } from '@/design/motion';
import { NO_LEAP, pageStyle, presence, type Leap } from '@/design/transitions';
import { useOrientationPolicy } from '@/design/orientation';
import { mainBlurTarget } from '@/design/blur-target';
import { afterFirstFrame } from '@/state/defer';
import { useStore } from '@/state/store';

// Required under the flag written out, so a build without labs has no Holding co. code in it.
let HoldingPage: ComponentType | null = null;
if (process.env.EXPO_PUBLIC_PARABOLIC_LABS === '1') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  HoldingPage = (require('./holding/holding-page') as typeof import('./holding/holding-page')).HoldingPage;
}

/**
 * The main screens: Holding co. (labs), Home (the brief), Day (timeline + energy) and Health. They share one top and one
 * glow, which stay where they are while the page under them gives way to the next.
 * A horizontal pan pages between them; it fails on vertical movement, so the Home
 * calendar's collapse drag and the Day timeline's scroll keep working. On the Timeline
 * a sideways swipe changes the days instead, and only a swipe from the left edge pages back.
 */
export function MainPager() {
  const { width: W, height: H } = useWindowDimensions();
  const landscape = W > H;
  const pos = useSharedValue<number>(PAGE.home); // 0 Holding co., 1 Home, 2 Timeline, 3 Health; fractional while dragging
  const start = useSharedValue(0);
  const [page, setPage] = useState<number>(PAGE.home);
  // Built on the first visit and kept, so a person who never opens Health never pays for it.
  const [healthUsed, setHealthUsed] = useState(false);
  if (page === PAGE.health && !healthUsed) setHealthUsed(true);
  const ignore = useSharedValue(0); // the current pager drag began on the calendar, or Home is showing Today or Due
  const leap = useSharedValue<Leap>(NO_LEAP);
  const vpos = useSharedValue(0);
  const collapse = useSharedValue(1); // the calendar shows one week until it is opened
  const extra = useSharedValue(0);
  const weekLock = useSharedValue(0);
  const pull = useSharedValue(0);
  const strain = useSharedValue(0);
  const hasQueue = useSharedValue(0);
  const heading = useSharedValue<Instant>(useStore.getState().selectedDay);
  const stage = useMemo<Stage>(() => ({ pos, leap, vpos, collapse, extra, lock: weekLock, pull, strain, hasQueue, heading }),
    [pos, leap, vpos, collapse, extra, weekLock, pull, strain, hasQueue, heading]);
  const openReview = useRef<((i: number) => void) | null>(null);
  const [vpage, setVPage] = useState(0);
  const [quickCreating, setQuickCreating] = useState(false);
  const blurTarget = mainBlurTarget;
  const path = usePathname();
  // The app opens on Home. The two pages beside it are built once Home has been drawn, as work React may pause
  // for a touch, so the first frame pays for one screen and not three.
  const [beside, setBeside] = useState(false);
  useEffect(() => afterFirstFrame(() => startTransition(() => setBeside(true))), []);
  const insets = useSafeAreaInsets();
  const veil = useRotationVeil(landscape);

  // Stable for the pager's life, so the three pages (memoised below) do not render again when the page changes.
  const at = useRef({ page, vpage });
  useEffect(() => { at.current = { page, vpage }; }, [page, vpage]);
  const goTo = useCallback((to: number) => {
    const n = Math.max(FIRST_PAGE, to);
    if (at.current.vpage !== 0) { vpos.set(withSpring(0, spring.settle)); setVPage(0); }
    if (n !== at.current.page) {
      haptic.tick();
      if (pull.get() > 0) pull.set(withSpring(0, spring.settle));
      const from = Math.round(pos.get());
      const l = leap.get();
      // Turning back in the middle of a leap stays on it, so the page between never shows.
      const same = l.from !== l.to && (n === l.from || n === l.to) && Math.abs(pos.get() - n) > 0.02;
      if (!same) leap.set(Math.abs(n - from) > 1 ? { from, to: n } : NO_LEAP);
    }
    pos.set(withSpring(n, flow.page));
    setPage(n);
  }, [pos, vpos, leap, pull]);

  // Notify DayPage imperatively when the user enters the Timeline so DayPage's three pages never re-render on page switch.
  const timelineFocusListeners = useRef(new Set<() => void>());
  const subscribeTimelineFocus = useCallback((fn: () => void) => {
    timelineFocusListeners.current.add(fn);
    return () => { timelineFocusListeners.current.delete(fn); };
  }, []);
  // For what is built only once the Timeline is in view: told on the way in, and at once if it mounts while there.
  const subscribeTimelineInView = useCallback((fn: () => void) => {
    if (at.current.page === PAGE.timeline) fn();
    return subscribeTimelineFocus(fn);
  }, [subscribeTimelineFocus]);
  const wasTimeline = useRef(page === PAGE.timeline);
  useEffect(() => {
    const onTimeline = page === PAGE.timeline;
    if (onTimeline && !wasTimeline.current) {
      for (const fn of timelineFocusListeners.current) fn();
    }
    wasTimeline.current = onTimeline;
  }, [page]);

  // Landscape is allowed only on the Timeline, and only while nothing is pushed over it. It shows the week.
  useOrientationPolicy(path === '/' && page === PAGE.timeline);

  // Pages with their own sideways swipes hand the pager only an edge strip (see EDGE_ONLY_PAGES).
  const edgeOnly = EDGE_ONLY_PAGES.has(page);
  // One config object per pan until something it reads changes: a new object rebuilds the gesture on the native side.
  const pagerPan = useCallback((enabled: boolean): PanGestureConfig => ({
    enabled,
    activeOffsetX: [-14, 14],
    failOffsetY: [-10, 10],
    onActivate: () => {
      'worklet';
      ignore.set(weekLock.get() || vpos.get() > 0.02 ? 1 : 0);
      leap.set(NO_LEAP);
      start.value = pos.value;
    },
    onUpdate: e => {
      'worklet';
      if (ignore.get()) return;
      let v = start.value - e.translationX / W;
      if (v < FIRST_PAGE) v = FIRST_PAGE + (v - FIRST_PAGE) * 0.3;
      if (v > LAST_PAGE) v = LAST_PAGE + (v - LAST_PAGE) * 0.3;
      pos.value = v;
    },
    onDeactivate: e => {
      'worklet';
      if (ignore.get()) { ignore.set(0); return; }
      let n = Math.max(FIRST_PAGE, Math.min(LAST_PAGE, Math.round(pos.value)));
      // A flick moves one page from where the drag began, never two.
      if (e.velocityX < -450) n = Math.min(LAST_PAGE, Math.floor(start.value) + 1);
      if (e.velocityX > 450) n = Math.max(FIRST_PAGE, Math.ceil(start.value) - 1);
      pos.value = withSpring(n, flow.page);
      scheduleOnRN(setPage, n);
    },
  }), [W, ignore, weekLock, vpos, start, pos, leap]);
  const pan = usePanGesture(useMemo(() => pagerPan(!landscape && !edgeOnly), [pagerPan, landscape, edgeOnly]));
  const edgePan = usePanGesture(useMemo(() => pagerPan(!landscape && edgeOnly), [pagerPan, landscape, edgeOnly]));

  // Search (and anything else) can ask for a page; the pager moves once and clears the request.
  useEffect(() => {
    const take = () => {
      const { requestedPage, requestPage } = useStore.getState();
      if (requestedPage == null) return;
      requestPage(null);
      goTo(requestedPage);
    };
    take(); // asked before the pager was here: a link that opened the app
    return useStore.subscribe(take);
  }, [goTo]);

  useEffect(() => {
    if ((page === PAGE.home && vpage === 0) || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { goTo(PAGE.home); return true; });
    return () => sub.remove();
  }, [page, vpage, goTo]);

  const holdingPage = useAnimatedStyle(() => pageStyle(presence(pos.get(), PAGE.holding, leap.get()), W));
  const homePage = useAnimatedStyle(() => pageStyle(presence(pos.get(), PAGE.home, leap.get()), W, true));
  const timelinePage = useAnimatedStyle(() => pageStyle(presence(pos.get(), PAGE.timeline, leap.get()), W));
  const healthPage = useAnimatedStyle(() => pageStyle(presence(pos.get(), PAGE.health, leap.get()), W));
  const sky = useSkyStyle(stage);
  const goHealth = useCallback(() => goTo(PAGE.health), [goTo]);
  const review = useCallback((i: number) => openReview.current?.(i), []);
  /** Pages lie on top of each other: only the one you are on takes touches and is read out. */
  const layer = (n: number) => ({ pointerEvents: page === n ? 'box-none' as const : 'none' as const, importantForAccessibility: page === n ? 'auto' as const : 'no-hide-descendants' as const });
  const fabInset = useMemo(() => (landscape ? { right: insets.right + 24, bottom: 16 } : undefined), [landscape, insets.right]);

  return (
    <View style={styles.root}>
      {/* The button wraps the pages, so all of it recedes behind the dial and the voice card. */}
      <VoiceFab hidden={quickCreating} inset={fabInset}>
        <BlurTargetView ref={blurTarget} style={styles.root}>
          <GestureDetector gesture={pan}>
            <View style={styles.root}>
              {!landscape && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sky, sky]}><GlowBackground pager={pos} pagerIndex={PAGE.home} /></Animated.View>}
              {HoldingPage && <Animated.View {...layer(PAGE.holding)} style={[StyleSheet.absoluteFill, holdingPage]}>{beside && <HoldingPage />}</Animated.View>}
              <Animated.View {...layer(PAGE.home)} style={[StyleSheet.absoluteFill, homePage]}><HomePage stage={stage} reviewRef={openReview} onVPage={setVPage} onPage={goTo} /></Animated.View>
              <Animated.View {...layer(PAGE.timeline)} style={[StyleSheet.absoluteFill, timelinePage]}>{beside && <DayPage stage={stage} subscribeFocus={subscribeTimelineFocus} subscribeInView={subscribeTimelineInView} onQuickCreate={setQuickCreating} />}</Animated.View>
              <Animated.View {...layer(PAGE.health)} style={[StyleSheet.absoluteFill, healthPage]}>{healthUsed && <HealthPage stage={stage} shown={page === PAGE.health} />}</Animated.View>
              {!landscape && page !== PAGE.holding && <TopBar stage={stage} live={vpage === 0} onHealth={goHealth} onReview={review} />}
            </View>
          </GestureDetector>
        </BlurTargetView>
        {!landscape && edgeOnly && (
          // Starts under the header so the chips and arrows there stay tappable.
          <GestureDetector gesture={edgePan}>
            <View style={[styles.edge, { top: insets.top + DAY_TOP, [homeEdge(page)]: 0 }]} />
          </GestureDetector>
        )}
        {/* A draft event's sheet takes the bottom of the screen, as in Google Calendar: no plus or page pill under it. */}
        {!landscape && !quickCreating && <PagerIndicator pos={pos} page={page} bottom={home.layout.fabBottom + (home.layout.fab - 46) / 2} onSearch={() => router.push('/search')} onAtlas={() => router.push('/delegate')} onPage={goTo} />}
      </VoiceFab>
      <RotationVeil veil={veil} />
    </View>
  );
}

/** The veil lifts like a quick cross-fade: no overshoot, and instant with Reduce Motion (spring.snappy honours it). */
const VEIL_LIFT = landing(spring.snappy);

/**
 * Turning the phone resizes the native views at once, but React lays out the new orientation a few frames later
 * (the landscape week, or the portrait day). In between, Android would show the old layout stretched to the new
 * size, which reads as a stutter under the system's rotation. The veil covers exactly those frames in the
 * background colour: it goes up on the size change, the first moment JS hears of the turn, and lifts two frames
 * after the new layout has been committed, so the turn reads as one cross-fade.
 */
function useRotationVeil(landscape: boolean): SharedValue<number> {
  const veil = useSharedValue(0);
  const drawn = useRef(landscape);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Dimensions.addEventListener('change', ({ window }: DimensionsPayload) => {
      if (window && (window.width > window.height) !== drawn.current) veil.set(1);
    });
    return () => sub.remove();
  }, [veil]);
  useLayoutEffect(() => {
    drawn.current = landscape;
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => veil.set(withSpring(0, VEIL_LIFT))); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [landscape, veil]);
  return veil;
}

function RotationVeil({ veil }: { veil: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: veil.get(), display: veil.get() > 0.001 ? 'flex' : 'none' }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.veil, style]} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: paper.color.bg, overflow: 'hidden' },
  sky: { transformOrigin: 'top' },
  edge: { position: 'absolute', bottom: 0, width: EDGE_WIDTH },
  veil: { backgroundColor: paper.color.bg },
});

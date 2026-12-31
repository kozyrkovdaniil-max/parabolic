import { memo, useCallback, useMemo, useState } from 'react';
import { AppState, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, { useAnimatedReaction, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { DRIFT_AT_REST, GLOW, TINT, driftPose, type Glow } from '@/design/drift';
import { paper } from '@/design/paper-tokens';
import { capacityAtNow } from '@/state/engine';
import { dimSky, isLowCapacityDay, skyAt, type Sky } from '@/state/sky';
import { useStore } from '@/state/store';
import { useWeather } from '@/state/weather';
import type { Place } from '@/weather/types';

let lastSky: { now: number; tz: string; place: Place | null; low: boolean; sky: Sky } | null = null;
function skyFor(now: number, tz: string, place: Place | null, low: boolean): Sky {
  if (lastSky && lastSky.now === now && lastSky.tz === tz && lastSky.place === place && lastSky.low === low) return lastSky.sky;
  const raw = skyAt(now, tz, place);
  const sky = low ? dimSky(raw) : raw;
  lastSky = { now, tz, place, low, sky };
  return sky;
}

/**
 * The drift is slow (at most about 15 pt a second), so its pose is worked out 30 times a second, not on every frame.
 * Each new pose is a style update on two full-screen layers; at 120 Hz that was 120 a second for as long as Home
 * was open, under every scroll and swipe.
 */
const DRIFT_STEP_MS = 1000 / 30;

/** How far each glow's layer overhangs the screen, so drifting never shows its edge. */
const OVER_X = 0.25;
const OVER_Y = 0.1;

/** The glow is gone by this share of the height. */
const REACH = 0.46;

/**
 * The glow at the top of every page, coloured by the day's sky and gone before the middle of the screen. A low-capacity day dims them.
 * Each glow is drawn once to its own layer and only that layer moves, which keeps the drift cheap. It runs while
 * the screen is on show and the app is open, and holds still under Reduce Motion.
 * Its clock is switched off, not just skipped, when nobody can see it: a running frame callback asks for every
 * refresh of the display even if it changes nothing, and the Timeline beside Home could then never go idle.
 */
export const GlowBackground = memo(function GlowBackground({ pager, pagerIndex = 0 }: {
  /** On a page of the main pager: its position and this page's index. The sky holds still while the page is fully off screen. */
  pager?: SharedValue<number>; pagerIndex?: number;
}) {
  const [size, setSize] = useState({ w: 402, h: 874 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width && height) setSize({ w: width, h: height });
  };
  const { w, h } = size;
  const place = useWeather(s => s.place);
  const [bloom, bloomMid, band, bandLow] = useStore(useShallow(s => skyFor(s.now, s.settings.timeZone, place, isLowCapacityDay(capacityAtNow(s)))));

  const reduce = useReducedMotion();
  // Frame time is shared by every aura, so moving between screens never makes the glow jump.
  const seconds = useSharedValue(0);
  const clock = useFrameCallback(frame => {
    // Off screen, until the switch below has reached the clock.
    if (pager && Math.abs(pager.get() - pagerIndex) >= 1) return;
    const t = frame.timestamp;
    if (t - seconds.get() * 1000 < DRIFT_STEP_MS) return;
    seconds.set(t / 1000);
  }, false);
  // Three things must hold for the clock to run. Kept outside React: a page change must not render the sky again.
  const run = useMemo(() => {
    const now = { focused: false, open: true, shown: true };
    return (change: Partial<typeof now>) => {
      Object.assign(now, change);
      clock.setActive(!reduce && now.focused && now.open && now.shown);
    };
  }, [clock, reduce]);
  const setShown = useCallback((shown: boolean) => run({ shown }), [run]);
  useAnimatedReaction(() => !pager || Math.abs(pager.get() - pagerIndex) < 1, (shown, before) => {
    if (shown === before) return;
    // Time is absolute, so the first frame that shows an edge moves the sky to where it should be by now. That
    // happens here, on the UI thread: the clock itself starts a few frames later, and the glow must not jump then.
    if (shown && before === false && !reduce) requestAnimationFrame(t => { seconds.set(t / 1000); });
    scheduleOnRN(setShown, shown);
  }, [pager, pagerIndex, reduce, setShown]);
  useFocusEffect(useCallback(() => {
    run({ focused: true, open: AppState.currentState === 'active' });
    const sub = AppState.addEventListener('change', state => run({ open: state === 'active' }));
    return () => { sub.remove(); run({ focused: false }); };
  }, [run]));

  const bloomLayer = useAnimatedStyle(() => {
    const p = reduce ? DRIFT_AT_REST : driftPose(seconds.get());
    return { transform: [{ translateX: p.bloomX * w }, { translateY: p.bloomY * h }, { scale: p.bloomScale }] };
  });
  const bandLayer = useAnimatedStyle(() => {
    const p = reduce ? DRIFT_AT_REST : driftPose(seconds.get());
    return { transform: [{ translateX: p.bandX * w }, { translateY: p.bandY * h }] };
  });

  // The glow lives in the top half; its layers are no taller than it, so they stay cheap to hold and to move.
  const ox = w * OVER_X, oy = h * OVER_Y;
  const lw = w + ox * 2, lh = oy + h * REACH;
  const layer = { left: -ox, top: -oy, width: lw, height: lh };
  const circle = (g: Glow) => ({ cx: ox + w * g.x, cy: oy + h * g.y, rx: w * g.rx, ry: h * g.ry, gradientUnits: 'userSpaceOnUse' as const });
  const bloomCx = ox + w * GLOW.bright.x, bloomCy = oy + h * GLOW.bright.y;
  return (
    <View style={[StyleSheet.absoluteFill, styles.base]} onLayout={onLayout} pointerEvents="none">
      <Animated.View renderToHardwareTextureAndroid style={[styles.layer, layer, bandLayer]}>
        <Svg width={lw} height={lh}>
          <Defs>
            <RadialGradient id="band" {...circle(GLOW.body)}>
              <Stop offset="0" stopColor={bloomMid} stopOpacity={1} />
              <Stop offset="0.36" stopColor={band} stopOpacity={1} />
              <Stop offset="0.7" stopColor={bandLow} stopOpacity={1} />
              <Stop offset="1" stopColor={bandLow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={lw} height={lh} fill="url(#band)" />
        </Svg>
      </Animated.View>
      <Animated.View renderToHardwareTextureAndroid style={[styles.layer, layer, { transformOrigin: [bloomCx, bloomCy, 0] }, bloomLayer]}>
        <Svg width={lw} height={lh}>
          <Defs>
            <RadialGradient id="bloom" {...circle(GLOW.bright)}>
              <Stop offset="0" stopColor={bloom} stopOpacity={GLOW.brightAlpha} />
              <Stop offset="1" stopColor={bloom} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="tint" {...circle(GLOW.tint)}>
              <Stop offset="0" stopColor={TINT} stopOpacity={GLOW.tintAlpha} />
              <Stop offset="1" stopColor={TINT} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={lw} height={lh} fill="url(#tint)" />
          <Rect x={0} y={0} width={lw} height={lh} fill="url(#bloom)" />
        </Svg>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  base: { backgroundColor: paper.color.bg, overflow: 'hidden' },
  layer: { position: 'absolute' },
});

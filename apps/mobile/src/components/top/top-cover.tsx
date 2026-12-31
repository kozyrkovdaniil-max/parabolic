import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { paper } from '@/design/paper-tokens';
import { monthPush, type Stage } from './stage';

const FADE = 20;
/** Reaches this far above the screen, so a page that is still rising, or pushed down by the month, shows no edge. */
const ABOVE = 460;
const LIT = '#071F4C';

/**
 * What a page's content passes under on its way beneath the shared top: the background with a soft lower edge, which
 * moves down with an open month, and over it a dim piece of the sky that stays where the sky is. With a `scrollY` it
 * comes in over the first points of scrolling; without one it is always there.
 */
export const TopCover = memo(function TopCover({ height, scrollY, stage }: { height: number; scrollY?: SharedValue<number>; stage: Stage }) {
  const shown = useAnimatedStyle(() => ({ opacity: scrollY ? interpolate(scrollY.get(), [0, 28], [0, 1], Extrapolation.CLAMP) : 1 }));
  const push = useAnimatedStyle(() => ({ transform: [{ translateY: stage.pull.get() + monthPush(stage) }] }));
  const full = ABOVE + height + FADE;
  const solid = `${(((ABOVE + height) / full) * 100).toFixed(2)}%`;
  const bg = paper.color.bg;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shown]}>
      <Animated.View style={[styles.cover, { height: full, backgroundImage: `linear-gradient(to bottom, ${bg} ${solid}, ${bg}00 100%)` }, push]} />
      <View style={[styles.sky, { height: height * 0.9 }]} />
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  cover: { position: 'absolute', left: 0, right: 0, top: -ABOVE },
  sky: { position: 'absolute', left: 0, right: 0, top: 0, backgroundImage: `linear-gradient(to bottom, ${LIT}, ${LIT}00)` },
});

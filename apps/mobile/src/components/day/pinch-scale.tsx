import { createContext, useContext, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { pinchUnscale } from '@/state/pinch-zoom';

/**
 * While two fingers pinch, the whole grid is stretched by one transform and nothing is laid out again. Text, icons and
 * thin lines read this value and scale the other way, so only the time between them grows. It is 1 at rest.
 */
const Unscale = createContext<SharedValue<number> | null>(null);

/** Wraps a grid that scales during a pinch. The context value never changes, so a pinch renders nothing in React. */
export function PinchScale({ live, laid, children }: { live: SharedValue<number>; laid: SharedValue<number>; children: ReactNode }) {
  const unscale = useDerivedValue(() => pinchUnscale(live.get(), laid.get()));
  return <Unscale.Provider value={unscale}>{children}</Unscale.Provider>;
}

/** The scale that cancels the grid's stretch, for a worklet: `unscale?.get() ?? 1`. */
export const useUnscale = () => useContext(Unscale);

/** Keeps what is inside at its natural height during a pinch, around its own centre. */
export function Unstretched({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const unscale = useUnscale();
  const flat = useAnimatedStyle(() => ({ transform: [{ scaleY: unscale?.get() ?? 1 }] }));
  return <Animated.View style={[style, flat]}>{children}</Animated.View>;
}

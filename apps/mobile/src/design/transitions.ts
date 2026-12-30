/**
 * Transitions (PAR-030, redone). One rule: motion follows the finger, then settles with a named spring.
 *  - The two main pages (Home, Timeline) share one track; the readiness ring opens Health. Every page's look is a pure
 *    function of the pager position, so it tracks the drag and reverses exactly (`pageStyle`).
 *  - Pushed screens (Activity feed, Profile, Settings, task detail) use the platform's own push and
 *    swipe-back. Nothing is layered on top of it: no zoom-ins, no staggered rises.
 *  - Search cross-fades; sheets are native sheets. Focus opens itself over the screen it came from (PAR-072).
 */
import { Extrapolation, interpolate } from 'react-native-reanimated';

/**
 * Style for page `index` while the pager sits at `pos` (page units, 0…1). The page being left dims and
 * recedes; the page arriving fades up. Pages never move toward each other, so they cannot overlap. Worklet: call inside useAnimatedStyle.
 */
export function pageStyle(pos: number, index: number, width: number) {
  'worklet';
  const d = pos - index; // -1 right of the viewport … 0 centred … 1 left of it
  const a = Math.min(1, Math.abs(d));
  return {
    opacity: interpolate(a, [0, 0.8, 1], [1, 0.3, 0], Extrapolation.CLAMP),
    transform: [
      // Push the page slightly away from the centre. Never toward it: that is what made neighbours overlap.
      { translateX: -d * width * 0.06 },
      { scale: interpolate(a, [0, 1], [1, 0.96], Extrapolation.CLAMP) },
    ],
  };
}

/** Native-stack animation per route; the default push everywhere except these. */
export const stackAnimation = {
  search: 'fade',
} as const;

/**
 * Timings for the shared Insights chart parts, from the "Motion · new charts" frame in Paper.
 * Holding dims the other marks over 120 ms and letting go restores them over 200 ms; rows move on `spring.snappy`.
 * Reduce Motion shows everything at once, while holding and ticks still work.
 */
import { Easing, ReduceMotion, withTiming } from 'react-native-reanimated';

export const DIM_MS = 120;
export const RESTORE_MS = 200;
/** Opacity of the marks that are not held. */
export const DIMMED = 0.45;

/** Opacity for a mark while `held` is the held index (-1 when nothing is held), animated: dim in 120 ms, restore in 200 ms. */
export function holdOpacity(held: number, i: number) {
  'worklet';
  const dim = held >= 0 && held !== i;
  return withTiming(dim ? DIMMED : 1, { duration: dim ? DIM_MS : RESTORE_MS, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System });
}

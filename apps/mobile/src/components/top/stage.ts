import type { SharedValue } from 'react-native-reanimated';
import type { Instant } from '@parabolic/shared';
import type { Leap } from '@/design/transitions';

/** What the pager, the shared top and the pages all read, on the UI thread. One object for the pager's life. */
export interface Stage {
  /** The pager's position in pages, and the pages a tap is jumping between (`presence`). */
  pos: SharedValue<number>;
  leap: SharedValue<Leap>;
  /** Home's vertical page: 0 Home, 1 Today, 2 Due. */
  vpos: SharedValue<number>;
  /** 1 while the calendar is a week, 0 while it is the whole month, and how much taller the month is. */
  collapse: SharedValue<number>;
  extra: SharedValue<number>;
  /** 1 while a finger is on the calendar, so the pager leaves its sideways swipe to it. */
  lock: SharedValue<number>;
  /** Home's review pull in points, how hard it strains against its hold, and whether there is anything to review. */
  pull: SharedValue<number>;
  strain: SharedValue<number>;
  hasQueue: SharedValue<number>;
  /** The day the Timeline is heading for, known on the frame a swipe is released. */
  heading: SharedValue<Instant>;
}

/** How far a page's content moves down for an open month. Worklet. */
export function monthPush(s: Pick<Stage, 'collapse' | 'extra'>) {
  'worklet';
  return s.extra.get() * Math.max(0, 1 - s.collapse.get());
}

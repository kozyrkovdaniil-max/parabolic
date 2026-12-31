/**
 * Motion system (PAR-003). Every animation uses one of these springs so the app
 * moves with one physical character. All of them respect the system Reduce Motion setting.
 */
import { ReduceMotion, type WithSpringConfig } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export const spring = {
  /** Cards settling into place, sheet snaps. */
  settle: { damping: 40, stiffness: 380, mass: 0.9, reduceMotion: ReduceMotion.System } satisfies WithSpringConfig,
  /** Small controls: toggles, pills, press feedback. */
  snappy: { damping: 34, stiffness: 600, reduceMotion: ReduceMotion.System } satisfies WithSpringConfig,
  /** Large surfaces: the card-to-focus transition. */
  surface: { damping: 30, stiffness: 210, reduceMotion: ReduceMotion.System } satisfies WithSpringConfig,
  /** Shape changes (Home's review pull): quick, a touch of overshoot, no wobble. */
  morph: { damping: 24, stiffness: 300, mass: 0.85, reduceMotion: ReduceMotion.System } satisfies WithSpringConfig,
  /** A screen growing out of the control that opened it (Insights from the readiness ring): lands in ~300 ms, ~3% past, then still. */
  zoom: { damping: 21, stiffness: 240, mass: 0.9, reduceMotion: ReduceMotion.System } satisfies WithSpringConfig,
  /** Progress values: rings and bars. */
  gauge: { damping: 20, stiffness: 120, reduceMotion: ReduceMotion.System } satisfies WithSpringConfig,
} as const;

/** Stiffness and damping ratio; mass 1. */
const fab = (k: number, zeta: number) =>
  ({ mass: 1, stiffness: k, damping: 2 * zeta * Math.sqrt(k), reduceMotion: ReduceMotion.System }) satisfies WithSpringConfig;

/**
 * The springs of the main pages, taken from the interactive prototype. Each is a stiffness and a damping ratio, so
 * how far one overshoots is read straight off the second number.
 */
export const flow = {
  /** One main page giving way to another. */
  page: fab(240, 0.88),
  /** The week strip opening into the month, and back. */
  month: fab(280, 0.8),
  /** The edges of the selected day's pill: the front one runs ahead, the back one catches up. */
  lead: fab(640, 0.74),
  trail: fab(250, 0.78),
  /** Rings filling. */
  ring: fab(70, 0.86),
  /** Charts drawing themselves, and a night coming apart into its phases. */
  draw: fab(48, 1),
  /** The energy curve swelling out of the rail. */
  curve: fab(90, 0.68),
  /** Blocks arriving on a page. */
  wake: fab(230, 0.68),
  /** Words giving way to other words. */
  say: fab(380, 1),
  /** The glow behind the pages. */
  aurora: fab(40, 0.7),
} as const;

/** The microphone level (`voice/dictation.ts`). Move it with `withMomentum`. */
export const fabSpring = {
  level: fab(300, 0.55),
} as const;

/**
 * A spring that stops at its target instead of passing it: for things that leave the screen or close, where an
 * overshoot would show what lies beyond. One helper, so "no overshoot" is spelled the same everywhere.
 * A worklet: gesture callbacks on the UI thread call it synchronously (Home's review pull, the phase sheet).
 */
export const landing = <T extends WithSpringConfig>(s: T) => {
  'worklet';
  return { ...s, overshootClamping: true } satisfies WithSpringConfig;
};

/**
 * A page or strip sliding to its slot (the Timeline's days). Like `settle` without overshoot: past the slot nothing
 * is drawn yet. It also counts as arrived once it is within about a point of the slot. The default waits for a
 * far smaller remainder, about a quarter of a second after the page looks still, and the day only changes on arrival.
 */
export const PAGE_SETTLE = { ...landing(spring.settle), energyThreshold: 4e-6 } satisfies WithSpringConfig;

/**
 * Home's review pull starts against a detent: the first `breakPt` of finger travel moves Home only `givePt`-ish
 * (rubber band, about 11 pt at the break) with soft friction ticks, then it snaps free and catches up to the finger.
 */
export const detent = { breakPt: 36, givePt: 24 } as const;

const safe = (f: () => Promise<void>) => {
  if (Platform.OS === 'web') return;
  f().catch(() => undefined);
};

export const haptic = {
  tick: () => safe(() => Haptics.selectionAsync()),
  tap: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  firm: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warn: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  /** Friction while pulling against a hold: very soft, made to repeat in quick succession. */
  friction: () => safe(() => Platform.OS === 'android'
    ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Frequent_Tick)
    : Haptics.selectionAsync()),
  /** Breaking free of that hold: one crisp click. */
  snap: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid)),
};

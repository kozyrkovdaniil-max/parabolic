/**
 * Stand-ins for the native modules, so the app's real components render in Node under react-test-renderer.
 * Only the React side is real here: every component function, hook, selector and engine call runs as it does on
 * the phone; native views, the UI thread and gestures do not exist. The harness therefore measures React work
 * (which components render, how often, and how long their JavaScript takes), not frames.
 */
import { createElement, useMemo, useRef, type ReactNode } from 'react';

/** Answers any property read or call with itself: enums, chained builders (`FadeIn.duration(180).delay(80)`), no-op functions. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const U: any = new Proxy(function universal() {}, {
  get(_t, k) {
    if (k === 'then' || k === '$$typeof' || k === Symbol.iterator || k === 'displayName' || k === 'prototype' || k === 'defaultProps') return undefined;
    if (k === Symbol.toPrimitive) return () => 0;
    return U;
  },
  apply: () => U,
  construct: () => U,
});

type Props = Record<string, unknown> & { children?: ReactNode | ((state: { pressed: boolean }) => ReactNode) };
const hosts = new Map<string, (p: Props) => ReactNode>();
/** A native view: renders its children under a host element of that name. */
export function host(name: string) {
  let C = hosts.get(name);
  if (!C) {
    C = ({ children, ...p }: Props) => createElement(name, p, typeof children === 'function' ? children({ pressed: false }) : children);
    Object.defineProperty(C, 'name', { value: `Host(${name})` });
    hosts.set(name, C);
  }
  return C;
}

/** A module whose named exports are made on demand: `Xyz` is a view, `useXyz` a hook that returns nothing useful, the rest no-ops. */
export function auto(known: Record<string, unknown> = {}, prefix = '', notViews?: RegExp): Record<string, unknown> {
  const made = new Map<string, unknown>();
  return new Proxy(known, {
    has: () => true,
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (k in t) return t[k];
      if (k === 'then') return undefined;
      if (k === '__esModule') return true;
      if (!made.has(k)) made.set(k, /^[A-Z]/.test(k) && !/^[A-Z0-9_]+$/.test(k) && !notViews?.test(k) ? host(prefix + k) : /^use[A-Z]/.test(k) ? () => U : U);
      return made.get(k);
    },
  });
}

/** Reanimated's capitalised names that are not views: layout animations and easing, which are built by chained calls. */
const BUILDERS = /^(Fade|Slide|Zoom|Bounce|Flip|Stretch|Roll|Rotate|LightSpeed|Pinwheel|Linear|Layout|Sequenced|Curved|Jumping|Entry|Exit|Keyframe|Easing|Extrapolat)/;

export const WINDOW = { width: 412, height: 915, scale: 2.625, fontScale: 1 };
const INSETS = { top: 40, bottom: 24, left: 0, right: 0 };
const sub = () => ({ remove() {} });

function list({ data, renderItem, keyExtractor, ListHeaderComponent, ListFooterComponent, ListEmptyComponent }: {
  data?: readonly unknown[]; renderItem(info: { item: unknown; index: number }): ReactNode; keyExtractor?(item: unknown, index: number): string;
  ListHeaderComponent?: ReactNode; ListFooterComponent?: ReactNode; ListEmptyComponent?: ReactNode;
}) {
  const items = data ?? [];
  return createElement('FlatList', null, ListHeaderComponent as ReactNode, items.length === 0 ? ListEmptyComponent as ReactNode : null,
    ...items.map((item, index) => createElement('Cell', { key: keyExtractor?.(item, index) ?? String(index) }, renderItem({ item, index }))), ListFooterComponent as ReactNode);
}

export const reactNative = () => auto({
  StyleSheet: { create: <T,>(s: T) => s, absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, hairlineWidth: 1, flatten: <T,>(s: T) => s, compose: (a: unknown, b: unknown) => [a, b] },
  Platform: { OS: 'android', Version: 36, select: (o: Record<string, unknown>) => o.android ?? o.native ?? o.default },
  Dimensions: { get: () => WINDOW, addEventListener: sub },
  useWindowDimensions: () => WINDOW,
  useColorScheme: () => 'dark',
  AppState: { currentState: 'active', addEventListener: sub },
  BackHandler: { addEventListener: sub, exitApp() {} },
  Keyboard: { dismiss() {}, addListener: sub, isVisible: () => false },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, isScreenReaderEnabled: async () => false, addEventListener: sub, announceForAccessibility() {} },
  PixelRatio: { get: () => WINDOW.scale, getFontScale: () => 1, roundToNearestPixel: (n: number) => n },
  InteractionManager: { runAfterInteractions: (f?: () => void) => { f?.(); return { cancel() {} }; } },
  I18nManager: { isRTL: false },
  NativeModules: {},
  FlatList: list,
});

interface SV<T> { value: T; get(): T; set(v: T | ((prev: T) => T)): void }
function shared<T>(init: T): SV<T> {
  return { value: init, get() { return this.value; }, set(v) { this.value = typeof v === 'function' ? (v as (prev: T) => T)(this.value) : v; } };
}

export const reanimated = () => {
  const Animated = auto({ createAnimatedComponent: <T,>(c: T) => c, FlatList: list }, 'Animated.');
  return auto({
    default: Animated,
    useSharedValue<T>(init: T) { const r = useRef<SV<T> | null>(null); return (r.current ??= shared(init)); },
    // As on the phone: one object for the component's life, reading the latest function.
    useDerivedValue<T>(fn: () => T) {
      const latest = useRef(fn);
      latest.current = fn;
      const r = useRef<{ readonly value: T; get(): T } | null>(null);
      return (r.current ??= { get value() { return latest.current(); }, get: () => latest.current() });
    },
    // On the phone these run on the UI thread. Here they are not run at all.
    useAnimatedStyle: () => EMPTY,
    useAnimatedProps: () => EMPTY,
    useAnimatedReaction() {},
    useAnimatedScrollHandler: () => NOOP,
    useAnimatedRef: () => useRef(null),
    useFrameCallback: () => FRAME,
    useReducedMotion: () => false,
    // An animation lands at once and reports that it finished.
    withSpring: (v: unknown, _c?: unknown, done?: (finished: boolean) => void) => { done?.(true); return v; },
    withTiming: (v: unknown, _c?: unknown, done?: (finished: boolean) => void) => { done?.(true); return v; },
    withDelay: (_ms: number, v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (...v: unknown[]) => v[v.length - 1],
    cancelAnimation() {}, scrollTo() {}, measure: () => null,
    runOnJS: <T,>(f: T) => f, runOnUI: <T,>(f: T) => f,
    makeMutable: shared,
    interpolate: () => 0, interpolateColor: () => '#000000',
    ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
  }, '', BUILDERS);
};
const EMPTY = {};
const NOOP = () => {};
const FRAME = { setActive() {}, isActive: false };

/**
 * As in Gesture Handler 3 (`useGesture`): the gesture object is new whenever the config object is new, and each
 * new one costs a native `setGestureHandlerConfig` call on the phone. `reconfigured` counts those.
 */
export const gestures = { reconfigured: 0 };
const gesture = (c: unknown) => useMemo(() => { gestures.reconfigured++; return { c }; }, [c]);
export const gestureHandler = () => auto({
  GestureDetector: ({ children }: { children?: ReactNode }) => children,
  usePanGesture: gesture, usePinchGesture: gesture, useTapGesture: gesture, useLongPressGesture: gesture, useManualGesture: gesture,
  GestureStateManager: { activate() {}, deactivate() {}, fail() {} },
  useSimultaneousGestures: (...g: unknown[]) => ({ g }), useExclusiveGestures: (...g: unknown[]) => ({ g }), useCompetingGestures: (...g: unknown[]) => ({ g }),
});

/** Skia: `Skia` answers every call with itself, its components are host views, and there is nothing to snapshot. */
export const skia = () => auto({ Skia: U, FilterMode: U, MipmapMode: U, TileMode: U, makeImageFromView: async () => null }, 'Skia.');

export const worklets = () => auto({
  scheduleOnRN: (f: (...a: unknown[]) => unknown, ...a: unknown[]) => f(...a),
  scheduleOnUI: (f: (...a: unknown[]) => unknown, ...a: unknown[]) => f(...a),
  runOnJS: <T,>(f: T) => f, runOnUI: <T,>(f: T) => f,
});

export const safeArea = () => auto({ useSafeAreaInsets: () => INSETS, useSafeAreaFrame: () => ({ x: 0, y: 0, ...WINDOW }) });

/** Every navigation call the app made, so a scenario can check where a tap went. */
export const navigated: unknown[] = [];
const router = { push: (h: unknown) => { navigated.push(h); }, navigate: (h: unknown) => { navigated.push(h); }, replace: (h: unknown) => { navigated.push(h); }, back() {}, setParams() {}, dismissTo() {}, canGoBack: () => true, dismiss() {} };
export const expoRouter = () => auto({
  router, useRouter: () => router, usePathname: () => '/', useSegments: () => [], useLocalSearchParams: () => PARAMS, useGlobalSearchParams: () => PARAMS,
  useFocusEffect() {}, useNavigation: () => U, Redirect: () => null, Link: host('Link'),
});
/** The route parameters every screen reads. A test sets one and removes it again. */
export const PARAMS: Record<string, string> = {};

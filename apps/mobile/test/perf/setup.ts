/**
 * Runs before every render-count test: installs the commit listener React DevTools would use. It must exist
 * before React's renderer loads. The smoke test uses the same setup and native stand-ins.
 */
import { Fragment, act, createElement, type ReactElement } from 'react';
import type { ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';
import { onCommit } from './counter';

(globalThis as Record<string, unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  isDisabled: false, supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE() {},
  onCommitFiberRoot: (_id: number, root: { current: unknown }) => onCommit(root),
  onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
};
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as Record<string, unknown>).__DEV__ = false;
// Nothing here may reach a network: the weather refresh asks and is told it is offline.
globalThis.fetch = () => Promise.reject(new Error('offline: render harness'));
// Run only the callbacks queued for this frame. A callback can schedule work for the following frame.
const frames = new Map<number, FrameRequestCallback>();
let nextFrameId = 0;
globalThis.requestAnimationFrame = callback => {
  const id = ++nextFrameId;
  frames.set(id, callback);
  return id;
};
globalThis.cancelAnimationFrame = id => { if (id != null) frames.delete(id); };

/** Runs queued frame callbacks until there are none, or only the first `limit` frames, to stop part way through start-up. */
export async function flushFrames(limit = Infinity) {
  for (let frame = 0; frames.size > 0 && frame < limit; frame++) {
    if (frame === 10) throw new Error('Frame callbacks did not settle');
    const ids = [...frames.keys()];
    const now = performance.now();
    await act(() => {
      for (const id of ids) {
        const callback = frames.get(id);
        frames.delete(id);
        callback?.(now);
      }
    });
  }
}

let frameClock = 0;
/** Lets `ms` pass in 16 ms frames, on a made-up clock that only moves forward, together with the fake timers. */
export async function runFrames(ms: number) {
  for (let t = 0; t < ms; t += 16) {
    await act(() => {
      frameClock += 16;
      vi.advanceTimersByTime(16);
      for (const id of [...frames.keys()]) {
        const callback = frames.get(id);
        frames.delete(id);
        callback?.(frameClock);
      }
    });
  }
}

export const EPOCH = '2026-10-20T10:40:00Z';

beforeEach(() => {
  // Keep the world clock fixed and park delayed UI work outside the measured frames.
  // React's Profiler still uses real monotonic time.
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(EPOCH));
  const printError = console.error;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (!String(args[0]).includes('react-test-renderer is deprecated')) printError(...args);
  });
});

afterEach(() => {
  frames.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

export async function world() {
  const { useStore } = await import('@/state/store');
  const { MainPager } = await import('@/components/main-pager');
  const { ToastHost } = await import('@/components/toast');
  const start = () => {
    useStore.setState(useStore.getInitialState(), true);
    useStore.getState().setDemo(true);
    useStore.getState().setStorage('memory');
  };
  const App = () => createElement(Fragment, null, createElement(MainPager), createElement(ToastHost));
  return { useStore, start, App };
}

export async function withMounted(node: ReactElement, run: (tree: ReactTestRenderer) => Promise<void>) {
  const { create } = await import('react-test-renderer');
  let tree: ReactTestRenderer | undefined;
  try {
    await act(() => { tree = create(node); });
    if (!tree) throw new Error('Renderer did not create a tree');
    await run(tree);
  } finally {
    if (tree) await act(() => { tree?.unmount(); });
  }
}

// The native modules, swapped for the stand-ins in `stubs.ts`.
vi.mock('react-native', async () => (await import('./stubs')).reactNative());
vi.mock('number-flow-react-native', async () => {
  const { host } = await import('./stubs');
  return { NumberFlow: host('NumberFlow'), TimeFlow: host('TimeFlow') };
});
vi.mock('@swmansion/react-native-bottom-sheet', async () => (await import('./stubs')).auto());
vi.mock('react-native-reanimated', async () => (await import('./stubs')).reanimated());
vi.mock('react-native-gesture-handler', async () => (await import('./stubs')).gestureHandler());
// Lands at once and reports it, like the `withSpring` stand-in.
vi.mock('@/design/momentum', () => ({
  withMomentum: (to: number, _s: unknown, o?: { done?(finished: boolean): void }) => { o?.done?.(true); return to; },
}));
vi.mock('react-native-worklets', async () => (await import('./stubs')).worklets());
vi.mock('react-native-safe-area-context', async () => (await import('./stubs')).safeArea());
vi.mock('expo-router', async () => (await import('./stubs')).expoRouter());
vi.mock('react-native-svg', async () => { const s = await import('./stubs'); return s.auto({ default: s.host('Svg') }, 'Svg.'); });
vi.mock('@shopify/react-native-skia', async () => (await import('./stubs')).skia());
vi.mock('expo-blur', async () => (await import('./stubs')).auto());
vi.mock('expo-status-bar', async () => (await import('./stubs')).auto());
vi.mock('expo-haptics', async () => (await import('./stubs')).auto());
vi.mock('expo-symbols', async () => (await import('./stubs')).auto());
vi.mock('expo-image', async () => (await import('./stubs')).auto());
vi.mock('expo-glass-effect', async () => (await import('./stubs')).auto());
vi.mock('expo-secure-store', async () => (await import('./stubs')).auto());
vi.mock('expo-sqlite', async () => (await import('./stubs')).auto());
vi.mock('expo-crypto', async () => (await import('./stubs')).auto());
vi.mock('expo-calendar/legacy', async () => (await import('./stubs')).auto());
vi.mock('expo-speech-recognition', async () => (await import('./stubs')).auto());
vi.mock('expo-sharing', async () => (await import('./stubs')).auto());
vi.mock('expo-file-system', async () => (await import('./stubs')).auto());
vi.mock('expo-screen-orientation', async () => (await import('./stubs')).auto());
vi.mock('expo-splash-screen', async () => (await import('./stubs')).auto());
vi.mock('expo-linking', async () => (await import('./stubs')).auto());
vi.mock('expo-device', async () => (await import('./stubs')).auto());
vi.mock('expo-constants', async () => (await import('./stubs')).auto());
vi.mock('expo-web-browser', async () => (await import('./stubs')).auto());
vi.mock('expo-system-ui', async () => (await import('./stubs')).auto());
vi.mock('expo-font', async () => (await import('./stubs')).auto());
vi.mock('react-native-health-connect', async () => (await import('./stubs')).auto());
vi.mock('expo', async () => (await import('./stubs')).auto());
vi.mock('@expo/ui', async () => (await import('./stubs')).auto());
vi.mock('expo-router/native-stack', async () => (await import('./stubs')).auto());
vi.mock('expo-router/react-navigation', async () => (await import('./stubs')).auto());
// Dictation loads its native module with `require`, which a mock cannot reach; the microphone is not part of this.
vi.mock('@/voice/dictation', async () => (await import('./stubs')).auto());

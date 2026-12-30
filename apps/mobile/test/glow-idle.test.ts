/**
 * The sky's clock: an active frame callback asks the phone for a frame on every refresh, even when it changes nothing.
 * So it must be off, not merely idle, whenever nobody can see the sky.
 */
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { flushFrames, withMounted } from './perf/setup';

type Reaction = { read(): unknown; react(cur: unknown, prev: unknown): void; prev: unknown };

async function sky(run: (s: Awaited<ReturnType<typeof make>>) => Promise<void>, o: { pager?: number; reduce?: boolean } = {}) {
  vi.resetModules();
  const s = await make(o);
  await withMounted(s.element, async () => { await s.settle(); await run(s); });
}

async function make({ pager, reduce = false }: { pager?: number; reduce?: boolean }) {
  const clock = { on: false, tick: (_: { timestamp: number }) => {}, setActive(v: boolean) { clock.on = v; } };
  const reactions = new Map<number, Reaction>();
  const poses: (() => { transform: object[] })[] = [];
  let slot = 0;
  let focus: (() => (() => void) | undefined) | undefined;
  vi.doMock('react-native-reanimated', async () => {
    const real = (await import('./perf/stubs')).reanimated();
    return new Proxy(real, {
      get(t, k) {
        if (k === 'useFrameCallback') return (f: typeof clock.tick) => { clock.tick = f; return clock; };
        if (k === 'useReducedMotion') return () => reduce;
        if (k === 'useAnimatedStyle') return (f: () => { transform: object[] }) => { poses.push(f); return {}; };
        if (k === 'useAnimatedReaction') return (read: Reaction['read'], react: Reaction['react']) => {
          const old = reactions.get(slot);
          reactions.set(slot, { read, react, prev: old ? old.prev : null });
        };
        return Reflect.get(t, k) as unknown;
      },
    });
  });
  vi.doMock('expo-router', async () => {
    const real = (await import('./perf/stubs')).expoRouter();
    return new Proxy(real, { get: (t, k) => (k === 'useFocusEffect' ? (f: typeof focus) => { focus = f; } : Reflect.get(t, k) as unknown) });
  });
  const { AppState } = await import('react-native');
  const apps = new Set<(state: string) => void>();
  vi.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, f: (state: string) => void) => { apps.add(f); return { remove: () => apps.delete(f) }; }) as never);
  const { GlowBackground } = await import('@/components/home/glow-background');
  const pos = pager == null ? undefined : { value: pager, get() { return this.value; }, set(v: number) { this.value = v; } };
  let blur: (() => void) | undefined;
  /** Reactions run after a shared value changes, as on the UI thread. */
  const settle = async () => {
    await act(async () => { for (const r of reactions.values()) { const cur = r.read(); if (cur !== r.prev) { const prev = r.prev; r.prev = cur; r.react(cur, prev); } } });
  };
  slot = 0;
  return {
    clock, settle,
    element: createElement(GlowBackground, { pager: pos as never, pagerIndex: 1 }),
    async focus() { await act(async () => { blur = focus?.(); }); },
    async blur() { await act(async () => { blur?.(); }); },
    async app(state: string) { await act(async () => { apps.forEach(f => f(state)); }); },
    async page(v: number) { pos?.set(v); await settle(); },
    pose: () => JSON.stringify(poses.at(-1)?.()),
  };
}

describe('the sky’s clock', () => {
  it('runs while Home is on show', async () => {
    await sky(async s => { await s.focus(); expect(s.clock.on).toBe(true); }, { pager: 1 });
  });

  it('stops once Home is fully off screen, so the Timeline can go idle', async () => {
    await sky(async s => {
      await s.focus();
      await s.page(1.6);
      expect(s.clock.on).toBe(true); // still showing an edge
      await s.page(2);
      expect(s.clock.on).toBe(false);
    }, { pager: 1 });
  });

  it('starts again when an edge of Home shows, already in the right place', async () => {
    await sky(async s => {
      await s.focus();
      await s.page(2);
      const before = s.pose();
      await s.page(1.99);
      expect(s.clock.on).toBe(true);
      await flushFrames(1); // the first frame, before the clock itself has ticked
      expect(s.pose()).not.toBe(before);
    }, { pager: 1 });
  });

  it('stays off when the app comes back while the Timeline is showing', async () => {
    await sky(async s => {
      await s.focus();
      await s.page(2);
      await s.app('background');
      await s.app('active');
      expect(s.clock.on).toBe(false);
      await s.page(1);
      expect(s.clock.on).toBe(true);
    }, { pager: 1 });
  });

  it('stays off when a screen over the Timeline closes', async () => {
    await sky(async s => {
      await s.focus();
      await s.page(2);
      await s.blur();
      await s.focus();
      expect(s.clock.on).toBe(false);
    }, { pager: 1 });
  });

  it('stops in the background and when another screen covers it', async () => {
    await sky(async s => {
      await s.focus();
      await s.app('background');
      expect(s.clock.on).toBe(false);
      await s.app('active');
      expect(s.clock.on).toBe(true);
      await s.blur();
      expect(s.clock.on).toBe(false);
    });
  });

  it('never runs with Reduce Motion', async () => {
    await sky(async s => { await s.focus(); await s.page(2); await s.page(1); expect(s.clock.on).toBe(false); }, { pager: 1, reduce: true });
  });
});

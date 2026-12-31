import { act, createElement } from 'react';
import type { ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { flushFrames, withMounted, world } from './perf/setup';

describe('a reading, inside Health', () => {
  const said = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());
  const pressable = (tree: ReactTestRenderer, label: RegExp) => tree.root.findAll(n => label.test(String(n.props.accessibilityLabel)) && typeof n.props.onPress === 'function')[0];
  const press = async (tree: ReactTestRenderer, label: RegExp) => { await act(async () => { pressable(tree, label)!.props.onPress({ nativeEvent: {} }); }); await flushFrames(); };
  const onHealth = async (run: (tree: ReactTestRenderer, w: Awaited<ReturnType<typeof world>>) => Promise<void>) => {
    const w = await world();
    w.start();
    await withMounted(createElement(w.App), async tree => {
      await flushFrames();
      await act(async () => { w.useStore.getState().requestPage(3); });
      await flushFrames();
      await run(tree, w);
    });
  };

  it.each([['Sleep', /When you slept/], ['HRV', /Against your range/], ['Resting heart rate', /Against your usual/]])('opens %s in place, with no page pushed, and goes back', async (name, inside) => {
    await onHealth(async tree => {
      const { router } = await import('expo-router');
      const push = vi.spyOn(router, 'push');
      expect(said(tree)).not.toMatch(inside);
      await press(tree, new RegExp(`^${name}: `));
      expect(said(tree)).toMatch(inside);
      expect(push).not.toHaveBeenCalled();
      expect(tree.root.findAll(n => n.props.accessibilityLabel === 'Calendar').length).toBeGreaterThan(0); // the top is still there
      expect(said(tree)).not.toMatch(/undefined|NaN|\[object/);
      await press(tree, /^Back to Health$/);
      push.mockRestore();
      const list = tree.root.findAll(n => typeof n.type === 'string' && n.props.pointerEvents === 'auto' && n.findAll(t => /^Sleep: /.test(String(t.props.accessibilityLabel))).length > 0);
      expect(list.length).toBeGreaterThan(0); // the list takes touches again
    });
  });

  it('shows the list again after you leave Health with a reading open', async () => {
    await onHealth(async (tree, { useStore }) => {
      await press(tree, /^Sleep: /);
      await act(async () => { useStore.getState().requestPage(1); });
      await act(async () => { vi.advanceTimersByTime(400); });
      expect(pressable(tree, /^Back to Health$/)).toBeUndefined();
    });
  });

  it('is still a page of its own for a link, with a title and a way back', async () => {
    const w = await world();
    w.start();
    const { SleepDetail } = await import('@/components/insights/sleep-detail');
    await withMounted(createElement(SleepDetail), async tree => {
      await flushFrames();
      expect(pressable(tree, /^Back$/)).toBeDefined();
      expect(pressable(tree, /^Back to Health$/)).toBeUndefined();
    });
  });
});

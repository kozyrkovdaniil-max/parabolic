import { act, createElement } from 'react';
import type { ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it } from 'vitest';
import { flushFrames, withMounted, world } from './perf/setup';

describe('last night, inside the Sleep page', () => {
  const said = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());
  /** The choice whose text is `label`: the innermost pressable that holds it. */
  const option = (tree: ReactTestRenderer, label: string) =>
    tree.root.findAll(n => n.props.accessibilityRole === 'radio' && typeof n.props.onPress === 'function' && n.findAll(t => t.props.children === label).length > 0).at(-1);
  const open = async (run: (tree: ReactTestRenderer) => Promise<void>, prepare?: (w: Awaited<ReturnType<typeof world>>) => void) => {
    const w = await world();
    w.start();
    prepare?.(w);
    const { SleepDetail } = await import('@/components/insights/sleep-detail');
    await withMounted(createElement(SleepDetail), async tree => { await flushFrames(); await run(tree); });
  };

  it('opens the phases where the 14 nights were, and goes back', async () => {
    await open(async tree => {
      expect(said(tree)).toMatch(/When you slept/);
      expect(said(tree)).not.toMatch(/Against your own range/);
      await act(async () => { option(tree, 'Last night')!.props.onPress(); });
      await flushFrames();
      expect(said(tree)).toMatch(/Against your own range/);
      expect(said(tree)).not.toMatch(/When you slept/);
      expect(said(tree)).toMatch(/Counted today/); // the rest of the page stays
      expect(said(tree)).not.toMatch(/undefined|NaN|\[object/);
      await act(async () => { option(tree, '14 nights')!.props.onPress(); });
      expect(said(tree)).toMatch(/When you slept/);
    });
  });

  it('offers no choice when there is no reading for last night', async () => {
    await open(async tree => {
      expect(option(tree, 'Last night')).toBeUndefined();
      expect(said(tree)).toMatch(/When you slept/);
    }, w => w.useStore.setState({ samples: [] }));
  });
});

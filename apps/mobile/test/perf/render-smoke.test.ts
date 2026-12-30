import { act, createElement } from 'react';
import type { ReactTestInstance, ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { addDays } from '@parabolic/shared';
import { flushFrames, withMounted, world } from './setup';
import { PAGE } from '../../src/components/pages';

it('mounts Home and its deferred Timeline in Node, with nothing made up beside them', async () => {
  const { start, App } = await world();
  start();
  await withMounted(createElement(App), async tree => {
    expect(JSON.stringify(tree.toJSON())).toMatch(/Good (morning|afternoon|evening)\./);

    await flushFrames();
    const hasControl = (label: string) => tree.root.findAll(node => node.props.accessibilityLabel === label).length > 0;
    expect(hasControl('Next')).toBe(true);
    // No Holding co. page, and no Delegate in the plus menu.
    expect(hasControl('Who works for you: the org chart')).toBe(false);
    const fab = tree.root.findAll(n => Array.isArray(n.props.items) && 'onAdd' in n.props)[0]!;
    expect((fab.props.items as { key: string }[]).map(a => a.key)).toEqual(['event', 'focus', 'next']);
    expect(fab.props.addLabel).toBe('Add a task');
  });
});

it('opens the Timeline and returns Home when something asks for those pages', async () => {
  const { useStore, start, App } = await world();
  start();
  await withMounted(createElement(App), async tree => {
    await flushFrames();
    const page = () => tree.root.findAll(n => 'onSearch' in n.props && 'onPage' in n.props)[0]!.props.page as number;
    await act(async () => { useStore.getState().requestPage(PAGE.timeline); });
    expect(page()).toBe(PAGE.timeline);
    await act(async () => { useStore.getState().requestPage(PAGE.home); });
    expect(page()).toBe(PAGE.home);
  });
});

it('keeps demo switches and the benchmark out of Settings, and keeps Timings', async () => {
  const { start } = await world();
  start();
  const { default: Settings } = await import('@/app/settings');
  const { default: Developer } = await import('@/app/developer');
  await withMounted(createElement(Settings), async tree => {
    const shown = JSON.stringify(tree.toJSON());
    expect(shown).toMatch(/Timings/);
    expect(shown).not.toMatch(/Demo data|Demo clock|Developer/);
  });
  await withMounted(createElement(Developer), async tree => {
    const shown = JSON.stringify(tree.toJSON());
    expect(shown).toMatch(/Record timings/);
    expect(shown).not.toMatch(/Run benchmark|Engine benchmark/);
  });
});

/** The Timeline's carousel, found by the two props only it has. */
const carouselOf = (tree: ReactTestRenderer) => tree.root.findAll(n => typeof n.props.onPreview === 'function' && typeof n.props.renderPage === 'function')[0];
const pageCount = (carousel: ReactTestInstance | undefined) =>
  carousel?.findAll(n => typeof n.type === 'function' && (n.type as { name?: string }).name === 'Page').length ?? 0;

const nextButton = (tree: ReactTestRenderer) =>
  tree.root.findAll(n => n.props.accessibilityLabel === 'Next' && typeof n.props.onPress === 'function')[0]!.props.onPress as () => void;

/** The carousel's swipe, as the gesture stand-in keeps it: the config the component handed to Gesture Handler. */
function swipeOf(tree: ReactTestRenderer) {
  const detector = carouselOf(tree)!.findAll(n => n.props.gesture?.g !== undefined)[0]!;
  return detector.props.gesture.g[0].c as { onActivate(): void; onUpdate(e: { translationX: number }): void; onDeactivate(e: { translationX: number; velocityX: number }): void };
}

/** Start-up finished on Home: the pager built the Timeline, and nothing has asked for its neighbours. */
async function onHome(run: (tree: ReactTestRenderer, at: () => { days: number; pages: number }) => Promise<void>, before?: (useStore: Awaited<ReturnType<typeof world>>['useStore']) => void) {
  const { useStore, start, App } = await world();
  start();
  before?.(useStore);
  await withMounted(createElement(App), async tree => {
    await flushFrames();
    const { selectedDay, settings } = useStore.getState();
    const at = () => ({
      days: [-2, -1, 0, 1, 2].find(n => addDays(selectedDay, n, settings.timeZone) === useStore.getState().selectedDay) ?? NaN,
      pages: pageCount(carouselOf(tree)),
    });
    await run(tree, at);
  });
}

const toTimeline = async () => {
  const { useStore } = await import('@/state/store');
  await act(async () => { useStore.getState().requestPage(PAGE.timeline); });
  await flushFrames();
};

const previousButton = (tree: ReactTestRenderer) =>
  tree.root.findAll(n => n.props.accessibilityLabel === 'Previous' && typeof n.props.onPress === 'function')[0]!.props.onPress as () => void;

/** Where the strip is, as the carousel's pages are told it. */
const stripAt = (tree: ReactTestRenderer) =>
  (carouselOf(tree)!.findAll(n => typeof n.type === 'function' && (n.type as { name?: string }).name === 'Page')[0]!.props.pos as { get(): number }).get();

it('builds only the showing day while Home is on screen', async () => {
  await onHome(async (_tree, at) => {
    expect(at()).toEqual({ days: 0, pages: 1 });
  });
});

it('builds the neighbouring days two frames after the Timeline comes into view', async () => {
  await onHome(async (_tree, at) => {
    const { useStore } = await import('@/state/store');
    await act(async () => { useStore.getState().requestPage(PAGE.timeline); });
    await flushFrames(1);
    expect(at().pages).toBe(1);
    await flushFrames();
    expect(at()).toEqual({ days: 0, pages: 3 });
  });
});

it('wakes a carousel that appears while the Timeline is already in view', async () => {
  await onHome(async (_tree, at) => {
    const { useStore } = await import('@/state/store');
    await act(async () => { useStore.getState().setTimelineView('week'); });
    await toTimeline();
    await act(async () => { useStore.getState().setTimelineView('day'); });
    await flushFrames();
    expect(at().pages).toBe(3);
  });
});

it('draws only the days on screen in the week grid until the Timeline comes into view', async () => {
  const columns = (tree: ReactTestRenderer) =>
    tree.root.findAll(n => typeof n.type === 'function' && (n.type as { name?: string }).name === 'StripColumn').length;
  await onHome(async tree => {
    await act(() => { vi.advanceTimersByTime(1000); });
    const shown = columns(tree);
    await toTimeline();
    await act(() => { vi.advanceTimersByTime(1000); });
    expect(columns(tree)).toBe(shown * 3); // the week before and the week after, heads and bodies alike
  }, useStore => useStore.getState().setTimelineView('week'));
});

it('keeps a press of Next made before the neighbours exist and runs it once', async () => {
  await onHome(async (tree, at) => {
    await act(async () => { nextButton(tree)(); });
    await flushFrames();
    expect(at()).toEqual({ days: 1, pages: 3 });
  });
});

it('moves two days for two quick presses of Next, before the neighbours exist and after', async () => {
  await onHome(async (tree, at) => {
    await act(async () => { nextButton(tree)(); nextButton(tree)(); });
    await flushFrames();
    expect(at()).toEqual({ days: 2, pages: 3 });
    await act(async () => { previousButton(tree)(); previousButton(tree)(); });
    expect(at()).toEqual({ days: 0, pages: 3 });
  });
});

it('ends on the same day for Next then Previous, before the neighbours exist and after', async () => {
  await onHome(async (tree, at) => {
    await act(async () => { nextButton(tree)(); previousButton(tree)(); });
    await flushFrames();
    expect(at()).toEqual({ days: 0, pages: 3 });
    await act(async () => { nextButton(tree)(); previousButton(tree)(); });
    expect(at()).toEqual({ days: 0, pages: 3 });
  });
});

it('keeps a swipe released before the neighbours exist and runs it once', async () => {
  await onHome(async (tree, at) => {
    const swipe = swipeOf(tree);
    // One act: the release happens before React has committed the neighbours the touch asked for.
    await act(async () => { swipe.onActivate(); swipe.onDeactivate({ translationX: -300, velocityX: 0 }); });
    await flushFrames();
    expect(at()).toEqual({ days: 1, pages: 3 });
  });
});

it('does not jump under the finger when the neighbours arrive mid-swipe, and judges the whole swipe on release', async () => {
  await onHome(async (tree, at) => {
    await act(async () => { swipeOf(tree).onActivate(); });
    expect(at().pages).toBe(3);
    await act(async () => { swipeOf(tree).onUpdate({ translationX: -120 }); });
    expect(stripAt(tree)).toBe(0);
    await act(async () => { swipeOf(tree).onUpdate({ translationX: -161.2 }); });
    expect(stripAt(tree)).toBeCloseTo(0.1, 5);
    // 120 pt alone would be 29% of the width; the 41 pt since the neighbours arrived would not turn the page.
    await act(async () => { swipeOf(tree).onDeactivate({ translationX: -161.2, velocityX: 0 }); });
    expect(at().days).toBe(1);
    // The next swipe starts clean: the strip follows the finger from where it is.
    await act(async () => { swipeOf(tree).onActivate(); });
    await act(async () => { swipeOf(tree).onUpdate({ translationX: -41.2 }); });
    expect(stripAt(tree)).toBeCloseTo(1.1, 5);
    await act(async () => { swipeOf(tree).onDeactivate({ translationX: -41.2, velocityX: 0 }); });
    expect(at().days).toBe(1);
  });
});

it('builds the side panel only when it is first opened', async () => {
  await onHome(async tree => {
    const panel = () => tree.root.findAll(n => n.props.accessibilityLabel === 'Day menu').length;
    const element = () => tree.root.findAll(n => typeof n.props.onSelectView === 'function' && 'open' in n.props).length;
    await toTimeline();
    expect(element()).toBe(0);
    const open = tree.root.findAll(n => typeof n.props.onSidePanel === 'function')[0]!.props.onSidePanel as () => void;
    await act(async () => { open(); });
    expect(panel()).toBeGreaterThan(0);
  });
});

it('cancels the waiting work when the Timeline is taken away first', async () => {
  await onHome(async () => {
    const { useStore } = await import('@/state/store');
    await act(async () => { useStore.getState().requestPage(PAGE.timeline); });
  });
  await flushFrames(); // the carousel's frame was cancelled, so nothing runs on the unmounted tree
});

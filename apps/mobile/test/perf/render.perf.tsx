/**
 * Render counts and render time for the three main screens, over a fixed set of things a person does.
 * Run with `npm run perf:render`. It prints a table and writes `docs/perf/render-latest.json`.
 *
 * What is real: the app's own components, hooks, selectors, store and engine, on the demo world with a pinned clock.
 * What is not: native views, the UI thread, gestures and frames (see `stubs.ts`). "ms" is React's own render time
 * in Node on this machine, in a development build of React, so compare runs with each other, not with a phone.
 */
import { Profiler, act, type ReactNode } from 'react';
import type { ReactTestRenderer } from 'react-test-renderer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { rankNow } from '@parabolic/scheduler';
import { MINUTE, MONTH_NAMES, addDays, toWall } from '@parabolic/shared';
import { take, top, total } from './counter';
import { gestures } from './stubs';
import { EPOCH, flushFrames, withMounted, world } from './setup';

const RUNS = 7;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

let spent = 0;
let longest = 0; // the longest single commit: how long the app was busy without a break
const timed = (node: ReactNode) => <Profiler id="app" onRender={(_id, _phase, actual) => { spent += actual; longest = Math.max(longest, actual); }}>{node}</Profiler>;
const tenths = (ms: number) => Math.round(ms * 10) / 10;

function resetCounts() {
  take();
  spent = 0;
  longest = 0;
  gestures.reconfigured = 0;
}

function readRow(scenario: string, reportMounts = false) {
  const tally = take();
  const components = reportMounts ? tally.mounts : tally.renders;
  const screen = (name: string) => tally.screens.get(name) ?? new Map<string, number>();
  return {
    scenario,
    commits: tally.commits,
    renders: total(tally.renders),
    mounts: total(tally.mounts),
    gestures: gestures.reconfigured,
    who: top(components),
    all: top(components, 200),
    home: total(screen('HomePage')),
    homeWho: top(screen('HomePage'), 200),
    day: total(screen('DayPage')),
    dayWho: top(screen('DayPage'), 200),
    holding: total(screen('HoldingPage')),
    holdingWho: top(screen('HoldingPage'), 200),
    pager: total(screen('Pager')),
    pagerWho: top(screen('Pager'), 200),
  };
}

function samples(scenario: string, reportMounts = false) {
  const times: number[] = [];
  const blocks: number[] = [];
  let baseline: ReturnType<typeof readRow> | undefined;
  return {
    record() {
      const row = readRow(scenario, reportMounts);
      if (baseline) expect(row, `${scenario}: repetition ${times.length + 1} differs from repetition 1`).toEqual(baseline);
      baseline ??= row;
      times.push(spent);
      blocks.push(longest);
    },
    row() {
      if (!baseline) throw new Error(`No render samples for ${scenario}`);
      // "first run" is repetition 1, before the code has been warmed up.
      return { ...baseline, ms: tenths(median(times)), longestMs: tenths(median(blocks)), firstRunMs: tenths(blocks[0] ?? 0) };
    },
  };
}

/** The day view has no arrows: this is what its screen-reader step runs, and the same work as a swipe landing. */
function next(tree: ReactTestRenderer) {
  (tree.root.findAll(n => typeof n.props.onNext === 'function')[0]!.props.onNext as () => void)();
}

/** Presses the first control whose accessibility label matches. */
function press(tree: ReactTestRenderer, label: RegExp) {
  const hit = tree.root.findAll(n => typeof n.props.accessibilityLabel === 'string' && label.test(n.props.accessibilityLabel as string) && typeof n.props.onPress === 'function')[0];
  if (!hit) throw new Error(`no control labelled ${label}`);
  (hit.props.onPress as (e: unknown) => void)({ nativeEvent: { pageX: 0, pageY: 0, locationX: 0, locationY: 0 } });
}

describe('render counts on the main screens', () => {
  it('measures each scenario', async () => {
    const { useStore, start, App } = await world();
    const { currentEngineInput } = await import('@/state/engine');

    const first = samples('First frame: mount what the app opens on', true);
    const after = samples('After the first frame: the pages beside Home', true);
    for (let i = 0; i < RUNS; i++) {
      start();
      resetCounts();
      await withMounted(timed(<App />), async () => {
        first.record();
        resetCounts();
        await flushFrames();
        after.record();
      });
    }
    const rows = [first.row(), after.row()];

    const goTo = async (page: 1 | 2 | 3) => {
      await act(async () => { useStore.getState().requestPage(page); });
      await flushFrames();
    };
    /**
     * Mounts the app fresh, runs prepare, then measures the action and its deferred frame work. The Timeline has been
     * visited once and left, so its neighbouring days are built, as they are for most of a session.
     */
    const measure = async (scenario: string, step: (tree: ReactTestRenderer) => void, prepare?: (tree: ReactTestRenderer) => Promise<void>, visited = true) => {
      const sample = samples(scenario);
      for (let i = 0; i < RUNS; i++) {
        start();
        await withMounted(timed(<App />), async tree => {
          await flushFrames();
          if (visited) {
            await goTo(2);
            await goTo(1);
          }
          if (prepare) {
            await prepare(tree);
            await flushFrames();
          }
          resetCounts();
          await act(() => step(tree));
          await flushFrames();
          sample.record();
        });
      }
      rows.push(sample.row());
    };

    await measure('Timeline: next day (arrow; same work as a swipe landing)', tree => next(tree));
    await measure('Timeline: a swipe is released (the day it heads for is announced)', tree => {
      const s = useStore.getState();
      const carousel = tree.root.findAll(n => typeof n.props.onPreview === 'function' && typeof n.props.renderPage === 'function')[0];
      if (!carousel) throw new Error('no carousel');
      (carousel.props.onPreview as (d: number) => void)(addDays(s.selectedDay, 1, s.settings.timeZone));
    });
    await measure('Timeline: the third day forward in a row', tree => next(tree), async tree => { await act(async () => next(tree)); await act(async () => next(tree)); });
    await measure('Home: pick tomorrow on the week card', () => { const s = useStore.getState(); s.selectDay(addDays(s.selectedDay, 1, s.settings.timeZone)); });
    // The work moved off the launch: the days before and after, built when the Timeline first comes into view.
    await measure('Timeline: first arrival', () => useStore.getState().requestPage(2), undefined, false);
    await measure('Go from Home to the Timeline again', () => useStore.getState().requestPage(2));
    await measure('Timeline: switch to the week view', () => useStore.getState().setTimelineView('week'));
    await measure('A toast appears', () => useStore.getState().showToast('Saved'));
    await measure('Complete the top task', () => {
      // A fresh world has no skipped tasks, so the UI takes the engine's first result.
      const id = rankNow(currentEngineInput()).ranked[0]?.task.id;
      if (!id) throw new Error('No ranked task to complete');
      useStore.getState().complete(id);
      expect(useStore.getState().tasks.find(task => task.id === id)?.status).toBe('done');
    });
    await measure('Five minutes pass (clock tick)', () => useStore.setState(s => ({ now: s.now + 5 * MINUTE })));
    // Health stays built after its first visit. Off screen it should cost nothing.
    const sawHealth = async () => { await goTo(3); await goTo(1); };
    await measure('Five minutes pass, Health opened earlier', () => useStore.setState(s => ({ now: s.now + 5 * MINUTE })), sawHealth);
    await measure('Pick tomorrow, Health opened earlier', () => { const s = useStore.getState(); s.selectDay(addDays(s.selectedDay, 1, s.settings.timeZone)); }, sawHealth);
    await measure('Energy curve off', tree => press(tree, /^Energy curve$/));
    await measure('Calendar read that found nothing new', () => {
      const s = useStore.getState();
      useStore.setState({ demo: false });
      s.setCalendarEvents(s.events.filter(e => e.source !== 'parabolic').map(e => ({ ...e })));
    });

    const head = `| Scenario | Commits | Components re-rendered | of them in Home | Mounted | Gestures set up again | Render ms (median of ${RUNS}) | longest commit ms (median) | first run ms | Most re-rendered (mounted, for the first row) |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |`;
    const table = [head, ...rows.map(r => `| ${r.scenario} | ${r.commits} | ${r.renders} | ${r.home} | ${r.mounts} | ${r.gestures} | ${r.ms} | ${r.longestMs} | ${r.firstRunMs} | ${r.who} |`)].join('\n');
    console.log(`\n${table}\n`);
    const out = fileURLToPath(new URL('../../../../docs/perf/', import.meta.url));
    mkdirSync(out, { recursive: true });
    writeFileSync(`${out}render-latest.json`, `${JSON.stringify({ epoch: EPOCH, tz: useStore.getState().settings.timeZone, rows }, null, 2)}\n`);
    expect(rows.length).toBeGreaterThan(0);
  });

  // The sections read their own slice of the store; this makes sure none of them was left showing the old day.
  it('keeps every part of Home that shows the day in step with the picked day', async () => {
    const { useStore, start, App } = await world();
    start();
    await withMounted(<App />, async tree => {
      await flushFrames();
      const text = () => JSON.stringify(tree.toJSON());
      const before = useStore.getState();
      expect(text()).toMatch(/Good (morning|afternoon|evening)\./);
      const tomorrow = addDays(before.selectedDay, 1, before.settings.timeZone);
      await act(async () => { useStore.getState().selectDay(tomorrow); });
      expect(text()).toContain('Tomorrow.');
      const w = toWall(tomorrow, before.settings.timeZone);
      expect(text()).toContain(`${w.day} ${MONTH_NAMES[w.month - 1]}. Go to today.`);
      expect(text()).not.toMatch(/Good (morning|afternoon|evening)\./);
      await act(async () => { useStore.getState().selectDay(before.selectedDay); });
      expect(text()).toMatch(/Good (morning|afternoon|evening)\./);
    });
  });
});

import { act, createElement } from 'react';
import type { ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { HOUR, addDays, fromWall } from '@parabolic/shared';
import { healthNextStep } from '../src/state/health-tab';
import { searchAll } from '../src/state/search';
import { flushFrames, withMounted, world } from './perf/setup';
import { PAGE } from '../src/components/pages';

const TZ = 'Europe/Rome';
const now = fromWall(2026, 10, 25, 12, 0, TZ); // the 25-hour day
const report = (recordedAt: number) => ({ id: 'r', recordedAt, energy: 50 }) as never;
const state = { demo: false, now, samples: [], reports: [], healthConsent: { revokedAt: null }, settings: { timeZone: TZ } };

describe('the next step on Health', () => {
  it('is connecting, until a source is connected, and again after it is disconnected', () => {
    expect(healthNextStep({ ...state, healthConsent: null })?.href).toBe('/health-connect');
    expect(healthNextStep({ ...state, healthConsent: { revokedAt: now - HOUR } })?.href).toBe('/health-connect');
  });
  it('is checking in, until today has a check-in', () => {
    expect(healthNextStep(state)?.href).toBe('/check-in');
    expect(healthNextStep({ ...state, reports: [report(addDays(now, -1, TZ))] })?.href).toBe('/check-in');
    expect(healthNextStep({ ...state, reports: [report(fromWall(2026, 10, 25, 0, 30, TZ))] })).toBeNull();
  });
});

it('is found by search', () => {
  const data = { tasks: [], projects: [], milestones: [], events: [], now, tz: TZ, settings: { workdayStart: 510, workdayEnd: 1320, minWindowMin: 10, timeZone: TZ } };
  expect(searchAll('health', 'all', data).find(h => h.title === 'Health')?.target).toEqual({ kind: 'page', page: PAGE.health });
});

describe('the Health tab', () => {
  const button = (tree: ReactTestRenderer, label: string, role = 'tab') => tree.root.findAll(n => n.props.accessibilityLabel === label && n.props.accessibilityRole === role && typeof n.props.onPress === 'function')[0];
  const shown = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());
  const open = async (run: (tree: ReactTestRenderer, w: Awaited<ReturnType<typeof world>>) => Promise<void>) => {
    const w = await world();
    w.start();
    await withMounted(createElement(w.App), async tree => { await flushFrames(); await run(tree, w); });
  };

  it('is not built until it is opened, then stays', async () => {
    await open(async tree => {
      expect(shown(tree)).not.toMatch(/Resting heart rate/);
      await act(async () => { button(tree, 'Health')!.props.onPress(); });
      expect(shown(tree)).toMatch(/Resting heart rate/);
      expect(shown(tree)).toMatch(/Adapt to health signals/);
      await act(async () => { button(tree, 'Home')!.props.onPress(); });
      expect(shown(tree)).toMatch(/Resting heart rate/);
      expect(button(tree, 'Home')!.props.accessibilityState).toEqual({ selected: true });
    });
  });

  it('shares its day with the Timeline', async () => {
    await open(async (tree, { useStore }) => {
      await act(async () => { button(tree, 'Health')!.props.onPress(); });
      const { selectedDay, settings } = useStore.getState();
      const other = addDays(selectedDay, -1, settings.timeZone);
      const day = tree.root.findAll(n => n.props.accessibilityRole === 'tab' && n.props.accessibilityLabel === '19' && typeof n.props.onPress === 'function')[0]!;
      await act(async () => { day.props.onPress(); });
      expect(useStore.getState().selectedDay).toBe(other);
    });
  });

  it('holds still off screen, and catches up when it is opened again', async () => {
    await open(async (tree, { useStore }) => {
      const health = () => { const s = shown(tree); return s.slice(s.indexOf('Resting heart rate') - 6000, s.indexOf('Adapt to health signals')); };
      await act(async () => { button(tree, 'Health')!.props.onPress(); });
      const today = health();
      await act(async () => { button(tree, 'Home')!.props.onPress(); });
      const s = useStore.getState();
      await act(async () => { s.selectDay(addDays(s.selectedDay, -2, s.settings.timeZone)); });
      expect(health()).toBe(today);
      await act(async () => { button(tree, 'Health')!.props.onPress(); });
      expect(health()).not.toBe(today);
    });
  });

  it('keeps every sky it adds tied to the pager, so none runs its clock off screen', async () => {
    await open(async tree => {
      await act(async () => { button(tree, 'Health')!.props.onPress(); });
      const skies = tree.root.findAll(n => typeof n.type !== 'string' && n.props.pagerIndex !== undefined && n.props.pager);
      expect([...new Set(skies.map(n => n.props.pagerIndex as number))].sort()).toEqual([PAGE.home, PAGE.health]);
    });
  });

  it('opens from the readiness ring, at rest and in the compact bar', async () => {
    await open(async tree => {
      const rings = tree.root.findAll(n => /^Readiness .* Open Health\.$/.test(String(n.props.accessibilityLabel)) && typeof n.props.onPress === 'function');
      expect(new Set(rings.map(n => n.props.onPress)).size).toBe(2);
      for (const ring of [rings[0]!, rings.at(-1)!]) {
        await act(async () => { button(tree, 'Home')!.props.onPress(); });
        await act(async () => { ring.props.onPress(); });
        expect(button(tree, 'Health')!.props.accessibilityState).toEqual({ selected: true });
      }
    });
  });

  it('takes an old Insights link, also one that arrives before the main pages do', async () => {
    const { default: Insights } = await import('@/app/insights');
    const { router } = await import('expo-router');
    const back = vi.spyOn(router, 'dismissTo');
    const { useStore, start, App } = await world();
    start();
    await withMounted(createElement(Insights), async () => { expect(back).toHaveBeenCalledWith('/'); });
    await withMounted(createElement(App), async tree => {
      await flushFrames();
      expect(button(tree, 'Health')!.props.accessibilityState).toEqual({ selected: true });
      expect(useStore.getState().requestedPage).toBeNull();
    });
  });

  it('offers no Holding co. tab', async () => {
    await open(async tree => {
      expect(button(tree, 'Holding')).toBeUndefined();
      expect(button(tree, 'Search', 'button')).toBeDefined();
    });
  });
});

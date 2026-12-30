import { act, createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE, addDays, formatHM, fromWall, type Instant } from '@parabolic/shared';
import type { EnergyCurve, PlanBlock } from '@parabolic/scheduler';
import { energyNames, energyReach, energySlices, sliceGradient } from '../src/components/day/energy-shape';
import { bestFreeStart } from '../src/state/best-slot';
import { placeDraft } from '../src/state/quick-create';
import { flushFrames, withMounted, world } from './perf/setup';
import { PAGE } from '../src/components/pages';

const TZ = 'Europe/Rome';
const d0 = fromWall(2026, 11, 4, 0, 0, TZ);
const at = (h: number, m = 0) => d0 + h * HOUR + m * MINUTE;

/** Awake from 07:00; most energy at 11:00, least at 15:00, a smaller rise at 18:00. */
const level = (h: number) => (h < 7 ? 20 : 50 + 30 * Math.exp(-(((h - 11) / 2) ** 2)) + 15 * Math.exp(-(((h - 18) / 1.5) ** 2)));
const curveFrom = (from: Instant, to: Instant): EnergyCurve => {
  const points = [];
  for (let t = from; t < to; t += 10 * MINUTE) points.push({ t, value: level((t - from) / HOUR) });
  return { points, markers: [], wakeAt: from + 7 * HOUR, peak: { t: from + 11 * HOUR, value: 80 }, low: null };
};
const curve = curveFrom(d0, addDays(d0, 1, TZ));

describe('the curve in slices', () => {
  /** Where along a gradient a point falls, in percent, worked out as CSS does. */
  const along = (image: string, w: number, h: number, x: number, y: number) => {
    const a = (Number(/\(([\d.]+)deg/.exec(image)![1]) * Math.PI) / 180;
    const run = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
    return (0.5 + ((x - w / 2) * Math.sin(a) - (y - h / 2) * Math.cos(a)) / run) * 100;
  };

  it('draws the line from corner to corner of the slice, one thickness at any slope', () => {
    for (const [x0, x1, h] of [[20, 180, 28], [180, 20, 90], [60, 60, 17], [100, 103, 90]] as const) {
      const w = Math.max(x0, x1) + 3;
      const image = sliceGradient(x0, x1, w, h);
      const [, from, to] = [...image.matchAll(/([-\d.]+)%/g)].map(m => Number(m[1]));
      const mid = (from! + to!) / 2;
      expect(along(image, w, h, x0, 0)).toBeCloseTo(mid, 1);
      expect(along(image, w, h, x1, h)).toBeCloseTo(mid, 1);
      const a = Math.atan2(h, x1 - x0);
      expect(((to! - from!) / 100) * (w * Math.sin(a) + h * Math.abs(Math.cos(a)))).toBeCloseTo(1.5, 1);
    }
  });

  it('covers the whole day without a gap, on 23, 24 and 25 hour days', () => {
    for (const [mo, da, hours] of [[3, 29, 23], [11, 4, 24], [10, 25, 25]] as const) {
      const from = fromWall(2026, mo, da, 0, 0, TZ);
      const to = addDays(from, 1, TZ);
      const s = energySlices(curveFrom(from, to), from, to, 1, 200);
      s.forEach((x, i) => expect(x.top).toBeCloseTo(i ? s[i - 1]!.top + s[i - 1]!.height : 0, 8));
      expect(s.at(-1)!.top + s.at(-1)!.height).toBeCloseTo(hours * 60, 8);
    }
  });

  it('keeps the same slices and widths at every zoom, so zooming in costs no more', () => {
    const [near, far] = [0.6, 3.2].map(z => energySlices(curve, d0, addDays(d0, 1, TZ), z, 200));
    expect(near!.map(s => s.width)).toEqual(far!.map(s => s.width));
    expect(far!.length).toBeLessThan(90);
    expect(far![0]!.height).toBeGreaterThan(6 * 60 * 3.2); // the flat night is one slice
  });

  it('is widest at the peak and narrowest asleep', () => {
    const reach = energyReach(curve, 200);
    expect(reach(at(11))).toBeCloseTo(200);
    expect(reach(at(3))).toBeCloseTo(12);
    expect(reach(at(15))).toBeLessThan(reach(at(18)));
  });
});

it('names the peak, the dip after it and the second wind after that, never a morning rise or an evening fall', () => {
  const marker = (kind: 'dip' | 'rise', t: Instant) => ({ kind, t, value: 0, label: '' });
  const names = (...markers: ReturnType<typeof marker>[]) => energyNames({ ...curve, markers }).map(n => `${n.name} ${formatHM(n.t, TZ)}`);
  // A day with no sleep reading: the engine marks 07:20 as a rise and 19:30 as a dip.
  expect(names(marker('rise', at(7, 20)), marker('dip', at(13)), marker('rise', at(15, 50)), marker('dip', at(19, 30)))).toEqual(['Peak 11:00', 'Dip 13:00', 'Second wind 15:50']);
  expect(names(marker('rise', at(7, 20)))).toEqual(['Peak 11:00']);
  expect(names(marker('dip', at(11, 20)))).toEqual(['Peak 11:00']); // too close to read apart
});

describe('the best free slot', () => {
  const block = (type: PlanBlock['type'], start: Instant, end: Instant) => ({ id: `${start}`, type, start, end }) as PlanBlock;
  const best = (plan: PlanBlock[] | null, now = at(6), len = 60) => {
    const t = bestFreeStart(plan, curve.points, now, len);
    return t == null ? null : formatHM(t, TZ);
  };

  it('is the free hour around the peak', () => {
    expect(best([block('open', at(8), at(20))])).toBe('10:30');
  });
  it('never touches what is planned, and starts on a quarter hour', () => {
    expect(best([block('open', at(8), at(9, 30)), block('event', at(9, 30), at(12, 10)), block('open', at(12, 10), at(16))])).toBe('12:15');
  });
  it('joins open time that meets, and skips time that is too short', () => {
    expect(best([block('open', at(10, 30), at(11)), block('open', at(11), at(11, 30)), block('open', at(17), at(19))])).toBe('10:30');
    expect(best([block('open', at(10, 30), at(11)), block('open', at(17), at(19))])).toBe('17:30');
  });
  it('is never in the past, and is null when nothing fits or there is no plan', () => {
    expect(best([block('open', at(8), at(16))], at(12, 1))).toBe('12:15');
    expect(best([block('open', at(8), at(20))], at(19, 10))).toBeNull();
    expect(best([])).toBeNull();
    expect(best(null)).toBeNull();
  });
  it('lands where it says on the night the clocks change', () => {
    const from = fromWall(2026, 10, 25, 0, 0, TZ);
    const to = addDays(from, 1, TZ);
    const open = [block('open', fromWall(2026, 10, 25, 16, 45, TZ), fromWall(2026, 10, 25, 17, 45, TZ))];
    const t = bestFreeStart(open, curveFrom(from, to).points, from, 60)!;
    expect(formatHM(t, TZ)).toBe('16:45');
    const d = placeDraft(null, from, (t - from) / MINUTE, (to - from) / MINUTE, 15);
    expect(formatHM(d.day + d.startMin * MINUTE, TZ)).toBe('16:45');
  });
});

it('"Add at" opens a draft at that time and adds nothing until it is saved', async () => {
  const { useStore, start, App } = await world();
  start();
  await withMounted(createElement(App), async tree => {
    await flushFrames();
    await act(async () => { useStore.getState().requestPage(PAGE.timeline); });
    await flushFrames();
    const events = useStore.getState().events;
    const find = () => tree.root.findAll(n => /^Add at /.test(String(n.props.accessibilityLabel)) && typeof n.props.onPress === 'function')[0];
    const time = /\d\d:\d\d/.exec(find()!.props.accessibilityLabel as string)![0];
    await act(async () => { find()!.props.onPress(); });
    const draft = tree.root.findAll(n => n.props.draft && n.props.dayMin)[0]!.props.draft as { day: number; startMin: number };
    expect(formatHM(draft.day + draft.startMin * MINUTE, useStore.getState().settings.timeZone)).toBe(time);
    expect(useStore.getState().events).toBe(events);
    expect(find()).toBeUndefined();
  });
});

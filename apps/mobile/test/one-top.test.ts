import { act, createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { NO_LEAP, blockStyle, pageStyle, presence } from '../src/design/transitions';
import { DAY_TOP, HOME_TOP, MONTH, PAGE_TOP, TOP, monthExtra } from '../src/components/top/layout';
import { flushFrames, withMounted, world } from './perf/setup';

const HOME = 1, DAY = 2, HEALTH = 3;

describe('how much of a page is here', () => {
  it('hands over between neighbours: together they are always one whole page', () => {
    for (let p = HOME; p <= DAY; p += 0.1) expect(presence(p, HOME, NO_LEAP) + presence(p, DAY, NO_LEAP)).toBeCloseTo(1);
  });

  it('never shows Day on the way from Home to Health, or back', () => {
    for (const leap of [{ from: HOME, to: HEALTH }, { from: HEALTH, to: HOME }]) {
      for (let p = HOME; p <= HEALTH; p += 0.1) {
        expect(presence(p, DAY, leap)).toBe(0);
        expect(presence(p, HOME, leap) + presence(p, HEALTH, leap)).toBeCloseTo(1);
      }
      expect(presence(leap.to, leap.to, leap)).toBe(1);
    }
  });

  it('stays whole when the spring runs a little past the page', () => {
    expect(presence(3.02, HEALTH, { from: HOME, to: HEALTH })).toBe(1);
  });
});

describe('what a page looks like on the way', () => {
  const at = (p: number, lifts = false) => pageStyle(p, 400, lifts);
  it('is still and solid when it is here, and parked off screen when it is gone', () => {
    expect(at(1)).toEqual({ opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] });
    expect(at(0).transform[0]!.translateX).toBeGreaterThanOrEqual(400);
  });
  it('rises into place, and Home leaves the fading to its blocks', () => {
    expect(at(0.5).transform[1]!.translateY).toBeGreaterThan(0);
    expect(at(0.5, true)).toMatchObject({ opacity: 1 });
  });
  it('lifts lower blocks further, later', () => {
    const [a, b] = [blockStyle(0.6, 0), blockStyle(0.6, 3)];
    expect(b.y).toBeLessThan(a.y);
    expect(b.opacity).toBeGreaterThan(a.opacity);
    expect(blockStyle(1, 3)).toEqual({ opacity: 1, y: -0 });
    expect(blockStyle(0, 3).opacity).toBe(0);
  });
});

it('starts every page under the week, and gives an open month a 44 pt row for each week', () => {
  expect(HOME_TOP - PAGE_TOP).toBe(TOP.lift);
  expect(DAY_TOP).toBeGreaterThan(PAGE_TOP);
  expect(MONTH.row).toBeGreaterThanOrEqual(44);
  expect(monthExtra(6) - monthExtra(5)).toBe(MONTH.row);
});

it('keeps one ring, one date and one week for all the pages, and they stay mounted', async () => {
  const { start, App, useStore } = await world();
  start();
  await withMounted(createElement(App), async tree => {
    await flushFrames();
    const top = () => tree.root.findAll(n => typeof n.type !== 'string' && n.props.accessibilityLabel === 'Calendar' && n.props.style);
    const before = top()[0]!.instance as unknown;
    const count = top().length;
    for (const page of [2, 3, 1] as const) {
      await act(async () => { useStore.getState().requestPage(page); });
      await flushFrames();
      expect(top().length).toBe(count);
      expect(top()[0]!.instance as unknown).toBe(before);
      expect(tree.root.findAll(n => typeof n.type === 'string' && /^Readiness .* Open Health\.$/.test(String(n.props.accessibilityLabel))).length).toBe(1);
    }
  });
});

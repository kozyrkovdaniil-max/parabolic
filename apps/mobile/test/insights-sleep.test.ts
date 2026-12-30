import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE, addDays, fromWall, type HealthMetric, type HealthSample, type HealthUnit } from '@parabolic/shared';
import type { CapacityBreakdown, CapacityPart } from '@parabolic/scheduler';
import type { ReasonPart } from '../src/state/insights';
import { NIGHT_AXIS_MIN, nightAxis, nightTicks, countedRows, nightLabel, nightMinute, nightAsleepSpan, nightPlacement, nightReadout, nightSpan, points, signedPoints, sleepPage } from '../src/state/insights-sleep';

const TZ = 'Europe/Rome';
const text = (r: ReasonPart[]) => r.map(p => p.text).join('');
const now = fromWall(2026, 10, 28, 12, 0, TZ);

const UNIT: Partial<Record<HealthMetric, HealthUnit>> = { sleep_duration: 'min', respiratory_rate: 'brpm', skin_temp_delta: 'degC', sleep_hr_min: 'bpm', sleep_hr_nadir_at: 'frac' };
let seq = 0;
const sample = (metric: HealthMetric, value: number, start: number, end: number): HealthSample =>
  ({ id: `s${seq++}`, metric, value, unit: UNIT[metric] ?? 'min', source: 'health_connect:com.ouraring.oura', start, end });

/** A night that ends on wall day `y-m-d` at `wakeH:wakeM` after going to bed at `onH:onM` the evening before. */
function night(y: number, m: number, d: number, on: [number, number], wake: [number, number], asleep: number): HealthSample {
  const wakeAt = fromWall(y, m, d, wake[0], wake[1], TZ);
  const dayBefore = addDays(fromWall(y, m, d, 12, 0, TZ), -1, TZ);
  const w = new Date(dayBefore); // only used to read the previous wall date from a UTC instant at noon Rome
  const onset = fromWall(w.getUTCFullYear(), w.getUTCMonth() + 1, w.getUTCDate(), on[0], on[1], TZ);
  return sample('sleep_duration', asleep, onset, wakeAt);
}

/** 14 usual nights ending 14 Oct to 27 Oct, bed 23:00 give or take 10 minutes, up around 07:00. Then `last` on the 28th. */
function history(last: HealthSample | null, count = 14): HealthSample[] {
  const out: HealthSample[] = [];
  for (let i = 0; i < count; i++) {
    const day = 27 - i;
    const jitter = (i % 5) * 5 - 10;
    out.push(night(2026, 10, day, [23, 0 + (jitter < 0 ? 0 : jitter)], [7, (i * 3) % 10], 420 + jitter));
  }
  return last ? [...out, last] : out;
}

const part = (shown: number, facts: CapacityPart['facts'], missing = false): CapacityPart => ({ key: 'sleep', points: shown, shown, missing, facts });
const breakdown = (sleep: CapacityPart): CapacityBreakdown => ({
  start: 50, value: 55, bodyShown: sleep.shown, confidence: 'high', usedSignals: 1, hasCheckIn: false,
  parts: [sleep],
});

describe('sleepPage', () => {
  it('says why the night was short and what it did to today', () => {
    const samples = history(night(2026, 10, 28, [23, 48], [7, 3], 392));
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(-4, { value: 392, baseline: 420 })) });
    const v = text(page.verdict);
    expect(v).toContain('48 min later than usual');
    expect(v).toContain('woke around your usual time');
    expect(v).toContain('4 points');
    expect(v).toContain('off today');
    expect(page.verdict.filter(p => p.strong).map(p => p.text)).toContain('48 min later than usual');
    expect(page.pointsToday).toBe(-4);
  });

  it('says so when time asleep is within the usual range, and names no cause', () => {
    const samples = history(night(2026, 10, 28, [23, 5], [7, 3], 421));
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(0, { value: 421, baseline: 420 })) });
    const v = text(page.verdict);
    expect(v).toContain('around your usual times');
    expect(v).toContain('within your usual range');
    expect(v).toMatch(/did not change today/);
    expect(v).not.toMatch(/because|due to/);
  });

  it('keeps a null for a night with no reading', () => {
    const base = history(null);
    const gap = base.filter((_, i) => i !== 4); // drops one night in the middle
    const samples = [...gap, night(2026, 10, 28, [23, 0], [7, 0], 420)];
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(0, { value: 420, baseline: 420 })) });
    expect(page.nights).toHaveLength(14);
    expect(page.nights.filter(n => n === null)).toHaveLength(1);
    expect(page.nights[13]).not.toBeNull();
    expect(page.nights[13]?.day).toBe(0);
  });

  it('says neutral, never poor, when last night has no reading', () => {
    const page = sleepPage({ samples: history(null), now, tz: TZ, breakdown: breakdown(part(0, {}, true)) });
    expect(page.nights[13]).toBeNull();
    const v = text(page.verdict);
    expect(v).toMatch(/neutral/);
    expect(v).not.toMatch(/poor (sleep|night)|bad/i);
    expect(page.pointsToday).toBe(0);
  });

  it('gives no usual times, and says what it still needs, under the minimum number of nights', () => {
    const samples = history(night(2026, 10, 28, [23, 48], [7, 3], 392), 3);
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(0, { value: 392 })) });
    expect(page.usualOnset).toBeNull();
    expect(page.usualWake).toBeNull();
    expect(text(page.verdict)).toMatch(/nights to learn/);
  });

  it('puts the usual times as bands in minutes after 22:00', () => {
    const page = sleepPage({ samples: history(night(2026, 10, 28, [23, 0], [7, 0], 420)), now, tz: TZ, breakdown: breakdown(part(0, { value: 420, baseline: 420 })) });
    expect(page.usualOnset).not.toBeNull();
    expect(page.usualOnset!.lo).toBeGreaterThanOrEqual(55);
    expect(page.usualOnset!.hi).toBeLessThanOrEqual(80);
    expect(page.usualWake!.lo).toBeGreaterThanOrEqual(535);
    expect(page.usualWake!.hi).toBeLessThanOrEqual(550);
  });

  it('lists breathing, skin temperature and lowest heart rate as not counted', () => {
    const wake = fromWall(2026, 10, 28, 7, 0, TZ);
    const onset = wake - 7 * HOUR;
    const samples = [
      ...history(night(2026, 10, 28, [23, 0], [7, 0], 420)),
      sample('respiratory_rate', 14.2, onset, wake),
      sample('skin_temp_delta', 0.1, onset, wake),
      sample('sleep_hr_min', 52, onset, wake),
      sample('sleep_hr_nadir_at', 0.5, onset, wake),
    ];
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(0, { value: 420, baseline: 420 })) });
    expect(page.watching.map(w => w.label)).toEqual(['Breathing rate', 'Skin temperature', 'Lowest heart rate']);
    expect(page.watching[0]?.value).toBe('14.2 per min');
    expect(page.watching[1]?.value).toBe('+0.1 °C');
    expect(page.watching[2]?.value).toBe('52 bpm');
    expect(page.watching[2]?.note).toBe('At 03:30');
  });

  it('leaves out a watching row with no reading', () => {
    const wake = fromWall(2026, 10, 28, 7, 0, TZ);
    const samples = [...history(night(2026, 10, 28, [23, 0], [7, 0], 420)), sample('skin_temp_delta', -0.2, wake - 7 * HOUR, wake)];
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(0, { value: 420, baseline: 420 })) });
    expect(page.watching.map(w => w.label)).toEqual(['Skin temperature']);
    expect(page.watching[0]?.value).toBe('−0.2 °C');
  });
});

describe('night positions', () => {
  it('measures from 22:00 by wall clock, so after midnight keeps counting', () => {
    expect(NIGHT_AXIS_MIN).toBe(600);
    expect(nightMinute(fromWall(2026, 10, 20, 22, 0, TZ), TZ)).toBe(0);
    expect(nightMinute(fromWall(2026, 10, 20, 23, 15, TZ), TZ)).toBe(75);
    expect(nightMinute(fromWall(2026, 10, 21, 0, 30, TZ), TZ)).toBe(150);
    expect(nightMinute(fromWall(2026, 10, 21, 8, 0, TZ), TZ)).toBe(600);
  });

  it('places a night across midnight correctly on the day the clocks go back', () => {
    // Clocks go back at 03:00 on 25 Oct 2026 in Rome: 23:30 to 07:30 is nine hours of real time but eight on the wall.
    const onset = fromWall(2026, 10, 24, 23, 30, TZ);
    const wake = fromWall(2026, 10, 25, 7, 30, TZ);
    expect((wake - onset) / MINUTE).toBe(540);
    const clockChange = { day: -3, asleepMin: 540, onset, wake, midpoint: (onset + wake) / 2 };
    const usual = { day: -4, asleepMin: 480, onset: fromWall(2026, 10, 23, 23, 30, TZ), wake: fromWall(2026, 10, 24, 7, 30, TZ), midpoint: 0 };
    expect(nightSpan(clockChange, TZ)).toEqual({ from: 90, to: 570 });
    expect(nightSpan(clockChange, TZ)).toEqual(nightSpan(usual, TZ));
  });

  it('places a night across midnight correctly on the day the clocks go forward', () => {
    // Clocks go forward at 02:00 on 29 Mar 2026: 23:30 to 07:30 is seven hours of real time.
    const onset = fromWall(2026, 3, 28, 23, 30, TZ);
    const wake = fromWall(2026, 3, 29, 7, 30, TZ);
    expect((wake - onset) / MINUTE).toBe(420);
    expect(nightSpan({ day: 0, asleepMin: 420, onset, wake, midpoint: 0 }, TZ)).toEqual({ from: 90, to: 570 });
  });

  it('reads out the held night and the date label', () => {
    const onset = fromWall(2026, 10, 26, 23, 15, TZ);
    const wake = fromWall(2026, 10, 27, 6, 30, TZ);
    const n = { day: -1, asleepMin: 435, onset, wake, midpoint: 0 };
    expect(nightReadout(n, TZ)).toBe('23:15–06:30 · 7h 15m');
    expect(nightLabel(-1, now, TZ)).toBe('Tue 27 Oct');
    expect(nightLabel(0, now, TZ)).toBe('Wed 28 Oct');
  });
});

describe('nights outside the axis', () => {
  const span = (on: [number, number, number, number], off: [number, number, number, number], asleep: number) => {
    const onset = fromWall(on[0], on[1], on[2], on[3], 0, TZ);
    const wake = fromWall(off[0], off[1], off[2], off[3], 0, TZ);
    return { day: 0, asleepMin: asleep, onset, wake, midpoint: (onset + wake) / 2 };
  };
  it('does not place a night from 08:30 to 16:00, or a nap at 14:00', () => {
    expect(nightPlacement(span([2026, 10, 27, 8], [2026, 10, 27, 16], 450), TZ)).toBeNull();
    expect(nightPlacement(span([2026, 10, 27, 14], [2026, 10, 27, 15], 60), TZ)).toBeNull();
  });
  it('without a wider axis, clips a night from 21:00 to 07:00 at 22:00 and a night to 09:00 at 08:00', () => {
    expect(nightPlacement(span([2026, 10, 26, 21], [2026, 10, 27, 7], 540), TZ)).toEqual({ from: 0, to: 540 });
    expect(nightPlacement(span([2026, 10, 26, 23], [2026, 10, 27, 9], 540), TZ)).toEqual({ from: 60, to: 600 });
  });
  it('raises the note, keeps the night in the list, and keeps it out of the usual times', () => {
    const base = history(night(2026, 10, 28, [23, 0], [7, 0], 420));
    const day = fromWall(2026, 10, 23, 8, 30, TZ);
    const d23 = fromWall(2026, 10, 23, 0, 0, TZ), d24 = fromWall(2026, 10, 24, 0, 0, TZ);
    const samples = [...base.filter(x => x.end < d23 || x.end >= d24), sample('sleep_duration', 450, day, fromWall(2026, 10, 23, 16, 0, TZ))];
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(0, { value: 420, baseline: 420 })) });
    expect(page.outside).toBe(true);
    expect(page.nights.some(n => n && nightPlacement(n, TZ) == null)).toBe(true);
    expect(page.usualOnset!.hi).toBeLessThanOrEqual(80);
  });
  it('does not call a last night outside the axis a late bedtime', () => {
    const samples = [...history(null), sample('sleep_duration', 450, fromWall(2026, 10, 28, 8, 30, TZ), fromWall(2026, 10, 28, 11, 30, TZ))];
    const page = sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(0, { value: 450, baseline: 420 })) });
    const v = text(page.verdict);
    expect(v).toContain('outside');
    expect(v).not.toMatch(/later than usual|earlier than usual/);
  });
  it('is not raised when every night is inside', () => {
    expect(sleepPage({ samples: history(night(2026, 10, 28, [23, 0], [7, 0], 420)), now, tz: TZ, breakdown: breakdown(part(0, {})) }).outside).toBe(false);
  });
});

describe('the axis fits the nights', () => {
  const at = (on: number, off: number) => ({ day: 0, asleepMin: 300, onset: on, wake: off, midpoint: (on + off) / 2 });
  const usual = at(fromWall(2026, 10, 26, 23, 0, TZ), fromWall(2026, 10, 27, 7, 0, TZ));

  it('stays 22:00 to 08:00 when every night is inside, or there are none', () => {
    expect(nightAxis([usual, null], TZ)).toEqual({ from: 0, to: 600 });
    expect(nightAxis([], TZ)).toEqual({ from: 0, to: 600 });
  });
  it('shows a wake time of 09:22 instead of cutting it at 08:00', () => {
    const late = at(fromWall(2026, 10, 27, 3, 10, TZ), fromWall(2026, 10, 27, 9, 22, TZ));
    const axis = nightAxis([usual, late], TZ);
    expect(axis).toEqual({ from: 0, to: 720 });
    expect(nightPlacement(late, TZ, axis)).toEqual({ from: 310, to: 682 });
  });
  it('shows an early bedtime', () => {
    const early = at(fromWall(2026, 10, 26, 21, 15, TZ), fromWall(2026, 10, 27, 6, 0, TZ));
    expect(nightAxis([early], TZ)).toEqual({ from: -60, to: 600 });
  });
  it('never widens for a nap or a day sleep, or past 20:00 to 14:00', () => {
    expect(nightAxis([usual, at(fromWall(2026, 10, 27, 14, 0, TZ), fromWall(2026, 10, 27, 15, 0, TZ))], TZ)).toEqual({ from: 0, to: 600 });
    expect(nightAxis([at(fromWall(2026, 10, 26, 18, 0, TZ), fromWall(2026, 10, 27, 15, 30, TZ))], TZ).to).toBeLessThanOrEqual(960);
  });
  it('goes by the wall clock on both clock-change nights', () => {
    expect(nightAxis([at(fromWall(2026, 10, 24, 23, 30, TZ), fromWall(2026, 10, 25, 9, 22, TZ))], TZ)).toEqual({ from: 0, to: 720 });
    expect(nightAxis([at(fromWall(2026, 3, 28, 23, 30, TZ), fromWall(2026, 3, 29, 9, 22, TZ))], TZ)).toEqual({ from: 0, to: 720 });
  });
  it('labels every four hours and none past the edge', () => {
    expect(nightTicks({ from: 0, to: 600 }).map(t => t.label)).toEqual(['23:00', '03:00', '07:00']);
    expect(nightTicks({ from: 0, to: 840 }).map(t => t.label)).toEqual(['23:00', '03:00', '07:00', '11:00']);
  });
});

describe('a short night inside the usual spread', () => {
  it('says how much less than usual, not that it was usual', () => {
    const wide = history(null).map((s, i) => ({ ...s, value: i % 2 ? 300 : 540 }));
    const samples = [...wide, night(2026, 10, 28, [23, 0], [7, 0], 324)];
    const v = text(sleepPage({ samples, now, tz: TZ, breakdown: breakdown(part(-22, { value: 324, baseline: 432, baselineIsDefault: false })) }).verdict);
    expect(v).toContain('1h 48m less than usual');
    expect(v).not.toContain('within your usual range');
  });
});

describe('points text', () => {
  it('uses one point and a true minus', () => {
    expect(points(-1)).toBe('1 point');
    expect(signedPoints(-4)).toBe('−4 points');
    expect(signedPoints(2)).toBe('+2 points');
    expect(signedPoints(0)).toBe('0 points');
  });
});

describe('what the Sleep page counts today', () => {
  const part = (key: CapacityPart['key'], shown: number, facts: CapacityPart['facts'] = {}, missing = false): CapacityPart => ({ key, points: shown, shown, missing, facts });
  const bd = (parts: CapacityPart[]): CapacityBreakdown => ({ start: 50, value: 50, bodyShown: 0, confidence: 'medium', usedSignals: 1, hasCheckIn: false, parts });

  it('lists time asleep, and sleep consistency when the bridge counts it', () => {
    const rows = countedRows(bd([part('sleep', -4, { value: 392, baseline: 432, baselineIsDefault: false }), part('sleep_consistency', 1, { value: 75, baseline: 70 })]));
    expect(rows).toEqual([
      { title: 'Time asleep', detail: 'Usual 7h 12m', value: '−4 points' },
      { title: 'Sleep consistency', detail: '75 out of 100', value: '+1 point' },
    ]);
  });
  it('leaves consistency out when it is not counted, and says 7 hours when sleep has no baseline', () => {
    const rows = countedRows(bd([part('sleep', -4, { value: 392, baseline: 420, baselineIsDefault: true }), part('sleep_consistency', 0, {}, true)]));
    expect(rows).toEqual([{ title: 'Time asleep', detail: 'Against 7 hours until it learns yours', value: '−4 points' }]);
  });
  it('says neutral when there is no sleep reading', () => {
    expect(countedRows(bd([part('sleep', 0, {}, true)]))).toEqual([{ title: 'Time asleep', detail: 'Counted as neutral until it arrives', value: 'No reading' }]);
  });
});

describe('time asleep against the time in bed', () => {
  // A session runs from getting into bed to getting up; the value is the minutes actually asleep inside it.
  const onset = fromWall(2026, 10, 26, 23, 0, TZ);
  const wake = fromWall(2026, 10, 27, 7, 0, TZ);
  const n = { day: -1, asleepMin: 360, onset, wake, midpoint: 0 };

  it('draws time asleep at its own length, shorter than the 8 hour window', () => {
    expect(nightSpan(n, TZ)).toEqual({ from: 60, to: 540 });
    const a = nightAsleepSpan(n, TZ);
    expect(a && a.to - a.from).toBe(360);
  });

  it('reads out both the window and the time asleep when they differ', () => {
    expect(nightReadout(n, TZ)).toBe('23:00–07:00 in bed · 6h asleep');
  });

  it('never draws asleep past the window, including on the day the clocks go back', () => {
    // 23:30 to 07:30 is nine real hours but eight on the wall; nine asleep fills the window and stops there.
    const o = fromWall(2026, 10, 24, 23, 30, TZ), w = fromWall(2026, 10, 25, 7, 30, TZ);
    expect(nightAsleepSpan({ day: -3, asleepMin: 540, onset: o, wake: w, midpoint: 0 }, TZ)).toEqual({ from: 90, to: 570 });
  });

  it('draws nothing for a night wholly outside the axis', () => {
    const o = fromWall(2026, 10, 27, 9, 0, TZ), w = fromWall(2026, 10, 27, 15, 0, TZ);
    expect(nightAsleepSpan({ day: 0, asleepMin: 300, onset: o, wake: w, midpoint: 0 }, TZ)).toBeNull();
  });
});

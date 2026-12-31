import { describe, expect, it } from 'vitest';
import { addDays, fromWall, type HealthMetric, type HealthSample } from '@parabolic/shared';
import { usualBand, type CapacityBreakdown, type CapacityPart } from '@parabolic/scheduler';
import type { ReasonPart } from '../src/state/insights';
import { signalWord } from '../src/state/insights';
import { dayWord, curvePath, signalPage } from '../src/state/insights-signal';

const TZ = 'Europe/Rome';
const text = (r: ReasonPart[]) => r.map(p => p.text).join('');
const now = fromWall(2026, 10, 28, 12, 0, TZ);

let seq = 0;
/** One reading per day, `values` oldest first with the last on today. `undefined` is a day with no reading. */
function days(metric: HealthMetric, values: (number | undefined)[]): HealthSample[] {
  const out: HealthSample[] = [];
  values.forEach((v, i) => {
    if (v == null) return;
    const at = addDays(now, i - (values.length - 1), TZ) + 8 * 3600_000; // addDays gives local midnight; 08:00 is the morning reading
    out.push({ id: `s${seq++}`, metric, value: v, unit: metric === 'hrv_rmssd' ? 'ms' : 'bpm', source: 'health_connect:com.ouraring.oura', start: at - 60_000, end: at });
  });
  return out;
}

const breakdown = (key: 'hrv' | 'resting_hr', shown: number, missing = false, baseline?: number): CapacityBreakdown => {
  const p: CapacityPart = { key, points: shown, shown, missing, facts: baseline != null ? { baseline } : {} };
  return { start: 50, value: 55, bodyShown: shown, confidence: 'high', usedSignals: 1, hasCheckIn: false, parts: [p] };
};

const usualHrv = [50, 48, 52, 49, 51, 47, 53, 50, 49, 52, 48, 51, 50];
const usualRhr = [58, 57, 59, 58, 59, 58, 57, 59, 58, 58, 59, 57, 58];

const strong = (r: ReasonPart[]) => r.filter(p => p.strong).map(p => p.text);

describe('signalPage', () => {
  it('says inside your usual range, how far from your average, and the points it added', () => {
    const samples = days('hrv_rmssd', [...usualHrv, 52]);
    const page = signalPage({ metric: 'hrv_rmssd', samples, now, tz: TZ, breakdown: breakdown('hrv', 3, false, 48.7) });
    expect(page.state).toBe('ok');
    expect(page.range).not.toBeNull();
    expect(page.points).toBe(3);
    expect(text(page.verdict)).toBe('Inside your usual range, and 3 ms above your average. That added 3 points to today.');
    expect(strong(page.verdict)).toEqual(['Inside your usual range', '3 points']);
    expect(page.series).toHaveLength(14);
  });

  it('counts days in a row over your usual, against the one baseline the model used', () => {
    const one = signalPage({ metric: 'resting_hr', samples: days('resting_hr', [...usualRhr, 66]), now, tz: TZ, breakdown: breakdown('resting_hr', -2, false, 58) });
    expect(one.run).toBe(1);
    expect(text(one.verdict)).toBe('8 bpm over your usual. That took 2 points off today.');
    const two = signalPage({ metric: 'resting_hr', samples: days('resting_hr', [...usualRhr.slice(0, 12), 60, 60]), now, tz: TZ, breakdown: breakdown('resting_hr', -2, false, 58) });
    expect(two.run).toBe(2);
    expect(text(two.verdict)).toBe('2 bpm over your usual, the second day in a row. That took 2 points off today.');
    expect(strong(two.verdict)).toEqual(['2 bpm over your usual', '2 points']);
    // 59 is a whole bpm over 58, so it counts; days with readings are the denominator.
    expect(two.daysOver).toBe(two.diffs.filter(d => d != null && d > 0).length);
    expect(two.readings).toBe(14);
  });

  it('treats a rounded difference of 0 as exactly usual, not over', () => {
    const page = signalPage({ metric: 'resting_hr', samples: days('resting_hr', [...usualRhr, 58]), now, tz: TZ, breakdown: breakdown('resting_hr', 0, false, 58.4) });
    expect(page.diffs[13]).toBe(0);
    expect(page.run).toBe(0);
    expect(text(page.verdict)).toBe('At your usual. That did not change today.');
  });

  it('words the run from the count without inventing ordinals', () => {
    expect(dayWord(2)).toBe('the second day in a row');
    expect(dayWord(3)).toBe('the third day in a row');
    expect(dayWord(7)).toBe('7 days in a row');
  });

  it('tells a day at exactly your usual from a day with no reading', () => {
    const series = [...usualRhr.slice(0, 11), undefined, 58, 58];
    const page = signalPage({ metric: 'resting_hr', samples: days('resting_hr', series), now, tz: TZ, breakdown: breakdown('resting_hr', 0, false, 58) });
    expect(page.usual).toBe(58);
    expect(page.diffs[13]).toBe(0);
    expect(page.diffs[11]).toBeUndefined();
    expect(page.series[11]).toBeUndefined();
  });

  it('rounds points first and says nothing changed when they round to 0', () => {
    const page = signalPage({ metric: 'hrv_rmssd', samples: days('hrv_rmssd', [...usualHrv, 51]), now, tz: TZ, breakdown: breakdown('hrv', 0.4, false, 50) });
    expect(page.points).toBe(0);
    expect(text(page.verdict)).toContain('That did not change today.');
    const neg = signalPage({ metric: 'hrv_rmssd', samples: days('hrv_rmssd', [...usualHrv, 51]), now, tz: TZ, breakdown: breakdown('hrv', -0.4, false, 50) });
    expect(neg.points).toBe(0);
    expect(text(neg.verdict)).toContain('That did not change today.');
  });

  it('says no reading today is neutral, not poor', () => {
    const page = signalPage({ metric: 'hrv_rmssd', samples: days('hrv_rmssd', [...usualHrv, undefined]), now, tz: TZ, breakdown: breakdown('hrv', 0, true, 50) });
    expect(page.state).toBe('ok');
    expect(page.points).toBe(0);
    expect(text(page.verdict)).toContain('Not poor, just unknown');
    expect(text(page.verdict)).toContain('no reading today');
  });

  it('says a rejected reading was set aside, not that there is none', () => {
    const page = signalPage({ metric: 'resting_hr', samples: days('resting_hr', [200]), now, tz: TZ, breakdown: breakdown('resting_hr', 0, true) });
    expect(page.state).toBe('none');
    expect(text(page.verdict)).toContain('set aside');
    expect(text(page.verdict)).not.toContain('no reading yet');
  });

  it('stays neutral while learning', () => {
    const page = signalPage({ metric: 'hrv_rmssd', samples: days('hrv_rmssd', [undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 50, 52, 49, 51]), now, tz: TZ, breakdown: breakdown('hrv', 4) });
    expect(page.state).toBe('learning');
    expect(page.points).toBe(0);
    expect(page.range).toBeNull();
    expect(page.nightsSoFar).toBe(3);
    expect(text(page.verdict)).toBe("Still learning what's usual for you. Until then, HRV counts as neutral. It can't raise or lower today.");
    const rhr = signalPage({ metric: 'resting_hr', samples: days('resting_hr', [undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 58, 59, 58, 58]), now, tz: TZ, breakdown: breakdown('resting_hr', 4) });
    expect(text(rhr.verdict)).toContain('Until then, Resting heart rate counts as neutral.');
  });

  it('is none with no readings at all', () => {
    const page = signalPage({ metric: 'resting_hr', samples: [], now, tz: TZ, breakdown: breakdown('resting_hr', 0, true) });
    expect(page.state).toBe('none');
    expect(page.points).toBe(0);
    expect(page.range).toBeNull();
  });
});

describe('signalPage with a long history', () => {
  /** `older` readings 60..21 days back, then `recent` in the last fortnight. */
  const history = (older: (number | undefined)[], recent: (number | undefined)[]) => [...older, ...recent];

  it('is ok, not learning, with 30 earlier readings and only 4 in the last 14 days', () => {
    const older = Array.from({ length: 30 }, (_, i) => 48 + (i % 5));
    const gap = Array.from({ length: 20 }, () => undefined);
    const samples = days('hrv_rmssd', history([...older, ...gap], [50, 51, 49, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 52]));
    const page = signalPage({ metric: 'hrv_rmssd', samples, now, tz: TZ, breakdown: breakdown('hrv', 3, false, 50) });
    expect(page.state).toBe('ok');
    expect(page.range).not.toBeNull();
    expect(page.points).toBe(3);
    expect(page.usual).toBe(50);
    expect(page.baselineDays).toBeGreaterThanOrEqual(30);
  });

  it('is learning only when the baseline is missing, and counts the days the baseline has', () => {
    const samples = days('hrv_rmssd', [undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 50, 52, 49, 51]);
    const page = signalPage({ metric: 'hrv_rmssd', samples, now, tz: TZ, breakdown: breakdown('hrv', 0, true) });
    expect(page.state).toBe('learning');
    expect(page.nightsSoFar).toBe(3);
  });

  it('judges a low fortnight against the 60-day band, and the main row says the same', () => {
    // 40 days around 71, then a fortnight around 46. The fortnight is over a fifth of the 60 days, so it is part of
    // what is usual now. The old row compared with the median alone (+-10%) and said "Below" while the page said "Inside".
    const older = Array.from({ length: 40 }, (_, i) => 70 + (i % 3));
    const low = Array.from({ length: 14 }, (_, i) => 45 + (i % 3));
    const samples = days('hrv_rmssd', [...older, ...low]);
    const page = signalPage({ metric: 'hrv_rmssd', samples, now, tz: TZ, breakdown: breakdown('hrv', -6, false, 71) });
    expect(page.range!.hi).toBeGreaterThanOrEqual(70);
    expect(text(page.verdict)).toContain('Inside your usual range');
    const word = signalWord({ value: page.series[13], band: usualBand(samples, 'hrv_rmssd', now, TZ), days: page.baselineDays, adapt: true, fine: 'Steady' });
    expect(word).toBe('Steady');
  });

  it('puts a reading under the whole 60-day band below it on the page and the row alike', () => {
    const older = Array.from({ length: 40 }, (_, i) => 70 + (i % 3));
    const samples = days('hrv_rmssd', [...older, ...Array.from({ length: 13 }, (_, i) => 71 + (i % 2)), 40]);
    const page = signalPage({ metric: 'hrv_rmssd', samples, now, tz: TZ, breakdown: breakdown('hrv', -6, false, 71) });
    expect(text(page.verdict)).toContain('Below your usual range');
    expect(signalWord({ value: 40, band: usualBand(samples, 'hrv_rmssd', now, TZ), days: 53, adapt: true, fine: 'Steady' })).toBe('Below your usual');
  });

  it('never pairs a range statement with an average clause that points the other way', () => {
    const older = Array.from({ length: 40 }, (_, i) => 70 + (i % 3));
    const samples = days('hrv_rmssd', [...older, ...Array.from({ length: 13 }, () => 71), 45]);
    // The breakdown's baseline is lower than today's reading, which would say "above your average" beside "below your range".
    const page = signalPage({ metric: 'hrv_rmssd', samples, now, tz: TZ, breakdown: breakdown('hrv', -6, false, 40) });
    expect(text(page.verdict)).toBe('Below your usual range. That took 6 points off today.');
  });
});

describe('curvePath', () => {
  const x = (i: number) => i * 10;
  const y = (v: number) => 100 - v;

  it('breaks the line and its shade at a day with no reading', () => {
    const p = curvePath([10, 20, undefined, 30, 40], x, y, 100);
    expect(p.d).toBe('M0.0 90.0C5.0 90.0 5.0 80.0 10.0 80.0M30.0 70.0C35.0 70.0 35.0 60.0 40.0 60.0');
    expect(p.area.match(/Z/g)).toHaveLength(2);
    expect(p.area).toContain('L10.0 100.0L0.0 100.0Z');
  });

  it('draws no line for a lone reading between two gaps', () => {
    expect(curvePath([10, undefined, 30, undefined, 50], x, y, 100)).toEqual({ d: '', area: '' });
  });
});

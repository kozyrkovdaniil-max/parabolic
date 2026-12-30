import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MINUTE, addDays, fromWall, type HealthSample, type NightDetail, type NightRead, type SleepSegment, type SleepStage } from '@parabolic/shared';
import { lastNightRange, nightPage, nightReader, readoutAt, type NightDetailState } from '../src/state/insights-night';

const TZ = 'Europe/Rome';
const at = (h: number, m = 0) => fromWall(2026, 11, 2, h, m, TZ);
const NOW = at(14);
const seg = (start: number, end: number, stage: SleepStage): SleepSegment => ({ start, end, stage });

const segments: SleepSegment[] = [
  seg(at(0, 8), at(0, 30), 'light'), seg(at(0, 30), at(1, 6), 'deep'), seg(at(1, 6), at(1, 30), 'light'), seg(at(1, 30), at(1, 42), 'rem'),
  seg(at(1, 42), at(2, 16), 'light'), seg(at(2, 16), at(2, 36), 'deep'), seg(at(2, 36), at(3, 14), 'light'), seg(at(3, 14), at(3, 18), 'awake'), seg(at(3, 18), at(3, 36), 'light'), seg(at(3, 36), at(3, 56), 'rem'),
  seg(at(3, 56), at(5, 10), 'light'), seg(at(5, 10), at(5, 40), 'rem'),
  seg(at(5, 40), at(5, 48), 'awake'), seg(at(5, 48), at(6, 10), 'light'), seg(at(6, 10), at(6, 20), 'rem'), seg(at(6, 20), at(6, 52), 'light'),
];
const detail: NightDetail = { start: at(0, 8), end: at(6, 52), segments, heartRate: [{ at: at(3, 38), bpm: 52 }, { at: at(5), bpm: 58 }] };

const sleep = (day: number, extra: Partial<HealthSample> = {}): HealthSample => {
  const midnight = addDays(at(12), day, TZ);
  const start = midnight + 8 * MINUTE;
  const end = midnight + (6 * 60 + 52) * MINUTE;
  return { id: `s${day}`, metric: 'sleep_duration', value: Math.round((end - start) / MINUTE), unit: 'min', source: 'health_connect:com.fitbit.FitbitMobile', start, end, quality: 'high', ...extra };
};
const usual = { deep: 62, rem: 100, light: 230, awake: 12 };
const prior = Array.from({ length: 10 }, (_, i) => sleep(i - 10, { cycles: 5, stages: { deep: usual.deep + (i % 3) * 4 - 4, rem: usual.rem + (i % 3) * 5 - 5, light: usual.light + i, awake: usual.awake + (i % 2) } }));
const last = sleep(0, { cycles: 4, stages: { deep: 56, rem: 72, light: 264, awake: 12 } });
const page = (over: Partial<Parameters<typeof nightPage>[0]> = {}) => nightPage({ samples: [...prior, last], now: NOW, tz: TZ, detail, ...over });
const text = (p: ReturnType<typeof nightPage>) => p.verdict.map(r => r.text).join('');

describe('night breakdown', () => {
  it('says fewer cycles and which phase left its range', () => {
    const p = page();
    expect(p.cycles).toBe(4);
    expect(p.usualCycles).toBe(5);
    expect(text(p)).toContain('one fewer cycle');
    expect(p.verdict.find(r => r.text === 'REM fell below your range')?.strong).toBe(true);
    expect(p.phases.find(r => r.key === 'rem')?.out).toBe('below');
  });

  it('counts a night in its usual number of cycles without a comparison word', () => {
    expect(text(page({ samples: [...prior, { ...last, cycles: 5 }], detail: null }))).toContain('your usual number of cycles');
  });

  it('uses the stored cycles when the detail is not in yet', () => {
    expect(page({ detail: null }).cycles).toBe(4);
  });

  it('adds the night list up to the total time', () => {
    const list = page().list;
    expect(list.filter(i => i.kind === 'cycle')).toHaveLength(4);
    expect(list.flatMap(i => (i.kind === 'segment' ? [i.minutes] : [])).reduce((a, b) => a + b, 0)).toBe(404);
    expect(list[0]).toMatchObject({ kind: 'cycle', label: 'Cycle 1, 00:08 to 01:42' });
    expect(list[1]).toMatchObject({ kind: 'segment', time: '00:08', stage: 'light', minutes: 22 });
  });

  it('keeps the list adding up when segments end on odd seconds', () => {
    const odd = [seg(at(1), at(1) + 90_000, 'light'), seg(at(1) + 90_000, at(1) + 180_000, 'deep'), seg(at(1) + 180_000, at(1) + 270_000, 'rem')];
    const minutes = page({ detail: { ...detail, segments: odd } }).list.flatMap(i => (i.kind === 'segment' ? [i.minutes] : []));
    expect(minutes.reduce((a, b) => a + b, 0)).toBe(Math.round(270 / 60));
  });

  it('holds on a 25-hour night', () => {
    const start = fromWall(2026, 10, 24, 23, 0, TZ);
    const end = fromWall(2026, 10, 25, 7, 0, TZ);
    expect(end - start).toBe(9 * 60 * MINUTE);
    const mid = start + 4 * 60 * MINUTE;
    const d: NightDetail = { start, end, segments: [seg(start, mid, 'deep'), seg(mid, end, 'light')], heartRate: [] };
    const p = nightPage({ samples: [], now: fromWall(2026, 10, 25, 12, 0, TZ), tz: TZ, detail: d });
    expect(p.list.flatMap(i => (i.kind === 'segment' ? [i.minutes] : [])).reduce((a, b) => a + b, 0)).toBe(540);
    expect(p.shape[0]).toEqual({ label: 'Deep sleep in the first half', value: '240 of 240 min' });
  });

  it('describes the shape of the night', () => {
    expect(page().shape).toEqual([
      { label: 'Deep sleep in the first half', value: '56 of 56 min' },
      { label: 'REM in the second half', value: '60 of 72 min' },
      { label: 'Longest deep stretch', value: '36 min, cycle 1' },
      { label: 'Average cycle', value: '90 min' },
    ]);
  });

  it('reads a moment', () => {
    expect(readoutAt(detail, at(3, 40))).toEqual({ stage: 'rem', cycle: 2, bpm: 52 });
  });

  it('reads no heart rate for a moment far from any mean', () => {
    expect(readoutAt(detail, at(1)).bpm).toBeNull();
    expect(readoutAt({ ...detail, heartRate: [] }, at(3, 40)).bpm).toBeNull();
  });

  it('keeps totals when the detail cannot be read', () => {
    const p = page({ detail: null });
    expect(p.totals).toEqual(last.stages);
    expect(p.shape).toEqual([]);
    expect(p.list).toEqual([]);
  });

  it('says a missing phase is not a poor night', () => {
    const noStages = sleep(0);
    const p = page({ samples: [...prior, noStages], detail: { ...detail, segments: [] } });
    expect(p.totals).toBeNull();
    expect(p.cycles).toBeNull();
    expect(text(p)).toContain('No phases reached Parabolic');
    expect(p.foot).toContain('not a poor night');
  });

  it('does not read a phase the band left out as a low one', () => {
    const p = page({ samples: [...prior, sleep(0, { cycles: 1, stages: { deep: 60, rem: 0, light: 300, awake: 10 } })], detail: null });
    expect(text(p)).not.toContain('REM fell');
    expect(text(p)).toContain('not a poor night');
    expect(p.phases.find(r => r.key === 'rem')?.out).toBeNull();
  });

  it('has no range until enough earlier nights have phases', () => {
    const p = page({ samples: [...prior.slice(0, 2), last] });
    expect(p.ranges.rem).toBeNull();
    expect(p.usualCycles).toBeNull();
    expect(text(p)).not.toContain('below your range');
  });

  it('says so when there is no night at all', () => {
    const p = page({ samples: [], detail: null });
    expect(p.totals).toBeNull();
    expect(text(p)).toContain('Not poor, just unknown');
  });

  it('picks the night from the stored samples, whatever else was recorded that day', () => {
    expect(lastNightRange([...prior, last], NOW, TZ)).toEqual({ start: last.start, end: last.end });
    expect(lastNightRange([], NOW, TZ)).toBeNull();
  });

  it('still draws a night that was a daytime session', () => {
    const day = sleep(0, { start: at(10), end: at(14), value: 240, stages: { deep: 40, rem: 40, light: 150, awake: 10 }, cycles: 2 });
    expect(lastNightRange([...prior, day], NOW, TZ)).toEqual({ start: day.start, end: day.end });
    expect(() => nightPage({ samples: [...prior, day], now: NOW, tz: TZ, detail: { start: day.start, end: day.end, segments: [seg(day.start, day.end, 'light')], heartRate: [] } })).not.toThrow();
  });

  it('prefers the stored low point, and falls back to the curve', () => {
    expect(page().low).toEqual({ bpm: 52, at: at(3, 38) });
    const stored: HealthSample[] = [
      { id: 'a', metric: 'sleep_hr_min', value: 51.6, unit: 'bpm', source: last.source, start: last.end, end: last.end },
      { id: 'b', metric: 'sleep_hr_nadir_at', value: 0.5, unit: 'frac', source: last.source, start: last.end, end: last.end },
    ];
    expect(page({ samples: [...prior, last, ...stored] }).low).toEqual({ bpm: 51.6, at: last.start + (last.end - last.start) * 0.5 });
  });
});

describe('privacy of the night screen', () => {
  it('keeps the live read out of the store and the logs', () => {
    const hook = readFileSync(new URL('../src/components/insights/use-night-detail.ts', import.meta.url), 'utf8');
    const screen = readFileSync(new URL('../src/components/insights/night-breakdown.tsx', import.meta.url), 'utf8');
    const store = readFileSync(new URL('../src/state/store.ts', import.meta.url), 'utf8');
    for (const src of [hook, screen]) {
      expect(src).not.toMatch(/console\.|setHealthSamples|persist/);
    }
    expect(store).not.toMatch(/NightDetail|readNightDetail/);
  });
});

describe('reading the night', () => {
  const deferred = () => {
    let resolve!: (r: NightRead) => void;
    const promise = new Promise<NightRead>(r => { resolve = r; });
    return { promise, resolve };
  };
  const flush = () => new Promise(r => setTimeout(r, 0));
  const A = { start: 1, end: 2 };
  const B = { start: 3, end: 4 };
  const ok: NightRead = { status: 'ok', detail };

  it('goes from loading to the detail', async () => {
    const seen: NightDetailState[] = [];
    const r = nightReader(async () => ok, s => seen.push(s));
    r.load(A);
    await flush();
    expect(seen.map(s => s.state)).toEqual(['loading', 'ok']);
    expect(seen[1]?.detail).toBe(detail);
  });

  it('reports a failed read as unavailable', async () => {
    const seen: NightDetailState[] = [];
    nightReader(() => Promise.reject(new Error('no')), s => seen.push(s)).load(A);
    await flush();
    expect(seen.at(-1)).toEqual({ state: 'unavailable', detail: null });
  });

  it('has nothing to read with no night', () => {
    const seen: NightDetailState[] = [];
    nightReader(async () => ok, s => seen.push(s)).load(null);
    expect(seen).toEqual([{ state: 'none', detail: null }]);
  });

  it('ignores a read that returns after leaving', async () => {
    const d = deferred();
    const seen: NightDetailState[] = [];
    const r = nightReader(() => d.promise, s => seen.push(s));
    r.load(A);
    r.stop();
    d.resolve(ok);
    await flush();
    expect(seen.map(s => s.state)).toEqual(['loading']);
  });

  it('ignores an older read when the night changes', async () => {
    const first = deferred();
    const second = deferred();
    const seen: NightDetailState[] = [];
    const r = nightReader(n => (n === A ? first.promise : second.promise), s => seen.push(s));
    r.load(A);
    r.load(B);
    second.resolve({ status: 'unavailable' });
    await flush();
    first.resolve(ok);
    await flush();
    expect(seen.map(s => s.state)).toEqual(['loading', 'loading', 'unavailable']);
  });
});

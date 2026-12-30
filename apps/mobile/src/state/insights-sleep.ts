/**
 * The Sleep page of Insights: when you slept against your usual times, what it did to today, and what is only being watched.
 * Pure; time and zone come in as arguments. Every position is by wall-clock time in an explicit zone, so a night that
 * crosses a clock change lines up with the others. Every number is read from the same inputs the chart draws.
 */
import { MIN_BASELINE_DAYS, dailySeries, sleepNights, type CapacityBreakdown, type SleepNight } from '@parabolic/scheduler';
import {
  MONTH_NAMES, WEEKDAY_SHORT, addDays, dayDiff, formatDuration, formatHM, minuteOfDay, startOfDay, toWall,
  type HealthMetric, type HealthSample, type Instant,
} from '@parabolic/shared';
import { sleptShort, usualRange, type ReasonPart } from './insights';

/** Nights drawn on the chart. */
export const NIGHTS_SHOWN = 14;
/**
 * What counts as a night: sleep that touches 22:00 to 08:00, in minutes after 22:00. The chart's axis is never shorter
 * than this, and grows to fit the nights on it (see `nightAxis`).
 */
export const NIGHT_AXIS_MIN = 600;
const AXIS_START_MIN = 22 * 60;
const DAY_MIN = 24 * 60;
/** A true minus sign, shared by every signed number on the page. */
export const MINUS = '−';

export interface Band { lo: number; hi: number }
/** The chart's time axis, in minutes after 22:00. */
export interface NightAxis { from: number; to: number }
const CORE_AXIS: NightAxis = { from: 0, to: NIGHT_AXIS_MIN };
/** The axis never reaches further than 20:00 to 14:00, so one odd night cannot squeeze the other thirteen. */
const WIDEST_AXIS: NightAxis = { from: -120, to: 960 };
export interface WatchRow { key: 'respiratory_rate' | 'skin_temp_delta' | 'sleep_hr_min'; label: string; value: string; note: string }
export interface SleepPage {
  /** The time axis the 14 nights are drawn on. */
  axis: NightAxis;
  /** True when a night of the 14 falls wholly outside 22:00 to 08:00, so the chart leaves it out and says so. */
  outside: boolean;
  /** The last 14 nights, oldest first; `null` where there is no reading. The last entry is last night. */
  nights: (SleepNight | null)[];
  /** Interquartile range of bed times and wake times, in minutes after 22:00; null under `MIN_BASELINE_DAYS` earlier nights. */
  usualOnset: Band | null;
  usualWake: Band | null;
  verdict: ReasonPart[];
  /** Points last night's sleep adds to today (negative when it cost points). */
  pointsToday: number;
  watching: WatchRow[];
}

/** Minutes after 22:00 by the wall clock. Times before noon belong to the morning after, so 00:30 is 150 and 08:00 is 600. */
export function nightMinute(t: Instant, tz: string): number {
  const m = minuteOfDay(t, tz);
  return (m < 12 * 60 ? m + DAY_MIN : m) - AXIS_START_MIN;
}

/** Where a night starts and ends on the axis. The end follows the wall clock, not the length, so a clock change does not shift it. */
export function nightSpan(n: SleepNight, tz: string): { from: number; to: number } {
  const from = nightMinute(n.onset, tz);
  const wall = dayDiff(n.onset, n.wake, tz) * DAY_MIN + minuteOfDay(n.wake, tz) - minuteOfDay(n.onset, tz);
  return { from, to: from + wall };
}

/**
 * Where a night is drawn: its span clipped to the axis, or null when it lies wholly outside 22:00 to 08:00 (a day sleep, a nap).
 * Nothing is ever drawn past either edge.
 */
export function nightPlacement(n: SleepNight, tz: string, axis: NightAxis = CORE_AXIS): { from: number; to: number } | null {
  const s = nightSpan(n, tz);
  if (s.to <= 0 || s.from >= NIGHT_AXIS_MIN) return null;
  return { from: Math.max(axis.from, s.from), to: Math.min(axis.to, s.to) };
}

/**
 * The axis that shows when every night began and ended: 22:00 to 08:00, widened to the full hour past the earliest
 * bedtime and the latest wake time. Day sleep and naps are not drawn, so they never widen it.
 */
export function nightAxis(nights: (SleepNight | null)[], tz: string): NightAxis {
  let { from, to } = CORE_AXIS;
  for (const n of nights) {
    if (!n || !nightPlacement(n, tz)) continue;
    const s = nightSpan(n, tz);
    from = Math.min(from, Math.floor(s.from / 60) * 60);
    to = Math.max(to, Math.ceil(s.to / 60) * 60);
  }
  return { from: Math.max(WIDEST_AXIS.from, from), to: Math.min(WIDEST_AXIS.to, to) };
}

/** Labels every four hours, 23:00, 03:00, 07:00 and so on, leaving out one that would run past the edge. */
export function nightTicks(axis: NightAxis): { at: number; label: string }[] {
  const out: { at: number; label: string }[] = [];
  for (let at = 60; at <= axis.to - 30; at += 240) out.push({ at, label: `${String(((AXIS_START_MIN + at) / 60) % 24).padStart(2, '0')}:00` });
  return out;
}

/** The window and the time asleep differ by at least this many minutes before the page says so. */
const WINDOW_GAP_MIN = 5;

/**
 * Where the time asleep is drawn: its own length (never the window's), from bedtime, clipped to the window and the axis.
 * The sensor gives the window and the minutes asleep but not when the awake minutes fell, so the bar is a length, not a position.
 */
export function nightAsleepSpan(n: SleepNight, tz: string, axis: NightAxis = CORE_AXIS): { from: number; to: number } | null {
  const s = nightPlacement(n, tz, axis);
  if (!s) return null;
  const full = nightSpan(n, tz);
  const to = Math.min(full.to, full.from + n.asleepMin);
  return { from: s.from, to: Math.max(s.from, Math.min(s.to, to)) };
}

/** True when the time in bed is longer than the time asleep by enough to matter. */
export function hasAwakeTime(n: SleepNight): boolean {
  return (n.wake - n.onset) / 60000 - n.asleepMin >= WINDOW_GAP_MIN;
}

/** "23:15–06:30 · 7h 15m", or "23:00–07:00 in bed · 6h asleep" when the window is longer: what the title says while a night is held. */
export function nightReadout(n: SleepNight, tz: string): string {
  const window = `${formatHM(n.onset, tz)}–${formatHM(n.wake, tz)}`;
  return hasAwakeTime(n) ? `${window} in bed · ${formatDuration(n.asleepMin)} asleep` : `${window} · ${formatDuration(n.asleepMin)}`;
}

function dayOf(day: number, now: Instant, tz: string) {
  return toWall(addDays(startOfDay(now, tz), day, tz), tz);
}
/** "Tue 27 Oct" for the night that ended `day` days from today (0 is last night). */
export function nightLabel(day: number, now: Instant, tz: string): string {
  const w = dayOf(day, now, tz);
  return `${WEEKDAY_SHORT[w.weekday]} ${w.day} ${MONTH_NAMES[w.month - 1]!.slice(0, 3)}`;
}
/** "Thu 22": the short label down the left of the chart. */
export function nightShort(day: number, now: Instant, tz: string): string {
  const w = dayOf(day, now, tz);
  return `${WEEKDAY_SHORT[w.weekday]} ${w.day}`;
}

function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q;
  const f = Math.floor(i);
  return sorted[f]! + (sorted[Math.min(f + 1, sorted.length - 1)]! - sorted[f]!) * (i - f);
}
function band(values: number[]): Band | null {
  if (values.length < MIN_BASELINE_DAYS) return null;
  const s = [...values].sort((a, b) => a - b);
  return { lo: quantile(s, 0.25), hi: quantile(s, 0.75) };
}
const median = (values: number[]) => quantile([...values].sort((a, b) => a - b), 0.5);

const gap = (min: number) => formatDuration(Math.abs(Math.round(min)));
/** "4 points", "1 point": the size of a change, without a sign. */
export const points = (n: number) => `${Math.abs(n)} ${Math.abs(n) === 1 ? 'point' : 'points'}`;
/** "−4 points", "+2 points", "0 points". */
export const signedPoints = (n: number) => `${n < 0 ? MINUS : n > 0 ? '+' : ''}${points(n)}`;

/** How a time compares with the usual: null when it sits inside the usual band. */
function against(value: number, usual: Band, earlier: number[]): { text: string } | null {
  if (value >= usual.lo && value <= usual.hi) return null;
  const diff = Math.round(value - median(earlier));
  if (diff === 0) return null;
  return { text: `${gap(diff)} ${diff > 0 ? 'later' : 'earlier'} than usual` };
}

function verdictFor(a: { last: SleepNight | null; prior: SleepNight[]; tz: string; onset: Band | null; wake: Band | null; usual: number | null; pts: number }): ReasonPart[] {
  const { last, prior, tz, onset, wake, usual, pts } = a;
  if (!last) {
    return [
      { text: 'Not poor, just unknown', strong: true },
      { text: '. There is no sleep reading for last night, so it counts as neutral and did not lower today.' },
    ];
  }
  const tail: ReasonPart[] = pts < 0 ? [{ text: ' That took ' }, { text: points(pts), strong: true }, { text: ' off today.' }]
    : pts > 0 ? [{ text: ' That added ' }, { text: points(pts), strong: true }, { text: ' to today.' }]
      : [{ text: ' That did not change today.' }];
  if (!nightPlacement(last, tz)) {
    return [{ text: `You slept ${formatDuration(last.asleepMin)}, outside the 22:00 to 08:00 hours this page charts, so it is not compared with your usual times.` }, ...tail];
  }
  if (!onset || !wake) {
    return [{ text: `You slept ${formatDuration(last.asleepMin)}. It needs ${MIN_BASELINE_DAYS} nights to learn your usual times; you have ${prior.length}.` }, ...tail];
  }
  const o = against(nightMinute(last.onset, tz), onset, prior.map(n => nightMinute(n.onset, tz)));
  const w = against(nightMinute(last.wake, tz), wake, prior.map(n => nightMinute(n.wake, tz)));
  const out: ReasonPart[] = [];
  if (!o && !w) out.push({ text: 'You fell asleep and woke around your usual times.' });
  else {
    out.push({ text: 'You fell asleep ' });
    if (o) out.push({ text: o.text, strong: true }); else out.push({ text: 'around your usual time' });
    out.push({ text: ' and woke ' });
    if (w) out.push({ text: w.text, strong: true }); else out.push({ text: 'around your usual time' });
    out.push({ text: '.' });
  }
  const asleep = band(prior.map(n => n.asleepMin));
  // A short night can still sit inside the spread of past nights. Say how short, not that it was usual.
  if (usual != null && sleptShort(last.asleepMin, usual)) out.push({ text: ' You slept ' }, { text: `${gap(usual - last.asleepMin)} less than usual`, strong: true }, { text: '.' });
  else if (asleep && last.asleepMin >= asleep.lo && last.asleepMin <= asleep.hi) out.push({ text: ' Time asleep was within your usual range.' });
  return [...out, ...tail];
}

const signed = (v: number, digits: number, unit: string) => `${v < 0 ? MINUS : v > 0 ? '+' : ''}${Math.abs(v).toFixed(digits)} ${unit}`;

function watchingRows(samples: HealthSample[], now: Instant, tz: string): WatchRow[] {
  const today = (m: HealthMetric) => dailySeries(samples, m, tz, now, 1)[0];
  const rows: WatchRow[] = [];
  const rate = today('respiratory_rate');
  if (rate != null) {
    const where = usualRange(dailySeries(samples, 'respiratory_rate', tz, now, 60), MIN_BASELINE_DAYS);
    rows.push({
      key: 'respiratory_rate', label: 'Breathing rate', value: `${rate.toFixed(1)} per min`,
      note: !where ? 'Learning your usual range' : rate > where.hi ? 'Above your usual range' : rate < where.lo ? 'Below your usual range' : 'In your usual range',
    });
  }
  const skin = today('skin_temp_delta');
  if (skin != null) rows.push({ key: 'skin_temp_delta', label: 'Skin temperature', value: signed(skin, 1, '°C'), note: 'Against your own baseline' });
  const low = today('sleep_hr_min');
  if (low != null) {
    const at = samples.filter(s => s.metric === 'sleep_hr_nadir_at' && s.end <= now && dayDiff(now, s.end, tz) === 0).sort((x, y) => y.end - x.end)[0];
    rows.push({ key: 'sleep_hr_min', label: 'Lowest heart rate', value: `${Math.round(low)} bpm`, note: at ? `At ${formatHM(at.start + at.value * (at.end - at.start), tz)}` : '' });
  }
  return rows;
}

/** Everything the Sleep page shows, from the stored samples and the capacity breakdown for today. */
export function sleepPage(a: { samples: HealthSample[]; now: Instant; tz: string; breakdown: CapacityBreakdown }): SleepPage {
  const { samples, now, tz, breakdown } = a;
  const all = sleepNights(samples, now, tz, 60);
  const nights = Array.from({ length: NIGHTS_SHOWN }, (_, i) => all.find(n => n.day === i - (NIGHTS_SHOWN - 1)) ?? null);
  const last = nights[NIGHTS_SHOWN - 1] ?? null;
  // Day sleep and naps are not bed or wake times, so they never shape the usual bands or read as a late bedtime.
  const prior = all.filter(n => n !== last && nightPlacement(n, tz) != null);
  const usualOnset = band(prior.map(n => nightMinute(n.onset, tz)));
  const usualWake = band(prior.map(n => nightMinute(n.wake, tz)));
  const part = breakdown.parts.find(p => p.key === 'sleep');
  const pointsToday = part && !part.missing ? part.shown : 0;
  const usual = part?.facts.baselineIsDefault ? null : part?.facts.baseline ?? null;
  return { axis: nightAxis(nights, tz), outside: nights.some(n => n != null && nightPlacement(n, tz) == null), nights, usualOnset, usualWake, verdict: verdictFor({ last, prior, tz, onset: usualOnset, wake: usualWake, usual, pts: pointsToday }), pointsToday, watching: watchingRows(samples, now, tz) };
}

export interface CountedRow { title: string; detail?: string; value: string }

/**
 * The rows of "Counted today" on the Sleep page: time asleep, and sleep consistency when the bridge counts it, so the
 * page adds up to the same sleep points as the bridge. A missing reading says so and counts as neutral.
 */
export function countedRows(b: CapacityBreakdown): CountedRow[] {
  const sleep = b.parts.find(p => p.key === 'sleep');
  const rows: CountedRow[] = [];
  if (sleep && !sleep.missing) {
    const detail = sleep.facts.baseline == null ? undefined : sleep.facts.baselineIsDefault ? 'Against 7 hours until it learns yours' : `Usual ${formatDuration(sleep.facts.baseline)}`;
    rows.push({ title: 'Time asleep', ...(detail ? { detail } : {}), value: signedPoints(sleep.shown) });
  } else {
    rows.push({ title: 'Time asleep', detail: 'Counted as neutral until it arrives', value: 'No reading' });
  }
  const consistency = b.parts.find(p => p.key === 'sleep_consistency');
  if (consistency && !consistency.missing) {
    rows.push({ title: 'Sleep consistency', ...(consistency.facts.value != null ? { detail: `${Math.round(consistency.facts.value)} out of 100` } : {}), value: signedPoints(consistency.shown) });
  }
  return rows;
}

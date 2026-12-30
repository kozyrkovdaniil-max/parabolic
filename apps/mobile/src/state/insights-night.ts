/**
 * The night breakdown: what one night's phases were, against the person's own range. Pure; time and zone come in as
 * arguments. `NightDetail` is read live, passed in here and held by the screen only (rule 7). Everything works in absolute
 * time, so a night that crosses a clock change adds up.
 */
import { MIN_BASELINE_DAYS, averageCycleMin, sleepCycles, sleepNights } from '@parabolic/scheduler';
import {
  MINUTE, dayDiff, formatHM,
  type HealthSample, type Instant, type NightDetail, type NightRead, type SleepSegment, type SleepStage, type SleepStageMinutes, type TimeRange,
} from '@parabolic/shared';
import { usualRange, type ReasonPart } from './insights';

type Phase = keyof SleepStageMinutes;
export interface ShapeRow { label: string; value: string }
export type NightListItem =
  | { kind: 'cycle'; key: string; label: string }
  | { kind: 'segment'; key: string; time: string; stage: SleepStage; minutes: number };
export interface PhaseRow { key: Phase; label: string; detail: string; minutes: number; out: 'below' | 'above' | null }
export interface NightPage {
  /** Minutes in each phase, as stored. Null when the night came without phases. */
  totals: SleepStageMinutes | null;
  ranges: Record<Phase, { lo: number; hi: number } | null>;
  /** Earlier nights the ranges come from. */
  rangeNights: number;
  cycles: number | null;
  usualCycles: number | null;
  asleepMin: number | null;
  phases: PhaseRow[];
  shape: ShapeRow[];
  verdict: ReasonPart[];
  list: NightListItem[];
  foot: string;
  low: { bpm: number; at: Instant } | null;
}

export const PHASE_LABEL: Record<SleepStage, string> = { deep: 'Deep', rem: 'REM', light: 'Light', awake: 'Awake' };
const ROW_ORDER: Phase[] = ['deep', 'rem', 'light', 'awake'];
const FOOT = "Phases are estimates from your band, not a sleep lab, so they don't change your capacity. Read from Health Connect while you look and not saved.";
const FOOT_NO_PHASES = 'A missing phase is not a poor night. Some nights arrive without them, and they never affect your capacity.';
export const FOOT_UNAVAILABLE = 'If you turned off heart rate or sleep for Parabolic, change it in Choose what to share. Nothing else depends on this screen.';
export const UNAVAILABLE_REASON: ReasonPart[] = [
  { text: "Health Connect didn't answer", strong: true },
  { text: ", so the night's order isn't available. Your totals are still here." },
];
/** A mean counts for a moment within this distance of it: its own five-minute window. */
const NEAR_MEAN_MS = 2.5 * MINUTE;

const minutes = (ms: number) => ms / MINUTE;
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five'];
const word = (n: number) => NUMBER_WORDS[n] ?? String(n);
const timesWord = (n: number) => (n === 1 ? 'Once' : n === 2 ? 'Twice' : `${n} times`);

/** The sleep samples behind `sleepNights`, each with the day it belongs to. Only the stored night of each wake day is used. */
function storedNights(samples: HealthSample[], now: Instant, tz: string) {
  const sleep = samples.filter(s => s.metric === 'sleep_duration' && s.end <= now);
  return sleepNights(samples, now, tz, 60).flatMap(n => {
    const s = sleep.find(x => x.start === n.onset && x.end === n.wake && x.value === n.asleepMin);
    return s ? [{ day: n.day, sample: s }] : [];
  });
}

/** Last night's session, or null when there is no reading. Follows the longest-session-per-wake-day rule of `sleepNights`. */
export function lastNightRange(samples: HealthSample[], now: Instant, tz: string): TimeRange | null {
  const last = storedNights(samples, now, tz).find(n => n.day === 0);
  return last ? { start: last.sample.start, end: last.sample.end } : null;
}

function verdictFor(a: { cycles: number | null; usual: number | null; prior: number; totals: SleepStageMinutes; rows: PhaseRow[]; ranges: NightPage['ranges'] }): ReasonPart[] {
  const out: ReasonPart[] = [];
  const { cycles, usual, totals, rows, ranges } = a;
  if (cycles != null && usual != null) {
    const d = cycles - usual;
    const cycle = Math.abs(d) === 1 ? 'cycle' : 'cycles';
    out.push({ text: d === 0 ? 'You fit your usual number of cycles. ' : `You fit ${word(Math.abs(d))} ${d < 0 ? 'fewer' : 'more'} ${cycle} than usual. ` });
  } else if (cycles != null) {
    out.push({ text: `It needs ${MIN_BASELINE_DAYS} nights to learn your usual cycles; you have ${a.prior}. ` });
  }
  const name = (k: 'rem' | 'deep', first: boolean) => (k === 'rem' ? 'REM' : first ? 'Deep sleep' : 'deep sleep');
  const order = ['rem', 'deep'] as const;
  const left = order.filter(k => rows.find(r => r.key === k)?.out != null && totals[k] > 0);
  const inside = order.filter(k => ranges[k] != null && totals[k] > 0 && !left.includes(k));
  const missing = order.filter(k => totals[k] <= 0);
  left.forEach((k, i) => {
    if (i > 0) out.push({ text: '; ' });
    const r = rows.find(x => x.key === k);
    out.push({ text: `${name(k, i === 0)} ${r?.out === 'below' ? 'fell below' : 'rose above'} your range`, strong: true });
  });
  if (left.length && inside[0]) out.push({ text: `; ${name(inside[0], false)} stayed inside it.` });
  else if (left.length) out.push({ text: '.' });
  else if (inside.length === 2) out.push({ text: 'Deep sleep and REM stayed inside your range.' });
  else if (inside[0]) out.push({ text: `${name(inside[0], true)} stayed inside your range.` });
  if (missing[0]) {
    const first = name(missing[0], true);
    const names = missing.length === 2 ? `${first} and ${name(missing[1] as 'rem' | 'deep', false)} weren't` : `${first} wasn't`;
    out.push({ text: `${out.length ? ' ' : ''}${names} reported, which is not a poor night.` });
  }
  return out;
}

/** Minutes of `stage` before and after the midpoint of the night, in real time, splitting any segment that crosses it. */
function halves(segments: SleepSegment[], mid: Instant, stage: SleepStage) {
  let first = 0, second = 0;
  for (const s of segments) {
    if (s.stage !== stage) continue;
    first += Math.max(0, Math.min(s.end, mid) - s.start);
    second += Math.max(0, s.end - Math.max(s.start, mid));
  }
  return { first: Math.round(minutes(first)), second: Math.round(minutes(second)) };
}

function cycleIndex(cycles: TimeRange[], t: Instant): number {
  const i = cycles.findIndex(c => t < c.end);
  return i < 0 ? cycles.length : i + 1;
}

function shapeRows(detail: NightDetail): ShapeRow[] {
  const { segments } = detail;
  const first = segments[0], last = segments[segments.length - 1];
  if (!first || !last) return [];
  const mid = (first.start + last.end) / 2;
  const rows: ShapeRow[] = [];
  const deep = halves(segments, mid, 'deep'), rem = halves(segments, mid, 'rem');
  if (deep.first + deep.second > 0) rows.push({ label: 'Deep sleep in the first half', value: `${deep.first} of ${deep.first + deep.second} min` });
  if (rem.first + rem.second > 0) rows.push({ label: 'REM in the second half', value: `${rem.second} of ${rem.first + rem.second} min` });
  const longest = segments.filter(s => s.stage === 'deep').reduce<SleepSegment | null>((b, s) => (!b || s.end - s.start > b.end - b.start ? s : b), null);
  if (longest) rows.push({ label: 'Longest deep stretch', value: `${Math.round(minutes(longest.end - longest.start))} min, cycle ${cycleIndex(sleepCycles(segments), longest.start)}` });
  const avg = averageCycleMin(segments);
  if (avg != null) rows.push({ label: 'Average cycle', value: `${Math.round(avg)} min` });
  return rows;
}

/** Every segment under its cycle. Minutes round on the running total, so the list always adds up to the time it lists. */
function nightList(detail: NightDetail, tz: string): NightListItem[] {
  const cycles = sleepCycles(detail.segments);
  const out: NightListItem[] = [];
  let shown = 0, running = 0, cycle = -1;
  detail.segments.forEach((s, i) => {
    const c = cycleIndex(cycles, s.start) - 1;
    const span = cycles[c];
    if (c !== cycle && span) {
      cycle = c;
      out.push({ kind: 'cycle', key: `c${c}`, label: `Cycle ${c + 1}, ${formatHM(span.start, tz)} to ${formatHM(span.end, tz)}` });
    }
    running += s.end - s.start;
    const upTo = Math.round(minutes(running));
    out.push({ kind: 'segment', key: `s${i}`, time: formatHM(s.start, tz), stage: s.stage, minutes: upTo - shown });
    shown = upTo;
  });
  return out;
}

function lowPoint(samples: HealthSample[], range: TimeRange | null, detail: NightDetail | null, now: Instant, tz: string): NightPage['low'] {
  if (range) {
    const today = (m: string) => samples.filter(s => s.metric === m && s.end <= now && dayDiff(now, s.end, tz) === 0).sort((a, b) => b.end - a.end)[0];
    const low = today('sleep_hr_min'), at = today('sleep_hr_nadir_at');
    if (low && at) return { bpm: low.value, at: range.start + at.value * (range.end - range.start) };
  }
  const lowest = detail?.heartRate.reduce<NightDetail['heartRate'][number] | null>((b, p) => (!b || p.bpm < b.bpm ? p : b), null);
  return lowest ? { bpm: lowest.bpm, at: lowest.at } : null;
}

/** Everything the night screen shows, from stored samples and, once it has been read, the night's detail. */
export function nightPage(a: { samples: HealthSample[]; now: Instant; tz: string; detail: NightDetail | null }): NightPage {
  const { samples, now, tz, detail } = a;
  const nights = storedNights(samples, now, tz);
  const last = nights.find(n => n.day === 0)?.sample ?? null;
  const earlier = nights.filter(n => n.day < 0 && n.sample.stages).map(n => n.sample);
  const totals = last?.stages ?? null;
  const live = detail && detail.segments.length ? sleepCycles(detail.segments).length : null;
  const cycles = live ?? last?.cycles ?? null;
  const counts = earlier.flatMap(s => (s.cycles != null ? [s.cycles] : []));
  const usualCycles = counts.length >= MIN_BASELINE_DAYS ? Math.round([...counts].sort((x, y) => x - y)[Math.floor(counts.length / 2)] as number) : null;
  const rangeOf = (k: Phase) => {
    const prior = earlier.flatMap(s => { const v = s.stages?.[k]; return v != null && (k === 'awake' || v > 0) ? [v] : []; });
    return usualRange([...prior, 0], MIN_BASELINE_DAYS);
  };
  const ranges: NightPage['ranges'] = { deep: rangeOf('deep'), rem: rangeOf('rem'), light: rangeOf('light'), awake: rangeOf('awake') };
  const asleep = totals ? totals.deep + totals.rem + totals.light : 0;
  const wakings = detail ? detail.segments.filter(s => s.stage === 'awake').length : 0;
  const phases: PhaseRow[] = totals ? ROW_ORDER.map(key => {
    const value = totals[key], band = ranges[key];
    const reported = key === 'awake' || value > 0;
    return {
      key, label: PHASE_LABEL[key], minutes: value,
      detail: !reported ? 'Not reported' : key === 'awake' ? (wakings ? timesWord(wakings) : '') : `${asleep ? Math.round((value / asleep) * 100) : 0}% of sleep`,
      out: !band || !reported ? null : value < band.lo ? 'below' : value > band.hi ? 'above' : null,
    };
  }) : [];
  const range = last ? { start: last.start, end: last.end } : null;
  const verdict: ReasonPart[] = !last
    ? [{ text: 'Not poor, just unknown', strong: true }, { text: '. There is no sleep reading for last night, so it counts as neutral.' }]
    : !totals
      ? [{ text: 'No phases reached Parabolic last night.', strong: true }, { text: ' This is the whole session, so it may include time awake.' }]
      : verdictFor({ cycles, usual: usualCycles, prior: counts.length, totals, rows: phases, ranges });
  return {
    totals, ranges, rangeNights: earlier.length, cycles: totals || live != null ? cycles : null, usualCycles, asleepMin: last?.value ?? null,
    phases, verdict, foot: totals ? FOOT : FOOT_NO_PHASES,
    shape: detail ? shapeRows(detail) : [],
    list: detail ? nightList(detail, tz) : [],
    low: lowPoint(samples, range, detail, now, tz),
  };
}

/** What the night held at one moment. A moment in a gap reads the nearest phase; heart rate is null away from any mean. */
export function readoutAt(detail: NightDetail, t: Instant): { stage: SleepStage; cycle: number; bpm: number | null } {
  const distance = (s: SleepSegment) => (t < s.start ? s.start - t : t >= s.end ? t - s.end + 1 : 0);
  const seg = detail.segments.reduce<SleepSegment | null>((b, s) => (!b || distance(s) < distance(b) ? s : b), null);
  const near = detail.heartRate.reduce<NightDetail['heartRate'][number] | null>((b, p) => (!b || Math.abs(p.at - t) < Math.abs(b.at - t) ? p : b), null);
  return {
    stage: seg?.stage ?? 'awake',
    cycle: cycleIndex(sleepCycles(detail.segments), t),
    bpm: near && Math.abs(near.at - t) <= NEAR_MEAN_MS ? near.bpm : null,
  };
}

export type NightDetailState = { state: 'loading' | 'ok' | 'unavailable' | 'none'; detail: NightDetail | null };

/**
 * Runs the live read for the screen. Only the latest `load` can report back: leaving the screen (`stop`) or changing
 * night makes an earlier read's late answer disappear.
 */
export function nightReader(read: (night: TimeRange) => Promise<NightRead>, publish: (s: NightDetailState) => void) {
  let run = 0;
  return {
    load(night: TimeRange | null): void {
      const id = ++run;
      if (!night) { publish({ state: 'none', detail: null }); return; }
      publish({ state: 'loading', detail: null });
      read(night).then(
        r => { if (id === run) publish(r.status === 'ok' ? { state: 'ok', detail: r.detail } : { state: 'unavailable', detail: null }); },
        () => { if (id === run) publish({ state: 'unavailable', detail: null }); },
      );
    },
    stop(): void { run++; },
  };
}

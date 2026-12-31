/**
 * The HRV and Resting heart rate pages of Insights: the last 14 days against the person's own usual range, and one
 * sentence that says where today sits and what it did to today's capacity. Pure; time and zone come in as arguments.
 * The usual range comes from the same 60-day window as the baseline; the chart, the run of days and the sentence read the
 * last 14 days. Both signals are only ever compared with the person's own history (AGENTS.md rule 6).
 */
import { MIN_BASELINE_DAYS, computeBaseline, dailySeries, signalState, usualBand, type CapacityBreakdown } from '@parabolic/scheduler';
import type { HealthSample, Instant } from '@parabolic/shared';
import { against, type ReasonPart } from './insights';
import { points } from './insights-sleep';

/** Earlier readings needed before the usual range is shown. */
export const MIN_NIGHTS = MIN_BASELINE_DAYS;
export type SignalMetric = 'hrv_rmssd' | 'resting_hr';
/** Days drawn on the chart. */
export const SIGNAL_DAYS = 14;

export interface SignalPage {
  /** `none` when there is no reading at all and no baseline; `learning` only when the baseline is missing (under `MIN_BASELINE_DAYS` earlier days), the same condition the model uses. */
  state: 'ok' | 'learning' | 'none';
  /** The last 14 days, oldest first; `undefined` where there is no reading. The last entry is today. */
  series: (number | undefined)[];
  /** The span the readings usually fall in; null while learning. */
  range: { lo: number; hi: number } | null;
  /** The one baseline everything compares with: the value `capacityParts` used. Null while learning. */
  usual: number | null;
  /** Each reading minus `usual`, rounded to whole units; 0 for a day at exactly your usual, `undefined` for a day with no reading. */
  diffs: (number | undefined)[];
  verdict: ReasonPart[];
  /** Points today's reading adds to capacity (negative when it cost points); 0 while learning or with no reading. */
  points: number;
  /** Earlier days the baseline has so far (up to 60 days back), for "3 of 5 nights". */
  nightsSoFar: number;
  /** Days with a reading that sit over `usual` by at least one whole unit. */
  daysOver: number;
  /** Days with a reading, out of the 14. */
  readings: number;
  /** Days in a row over `usual`, ending today. */
  run: number;
  /** Days that went into the baseline. */
  baselineDays: number;
  /** The last 7 days against the baseline, from `signalState`. */
  week: 'Steady' | 'Higher' | 'Lower';
}

export const NAME: Record<SignalMetric, string> = { hrv_rmssd: 'HRV', resting_hr: 'Resting heart rate' };

export const UNIT: Record<SignalMetric, string> = { hrv_rmssd: 'ms', resting_hr: 'bpm' };

/** "the second day in a row", "the third day in a row", then "7 days in a row". */
export function dayWord(run: number): string {
  if (run === 2) return 'the second day in a row';
  if (run === 3) return 'the third day in a row';
  return `${run} days in a row`;
}

export interface CurvePath { d: string; /** The same curve closed down to `floor`, for the shade under it. */ area: string }

/**
 * A smooth line through the readings, broken at every day with no reading. It is level at each reading, so it never
 * swings past one. A lone reading has no line; the chart marks every reading with a dot.
 */
export function curvePath(series: (number | undefined)[], x: (i: number) => number, y: (v: number) => number, floor: number): CurvePath {
  let d = '', area = '';
  const n = (v: number) => v.toFixed(1);
  for (let i = 0; i < series.length; i++) {
    if (series[i] == null || series[i + 1] == null) continue;
    const from = i;
    let run = `M${n(x(i))} ${n(y(series[i]!))}`;
    for (; series[i + 1] != null; i++) {
      const mid = n((x(i) + x(i + 1)) / 2);
      run += `C${mid} ${n(y(series[i]!))} ${mid} ${n(y(series[i + 1]!))} ${n(x(i + 1))} ${n(y(series[i + 1]!))}`;
    }
    d += run;
    area += `${run}L${n(x(i))} ${n(floor)}L${n(x(from))} ${n(floor)}Z`;
  }
  return { d, area };
}

/** The size of a change in whole points; 0 for anything that rounds to nothing. */
const wholePoints = (v: number) => Math.round(v) || 0;

function tail(pts: number): ReasonPart[] {
  return pts < 0 ? [{ text: ' That took ' }, { text: points(pts), strong: true }, { text: ' off today.' }]
    : pts > 0 ? [{ text: ' That added ' }, { text: points(pts), strong: true }, { text: ' to today.' }]
      : [{ text: ' That did not change today.' }];
}

export function signalPage(a: { metric: SignalMetric; samples: HealthSample[]; now: Instant; tz: string; breakdown: CapacityBreakdown }): SignalPage {
  const { metric, samples, now, tz, breakdown } = a;
  const unit = UNIT[metric];
  const name = NAME[metric];
  const series = dailySeries(samples, metric, tz, now, SIGNAL_DAYS);
  // The usual range comes from the same 60 days as the baseline, so the chart, the words and the model agree.
  const range = usualBand(samples, metric, now, tz);
  const part = breakdown.parts.find(p => p.key === (metric === 'hrv_rmssd' ? 'hrv' : 'resting_hr'));
  const base = computeBaseline(samples, now, tz);
  // The value the capacity model compared with; the same baseline when today has no reading and the part is missing.
  const baseline = part?.facts.baseline ?? (metric === 'hrv_rmssd' ? base.hrvMs : base.restingHr) ?? null;
  const latest = series[SIGNAL_DAYS - 1];
  const baselineDays = (metric === 'hrv_rmssd' ? base.days.hrv_rmssd : base.days.resting_hr) ?? 0;
  const nightsSoFar = baselineDays;
  const readings = series.filter(v => v != null).length;
  const state: SignalPage['state'] = baseline == null ? (readings === 0 ? 'none' : 'learning') : 'ok';
  const usual = state === 'ok' ? baseline : null;
  const diffs = series.map(v => (v == null || usual == null ? undefined : Math.round(v - usual) || 0));
  let run = 0;
  let daysOver = 0;
  if (usual != null) {
    for (let i = SIGNAL_DAYS - 1; i >= 0 && (diffs[i] ?? 0) > 0; i--) run++;
    daysOver = diffs.filter(d => d != null && d > 0).length;
  }
  const pts = state === 'ok' && latest != null && part && !part.missing ? wholePoints(part.shown) : 0;
  const sig = signalState(samples, metric, now, tz);
  const week = sig.band === 'above' ? 'Higher' : sig.band === 'below' ? 'Lower' : 'Steady';

  let verdict: ReasonPart[];
  if (state === 'learning') {
    verdict = [{ text: `Still learning what's usual for you. Until then, ${name} counts as neutral. It can't raise or lower today.` }];
  } else if (latest == null) {
    const set = sig.quality === 'rejected';
    verdict = [{ text: 'Not poor, just unknown', strong: true }, { text: set
      ? '. Today’s reading looked unbelievable, so it was set aside. It counts as neutral and did not lower today.'
      : state === 'none' ? '. There is no reading yet, so it counts as neutral and did not lower today.' : '. There is no reading today, so it counts as neutral and did not lower today.' }];
  } else {
    const d = diffs[SIGNAL_DAYS - 1] ?? 0;
    if (metric === 'hrv_rmssd') {
      const word = against(latest, range)?.word ?? 'within';
      const where = word === 'above' ? 'Above' : word === 'below' ? 'Below' : 'Inside';
      // A range statement and an average clause that point opposite ways would contradict each other: say only the range.
      const clash = (word === 'above' && d < 0) || (word === 'below' && d > 0);
      verdict = [
        { text: `${where} your usual range`, strong: true },
        { text: clash ? '.' : d === 0 ? ', and at your average.' : `, and ${Math.abs(d)} ${unit} ${d > 0 ? 'above' : 'below'} your average.` },
        ...tail(pts),
      ];
    } else {
      verdict = [
        d === 0 ? { text: 'At your usual', strong: true } : { text: `${Math.abs(d)} ${unit} ${d > 0 ? 'over' : 'under'} your usual`, strong: true },
        ...(d > 0 && run >= 2 ? [{ text: `, ${dayWord(run)}` }] : []),
        { text: '.' }, ...tail(pts),
      ];
    }
  }
  return { state, series, range: state === 'ok' && range ? { lo: range.lo, hi: range.hi } : null, usual, diffs, verdict, points: pts, nightsSoFar, daysOver, readings, run, baselineDays, week };
}

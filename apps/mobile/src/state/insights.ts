/** Numbers for the Insights screen. Pure; built only from what the app recorded on that day. */
import { addDays, dayDiff, formatDuration, formatHM, minuteOfDay, startOfDay, toWall, type FixedEvent, type FocusSession, type Id, type Instant, type Recommendation, type Task, type WorkKind } from '@parabolic/shared';
import { MIN_BASELINE_DAYS, type PlanBlock } from '@parabolic/scheduler';
import { NEXT_IN_QUEUE } from './next-actions';
import { KIND_NAME } from './profile';
import { isTaskRecommendation, type TaskRecommendation } from './recommendations';

export interface DayStats {
  completed: number;
  highValue: number;
  focusMin: number;
  plannedMin: number;
  accepted: number;
  decided: number;
  /** Average of (active - planned) over the day's sessions; null with no sessions. */
  avgOverPlan: number | null;
}

export function dayStats(a: { day: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; recs: Recommendation[] }): DayStats {
  const { day, tz, tasks, sessions, recs } = a;
  const on = (t: Instant | undefined) => t != null && dayDiff(day, t, tz) === 0;
  const done = tasks.filter(t => t.status === 'done' && on(t.completedAt));
  const ss = sessions.filter(s => on(s.startedAt) && s.id !== 'seed-session');
  const decided = recs.filter(isTaskRecommendation).filter(r => (r.decision === 'approved' || r.decision === 'dismissed') && on(r.decidedAt));
  return {
    completed: done.length,
    highValue: done.filter(t => t.importance >= 70).length,
    focusMin: ss.reduce((n, s) => n + s.activeMin, 0),
    plannedMin: ss.reduce((n, s) => n + s.plannedMin, 0),
    accepted: decided.filter(r => r.decision === 'approved').length,
    decided: decided.length,
    avgOverPlan: ss.length ? Math.round(ss.reduce((n, s) => n + (s.activeMin - s.plannedMin), 0) / ss.length) : null,
  };
}

export type RangeWord = 'within' | 'above' | 'below';

/**
 * Where a reading sits against the user's own usual range (`usualBand`, the 60 days the model's baseline uses).
 * No band (fewer than the needed days) means no judgement at all: `null`. Inclusive at both ends.
 */
export function against(value: number | undefined, band: { lo: number; hi: number } | null): { word: RangeWord } | null {
  if (value == null || band == null) return null;
  return { word: value > band.hi ? 'above' : value < band.lo ? 'below' : 'within' };
}

/** This many minutes under the usual is a short night, whatever the spread of past nights allows. */
export const SHORT_NIGHT_MIN = 30;
/** True when last night was short of the person's own usual time asleep. No usual yet means no judgement. */
export const sleptShort = (min: number, usual: number | null | undefined): boolean => usual != null && usual - min >= SHORT_NIGHT_MIN;

/**
 * `against`, for time asleep. The usual range is the spread of past nights, so a night far under the usual can still sit
 * inside it, while the capacity model takes points off for it. "In your usual range" beside a loss reads as a mistake.
 */
export function sleepAgainst(value: number | undefined, band: { lo: number; hi: number } | null, usual: number | null | undefined): { word: RangeWord } | null {
  const r = against(value, band);
  return r?.word === 'within' && value != null && sleptShort(value, usual) ? { word: 'below' } : r;
}

/** The words on the Sleep row: how far short a short night was, otherwise the same words as the other signals. */
export function sleepWord(a: Parameters<typeof signalWord>[0] & { usual: number | null | undefined }): string {
  if (a.value != null && a.usual != null && a.band && sleptShort(a.value, a.usual)) return `${formatDuration(Math.round(a.usual - a.value))} under your usual`;
  return signalWord(a);
}

/**
 * The words on a main Insights row for HRV, resting heart rate and sleep. They come from `against`, the same
 * function the signal pages use, so a row and its page can never disagree about where today sits.
 */
export function signalWord(a: { value: number | undefined; band: { lo: number; hi: number } | null; days: number | undefined; adapt: boolean; fine: string }): string {
  if (a.value == null) return a.adapt ? 'No reading yet' : 'Health signals are off';
  const r = against(a.value, a.band);
  return r ? (r.word === 'within' ? a.fine : r.word === 'above' ? 'Above your usual' : 'Below your usual') : `Learning your range, ${a.days ?? 0} of ${MIN_BASELINE_DAYS} days`;
}

/** Sleep that fills the Rest ring. A target, not a verdict: the ring only shows how much of it you got. */
export const SLEEP_RING_MIN = 8 * 60;

export interface RingData {
  key: 'readiness' | 'focus' | 'rest';
  label: string;
  /** Centre text; an en dash while the value is unknown. */
  value: string;
  /** 0..1 arc, or null when unknown (drawn as a dashed empty ring). Unknown is never drawn as low. */
  fraction: number | null;
  caption: string;
}

export interface RingsInput {
  capacity: { value: number; label: string; recovery: number | null };
  sleepMin: number | undefined;
  sleepAgainst: RangeWord | null;
  /** Nights of sleep the baseline has so far, and how many it needs. */
  nights: number;
  needed: number;
  focusMin: number;
  plannedMin: number;
  /** Health signals are used at all (Settings). */
  adapt: boolean;
  /** Readiness and rest are recorded for today only. */
  isToday: boolean;
}

const RANGE_WORD: Record<RangeWord, string> = { within: 'In your range', above: 'Above your usual', below: 'Below your usual' };

/** The three rings on Insights: Readiness, Focus, Rest. Pure. */
export function insightRings(a: RingsInput): RingData[] {
  const known = a.isToday && a.adapt && a.capacity.recovery != null;
  const readiness: RingData = known
    ? { key: 'readiness', label: 'Readiness', value: String(Math.round(a.capacity.value)), fraction: a.capacity.value / 100, caption: a.capacity.label }
    : { key: 'readiness', label: 'Readiness', value: '–', fraction: null, caption: unknownCaption(a) };
  const focus: RingData = {
    key: 'focus', label: 'Focus', value: formatDuration(a.focusMin),
    fraction: a.plannedMin > 0 ? Math.min(1, a.focusMin / a.plannedMin) : 0,
    caption: a.plannedMin > 0 ? `of ${formatDuration(a.plannedMin)} planned` : 'Nothing planned',
  };
  const rest: RingData = a.isToday && a.adapt && a.sleepMin != null
    ? { key: 'rest', label: 'Rest', value: formatDuration(Math.round(a.sleepMin)), fraction: Math.min(1, a.sleepMin / SLEEP_RING_MIN), caption: a.sleepAgainst ? RANGE_WORD[a.sleepAgainst] : 'Learning your range' }
    : { key: 'rest', label: 'Rest', value: '–', fraction: null, caption: !a.isToday ? 'Today only' : !a.adapt ? 'Health signals off' : 'No sleep data yet' };
  return [readiness, focus, rest];
}

function unknownCaption(a: RingsInput): string {
  if (!a.isToday) return 'Today only';
  if (!a.adapt) return 'Health signals off';
  if (a.nights < a.needed) return `Learning, ${a.nights} of ${a.needed} nights`;
  return 'No sleep data yet';
}

export interface ReasonPart { text: string; strong?: boolean }

/**
 * One plain sentence under the rings saying why readiness is what it is, from the user's own baseline.
 * Unknown is said as unknown, never as poor.
 */
export function readinessReason(a: {
  value: number; known: boolean; adapt: boolean; isToday: boolean; nights: number; needed: number;
  sleep: RangeWord | null; hrv: RangeWord | null; rhr: RangeWord | null;
}): ReasonPart[] {
  if (!a.isToday) return [{ text: 'Readiness and rest are recorded for today only.' }];
  if (!a.adapt) return [{ text: 'Health signals are off. Plans use your calendar and how you say you feel.' }];
  if (!a.known) {
    return a.nights < a.needed
      ? [{ text: 'Readiness is ' }, { text: 'not poor, just unknown', strong: true }, { text: `. It needs about ${a.needed} nights to learn your range. Plans use your calendar until then.` }]
      : [{ text: 'There is no sleep reading for today yet, so readiness stays unknown. Plans use your calendar until it arrives.' }];
  }
  const level = a.value >= 70 ? 'high' : a.value >= 45 ? 'moderate' : 'low';
  const facts: string[] = [];
  if (a.sleep) facts.push(a.sleep === 'within' ? 'you slept in your usual range' : a.sleep === 'below' ? 'you slept less than usual' : 'you slept more than usual');
  const heart = a.rhr === 'above' ? 'your resting heart rate is above your usual' : a.hrv === 'below' ? 'your HRV is below your usual' : a.rhr || a.hrv ? 'your heart rate is steady' : null;
  if (heart) facts.push(heart);
  const because = facts.length ? ` because ${facts.join(' and ')}` : '';
  return [{ text: 'Readiness is ' }, { text: level, strong: true }, { text: `${because}.` }];
}

/**
 * The span a person's readings usually fall in: the 10th to 90th percentile of the days before the latest.
 * `null` until there are `needed` earlier readings, so a short history never claims a range.
 */
export function usualRange(series: (number | undefined)[], needed: number): { lo: number; hi: number } | null {
  const prior = series.slice(0, -1).filter((v): v is number => v != null).sort((a, b) => a - b);
  if (prior.length < needed) return null;
  const at = (q: number) => {
    const i = (prior.length - 1) * q;
    const f = Math.floor(i);
    return prior[f]! + (prior[Math.min(f + 1, prior.length - 1)]! - prior[f]!) * (i - f);
  };
  return { lo: at(0.1), hi: at(0.9) };
}

export interface DoneItem { id: string; title: string; at: Instant; /** Focused minutes logged for it that day, if any. */ minutes: number | null }

/** Tasks completed on `day`, earliest first, with the focus time logged for each. */
export function doneOn(a: { day: Instant; tz: string; tasks: Task[]; sessions: FocusSession[] }): DoneItem[] {
  const on = (t: Instant | undefined) => t != null && dayDiff(a.day, t, a.tz) === 0;
  return a.tasks
    .filter(t => t.status === 'done' && on(t.completedAt))
    .map(t => {
      const logged = a.sessions.filter(s => s.taskId === t.id && s.id !== 'seed-session' && on(s.startedAt));
      return { id: t.id, title: t.title, at: t.completedAt!, minutes: logged.length ? logged.reduce((n, s) => n + s.activeMin, 0) : null };
    })
    .sort((x, y) => x.at - y.at);
}

export interface SuggestionItem { id: string; title: string; reason: string; accepted: boolean }

function suggestionTitle(r: TaskRecommendation, tasks: Task[], tz: string): string {
  const name = tasks.find(t => t.id === r.taskId)?.title ?? 'A task';
  return r.kind === 'start_now' ? `Start ${name}`
    : r.kind === 'defer_to_tomorrow' ? `Move ${name} to tomorrow`
    : r.proposedStart != null ? `Move ${name} to ${formatHM(r.proposedStart, tz)}` : `Move ${name}`;
}

const decidedOn = (a: { day: Instant; tz: string; recs: Recommendation[] }) =>
  a.recs
    .filter(isTaskRecommendation)
    .filter(r => (r.decision === 'approved' || r.decision === 'dismissed') && r.decidedAt != null && dayDiff(a.day, r.decidedAt, a.tz) === 0)
    .sort((x, y) => x.decidedAt! - y.decidedAt!);

/** Suggestions the person decided on `day`, in the order they decided. Declining is listed like accepting, never counted against them. */
export function suggestionsOn(a: { day: Instant; tz: string; tasks: Task[]; recs: Recommendation[] }): SuggestionItem[] {
  return decidedOn(a).map(r => ({ id: r.id, title: suggestionTitle(r, a.tasks, a.tz), reason: r.reason, accepted: r.decision === 'approved' }));
}

/* ---------- The shape of a day (PAR-114) ---------- */

export type DayBlockKind = 'done' | 'planned' | 'meeting';
export interface DayBlock { kind: DayBlockKind; start: Instant; end: Instant; title: string; /** Planned work only: why it is where it is. */ reason?: string }

/** Wall-clock minutes from the start of `day`'s calendar day, so 10:00 is 600 even on a 25-hour day. Outside the day it runs past 0 or 1440. */
export function wallMinute(t: Instant, day: Instant, tz: string): number {
  return dayDiff(day, t, tz) * 24 * 60 + minuteOfDay(t, tz);
}

/** A block's place on an axis of wall minutes, as 0..1 fractions clipped to the plot; `null` when it lies wholly outside. */
export function stripSpan(start: Instant, end: Instant, day: Instant, tz: string, axis: readonly [number, number]): { x0: number; x1: number } | null {
  const [lo, hi] = axis;
  const a = wallMinute(start, day, tz);
  const b = Math.max(a, wallMinute(end, day, tz));
  if (b < lo || a > hi || (b === lo && a < lo) || (a === hi && b > hi)) return null;
  const f = (m: number) => Math.max(0, Math.min(1, (m - lo) / (hi - lo)));
  return { x0: f(a), x1: f(b) };
}

/**
 * Everything on one day, in time order: finished work (from its focus sessions, or a point where a task was marked done),
 * meetings, and work still planned. A planned block carries `reasonOf(taskId)`, or the Activity screen's own fallback.
 */
export function dayBlocks(a: {
  day: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; events: FixedEvent[]; plan: PlanBlock[];
  /** Planned blocks that ended by now are not planned any more. */
  now?: Instant;
  reasonOf?: (taskId: Id) => string | undefined;
}): DayBlock[] {
  const { day, tz } = a;
  const from = startOfDay(day, tz);
  const to = addDays(day, 1, tz);
  const within = (s: Instant, e: Instant) => s < to && Math.max(e, s + 1) > from;
  const on = (t: Instant | undefined) => t != null && dayDiff(day, t, tz) === 0;
  const out: DayBlock[] = [];

  for (const t of a.tasks) {
    if (t.status !== 'done' || !on(t.completedAt)) continue;
    const ss = a.sessions.filter(s => s.taskId === t.id && s.id !== 'seed-session' && on(s.startedAt));
    if (ss.length) for (const s of ss) out.push({ kind: 'done', start: s.startedAt, end: s.endedAt, title: t.title });
    else out.push({ kind: 'done', start: t.completedAt!, end: t.completedAt!, title: t.title });
  }
  for (const e of a.events) {
    if (!e.allDay && within(e.start, e.end)) out.push({ kind: 'meeting', start: e.start, end: e.end, title: e.title });
  }
  const byId = new Map(a.tasks.map(t => [t.id, t]));
  for (const b of a.plan) {
    if (b.type !== 'task' || !b.taskId || !within(b.start, b.end)) continue;
    const t = byId.get(b.taskId);
    if (t?.status === 'done' || (a.now != null && b.end <= a.now)) continue;
    out.push({ kind: 'planned', start: b.start, end: b.end, title: t?.title ?? b.title, reason: a.reasonOf?.(b.taskId) ?? NEXT_IN_QUEUE });
  }
  return out.sort((x, y) => x.start - y.start || x.end - y.end);
}

/** A move can be put back while the task is still at the approved time. */
export function undoMove(rec: Recommendation, tasks: Task[]): { ok: true; back: Instant | null } | { ok: false } {
  if (rec.decision !== 'approved' || rec.kind === 'start_now' || rec.kind === 'calibrate' || rec.proposedStart == null) return { ok: false };
  const task = tasks.find(t => t.id === rec.taskId);
  if (!task || task.status === 'done' || task.scheduledAt !== rec.proposedStart) return { ok: false };
  return { ok: true, back: rec.previousStart ?? null };
}

export function putBackToast(title: string, back: Instant | null, tz: string): string {
  return back == null ? `Put ${title} back, unscheduled.` : `Put ${title} back at ${formatHM(back, tz)}.`;
}

export interface MovedItem {
  id: Id; title: string;
  /** Where it was: the time it kept before the move, or the time kept when declined. `null` when it had none. */
  from: Instant | null;
  /** Where it went. `null` for a declined suggestion, which stays where it was. */
  to: Instant | null;
  accepted: boolean; reason: string; toOtherDay: boolean; undoable: boolean;
}

/** The suggestions decided on `day`, each with where its task was and where it went. Reasons are the recommendation's own. */
export function movedItems(a: { day: Instant; tz: string; tasks: Task[]; recs: Recommendation[] }): MovedItem[] {
  return decidedOn(a).map(r => {
    const accepted = r.decision === 'approved';
    const from = r.previousStart ?? (accepted ? null : a.tasks.find(t => t.id === r.taskId)?.scheduledAt ?? null);
    const to = accepted ? r.proposedStart ?? null : null;
    return {
      id: r.id, title: suggestionTitle(r, a.tasks, a.tz), from, to, accepted, reason: r.reason,
      undoable: undoMove(r, a.tasks).ok,
      toOtherDay: accepted && (r.kind === 'defer_to_tomorrow' || (to != null && dayDiff(a.day, to, a.tz) !== 0)),
    };
  });
}

const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** The right-hand text of a moved row: "11:00 to 13:00", "10:00 to Friday", "You kept 12:30". */
export function moveText(m: MovedItem, day: Instant, tz: string): string {
  if (!m.accepted) return m.from != null ? `You kept ${formatHM(m.from, tz)}` : 'You kept it as it was';
  const was = m.from != null ? `${formatHM(m.from, tz)} to ` : '';
  if (m.toOtherDay) return m.to != null ? `${was || 'To '}${WEEKDAY_LONG[toWall(m.to, tz).weekday] ?? ''}` : `${was || 'To '}another day`;
  if (m.to == null) return m.from != null ? `From ${formatHM(m.from, tz)}` : 'Started';
  return m.from != null ? `${was}${formatHM(m.to, tz)}` : `At ${formatHM(m.to, tz)}`;
}

/**
 * One sentence under "Tasks done". It states only what the day's records and the planned list show: `left` is the
 * number of planned blocks the page lists, and `meetingAhead` is true only while a meeting is still to come.
 */
export function tasksVerdict(a: {
  completed: number; highValue: number; left: number; when: 'today' | 'past' | 'future'; meetingAhead: boolean; firstPlanned: Instant | null; tz: string;
}): ReasonPart[] {
  const { completed, left } = a;
  if (a.when === 'past') return [{ text: completed === 0 ? 'Nothing was finished that day.' : highValueLine(a) , strong: completed > 0 }];
  if (completed === 0 && left === 0) return [{ text: a.when === 'today' ? 'Nothing is done or planned yet today.' : 'Nothing is planned for that day.' }];
  const out: ReasonPart[] = [];
  if (a.when === 'today') out.push({ text: completed === 0 ? 'Nothing finished yet.' : highValueLine(a), strong: true });
  if (left === 0) return [...out, { text: ' Nothing else is planned.' }];
  const subject = completed === 0 ? `${left} ${left === 1 ? 'is' : 'are'}` : left === 1 ? 'The other one is' : `The other ${left} are`;
  const how = a.meetingAhead ? 'planned around your meetings' : 'planned';
  const starting = a.firstPlanned != null ? `, starting at ${formatHM(a.firstPlanned, a.tz)}` : '';
  const text = `${subject} ${how}${starting}.`;
  return [...out, { text: out.length ? ` ${text}` : text }];
}

function highValueLine(a: { completed: number; highValue: number }): string {
  if (a.highValue === 0) return a.completed === 1 ? 'It was not high-value.' : 'None were high-value.';
  return a.completed === 1 ? 'It was high-value.' : `${a.highValue} ${a.highValue === 1 ? 'was' : 'were'} high-value.`;
}

/** The sentence under "Suggestions you took". */
export function suggestionsVerdict(): ReasonPart[] {
  return [{ text: 'Every change waited for you. ' }, { text: 'Saying no is fine', strong: true }, { text: '; it never counts against you.' }];
}

/** The app a health reading came from, by its Android package or source id; unknown ones show as given. */
const SOURCE_APPS: Record<string, string> = {
  'com.ouraring.oura': 'Oura', 'com.google.android.apps.fitness': 'Google Fit', 'com.fitbit.FitbitMobile': 'Fitbit',
  'com.sec.android.app.shealth': 'Samsung Health', 'com.samsung.android.app.health': 'Samsung Health', 'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.whoop.android': 'WHOOP', 'com.google.android.apps.healthdata': 'Health Connect', 'com.withings.wiscale2': 'Withings', 'com.polar.polarflow': 'Polar Flow',
  'com.xiaomi.wearable': 'Mi Fitness', 'com.huami.watch.hmwatchmanager': 'Zepp', 'manual': 'Entered by you', 'demo': 'Demo data',
};
export function sourceName(source: string): string {
  const id = source.replace(/^[^:]*:/, '');
  return SOURCE_APPS[id] ?? SOURCE_APPS[source] ?? id;
}

/** A kind needs this many sessions before its average is shown; fewer say "too few to say". */
export const KIND_MIN_SESSIONS = 3;

/**
 * The sessions the Estimates page counts: planned focus sessions of the last `days` days, in the order they began, each with
 * its task's kind. Sessions whose task is gone are left out, so the headline, the count and the lanes all agree.
 */
export function countedSessions(a: { now: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; days: number }): { session: FocusSession; kind: WorkKind }[] {
  const from = addDays(startOfDay(a.now, a.tz), -(a.days - 1), a.tz);
  return a.sessions
    .filter(s => s.id !== 'seed-session' && s.plannedMin > 0 && s.startedAt >= from && s.startedAt <= a.now)
    .sort((x, y) => x.startedAt - y.startedAt)
    .flatMap(session => {
      const kind = a.tasks.find(t => t.id === session.taskId)?.kind;
      return kind ? [{ session, kind }] : [];
    });
}

/** Planned against actual focus time over the last `days` days: the average overrun and how many sessions it rests on (`countedSessions`). */
export function estimateOver(a: { now: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; days: number }): { avgOverPlan: number | null; sessions: number } {
  const ss = countedSessions(a);
  if (!ss.length) return { avgOverPlan: null, sessions: 0 };
  return { avgOverPlan: Math.round(ss.reduce((n, x) => n + (x.session.activeMin - x.session.plannedMin), 0) / ss.length), sessions: ss.length };
}

export interface TimeToStart {
  /** Sessions that began against a start time the person set or approved. */
  sessions: number;
  /** Median minutes from that time to the session's start; negative is early. Null under `KIND_MIN_SESSIONS`. */
  medianMin: number | null;
  /** How many began within five minutes either side. */
  onTime: number;
}

/**
 * How long planned work waits before it starts, over the last `days` days. Only start times the person set or approved
 * count (`FocusSession.plannedStart`), never ones the planner chose without them. The median, so one late start does
 * not swamp the rest.
 */
export function timeToStart(a: { now: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; days: number }): TimeToStart {
  // The same sessions the Estimates page counts, so a task that is gone is left out here too.
  const delays = countedSessions(a)
    .map(c => c.session)
    .filter(s => s.plannedStart != null)
    .map(s => Math.round((s.startedAt - s.plannedStart!) / 60_000)) // filtered to sessions with a planned start
    .sort((x, y) => x - y);
  const n = delays.length;
  const mid = Math.floor(n / 2);
  const median = n % 2 ? delays[mid]! : Math.round((delays[mid - 1]! + delays[mid]!) / 2);
  return { sessions: n, medianMin: n >= KIND_MIN_SESSIONS ? median : null, onTime: delays.filter(d => Math.abs(d) <= 5).length };
}

/* ---------- Estimates (PAR-115) ---------- */

/** Minutes with an explicit sign, using a true minus: "+12", "0", "−3". */
export function signedMin(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0';
}

export interface SessionLane {
  kind: WorkKind;
  /** Actual minus planned for each session, in the order the sessions began. */
  overs: number[];
  /** Average overrun, or null under `KIND_MIN_SESSIONS` sessions. */
  avg: number | null;
}

/**
 * Every focus session of the last `days` days against its plan, one lane per kind of work. Lanes with an average come
 * first, largest overrun first; lanes with too few sessions follow. Sessions for a task that is gone are left out.
 */
export function sessionLanes(a: { now: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; days: number }): SessionLane[] {
  const kinds = new Map<WorkKind, number[]>();
  for (const { session: x, kind } of countedSessions(a)) kinds.set(kind, [...(kinds.get(kind) ?? []), x.activeMin - x.plannedMin]);
  const lanes = [...kinds].map(([kind, overs]): SessionLane => ({
    kind, overs, avg: overs.length >= KIND_MIN_SESSIONS ? Math.round(overs.reduce((n, x) => n + x, 0) / overs.length) : null,
  }));
  return lanes.sort((x, y) => (x.avg == null ? 1 : 0) - (y.avg == null ? 1 : 0) || (y.avg ?? 0) - (x.avg ?? 0) || y.overs.length - x.overs.length);
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The big number and the one sentence under it. `name` gives a kind its words. */
export function estimatesVerdict(a: { avg: number | null; lanes: SessionLane[]; name?: (k: WorkKind) => string }): { value: string; reason: ReasonPart[] } {
  const { avg, lanes } = a;
  const name = a.name ?? (k => KIND_NAME[k]);
  if (avg == null) return { value: '–', reason: [{ text: 'No focus sessions yet, so there is nothing to compare.' }] };
  if (avg === 0) return { value: '0 min', reason: [{ text: 'Tasks took about as long as planned.' }] };
  const value = `${signedMin(avg)} min`;
  const plain: ReasonPart[] = [{ text: 'Tasks ran ' }, { text: `${Math.abs(avg)} ${Math.abs(avg) === 1 ? 'minute' : 'minutes'} ${avg > 0 ? 'longer' : 'shorter'}`, strong: true }, { text: ' than planned on average.' }];
  // "Most of that" is said only for an overrun, and only when one kind with enough sessions holds over half of all the overrun.
  const sum = (l: SessionLane) => l.overs.reduce((n, x) => n + x, 0);
  const total = lanes.reduce((n, l) => n + sum(l), 0);
  const known = lanes.filter(l => l.avg != null);
  const lead = avg > 0 ? known.reduce<SessionLane | null>((b, l) => (l.avg! > 0 && (b == null || l.avg! > b.avg!) ? l : b), null) : null;
  if (lanes.length < 2 || !lead || sum(lead) * 2 <= total) return { value, reason: plain };
  const onPlan = known.filter(l => l.avg === 0).map(l => name(l.kind));
  const tail = onPlan.length === 0 ? '.'
    : `. ${onPlan.length === 1 ? onPlan[0] : `${onPlan.slice(0, -1).join(', ')} and ${onPlan[onPlan.length - 1]}`} ${onPlan.length === 1 ? 'lands' : 'land'} on plan.`;
  return {
    value,
    reason: [{ text: 'Most of that is ' }, { text: `${lower(name(lead.kind))}, which runs ${lead.avg} min over`, strong: true }, { text: tail }],
  };
}

export interface TodayEffect { taskId: Id; title: string; kind: WorkKind; plannedMin: number; likelyMin: number }

/**
 * What the person's own overruns mean for the next planned task: its planned length plus its kind's average. A kind
 * under `KIND_MIN_SESSIONS` adds nothing. Prefers the earliest task whose kind has an average. `null` with no such task.
 */
export function todayEffect(a: { lanes: SessionLane[]; plan: PlanBlock[]; tasks: Task[] }): TodayEffect | null {
  // A task split over several blocks counts once, with the total of its blocks, at its earliest block.
  const totals = new Map<Id, number>();
  for (const b of [...a.plan].sort((x, y) => x.start - y.start)) {
    if (b.type === 'task' && b.taskId) totals.set(b.taskId, (totals.get(b.taskId) ?? 0) + Math.round((b.end - b.start) / MINUTE_MS));
  }
  const effects = [...totals].flatMap(([taskId, plannedMin]): TodayEffect[] => {
    const t = a.tasks.find(x => x.id === taskId);
    if (!t || t.status === 'done') return [];
    const avg = a.lanes.find(l => l.kind === t.kind)?.avg ?? null;
    return [{ taskId: t.id, title: t.title, kind: t.kind, plannedMin, likelyMin: avg != null ? Math.max(0, plannedMin + avg) : plannedMin }];
  });
  return effects.find(e => e.likelyMin !== e.plannedMin) ?? effects[0] ?? null;
}

const MINUTE_MS = 60_000;

/** The detail and value for the "Starting planned work" row; `null` when no session began at a time the person set. */
export function startText(t: TimeToStart): { detail: string; value: string } | null {
  if (t.sessions === 0) return null;
  if (t.medianMin == null) return { detail: `${t.sessions} session${t.sessions === 1 ? '' : 's'} began at a time you set`, value: 'Too few to say' };
  const m = t.medianMin;
  return { detail: `${t.onTime} of ${t.sessions} within five minutes`, value: Math.abs(m) <= 5 ? 'On time' : `${Math.abs(m)} min ${m > 0 ? 'late' : 'early'}` };
}

/**
 * A vertical offset for each dot so dots that would touch stay visible. Dots keep their order, take the first of a fixed
 * set of offsets that leaves them `gap` apart from every earlier dot, and so land the same way every time.
 */
export function stackOffsets(xs: number[], gap: number): number[] {
  const steps = [0, -gap, gap, -gap * 1.7, gap * 1.7];
  const out: number[] = [];
  xs.forEach(x => {
    const free = steps.find(dy => out.every((o, j) => Math.hypot(x - xs[j]!, dy - o) >= gap)); // j < i, so xs[j] exists
    out.push(free ?? steps[steps.length - 1]!);
  });
  return out;
}

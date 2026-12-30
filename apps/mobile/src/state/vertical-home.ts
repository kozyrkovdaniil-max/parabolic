/** Rules for the two pages above and below Home: what is due and waiting, and the rest of today. Pure; built only from what the app recorded. */
import { MINUTE, MONTH_NAMES, WEEKDAY_SHORT, dayDiff, formatDuration, formatHM, toWall, type Instant, type Task } from '@parabolic/shared';
import type { DayItem } from './timeline';

export type AgendaRow =
  | { kind: 'now'; at: Instant }
  | { kind: 'item'; item: DayItem; note: string }
  | { kind: 'gap'; minutes: number; at: Instant }
  | { kind: 'rain'; start: Instant; end: Instant; raining: boolean };

const TONE_WORD: Record<DayItem['tone'], string> = { high: 'deep work', medium: 'focus work', low: 'light task', physical: 'movement', done: 'done' };

/** The end of an agenda line, after the time: its length and what kind of time it is ("20 min, fixed"). */
export function itemNote(item: DayItem): string {
  const len = formatDuration(Math.round((item.end - item.start) / MINUTE));
  return `${len}, ${item.fixed ? 'fixed' : TONE_WORD[item.tone]}`;
}

/**
 * The rest of today as one list: now, what is still to come in order, the free time between items (when it is long
 * enough to matter) and the rain, if any, at the hour it starts. Items that are over are left out.
 */
export function todayAgenda(a: { now: Instant; items: DayItem[]; rain: { start: Instant; end: Instant; raining: boolean } | null; minGapMin?: number }): AgendaRow[] {
  const minGap = (a.minGapMin ?? 30) * MINUTE;
  const upcoming = a.items.filter(i => i.tone !== 'done' && !i.past && i.end > a.now).sort((x, y) => x.start - y.start);
  const rows: AgendaRow[] = [{ kind: 'now', at: a.now }];
  let cursor = a.now;
  let rainDone = a.rain == null;
  const pushRain = (before: Instant) => {
    if (!rainDone && a.rain && a.rain.start <= before) { rows.push({ kind: 'rain', ...a.rain }); rainDone = true; }
  };
  for (const item of upcoming) {
    pushRain(item.start);
    if (item.start - cursor >= minGap) rows.push({ kind: 'gap', minutes: Math.round((item.start - cursor) / MINUTE), at: cursor });
    rows.push({ kind: 'item', item, note: itemNote(item) });
    cursor = Math.max(cursor, item.end);
  }
  if (!rainDone && a.rain) rows.push({ kind: 'rain', ...a.rain });
  return rows;
}

export type DueGroup = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later';
export interface DueRow { id: string; title: string; deadline: Instant; group: DueGroup; when: string; note: string }
export interface WaitRow { id: string; taskId: string; title: string; on: string }
/** Short day words for the page above Home: a clock time today, "Tomorrow", a weekday this week, otherwise a date. */
function dayWord(t: Instant, now: Instant, tz: string): string {
  const d = dayDiff(now, t, tz);
  const w = toWall(t, tz);
  if (d === 0) return formatHM(t, tz);
  if (d === 1) return 'Tomorrow';
  if (d > 1 && d < 7) return WEEKDAY_SHORT[w.weekday]!;
  return `${w.day} ${MONTH_NAMES[w.month - 1]!.slice(0, 3)}`;
}

/** "at 14:00" today, "tomorrow 10:00", "Fri 10:00", "30 Oct 10:00". */
function startWord(t: Instant, now: Instant, tz: string): string {
  const d = dayDiff(now, t, tz);
  if (d === 0) return `at ${formatHM(t, tz)}`;
  return `${d === 1 ? 'tomorrow' : dayWord(t, now, tz)} ${formatHM(t, tz)}`;
}

/**
 * Swipe down from Home: what is due and what is waiting on something else. Deadlines are open tasks, soonest first.
 * Waiting is a task whose prerequisite is unfinished.
 */
export function dueAndWaiting(a: { now: Instant; tz: string; tasks: Task[] }): { due: DueRow[]; waiting: WaitRow[] } {
  const { now, tz } = a;
  const open = (t: Task) => t.status === 'todo' || t.status === 'in_progress';
  const byId = new Map(a.tasks.map(t => [t.id, t]));
  const due = a.tasks
    .filter((t): t is Task & { deadline: Instant } => open(t) && t.deadline != null)
    .sort((x, y) => x.deadline - y.deadline)
    .map(t => {
      const d = dayDiff(now, t.deadline, tz);
      const group: DueGroup = t.deadline < now ? 'overdue' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 7 ? 'week' : 'later';
      const at = t.scheduledAt;
      const starts = at != null && at > now ? `, starts ${startWord(at, now, tz)}` : '';
      return { id: t.id, title: t.title, deadline: t.deadline, group, when: group === 'overdue' ? 'Overdue' : dayWord(t.deadline, now, tz), note: `${formatDuration(t.estimateMin)} of work${starts}` };
    });
  const blocked = a.tasks.flatMap(t => {
    if (!open(t)) return [];
    const blocker = t.dependsOn.map(id => byId.get(id)).find(b => b != null && open(b));
    return blocker ? [{ id: `b:${t.id}`, taskId: t.id, title: t.title, on: `Waits on ${blocker.title}` }] : [];
  });
  return { due, waiting: blocked };
}

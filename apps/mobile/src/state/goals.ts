/**
 * What the goal screens show (PAR-138), worked out from goals and their tasks. Pure.
 */
import {
  MONTH_NAMES, WEEKDAY_SHORT, addDays, atMinuteOfDay, dayDiff, startOfDay, toWall,
  type Id, type Instant, type Milestone, type Task,
} from '@parabolic/shared';

export type GoalState = 'no_tasks' | 'in_progress' | 'to_confirm' | 'achieved' | 'dropped';

export interface GoalSummary {
  milestone: Milestone;
  state: GoalState;
  total: number;
  done: number;
  /** One line under the title. */
  line: string;
  /** The goal is waiting on the person: every task is done, and only they can say it is met. */
  needsYou: boolean;
  dueInDays?: number;
}

/** "Tue 24 Nov", in the person's zone. */
export function dayLabel(t: Instant, tz: string): string {
  const w = toWall(t, tz);
  return `${WEEKDAY_SHORT[w.weekday] ?? ''} ${w.day} ${(MONTH_NAMES[w.month - 1] ?? '').slice(0, 3)}`.trim();
}

export function goalSummary(m: Milestone, tasks: Task[], now: Instant, tz: string): GoalSummary {
  const mine = tasks.filter(t => t.milestoneId === m.id);
  const done = mine.filter(t => t.status === 'done').length;
  const state: GoalState = m.status === 'achieved' ? 'achieved' : m.status === 'dropped' ? 'dropped'
    : mine.length > 0 && done === mine.length ? 'to_confirm'
    : mine.length > 0 ? 'in_progress' : 'no_tasks';
  const n = mine.length;
  const line = {
    achieved: m.achievedAt !== undefined ? `Met on ${dayLabel(m.achievedAt, tz)}` : 'Met',
    dropped: 'Dropped',
    to_confirm: n === 1 ? 'Its task is done. Is the goal met?' : `All ${n} tasks are done. Is the goal met?`,
    in_progress: `${done} of ${n} ${n === 1 ? 'task' : 'tasks'} done`,
    no_tasks: 'No tasks yet',
  }[state];
  return {
    milestone: m, state, total: n, done, line, needsYou: state === 'to_confirm',
    ...(m.deadline !== undefined && m.status === 'open' ? { dueInDays: dayDiff(now, m.deadline, tz) } : {}),
  };
}

/** An objective's goals: the ones that need the person first, then open ones by due date, then finished ones. */
export function goalsFor(projectId: Id, s: { milestones: Milestone[]; tasks: Task[] }, now: Instant, tz: string): GoalSummary[] {
  const rank = (g: GoalSummary) => (g.needsYou ? 0 : g.milestone.status === 'open' ? 1 : 2);
  return s.milestones
    .filter(m => m.projectId === projectId && m.status !== 'dropped')
    .map(m => goalSummary(m, s.tasks, now, tz))
    .sort((a, b) => rank(a) - rank(b) || (a.milestone.deadline ?? Infinity) - (b.milestone.deadline ?? Infinity) || a.milestone.createdAt - b.milestone.createdAt);
}

/** The goals a task of this objective can count toward: the open ones, plus the one it already has. */
export function goalOptions(projectId: Id, milestones: Milestone[], currentId?: Id): Milestone[] {
  return milestones.filter(m => m.projectId === projectId && (m.status === 'open' || m.id === currentId));
}

/** What the person can change about an open goal. Its objective stays. */
export interface GoalEdit { title: string; doneWhen: string; deadline: Instant | null; importance: number }

/** An objective's dropped goals, newest first. */
export function droppedGoals(projectId: Id, milestones: Milestone[]): Milestone[] {
  return milestones.filter(m => m.projectId === projectId && m.status === 'dropped').sort((a, b) => b.createdAt - a.createdAt);
}

/** Goals waiting on the person, as rows for Home's activity list. */
export function goalsNeedingYou(s: { milestones: Milestone[]; tasks: Task[] }, now: Instant, tz: string): { id: Id; title: string; detail: string }[] {
  return s.milestones
    .filter(m => m.status === 'open')
    .map(m => goalSummary(m, s.tasks, now, tz))
    .filter(g => g.needsYou)
    .map(g => ({ id: g.milestone.id, title: g.milestone.title, detail: g.line }));
}

/* ---------- The new-goal form ---------- */

export type ImportanceKey = 'some' | 'a_lot' | 'most';
export const IMPORTANCE: Record<ImportanceKey, number> = { some: 40, a_lot: 65, most: 90 };
export const IMPORTANCE_OPTIONS: { value: ImportanceKey; label: string }[] = [
  { value: 'some', label: 'Some' }, { value: 'a_lot', label: 'A lot' }, { value: 'most', label: 'Most of all' },
];
/** The word nearest a stored number, so one that is no preset (60 from Capture) still shows a choice. */
export const importanceKey = (n: number): ImportanceKey => (n < 53 ? 'some' : n < 78 ? 'a_lot' : 'most');
/** What a new task gets when the person says nothing about how much it matters. */
export const DEFAULT_IMPORTANCE = IMPORTANCE.a_lot;
/** The value a tap on an option writes. Tapping the option already shown keeps the stored number, so 60 stays 60. */
export const pickImportance = (current: number, key: ImportanceKey): number => (importanceKey(current) === key ? current : IMPORTANCE[key]);
export const GOAL_TITLE_MAX = 80;
export const GOAL_DONE_WHEN_MAX = 160;
/** Deadlines land at 18:00 of the chosen day, as in Capture and task editing. */
const DEADLINE_MIN = 18 * 60;

export function goalDeadlines(now: Instant, tz: string): { key: string; label: string; at?: Instant }[] {
  const day = (n: number) => atMinuteOfDay(addDays(startOfDay(now, tz), n, tz), DEADLINE_MIN, tz);
  return [
    { key: 'none', label: 'None' }, { key: 'week', label: 'In a week', at: day(7) },
    { key: 'two_weeks', label: 'In two weeks', at: day(14) }, { key: 'month', label: 'In a month', at: day(30) },
  ];
}

/** Why the goal cannot be saved yet, or null. */
export function goalProblem(g: { title: string; doneWhen: string; projectId: string }): string | null {
  if (!g.title.trim()) return 'Give the goal a name.';
  if (!g.doneWhen.trim()) return 'Say how you’ll know it’s done.';
  if (!g.projectId) return 'Pick an objective.';
  return null;
}

import { describe, expect, it } from 'vitest';
import { HOUR, formatHM, fromWall, type Milestone, type Task } from '@parabolic/shared';
import { buildActivity } from '../src/state/activity';
import {
  DEFAULT_IMPORTANCE, dayLabel, droppedGoals, goalDeadlines, goalProblem, goalOptions, goalSummary, goalsFor, goalsNeedingYou, importanceKey, pickImportance,
} from '../src/state/goals';

const TZ = 'Europe/Rome';
const NOW = fromWall(2026, 11, 10, 9, 0, TZ);
const DAY = 24 * HOUR;

const goal = (over: Partial<Milestone> = {}): Milestone => ({
  id: 'g1', projectId: 'p', title: 'Publish the launch post', doneWhen: 'The post is live', importance: 65, status: 'open', createdAt: NOW - DAY, ...over,
});
const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, title: `Task ${id}`, projectId: 'p', importance: 50, urgency: 50, estimateMin: 30, baseEstimateMin: 30, demand: 'medium', kind: 'deep',
  dependsOn: [], status: 'todo', steps: [], skipCount: 0, createdAt: NOW, updatedAt: NOW, milestoneId: 'g1', ...over,
});
describe('how much something matters', () => {
  it('reads any number as the nearest of the three words', () => {
    expect([52, 53, 77, 78].map(importanceKey)).toEqual(['some', 'a_lot', 'a_lot', 'most']);
  });
  it('keeps the stored number when the option already shown is tapped', () => {
    expect(pickImportance(60, 'a_lot')).toBe(60);
    expect(pickImportance(65, 'a_lot')).toBe(65);
  });

  it('writes the preset when a different option is tapped', () => {
    expect(pickImportance(60, 'most')).toBe(90);
    expect(pickImportance(65, 'some')).toBe(40);
  });

  it('defaults a new task to “A lot”', () => {
    expect(DEFAULT_IMPORTANCE).toBe(65);
    expect(importanceKey(DEFAULT_IMPORTANCE)).toBe('a_lot');
  });
});

describe('a goal’s state', () => {
  it('has no tasks at first', () => {
    expect(goalSummary(goal(), [], NOW, TZ)).toMatchObject({ state: 'no_tasks', line: 'No tasks yet', needsYou: false, total: 0 });
  });

  it('counts finished tasks while work is open', () => {
    const s = goalSummary(goal(), [task('a', { status: 'done' }), task('b'), task('x', { milestoneId: 'other' })], NOW, TZ);
    expect(s).toMatchObject({ state: 'in_progress', done: 1, total: 2, line: '1 of 2 tasks done', needsYou: false });
  });

  it('asks whether the goal is met when every task is done, and never marks it met itself', () => {
    const s = goalSummary(goal(), [task('a', { status: 'done' }), task('b', { status: 'done' })], NOW, TZ);
    expect(s).toMatchObject({ state: 'to_confirm', needsYou: true, line: 'All 2 tasks are done. Is the goal met?' });
    expect(s.milestone.status).toBe('open');
  });

  it('says when a goal was met, in the person’s zone', () => {
    const met = goal({ status: 'achieved', achievedAt: fromWall(2026, 11, 19, 23, 30, TZ) });
    expect(goalSummary(met, [], NOW, TZ)).toMatchObject({ state: 'achieved', line: 'Met on Thu 19 Nov', needsYou: false });
  });

  it('counts the days to the deadline for an open goal only', () => {
    const due = fromWall(2026, 11, 24, 18, 0, TZ);
    expect(goalSummary(goal({ deadline: due }), [], NOW, TZ).dueInDays).toBe(14);
    expect(goalSummary(goal({ deadline: due, status: 'achieved' }), [], NOW, TZ).dueInDays).toBeUndefined();
  });

  it('lists an objective’s goals with the ones that need the person first, and leaves dropped ones out', () => {
    const s = {
      milestones: [
        goal({ id: 'later', deadline: NOW + 20 * DAY }), goal({ id: 'met', status: 'achieved', achievedAt: NOW }), goal({ id: 'gone', status: 'dropped' }),
        goal({ id: 'soon', deadline: NOW + 2 * DAY }), goal({ id: 'needs' }), goal({ id: 'elsewhere', projectId: 'q' }),
      ],
      tasks: [task('a', { milestoneId: 'needs', status: 'done' })],
    };
    expect(goalsFor('p', s, NOW, TZ).map(g => g.milestone.id)).toEqual(['needs', 'soon', 'later', 'met']);
  });
});

describe('tasks added by hand', () => {
  it('ask whether the goal is met once the one task is done', () => {
    expect(goalSummary(goal(), [task('a', { status: 'done' })], NOW, TZ).state).toBe('to_confirm');
  });

  it('are offered an open goal of their objective, plus the one they already have', () => {
    const list = [goal(), goal({ id: 'met', status: 'achieved' }), goal({ id: 'gone', status: 'dropped' }), goal({ id: 'else', projectId: 'q' })];
    expect(goalOptions('p', list).map(m => m.id)).toEqual(['g1']);
    expect(goalOptions('p', list, 'gone').map(m => m.id)).toEqual(['g1', 'gone']);
    expect(goalOptions('q', list, 'gone').map(m => m.id)).toEqual(['else']);
  });
});

describe('dropped goals', () => {
  it('lists one objective’s dropped goals, newest first', () => {
    const list = [
      goal({ id: 'old', status: 'dropped', createdAt: 1 }), goal({ id: 'open' }), goal({ id: 'new', status: 'dropped', createdAt: 2 }),
      goal({ id: 'else', status: 'dropped', projectId: 'other' }),
    ];
    expect(droppedGoals(goal().projectId, list).map(m => m.id)).toEqual(['new', 'old']);
  });
});

describe('Home rows for goals', () => {
  const s = { milestones: [goal(), goal({ id: 'g2', title: 'Quiet goal' })], tasks: [task('a', { status: 'done' })] };

  it('lists only goals waiting on the person', () => {
    expect(goalsNeedingYou(s, NOW, TZ)).toEqual([{ id: 'g1', title: 'Publish the launch post', detail: 'Its task is done. Is the goal met?' }]);
  });

  it('shows them in the activity list as rows that open the goal', () => {
    const items = buildActivity({ now: NOW, tz: TZ, tasks: [], sessions: [], recs: [], pending: [], goals: goalsNeedingYou(s, NOW, TZ) });
    expect(items).toEqual([expect.objectContaining({ kind: 'goal', goalId: 'g1', title: 'Publish the launch post' })]);
  });
});

describe('the new-goal form', () => {
  it('needs a name, a “done when” and an objective', () => {
    expect(goalProblem({ title: ' ', doneWhen: 'x', projectId: 'p' })).toBe('Give the goal a name.');
    expect(goalProblem({ title: 'x', doneWhen: '', projectId: 'p' })).toBe('Say how you’ll know it’s done.');
    expect(goalProblem({ title: 'x', doneWhen: 'y', projectId: '' })).toBe('Pick an objective.');
    expect(goalProblem({ title: 'x', doneWhen: 'y', projectId: 'p' })).toBeNull();
  });

  it('puts a deadline at 18:00 local on its day, across the change to winter time', () => {
    // Europe/Rome leaves summer time on 25 Oct 2026: a week from 20 Oct is 7 local days, not 168 hours.
    const before = fromWall(2026, 10, 20, 9, 0, TZ);
    const week = goalDeadlines(before, TZ).find(d => d.key === 'week')?.at;
    expect(week).toBe(fromWall(2026, 10, 27, 18, 0, TZ));
    expect(formatHM(week ?? 0, TZ)).toBe('18:00');
    expect(goalDeadlines(before, TZ).find(d => d.key === 'none')?.at).toBeUndefined();
  });
});

describe('dates', () => {
  it('writes days as weekday, day and month', () => {
    expect(dayLabel(fromWall(2026, 11, 24, 18, 0, TZ), TZ)).toBe('Tue 24 Nov');
  });
});

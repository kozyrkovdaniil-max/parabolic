import { describe, expect, it } from 'vitest';
import { MINUTE, fromWall, type FocusSession, type Recommendation, type Task } from '@parabolic/shared';
import { dueAndWaiting, itemNote, todayAgenda } from '../src/state/vertical-home';
import type { DayItem } from '../src/state/timeline';

const TZ = 'Europe/Rome';
const T = (h: number, m = 0, d = 20) => fromWall(2026, 10, d, h, m, TZ);
const NOW = T(8, 45);
const item = (id: string, a: [number, number], b: [number, number], extra: Partial<DayItem> = {}): DayItem => ({
  id, title: id, start: T(a[0], a[1]), end: T(b[0], b[1]), tone: 'medium', icon: 'ring', fixed: false, past: false, look: 'task', ...extra,
});

describe('todayAgenda', () => {
  const items = [
    item('Reply', [8, 50], [9, 0], { tone: 'low' }),
    item('Standup', [9, 50], [10, 10], { fixed: true, tone: 'high' }),
    item('Report', [13, 0], [14, 30], { tone: 'high' }),
    item('Run', [18, 0], [18, 45], { tone: 'physical' }),
    item('Old', [7, 0], [8, 0], { past: true }),
    item('Focus session', [8, 0], [8, 30], { tone: 'done', past: true }),
  ];

  it('lists what is still to come in order, with free time between items when it is long enough', () => {
    const rows = todayAgenda({ now: NOW, items, rain: null });
    expect(rows.map(r => (r.kind === 'item' ? r.item.id : r.kind === 'gap' ? `gap ${r.minutes}` : r.kind))).toEqual(['now', 'Reply', 'gap 50', 'Standup', 'gap 170', 'Report', 'gap 210', 'Run']);
  });

  it('does not show short gaps, finished items or the past', () => {
    const rows = todayAgenda({ now: T(9, 55), items, rain: null });
    expect(rows.some(r => r.kind === 'item' && ['Old', 'Focus session', 'Reply'].includes(r.item.id))).toBe(false);
    expect(rows[1]).toMatchObject({ kind: 'item' });
  });

  it('puts the rain where it starts and still shows it when it comes after everything', () => {
    const rows = todayAgenda({ now: NOW, items, rain: { start: T(17, 30), end: T(20), raining: false } });
    const order = rows.map(r => (r.kind === 'item' ? r.item.id : r.kind));
    expect(order.indexOf('rain')).toBeLessThan(order.indexOf('Run'));
    expect(order.indexOf('rain')).toBeGreaterThan(order.indexOf('Report'));
    const late = todayAgenda({ now: NOW, items: [], rain: { start: T(17), end: T(19), raining: false } });
    expect(late.map(r => r.kind)).toEqual(['now', 'rain']);
  });

  it('says how long an item is and what kind of time it is', () => {
    expect(itemNote(items[1]!)).toBe('20 min, fixed');
    expect(itemNote(items[2]!)).toBe('1h 30m, deep work');
  });
});

describe('dueAndWaiting', () => {
  const task = (title: string, extra: Partial<Task> = {}): Task => ({
    id: title, title, projectId: 'p', importance: 50, urgency: 50, estimateMin: 60, baseEstimateMin: 60, demand: 'medium', kind: 'deep',
    dependsOn: [], status: 'todo', steps: [], skipCount: 0, ...extra,
  } as Task);
  const tasks = [
    task('Later', { deadline: T(18, 0, 30) }),
    task('Late', { deadline: T(17, 0, 19) }),
    task('Tonight', { deadline: T(18, 0), estimateMin: 90 }),
    task('Tomorrow', { deadline: T(12, 0, 21), scheduledAt: T(10, 0, 21) }),
    task('Friday', { deadline: T(12, 0, 23) }),
    task('Done', { deadline: T(18, 0), status: 'done' }),
    task('No deadline'),
    task('Blocked', { dependsOn: ['Tonight'] }),
    task('Free', { dependsOn: ['Done'] }),
  ];

  it('lists open deadlines soonest first, grouped by when they fall', () => {
    const r = dueAndWaiting({ now: NOW, tz: TZ, tasks });
    expect(r.due.map(d => [d.title, d.group, d.when])).toEqual([
      ['Late', 'overdue', 'Overdue'], ['Tonight', 'today', '18:00'], ['Tomorrow', 'tomorrow', 'Tomorrow'], ['Friday', 'week', 'Fri'], ['Later', 'later', '30 Oct'],
    ]);
  });

  it('says how much work is left and when it starts if the person set a start', () => {
    const r = dueAndWaiting({ now: NOW, tz: TZ, tasks });
    expect(r.due.find(d => d.title === 'Tonight')?.note).toBe('1h 30m of work');
    expect(r.due.find(d => d.title === 'Tomorrow')?.note).toBe('1h of work, starts tomorrow 10:00');
  });

  it('waits on unfinished tasks it depends on', () => {
    const r = dueAndWaiting({ now: NOW, tz: TZ, tasks });
    expect(r.waiting.map(w => [w.title, w.on])).toEqual([
      ['Blocked', 'Waits on Tonight'],
    ]);
  });

  it('is empty on a first launch', () => {
    expect(dueAndWaiting({ now: NOW, tz: TZ, tasks: [] })).toEqual({ due: [], waiting: [] });
  });
});

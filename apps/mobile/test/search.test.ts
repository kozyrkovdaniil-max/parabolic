import { describe, expect, it } from 'vitest';
import { MINUTE, fromWall, type FixedEvent, type Milestone, type Project, type Task } from '@parabolic/shared';
import { searchAll, searchResults } from '../src/state/search';

const TZ = 'Europe/Rome';
const NOW = fromWall(2026, 10, 20, 10, 0, TZ);
const projects: Project[] = [{ id: 'studio', name: 'DFRNT Studio', goal: '' }];
const task = (id: string, title: string, extra: Partial<Task> = {}): Task => ({
  id, title, projectId: 'studio', importance: 50, urgency: 50, estimateMin: 20, baseEstimateMin: 20, demand: 'low', kind: 'admin',
  dependsOn: [], status: 'todo', steps: [], skipCount: 0, createdAt: NOW, updatedAt: NOW, ...extra,
});
const goal = (id: string, title: string, extra: Partial<Milestone> = {}): Milestone => ({
  id, projectId: 'studio', title, doneWhen: 'Shipped', importance: 50, status: 'open', createdAt: NOW, ...extra,
});
const event = (id: string, title: string, h: number): FixedEvent => ({ id, title, start: fromWall(2026, 10, 22, h, 0, TZ), end: fromWall(2026, 10, 22, h + 1, 30, TZ), kind: 'meeting', source: 'device_calendar' });
const data = {
  tasks: [task('1', 'Update timesheet'), task('2', 'Buy a gift', { status: 'archived' }), task('3', 'Order protein')],
  projects, milestones: [], events: [event('e1', 'Timeboxing workshop', 10)], now: NOW, tz: TZ,
  settings: { workdayStart: 510, workdayEnd: 1320, minWindowMin: 10, timeZone: TZ },
};

describe('searchAll', () => {
  it('returns nothing for an empty query', () => {
    expect(searchAll('  ', 'all', data)).toEqual([]);
  });

  it('groups results across tasks, calendar, screens, settings and actions, in that order', () => {
    const hits = searchAll('tim', 'all', data);
    expect([...new Set(hits.map(h => h.group))]).toEqual(['tasks', 'events', 'screens', 'settings', 'actions']);
    expect(hits.find(h => h.group === 'screens')!.title).toBe('Timeline');
    expect(hits.filter(h => h.group === 'settings')[0]!.title).toBe('Time zone');
  });

  it('records the matched span and ranks prefixes first', () => {
    const hits = searchAll('time', 'all', data);
    const tasks = hits.filter(h => h.group === 'tasks');
    expect(tasks[0]!.match).toEqual([7, 11]);
    const screens = hits.filter(h => h.group === 'screens');
    expect(screens[0]!.match).toEqual([0, 4]);
  });

  it('skips archived tasks and matches a task by its project name', () => {
    expect(searchAll('gift', 'all', data).some(h => h.group === 'tasks')).toBe(false);
    expect(searchAll('dfrnt', 'tasks', data).map(h => h.id)).toEqual(['t:3', 't:1']); // equal rank: alphabetical
  });

  it('finds settings by keyword and shows the current value', () => {
    const hits = searchAll('morning', 'settings', data);
    expect(hits[0]).toMatchObject({ title: 'Day starts', trailing: '08:30', match: null });
  });

  it('limits to one scope and only offers the add action under All', () => {
    expect(searchAll('tim', 'settings', data).every(h => h.group === 'settings')).toBe(true);
    expect(searchAll('tim', 'events', data).some(h => h.group === 'actions')).toBe(false);
    expect(searchAll('x', 'all', data).some(h => h.group === 'actions')).toBe(false);
  });

  it('describes a calendar event with its day and time and jumps to that day', () => {
    const e = searchAll('workshop', 'events', data)[0]!;
    expect(e.subtitle).toBe('Thu 22 · 10:00 – 11:30');
    expect(e.target).toEqual({ kind: 'day', day: data.events[0]!.start });
  });

  it('shows the best five per group under All, more in one scope, and counts them all', () => {
    const many = Array.from({ length: 12 }, (_, i) => task(`m${i}`, `Memo ${i}`));
    const d = { ...data, tasks: many };
    expect(searchAll('memo', 'all', d).filter(h => h.group === 'tasks').length).toBe(5);
    expect(searchAll('memo', 'tasks', d).length).toBe(12);
    expect(searchResults('memo', 'all', d).total.tasks).toBe(12);
  });

  it('ignores case and accents, and keeps the highlight on the original letters', () => {
    const d = { ...data, tasks: [task('c', 'Call Zoë at the Café')] };
    const [hit] = searchAll('cafe', 'tasks', d);
    expect(hit!.match).toEqual([16, 20]);
    expect(hit!.title.slice(16, 20)).toBe('Café');
    expect(searchAll('ZOE', 'tasks', d)).toHaveLength(1);
  });

  it('matches every word of the query in any order', () => {
    const d = { ...data, tasks: [task('a', 'Client call: Halden'), task('b', 'Call the plumber')] };
    expect(searchAll('call client', 'tasks', d).map(h => h.id)).toEqual(['t:a']);
    expect(searchAll('halden call', 'tasks', d)[0]!.match).toEqual([13, 19]);
  });

  it('lists open tasks before finished ones', () => {
    const d = { ...data, tasks: [task('a', 'Report A', { status: 'done' }), task('b', 'Report B')] };
    expect(searchAll('report', 'tasks', d).map(h => h.id)).toEqual(['t:b', 't:a']);
  });

  it('puts upcoming events first and folds repeats into the next one under All', () => {
    const at = (id: string, day: number, h: number): FixedEvent => ({ id, title: 'Stand-up', start: fromWall(2026, 10, day, h, 0, TZ), end: fromWall(2026, 10, day, h, 15, TZ), kind: 'meeting', source: 'device_calendar' });
    const events = [at('past', 19, 9), at('later', 23, 9), at('today', 20, 11), at('tomorrow', 21, 9)];
    const d = { ...data, events };
    const all = searchAll('stand', 'all', d).filter(h => h.group === 'events');
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: 'e:today', subtitle: 'Today · 11:00 – 11:15', trailing: '+3 more', past: false });
    const scoped = searchAll('stand', 'events', d);
    expect(scoped.map(h => h.id)).toEqual(['e:today', 'e:tomorrow', 'e:later', 'e:past']);
    expect(scoped[1]!.subtitle).toBe('Tomorrow · 09:00 – 09:15');
    expect(scoped[3]).toMatchObject({ subtitle: 'Yesterday · 09:00 – 09:15', past: true });
    expect(searchResults('stand', 'all', d).total.events).toBe(4);
    expect(MINUTE).toBeGreaterThan(0);
  });

  it('names the month for an event outside this month', () => {
    const e: FixedEvent = { id: 'x', title: 'Offsite', start: fromWall(2026, 12, 3, 9, 0, TZ), end: fromWall(2026, 12, 3, 17, 0, TZ), kind: 'meeting', source: 'device_calendar' };
    expect(searchAll('offsite', 'events', { ...data, events: [e] })[0]!.subtitle).toBe('Thu 3 Dec · 09:00 – 17:00');
  });

  it('finds a goal by its title and by its objective, and opens the goal', () => {
    const d = { ...data, milestones: [goal('g1', 'Ship the portfolio')] };
    const byTitle = searchAll('portfolio', 'goals', d);
    expect(byTitle).toEqual([expect.objectContaining({ id: 'm:g1', group: 'goals', title: 'Ship the portfolio', subtitle: 'DFRNT Studio', target: { kind: 'route', href: '/goal/g1' } })]);
    expect(byTitle[0]!.match).toEqual([9, 18]);
    expect(searchAll('dfrnt', 'goals', d).map(h => h.id)).toEqual(['m:g1']);
  });

  it('lists open goals before achieved ones, marks achieved "· met", and never lists dropped goals', () => {
    const d = { ...data, milestones: [
      goal('met', 'Run a 10k', { status: 'achieved', achievedAt: NOW }),
      goal('open', 'Run a half', {}),
      goal('gone', 'Run a marathon', { status: 'dropped' }),
    ] };
    const hits = searchAll('run', 'goals', d);
    expect(hits.map(h => h.id)).toEqual(['m:open', 'm:met']);
    expect(hits[0]!.subtitle).toBe('DFRNT Studio');
    expect(hits[1]!.subtitle).toBe('DFRNT Studio · met');
    expect(searchResults('run', 'all', d).total.goals).toBe(2);
  });

  it('puts a finished goal after open ones even when the open one matches less well', () => {
    const d = { ...data, milestones: [
      goal('met', 'Portfolio', { status: 'achieved', achievedAt: NOW }),
      goal('open', 'Build the portfolio site', {}),
    ] };
    expect(searchAll('portfolio', 'goals', d).map(h => h.id)).toEqual(['m:open', 'm:met']);
  });

  it('finds the weather city in settings by name, and no assistant', () => {
    expect(searchAll('hermes', 'settings', data)).toEqual([]);
    expect(searchAll('city', 'settings', data)).toEqual([expect.objectContaining({ title: 'Weather city', target: { kind: 'route', href: '/weather-city' } })]);
  });
});

import { describe, expect, it } from 'vitest';
import type { FixedEvent } from '@parabolic/shared';
import type { PlanBlock } from '@parabolic/scheduler';
import { MINUTE, fromWall, type FocusSession, type Recommendation, type Task } from '@parabolic/shared';
import { against, sleepAgainst, sleepWord, signalWord, dayBlocks, dayStats, doneOn, estimateOver, movedItems, moveText, putBackToast, undoMove, stripSpan, suggestionsOn, tasksVerdict, suggestionsVerdict, wallMinute, insightRings, readinessReason, sourceName, timeToStart, usualRange, sessionLanes, todayEffect, estimatesVerdict, stackOffsets, startText, signedMin, KIND_MIN_SESSIONS } from '../src/state/insights';
import { calibrationRecords } from './calibration-fixtures';

const TZ = 'Europe/Rome';
const DAY = fromWall(2026, 10, 20, 12, 0, TZ);
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id, title: id, projectId: 'p', importance: 50, urgency: 50, estimateMin: 30, baseEstimateMin: 30, demand: 'medium', kind: 'deep',
  dependsOn: [], status: 'todo', steps: [], skipCount: 0, createdAt: DAY, updatedAt: DAY, ...extra,
});
const ses = (id: string, active: number, planned: number, at = DAY): FocusSession => ({ id, taskId: 'a', startedAt: at, endedAt: at + active * MINUTE, plannedMin: active, activeMin: active, interruptions: 0, outcome: 'done' } as FocusSession & { plannedMin: number });
const rec = (id: string, decision: Recommendation['decision'], at = DAY): Recommendation => ({ id, taskId: 'a', decision, decidedAt: at } as Recommendation);

describe('dayStats', () => {
  it('never counts or shows calibration proposals as task suggestions', () => {
    const recs: Recommendation[] = [
      { ...rec('move', 'approved'), kind: 'move', proposedStart: DAY + MINUTE },
      { ...rec('start', 'dismissed'), kind: 'start_now' },
      { ...rec('later', 'approved'), kind: 'defer_to_tomorrow' },
      ...calibrationRecords('a', DAY),
    ];
    const args = { day: DAY, tz: TZ, tasks: [task('a')], sessions: [], recs };
    expect(dayStats(args)).toMatchObject({ accepted: 2, decided: 3 });
    expect(suggestionsOn(args).map(r => r.id)).toEqual(['move', 'start', 'later']);
    expect(movedItems(args).map(r => r.id)).toEqual(['move', 'start', 'later']);
  });

  it('counts completed and high-value tasks on that day only', () => {
    const tasks = [task('a', { status: 'done', completedAt: DAY, importance: 80 }), task('b', { status: 'done', completedAt: DAY }), task('c', { status: 'done', completedAt: DAY - 30 * 60 * MINUTE })];
    expect(dayStats({ day: DAY, tz: TZ, tasks, sessions: [], recs: [] })).toMatchObject({ completed: 2, highValue: 1 });
  });

  it('sums focus against plan and averages the overrun, ignoring the seed session', () => {
    const sessions = [{ ...ses('s1', 45, 40), plannedMin: 40 }, { ...ses('s2', 12, 10), plannedMin: 10 }, { ...ses('seed-session', 55, 50), plannedMin: 50 }] as FocusSession[];
    const s = dayStats({ day: DAY, tz: TZ, tasks: [], sessions, recs: [] });
    expect(s).toMatchObject({ focusMin: 57, plannedMin: 50, avgOverPlan: 4 });
    expect(dayStats({ day: DAY, tz: TZ, tasks: [], sessions: [], recs: [] }).avgOverPlan).toBeNull();
  });

  it('computes how many suggestions were accepted among those decided', () => {
    const recs = [rec('1', 'approved'), rec('2', 'approved'), rec('3', 'dismissed'), rec('4', 'undone'), rec('5', undefined)];
    expect(dayStats({ day: DAY, tz: TZ, tasks: [], sessions: [], recs })).toMatchObject({ accepted: 2, decided: 3 });
  });
});

describe('against', () => {
  const band = { lo: 380, hi: 470 };

  it('says nothing without a band or a reading', () => {
    expect(against(undefined, band)).toBeNull();
    expect(against(400, null)).toBeNull();
  });

  it('places the reading against the personal band with a neutral word', () => {
    expect(against(430, band)!.word).toBe('within');
    expect(against(380, band)!.word).toBe('within');
    expect(against(470, band)!.word).toBe('within');
    expect(against(520, band)!.word).toBe('above');
    expect(against(330, band)!.word).toBe('below');
  });
});

describe('signalWord (the words on the main Insights rows)', () => {
  const band = { lo: 44, hi: 56, centre: 50, days: 20 };
  it('uses the same band the signal pages use', () => {
    expect(signalWord({ value: 40, band, days: 20, adapt: true, fine: 'Steady' })).toBe('Below your usual');
    expect(signalWord({ value: 60, band, days: 20, adapt: true, fine: 'Steady' })).toBe('Above your usual');
    expect(signalWord({ value: 50, band, days: 20, adapt: true, fine: 'Steady' })).toBe('Steady');
  });
  it('says learning only when there is no band, and unknown when there is no reading', () => {
    expect(signalWord({ value: 50, band: null, days: 3, adapt: true, fine: 'Steady' })).toBe('Learning your range, 3 of 5 days');
    expect(signalWord({ value: undefined, band, days: 20, adapt: true, fine: 'Steady' })).toBe('No reading yet');
    expect(signalWord({ value: undefined, band, days: 20, adapt: false, fine: 'Steady' })).toBe('Health signals are off');
  });
});

describe('a short night inside the usual spread', () => {
  // The spread of past nights runs from 5h to 9h, so 5h 24m is "within" it, yet 1h 48m under the usual 7h 12m.
  const band = { lo: 300, hi: 540 };
  const row = { band, usual: 432, days: 20, adapt: true, fine: 'In your usual range' };
  it('says how far under the usual it was, never that it was in range', () => {
    expect(against(324, band)!.word).toBe('within');
    expect(sleepAgainst(324, band, 432)!.word).toBe('below');
    expect(sleepWord({ ...row, value: 324 })).toBe('1h 48m under your usual');
  });
  it('leaves a night close to the usual, or over it, alone', () => {
    expect(sleepWord({ ...row, value: 403 })).toBe('In your usual range');
    expect(sleepWord({ ...row, value: 500 })).toBe('In your usual range');
    expect(sleepAgainst(560, band, 432)!.word).toBe('above');
  });
  it('makes no judgement before there is a usual, or without a reading', () => {
    expect(sleepAgainst(324, null, null)).toBeNull();
    expect(sleepWord({ ...row, band: null, usual: null, days: 3, value: 324 })).toBe('Learning your range, 3 of 5 days');
    expect(sleepWord({ ...row, value: undefined })).toBe('No reading yet');
    expect(sleepWord({ ...row, value: 324, adapt: true, usual: null })).toBe('In your usual range');
  });
});

describe('insightRings', () => {
  const base = { capacity: { value: 75, label: 'Strong', recovery: 80 as number | null }, sleepMin: 432, sleepAgainst: 'within' as const, nights: 9, needed: 5, focusMin: 130, plannedMin: 180, adapt: true, isToday: true };

  it('draws all three rings from today\'s readings', () => {
    const [r, f, s] = insightRings(base);
    expect(r).toMatchObject({ value: '75', fraction: 0.75, caption: 'Strong' });
    expect(f).toMatchObject({ value: '2h 10m', caption: 'of 3h planned' });
    expect(f!.fraction).toBeCloseTo(130 / 180);
    expect(s).toMatchObject({ value: '7h 12m', caption: 'In your range' });
  });

  it('leaves unknown readiness and rest empty instead of drawing them as low', () => {
    const [r, , s] = insightRings({ ...base, capacity: { ...base.capacity, recovery: null }, sleepMin: undefined, nights: 2 });
    expect(r).toMatchObject({ value: '–', fraction: null, caption: 'Learning, 2 of 5 nights' });
    expect(s).toMatchObject({ value: '–', fraction: null, caption: 'No sleep data yet' });
  });

  it('says why when health signals are off or the day is not today', () => {
    expect(insightRings({ ...base, adapt: false })[0]!.caption).toBe('Health signals off');
    expect(insightRings({ ...base, isToday: false })[2]).toMatchObject({ fraction: null, caption: 'Today only' });
  });

  it('caps the focus ring at full and shows nothing planned as empty', () => {
    expect(insightRings({ ...base, focusMin: 240 })[1]!.fraction).toBe(1);
    expect(insightRings({ ...base, focusMin: 0, plannedMin: 0 })[1]).toMatchObject({ fraction: 0, caption: 'Nothing planned' });
  });
});

describe('readinessReason', () => {
  const base = { value: 75, known: true, adapt: true, isToday: true, nights: 9, needed: 5, sleep: 'within' as const, hrv: 'within' as const, rhr: 'within' as const };
  const text = (p: ReturnType<typeof readinessReason>) => p.map(x => x.text).join('');

  it('explains a known score from the user\'s own baseline', () => {
    expect(text(readinessReason(base))).toBe('Readiness is high because you slept in your usual range and your heart rate is steady.');
    expect(text(readinessReason({ ...base, value: 40, sleep: 'below', rhr: 'above' }))).toBe('Readiness is low because you slept less than usual and your resting heart rate is above your usual.');
  });

  it('calls missing data unknown, never poor', () => {
    expect(text(readinessReason({ ...base, known: false, nights: 2 }))).toContain('not poor, just unknown');
    expect(text(readinessReason({ ...base, known: false, nights: 7 }))).toContain('no sleep reading for today');
    expect(text(readinessReason({ ...base, adapt: false }))).toContain('Health signals are off');
  });
});

describe('usualRange', () => {
  const nights = [420, 440, 460, 400, 450, 430, 470, 445, 435, 455, 425, 465, 440, 432];

  it('needs enough earlier readings before it claims a range', () => {
    expect(usualRange([430, 440, 450, 460, undefined, 432], 5)).toBeNull();
    const r = usualRange(nights, 5)!;
    expect(r.lo).toBeGreaterThan(400);
    expect(r.hi).toBeLessThan(470);
    expect(r.lo).toBeLessThan(r.hi);
  });
});

describe('doneOn, suggestionsOn, estimateOver', () => {
  const at = (min: number) => DAY + min * MINUTE;

  it('lists the day\'s completed tasks in order with the focus time logged for each', () => {
    const tasks = [task('late', { status: 'done', completedAt: at(90) }), task('early', { status: 'done', completedAt: at(10) }), task('other', { status: 'done', completedAt: DAY - 30 * 60 * MINUTE })];
    const sessions = [{ ...ses('s1', 25, 25, at(0)), taskId: 'early' }] as FocusSession[];
    expect(doneOn({ day: DAY, tz: TZ, tasks, sessions })).toEqual([
      { id: 'early', title: 'early', at: at(10), minutes: 25 },
      { id: 'late', title: 'late', at: at(90), minutes: null },
    ]);
  });

  it('lists decided suggestions with their reasons, declined ones included', () => {
    const tasks = [task('a', { title: 'Draft report' })];
    const recs = [
      { ...rec('1', 'dismissed', at(20)), kind: 'move', proposedStart: at(120), reason: 'You kept it', taskId: 'a' },
      { ...rec('2', 'approved', at(5)), kind: 'start_now', reason: 'Fits your energy', taskId: 'a' },
      { ...rec('3', undefined), kind: 'move', taskId: 'a' },
    ] as Recommendation[];
    const out = suggestionsOn({ day: DAY, tz: TZ, tasks, recs });
    expect(out.map(o => [o.title.startsWith('Start') ? 'start' : 'move', o.accepted, o.reason])).toEqual([['start', true, 'Fits your energy'], ['move', false, 'You kept it']]);
  });

  it('averages the overrun over the window', () => {
    const tasks = [task('a', { title: 'Write' }), task('b', { title: 'Invoice' })];
    const mk = (id: string, taskId: string, active: number, planned: number, min: number) => ({ ...ses(id, active, planned, at(min)), taskId, plannedMin: planned }) as FocusSession;
    const sessions = [mk('s1', 'a', 55, 45, 0), mk('s2', 'b', 10, 10, 5), mk('old', 'a', 99, 10, -30 * 24 * 60)];
    const r = estimateOver({ now: at(600), tz: TZ, tasks, sessions, days: 14 });
    expect(r.avgOverPlan).toBe(5);
    expect(r.sessions).toBe(2);
    expect(estimateOver({ now: at(600), tz: TZ, tasks, sessions: [], days: 14 })).toEqual({ avgOverPlan: null, sessions: 0 });
  });
});

describe('health sources', () => {
  it('are named by their app', () => {
    expect(sourceName('health_connect:com.ouraring.oura')).toBe('Oura');
    expect(sourceName('health_connect:com.sec.android.app.shealth')).toBe('Samsung Health');
    expect(sourceName('health_connect:com.example.newwatch')).toBe('com.example.newwatch');
    expect(sourceName('demo')).toBe('Demo data');
  });
});

const s0 = (id: string, startedMin: number, plannedMin: number) => ({
  ...ses(id, 25, 25, DAY + startedMin * MINUTE), plannedStart: DAY + plannedMin * MINUTE,
}) as FocusSession;

describe('time to start', () => {
  it('leaves out sessions whose task is gone, as the Estimates page does', () => {
    const gone = { ...s0('x', 9 * 60 + 30, 9 * 60), taskId: 'deleted' } as FocusSession;
    const kept = [s0('a', 9 * 60 + 2, 9 * 60), s0('b', 11 * 60 + 40, 11 * 60), s0('c', 14 * 60 + 8, 14 * 60)];
    const r = timeToStart({ now: DAY + 20 * 60 * MINUTE, tz: TZ, tasks: [task('a')], sessions: [...kept, gone], days: 14 });
    expect(r).toEqual({ sessions: 3, medianMin: 8, onTime: 1 });
  });

  const NOW_ = DAY + 20 * 60 * MINUTE;
  const s = (id: string, startedMin: number, plannedMin?: number) => ({
    ...ses(id, 25, 25, DAY + startedMin * MINUTE), ...(plannedMin != null ? { plannedStart: DAY + plannedMin * MINUTE } : {}),
  }) as FocusSession;

  it('counts only start times the person set, and takes the median', () => {
    const sessions = [s('a', 9 * 60 + 2, 9 * 60), s('b', 11 * 60 + 40, 11 * 60), s('c', 14 * 60 + 8, 14 * 60), s('free', 16 * 60)];
    expect(timeToStart({ now: NOW_, tz: TZ, tasks: [task('a')], sessions, days: 14 })).toEqual({ sessions: 3, medianMin: 8, onTime: 1 });
  });

  it('reads early starts as negative, and says too few under three', () => {
    expect(timeToStart({ now: NOW_, tz: TZ, tasks: [task('a')], sessions: [s('a', 9 * 60 - 10, 9 * 60), s('b', 10 * 60 - 4, 10 * 60)], days: 14 }))
      .toEqual({ sessions: 2, medianMin: null, onTime: 1 });
    expect(timeToStart({ now: NOW_, tz: TZ, tasks: [task('a')], sessions: [s('a', 9 * 60 - 10, 9 * 60), s('b', 10 * 60 - 6, 10 * 60), s('c', 11 * 60, 11 * 60)], days: 14 }).medianMin).toBe(-6);
  });
});

/* ---------- PAR-114: the shape of the day ---------- */

const at = (h: number, m = 0, d = 20) => fromWall(2026, 10, d, h, m, TZ);
const ev = (id: string, h: number, m: number, eh: number, em: number, extra: Partial<FixedEvent> = {}): FixedEvent => ({ id, title: id, start: at(h, m), end: at(eh, em), source: 'local', kind: 'meeting', ...extra } as FixedEvent);
const blk = (id: string, taskId: string, h: number, m: number, eh: number, em: number): PlanBlock => ({ id, type: 'task', taskId, title: taskId, start: at(h, m), end: at(eh, em) });
const session = (id: string, taskId: string, h: number, m: number, mins: number): FocusSession => ({ id, taskId, startedAt: at(h, m), endedAt: at(h, m) + mins * MINUTE, plannedMin: mins, activeMin: mins, interruptions: 0, outcome: 'done' } as FocusSession);

describe('dayBlocks', () => {
  const tasks = [task('a', { title: 'Write brief', status: 'done', completedAt: at(10, 25) }), task('b', { title: 'Plan sprint' }), task('c', { title: 'Reply' })];
  const base = { day: DAY, tz: TZ, tasks, sessions: [session('s1', 'a', 9, 30, 55)], events: [ev('Standup', 9, 45, 10, 15)], plan: [blk('p1', 'b', 15, 30, 16, 30), blk('p2', 'c', 17, 0, 17, 30)] };

  it('shows finished work from its focus sessions', () => {
    const done = dayBlocks(base).filter(b => b.kind === 'done');
    expect(done).toEqual([{ kind: 'done', start: at(9, 30), end: at(9, 30) + 55 * MINUTE, title: 'Write brief' }]);
  });

  it('marks a finished task with no session at the moment it was done', () => {
    const done = dayBlocks({ ...base, sessions: [] }).filter(b => b.kind === 'done');
    expect(done).toEqual([{ kind: 'done', start: at(10, 25), end: at(10, 25), title: 'Write brief' }]);
  });

  it('gives every planned task its reason', () => {
    const blocks = dayBlocks({ ...base, reasonOf: id => (id === 'b' ? 'Due at 18:00 today.' : undefined) });
    const planned = blocks.filter(b => b.kind === 'planned');
    expect(planned.map(b => b.title)).toEqual(['Plan sprint', 'Reply']);
    expect(planned.every(b => b.reason)).toBe(true);
    expect(planned.map(b => b.reason)).toEqual(['Due at 18:00 today.', 'Next in your queue']);
  });

  it('keeps meetings separate from planned work and leaves out all-day events', () => {
    const blocks = dayBlocks({ ...base, events: [...base.events, ev('Holiday', 0, 0, 23, 59, { allDay: true })] });
    expect(blocks.filter(b => b.kind === 'meeting')).toEqual([{ kind: 'meeting', start: at(9, 45), end: at(10, 15), title: 'Standup' }]);
    expect(blocks.filter(b => b.kind === 'planned').every(b => b.reason !== undefined)).toBe(true);
    expect(blocks.filter(b => b.kind === 'meeting').every(b => b.reason === undefined)).toBe(true);
  });

  it('drops planned blocks that are over or whose task is done, and sorts by start', () => {
    const blocks = dayBlocks({ ...base, now: at(16, 45), plan: [...base.plan, blk('p3', 'a', 18, 0, 18, 30)] });
    expect(blocks.filter(b => b.kind === 'planned').map(b => b.title)).toEqual(['Reply']);
    expect(blocks.map(b => b.start)).toEqual([...blocks.map(b => b.start)].sort((x, y) => x - y));
  });

  it('leaves out other days', () => {
    const blocks = dayBlocks({ ...base, events: [{ ...ev('Tomorrow', 9, 0, 10, 0), start: at(9, 0, 21), end: at(10, 0, 21) }], sessions: [{ ...session('s2', 'a', 9, 0, 30), startedAt: at(9, 0, 19), endedAt: at(9, 30, 19) }] });
    expect(blocks.filter(b => b.kind === 'meeting')).toEqual([]);
    expect(blocks.filter(b => b.kind === 'done').map(b => b.start)).toEqual([at(10, 25)]);
  });

  it('places blocks by the wall clock on the day the clocks go back', () => {
    const d = at(12, 0, 25);
    expect(wallMinute(at(10, 0, 25), d, TZ)).toBe(600);
    expect(wallMinute(at(23, 30, 25), d, TZ)).toBe(23 * 60 + 30);
    const blocks = dayBlocks({ day: d, tz: TZ, tasks: [], sessions: [], events: [{ ...ev('Late', 0, 0, 0, 0), start: at(23, 0, 25), end: at(23, 45, 25) }], plan: [] });
    expect(blocks).toHaveLength(1);
    expect(stripSpan(at(10, 0, 25), at(11, 0, 25), d, TZ, [7 * 60, 21 * 60])).toEqual({ x0: (600 - 420) / 840, x1: (660 - 420) / 840 });
  });
});

describe('stripSpan', () => {
  const axis: [number, number] = [7 * 60, 21 * 60];
  it('clips a block to the plot and drops one wholly outside', () => {
    expect(stripSpan(at(6, 0), at(8, 0), DAY, TZ, axis)).toEqual({ x0: 0, x1: 60 / 840 });
    expect(stripSpan(at(20, 0), at(22, 0), DAY, TZ, axis)).toEqual({ x0: 780 / 840, x1: 1 });
    expect(stripSpan(at(5, 0), at(6, 30), DAY, TZ, axis)).toBeNull();
    expect(stripSpan(at(21, 30), at(22, 0), DAY, TZ, axis)).toBeNull();
  });
  it('keeps a point in time as a zero-width span at its place', () => {
    expect(stripSpan(at(12, 0), at(12, 0), DAY, TZ, axis)).toEqual({ x0: 300 / 840, x1: 300 / 840 });
  });
});

describe('movedItems', () => {
  const tasks = [task('a', { title: 'Gym', scheduledAt: at(12, 30) })];
  const r = (id: string, extra: Partial<Recommendation>): Recommendation => ({ id, taskId: 'a', kind: 'move', reason: `why ${id}`, decision: 'approved', decidedAt: at(9, 0), ...extra } as Recommendation);

  it('shows where a suggestion was and is now', () => {
    const [m] = movedItems({ day: DAY, tz: TZ, tasks, recs: [r('1', { previousStart: at(11, 0), proposedStart: at(13, 0) })] });
    expect(m).toEqual({ id: '1', title: 'Move Gym to 13:00', from: at(11, 0), to: at(13, 0), accepted: true, reason: 'why 1', toOtherDay: false, undoable: false });
    expect(moveText(m!, DAY, TZ)).toBe('11:00 to 13:00');
  });

  it('can put back an accepted move while its task is at the approved start', () => {
    const move = r('undo', { previousStart: at(11, 0), proposedStart: at(12, 30) });
    expect(undoMove(move, tasks)).toEqual({ ok: true, back: at(11, 0) });
    expect(movedItems({ day: DAY, tz: TZ, tasks, recs: [move] })[0]?.undoable).toBe(true);
    expect(undoMove({ ...move, previousStart: undefined }, tasks)).toEqual({ ok: true, back: null });
    expect(putBackToast('Gym', null, TZ)).toBe('Put Gym back, unscheduled.');
  });

  it.each([
    { decision: 'dismissed' },
    { decision: 'undone' },
    { kind: 'start_now' },
    { kind: 'calibrate' },
    { proposedStart: undefined },
  ] satisfies Partial<Recommendation>[])('refuses to put back an ineligible suggestion (%j)', extra => {
    const move = r('undo', { proposedStart: at(12, 30), ...extra });
    expect(undoMove(move, tasks)).toEqual({ ok: false });
  });

  it('refuses to put back a completed, rescheduled or deleted task', () => {
    const move = r('undo', { proposedStart: at(12, 30) });
    expect(undoMove(move, [task('a', { status: 'done', scheduledAt: at(12, 30) })])).toEqual({ ok: false });
    expect(undoMove(move, [task('a', { scheduledAt: at(13, 30) })])).toEqual({ ok: false });
    expect(undoMove(move, [])).toEqual({ ok: false });
  });

  it('restores the instant and formats the toast in Rome wall time on the 25-hour day', () => {
    const back = fromWall(2026, 10, 25, 10, 0, TZ);
    const proposedStart = fromWall(2026, 10, 25, 12, 30, TZ);
    const midnight = fromWall(2026, 10, 25, 0, 0, TZ);
    expect(back - midnight).toBe(11 * 60 * MINUTE);
    const result = undoMove(r('undo', { previousStart: back, proposedStart }), [task('a', { scheduledAt: proposedStart })]);
    expect(result).toEqual({ ok: true, back });
    if (!result.ok) throw new Error('Expected to be able to put the move back');
    expect(putBackToast('Gym', result.back, TZ)).toBe('Put Gym back at 10:00.');
  });

  it('marks a move to another day', () => {
    const [m] = movedItems({ day: DAY, tz: TZ, tasks, recs: [r('2', { previousStart: at(10, 0), proposedStart: at(10, 0, 23) })] });
    expect(m!.toOtherDay).toBe(true);
    expect(moveText(m!, DAY, TZ)).toBe('10:00 to Friday');
  });

  it('keeps a declined suggestion in place with its reason', () => {
    const [m] = movedItems({ day: DAY, tz: TZ, tasks, recs: [r('3', { decision: 'dismissed', proposedStart: at(14, 0) })] });
    expect(m).toMatchObject({ from: at(12, 30), to: null, accepted: false, reason: 'why 3', toOtherDay: false });
    expect(moveText(m!, DAY, TZ)).toBe('You kept 12:30');
  });

  it('keeps a move whose old or new time is beyond the axis', () => {
    const [m] = movedItems({ day: DAY, tz: TZ, tasks, recs: [r('4', { previousStart: at(6, 0), proposedStart: at(21, 30) })] });
    expect(m).toMatchObject({ from: at(6, 0), to: at(21, 30) });
    expect(moveText(m!, DAY, TZ)).toBe('06:00 to 21:30');
  });

  it('lists only suggestions decided that day, in order', () => {
    const items = movedItems({ day: DAY, tz: TZ, tasks, recs: [r('late', { decidedAt: at(15, 0) }), r('early', { decidedAt: at(8, 0) }), r('other', { decidedAt: at(9, 0, 19) }), r('open', { decision: undefined })] });
    expect(items.map(i => i.id)).toEqual(['early', 'late']);
  });
});

describe('page sentences', () => {
  const parts = (p: { text: string }[]) => p.map(x => x.text).join('');
  const base = { completed: 3, highValue: 2, left: 4, when: 'today' as const, meetingAhead: true, firstPlanned: at(15, 30), tz: TZ };

  it('says what was done and what is planned around the meetings', () => {
    expect(tasksVerdict(base)).toEqual([{ text: '2 were high-value.', strong: true }, { text: ' The other 4 are planned around your meetings, starting at 15:30.' }]);
  });
  it('counts only what is still listed, however large the day total was', () => {
    expect(parts(tasksVerdict({ ...base, left: 1 }))).toBe('2 were high-value. The other one is planned around your meetings, starting at 15:30.');
  });
  it('says plainly when nothing is left', () => {
    expect(parts(tasksVerdict({ ...base, left: 0, firstPlanned: null }))).toBe('2 were high-value. Nothing else is planned.');
  });
  it('mentions meetings only while one is still ahead', () => {
    expect(parts(tasksVerdict({ ...base, meetingAhead: false }))).toBe('2 were high-value. The other 4 are planned, starting at 15:30.');
  });
  it('says plainly when nothing is planned or done', () => {
    expect(parts(tasksVerdict({ ...base, completed: 0, highValue: 0, left: 0, firstPlanned: null }))).toBe('Nothing is done or planned yet today.');
    expect(parts(tasksVerdict({ ...base, completed: 0, highValue: 0, left: 2 }))).toBe('Nothing finished yet. 2 are planned around your meetings, starting at 15:30.');
  });
  it('reads naturally for one task', () => {
    expect(parts(tasksVerdict({ ...base, completed: 1, highValue: 0, left: 0 }))).toBe('It was not high-value. Nothing else is planned.');
    expect(parts(tasksVerdict({ ...base, completed: 1, highValue: 1, left: 0 }))).toBe('It was high-value. Nothing else is planned.');
  });
  it('leaves out the plan on a past day', () => {
    expect(parts(tasksVerdict({ ...base, when: 'past', left: 0 }))).toBe('2 were high-value.');
    expect(parts(tasksVerdict({ ...base, when: 'past', completed: 0, highValue: 0, left: 0 }))).toBe('Nothing was finished that day.');
  });
  it('does not say nothing was finished on a future day', () => {
    expect(parts(tasksVerdict({ ...base, when: 'future', completed: 0, highValue: 0, left: 2 }))).toBe('2 are planned around your meetings, starting at 15:30.');
    expect(parts(tasksVerdict({ ...base, when: 'future', completed: 0, highValue: 0, left: 0, firstPlanned: null }))).toBe('Nothing is planned for that day.');
  });
  it('words the suggestions verdict', () => {
    expect(suggestionsVerdict()).toEqual([{ text: 'Every change waited for you. ' }, { text: 'Saying no is fine', strong: true }, { text: '; it never counts against you.' }]);
  });
  it('names the other day, or says another day, for a deferral', () => {
    const m = { id: 'x', title: 't', from: at(10, 0), to: null, accepted: true, reason: 'r', toOtherDay: true, undoable: false };
    expect(moveText(m, DAY, TZ)).toBe('10:00 to another day');
    expect(moveText({ ...m, from: null }, DAY, TZ)).toBe('To another day');
    expect(moveText({ ...m, to: at(10, 0, 23) }, DAY, TZ)).toBe('10:00 to Friday');
  });
});

/* ---------- PAR-115: Estimates ---------- */

describe('estimates page', () => {
  const NOWE = at(20);
  const mk = (id: string, taskId: string, active: number, planned: number, startMin: number) =>
    ({ ...ses(id, active, planned, at(8) + startMin * MINUTE), taskId, plannedMin: planned }) as FocusSession;
  const tasksE = [task('d', { kind: 'deep', title: 'Write brief' }), task('m', { kind: 'admin', title: 'Invoices' }), task('c', { kind: 'comms', title: 'Calls' })];
  const lanesFor = (sessions: FocusSession[], tasks = tasksE) => sessionLanes({ now: NOWE, tz: TZ, tasks, sessions, days: 14 });

  describe('sessionLanes', () => {
    it('gives no average under the minimum sessions', () => {
      const lanes = lanesFor([mk('1', 'm', 20, 15, 0), mk('2', 'm', 10, 15, 60)]);
      expect(lanes).toEqual([{ kind: 'admin', overs: [5, -5], avg: null }]);
      expect(KIND_MIN_SESSIONS).toBe(3);
    });

    it('names the kind behind the overrun, largest first, with overruns in the order they happened', () => {
      const lanes = lanesFor([
        mk('1', 'm', 15, 15, 0), mk('2', 'm', 15, 15, 30), mk('3', 'm', 15, 15, 60),
        mk('4', 'd', 70, 60, 120), mk('5', 'd', 80, 60, 240), mk('6', 'd', 69, 60, 180),
      ]);
      expect(lanes.map(l => [l.kind, l.avg])).toEqual([['deep', 13], ['admin', 0]]);
      expect(lanes[0]!.overs).toEqual([10, 9, 20]);
    });

    it('leaves out the seed session, unplanned sessions, old sessions and sessions with no known task', () => {
      const lanes = lanesFor([
        mk('seed-session', 'd', 99, 10, 0), mk('np', 'd', 30, 0, 10), mk('old', 'd', 99, 10, -30 * 24 * 60), mk('ghost', 'zzz', 40, 10, 20), mk('ok', 'd', 40, 30, 30),
      ]);
      expect(lanes).toEqual([{ kind: 'deep', overs: [10], avg: null }]);
    });
  });

  describe('estimatesVerdict', () => {
    const three = (kind: 'deep' | 'admin' | 'comms', over: number) => ({ kind, overs: [over, over, over], avg: over });
    it('says which kind carries the overrun and which land on plan', () => {
      const v = estimatesVerdict({ avg: 6, lanes: [three('deep', 12), three('admin', 0)] });
      expect(v.value).toBe('+6 min');
      expect(v.reason).toEqual([{ text: 'Most of that is ' }, { text: 'deep work, which runs 12 min over', strong: true }, { text: '. Admin lands on plan.' }]);
    });

    it('does not say most of it when two kinds overrun equally', () => {
      const v = estimatesVerdict({ avg: 10, lanes: [three('deep', 10), three('comms', 10)] });
      expect(v.reason).toEqual([{ text: 'Tasks ran ' }, { text: '10 minutes longer', strong: true }, { text: ' than planned on average.' }]);
    });

    it('says most of it for a real majority', () => {
      const v = estimatesVerdict({ avg: 8, lanes: [three('deep', 14), { kind: 'comms', overs: [2, 2, 2], avg: 2 }] });
      expect(v.reason[1]).toEqual({ text: 'deep work, which runs 14 min over', strong: true });
    });

    it('never says most of it for a negative average', () => {
      const v = estimatesVerdict({ avg: -5, lanes: [three('deep', -9), three('admin', 0)] });
      expect(v.reason).toEqual([{ text: 'Tasks ran ' }, { text: '5 minutes shorter', strong: true }, { text: ' than planned on average.' }]);
    });

    it('does not name a kind when the overrun sits in one with too few sessions', () => {
      const v = estimatesVerdict({ avg: 12, lanes: [three('deep', 2), { kind: 'comms', overs: [40, 30], avg: null }] });
      expect(v.reason).toEqual([{ text: 'Tasks ran ' }, { text: '12 minutes longer', strong: true }, { text: ' than planned on average.' }]);
    });

    it('states only what is known with one kind', () => {
      const v = estimatesVerdict({ avg: 6, lanes: [three('deep', 6)] });
      expect(v.reason).toEqual([{ text: 'Tasks ran ' }, { text: '6 minutes longer', strong: true }, { text: ' than planned on average.' }]);
    });

    it('states only what is known when no kind has enough sessions', () => {
      const v = estimatesVerdict({ avg: -4, lanes: [{ kind: 'deep', overs: [-4], avg: null }] });
      expect(v.value).toBe('\u22124 min');
      expect(v.reason).toEqual([{ text: 'Tasks ran ' }, { text: '4 minutes shorter', strong: true }, { text: ' than planned on average.' }]);
    });

    it('says about as long as planned when the average is zero', () => {
      expect(estimatesVerdict({ avg: 0, lanes: [three('deep', 0)] })).toEqual({ value: '0 min', reason: [{ text: 'Tasks took about as long as planned.' }] });
    });

    it('says there is nothing to compare with no sessions', () => {
      expect(estimatesVerdict({ avg: null, lanes: [] })).toEqual({ value: '\u2013', reason: [{ text: 'No focus sessions yet, so there is nothing to compare.' }] });
    });
  });

  it('counts the same sessions in the headline and the lanes, leaving out one whose task is gone', () => {
    const sessions = [mk('1', 'd', 40, 30, 0), mk('2', 'd', 40, 30, 30), mk('3', 'd', 40, 30, 60), mk('gone', 'zzz', 130, 30, 90)];
    const est = estimateOver({ now: NOWE, tz: TZ, tasks: tasksE, sessions, days: 14 });
    expect(est).toEqual({ avgOverPlan: 10, sessions: 3 });
    expect(lanesFor(sessions).reduce((n, l) => n + l.overs.length, 0)).toBe(est.sessions);
  });

  describe('todayEffect', () => {
    const lanes = [{ kind: 'deep' as const, overs: [10, 12, 14], avg: 12 }, { kind: 'admin' as const, overs: [1], avg: null }];
    const bl = (taskId: string, h: number, mins: number): PlanBlock => ({ id: `b-${taskId}`, type: 'task', taskId, title: taskId, start: at(h), end: at(h) + mins * MINUTE });

    it('works out what it means for a task left today', () => {
      expect(todayEffect({ lanes, plan: [bl('d', 14, 60)], tasks: tasksE })).toEqual({ taskId: 'd', title: 'Write brief', kind: 'deep', plannedMin: 60, likelyMin: 72 });
    });

    it('adds no average for a kind with too few sessions', () => {
      expect(todayEffect({ lanes, plan: [bl('m', 14, 30)], tasks: tasksE })).toMatchObject({ taskId: 'm', plannedMin: 30, likelyMin: 30 });
    });

    it('prefers the earliest task whose kind has an average', () => {
      expect(todayEffect({ lanes, plan: [bl('m', 9, 30), bl('d', 14, 60)], tasks: tasksE })?.taskId).toBe('d');
    });

    it('counts a task split over several blocks once, with the total', () => {
      expect(todayEffect({ lanes, plan: [bl('d', 14, 30), bl('d', 16, 30)], tasks: tasksE })).toEqual({ taskId: 'd', title: 'Write brief', kind: 'deep', plannedMin: 60, likelyMin: 72 });
    });

    it('returns nothing for today with no such task', () => {
      expect(todayEffect({ lanes, plan: [], tasks: tasksE })).toBeNull();
      expect(todayEffect({ lanes, plan: [bl('d', 14, 60)], tasks: [task('d', { kind: 'deep', status: 'done' })] })).toBeNull();
      expect(todayEffect({ lanes, plan: [{ ...bl('d', 14, 60), type: 'break' }], tasks: tasksE })).toBeNull();
    });
  });

  describe('startText', () => {
    it('says on time within five minutes, early or late otherwise', () => {
      expect(startText({ sessions: 12, medianMin: 2, onTime: 9 })).toEqual({ detail: '9 of 12 within five minutes', value: 'On time' });
      expect(startText({ sessions: 5, medianMin: 8, onTime: 1 })).toEqual({ detail: '1 of 5 within five minutes', value: '8 min late' });
      expect(startText({ sessions: 4, medianMin: -9, onTime: 0 })?.value).toBe('9 min early');
    });
    it('says too few under the minimum, and nothing with no sessions', () => {
      expect(startText({ sessions: 2, medianMin: null, onTime: 1 })).toEqual({ detail: '2 sessions began at a time you set', value: 'Too few to say' });
      expect(startText({ sessions: 0, medianMin: null, onTime: 0 })).toBeNull();
    });
  });

  describe('stackOffsets', () => {
    it('keeps dots that would overlap apart, the same way every time', () => {
      const xs = [100, 100, 103, 160];
      const o = stackOffsets(xs, 10);
      expect(o).toEqual(stackOffsets(xs, 10));
      for (let i = 0; i < xs.length; i++) for (let j = 0; j < i; j++) {
        expect(Math.hypot(xs[i]! - xs[j]!, o[i]! - o[j]!)).toBeGreaterThanOrEqual(10);
      }
      expect(o[0]).toBe(0);
      expect(o[3]).toBe(0);
    });
  });

  it('writes a signed number of minutes', () => {
    expect([signedMin(12), signedMin(0), signedMin(-3)]).toEqual(['+12', '0', '\u22123']);
  });
});

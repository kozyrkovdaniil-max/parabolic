import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MINUTE, type FixedEvent } from '@parabolic/shared';
import type { SqlDriver } from '@parabolic/database';
import { MIGRATIONS, createRepositories, migrate } from '@parabolic/database';
import { nodeDriver } from '../../../packages/database/test/node-driver';
import { attachPersistence, changesBetween, keepWeatherPlace, load, openStorage, type Persistence } from '../src/state/persistence';
import { buildExport } from '../src/state/export';
import { createWeatherStore } from '../src/state/weather';
import { useStore } from '../src/state/store';

const dirs: string[] = [];
const attached: Persistence[] = [];
const tempFile = () => { const d = mkdtempSync(join(tmpdir(), 'parabolic-app-')); dirs.push(d); return join(d, 'app.db'); };
const attach = async (db: SqlDriver) => { const p = await attachPersistence(useStore, db); attached.push(p); return p; };

// The demo world, treated as the person's own data (demo mode is never saved; see the last tests).
const ownData = () => { useStore.getState().reset(); useStore.setState({ demo: false, onboarded: false, toast: null, voiceLang: null }); };
beforeEach(ownData);
afterEach(() => {
  while (attached.length) attached.pop()!.stop();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

/** Closes the app: the store goes back to a fresh launch, and only the file remains. */
const relaunch = () => { while (attached.length) attached.pop()!.stop(); ownData(); };

describe('persistence', () => {
  it('keeps tasks, sessions, decisions, check-ins and settings after a relaunch', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    const s = useStore.getState();
    const task = s.tasks.find(t => t.status === 'todo')!;
    s.complete(task.id);
    s.saveCheckIn({ energy: 30, fatigue: 70, notes: 'short night' });
    s.setWorkday(9 * 60, 17 * 60);
    s.completeOnboarding({ areas: ['Home'], firstTask: 'Water the plants' });
    s.finishSession({ id: 'kept', taskId: task.id, startedAt: s.now - 30 * MINUTE, endedAt: s.now, plannedMin: 30, activeMin: 28, interruptions: 0, outcome: 'done' });
    await p.flush();
    const before = useStore.getState();

    relaunch();
    expect(useStore.getState().onboarded).toBe(false);
    await attach(nodeDriver(file));
    const after = useStore.getState();
    expect(after.onboarded).toBe(true);
    expect(after.tasks.find(t => t.id === task.id)?.status).toBe('done');
    expect(after.tasks.some(t => t.title === 'Water the plants')).toBe(true);
    expect(after.sessions.map(x => x.id)).toContain('kept');
    expect(after.reports.at(-1)).toMatchObject({ energy: 30, fatigue: 70, notes: 'short night' });
    expect(after.settings.workdayStart).toBe(9 * 60);
    expect(after.projects).toEqual(before.projects);
    expect(after.bias).toEqual(before.bias);
    expect([...after.tasks].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...before.tasks].sort((a, b) => a.id.localeCompare(b.id)));
  });

  it('keeps edited, dropped and undone goals after a relaunch (PAR-158)', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    const st = () => useStore.getState();
    const add = (title: string) => st().addMilestone({ title, doneWhen: 'Sent', projectId: 'polymath', deadline: st().now + 9 * 24 * 60 * MINUTE, importance: 65 });
    const [edited, dropped, unedited, undropped] = [add('A'), add('B'), add('C'), add('D')];
    await p.flush();
    st().editMilestone(edited, { title: 'A2', doneWhen: 'Read', deadline: null, importance: 90 });
    st().dropMilestone(dropped);
    st().editMilestone(unedited, { title: 'C2', doneWhen: 'Sent', deadline: null, importance: 65 });
    await p.flush();
    st().toast?.undo?.();
    st().dropMilestone(undropped);
    await p.flush();
    st().toast?.undo?.();
    await p.flush();
    const before = st().milestones;

    relaunch();
    await attach(nodeDriver(file));
    const byId = (id: string) => st().milestones.find(m => m.id === id);
    expect(byId(edited)).toMatchObject({ title: 'A2', doneWhen: 'Read', importance: 90, status: 'open' });
    expect(byId(edited)).not.toHaveProperty('deadline');
    expect(byId(dropped)?.status).toBe('dropped');
    expect(byId(unedited)).toEqual(before.find(m => m.id === unedited));
    expect(byId(unedited)?.title).toBe('C');
    expect(byId(undropped)?.status).toBe('open');
  });

  it('keeps the voice language after a relaunch, and forgets it on delete', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    useStore.getState().setVoiceLang('ru');
    await p.flush();

    relaunch();
    const again = await attach(nodeDriver(file));
    expect(useStore.getState().voiceLang).toBe('ru');
    expect(JSON.stringify(buildExport(useStore.getState(), useStore.getState().now, 'UTC'))).not.toContain('voiceLang');
    await again.wipe();
    expect(useStore.getState().voiceLang).toBeNull();
  });

  it('reads a broken voice language as not chosen', async () => {
    const file = tempFile();
    const db = nodeDriver(file);
    const p = await attach(db);
    useStore.getState().setVoiceLang('ru');
    await p.flush();
    await db.run(`UPDATE meta SET value = '"fr"' WHERE key = 'voiceLang'`);
    expect((await load(db))?.voiceLang).toBeNull();
  });

  it('keeps the person’s own time blocks but reads calendar events fresh', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    const now = useStore.getState().now;
    const block: FixedEvent = { id: 'mine', title: 'Gym', start: now + 60 * MINUTE, end: now + 120 * MINUTE, source: 'parabolic', kind: 'personal' } as FixedEvent;
    useStore.getState().addEvent(block);
    await p.flush();
    const calendar = useStore.getState().events.filter(e => e.source !== 'parabolic').length;

    relaunch();
    await attach(nodeDriver(file));
    const events = useStore.getState().events;
    expect(events.filter(e => e.id === 'mine')).toEqual([block]);
    expect(events.filter(e => e.source !== 'parabolic')).toHaveLength(calendar);
  });

  it('undoes a change it could not save, and says so', async () => {
    const real = nodeDriver();
    let broken = false;
    const flaky: SqlDriver = {
      ...real,
      run: (sql, params) => (broken ? Promise.reject(new Error('disk full')) : real.run(sql, params)),
      transaction: work => real.transaction(() => work(flaky)),
    };
    const p = await attach(flaky);
    const id = useStore.getState().tasks.find(t => t.status === 'todo')!.id;

    broken = true;
    useStore.getState().complete(id);
    expect(useStore.getState().tasks.find(t => t.id === id)?.status).toBe('done');
    await p.flush();
    broken = false;
    expect(useStore.getState().tasks.find(t => t.id === id)?.status).toBe('todo');
    expect(useStore.getState().toast?.message).toMatch(/undone/);
  });

  it('keeps a change made while it reloads after a failed write', async () => {
    const real = nodeDriver();
    let broken = false;
    let onRead: (() => void) | null = null;
    const flaky: SqlDriver = {
      ...real,
      run: (sql, params) => (broken ? Promise.reject(new Error('disk full')) : real.run(sql, params)),
      all: async (sql, params) => { const f = onRead; onRead = null; f?.(); return real.all(sql, params); },
      transaction: work => real.transaction(() => work(flaky)),
    };
    const p = await attach(flaky);
    const [a, b] = useStore.getState().tasks.filter(t => t.status === 'todo').map(t => t.id);
    broken = true;
    useStore.getState().complete(a!);
    onRead = () => { broken = false; useStore.getState().complete(b!); };
    await p.flush();
    const status = (id: string) => useStore.getState().tasks.find(t => t.id === id)?.status;
    expect([status(a!), status(b!)]).toEqual(['todo', 'done']);
    expect((await load(real))?.tasks?.find(t => t.id === b)?.status).toBe('done');
  });

  it('does not keep a consent in force that could not be saved', async () => {
    const real = nodeDriver();
    let broken = false;
    const flaky: SqlDriver = {
      ...real,
      run: (sql, params) => (broken ? Promise.reject(new Error('disk full')) : real.run(sql, params)),
      transaction: work => real.transaction(() => work(flaky)),
    };
    useStore.setState({ healthConsent: null });
    const p = await attach(flaky);
    broken = true;
    useStore.getState().connectHealth(1);
    expect(useStore.getState().healthConsent).not.toBeNull();
    await p.flush();
    expect(useStore.getState().healthConsent).toBeNull();
  });

  it('writes nothing for state that is not kept', () => {
    const s = useStore.getState();
    const next = { ...s, now: s.now + MINUTE, skipped: ['x'], toast: { id: 1, message: 'hi' }, samples: [] };
    const c = changesBetween(s, next);
    expect(Object.values(c.docs).every(d => !d!.upserts.length && !d!.removes.length)).toBe(true);
    expect(c.meta).toEqual({});
  });

  it('saves nothing done in demo mode, and brings the person’s data back after it', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    const mine = useStore.getState().tasks.find(t => t.status === 'todo')!;
    useStore.getState().setDemo(true);
    expect(useStore.getState().demo).toBe(true);
    useStore.getState().complete(useStore.getState().tasks.find(t => t.status === 'todo')!.id);
    useStore.getState().saveCheckIn({ energy: 10 });
    await p.flush();
    useStore.getState().setDemo(false);
    await p.flush();
    const back = useStore.getState();
    expect(back.demo).toBe(false);
    expect(back.tasks.find(t => t.id === mine.id)?.status).toBe('todo');
    expect(back.reports.some(r => r.energy === 10)).toBe(false);
  });
});

describe('the daily estimate record', () => {
  it('is not overwritten when demo mode is turned off before the saved data is back', async () => {
    const { recordTodaysEstimate } = await import('../src/state/estimate-days');
    const { createCapacityModel } = await import('@parabolic/scheduler');
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    const saved = { id: '1970-01-01', date: '1970-01-01', day: 1, readiness: 61, estimateAt10: 63, plannedCount: 5 };
    useStore.setState({ onboarded: true, storage: 'encrypted', healthReadAt: Date.now(), calendarReadAt: Date.now(), estimateDays: [saved] });
    await p.flush();

    useStore.getState().setDemo(true);
    useStore.getState().setDemo(false);
    // The gap: demo is off, the store is empty and the database has not been read back yet.
    const s = useStore.getState();
    expect(s.estimateDays).toEqual([]);
    const input = {
      now: s.now, settings: s.settings, tasks: [], events: [],
      capacity: createCapacityModel({ samples: [], reports: [], events: [], settings: s.settings, asOf: s.now }),
    };
    useStore.setState({ onboarded: true, healthReadAt: Date.now(), calendarReadAt: Date.now() });
    recordTodaysEstimate(input, 0);
    expect(useStore.getState().estimateDays).toEqual([]);

    await p.flush();
    expect(useStore.getState().estimateDays).toEqual([saved]);
    recordTodaysEstimate(input, 0);
    expect(useStore.getState().estimateDays.find(e => e.id === '1970-01-01')).toEqual(saved);
  });
});

describe('first launch', () => {
  it('starts empty, outside demo mode, with health signals off', async () => {
    vi.resetModules();
    const { useStore: fresh } = await import('../src/state/store');
    const s = fresh.getState();
    expect(s.demo).toBe(false);
    expect(s.tasks).toEqual([]);
    expect(s.projects).toEqual([]);
    expect(s.events).toEqual([]);
    expect(s.samples).toEqual([]);
    expect(s.reports).toEqual([]);
    expect(s.settings.adaptToHealth).toBe(false);
    expect(s.onboarded).toBe(false);
  });
});

describe('chart hold hint', () => {
  it('keeps that a chart has been held after a relaunch', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    expect(useStore.getState().chartHoldSeen).toBe(false);
    useStore.getState().setChartHoldSeen();
    await p.flush();
    relaunch();
    await attach(nodeDriver(file));
    expect(useStore.getState().chartHoldSeen).toBe(true);
  });

  it('shows the hint again after the person deletes everything', () => {
    useStore.getState().setChartHoldSeen();
    expect(useStore.getState().chartHoldSeen).toBe(true);
    useStore.getState().wipe();
    expect(useStore.getState().chartHoldSeen).toBe(false);
  });
});

describe('goals, plan proposals and the agent log', () => {
  const milestone = { id: 'g1', projectId: 'polymath', title: 'Launch', doneWhen: 'Sent', importance: 70, status: 'open' as const, createdAt: 1 };
  const proposal = { id: 'plan-r1', milestoneId: 'g1', createdAt: 2, source: { provider: 'scripted' as const, model: 'm' }, taskIds: [], draft: { summary: 's', questions: [], tasks: [] } };
  const event = { id: 'e1', at: 3, runId: 'r1', type: 'plan.proposed' as const, proposalId: 'plan-r1', taskCount: 0 };

  it('are empty in the demo world', () => {
    useStore.getState().reset();
    const s = useStore.getState();
    expect([s.milestones, s.planProposals, s.agentEvents]).toEqual([[], [], []]);
  });

  it('are kept after the app is killed and opened again', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    useStore.setState({ milestones: [milestone], planProposals: [proposal], agentEvents: [event] });
    await p.flush();

    relaunch();
    expect(useStore.getState().milestones).toEqual([]);
    await attach(nodeDriver(file));
    const s = useStore.getState();
    expect(s.milestones).toEqual([milestone]);
    expect(s.planProposals).toEqual([proposal]);
    expect(s.agentEvents).toEqual([event]);
  });

  it('are read back by load and written by changesBetween only when they change', async () => {
    const db = nodeDriver();
    const p = await attach(db);
    useStore.setState({ milestones: [milestone] });
    await p.flush();
    expect((await load(db))?.milestones).toEqual([milestone]);
    const s = useStore.getState();
    expect(changesBetween(s, s).docs.milestones).toEqual({ upserts: [], removes: [] });
  });

  it('are not written in demo mode', async () => {
    const db = nodeDriver();
    const p = await attach(db);
    useStore.getState().setDemo(true);
    useStore.setState({ milestones: [milestone], planProposals: [proposal], agentEvents: [event] });
    await p.flush();
    const repos = createRepositories(db);
    expect(await repos.milestones.list()).toEqual([]);
    expect(await repos.planProposals.list()).toEqual([]);
    expect(await repos.agentEvents.list()).toEqual([]);
  });
});

describe('an open focus session', () => {
  const st = () => useStore.getState();
  const open = () => {
    const t = st().tasks.find(x => x.status === 'todo')!;
    return { taskId: t.id, startedAt: st().now, plannedMin: 50, activeMs: 12 * MINUTE, runningSince: null, interruptions: 1, capacityAtStart: 60 };
  };

  it('is back after a relaunch, with its minutes', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    const a = open();
    st().setActiveFocus(a);
    await p.flush();
    relaunch();
    expect(st().activeFocus).toBeNull();
    await attach(nodeDriver(file));
    expect(st().activeFocus).toEqual(a);
  });

  it('stays cleared after a relaunch once finished, discarded, deleted or wiped', async () => {
    const clears: ((taskId: string, p: Persistence) => unknown)[] = [
      id => st().finishSession({ id: 'f', taskId: id, startedAt: st().now, endedAt: st().now, plannedMin: 50, activeMin: 12, interruptions: 1, outcome: 'partial' }),
      () => st().setActiveFocus(null),
      id => st().deleteTask(id),
      (_, p) => p.wipe(),
    ];
    for (const clear of clears) {
      const file = tempFile();
      const p = await attach(nodeDriver(file));
      const a = open();
      st().setActiveFocus(a);
      await p.flush();
      await clear(a.taskId, p);
      await p.flush();
      relaunch();
      await attach(nodeDriver(file));
      expect(st().activeFocus).toBeNull();
      relaunch();
    }
  });

  it('is cleared on load when its task is done or gone', async () => {
    for (const status of ['done', 'gone'] as const) {
      const file = tempFile();
      const p = await attach(nodeDriver(file));
      const a = open();
      st().setActiveFocus(a);
      useStore.setState({ tasks: status === 'done' ? st().tasks.map(t => (t.id === a.taskId ? { ...t, status } : t)) : st().tasks.filter(t => t.id !== a.taskId) });
      await p.flush();
      relaunch();
      await attach(nodeDriver(file));
      expect(st().activeFocus).toBeNull();
      relaunch();
    }
  });

  it('is ignored, not fatal, when the saved value is broken', async () => {
    for (const raw of ['{"taskId":"a"}', '"old"', '{not json']) {
      const file = tempFile();
      const db = nodeDriver(file);
      const p = await attach(db);
      st().setName('Kept');
      await p.flush();
      await db.run("INSERT INTO meta (key, value) VALUES ('activeFocus', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [raw]);
      relaunch();
      await attach(nodeDriver(file));
      expect(st().name).toBe('Kept');
      expect(st().activeFocus).toBeNull();
      relaunch();
    }
  });

  it('is not written in demo mode, and the saved one comes back after it', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    const a = open();
    st().setActiveFocus(a);
    await p.flush();
    st().setDemo(true);
    expect(st().activeFocus).toBeNull();
    st().setActiveFocus({ ...a, activeMs: 40 * MINUTE });
    await p.flush();
    st().setDemo(false);
    await p.flush();
    expect(st().activeFocus).toEqual(a);
  });
});

describe('opening', () => {
  const st = () => useStore.getState();
  const rows = (db: SqlDriver) => db.all<{ data: string }>("SELECT data FROM tasks WHERE id = 'torn'");
  beforeEach(() => useStore.setState({ storage: 'loading', storageProblem: null, unreadable: 0, weatherPlace: null }));

  it('loads the rest when one row is broken, counts it and leaves it in the database', async () => {
    const file = tempFile();
    const p = await attach(nodeDriver(file));
    st().setName('Kept');
    await p.flush();
    const count = st().tasks.length;
    const db = nodeDriver(file);
    await db.run("INSERT INTO tasks (id, data) VALUES ('torn', '{torn')");
    relaunch();
    const again = await openStorage(useStore, async () => db);
    attached.push(again!.p);
    expect(st()).toMatchObject({ unreadable: 1, name: 'Kept' });
    expect(st().tasks).toHaveLength(count);
    st().complete(st().tasks.find(t => t.status === 'todo')!.id);
    await again!.p.flush();
    expect((await rows(db)).map(r => r.data)).toEqual(['{torn']);
  });

  it('does not fail on an unreadable setting, and keeps the row', async () => {
    const db = nodeDriver();
    const p = await attach(db);
    st().setName('Kept');
    await p.flush();
    p.stop();
    for (const key of ['settings', 'bias']) await db.run("UPDATE meta SET value = '{torn' WHERE key = ?", [key]);
    ownData();
    const again = await attach(db);
    expect(st()).toMatchObject({ unreadable: 2, name: 'Kept' });
    expect(await db.all("SELECT key FROM meta WHERE value = '{torn'")).toHaveLength(2);
    // Writing that setting again keeps a copy of what could not be read.
    st().setWorkday(9 * 60, 17 * 60);
    await again.flush();
    expect(await createRepositories(db).meta.get('unreadable:meta:settings')).toBe('{torn');
    expect((await load(db))?.settings?.workdayStart).toBe(9 * 60);
  });

  it('never takes a database that holds records for a new one', async () => {
    const db = nodeDriver();
    const p = await attach(db);
    st().setName('Kept');
    await p.flush();
    p.stop();
    await db.run("DELETE FROM meta WHERE key = 'settings'");
    useStore.setState({ tasks: [], name: '' });
    await attach(db);
    expect(st().name).toBe('Kept');
    expect(st().tasks.length).toBeGreaterThan(0);
  });

  it('is blocked, not memory, when the database cannot open, and writes nothing', async () => {
    const tasks = st().tasks;
    expect(await openStorage(useStore, async () => { throw new Error('locked'); })).toBeNull();
    expect(st()).toMatchObject({ storage: 'blocked', storageProblem: 'open' });
    expect(st().tasks).toBe(tasks);
  });

  it('says when the data is from a newer app, or cannot be encrypted, and closes what it opened', async () => {
    const db = nodeDriver();
    await migrate(db, [...MIGRATIONS, 'SELECT 1']);
    const run = vi.spyOn(db, 'run');
    const exec = vi.spyOn(db, 'exec');
    const close = vi.fn(async () => undefined);
    expect(await openStorage(useStore, async () => Object.assign(db, { close }))).toBeNull();
    expect(st()).toMatchObject({ storage: 'blocked', storageProblem: 'newer' });
    expect([run.mock.calls.length, exec.mock.calls.length, close.mock.calls.length]).toEqual([0, 0, 1]);
    await openStorage(useStore, async () => { throw Object.assign(new Error('no cipher'), { name: 'NotEncryptedError' }); });
    expect(st().storageProblem).toBe('unencrypted');
  });

  it('opens on a second try', async () => {
    const file = tempFile();
    await openStorage(useStore, async () => { throw new Error('busy'); });
    const opened = await openStorage(useStore, async () => nodeDriver(file));
    attached.push(opened!.p);
    expect(st()).toMatchObject({ storage: 'encrypted', storageProblem: null });
  });

  it('closes an opening that is no longer the current one, and leaves the store alone', async () => {
    const before = st();
    const close = vi.fn(async () => undefined);
    expect(await openStorage(useStore, async () => Object.assign(nodeDriver(), { close }), () => false)).toBeNull();
    expect(await openStorage(useStore, async () => { throw new Error('late'); }, () => false)).toBeNull();
    expect(close).toHaveBeenCalledTimes(1);
    expect(st()).toBe(before);
  });
});

describe('the weather city', () => {
  const provider = { id: 'none', search: async () => [], forecast: async () => { throw new Error('offline'); } };
  const place = { name: 'Bari', lat: 41.1, lon: 16.9 };

  it('is saved with the rest and follows the store both ways', async () => {
    const file = tempFile();
    const db = nodeDriver(file);
    await migrate(db);
    await createRepositories(db).meta.set('settings', useStore.getState().settings);
    await createRepositories(db).meta.set('weatherPlace', place);
    useStore.setState({ weatherPlace: null });
    const weather = createWeatherStore(provider);
    const p = await attach(db);
    const stop = keepWeatherPlace(useStore, weather);
    expect(weather.getState().place).toEqual(place);

    await weather.getState().setPlace({ ...place, name: 'Lecce' });
    await p.flush();
    expect((await load(db))?.weatherPlace?.name).toBe('Lecce');
    useStore.setState({ weatherPlace: null });
    await p.flush();
    expect(weather.getState().place).toBeNull();
    expect((await load(db))?.weatherPlace).toBeNull();
    stop();
  });
});

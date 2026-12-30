import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRepositories, migrate } from '@parabolic/database';
import { nodeDriver } from '../../../packages/database/test/node-driver';
import { needsSetup } from '../src/state/onboarding';
import { openStorage, type Persistence } from '../src/state/persistence';
import { useStore } from '../src/state/store';
import { DEFAULT_SETTINGS, fromWall } from '@parabolic/shared';
import { createCapacityModel, dailyBudget, energyCurve, lowCapacityAdjustments, planDays, rankNow, type EngineInput } from '@parabolic/scheduler';
import { buildActivity } from '../src/state/activity';
import { dayStats, estimateOver } from '../src/state/insights';
import { dueAndWaiting } from '../src/state/vertical-home';

const TZ = 'Europe/Rome';
const NOW = fromWall(2026, 11, 2, 9, 15, TZ);
const settings = { ...DEFAULT_SETTINGS, timeZone: TZ, adaptToHealth: false };
const input: EngineInput = {
  now: NOW, settings, tasks: [], events: [],
  capacity: createCapacityModel({ samples: [], reports: [], events: [], settings, asOf: NOW }),
  projectName: () => undefined,
};

describe('a first launch with nothing in it', () => {
  it('ranks and plans nothing, and proposes nothing', () => {
    expect(rankNow(input).ranked).toEqual([]);
    expect(planDays(input, 2).flat().filter(b => b.taskId != null)).toEqual([]);
    expect(lowCapacityAdjustments(input)).toEqual([]);
  });

  it('still has a neutral capacity, low confidence, and a day shape', () => {
    const c = input.capacity.at(NOW);
    expect(c.confidence).toBe('low');
    expect(c.missing).toContain('energy check-in');
    expect(energyCurve(input.capacity, NOW, TZ).points.length).toBeGreaterThan(0);
    expect(dailyBudget(c.readiness)).toBeGreaterThan(0);
  });

  it('shows only the check-in prompt on Home, and empty stats', () => {
    expect(buildActivity({ now: NOW, tz: TZ, tasks: [], sessions: [], recs: [], pending: [], events: [], reports: [] }).map(i => i.kind)).toEqual(['checkin']);
    expect(dayStats({ day: NOW, tz: TZ, tasks: [], sessions: [], recs: [] })).toBeDefined();
    expect(estimateOver({ now: NOW, tz: TZ, tasks: [], sessions: [], days: 14 })).toEqual({ avgOverPlan: null, sessions: 0 });
    expect(dueAndWaiting({ now: NOW, tz: TZ, tasks: [] })).toEqual({ due: [], waiting: [] });
  });
});

describe('counting a phone as set up, after its data has loaded', () => {
  const dirs: string[] = [];
  const attached: Persistence[] = [];
  const tempFile = () => { const d = mkdtempSync(join(tmpdir(), 'parabolic-first-')); dirs.push(d); return join(d, 'app.db'); };
  const fresh = () => useStore.setState(useStore.getInitialState(), true);
  const open = async (file: string) => {
    const opened = await openStorage(useStore, async () => nodeDriver(file));
    if (opened) attached.push(opened.p);
    return opened;
  };
  const savedFlag = async (file: string) => {
    const db = nodeDriver(file);
    await migrate(db);
    return createRepositories(db).meta.get<boolean>('onboarded');
  };
  beforeEach(fresh);
  afterEach(() => {
    while (attached.length) attached.pop()!.stop();
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
    fresh();
  });

  it('marks a phone that already has an objective, and saves that once', async () => {
    const file = tempFile();
    const first = await open(file);
    useStore.setState({ projects: [{ id: 'area-home', name: 'Home', goal: '' }] });
    await first!.p.flush();
    attached.pop()!.stop();
    fresh();
    expect(await savedFlag(file)).toBe(false);

    let marked = 0;
    const stop = useStore.subscribe((next, prev) => {
      if (next.onboarded === prev.onboarded) return;
      marked++;
      expect(next.dataLoaded).toBe(true);
      expect(next.storage).toBe('encrypted');
    });
    const again = await open(file);
    await again!.p.flush();
    stop();
    expect(marked).toBe(1);
    expect(useStore.getState().onboarded).toBe(true);
    expect(await savedFlag(file)).toBe(true);
  });

  it('leaves an empty phone to be set up', async () => {
    const opened = await open(tempFile());
    await opened!.p.flush();
    expect(useStore.getState().onboarded).toBe(false);
    expect(needsSetup(useStore.getState())).toBe(true);
  });

  it('marks nothing while the data cannot be opened, and never shows setup then', async () => {
    useStore.setState({ projects: [{ id: 'area-home', name: 'Home', goal: '' }] });
    await openStorage(useStore, async () => { throw new Error('no'); });
    useStore.getState().markSetUp();
    expect(useStore.getState().onboarded).toBe(false);
    useStore.setState({ projects: [], storage: 'memory' });
    useStore.getState().markSetUp();
    expect(useStore.getState().onboarded).toBe(false);
    expect(needsSetup(useStore.getState())).toBe(false);
  });

  it('counts an imported backup as set up, even an empty one', () => {
    useStore.setState({ storage: 'encrypted' });
    const s = useStore.getState();
    s.restoreBackup({
      tasks: [], sessions: [], reports: [], recommendations: [], projects: [], events: [], estimateDays: [], milestones: [], planProposals: [], agentEvents: [],
      settings: s.settings, bias: s.bias, lateAccepted: [], name: '', weatherPlace: null,
    });
    expect(useStore.getState().onboarded).toBe(true);
  });
});

/**
 * Keeps the store and the encrypted database in step (PAR-009). Store actions stay synchronous; every change to
 * what is kept is written in one transaction, in order. If a write fails, the store is reloaded from the database,
 * which holds exactly what was saved, and a toast says the change was undone.
 *
 * Kept: tasks, sessions, check-ins, decisions, estimate days, goals, plan proposals, the agent log, projects, the person's own time blocks and their settings.
 * Not kept: calendar events and health readings, which come from their providers on every launch, and anything
 * done in demo mode. Turning demo mode off reloads the person's own data.
 */
import type { StoreApi } from 'zustand';
import { DOC_TABLES, MIGRATIONS, applyChanges, clearAll, createRepositories, diffById, isEmpty, migrate, schemaVersion, type Changes, type SqlDriver } from '@parabolic/database';
import type { FixedEvent } from '@parabolic/shared';
import type { Place } from '../weather/types';
import { isVoiceLang } from '../voice/language';
import { readActiveFocus } from './active-focus';
import { readPlace } from './import';
import { readRepeatTimes } from './repeat';
import type { AppStore, StorageProblem } from './store';

/** Settings-like values saved under their own key, compared by identity. */
export const META_KEYS = ['settings', 'bias', 'lastProjectId', 'onboarded', 'calendarIds', 'healthConsent', 'lateAccepted', 'name', 'timelineView', 'showEnergy', 'chartHoldSeen', 'recentSearches', 'activeFocus', 'weatherPlace', 'repeatTimes', 'voiceLang'] as const;
type MetaKey = (typeof META_KEYS)[number];
export type Kept = Pick<AppStore, 'tasks' | 'sessions' | 'reports' | 'recommendations' | 'projects' | 'events' | 'estimateDays' | 'milestones' | 'planProposals' | 'agentEvents' | MetaKey>;

const own = (events: FixedEvent[]) => events.filter(e => e.source === 'parabolic');

/** The writes that take the database from `prev` to `next`. Pure. */
export function changesBetween(prev: Kept, next: Kept): Changes {
  const meta: Record<string, unknown> = {};
  for (const k of META_KEYS) if (prev[k] !== next[k]) meta[k] = next[k] ?? null;
  return {
    docs: {
      tasks: diffById(prev.tasks, next.tasks),
      sessions: diffById(prev.sessions, next.sessions),
      reports: diffById(prev.reports, next.reports),
      recommendations: diffById(prev.recommendations, next.recommendations),
      projects: diffById(prev.projects, next.projects),
      events: prev.events === next.events ? { upserts: [], removes: [] } : diffById(own(prev.events), own(next.events)),
      estimate_days: diffById(prev.estimateDays, next.estimateDays),
      milestones: diffById(prev.milestones, next.milestones),
      plan_proposals: diffById(prev.planProposals, next.planProposals),
      agent_events: diffById(prev.agentEvents, next.agentEvents),
    },
    meta,
  };
}

/** Everything kept, as writes onto an empty database. */
export function everything(s: Kept): Changes {
  const empty = { ...s, tasks: [], sessions: [], reports: [], recommendations: [], projects: [], events: [], estimateDays: [], milestones: [], planProposals: [], agentEvents: [] } as Kept;
  const c = changesBetween(empty, s);
  for (const k of META_KEYS) c.meta[k] = s[k] ?? null;
  return c;
}

/** What was saved, and how many stored rows could not be read. Those stay in the database. */
export type Loaded = Partial<Kept> & { unreadable: number };

/** A database has been written once it holds its settings row or any record, readable or not. */
async function written(db: SqlDriver): Promise<boolean> {
  const sql = ["SELECT 1 FROM meta WHERE key = 'settings'", ...DOC_TABLES.map(t => `SELECT 1 FROM ${t}`)].join(' UNION ALL ');
  return (await db.all(`${sql} LIMIT 1`)).length > 0;
}

/** Reads what was saved, or null for a database that has never been written. */
export async function load(db: SqlDriver): Promise<Loaded | null> {
  const repos = createRepositories(db);
  // The open session is only working state: text that is not even JSON is dropped rather than failing the load.
  // Read first, so an ordinary load writes nothing: it also runs to recover from a failed write.
  const broken = await db.all("SELECT key FROM meta WHERE key = 'activeFocus' AND NOT json_valid(value)");
  if (broken.length) await db.run("DELETE FROM meta WHERE key = 'activeFocus'");
  if (!(await written(db))) return null;
  const meta = await repos.meta.all();
  const [bad] = await db.all<{ n: number }>('SELECT count(*) AS n FROM meta WHERE NOT json_valid(value)');
  const read = await Promise.all([
    repos.tasks.listReadable(), repos.sessions.listReadable(), repos.reports.listReadable(), repos.recommendations.listReadable(), repos.projects.listReadable(),
    repos.events.listReadable(), repos.estimateDays.listReadable(), repos.milestones.listReadable(), repos.planProposals.listReadable(), repos.agentEvents.listReadable(),
  ]);
  const [tasks, sessions, reports, recommendations, projects, events, estimateDays, milestones, planProposals, agentEvents] = read;
  const out: Loaded = {
    tasks: tasks.items, sessions: sessions.items, reports: reports.items, recommendations: recommendations.items, projects: projects.items, events: events.items,
    estimateDays: estimateDays.items, milestones: milestones.items, planProposals: planProposals.items, agentEvents: agentEvents.items,
    unreadable: read.reduce((n, r) => n + r.unreadable, bad?.n ?? 0),
  };
  // An empty value (saved as null) is left out so the store keeps its own default.
  for (const k of META_KEYS) {
    // Null is set too, so reloading after a failed write does not keep a session or a city that was never saved.
    if (k === 'activeFocus') {
      out.activeFocus = readActiveFocus(meta[k]);
      continue;
    }
    if (k === 'weatherPlace') {
      out.weatherPlace = readPlace(meta[k]);
      continue;
    }
    if (k === 'repeatTimes') {
      out.repeatTimes = readRepeatTimes(meta[k]);
      continue;
    }
    if (k === 'voiceLang') {
      out.voiceLang = isVoiceLang(meta[k]) ? meta[k] : null;
      continue;
    }
    // Nothing saved means none, also after a failed write: a consent that was never saved must not stay in force.
    if (k === 'healthConsent' || k === 'calendarIds') {
      (out as unknown as Record<string, unknown>)[k] = meta[k] ?? null;
      continue;
    }
    if (meta[k] != null) (out as unknown as Record<string, unknown>)[k] = meta[k];
  }
  return out;
}

export interface Persistence {
  /** Resolves when every write so far has finished (or failed and been rolled back). */
  flush(): Promise<void>;
  /** Empties the database and the store, after any pending writes, then saves the fresh first-launch state. */
  wipe(): Promise<void>;
  stop(): void;
}

/**
 * Migrates, then either loads the saved state into the store or saves the current (first-launch) state,
 * and from then on writes every change.
 */
export async function attachPersistence(store: StoreApi<AppStore>, db: SqlDriver): Promise<Persistence> {
  await migrate(db);
  let quiet = false; // true while the store is being filled from the database
  const show = (saved: Loaded | null) => {
    quiet = true;
    try {
      if (saved) store.getState().hydrate(saved);
      store.getState().setDataLoaded(true);
    } finally { quiet = false; }
  };
  const first = await load(db);
  show(first);
  if (!first) {
    let at = store.getState();
    await applyChanges(db, everything(at));
    // What was changed during that write is saved too.
    for (let c; !store.getState().demo && !isEmpty(c = changesBetween(at, store.getState()));) {
      at = store.getState();
      await applyChanges(db, c);
    }
  }

  /** Fills the store again. False when the person changed something meanwhile: that is queued to be saved, not lost here. */
  const refill = async (): Promise<boolean> => {
    const at = store.getState();
    const saved = await load(db);
    if (store.getState().demo || !isEmpty(changesBetween(at, store.getState()))) return false;
    show(saved);
    return true;
  };

  let queue: Promise<void> = Promise.resolve();
  let failed = false;
  /** Reloads once every write so far has landed, and again after any made during the reload, so both sides end the same. */
  const reload = (done?: () => void) => {
    queue = queue.then(refill).then(filled => {
      if (!filled && !store.getState().demo) reload(done);
      else { failed = false; done?.(); }
    }, () => { failed = false; });
  };
  const unsubscribe = store.subscribe((next, prev) => {
    if (quiet || next.demo) return;
    if (prev.demo) { reload(); return; }
    const c = changesBetween(prev, next);
    if (isEmpty(c)) return;
    queue = queue.then(() => applyChanges(db, c)).catch(() => {
      if (failed) return;
      failed = true;
      // Later writes may still land; reload once they have, so the store matches what was saved.
      queueMicrotask(() => reload(() => store.getState().showToast('Couldn’t save that change, so it was undone.')));
    });
  });
  return {
    async flush() { for (let last; last !== queue;) { last = queue; await queue; } },
    wipe() {
      const done = queue.then(async () => {
        await clearAll(db);
        quiet = true;
        try { store.getState().wipe(); store.getState().setDataLoaded(true); } finally { quiet = false; }
        // Saved like a first launch, so what the person sets up next is loaded on the next launch.
        await applyChanges(db, everything(store.getState()));
      });
      queue = done.catch(() => undefined);
      return done;
    },
    stop: unsubscribe,
  };
}

/** A driver that may hold a connection to release before trying again. */
export type Openable = SqlDriver & { close?(): void | Promise<void> };

/**
 * Opens the database and attaches persistence. A failure leaves the store `blocked`, never an empty app that looks
 * normal: nothing is read or written until the person tries again or chooses to go on without saving. An opening that
 * is no longer the current one closes its connection and leaves the store alone.
 */
export async function openStorage(store: StoreApi<AppStore>, open: () => Promise<Openable>, isCurrent: () => boolean = () => true): Promise<{ p: Persistence; db: SqlDriver } | null> {
  let db: Openable | undefined;
  let problem: StorageProblem = 'open';
  try {
    db = await open();
    if (!isCurrent()) { await db.close?.(); return null; }
    if ((await schemaVersion(db)) > MIGRATIONS.length) problem = 'newer';
    const p = await attachPersistence(store, db);
    if (!isCurrent()) { p.stop(); await p.flush(); await db.close?.(); return null; }
    store.getState().setStorage('encrypted');
    // After the load and after saving starts, so the flag is written like any other change.
    store.getState().markSetUp();
    return { p, db };
  } catch (e) {
    if (e instanceof Error && e.name === 'NotEncryptedError') problem = 'unencrypted';
    try { await db?.close?.(); } catch { /* A connection that will not close changes nothing here. */ }
    if (isCurrent()) store.getState().setBlocked(problem);
    return null;
  }
}

/** The forecast store holds the city the screens use; the app store holds the one that is saved. This keeps them one. */
export function keepWeatherPlace(store: StoreApi<AppStore>, weather: StoreApi<{ place: Place | null; setPlace(p: Place | null): Promise<void> }>): () => void {
  const toWeather = (place: Place | null) => { if (weather.getState().place !== place) void weather.getState().setPlace(place); };
  const saved = store.getState().weatherPlace;
  if (saved) toWeather(saved);
  const a = weather.subscribe((next, prev) => {
    if (next.place !== prev.place && store.getState().weatherPlace !== next.place) store.setState({ weatherPlace: next.place });
  });
  const b = store.subscribe((next, prev) => { if (next.weatherPlace !== prev.weatherPlace) toWeather(next.weatherPlace); });
  return () => { a(); b(); };
}

/**
 * App state. Every mutation goes through an action here; `persistence.ts` watches the store and writes each change
 * to the encrypted database, so actions stay synchronous and persistence lives in one place.
 */
import { create } from 'zustand';
import { DEFAULT_MONTHLY_LIMIT_USD } from '@parabolic/agent';
import type { Scenario } from '@parabolic/fixtures';
import {
  NEUTRAL_BIAS, applySession, constantCapacity, decide, decideDeadlineConflict, placementConflicts, slotAt,
  type DeadlineConflict, type EstimateBias,
} from '@parabolic/scheduler';
import { focusElapsedMs, liveFocus, type ActiveFocus } from './active-focus';
import { recordCheckIn, type CheckInInput } from './check-in';
import { missedTasks } from './day-review';
import { demoSource } from './demo';
import { deviceTimeZone } from './device-time-zone';
import { agentSlice, recordSessionVerification, type AgentActions } from './agent';
import { buildOnboarding, newProjectId } from './onboarding';
import { stem, timesAfter, withNextOccurrence, type RepeatTimes } from './repeat';
import { applyEdit, editProblem, withoutTask, type TaskEdit } from './task-edit';
import { whyNotMovable, type Fingerprint } from './voice-action';
import type { ImportData } from './import';
import type { Kept, Loaded } from './persistence';
import type { Place } from '../weather/types';
import type { VoiceLang } from '../voice/language';
import type { TimelineView } from './timeline';
import type { PageIndex } from '../components/pages';
import {
  DEFAULT_SETTINGS, MINUTE, atMinuteOfDay, dayDiff, formatDuration, repeatLabel, minuteOfDay, startOfDay,
  type EngineSettings, type FixedEvent, type FocusSession, type HealthSample, type Id, type Instant, type Project, type Recommendation,
  type AgentEvent, type Consent, type EstimateDay, type Milestone, type PlanProposal, type SubjectiveReport, type Task,
} from '@parabolic/shared';

export { deviceTimeZone };

/** `device` follows the phone's clock; `demo` pins a movable clock so the scenario reads well at any hour. */
export type ClockMode = 'device' | 'demo';

export interface Toast {
  id: number;
  message: string;
  undo?: () => void;
}

export interface Data {
  /** A made-up world to explore (labs builds, see `demo.ts`). Never saved; the person's own data comes back when it is turned off. */
  demo: boolean;
  scenario: Scenario;
  clockMode: ClockMode;
  now: Instant;
  day0: Instant;
  settings: EngineSettings;
  projects: Project[];
  tasks: Task[];
  events: FixedEvent[];
  samples: HealthSample[];
  reports: SubjectiveReport[];
  /** One derived estimate record per day (PAR-120). Never written in demo mode. */
  estimateDays: EstimateDay[];
  /** Goals, the plan proposals made for them and the agent audit log (PAR-136). Empty in the demo world. */
  milestones: Milestone[];
  planProposals: PlanProposal[];
  agentEvents: AgentEvent[];
  sessions: FocusSession[];
  /** The focus session still open (PAR-164): working state, saved so closing the app loses no minutes. Never exported. */
  activeFocus: ActiveFocus | null;
  recommendations: Recommendation[];
  /** Times of day kept for repeating tasks put back in the queue, so later repeats get them back. */
  repeatTimes: RepeatTimes;
  bias: EstimateBias;
  lastProjectId?: Id;
  /** Skipped in this browsing session; skipping lowers rank, it never hides permanently. */
  skipped: Id[];
  /** Tasks the person accepted as late (PAR-153): the app does not ask about them again. Saved. */
  lateAccepted: Id[];
  /** Deadline conflicts set aside with "Not now", by id. Not saved: the question may come back after a restart. */
  dismissedConflicts: string[];
  toast: Toast | null;
  /** Free all-day calendar events (birthdays, holidays): shown on their day, never given to the planner. Not saved. */
  dayLabels: FixedEvent[];
  /** The day shown on Home and Day; shared so both screens stay in sync. */
  selectedDay: Instant;
}

interface Actions {
  complete(id: Id): void;
  skip(id: Id): void;
  snooze(id: Id, minutes: number): void;
  /**
   * The person's answer to a deadline conflict (PAR-153). `accepted` holds back the tasks in the suggestion and
   * remembers them as knowingly late; the toast's Undo restores the tasks and that list exactly. `declined` only
   * sets the question aside. Nothing slips any other way.
   */
  answerDeadlineConflict(conflict: DeadlineConflict, decision: 'accepted' | 'declined'): void;
  toggleStep(id: Id, stepId: Id): void;
  /** Missed tasks lose their passed time and go back to the planner (PAR-163). Undo gives those times back. */
  requeueMissed(ids: Id[]): void;
  addTask(task: Task): void;
  /** Undo for a just-added task, without a toast. */
  removeTask(id: Id): void;
  /** A direct edit. Returns what is wrong instead of saving, or null once saved (with Undo). */
  editTask(id: Id, edit: TaskEdit): string | null;
  /** Deletes the task, with Undo; no other task is left waiting on it. Its sessions stay in the history. */
  deleteTask(id: Id): void;
  /** A time block the user made: a fixed event that lives in Parabolic only (source 'parabolic'). The calendar is never written. */
  addEvent(event: FixedEvent): void;
  /** Replaces the event with the same id. */
  updateEvent(event: FixedEvent): void;
  removeEvent(id: Id): void;
  /** Records the session and, in the same change, closes the open one. A session already recorded is not added again. */
  finishSession(session: FocusSession): void;
  /** The open focus session as it now stands, or null when there is none. */
  setActiveFocus(a: ActiveFocus | null): void;
  /** Today's check-in; replaces an earlier one from the same day. Undo restores the reports exactly. */
  saveCheckIn(input: CheckInInput): void;
  /**
   * For an undo of a voice move that was edited since: 'edited' put the time back and kept the edit, 'kept' changed
   * nothing because the task has been finished, deleted or timed again. Otherwise null.
   */
  decideRecommendation(rec: Recommendation, decision: 'approved' | 'dismissed' | 'undone'): UndoNote;
  /**
   * Approves a voice preview if nothing it showed has changed; `seen` is the task as previewed. Returns null when
   * moved. 'changed' (the task, the day or the focus session) and 'taken' (the time) write nothing.
   */
  applyVoiceMove(rec: Recommendation, seen: Fingerprint): 'changed' | 'taken' | null;
  setScenario(s: Scenario): void;
  setAdaptToHealth(on: boolean): void;
  /** Workday bounds in minutes after local midnight; the day must stay at least 4 hours long. */
  setWorkday(startMin: number, endMin: number): void;
  setMinWindow(min: number): void;
  /** Adds the chosen areas as projects and the first task, then marks onboarding done. */
  completeOnboarding(input: { areas: string[]; firstTask?: string }): void;
  /** A phone that already holds tasks or objectives counts as set up (PAR-168). Only once its own data has loaded. */
  markSetUp(): void;
  /** A new objective. Returns what is wrong instead of saving, or null once saved (with Undo, while nothing uses it). */
  addProject(name: string): string | null;
  /** The id stays, so tasks and goals stay attached. Same answers as `addProject`. */
  renameProject(id: Id, name: string): string | null;
  setTimelineView(view: TimelineView): void;
  setShowEnergy(on: boolean): void;
  /** The person has held a chart once, so the "hold to read" hint can go. */
  setChartHoldSeen(): void;
  addRecentSearch(q: string): void;
  clearRecentSearches(): void;
  /** Asks the main pager to show Insights (0), Home (1) or Timeline (2); the pager clears it once it has moved. */
  requestPage(page: PageIndex | null): void;
  /** Device mode only: move `now` to the device time; ignored on the demo clock. */
  syncClock(at: Instant): void;
  setClockMode(mode: ClockMode): void;
  /** Demo mode only. */
  shiftClock(minutes: number): void;
  showToast(message: string, undo?: () => void): void;
  clearToast(): void;
  selectDay(day: Instant): void;
  /** Demo mode with a fresh demo world (Settings → Developer). Also what the tests start from. */
  reset(): void;
  /** On: swap in the demo world without saving it. Off: back to the person's own data (persistence reloads it). */
  setDemo(on: boolean): void;
  /** Fills the store from the database. Calendar events and health readings are not saved; they come from the demo providers again. */
  hydrate(saved: Partial<Kept> & Partial<Pick<Loaded, 'unreadable'>>): void;
  /**
   * Replaces everything kept with an imported backup (PAR-165), as one change, so it is saved in one write. Consents,
   * health readings, calendars and the time zone stay this phone's. The toast's Undo puts back what was here.
   * Does nothing while nothing is being saved (demo or memory).
   */
  restoreBackup(data: ImportData): void;
  /** The database could not be opened. */
  setBlocked(problem: StorageProblem): void;
  /** Keeps one estimate record per day. Ignored in demo mode, so the demo world never writes one. */
  recordEstimateDay(record: EstimateDay): void;
  setStorage(storage: Storage): void;
  /** The person's saved data is in the store (persistence calls this after each load, including a first launch with nothing saved). */
  setDataLoaded(loaded: boolean): void;
  /** A read of a source that began at `startedAt` has finished, whether it worked, failed or was not needed. */
  markRead(source: 'health' | 'calendar', startedAt: Instant, finishedAt: Instant): void;
  /** The app came back to the foreground; reads that began earlier no longer count toward the daily record. */
  markForeground(at: Instant): void;
  /** The device calendar loaded into the store at `at`, or (null) its latest read was denied or failed. */
  markCalendarLoaded(at: Instant | null): void;
  setName(name: string): void;
  setVoiceLang(lang: VoiceLang): void;
  /** Back to a first launch: no data, not onboarded, nothing chosen. Persistence clears the database alongside. */
  wipe(): void;
  /** The device calendars whose events count as protected time. */
  setCalendarIds(ids: Id[]): void;
  /** Records consent to read Health Connect and turns health signals on. */
  connectHealth(at: Instant): void;
  /** Revokes that consent: the readings are dropped and health signals turn off. */
  disconnectHealth(at: Instant): void;
  /** Records consent to send goal text to the connected assistant (PAR-139). Revoking keeps the record, with its date. */
  grantAssistantConsent(consent: Consent): void;
  revokeAssistantConsent(at: Instant): void;
  /** Monthly estimated spend cap in USD (PAR-140); null turns the limit off. */
  setAssistantMonthlyLimit(limitUsd: number | null): void;
  /** Replaces the health readings with a fresh read. Ignored in demo mode or without consent. */
  setHealthSamples(samples: HealthSample[]): void;
  /** Replaces the device calendar's events with a fresh read. Ignored in demo mode; time blocks made in Parabolic stay. */
  setCalendarEvents(events: FixedEvent[], labels?: FixedEvent[]): void;
}

/** Same records in the same order. Background reads repeat every few minutes and usually find nothing new. */
function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && (a.length === 0 || JSON.stringify(a) === JSON.stringify(b));
}

/**
 * `loading` until the database has opened; `encrypted` once changes are saved; `blocked` when it could not be opened;
 * `memory` once the person has chosen to go on without saving.
 */
export type Storage = 'loading' | 'encrypted' | 'memory' | 'blocked';
/** Why it could not be opened. */
export type StorageProblem = 'open' | 'newer' | 'unencrypted';

/** Kept out of `Data` so `reset()` (demo data) never sends the user back through onboarding. */
export type AppStore = Data & Actions & AgentActions & {
  storage: Storage;
  storageProblem: StorageProblem | null;
  /** Stored rows that could not be read. They stay in the database and are not shown. Not saved. */
  unreadable: number;
  /** The chosen weather city, saved with the rest. The forecast store follows it (see `keepWeatherPlace`). */
  weatherPlace: Place | null;
  /** False from the moment demo mode is turned off until the person's own data has been reloaded. Not saved. */
  dataLoaded: boolean;
  /** Undo for the last import, for as long as the app stays open: "Your data" offers it after the toast is gone. Not saved. */
  importUndo: { at: Instant; run(): void } | null;
  /** When the latest read of each source finished, counting only reads that started today and after the app last came to the foreground. Not saved. */
  healthReadAt: Instant | null;
  calendarReadAt: Instant | null;
  /** When the device calendar last loaded into the store; null after a read that was denied or failed. Unlike `calendarReadAt`, a failed read does not count. Not saved. */
  calendarLoadedAt: Instant | null;
  /** When the app last came back to the foreground (0 until it has). Not saved. */
  foregroundAt: Instant;
  /** null until the person has chosen; then every calendar starts on. */
  calendarIds: Id[] | null;
  /** What the person wants to be called; empty until they say. */
  name: string;
  /** The language talking is recognised in; null until the person picks one (see `voiceLangFor`). */
  voiceLang: VoiceLang | null;
  /** Consent to read health data, kept with its version; revoking keeps the record with `revokedAt`. */
  healthConsent: Consent | null;
  /** Consent to send goal text to the one connected assistant; its address and key are in secure storage, not here. */
  assistantConsent: Consent | null;
  /** Monthly estimated spend limit in USD for the connected assistant (PAR-140); null means no limit. */
  assistantMonthlyLimitUsd: number | null;
  onboarded: boolean; timelineView: TimelineView; showEnergy: boolean; chartHoldSeen: boolean; recentSearches: string[]; requestedPage: PageIndex | null };

/** A first launch: nothing planned, nothing recorded, health signals off until a source is connected. */
function empty(): Data {
  const now = Date.now();
  const timeZone = deviceTimeZone();
  const day0 = startOfDay(now, timeZone);
  return {
    demo: false, scenario: 'no_wearable', clockMode: 'device', now, day0,
    settings: { ...DEFAULT_SETTINGS, timeZone, adaptToHealth: false },
    projects: [], tasks: [], events: [], samples: [], reports: [], estimateDays: [], milestones: [], planProposals: [], agentEvents: [], sessions: [], activeFocus: null, recommendations: [], repeatTimes: {},
    bias: NEUTRAL_BIAS, skipped: [], lateAccepted: [], dismissedConflicts: [], toast: null, selectedDay: day0, dayLabels: [],
  };
}

/** Two tasks with one id would be saved as one, so a taken id gets a number. */
function withFreeId(task: Task, tasks: Task[]): Task {
  const taken = new Set(tasks.map(t => t.id));
  let id = task.id;
  for (let n = 2; taken.has(id); n++) id = `${task.id}-${n}`;
  return id === task.id ? task : { ...task, id };
}

const PROJECT_NAME_MAX = 40;
const projectName = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, PROJECT_NAME_MAX);

/** Why `name` cannot be an objective's name, or null. `self` is the one being renamed. */
function nameProblem(name: string, projects: Project[], self?: Id): string | null {
  if (!name) return 'Give the objective a name.';
  const key = name.toLowerCase();
  return projects.some(p => p.id !== self && p.name.trim().toLowerCase() === key) ? 'You already have an objective with that name.' : null;
}

/** An open focus session as a record, when its task is marked done elsewhere: the minutes count, with no answers to learn from. */
function sessionFrom(a: ActiveFocus, now: Instant): FocusSession | null {
  const activeMin = Math.round(focusElapsedMs(a, now) / MINUTE);
  if (activeMin < 1) return null;
  return {
    id: `se-${a.taskId}-${a.startedAt}`, taskId: a.taskId, startedAt: a.startedAt, endedAt: a.startedAt + activeMin * MINUTE, plannedMin: a.plannedMin,
    activeMin, interruptions: a.interruptions, outcome: 'done', capacityAtStart: a.capacityAtStart, ...(a.plannedStart != null ? { plannedStart: a.plannedStart } : {}),
  };
}

/** The first letter for the avatar, or an empty string when there is no name (the avatar then shows a person glyph). */
export const nameInitial = (name: string) => name.trim().charAt(0).toUpperCase();

export const HEALTH_PERMISSION = 'health_connect:read:sleep,hrv,resting_hr,steps,respiratory_rate,skin_temp,sleep_hr';
export const HEALTH_PURPOSE = 'Adjust how much is planned to your recovery, measured against your own baseline.';
export const HEALTH_CONSENT_VERSION = '2';

let toastSeq = 0;

export type UndoNote = 'edited' | 'kept' | null;

/**
 * The task either side of a voice move, so Undo can put it back exactly: a Recommendation holds only the old time.
 * Keyed by the stored record and held in memory only. After a restart or a reload, Undo works as for any other move:
 * the old time comes back, the snooze it cleared does not.
 */
const voiceMoves = new WeakMap<Recommendation, { before: Task; after: Task }>();

export const useStore = create<AppStore>()((set, get) => ({
  ...empty(),
  storage: 'loading',
  storageProblem: null,
  unreadable: 0,
  weatherPlace: null,
  dataLoaded: false,
  importUndo: null,
  healthReadAt: null,
  calendarReadAt: null,
  calendarLoadedAt: null,
  foregroundAt: 0,
  calendarIds: null,
  healthConsent: null,
  assistantConsent: null,
  assistantMonthlyLimitUsd: DEFAULT_MONTHLY_LIMIT_USD,
  name: '',
  voiceLang: null,
  onboarded: false,
  timelineView: 'day',
  showEnergy: true,
  chartHoldSeen: false,
  recentSearches: [],
  requestedPage: null,
  ...agentSlice(set, get),

  complete(id) {
    const prev = get().tasks;
    const t = prev.find(x => x.id === id);
    if (!t) return;
    const now = get().now;
    const done = prev.map(x => (x.id === id ? { ...x, status: 'done' as const, completedAt: now, scheduledAt: undefined, updatedAt: now } : x));
    const s = get();
    const open = s.activeFocus?.taskId === id ? s.activeFocus : null;
    const session = open && sessionFrom(open, s.clockMode === 'device' ? Math.max(now, Date.now()) : now);
    set({
      ...(open ? { activeFocus: null } : {}),
      ...(session && !s.sessions.some(x => x.id === session.id) ? { sessions: [...s.sessions, session] } : {}),
      tasks: withNextOccurrence(done, t, { at: now, settings: s.settings, events: s.events, times: s.repeatTimes }),
      repeatTimes: timesAfter(s.repeatTimes, t, done), lastProjectId: t.projectId,
    });
    const logged = session ? ` ${formatDuration(session.activeMin)} of focus logged.` : '';
    // Undo restores the list exactly, which also takes back the next occurrence, and reopens the focus session.
    get().showToast(t.repeat ? `Completed · ${t.title}. It comes back ${repeatLabel(t.repeat)}.${logged}` : `Completed · ${t.title}${logged && `.${logged}`}`, () => set(cur => ({
      tasks: prev, repeatTimes: s.repeatTimes,
      ...(session ? { sessions: cur.sessions.filter(x => x.id !== session.id || s.sessions.includes(x)) } : {}),
      ...(open && !cur.activeFocus ? { activeFocus: open } : {}),
    })));
  },

  skip(id) {
    set(s => ({
      tasks: s.tasks.map(t => (t.id === id ? { ...t, skipCount: t.skipCount + 1 } : t)),
      skipped: [...s.skipped.filter(x => x !== id), id],
    }));
  },

  answerDeadlineConflict(conflict, decision) {
    const s = get();
    if (decision === 'declined') {
      if (!s.dismissedConflicts.includes(conflict.id)) set({ dismissedConflicts: [...s.dismissedConflicts, conflict.id] });
      return;
    }
    const prevTasks = s.tasks;
    const prevAccepted = s.lateAccepted;
    const res = decideDeadlineConflict(conflict, 'accepted', prevTasks, s.now);
    set({ tasks: res.tasks, lateAccepted: [...prevAccepted, ...res.accepted.filter(id => !prevAccepted.includes(id))], skipped: [] });
    const n = res.accepted.length;
    get().showToast(n === 1 ? '1 task will be late. The rest keep their time.' : `${n} tasks will be late. The rest keep their time.`,
      () => set({ tasks: prevTasks, lateAccepted: prevAccepted }));
  },

  snooze(id, minutes) {
    const prev = get().tasks;
    const until = get().now + minutes * MINUTE;
    set({ tasks: prev.map(t => (t.id === id ? { ...t, snoozedUntil: until } : t)) });
    get().showToast(`Snoozed for ${minutes} min`, () => set({ tasks: prev }));
  },

  requeueMissed(ids) {
    const s = get();
    const at = s.now;
    const before = new Map(missedTasks(s.tasks, at, s.activeFocus?.taskId).filter(t => ids.includes(t.id)).map(t => [t.id, t]));
    if (!before.size) return;
    // A repeating task keeps its time of day for the repeats after this one.
    const times = Object.fromEntries([...before.values()].filter(t => t.repeat).map(t => [stem(t.id), minuteOfDay(t.scheduledAt, s.settings.timeZone)]));
    set({
      tasks: s.tasks.map(t => (before.has(t.id) ? { ...t, scheduledAt: undefined, updatedAt: at } : t)), skipped: [],
      ...(Object.keys(times).length ? { repeatTimes: { ...s.repeatTimes, ...times } } : {}),
    });
    // Only the planned time comes back, and only to a task still open and unplanned: nothing done or deleted since returns.
    get().showToast(before.size === 1 ? 'Back in the queue' : `${before.size} tasks back in the queue`, () => set(cur => ({
      tasks: cur.tasks.map(t => {
        const old = before.get(t.id);
        if (!old || t.scheduledAt != null || (t.status !== 'todo' && t.status !== 'in_progress')) return t;
        return { ...t, scheduledAt: old.scheduledAt, updatedAt: t.updatedAt === at ? old.updatedAt : t.updatedAt };
      }),
    })));
  },

  toggleStep(id, stepId) {
    set(s => ({ tasks: s.tasks.map(t => (t.id === id ? { ...t, steps: t.steps.map(x => (x.id === stepId ? { ...x, done: !x.done } : x)) } : t)) }));
  },

  addTask(task) {
    set(s => ({ tasks: [withFreeId(task, s.tasks), ...s.tasks] }));
  },

  addEvent(event) {
    set(s => ({ events: [...s.events, event], skipped: [] }));
  },
  updateEvent(event) {
    set(s => ({ events: s.events.map(e => (e.id === event.id ? event : e)), skipped: [] }));
  },
  removeEvent(id) {
    set(s => ({ events: s.events.filter(e => e.id !== id), skipped: [] }));
  },

  removeTask(id) {
    set(s => ({ tasks: s.tasks.filter(t => t.id !== id), skipped: s.skipped.filter(x => x !== id) }));
  },

  editTask(id, edit) {
    const s = get();
    const task = s.tasks.find(t => t.id === id);
    if (!task) return 'This task no longer exists.';
    const problem = editProblem(task, edit, s.tasks);
    if (problem) return problem;
    const prev = s.tasks;
    const r = applyEdit(task, edit, { bias: s.bias, events: s.events, tasks: s.tasks, now: s.now, milestones: s.milestones });
    set({ tasks: prev.map(t => (t.id === id ? r.task : t)), skipped: [] });
    get().showToast(r.unplanned ? 'Saved. The new length didn’t fit its planned time, so it is unplanned.' : 'Changes saved', () => set({ tasks: prev }));
    return null;
  },

  deleteTask(id) {
    const s = get();
    const task = s.tasks.find(t => t.id === id);
    if (!task) return;
    const prev = s.tasks;
    const focus = s.activeFocus?.taskId === id ? s.activeFocus : null;
    set({ tasks: withoutTask(prev, id, s.now), skipped: s.skipped.filter(x => x !== id), ...(focus ? { activeFocus: null } : {}) });
    get().showToast(`Deleted · ${task.title}`, () => set(cur => ({ tasks: prev, ...(focus && !cur.activeFocus ? { activeFocus: focus } : {}) })));
  },

  finishSession(session) {
    const s = get();
    const activeFocus = s.activeFocus?.taskId === session.taskId ? null : s.activeFocus;
    if (s.sessions.some(x => x.id === session.id)) { set({ activeFocus }); return; }
    const learned = applySession(s.tasks, session, s.bias, session.endedAt);
    const task = s.tasks.find(t => t.id === session.taskId);
    set({
      tasks: withNextOccurrence(learned.tasks, task, { at: session.endedAt, settings: s.settings, events: s.events, times: s.repeatTimes }),
      repeatTimes: timesAfter(s.repeatTimes, task, learned.tasks),
      bias: learned.bias,
      sessions: [...s.sessions, session],
      activeFocus,
      lastProjectId: task?.projectId ?? s.lastProjectId,
      // The demo clock follows the session so the feed and timeline move on; device time moves by itself.
      now: s.clockMode === 'demo' ? Math.max(s.now, session.endedAt) : s.now,
      skipped: [],
    });
    recordSessionVerification(set, get, session);
  },

  setActiveFocus(activeFocus) {
    set({ activeFocus });
  },

  saveCheckIn(input) {
    const s = get();
    if (input.energy == null && input.fatigue == null) return;
    const prev = s.reports;
    set({ reports: recordCheckIn(prev, input, s.now, s.settings.timeZone, `checkin:${s.now}`), skipped: [] });
    get().showToast('Check-in saved', () => set({ reports: prev }));
  },

  decideRecommendation(rec, decision) {
    const s = get();
    const stored = s.recommendations.find(r => r.id === rec.id);
    const voice = stored && voiceMoves.get(stored);
    const record = (tasks: Task[], next: Recommendation) => set({ tasks, recommendations: [...s.recommendations.filter(r => r.id !== rec.id), next] });
    if (voice && decision === 'undone') {
      if (stored.decision !== 'approved') return null; // already undone
      const { before, after } = voice;
      const current = s.tasks.find(t => t.id === rec.taskId);
      let restored = before;
      if (current !== after) {
        if (!current || (current.status !== 'todo' && current.status !== 'in_progress') || current.scheduledAt !== after.scheduledAt) return 'kept';
        // A longer task may no longer fit where it was, and a fixed event is never overlapped.
        if (current.estimateMin !== after.estimateMin && before.scheduledAt != null
          && placementConflicts(before.scheduledAt, current.estimateMin, s.events, s.tasks, current.id).length) return 'kept';
        restored = { ...current, scheduledAt: before.scheduledAt, snoozedUntil: current.snoozedUntil ?? before.snoozedUntil, updatedAt: s.now };
      }
      const next: Recommendation = { ...stored, decision, decidedAt: s.now };
      voiceMoves.set(next, voice);
      record(s.tasks.map(t => (t.id === rec.taskId ? restored : t)), next);
      return current === after ? null : 'edited';
    }
    const res = decide(rec, decision, s.tasks, s.events, s.now);
    // Approving an undone voice move again, from the history, is undone just as exactly.
    if (voice && decision === 'approved' && stored.decision === 'undone') {
      const before = s.tasks.find(t => t.id === rec.taskId);
      const after = res.tasks.find(t => t.id === rec.taskId);
      if (before && after) voiceMoves.set(res.recommendation, { before, after });
    }
    record(res.tasks, res.recommendation);
    return null;
  },

  applyVoiceMove(rec, seen) {
    const s = get();
    // The demo clock is the store's; the device's may have moved past the last sync.
    const now = s.clockMode === 'device' ? Math.max(s.now, Date.now()) : s.now;
    const task = s.tasks.find(t => t.id === rec.taskId);
    if (!task || (task.status !== 'todo' && task.status !== 'in_progress') || task.updatedAt !== seen.updatedAt
      || (task.scheduledAt ?? null) !== seen.scheduledAt || task.estimateMin !== seen.estimateMin) return 'changed';
    // Past midnight, "tomorrow" on the preview means another day.
    if (dayDiff(rec.createdAt, now, s.settings.timeZone) !== 0 || whyNotMovable(task, s)) return 'changed';
    // `slotAt` does not read capacity.
    const input = { now, settings: s.settings, tasks: s.tasks, events: s.events, capacity: constantCapacity(0) };
    if (rec.proposedStart == null || !slotAt(task.id, rec.proposedStart, input)) return 'taken';
    const res = decide(rec, 'approved', s.tasks, s.events, now);
    const after = res.tasks.find(t => t.id === rec.taskId);
    if (after) voiceMoves.set(res.recommendation, { before: task, after });
    set({ tasks: res.tasks, recommendations: [...s.recommendations.filter(r => r.id !== rec.id), res.recommendation] });
    return null;
  },

  setScenario(scenario) {
    const source = demoSource();
    if (!source) return;
    const s = get();
    const next = source.world(scenario, s.settings.adaptToHealth && scenario !== 'no_wearable', 'device');
    // Keep the user's tasks, sessions and clock; replace only the signals.
    set({ scenario, samples: next.samples, reports: next.reports, settings: { ...s.settings, adaptToHealth: next.settings.adaptToHealth }, skipped: [] });
  },

  setAdaptToHealth(on) {
    set(s => ({ settings: { ...s.settings, adaptToHealth: on }, skipped: [] }));
  },

  setWorkday(startMin, endMin) {
    if (startMin < 0 || endMin > 24 * 60 || endMin - startMin < 240) return;
    set(s => ({ settings: { ...s.settings, workdayStart: startMin, workdayEnd: endMin }, skipped: [] }));
  },

  setMinWindow(min) {
    set(s => ({ settings: { ...s.settings, minWindowMin: Math.max(5, Math.min(60, min)) }, skipped: [] }));
  },

  completeOnboarding({ areas, firstTask }) {
    set(s => {
      const added = buildOnboarding(s.now, s.projects, areas, firstTask);
      return {
        onboarded: true,
        projects: added.projects.length ? [...s.projects, ...added.projects] : s.projects,
        tasks: added.task ? [withFreeId(added.task, s.tasks), ...s.tasks] : s.tasks,
        lastProjectId: added.task?.projectId ?? s.lastProjectId,
        skipped: [],
      };
    });
  },

  markSetUp() {
    const s = get();
    if (s.onboarded || s.demo || s.storage !== 'encrypted' || (!s.tasks.length && !s.projects.length)) return;
    set({ onboarded: true });
  },

  addProject(raw) {
    const s = get();
    const name = projectName(raw);
    const problem = nameProblem(name, s.projects);
    if (problem) return problem;
    // Ids that only a task or goal still refers to are taken too: a new objective never adopts them.
    const id = newProjectId(name, new Set([...s.projects.map(p => p.id), ...s.tasks.map(t => t.projectId), ...s.milestones.map(m => m.projectId)]));
    set({ projects: [...s.projects, { id, name, goal: '' }] });
    get().showToast(`Added “${name}”`, () => {
      const cur = get();
      const now = cur.projects.find(p => p.id === id);
      if (!now) return;
      if (cur.tasks.some(t => t.projectId === id) || cur.milestones.some(m => m.projectId === id)) {
        cur.showToast(`“${now.name}” has tasks or goals now, so it stays.`);
        return;
      }
      set({ projects: cur.projects.filter(p => p.id !== id), ...(cur.lastProjectId === id ? { lastProjectId: s.lastProjectId } : {}) });
    });
    return null;
  },

  renameProject(id, raw) {
    const s = get();
    const project = s.projects.find(p => p.id === id);
    if (!project) return 'This objective no longer exists.';
    const name = projectName(raw);
    const problem = nameProblem(name, s.projects, id);
    if (problem) return problem;
    if (name === project.name) return null;
    const put = (to: string) => set(cur => ({ projects: cur.projects.map(p => (p.id === id ? { ...p, name: to } : p)) }));
    put(name);
    get().showToast(`Renamed to “${name}”`, () => {
      const taken = nameProblem(project.name, get().projects, id);
      if (taken) get().showToast(taken);
      else put(project.name);
    });
    return null;
  },

  setTimelineView(view) {
    set({ timelineView: view });
  },

  addRecentSearch(q) {
    const t = q.trim();
    if (t.length < 2) return;
    set(s => ({ recentSearches: [t, ...s.recentSearches.filter(x => x.toLowerCase() !== t.toLowerCase())].slice(0, 5) }));
  },
  clearRecentSearches() {
    set({ recentSearches: [] });
  },
  requestPage(page) {
    set({ requestedPage: page });
  },

  setShowEnergy(on) {
    set({ showEnergy: on });
  },
  setChartHoldSeen() {
    if (!get().chartHoldSeen) set({ chartHoldSeen: true });
  },

  syncClock(at) {
    set(s => {
      if (s.clockMode !== 'device') return {};
      const tz = s.settings.timeZone;
      const today = startOfDay(at, tz);
      if (today === s.day0) return { now: at };
      // Past midnight: today moves on, and so does the selected day if it was showing today.
      return { now: at, day0: today, selectedDay: s.selectedDay === s.day0 ? today : s.selectedDay };
    });
  },

  setClockMode(mode) {
    set(s => {
      if (mode === s.clockMode) return {};
      const tz = s.settings.timeZone;
      if (mode === 'demo') return { clockMode: mode, now: atMinuteOfDay(s.day0, 10 * 60 + 40, tz), skipped: [] };
      return { clockMode: mode, skipped: [] };
    });
    if (mode === 'device') get().syncClock(Date.now());
  },

  shiftClock(minutes) {
    set(s => {
      if (s.clockMode !== 'demo') return {};
      const tz = s.settings.timeZone;
      const target = minuteOfDay(s.now, tz) + minutes;
      const clamped = Math.max(7 * 60, Math.min(22 * 60 + 30, target));
      return { now: atMinuteOfDay(s.day0, clamped, tz), skipped: [] };
    });
  },

  showToast(message, undo) {
    set({ toast: { id: ++toastSeq, message, undo } });
  },
  clearToast() {
    set({ toast: null });
  },
  selectDay(day) {
    set(s => ({ selectedDay: startOfDay(day, s.settings.timeZone) }));
  },

  reset() {
    const source = demoSource();
    if (source) set(source.world('typical', undefined, get().clockMode));
  },

  setDemo(on) {
    if (on === get().demo) return;
    if (on) {
      const source = demoSource();
      if (source) set({ ...source.world('typical', undefined, 'device'), calendarLoadedAt: null, importUndo: null });
      return;
    }
    // The person's data is not back yet, and the sources are read again.
    set({ ...empty(), dataLoaded: false, healthReadAt: null, calendarReadAt: null, calendarLoadedAt: null });
  },

  hydrate(saved) {
    const s = get();
    set({
      ...saved,
      importUndo: null, // what it would go back to is no longer what was here
      // A session whose task is done or gone has nothing left to review.
      ...(saved.activeFocus !== undefined ? { activeFocus: liveFocus(saved.activeFocus, saved.tasks ?? s.tasks) } : {}),
      // The zone follows the phone, so day boundaries match `day0` after travel.
      settings: { ...(saved.settings ?? s.settings), timeZone: s.settings.timeZone },
      // Calendar events and health readings come from their providers, not from the database.
      events: [...s.events.filter(e => e.source !== 'parabolic'), ...(saved.events ?? [])],
      skipped: [],
    });
  },
  recordEstimateDay(record) {
    set(s => (s.demo || s.estimateDays.some(e => e.id === record.id) ? {} : { estimateDays: [...s.estimateDays, record] }));
  },
  setDataLoaded(dataLoaded) {
    set({ dataLoaded });
  },
  markRead(source, startedAt, finishedAt) {
    set(s => {
      // Stale reads do not count: one that began before midnight or before the app last came back to the foreground
      // (its samples may be old), or one that finished before onboarding was complete.
      if (!s.onboarded || startedAt < startOfDay(finishedAt, s.settings.timeZone) || startedAt < s.foregroundAt) return {};
      return source === 'health' ? { healthReadAt: finishedAt } : { calendarReadAt: finishedAt };
    });
  },
  markForeground(at) {
    set({ foregroundAt: at });
  },
  markCalendarLoaded(at) {
    set({ calendarLoadedAt: at });
  },
  setStorage(storage) {
    set({ storage, ...(storage === 'blocked' ? {} : { storageProblem: null }) });
  },
  setBlocked(storageProblem) {
    set({ storage: 'blocked', storageProblem });
  },

  restoreBackup(data) {
    const s = get();
    if (s.demo || s.storage === 'memory' || s.storage === 'blocked') return;
    const before = {
      tasks: s.tasks, sessions: s.sessions, reports: s.reports, recommendations: s.recommendations, projects: s.projects,
      estimateDays: s.estimateDays, milestones: s.milestones, planProposals: s.planProposals, agentEvents: s.agentEvents,
      settings: s.settings, bias: s.bias, lateAccepted: s.lateAccepted, name: s.name, weatherPlace: s.weatherPlace, repeatTimes: s.repeatTimes,
    };
    const blocks = s.events.filter(e => e.source === 'parabolic');
    const focus = s.activeFocus;
    const connected = (c: Consent | null) => c != null && c.revokedAt == null;
    /** The time blocks are replaced; calendar events stay, as do the time zone and everything else not named here. */
    const put = (next: typeof before, own: FixedEvent[], activeFocus: ActiveFocus | null, adaptToHealth: boolean) => set(cur => ({
      ...next,
      events: [...cur.events.filter(e => e.source !== 'parabolic'), ...own],
      settings: { ...next.settings, timeZone: cur.settings.timeZone, adaptToHealth },
      activeFocus, skipped: [], dismissedConflicts: [],
      // A phone with a backup on it is set up, however little the file holds.
      onboarded: true,
    }));
    const { events, ...rest } = data;
    // A plan on its way answers a goal that is being replaced.
    get().closePlanRequests();
    // The open session belonged to what is being replaced.
    // Health adapts the plan only with this phone's consent.
    put({ ...rest, repeatTimes: {} }, events, null, data.settings.adaptToHealth && connected(s.healthConsent));
    const undo = () => {
      if (get().importUndo?.run !== undo) return; // already undone, or replaced by a reload, a delete or another import
      // Exactly as it was, unless health was disconnected since: that is not undone.
      const disconnected = connected(s.healthConsent) && !connected(get().healthConsent);
      put(before, blocks, liveFocus(focus, before.tasks), before.settings.adaptToHealth && !disconnected);
      set({ importUndo: null });
    };
    set({ importUndo: { at: s.now, run: undo } });
    get().showToast('Backup imported. Undo brings back everything as it was before.', undo);
  },
  setName(name) {
    set({ name: name.replace(/\s+/g, ' ').trim().slice(0, 40) });
  },
  setVoiceLang(voiceLang) {
    set({ voiceLang });
  },
  wipe() {
    get().closePlanRequests();
    set({ ...empty(), healthReadAt: null, calendarReadAt: null, calendarLoadedAt: null, calendarIds: null, healthConsent: null, assistantConsent: null, assistantMonthlyLimitUsd: DEFAULT_MONTHLY_LIMIT_USD, name: '', voiceLang: null, weatherPlace: null, unreadable: 0, importUndo: null, onboarded: false, timelineView: 'day', showEnergy: true, chartHoldSeen: false, recentSearches: [], requestedPage: null });
  },
  setCalendarIds(ids) {
    set({ calendarIds: [...new Set(ids)], skipped: [] });
  },
  connectHealth(at) {
    set(s => ({
      healthConsent: { permission: HEALTH_PERMISSION, purpose: HEALTH_PURPOSE, version: HEALTH_CONSENT_VERSION, grantedAt: at },
      settings: { ...s.settings, adaptToHealth: true }, skipped: [],
    }));
  },
  grantAssistantConsent(consent) {
    set({ assistantConsent: consent });
  },
  revokeAssistantConsent(at) {
    set(s => ({ assistantConsent: s.assistantConsent && s.assistantConsent.revokedAt == null ? { ...s.assistantConsent, revokedAt: at } : s.assistantConsent }));
  },
  setAssistantMonthlyLimit(limitUsd) {
    if (limitUsd === null) { set({ assistantMonthlyLimitUsd: null }); return; }
    if (!Number.isFinite(limitUsd) || limitUsd <= 0) return;
    set({ assistantMonthlyLimitUsd: Math.round(limitUsd * 100) / 100 });
  },
  disconnectHealth(at) {
    set(s => ({
      healthConsent: s.healthConsent ? { ...s.healthConsent, revokedAt: at } : null,
      samples: s.demo ? s.samples : [], settings: { ...s.settings, adaptToHealth: false }, skipped: [],
    }));
  },
  setHealthSamples(samples) {
    set(s => (s.demo || !s.healthConsent || s.healthConsent.revokedAt != null || sameList(s.samples, samples) ? {} : { samples }));
  },
  setCalendarEvents(events, labels = []) {
    set(s => {
      if (s.demo) return {};
      const next = [...s.events.filter(e => e.source === 'parabolic'), ...events.filter(e => e.source === 'device_calendar')];
      const out: Partial<Data> = {};
      // A read that found nothing new keeps the same arrays, so the plan is not rebuilt and nothing re-renders.
      if (!sameList(s.events, next)) out.events = next;
      if (!sameList(s.dayLabels, labels)) out.dayLabels = labels;
      return out;
    });
  },
}));

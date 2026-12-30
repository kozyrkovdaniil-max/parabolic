/**
 * Hooks that run the scheduler package over the current state.
 * The UI never computes rankings itself; it only renders what these return.
 */
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { shallow } from 'zustand/vanilla/shallow';
import {
  createCapacityModel, dailyBudget, energyCurve, findDeadlineConflict, lowCapacityAdjustments, planDays, rankNow, recommendNow,
  type CapacityEstimate, type CapacityModel, type DeadlineConflict, type EnergyCurve, type EnergyPoint, type EngineInput, type PlanBlock, type Ranking,
} from '@parabolic/scheduler';
import { addDays, dateKey, dayDiff, startOfDay, type Id, type Instant } from '@parabolic/shared';
import { timed } from './marks';
import { useStore, type AppStore } from './store';
import { reviewQueue, reviewSuggestions, type ReviewItem } from './review';
import { sameJson } from './stable';
import { buildDayItems, type DayItem } from './timeline';

type CapacitySlices = Pick<ReturnType<typeof useStore.getState>, 'samples' | 'reports' | 'events' | 'settings' | 'now'>;
type InputSlices = CapacitySlices & Pick<ReturnType<typeof useStore.getState>, 'tasks' | 'projects' | 'lastProjectId'>;
type DayItemSlices = InputSlices & Pick<ReturnType<typeof useStore.getState>, 'sessions' | 'activeFocus'>;
type ReviewQueueSlices = InputSlices & Pick<ReturnType<typeof useStore.getState>, 'recommendations'>;
let capacityCache: (CapacitySlices & { model: CapacityModel }) | undefined;

function capacityFor({ samples, reports, events, settings, now }: CapacitySlices): CapacityModel {
  const hit = capacityCache;
  if (hit && hit.samples === samples && hit.reports === reports && hit.events === events
    && hit.settings === settings && hit.now === now) return hit.model;

  const model = timed('engine.model', () => createCapacityModel({ samples, reports, events, settings, asOf: now }));
  capacityCache = { samples, reports, events, settings, now, model };
  return model;
}

let shared: { projects: InputSlices['projects']; input: EngineInput } | undefined;

function inputFor(s: InputSlices): EngineInput {
  const capacity = capacityFor(s);
  if (shared && shared.input.capacity === capacity && shared.input.tasks === s.tasks
    && shared.input.lastProjectId === s.lastProjectId && shared.projects === s.projects) return shared.input;
  const projects = s.projects;
  const input: EngineInput = {
    now: s.now,
    settings: s.settings,
    tasks: s.tasks,
    events: s.events,
    lastProjectId: s.lastProjectId,
    capacity,
    projectName: id => projects.find(p => p.id === id)?.name,
  };
  shared = { projects, input };
  return input;
}

/** The engine input for the store as it is now, for event handlers that should not re-render when it changes. */
export function currentEngineInput(): EngineInput {
  return inputFor(useStore.getState());
}

export function useEngineInput(): EngineInput {
  return useStore(inputFor);
}

const none = () => null;

/** The engine input only while `on`; while off, no change to the store re-renders the caller. */
export function useEngineInputWhile(on: boolean): EngineInput | null {
  return useStore<EngineInput | null>(on ? inputFor : none);
}

/** What Health is worked out from. A change to anything else (a toast, a filter) does not concern it. */
const HEALTH_READS = ['tasks', 'sessions', 'recommendations', 'samples', 'reports', 'demo', 'selectedDay', 'now', 'settings', 'events', 'projects', 'lastProjectId'] as const satisfies readonly (keyof AppStore)[];

/**
 * The store as Health reads it. While `on` is false it holds still, so a page kept off screen costs nothing when the
 * clock ticks or the day changes; it catches up when it is shown again.
 */
export function useHealthWorld(on: boolean): { s: AppStore; input: EngineInput; capacity: CapacityEstimate } {
  const [s, setS] = useState(useStore.getState);
  useEffect(() => {
    if (!on) return;
    const read = (next: AppStore) => setS(held => (HEALTH_READS.some(k => held[k] !== next[k]) ? next : held));
    read(useStore.getState());
    return useStore.subscribe(read);
  }, [on]);
  return useMemo(() => { const input = inputFor(s); return { s, input, capacity: cachedRank(input).capacity }; }, [s]);
}

/** The planning horizon every view reads from. */
const HORIZON = 8;

/**
 * One result per engine input, however many components ask. Home, the Timeline's three pages, the pager and the FAB
 * all read the same ranking and plans; without this each would run the scheduler again on every change.
 */
function perInput<T>(fn: (input: EngineInput) => T): (input: EngineInput) => T {
  const cache = new WeakMap<EngineInput, T>();
  return input => {
    if (cache.has(input)) return cache.get(input) as T;
    const v = fn(input);
    cache.set(input, v);
    return v;
  };
}

/**
 * Plans for the whole horizon, computed once. `planDays` plans day by day, so the first n days of a longer plan are
 * exactly the plan for n days; every view slices this one.
 * Leave open time: plan only as much flexible work as today's readiness supports.
 */
const cachedPlans = perInput(input => timed('engine.plan', () => planDays(input, HORIZON, { budgetMin: dailyBudget(input.capacity.at(input.now).readiness) })));
const cachedRank = perInput(input => timed('engine.rank', () => rankNow(input)));
const cachedRecommendNow = perInput(input => timed('engine.recommend', () => recommendNow(input)));
const cachedAdjustments = perInput(input => timed('engine.adjustments', () => lowCapacityAdjustments(input)));

const rankedCache = new WeakMap<Ranking, { skipped: Id[]; out: Ranking }>();
/** Ranking with this session's skipped tasks moved to the back. */
function withSkippedLast(r: Ranking, skipped: Id[]): Ranking {
  const hit = rankedCache.get(r);
  if (hit && hit.skipped === skipped) return hit.out;
  const front = r.ranked.filter(x => !skipped.includes(x.task.id));
  const back = r.ranked.filter(x => skipped.includes(x.task.id));
  const out = { ...r, ranked: [...front, ...back] };
  rankedCache.set(r, { skipped, out });
  return out;
}

/** Ranking with this session's skipped tasks moved to the back. */
export function useRanking(): Ranking {
  const input = useEngineInput();
  const skipped = useStore(st => st.skipped);
  return useMemo(() => withSkippedLast(cachedRank(input), skipped), [input, skipped]);
}

export function useTopTask(): { id: Id; title: string } | null {
  return useStore(useShallow(s => {
    const task = withSkippedLast(cachedRank(inputFor(s)), s.skipped).ranked[0]?.task;
    return task ? { id: task.id, title: task.title } : null;
  }));
}

export function useTopRanked(): { id: Id; title: string; estimateMin: number; reason: string } | null {
  return useStore(useShallow(s => {
    const top = withSkippedLast(cachedRank(inputFor(s)), s.skipped).ranked[0];
    return top ? { id: top.task.id, title: top.task.title, estimateMin: top.task.estimateMin, reason: top.reason } : null;
  }));
}

export function usePendingAdjustments() {
  const input = useEngineInput();
  const decided = useStore(st => st.recommendations);
  return useMemo(() => cachedAdjustments(input).filter(r => !decided.some(d => d.id === r.id)), [input, decided]);
}

let reviewQueueCache: { input: EngineInput; recommendations: ReviewQueueSlices['recommendations']; out: ReviewItem[] } | undefined;
function reviewQueueFor(s: ReviewQueueSlices): ReviewItem[] {
  const input = inputFor(s);
  if (reviewQueueCache && reviewQueueCache.input === input && reviewQueueCache.recommendations === s.recommendations) {
    return reviewQueueCache.out;
  }
  const pending = cachedAdjustments(input).filter(r => !s.recommendations.some(d => d.id === r.id));
  const suggestions = reviewSuggestions(pending, cachedRecommendNow(input), s.recommendations, input.now, input.settings.timeZone);
  const next = reviewQueue(suggestions, input.tasks, input.now, input.settings.timeZone);
  const out = reviewQueueCache && sameJson(reviewQueueCache.out, next) ? reviewQueueCache.out : next;
  reviewQueueCache = { input, recommendations: s.recommendations, out };
  return out;
}

/** The Home review queue, reference-stable while its items do not change. */
export function useReviewQueue(): ReviewItem[] {
  return useStore(reviewQueueFor);
}

// Each mounted selector keeps its snapshot even when the shared cache evicts its day.
// The generation identifies the source without retaining old inputs and their health samples.
function stableByDay<State extends CapacitySlices, Source, T>(
  sourceFor: (s: State) => Source,
  compute: (source: Source, day: Instant, tz: string) => T,
  equal: (a: T, b: T) => boolean,
) {
  type Snapshot = { generation: number; value: T };
  const recent = new Map<string, Snapshot>();
  let lastSource: Source;
  let generation = 0;
  return (day: Instant) => {
    let snapshot: Snapshot | undefined;
    return (s: State): T => {
      const source = sourceFor(s);
      if (lastSource !== source) {
        lastSource = source;
        generation++;
      }
      if (snapshot?.generation === generation) return snapshot.value;
      const tz = s.settings.timeZone;
      const key = dateKey(day, tz);
      const hit = recent.get(key);
      const next = hit?.generation === generation ? hit.value : compute(source, day, tz);
      const previous = snapshot ?? hit;
      const value = previous && (previous.value === next || equal(previous.value, next)) ? previous.value : next;
      snapshot = { generation, value };
      recent.delete(key);
      recent.set(key, snapshot);
      if (recent.size > 32) {
        const oldest = recent.keys().next();
        if (!oldest.done) recent.delete(oldest.value);
      }
      return value;
    };
  };
}

function samePoint(a: EnergyPoint | null, b: EnergyPoint | null): boolean {
  return a === b || (a != null && b != null && a.t === b.t && a.value === b.value);
}

function sameCurve(a: EnergyCurve, b: EnergyCurve): boolean {
  return a.wakeAt === b.wakeAt && samePoint(a.peak, b.peak) && samePoint(a.low, b.low)
    && a.points.length === b.points.length && a.points.every((p, i) => samePoint(p, b.points[i] ?? null))
    && a.markers.length === b.markers.length && a.markers.every((m, i) => shallow(m, b.markers[i]));
}

const stableEnergyCurve = stableByDay(
  capacityFor,
  (model, day, tz) => timed('engine.curve', () => energyCurve(model, day, tz)),
  sameCurve,
);

/** The capacity model sampled across one local day, with rise/dip markers. */
export function useEnergyCurve(day: Instant) {
  return useStore(useMemo(() => stableEnergyCurve(day), [day]));
}

/** The cached energy curve for one local day, read imperatively outside React renders. */
export function currentEnergyCurve(day: Instant): EnergyCurve {
  return stableEnergyCurve(day)(useStore.getState());
}

const conflictCache = new WeakMap<EngineInput, { accepted: Id[]; out: DeadlineConflict | null }>();
/** The conflict for an engine input, worked out once per input and per list of accepted tasks. */
export function deadlineConflictFor(input: EngineInput, accepted: Id[]): DeadlineConflict | null {
  const hit = conflictCache.get(input);
  if (hit && hit.accepted === accepted) return hit.out;
  const budgetMin = dailyBudget(input.capacity.at(input.now).readiness);
  const out = timed('engine.deadlines', () => findDeadlineConflict(input, HORIZON, { budgetMin }, accepted, cachedPlans(input)));
  conflictCache.set(input, { accepted, out });
  return out;
}

/**
 * Tasks that cannot all be done by their deadlines, with a suggestion of what to let slip, or null. It is a
 * question for the person: nothing in the plan changes until they answer (PAR-153). A conflict they set aside
 * with "Not now" stays quiet until the tasks involved change.
 */
export function useDeadlineConflict(): DeadlineConflict | null {
  const input = useEngineInput();
  const accepted = useStore(st => st.lateAccepted);
  const dismissed = useStore(st => st.dismissedConflicts);
  return useMemo(() => {
    const c = deadlineConflictFor(input, accepted);
    return c && !dismissed.includes(c.id) ? c : null;
  }, [input, accepted, dismissed]);
}

/** One plan per day for a run of days (null outside the planning horizon). Plans once, not once per day. */
export function useRangePlans(days: Instant[]) {
  const input = useEngineInput();
  const key = days.join(',');
  return useMemo(() => {
    const plans = cachedPlans(input);
    return days.map(d => {
      const n = dayDiff(input.now, d, input.settings.timeZone);
      return n >= 0 && n < HORIZON ? plans[n] ?? [] : null;
    });
  }, [input, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The whole planning horizon, today first: the plan the Timeline draws, shared rather than run again. */
export function usePlans() {
  const input = useEngineInput();
  return useMemo(() => cachedPlans(input), [input]);
}

export function capacityAtNow(s: CapacitySlices): CapacityEstimate {
  return capacityFor(s).at(s.now);
}

export function useCapacityValue(): number {
  return useStore(s => capacityFor(s).at(s.now).value);
}

export function useDayBudget() {
  return useStore(s => dailyBudget(capacityFor(s).at(s.now).readiness));
}

export function useHasRecovery(): boolean {
  return useStore(s => capacityFor(s).at(s.now).recovery != null);
}

function sameBlocks(a: PlanBlock[] | null, b: PlanBlock[] | null): boolean {
  return a === b || (a != null && b != null && a.length === b.length && a.every((block, i) => shallow(block, b[i])));
}

function planForDay(input: EngineInput, day: Instant, tz: string): PlanBlock[] | null {
  const d = dayDiff(input.now, day, tz);
  return d >= 0 && d < HORIZON ? cachedPlans(input)[d] ?? [] : null;
}

/** Today's planned blocks for an engine input, from the shared plan: no subscription of its own. */
export function todayPlan(input: EngineInput): PlanBlock[] {
  const tz = input.settings.timeZone;
  return planForDay(input, startOfDay(input.now, tz), tz) ?? [];
}

const stableDayPlan = stableByDay(inputFor, planForDay, sameBlocks);

/** Planned blocks for a local day, or null outside the horizon. */
export function useDayPlan(day: Instant) {
  return useStore(useMemo(() => stableDayPlan(day), [day]));
}

const stableDayBuffers = stableByDay(
  inputFor,
  (input, day, tz): PlanBlock[] => (planForDay(input, day, tz) ?? []).filter(b => b.type === 'break'),
  sameBlocks,
);

/** Planned break blocks for a local day, reference-stable while unchanged. */
export function useDayBuffers(day: Instant): PlanBlock[] {
  return useStore(useMemo(() => stableDayBuffers(day), [day]));
}

type DayItemSource = { input: EngineInput; sessions: DayItemSlices['sessions']; focusing: Id | undefined };
let dayItemSourceCache: DayItemSource | undefined;
function dayItemSourceFor(s: DayItemSlices): DayItemSource {
  const input = inputFor(s);
  const focusing = s.activeFocus?.taskId;
  const hit = dayItemSourceCache;
  if (hit && hit.input === input && hit.sessions === s.sessions && hit.focusing === focusing) return hit;
  dayItemSourceCache = { input, sessions: s.sessions, focusing };
  return dayItemSourceCache;
}

const stableDayItems = stableByDay(
  dayItemSourceFor,
  ({ input, sessions, focusing }, day, tz): DayItem[] => {
    const d0 = startOfDay(day, tz);
    const d1 = addDays(d0, 1, tz);
    const dayNow = input.now < d0 ? d0 - 1 : input.now >= d1 ? Number.MAX_SAFE_INTEGER : input.now;
    return buildDayItems({
      plan: planForDay(input, day, tz),
      tasks: input.tasks,
      events: input.events,
      sessions,
      now: dayNow,
      clock: input.now,
      focusing,
      d0,
      d1,
    });
  },
  (a, b) => a === b || (a.length === b.length && a.every((item, i) => shallow(item, b[i]))),
);

/** Rendered timeline items for one local day, reference-stable while that day's items are unchanged. */
export function useDayItems(day: Instant): DayItem[] {
  return useStore(useMemo(() => stableDayItems(day), [day]));
}

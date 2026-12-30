import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { demoWorld } from '@parabolic/fixtures';
import { HOUR, MINUTE, addDays } from '@parabolic/shared';
import {
  capacityAtNow, currentEngineInput, useCapacityValue, useDayBudget, useDayBuffers, useDayItems, useDayPlan, useEnergyCurve, useHasRecovery, useReviewQueue, useTopRanked, useTopTask,
} from '../src/state/engine';
import { clearMarks, markSummaries, setMarksOn } from '../src/state/marks';
import { useStore } from '../src/state/store';

vi.mock('@/state/store', () => import('../src/state/store'));
vi.mock('@/design/motion', () => ({ haptic: { tick: vi.fn() } }));

const tz = 'Europe/Rome';
const world = demoWorld(Date.UTC(2026, 9, 24), { timeZone: tz, scenario: 'typical' });
const today = world.day0;
const tomorrow = addDays(today, 1, tz);
const trees: ReactTestRenderer[] = [];
const markCount = (name: string) => markSummaries().find(row => row.name === name)?.count ?? 0;

function observe<T>(useValue: () => T) {
  let value: T;
  let renders = 0;
  function Consumer() {
    value = useValue();
    renders++;
    return null;
  }
  act(() => { trees.push(create(createElement(Consumer))); });
  return { get value() { return value; }, get renders() { return renders; } };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const report = console.error;
  vi.spyOn(console, 'error').mockImplementation((message: unknown, ...args: unknown[]) => {
    if (!String(message).includes('react-test-renderer is deprecated')) report(message, ...args);
  });
  useStore.setState({ ...useStore.getInitialState(), ...world, demo: true });
  setMarksOn(true);
  clearMarks();
});

afterEach(() => {
  act(() => { for (const tree of trees.splice(0)) tree.unmount(); });
  setMarksOn(false);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('shares capacity and all eight curves across completion and project edits', () => {
  const curves = Array.from({ length: 8 }, (_, n) => observe(() => useEnergyCurve(addDays(today, n, tz))));
  const before = curves.map(curve => curve.value);
  const model = currentEngineInput().capacity;
  const task = world.tasks.find(t => t.status === 'todo');
  if (!task) throw new Error('expected an open demo task');
  clearMarks();
  act(() => { useStore.getState().complete(task.id); });
  act(() => { useStore.setState({ projects: [...world.projects], lastProjectId: undefined }); });

  expect(currentEngineInput().capacity).toBe(model);
  expect(markCount('engine.model')).toBe(0);
  expect(markCount('engine.curve')).toBe(0);
  curves.forEach((curve, n) => {
    expect(curve.value).toBe(before[n]);
    expect(curve.renders).toBe(1);
  });
});

it('keeps a mounted curve stable while other consumers browse past the shared cache limit', () => {
  const current = observe(() => useEnergyCurve(today));
  const before = current.value;
  observe(() => useEnergyCurve(useStore(s => s.selectedDay)));
  for (let offset = 1; offset <= 35; offset++) {
    act(() => { useStore.getState().selectDay(addDays(today, offset, tz)); });
  }
  act(() => { useStore.getState().syncClock(world.now + 5 * MINUTE); });
  expect(current.value).toBe(before);
  expect(current.renders).toBe(1);
});

it('keeps equal snapshots across a tick and publishes block edits, skips and title changes', () => {
  const plan = observe(() => useDayPlan(tomorrow));
  const curve = observe(() => useEnergyCurve(today));
  const top = observe(useTopTask);
  const budget = observe(useDayBudget);
  const recovery = observe(useHasRecovery);
  const planBefore = plan.value;
  const curveBefore = curve.value;
  const first = top.value;
  if (!first) throw new Error('expected a ranked demo task');
  clearMarks();
  act(() => { useStore.getState().syncClock(world.now + 5 * MINUTE); });
  expect(markCount('engine.model')).toBe(1);
  expect(markCount('engine.curve')).toBe(1);
  expect(plan.value).toBe(planBefore);
  expect(curve.value).toBe(curveBefore);
  expect(top.value).toBe(first);
  expect([plan.renders, curve.renders, top.renders, budget.renders, recovery.renders]).toEqual([1, 1, 1, 1, 1]);

  act(() => { useStore.setState({ events: [...world.events, {
    id: 'extra', title: 'Team lunch', kind: 'meeting', source: 'parabolic', start: tomorrow + 12 * HOUR, end: tomorrow + 13 * HOUR,
  }] }); });
  expect(plan.value).not.toBe(planBefore);
  expect(plan.value).toContainEqual(expect.objectContaining({ eventId: 'extra', title: 'Team lunch' }));
  act(() => { useStore.setState({ tasks: world.tasks.map(t => t.id === first.id ? { ...t, title: 'New title' } : t) }); });
  expect(top.value).toEqual({ id: first.id, title: 'New title' });
  act(() => { useStore.setState({ skipped: [first.id] }); });
  expect(top.value).not.toBeNull();
  expect(top.value?.id).not.toBe(first.id);
  act(() => { useStore.setState({ tasks: [] }); });
  expect(top.value).toBeNull();
});

it('updates the horizon at local midnight and samples the full DST day after a zone change', () => {
  const plan = observe(() => useDayPlan(today));
  const last = observe(() => useDayPlan(addDays(today, 8, tz)));
  const curve = observe(() => useEnergyCurve(tomorrow));
  expect(plan.value).not.toBeNull();
  expect(last.value).toBeNull();
  const before = curve.value;
  act(() => { useStore.getState().syncClock(tomorrow); });
  expect(plan.value).toBeNull();
  expect(last.value).not.toBeNull();
  expect(curve.value).not.toBe(before);
  const dstCurve = curve.value;
  expect(dstCurve.points).toHaveLength(25 * 6);
  act(() => { useStore.setState({ settings: { ...world.settings, timeZone: 'UTC' } }); });
  expect(curve.value.points).toHaveLength(24 * 6);
  expect(curve.value.points[0]?.t).not.toBe(dstCurve.points[0]?.t);
});

it('refreshes health and plan snapshots after leaving and reloading a demo world', () => {
  vi.spyOn(Date, 'now').mockReturnValue(world.now);
  const plan = observe(() => useDayPlan(world.now));
  const curve = observe(() => useEnergyCurve(world.now));
  const recovery = observe(useHasRecovery);
  const budget = observe(useDayBudget);
  const demoCurve = curve.value;
  const demoBudget = budget.value;
  expect(recovery.value).toBe(true);
  act(() => { useStore.getState().setDemo(false); });
  expect(recovery.value).toBe(false);
  expect(budget.value).not.toBe(demoBudget);
  expect(curve.value).not.toBe(demoCurve);
  expect(plan.value?.some(block => block.taskId || block.eventId)).toBe(false);
  act(() => { useStore.getState().reset(); });
  expect(recovery.value).toBe(true);
  expect(plan.value?.some(block => block.taskId || block.eventId)).toBe(true);
});

it('keeps useCapacityValue, yesterday useDayItems, and unaffected useDayBuffers stable across task completion', () => {
  const yesterday = addDays(today, -1, tz);
  const cap = observe(useCapacityValue);
  const yItems = observe(() => useDayItems(yesterday));
  const tItems = observe(() => useDayItems(today));
  const yBuffers = observe(() => useDayBuffers(yesterday));
  const topRanked = observe(useTopRanked);
  const review = observe(useReviewQueue);

  expect(cap.value).toBe(capacityAtNow(useStore.getState()).value);
  const yItemsBefore = yItems.value;
  const yBuffersBefore = yBuffers.value;
  const topBefore = topRanked.value;
  expect(topBefore).not.toBeNull();

  // Completing the top task should not re-render capacity or yesterday's timeline items/buffers.
  act(() => { useStore.getState().complete(topBefore!.id); });
  expect(cap.renders).toBe(1);
  expect(yItems.value).toBe(yItemsBefore);
  expect(yItems.renders).toBe(1);
  expect(yBuffers.value).toBe(yBuffersBefore);
  expect(yBuffers.renders).toBe(1);
  // Today's items and topRanked reflect the completion.
  expect(topRanked.value?.id).not.toBe(topBefore!.id);
  expect(tItems.renders).toBeGreaterThanOrEqual(2);

  // Unrelated project edits keep useReviewQueue and useDayItems references intact.
  const reviewBefore = review.value;
  const tItemsAfterComplete = tItems.value;
  const reviewRenders = review.renders;
  const tItemsRenders = tItems.renders;
  act(() => { useStore.setState({ projects: [...world.projects] }); });
  expect(review.value).toBe(reviewBefore);
  expect(review.renders).toBe(reviewRenders);
  expect(tItems.value).toBe(tItemsAfterComplete);
  expect(tItems.renders).toBe(tItemsRenders);

  // Positive updates: deciding a review item updates useReviewQueue, and logging a session updates useDayItems.
  expect(reviewBefore.length).toBeGreaterThan(0);
  const firstCard = reviewBefore[0]!;
  act(() => { useStore.getState().decideRecommendation(firstCard.rec, 'dismissed'); });
  expect(review.value).not.toBe(reviewBefore);
  expect(review.value.some(c => c.rec.id === firstCard.rec.id)).toBe(false);
  const loggedStart = today + 9 * 60 * MINUTE;
  act(() => {
    useStore.setState(s => ({
      sessions: [
        ...s.sessions,
        { id: 'sess-positive-test', taskId: topBefore!.id, startedAt: loggedStart, endedAt: loggedStart + 25 * MINUTE, plannedMin: 25, activeMin: 25, interruptions: 0, outcome: 'done' },
      ],
    }));
  });
  expect(tItems.value).not.toBe(tItemsAfterComplete);
  expect(tItems.value.some(it => it.id === 'se:sess-positive-test')).toBe(true);
});

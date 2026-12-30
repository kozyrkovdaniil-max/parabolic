import { beforeEach, describe, expect, it } from 'vitest';
import { HOUR } from '@parabolic/shared';
import { useStore } from '../src/state/store';

const SENTINEL_GOAL = 'Launch the newsletter';
const st = () => useStore.getState();
const addGoal = () => st().addMilestone({ title: SENTINEL_GOAL, doneWhen: 'Issue one is sent', projectId: 'polymath', deadline: st().now + 9 * 24 * HOUR, importance: 80 });

beforeEach(() => { st().reset(); useStore.setState({ toast: null }); });

describe('goals and what counts as done', () => {
  it('ignores an empty goal title', () => {
    expect(st().addMilestone({ title: '   ', doneWhen: 'x', projectId: 'polymath', importance: 50 })).toBe('');
    expect(st().milestones).toEqual([]);
  });

  it('records no verification for an ordinary completion', () => {
    const t = st().tasks.find(x => x.status === 'todo' && x.doneWhen === undefined)!;
    st().complete(t.id);
    const done = st().tasks.find(x => x.id === t.id)!;
    expect(done.status).toBe('done');
    expect(done.verification).toBeUndefined();
    expect(st().agentEvents).toEqual([]);
  });

  it('records who confirmed a task that has a “done when”, and only that way', () => {
    const plain = st().tasks.find(t => t.doneWhen === undefined && t.status === 'todo')!;
    st().completeWithCriterion(plain.id);
    expect(st().tasks.find(t => t.id === plain.id)?.status).toBe('todo');

    useStore.setState({ tasks: st().tasks.map(t => (t.id === plain.id ? { ...t, doneWhen: 'It is sent' } : t)) });
    st().completeWithCriterion(plain.id);
    expect(st().tasks.find(t => t.id === plain.id)).toMatchObject({ status: 'done', verification: { method: 'criterion', criterion: 'It is sent' } });
    expect(st().agentEvents).toEqual([expect.objectContaining({ type: 'task.verified', taskId: plain.id, method: 'criterion' })]);
  });

  it('leaves plans saved by an earlier version alone: kept, never acted on', () => {
    const id = addGoal();
    const old = { id: 'plan-r1', milestoneId: id, createdAt: 2, source: { provider: 'openai_compatible' as const, model: 'm' }, taskIds: [], draft: { summary: 's', questions: [], tasks: [] } };
    useStore.setState({ planProposals: [old] });
    st().dropMilestone(id);
    expect(st().planProposals).toEqual([old]);
  });
});

describe('editing, dropping and reopening a goal (PAR-158)', () => {
  const edit = (over: Record<string, unknown> = {}) => ({ title: SENTINEL_GOAL, doneWhen: 'Issue one is sent', deadline: st().milestones[0]!.deadline ?? null, importance: 80, ...over });

  it('changes the four fields, trims text, leaves every task alone, and Undo restores the same goal', () => {
    const id = addGoal();
    const goal = st().milestones[0]!;
    const tasks = st().tasks;
    const due = st().now + 20 * 24 * HOUR;
    expect(st().editMilestone(id, { title: '  New name ', doneWhen: ' New test ', deadline: due, importance: 40 })).toBeNull();
    expect(st().milestones[0]).toMatchObject({ title: 'New name', doneWhen: 'New test', deadline: due, importance: 40, status: 'open' });
    expect(st().tasks).toBe(tasks);
    expect(st().toast?.message).toBe('Changes saved');
    st().toast?.undo?.();
    expect(st().milestones[0]).toBe(goal);

    expect(st().editMilestone(id, edit({ deadline: null }))).toBeNull();
    expect(st().milestones[0]).not.toHaveProperty('deadline');
  });

  it('keeps a goal added after the edit when the edit is undone', () => {
    const id = addGoal();
    st().editMilestone(id, edit({ title: 'New name' }));
    const undo = st().toast?.undo;
    const other = addGoal();
    undo?.();
    expect(st().milestones.map(m => [m.id, m.title])).toEqual([[id, SENTINEL_GOAL], [other, SENTINEL_GOAL]]);
  });

  it('refuses an empty name or “Done when” and changes nothing', () => {
    const id = addGoal();
    const goals = st().milestones;
    expect(st().editMilestone(id, edit({ title: '  ' }))).toBe('Give the goal a name.');
    expect(st().editMilestone(id, edit({ doneWhen: '' }))).toBe('Say how you’ll know it’s done.');
    expect(st().milestones).toBe(goals);
  });

  it('reopens only a dropped goal, and leaves an achieved one as it is', () => {
    const id = addGoal();
    const open = st().milestones;
    st().reopenMilestone(id);
    expect(st().milestones).toBe(open);
    st().dropMilestone(id);
    st().reopenMilestone(id);
    expect(st().milestones[0]?.status).toBe('open');

    st().achieveMilestone(id);
    const met = st().milestones;
    st().dropMilestone(id);
    st().reopenMilestone(id);
    expect(st().editMilestone(id, edit({ title: 'Other' }))).toBe('Only an open goal can be changed.');
    expect(st().milestones).toBe(met);
  });

  it('drops a goal, leaves its tasks alone, says so, and Undo restores the goal', () => {
    const id = addGoal();
    const goal = st().milestones[0]!;
    st().dropMilestone(id);
    expect(st().milestones[0]?.status).toBe('dropped');
    expect(st().toast?.message).toBe(`Dropped · ${SENTINEL_GOAL}`);
    st().toast?.undo?.();
    expect(st().milestones[0]).toEqual(goal);

    useStore.setState({ tasks: st().tasks.map((t, i) => (i ? t : { ...t, milestoneId: id })) });
    const tasks = st().tasks;
    st().dropMilestone(id);
    expect(st().toast?.message).toBe(`Dropped · ${SENTINEL_GOAL}. Its tasks stay on your list.`);
    expect(st().tasks).toBe(tasks);
  });
});

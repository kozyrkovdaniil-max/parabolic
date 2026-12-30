/**
 * The goals' part of the store (PAR-137): stating, changing, dropping and meeting a goal, and verified completion. A
 * slice of functions over the store's `set`/`get`, spread into the store so `store.ts` stays small.
 */
import type { AgentEvent, Id, Instant, Milestone, Task } from '@parabolic/shared';
import { goalProblem, type GoalEdit } from './goals';
import type { AppStore } from './store';

type Patch = Partial<AppStore>;
type SetFn = (partial: Patch | ((s: AppStore) => Patch)) => void;
type GetFn = () => AppStore;

export interface GoalActions {
  /** Returns the new goal's id, or '' when the title is empty. */
  addMilestone(input: { title: string; doneWhen: string; projectId: Id; deadline?: Instant; importance: number }): Id;
  /** Completes a task that has a "done when" the person has just confirmed. Does nothing for a task without one. */
  completeWithCriterion(id: Id): void;
  /** Only from the person's confirmation. */
  achieveMilestone(id: Id): void;
  /** Changes an open goal, never its tasks. Returns what is wrong, or null once saved, with Undo. */
  editMilestone(id: Id, edit: GoalEdit): string | null;
  /** Keeps every task. With Undo. */
  dropMilestone(id: Id): void;
  /** Only from `dropped`. */
  reopenMilestone(id: Id): void;
}

let seq = 0;
/**
 * Unique within a launch by the counter. The random part keeps ids apart across launches even when the clock is
 * pinned (the developer demo clock), so a new goal never takes the id of a saved one.
 */
const newId = (prefix: string, at: Instant) => `${prefix}-${at}-${++seq}${Math.random().toString(36).slice(2, 8)}`;

export function goalSlice(set: SetFn, get: GetFn): GoalActions {
  const log = (e: AgentEvent) => set(s => ({ agentEvents: [...s.agentEvents, e] }));
  const event = (runId: Id, body: DistributiveOmit<AgentEvent, 'id' | 'at' | 'runId'>) => {
    const at = get().now;
    log({ id: newId('evt', at), at, runId, ...body } as AgentEvent);
  };

  const replaceMilestone = (m: Milestone) => set(s => ({ milestones: s.milestones.map(x => (x.id === m.id ? m : x)) }));

  return {
    addMilestone(input) {
      const title = input.title.trim();
      if (!title) return '';
      const now = get().now;
      const id = newId('goal', now);
      const m: Milestone = {
        id, projectId: input.projectId, title, doneWhen: input.doneWhen.trim(),
        ...(input.deadline !== undefined ? { deadline: input.deadline } : {}),
        importance: Math.max(0, Math.min(100, input.importance)), status: 'open', createdAt: now,
      };
      set(s => ({ milestones: [...s.milestones, m] }));
      return id;
    },

    completeWithCriterion(id) {
      const task = get().tasks.find(t => t.id === id);
      if (!task || task.status === 'done' || !task.doneWhen) return;
      get().complete(id);
      const at = get().now;
      const criterion = task.doneWhen;
      set(s => ({ tasks: s.tasks.map(t => (t.id === id ? { ...t, verification: { method: 'criterion' as const, at, criterion } } : t)) }));
      event(newId('verify', at), { type: 'task.verified', taskId: id, method: 'criterion' });
    },

    achieveMilestone(id) {
      const m = get().milestones.find(x => x.id === id);
      if (!m || m.status !== 'open') return;
      const at = get().now;
      set(s => ({ milestones: s.milestones.map(x => (x.id === id ? { ...x, status: 'achieved' as const, achievedAt: at } : x)) }));
      event(newId('achieve', at), { type: 'milestone.achieved', milestoneId: id });
    },

    editMilestone(id, edit) {
      const m = get().milestones.find(x => x.id === id);
      if (!m || m.status !== 'open') return 'Only an open goal can be changed.';
      const title = edit.title.trim();
      const doneWhen = edit.doneWhen.trim();
      const problem = goalProblem({ title, doneWhen, projectId: m.projectId });
      if (problem) return problem;
      const words = title !== m.title || doneWhen !== m.doneWhen;
      const importance = Math.max(0, Math.min(100, edit.importance));
      if (!words && importance === m.importance && (edit.deadline ?? undefined) === m.deadline) return null;
      const { deadline: _deadline, ...rest } = m;
      replaceMilestone({ ...rest, title, doneWhen, importance, ...(edit.deadline !== null ? { deadline: edit.deadline } : {}) });
      get().showToast('Changes saved', () => replaceMilestone(m));
      return null;
    },

    dropMilestone(id) {
      const s = get();
      const m = s.milestones.find(x => x.id === id);
      if (!m || m.status !== 'open') return;
      replaceMilestone({ ...m, status: 'dropped' });
      const hasTasks = s.tasks.some(t => t.milestoneId === id);
      get().showToast(`Dropped · ${m.title}${hasTasks ? '. Its tasks stay on your list.' : ''}`, () => replaceMilestone(m));
    },

    reopenMilestone(id) {
      const m = get().milestones.find(x => x.id === id);
      if (m?.status === 'dropped') replaceMilestone({ ...m, status: 'open' });
    },
  };
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** After `finishSession`: a session that ended `done` and left its task done is the task's verification. */
export function recordSessionVerification(set: SetFn, get: GetFn, session: { id: Id; taskId: Id; outcome: string; endedAt: Instant }): void {
  if (session.outcome !== 'done') return;
  const task: Task | undefined = get().tasks.find(t => t.id === session.taskId);
  if (!task || task.status !== 'done') return;
  const at = session.endedAt;
  set(s => ({ tasks: s.tasks.map(t => (t.id === task.id ? { ...t, verification: { method: 'session' as const, at, sessionId: session.id } } : t)) }));
  const now = get().now;
  set(s => ({ agentEvents: [...s.agentEvents, { id: newId('evt', now), at: now, runId: newId('verify', now), type: 'task.verified', taskId: task.id, method: 'session' }] }));
}

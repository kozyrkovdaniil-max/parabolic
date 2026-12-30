/**
 * What happened today, newest first, for the Home activity stack. Built only from
 * things the app has actually recorded; nothing is invented.
 */
import { dayDiff, formatHM, type FixedEvent, type FocusSession, type Instant, type Recommendation, type SubjectiveReport, type Task } from '@parabolic/shared';
import { todaysCheckIn } from './check-in';
import { isTaskRecommendation } from './recommendations';

export interface ActivityItem {
  id: string;
  kind: 'done' | 'focus' | 'moved' | 'added' | 'suggest' | 'rain' | 'upcoming' | 'checkin' | 'goal' | 'deadline' | 'missed' | 'focusing';
  title: string;
  detail: string;
  /** A second, quieter line (the upcoming event's source). */
  sub?: string;
  /** For an open focus session: the task it opens. */
  taskId?: string;
  /** For a goal row: the goal it opens. */
  goalId?: string;
  at: Instant;
}

export const ACTIVITY_LIMIT = 3;

export function buildActivity(a: {
  now: Instant; tz: string; tasks: Task[]; sessions: FocusSession[]; recs: Recommendation[]; pending: Recommendation[];
  /** An umbrella line from the forecast, when rain is coming today. It reads first because it is about now. */
  rain?: { title: string; detail: string };
  /** Fixed events; the next one still to come today ends the list, faded, as in Home v2. */
  events?: FixedEvent[];
  /** Self-reports; with none recorded today, a check-in prompt leads the list. Leave out to skip the prompt. */
  reports?: SubjectiveReport[];
  /** Goals waiting on the person: every task is done (see `goalsNeedingYou`). */
  goals?: { id: string; title: string; detail: string }[];
  /** Tasks that cannot all be done by their deadlines: one row that opens the question (see `conflictWords`). */
  deadline?: { title: string; detail: string } | null;
  /** Tasks whose planned time passed (see `missedTasks`): one row that opens the review, above everything else. */
  missed?: number;
  /** The open focus session (PAR-164): the first row, since it is the thing being done. */
  focusing?: { taskId: string; title: string; min: number } | null;
  /** Most items returned; Home shows three, the Activity screen's "Earlier today" takes them all. */
  limit?: number;
}): ActivityItem[] {
  const { now, tz, tasks, sessions, recs, pending, rain } = a;
  const today = (t: Instant | undefined) => t != null && dayDiff(now, t, tz) === 0 && t <= now + 60_000;
  const byId = new Map(tasks.map(t => [t.id, t]));
  const out: ActivityItem[] = [];
  if (a.reports && !todaysCheckIn(a.reports, now, tz)) {
    out.push({ id: 'checkin', kind: 'checkin', title: 'How are you today?', detail: 'Check in: energy and tiredness. Takes ten seconds', at: now + 2 });
  }
  if (a.focusing) {
    const f = a.focusing;
    out.push({ id: 'focusing', kind: 'focusing', title: `${f.title} · ${f.min} min in`, detail: 'Focus session', taskId: f.taskId, at: now + 4 });
  }
  if (a.missed) {
    const one = a.missed === 1;
    out.push({ id: 'missed', kind: 'missed', title: `${a.missed} ${one ? 'task' : 'tasks'} didn't happen`, detail: `Decide what to do with ${one ? 'it' : 'them'}`, at: now + 3 });
  }
  if (rain) out.push({ id: 'rain', kind: 'rain', title: rain.title, detail: rain.detail, at: now + 1 });

  if (a.deadline) out.push({ id: 'deadline-conflict', kind: 'deadline', title: a.deadline.title, detail: a.deadline.detail, at: now });
  for (const g of a.goals ?? []) out.push({ id: `g:${g.id}`, kind: 'goal', title: g.title, detail: g.detail, goalId: g.id, at: now });

  for (const r of pending) {
    if (!isTaskRecommendation(r)) continue;
    const t = byId.get(r.taskId);
    if (t) out.push({ id: `p:${r.id}`, kind: 'suggest', title: t.title, detail: 'could move to tomorrow. Needs your approval', at: now });
  }
  for (const r of recs) {
    if (!isTaskRecommendation(r)) continue;
    const t = byId.get(r.taskId);
    if (t && r.decision === 'approved' && today(r.decidedAt) && r.proposedStart != null) {
      out.push({ id: `m:${r.id}`, kind: 'moved', title: t.title, detail: `moved to ${formatHM(r.proposedStart, tz)}`, at: r.decidedAt! });
    }
  }
  for (const s of sessions) {
    if (!today(s.endedAt) || s.id === 'seed-session') continue;
    out.push({ id: `f:${s.id}`, kind: 'focus', title: byId.get(s.taskId)?.title ?? 'Focus session', detail: `focused for ${s.activeMin} min`, at: s.endedAt });
  }
  for (const t of tasks) {
    if (t.status === 'done' && today(t.completedAt)) out.push({ id: `d:${t.id}`, kind: 'done', title: t.title, detail: 'completed', at: t.completedAt! });
    else if (today(t.createdAt) && (t.id.startsWith('c') || t.id.startsWith('onb-'))) out.push({ id: `a:${t.id}`, kind: 'added', title: t.title, detail: t.scheduledAt != null ? `added at ${formatHM(t.scheduledAt, tz)}` : 'added to your queue', at: t.createdAt });
  }
  const next = (a.events ?? []).filter(e => e.start > now && dayDiff(now, e.start, tz) === 0).sort((x, y) => x.start - y.start)[0];
  const upcoming: ActivityItem[] = next ? [{
    id: `u:${next.id}`, kind: 'upcoming', title: next.title, at: next.start,
    detail: next.start - now < 60 * 60_000 ? `in ${Math.max(1, Math.round((next.start - now) / 60_000))} min` : `at ${formatHM(next.start, tz)}`,
    sub: next.source === 'device_calendar' ? 'Fixed event from your calendar' : 'Fixed event',
  }] : [];
  return [...out.sort((x, y) => y.at - x.at).slice(0, (a.limit ?? ACTIVITY_LIMIT) - upcoming.length), ...upcoming];
}

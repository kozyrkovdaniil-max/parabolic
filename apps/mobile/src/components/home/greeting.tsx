import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Press } from '@/components/press';
import { paper } from '@/design/paper-tokens';
import {
  MONTH_NAMES, WEEKDAY_SHORT, dayDiff, minuteOfDay, startOfDay, toWall,
  type FixedEvent, type Instant, type Task,
} from '@parabolic/shared';
import { home } from '@/design/home-tokens';
import { CheckGlyph, CountGlyph, MeetingGlyph } from './glyphs';

export interface DaySummary {
  relation: 'today' | 'tomorrow' | 'yesterday' | 'future' | 'past';
  events: number;
  meetings: number;
  tasks: number;
}

const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Counts for one local day. Today counts only what is still ahead; other days count everything.
 * Events = fixed commitments that are not meetings. Tasks = open tasks due or scheduled that day
 * (for past days: tasks completed that day).
 */
export function summarize(day: Instant, now: Instant, timeZone: string, events: FixedEvent[], tasks: Task[]): DaySummary {
  const d = dayDiff(now, day, timeZone);
  const relation = d === 0 ? 'today' : d === 1 ? 'tomorrow' : d === -1 ? 'yesterday' : d > 0 ? 'future' : 'past';
  const day0 = startOfDay(day, timeZone);
  const onDay = (t: Instant) => startOfDay(t, timeZone) === day0;
  const ahead = (e: FixedEvent) => d !== 0 || e.end > now;
  const evs = events.filter(e => onDay(e.start) && ahead(e));
  const open = (t: Task) => t.status === 'todo' || t.status === 'in_progress';
  const taskCount = d < 0
    ? tasks.filter(t => t.completedAt != null && onDay(t.completedAt)).length
    : tasks.filter(t => open(t) && ((t.deadline != null && onDay(t.deadline)) || (t.scheduledAt != null && onDay(t.scheduledAt)))).length;
  return {
    relation,
    events: evs.filter(e => e.kind !== 'meeting').length,
    meetings: evs.filter(e => e.kind === 'meeting').length,
    tasks: taskCount,
  };
}

export function salutation(now: Instant, tz: string) {
  const m = minuteOfDay(now, tz);
  return m < 12 * 60 ? 'Good morning.' : m < 18 * 60 ? 'Good afternoon.' : 'Good evening.';
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const Greeting = memo(function Greeting({ day, hello, timeZone, summary, onEvents, onTasks }: {
  day: Instant; /** The salutation for today ('Good morning.'); only today's greeting uses it. */ hello: string; timeZone: string; summary: DaySummary; onEvents(): void; onTasks(): void;
}) {
  const w = toWall(day, timeZone);
  const s = summary;
  const opener = s.relation === 'today' ? hello
    : s.relation === 'tomorrow' ? 'Tomorrow.'
      : s.relation === 'yesterday' ? 'Yesterday.'
        : `${WEEKDAY_LONG[w.weekday]}, ${w.day} ${MONTH_NAMES[w.month - 1]}.`;
  const lead = s.relation === 'past' || s.relation === 'yesterday' ? 'You had' : 'You have';
  const tail = s.relation === 'today' ? 'today.' : s.relation === 'tomorrow' ? 'tomorrow.' : s.relation === 'future' ? `on ${WEEKDAY_SHORT[w.weekday]}.` : '';
  const tasksWord = s.relation === 'past' || s.relation === 'yesterday' ? plural(s.tasks, 'task done', 'tasks done') : plural(s.tasks, 'task', 'tasks');
  const label = `${opener} ${lead} ${s.events} ${plural(s.events, 'event', 'events')}, ${s.meetings} ${plural(s.meetings, 'meeting', 'meetings')} and ${s.tasks} ${tasksWord} ${tail}`;

  // Four explicit lines, laid out as rows so icons keep their size on iOS, Android and web.
  return (
    <View accessible accessibilityLabel={label}>
      <Line><Muted>{opener}</Muted></Line>
      <Line>
        <Muted>{lead}</Muted>
        <Link onPress={onEvents} label="Open timeline">
          <View style={[styles.icon, { width: 23, height: 23, marginLeft: 7, marginRight: 7 }]}><CountGlyph n={s.events} width={23} height={23} /></View>
          <Strong>{plural(s.events, 'event', 'events')},</Strong>
        </Link>
      </Line>
      <Line>
        <Link onPress={onEvents} label="Open timeline">
          <View style={[styles.icon, { width: 23, height: 23, marginLeft: 0, marginRight: 8 }]}><MeetingGlyph size={23} /></View>
          <Strong>{s.meetings} {plural(s.meetings, 'meeting', 'meetings')}</Strong>
        </Link>
        <Muted> and</Muted>
      </Line>
      <Line>
        <Link onPress={onTasks} label="Open feed">
          <View style={[styles.icon, { width: 23, height: 23, marginLeft: 0, marginRight: 8 }]}><CheckGlyph size={23} /></View>
          <Strong>{s.tasks} {tasksWord}</Strong>
        </Link>
        {tail ? <Muted> {tail}</Muted> : <Muted>.</Muted>}
      </Line>
    </View>
  );
});

const Line = ({ children }: { children: ReactNode }) => <View style={styles.line}>{children}</View>;
const Muted = ({ children }: { children: ReactNode }) => <Text style={[home.type.greeting, { color: paper.color.textPrimary }]}>{children}</Text>;
const Strong = ({ children }: { children: ReactNode }) => <Text style={[home.type.greeting, { color: paper.color.textPrimary }]}>{children}</Text>;
const Link = ({ children, onPress, label }: { children: ReactNode; onPress(): void; label: string }) => (
  <Press onPress={onPress} accessibilityRole="link" accessibilityLabel={label} style={styles.link}>
    {children}
  </Press>
);

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', minHeight: home.type.greeting.lineHeight },
  link: { flexDirection: 'row', alignItems: 'center' },
  icon: { flexShrink: 0 },
});

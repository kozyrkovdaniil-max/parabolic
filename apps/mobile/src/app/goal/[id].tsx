import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { formatDuration, type Task } from '@parabolic/shared';
import { Press } from '@/components/press';
import { Screen } from '@/components/screen';
import { Button, Card, Icon } from '@/design/primitives';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { dayLabel, goalSummary } from '@/state/goals';
import { dueWords } from '@/state/profile';
import { useStore } from '@/state/store';

/**
 * One goal (Paper: "Goals / 3 Goal, before asking"): what it is, how it will be judged, and its tasks. The goal is
 * met only when the person says so.
 */
export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { milestones, tasks, projects, now, settings } = useStore(useShallow(s => ({
    milestones: s.milestones, tasks: s.tasks, projects: s.projects, now: s.now, settings: s.settings,
  })));
  const achieve = useStore(s => s.achieveMilestone);
  const toast = useStore(s => s.showToast);
  const drop = useStore(s => s.dropMilestone);
  const reopen = useStore(s => s.reopenMilestone);

  const tz = settings.timeZone;
  const milestone = milestones.find(m => m.id === id);
  const summary = useMemo(() => (milestone ? goalSummary(milestone, tasks, now, tz) : null), [milestone, tasks, now, tz]);

  if (!milestone || !summary) return <Screen title="This goal no longer exists."><View /></Screen>;
  const project = projects.find(p => p.id === milestone.projectId);
  const mine = tasks.filter(t => t.milestoneId === milestone.id);

  const dropGoal = () => {
    haptic.tap();
    drop(milestone.id);
  };
  const confirmMet = () => {
    achieve(milestone.id);
    haptic.success();
    toast(`Goal met · ${milestone.title}`);
  };

  return (
    <Screen title="">
      <View style={styles.head}>
        <Text style={styles.eyebrow}>Goal{project ? ` · ${project.name}` : ''}</Text>
        <Text style={styles.title} accessibilityRole="header">{milestone.title}</Text>
      </View>
      <View style={styles.doneWhen} accessible accessibilityLabel={`Done when: ${milestone.doneWhen}`}>
        <View style={styles.bar} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.label}>Done when</Text>
          <Text style={styles.criterion}>{milestone.doneWhen}</Text>
        </View>
      </View>
      <View style={styles.meta}>
        <Icon n={summary.state === 'achieved' ? 'check' : 'flag'} s={16} c={paper.color.textSecondary} />
        <Text style={styles.metaText}>
          {summary.dueInDays !== undefined && milestone.deadline !== undefined ? `${dueWords(summary.dueInDays)}, ${dayLabel(milestone.deadline, tz)} · ` : ''}{summary.line}
        </Text>
      </View>

      {summary.state === 'to_confirm' && (
        <Card style={styles.block}>
          <Text style={[styles.eyebrow, { color: paper.color.accentYellow }]}>Needs you</Text>
          <Text style={styles.blockTitle}>{mine.length === 1 ? 'Its task is done.' : `All ${mine.length} tasks are done.`} Is this true?</Text>
          <Text style={styles.quote}>{milestone.doneWhen}</Text>
          <Button label="Yes, the goal is met" icon="check" onPress={confirmMet} />
          <Text style={styles.note}>Only you decide this. If it isn’t true yet, leave it open.</Text>
        </Card>
      )}

      {mine.length > 0 && (
        <View style={styles.tasks}>
          <Text style={styles.section} accessibilityRole="header">Tasks</Text>
          {mine.map((t, i) => <TaskRow key={t.id} task={t} last={i === mine.length - 1} />)}
        </View>
      )}
      {milestone.status === 'open' && (
        <View style={styles.add}>
          <Button kind="secondary" label="Add a task" icon="plus" onPress={() => router.push({ pathname: '/capture', params: { milestoneId: milestone.id } })} />
        </View>
      )}

      {milestone.status === 'open' && (
        <View style={styles.manage}>
          <Button kind="secondary" label="Edit goal" onPress={() => router.push({ pathname: '/goal-new', params: { id: milestone.id } })} />
          <Button kind="secondary" label="Drop goal" onPress={dropGoal} />
        </View>
      )}
      {milestone.status === 'dropped' && (
        <View style={styles.manage}>
          <Button label="Reopen goal" onPress={() => { haptic.tap(); reopen(milestone.id); }} />
        </View>
      )}
    </Screen>
  );
}

function doneWords(t: Task): string {
  if (t.verification?.method === 'criterion') return 'Done · you confirmed it';
  if (t.verification?.method === 'session') return 'Done · finished in a focus session';
  return 'Done';
}

function TaskRow({ task, last }: { task: Task; last: boolean }) {
  const done = task.status === 'done';
  const sub = done ? doneWords(task) : formatDuration(task.estimateMin);
  return (
    <Press to={0.985} accessibilityRole="button" accessibilityLabel={`${task.title}. ${sub}. Open task.`}
      onPress={() => { haptic.tap(); router.push({ pathname: '/task/[id]', params: { id: task.id } }); }} style={[styles.task, !last && styles.rowLine]}>
      <View style={[styles.box, done && styles.boxDone]}>{done && <Icon n="check" s={12} c={paper.color.bg} />}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.taskTitle, done && { color: paper.color.textSecondary }]} numberOfLines={2}>{task.title}</Text>
        <Text style={styles.small}>{sub}</Text>
      </View>
      <Icon n="right" s={16} c={paper.color.textTertiary} />
    </Press>
  );
}

const styles = StyleSheet.create({
  head: { gap: 6, marginTop: 6 },
  eyebrow: { ...paper.type.eyebrow, color: paper.color.accentCobalt, textTransform: 'uppercase' },
  title: { ...paper.type.headline, color: paper.color.textPrimary },
  doneWhen: { flexDirection: 'row', gap: 12, marginTop: 4 },
  bar: { width: 3, borderRadius: 2, backgroundColor: paper.color.accentCobalt },
  label: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 16, fontWeight: '700' },
  criterion: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 24 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaText: { flex: 1, color: paper.color.textSecondary, fontSize: 15, lineHeight: 22 },
  block: { gap: 12, marginTop: 12 },
  blockTitle: { color: paper.color.textPrimary, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  quote: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 24 },
  note: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  section: { flex: 1, color: paper.color.textPrimary, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  small: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 18 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: paper.color.surfaceChip },
  tasks: { marginTop: 16 },
  add: { marginTop: 12 },
  manage: { gap: 10, marginTop: 20 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  taskTitle: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: paper.color.surfaceSelected, alignItems: 'center', justifyContent: 'center' },
  boxDone: { backgroundColor: paper.color.textPrimary, borderColor: paper.color.textPrimary },
});

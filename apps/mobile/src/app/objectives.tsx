import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Icon, Ring } from '@/design/primitives';
import { ObjectiveName } from '@/components/objective-name';
import { Screen } from '@/components/screen';
import { Press } from '@/components/press';
import { profileText } from '@/components/profile/parts';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { projectHue } from '@/design/tokens';
import { useEngineInput } from '@/state/engine';
import { droppedGoals, goalsFor, type GoalSummary } from '@/state/goals';
import { dueWords, objectiveSummary, type ObjectiveSummary } from '@/state/profile';
import { useStore } from '@/state/store';
import type { Milestone } from '@parabolic/shared';

const FALLBACK = [paper.color.accentCobalt, '#6FC4F5', '#9ADBFF', paper.color.icon];

/** Every objective with how far it has come, the one task that moves it next, and its goals (Paper: "Goals / 1 Objectives with goals"). */
export default function ObjectivesScreen() {
  const input = useEngineInput();
  const projects = useStore(s => s.projects);
  const milestones = useStore(s => s.milestones);
  const addProject = useStore(s => s.addProject);
  const [adding, setAdding] = useState(false);
  const tz = input.settings.timeZone;
  const list = useMemo(() => projects.map(p => objectiveSummary({ project: p, tasks: input.tasks, now: input.now, tz })), [projects, input.tasks, input.now, tz]);
  const open = list.reduce((n, s) => n + s.open, 0);
  const done = list.reduce((n, s) => n + s.done, 0);
  const total = list.reduce((n, s) => n + s.total, 0);

  return (
    <Screen title="Objectives">
      {list.length > 0 ? (
        <Text style={profileText.lede}>
          <Text style={profileText.strong}>{list.length} {list.length === 1 ? 'objective' : 'objectives'}</Text>, {open} open {open === 1 ? 'task' : 'tasks'}
          {total ? `, ${Math.round((done / total) * 100)}% of all tasks done.` : '.'} Ranking favours tasks that move these forward.
        </Text>
      ) : (
        <Card style={styles.empty}>
          <Icon n="target" s={28} />
          <Text style={styles.name}>No objectives yet</Text>
          <Text style={profileText.lede}>An objective is something you are working toward. Tasks and goals belong to one, and ranking weighs how much a task moves it.</Text>
        </Card>
      )}
      {adding ? (
        <Card><ObjectiveName action="Add objective" onSave={addProject} onDone={() => setAdding(false)} /></Card>
      ) : <Button kind="secondary" icon="plus" label="Add an objective" onPress={() => setAdding(true)} />}
      {list.map((s, i) => <Objective key={s.project.id} s={s} goals={goalsFor(s.project.id, { milestones, tasks: input.tasks }, input.now, tz)} dropped={droppedGoals(s.project.id, milestones)} hue={projectHue[s.project.id] ?? FALLBACK[i % FALLBACK.length] ?? paper.color.accentCobalt} />)}
      {list.length > 0 && <Text style={styles.note}>Progress counts finished tasks, not time spent.</Text>}
    </Screen>
  );
}

function Objective({ s, hue, goals, dropped }: { s: ObjectiveSummary; hue: string; goals: GoalSummary[]; dropped: Milestone[] }) {
  const [showDropped, setShowDropped] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const rename = useStore(st => st.renameProject);
  const pct = Math.round(s.progress * 100);
  const urgent = s.dueInDays != null && s.dueInDays <= 1;
  const next = s.next;
  return (
    <Card style={styles.card}>
      {renaming && <ObjectiveName initial={s.project.name} action="Save name" onSave={name => rename(s.project.id, name)} onDone={() => setRenaming(false)} />}
      <View style={styles.head} accessible accessibilityLabel={`${s.project.name}. ${s.project.goal}. ${s.done} of ${s.total} tasks done, ${pct} percent.`}>
        <Ring value={pct} size={56} stroke={4} tone={hue} label={<Text style={styles.pct}>{pct}<Text style={styles.pctSign}>%</Text></Text>} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.name}>{s.project.name}</Text>
          {s.project.goal ? <Text style={styles.goal}>{s.project.goal}</Text> : null}
        </View>
      </View>

      {next ? (
        <Press to={0.985} accessibilityRole="button" accessibilityLabel={`Next: ${next.title}${s.dueInDays != null ? `. ${dueWords(s.dueInDays)}` : ''}. Open task.`}
          onPress={() => { haptic.tap(); router.push({ pathname: '/task/[id]', params: { id: next.id } }); }} style={styles.next}>
          <View style={[styles.nextBar, { backgroundColor: hue }]} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.nextLabel}>Next</Text>
            <Text style={styles.nextTitle} numberOfLines={2}>{next.title}</Text>
          </View>
          {s.dueInDays != null && <Text style={[styles.due, urgent && { color: paper.color.accentYellow }]}>{dueWords(s.dueInDays)}</Text>}
          <Icon n="right" s={16} c={paper.color.textTertiary} />
        </Press>
      ) : (
        <View style={styles.next}>
          <Icon n="check" s={18} />
          <Text style={[styles.goal, { flex: 1 }]}>{s.total ? 'Nothing open. Everything here is done.' : 'No tasks yet. Add one with the plus on Home.'}</Text>
        </View>
      )}

      <View style={styles.counts}>
        <Count n={s.open} label="open" />
        <Count n={s.done} label="done" />
        <View style={styles.segments} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: Math.min(s.total, 12) }, (_, k) => (
            <View key={k} style={[styles.segment, k < Math.round(s.progress * Math.min(s.total, 12)) && { backgroundColor: hue }]} />
          ))}
        </View>
      </View>

      <View>
        <Text style={styles.nextLabel}>Goals</Text>
        {goals.map(g => (
          <Press key={g.milestone.id} to={0.985} accessibilityRole="button"
            accessibilityLabel={`Goal: ${g.milestone.title}. ${g.line}${g.dueInDays != null ? `. ${dueWords(g.dueInDays)}` : ''}. Open goal.`}
            onPress={() => { haptic.tap(); router.push({ pathname: '/goal/[id]', params: { id: g.milestone.id } }); }} style={styles.goalRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.nextTitle} numberOfLines={2}>{g.milestone.title}</Text>
              <Text style={[styles.goalLine, g.needsYou && { color: paper.color.accentYellow }]}>{g.line}</Text>
            </View>
            {g.dueInDays != null && <Text style={styles.due}>{dueWords(g.dueInDays)}</Text>}
            <Icon n="right" s={16} c={paper.color.textTertiary} />
          </Press>
        ))}
        {dropped.length > 0 && (
          <Press to={0.985} accessibilityRole="button" accessibilityState={{ expanded: showDropped }} accessibilityLabel={`Dropped goals, ${dropped.length}`}
            onPress={() => { haptic.tap(); setShowDropped(v => !v); }} style={styles.goalRow}>
            <Text style={[styles.goalLine, { flex: 1 }]}>Dropped goals · {dropped.length}</Text>
            <Icon n={showDropped ? 'down' : 'right'} s={16} c={paper.color.textTertiary} />
          </Press>
        )}
        {showDropped && dropped.map(m => (
          <Press key={m.id} to={0.985} accessibilityRole="button" accessibilityLabel={`Dropped goal: ${m.title}. Open goal.`}
            onPress={() => { haptic.tap(); router.push({ pathname: '/goal/[id]', params: { id: m.id } }); }} style={styles.goalRow}>
            <Text style={[styles.goal, { flex: 1 }]} numberOfLines={2}>{m.title}</Text>
            <Icon n="right" s={16} c={paper.color.textTertiary} />
          </Press>
        ))}
        <Press to={0.97} accessibilityRole="button" accessibilityLabel={`Add a goal to ${s.project.name}`}
          onPress={() => { haptic.tap(); router.push({ pathname: '/goal-new', params: { projectId: s.project.id } }); }} style={styles.addGoal}>
          <Icon n="plus" s={16} c={paper.color.accentCobalt} />
          <Text style={styles.addGoalText}>Add a goal</Text>
        </Press>
        {!renaming && (
          <Press to={0.97} accessibilityRole="button" accessibilityLabel={`Rename ${s.project.name}`}
            onPress={() => { haptic.tap(); setRenaming(true); }} style={styles.addGoal}>
            <Text style={[styles.addGoalText, { color: paper.color.textSecondary }]}>Rename objective</Text>
          </Press>
        )}
      </View>
    </Card>
  );
}

function Count({ n, label }: { n: number; label: string }) {
  return <Text style={styles.count}><Text style={styles.countN}>{n}</Text> {label}</Text>;
}

const styles = StyleSheet.create({
  empty: { alignItems: 'flex-start', gap: 10 },
  card: { gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  pct: { color: paper.color.textPrimary, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  pctSign: { color: paper.color.textSecondary, fontSize: 11, fontWeight: '700' },
  name: { color: paper.color.textPrimary, fontSize: 20, lineHeight: 24, fontWeight: '700', letterSpacing: -0.4 },
  goal: { color: paper.color.textSecondary, fontSize: 15, lineHeight: 20 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, backgroundColor: paper.color.surfaceChip },
  nextBar: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  nextLabel: { ...paper.type.eyebrow, color: paper.color.textTertiary, textTransform: 'uppercase' },
  nextTitle: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  due: { color: paper.color.textSecondary, fontSize: 13, fontWeight: '700' },
  counts: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  count: { color: paper.color.textSecondary, fontSize: 13 },
  countN: { color: paper.color.textPrimary, fontWeight: '700', fontVariant: ['tabular-nums'] },
  segments: { flex: 1, flexDirection: 'row', gap: 3, justifyContent: 'flex-end' },
  segment: { flex: 1, maxWidth: 14, height: 4, borderRadius: 2, backgroundColor: paper.color.surfaceSelected },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: paper.color.surfaceChip },
  goalLine: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 18 },
  addGoal: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  addGoalText: { color: paper.color.accentCobalt, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  note: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});

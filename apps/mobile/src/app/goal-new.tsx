import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { formatDeadline } from '@parabolic/shared';
import { ObjectiveName } from '@/components/objective-name';
import { Sheet } from '@/components/sheet';
import { Chip, Segmented } from '@/design/primitives';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { GOAL_DONE_WHEN_MAX, GOAL_TITLE_MAX, IMPORTANCE, IMPORTANCE_OPTIONS, goalDeadlines, goalProblem, importanceKey, pickImportance } from '@/state/goals';
import { useStore } from '@/state/store';

/**
 * State a goal: what it is, and how you will know it is done (Paper: "Goals / 2 New goal"). Saving keeps it on
 * the phone; its tasks are added on the goal's own screen.
 * With an `id` it edits that open goal instead. Its objective and its tasks stay as they are.
 */
export default function GoalNewSheet() {
  const { projectId, id } = useLocalSearchParams<{ projectId?: string; id?: string }>();
  const projects = useStore(s => s.projects);
  const now = useStore(s => s.now);
  const tz = useStore(s => s.settings.timeZone);
  const addMilestone = useStore(s => s.addMilestone);
  const editMilestone = useStore(s => s.editMilestone);
  const addProject = useStore(s => s.addProject);
  const goal = useStore(s => (id ? s.milestones.find(m => m.id === id) : undefined));
  const [title, setTitle] = useState(goal?.title ?? '');
  const [doneWhen, setDoneWhen] = useState(goal?.doneWhen ?? '');
  const [deadline, setDeadline] = useState<number | null>(goal?.deadline ?? null);
  const [project, setProject] = useState(projectId && projects.some(p => p.id === projectId) ? projectId : projects[0]?.id ?? '');
  /** Null until tapped: an edited goal then keeps its own number, which need not be one of the three. */
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState('');
  const deadlines = useMemo(() => goalDeadlines(now, tz), [now, tz]);

  if (id && goal?.status !== 'open') return <Sheet title="This goal can’t be edited."><View /></Sheet>;
  if (!id && !projects.length) return (
    <Sheet title="Add an objective first">
      <Text style={styles.hint}>Every goal belongs to one: something you are working toward, such as a project or a skill.</Text>
      <ObjectiveName action="Add objective" onSave={addProject} />
    </Sheet>
  );

  const stored = goal?.importance ?? IMPORTANCE.a_lot;
  const importance = picked ?? stored;
  // An objective added from this sheet is the one chosen.
  const chosen = projects.some(p => p.id === project) ? project : projects[0]?.id ?? '';
  const custom = deadline !== null && !deadlines.some(d => d.at === deadline);
  const save = () => {
    if (goal) {
      const problem = editMilestone(goal.id, { title, doneWhen, deadline, importance });
      if (problem) { setError(problem); haptic.warn(); return; }
      haptic.success();
      router.back();
      return;
    }
    const problem = goalProblem({ title, doneWhen, projectId: chosen });
    if (problem) { setError(problem); haptic.warn(); return; }
    const added = addMilestone({ title, doneWhen, projectId: chosen, deadline: deadline ?? undefined, importance });
    if (!added) return;
    haptic.success();
    router.back();
    router.push({ pathname: '/goal/[id]', params: { id: added } });
  };

  return (
    <Sheet title={goal ? 'Edit goal' : 'New goal'} tone="cobalt" footer={{ label: goal ? 'Save changes' : 'Save goal', onPress: save }}
      footerNote={error || 'Saved on this phone.'}>
      <Field label="Goal">
        <TextInput value={title} onChangeText={t => { setTitle(t); setError(''); }} placeholder="What do you want to reach?" placeholderTextColor={paper.color.textTertiary}
          accessibilityLabel="Goal" style={styles.title} multiline maxLength={GOAL_TITLE_MAX} autoFocus={!goal} />
      </Field>
      <Field label="Done when">
        <TextInput value={doneWhen} onChangeText={t => { setDoneWhen(t); setError(''); }} placeholder="How will you know it’s done?" placeholderTextColor={paper.color.textTertiary}
          accessibilityLabel="Done when" style={styles.box} multiline maxLength={GOAL_DONE_WHEN_MAX} />
        <Text style={styles.hint}>Something you can check yourself. You confirm it at the end; nothing else decides it.</Text>
      </Field>
      <Field label="Due">
        <View style={styles.wrap}>
          {custom && <Chip label={formatDeadline(deadline, now, tz)} on onPress={() => undefined} />}
          {deadlines.map(d => <Chip key={d.key} label={d.label} on={deadline === (d.at ?? null)} onPress={() => setDeadline(d.at ?? null)} />)}
        </View>
        {goal && <Text style={styles.hint}>Tasks already added keep their own dates.</Text>}
      </Field>
      {!goal && (
        <Field label="Objective">
          <View style={styles.wrap}>
            {projects.map(p => <Chip key={p.id} label={p.name} on={chosen === p.id} onPress={() => { setProject(p.id); setError(''); }} />)}
          </View>
        </Field>
      )}
      <Field label="How much it matters">
        <Segmented label="How much it matters" value={importanceKey(importance)} options={IMPORTANCE_OPTIONS} onChange={k => setPicked(pickImportance(stored, k))} />
      </Field>
    </Sheet>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={{ gap: 8 }}><Text style={styles.label}>{label}</Text>{children}</View>;
}

const styles = StyleSheet.create({
  label: { color: paper.color.textSecondary, fontSize: 13, fontWeight: '700' },
  title: { color: paper.color.textPrimary, fontSize: 22, lineHeight: 28, fontWeight: '700', paddingVertical: 4, textAlignVertical: 'top' },
  box: {
    minHeight: 72, paddingHorizontal: 16, paddingVertical: 12, borderRadius: paper.radius.md, backgroundColor: paper.color.surfaceSolid,
    color: paper.color.textPrimary, fontSize: 15, lineHeight: 21, textAlignVertical: 'top',
  },
  hint: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 18 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});

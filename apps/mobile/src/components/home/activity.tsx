import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Press } from '@/components/press';
import { router } from 'expo-router';
import { openFocus } from '@/components/focus/open';
import { LedgerRow } from '@/design/primitives';
import { paper } from '@/design/paper-tokens';
import { haptic } from '@/design/motion';
import { formatHM } from '@parabolic/shared';
import { useStore } from '@/state/store';
import type { ActivityItem } from '@/state/activity';

/**
 * What happened today, in the app's own words: a time, a title, one quiet line. Empty is a calm sentence, not a blank.
 * The last row fades: older news matters less. (Paper: "Round 5 / Home · ledger feed".)
 */
export const ActivityStack = memo(function ActivityStack({ items }: { items: ActivityItem[] }) {
  const tz = useStore(s => s.settings.timeZone);
  if (!items.length) return <Text style={styles.empty}>Nothing yet today. Your first finished task will show up here.</Text>;
  return (
    <View style={styles.stack}>
      {items.map((it, i) => {
        const faded = it.kind === 'upcoming' || (items.length > 1 && i === items.length - 1 && !items.some(x => x.kind === 'upcoming'));
        const now = it.kind === 'suggest' || it.kind === 'rain' || it.kind === 'checkin' || it.kind === 'goal' || it.kind === 'deadline' || it.kind === 'missed' || it.kind === 'focusing';
        const needs = it.kind === 'suggest' || it.kind === 'goal' || it.kind === 'deadline' || it.kind === 'missed';
        const detail = it.kind === 'suggest' ? 'could move to tomorrow. Needs your approval' : it.kind === 'upcoming' && it.sub ? `${it.detail}. ${it.sub}` : it.detail;
        const goalId = it.goalId;
        const taskId = it.taskId;
        const onPress = taskId ? () => { haptic.tap(); openFocus(taskId); }
          : it.kind === 'checkin' ? () => { haptic.tap(); router.push('/check-in'); }
          : it.kind === 'missed' ? () => { haptic.tap(); router.push('/day-review'); }
          : it.kind === 'deadline' ? () => { haptic.tap(); router.push('/deadline-conflict'); }
          : goalId ? () => { haptic.tap(); router.push({ pathname: '/goal/[id]', params: { id: goalId } }); } : undefined;
        return <LedgerRow key={it.id} lane={now ? 'Now' : formatHM(it.at, tz)} title={it.title} detail={detail} detailColor={needs ? paper.color.accentYellow : undefined} faded={faded} onPress={onPress} />;
      })}
    </View>
  );
});

/** After the workday: a quiet way into the day's review, with nothing to answer. */
export const ReviewToday = memo(function ReviewToday() {
  return <LedgerRow title="Review today" faded onPress={() => { haptic.tap(); router.push('/day-review'); }} />;
});

export const OpenActivity = memo(function OpenActivity() {
  return (
    <Press accessibilityRole="button" accessibilityLabel="Open Activity: your next actions" hitSlop={6}
      onPress={() => { haptic.tap(); router.push('/feed'); }} style={styles.open}>
      <Text style={styles.openText}>Open Activity</Text>
    </Press>
  );
});

const styles = StyleSheet.create({
  stack: { gap: 20 },
  empty: { color: paper.color.textSecondary, fontSize: 15, lineHeight: 21 },
  open: { alignSelf: 'center', minHeight: 42, paddingHorizontal: 26, borderRadius: 999, backgroundColor: '#FFFFFF14', alignItems: 'center', justifyContent: 'center' },
  openText: { color: paper.color.textPrimary, fontSize: 14, fontWeight: '600' },
});

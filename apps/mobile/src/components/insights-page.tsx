import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Press } from '@/components/press';
import { router } from 'expo-router';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MIN_BASELINE_DAYS, computeBaseline, dailySeries, signalsForDay, usualBand } from '@parabolic/scheduler';
import { formatDuration, startOfDay } from '@parabolic/shared';
import { Note, Icon } from '@/design/primitives';
import { PAGE_TOP } from '@/components/top/layout';
import { TopCover } from '@/components/top/top-cover';
import { monthPush, type Stage } from '@/components/top/stage';
import { home } from '@/design/home-tokens';
import { InsightRows, type InsightRowData } from '@/components/insights/rows';
import type { From } from '@/components/insights/in-place';
import { InsightRings } from '@/components/insights/rings';
import { paper } from '@/design/paper-tokens';
import { haptic } from '@/design/motion';
import { against, dayStats, estimateOver, insightRings, readinessReason, signalWord, sleepAgainst, sleepWord } from '@/state/insights';
import { viewDays } from '@/state/timeline';
import { useHealthWorld } from '@/state/engine';

/** The readings that have a page of their own inside Health. */
export type ReadingKey = 'sleep' | 'hrv' | 'rhr';

/**
 * Insights: what you did (performance) and how your body is doing against your own baseline (recovery).
 * Only what the app recorded; missing readings say "no data" and never lower your capacity.
 * The body of the Health page, which draws the sky behind it and adds a `lead` under the summary and more below the rows.
 */
export function InsightsPage({ stage, pos, shown, onReading, lead, children }: {
  stage: Stage;
  /** Drives the rings' draw-in: they draw when it is near 0. */
  pos: SharedValue<number>;
  /** False while the page is off screen: it then keeps its last readings and does no work. */
  shown: boolean;
  /** Opens a reading in place, growing from the number at `from`. */
  onReading(which: ReadingKey, from: From | null): void;
  lead?: ReactNode; children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(e => { scrollY.set(e.contentOffset.y); });
  const down = useAnimatedStyle(() => ({ transform: [{ translateY: monthPush(stage) }] }));
  const { s: world, input, capacity: cap } = useHealthWorld(shown);
  const { tasks, sessions, recommendations: recs, samples, reports, demo, selectedDay: day } = world;
  const capacity = cap.value;
  const tz = input.settings.timeZone;
  const today = startOfDay(input.now, tz);
  const week = viewDays('week', day, tz);
  const st = useMemo(() => dayStats({ day, tz, tasks, sessions, recs }), [day, tz, tasks, sessions, recs]);
  const isToday = day === today;
  const sig = useMemo(() => signalsForDay(samples, reports, input.now, tz), [samples, reports, input.now, tz]);
  const base = useMemo(() => computeBaseline(samples, input.now, tz), [samples, input.now, tz]);
  const adapt = input.settings.adaptToHealth;
  // One usual range per signal, from the 60 days the model's baseline uses; the rows and the signal pages both read it.
  const bands = useMemo(() => ({
    sleep: usualBand(samples, 'sleep_duration', input.now, tz),
    hrv: usualBand(samples, 'hrv_rmssd', input.now, tz),
    rhr: usualBand(samples, 'resting_hr', input.now, tz),
  }), [samples, input.now, tz]);

  const sleep = isToday && adapt ? sig.sleepMin : undefined;
  const hrv = isToday && adapt ? sig.hrvMs : undefined;
  const rhr = isToday && adapt ? sig.restingHr : undefined;
  const nights = base.days.sleep_duration ?? 0;
  const known = isToday && adapt && cap.recovery != null;
  const rings = insightRings({
    capacity: { value: capacity, label: cap.label, recovery: cap.recovery }, sleepMin: sleep, sleepAgainst: sleepAgainst(sleep, bands.sleep, base.sleepMin)?.word ?? null,
    nights, needed: MIN_BASELINE_DAYS, focusMin: st.focusMin, plannedMin: st.plannedMin, adapt, isToday,
  });
  const reason = readinessReason({
    value: capacity, known, adapt, isToday, nights, needed: MIN_BASELINE_DAYS,
    sleep: sleepAgainst(sleep, bands.sleep, base.sleepMin)?.word ?? null, hrv: against(hrv, bands.hrv)?.word ?? null, rhr: against(rhr, bands.rhr)?.word ?? null,
  });

  const weekStats = useMemo(() => week.map(d => dayStats({ day: d, tz, tasks, sessions, recs })), [week, tz, tasks, sessions, recs]);
  const series = useMemo(() => ({
    sleep: dailySeries(samples, 'sleep_duration', tz, input.now, 7),
    hrv: dailySeries(samples, 'hrv_rmssd', tz, input.now, 7),
    rhr: dailySeries(samples, 'resting_hr', tz, input.now, 7),
  }), [samples, tz, input.now]);
  const waiting = adapt ? 'Waiting for data' : 'Signals off';
  const word = (v: number | undefined, band: typeof bands.sleep, days: number | undefined, fine: string) => signalWord({ value: v, band, days, adapt, fine });
  const push = (metric: string) => router.push({ pathname: '/insight/[metric]', params: { metric, day: String(day) } });
  const open = (metric: ReadingKey) => (from: From | null) => onReading(metric, from);
  const est = useMemo(() => estimateOver({ now: input.now, tz, tasks, sessions, days: 14 }), [input.now, tz, tasks, sessions]);
  const rows: InsightRowData[] = [
    { key: 'sleep', title: 'Sleep', reason: sleepWord({ value: sleep, band: bands.sleep, usual: base.sleepMin, days: base.days.sleep_duration, adapt, fine: 'In your usual range' }), amber: false, value: sleep != null ? formatDuration(Math.round(sleep)) : waiting, trend: series.sleep, color: paper.color.accentCobalt, onPress: open('sleep') },
    { key: 'hrv', title: 'HRV', reason: word(hrv, bands.hrv, base.days.hrv_rmssd, 'Steady'), value: hrv != null ? `${Math.round(hrv)} ms` : waiting, trend: series.hrv, color: paper.color.accentCobalt, onPress: open('hrv') },
    { key: 'rhr', title: 'Resting heart rate', reason: word(rhr, bands.rhr, base.days.resting_hr, 'In your usual range'), amber: rhr != null && against(rhr, bands.rhr)?.word === 'above', value: rhr != null ? `${Math.round(rhr)} bpm` : waiting, trend: series.rhr, color: paper.color.accentCobalt, onPress: open('rhr') },
    { key: 'tasks', title: 'Tasks done', reason: `${st.highValue} high-value`, value: String(st.completed), trend: weekStats.map(w => w.completed), color: paper.color.accentCobalt, onPress: () => push('tasks') },
    { key: 'suggestions', title: 'Suggestions taken', reason: st.decided ? `${st.accepted} of ${st.decided} decided` : 'None decided yet', value: st.decided ? `${Math.round((st.accepted / st.decided) * 100)}%` : '—', color: paper.color.accentCobalt, onPress: () => push('suggestions') },
    { key: 'estimate', title: 'Estimate accuracy', reason: est.avgOverPlan == null ? 'No sessions yet' : `${est.avgOverPlan > 0 ? 'Run over plan' : est.avgOverPlan < 0 ? 'Finish early' : 'On plan'}, ${est.sessions} session${est.sessions === 1 ? '' : 's'}`, value: est.avgOverPlan == null ? '—' : `${est.avgOverPlan > 0 ? '+' : ''}${est.avgOverPlan} min`, color: paper.color.accentCobalt, onPress: () => push('estimate') },
  ];

  return (
    <View style={styles.root}>
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + PAGE_TOP + 10, paddingBottom: 170 }}>
      <Animated.View style={[styles.body, down]}>
      <InsightRings rings={rings} pos={pos} />
      <Text style={styles.reason}>
        {reason.map((p, i) => <Text key={i} style={p.strong && styles.reasonStrong}>{p.text}</Text>)}
      </Text>
      {lead}
      <InsightRows rows={rows} />

      <Press accessibilityRole="button" accessibilityLabel="See today in detail" onPress={() => { haptic.tap(); router.push('/insights-today'); }} style={styles.link}>
        <Text style={styles.linkText}>See today in detail</Text><Icon n="right" s={14} c={paper.color.accentCobalt} />
      </Press>
      {children}
      <Note>Health data stays on this device. {demo ? 'Demo data: these readings are made up.' : samples.length ? 'Readings come from Health Connect.' : 'No health readings yet. Connect Health Connect in Profile → Health.'}</Note>
      </Animated.View>
    </Animated.ScrollView>
    <TopCover height={insets.top + PAGE_TOP} scrollY={scrollY} stage={stage} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingHorizontal: home.layout.sideInset, gap: 14 },
  reason: { color: '#C7D3EA', fontSize: 18, lineHeight: 26 },
  reasonStrong: { color: paper.color.textPrimary, fontWeight: '600' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  linkText: { color: paper.color.accentCobalt, fontSize: 15, fontWeight: '700' },
});

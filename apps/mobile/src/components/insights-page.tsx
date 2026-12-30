import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Press } from '@/components/press';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type SharedValue } from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';
import { MIN_BASELINE_DAYS, computeBaseline, dailySeries, signalsForDay, usualBand } from '@parabolic/scheduler';
import { WEEKDAY_LETTERS_MON, formatDuration, startOfDay, toWall } from '@parabolic/shared';
import { Note, Icon } from '@/design/primitives';
import { Screen } from '@/components/screen';
import { InsightRows, type InsightRowData } from '@/components/insights/rows';
import { InsightRings } from '@/components/insights/rings';
import { paper } from '@/design/paper-tokens';
import { haptic } from '@/design/motion';
import { against, dayStats, estimateOver, insightRings, readinessReason, signalWord, sleepAgainst, sleepWord } from '@/state/insights';
import { viewDays } from '@/state/timeline';
import { useEngineInput, useRanking } from '@/state/engine';
import { useStore } from '@/state/store';

/**
 * Insights: what you did (performance) and how your body is doing against your own baseline (recovery).
 * Only what the app recorded; missing readings say "no data" and never lower your capacity.
 * Also the body of the Health page, which gives it a `title`, a `lead` under the summary and more below the rows.
 * Opened from the readiness ring as its own screen; `onClose` draws the collapse control that sends it back into the ring.
 */
export function InsightsPage({ pos, onClose, bare = false, title = 'Insights', lead, children }: {
  /** Drives the rings' draw-in: they draw when it is near 0. A screen that has just opened passes a value held at 0. */
  pos: SharedValue<number>; onClose?: () => void;
  /** No background of its own: it is drawn over a blur of Home. */
  bare?: boolean;
  title?: string; lead?: ReactNode; children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { tasks, sessions, recs, samples, reports, demo } = useStore(useShallow(s => ({ tasks: s.tasks, sessions: s.sessions, recs: s.recommendations, samples: s.samples, reports: s.reports, demo: s.demo })));
  const input = useEngineInput();
  const cap = useRanking().capacity;
  const capacity = cap.value;
  const tz = input.settings.timeZone;
  const today = startOfDay(input.now, tz);
  // The day is the app's selected day, shared with Home and the Timeline, so what you pick here is what the calendar opens on.
  const { day, setDay } = useStore(useShallow(s => ({ day: s.selectedDay, setDay: s.selectDay })));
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
  const open = (metric: string) => router.push({ pathname: '/insight/[metric]', params: { metric, day: String(day) } });
  const est = useMemo(() => estimateOver({ now: input.now, tz, tasks, sessions, days: 14 }), [input.now, tz, tasks, sessions]);
  const rows: InsightRowData[] = [
    { key: 'sleep', title: 'Sleep', reason: sleepWord({ value: sleep, band: bands.sleep, usual: base.sleepMin, days: base.days.sleep_duration, adapt, fine: 'In your usual range' }), amber: false, value: sleep != null ? formatDuration(Math.round(sleep)) : waiting, trend: series.sleep, color: paper.color.accentCobalt, onPress: () => open('sleep') },
    { key: 'hrv', title: 'HRV', reason: word(hrv, bands.hrv, base.days.hrv_rmssd, 'Steady'), value: hrv != null ? `${Math.round(hrv)} ms` : waiting, trend: series.hrv, color: paper.color.accentCobalt, onPress: () => open('hrv') },
    { key: 'rhr', title: 'Resting heart rate', reason: word(rhr, bands.rhr, base.days.resting_hr, 'In your usual range'), amber: rhr != null && against(rhr, bands.rhr)?.word === 'above', value: rhr != null ? `${Math.round(rhr)} bpm` : waiting, trend: series.rhr, color: paper.color.accentCobalt, onPress: () => open('rhr') },
    { key: 'tasks', title: 'Tasks done', reason: `${st.highValue} high-value`, value: String(st.completed), trend: weekStats.map(w => w.completed), color: paper.color.accentCobalt, onPress: () => open('tasks') },
    { key: 'suggestions', title: 'Suggestions taken', reason: st.decided ? `${st.accepted} of ${st.decided} decided` : 'None decided yet', value: st.decided ? `${Math.round((st.accepted / st.decided) * 100)}%` : '—', color: paper.color.accentCobalt, onPress: () => open('suggestions') },
    { key: 'estimate', title: 'Estimate accuracy', reason: est.avgOverPlan == null ? 'No sessions yet' : `${est.avgOverPlan > 0 ? 'Run over plan' : est.avgOverPlan < 0 ? 'Finish early' : 'On plan'}, ${est.sessions} session${est.sessions === 1 ? '' : 's'}`, value: est.avgOverPlan == null ? '—' : `${est.avgOverPlan > 0 ? '+' : ''}${est.avgOverPlan} min`, color: paper.color.accentCobalt, onPress: () => open('estimate') },
  ];

  return (
    <View style={styles.root}>
    <Screen title={title} embedded bare={bare}>
      <InsightRings rings={rings} readiness={capacity} pos={pos} />
      <Text style={styles.reason}>
        {reason.map((p, i) => <Text key={i} style={p.strong && styles.reasonStrong}>{p.text}</Text>)}
      </Text>
      {lead}
      <View style={styles.strip} accessibilityRole="tablist">
        {week.map((d, i) => {
          const on = d === day;
          return (
            <Press key={d} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${toWall(d, tz).day}${d === today ? ', today' : ''}`}
              onPress={() => { haptic.tick(); setDay(d); }} style={[styles.dayHit, on && styles.dayOn]}>
              <Text style={[styles.dayLetter, on && { color: paper.color.textPrimary }]}>{WEEKDAY_LETTERS_MON[i]}</Text>
              <Text style={styles.dayNum}>{toWall(d, tz).day}</Text>
            </Press>
          );
        })}
      </View>

      <InsightRows rows={rows} />

      <Press accessibilityRole="button" accessibilityLabel="See today in detail" onPress={() => { haptic.tap(); router.push('/insights-today'); }} style={styles.link}>
        <Text style={styles.linkText}>See today in detail</Text><Icon n="right" s={14} c={paper.color.accentCobalt} />
      </Press>
      {children}
      <Note>Health data stays on this device. {demo ? 'Demo data: these readings are made up.' : samples.length ? 'Readings come from Health Connect.' : 'No health readings yet. Connect Health Connect in Profile → Health.'}</Note>
    </Screen>
      {onClose && (
        <Press to={0.94} accessibilityRole="button" accessibilityLabel="Close Insights" hitSlop={4} onPress={() => { haptic.tap(); onClose(); }}
          style={[styles.close, { top: insets.top + 14 }]}>
          <Icon n="down" s={16} />
        </Press>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  close: {
    position: 'absolute', right: paper.space.lg, width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center',
    backgroundColor: paper.color.surfaceSolid, borderWidth: StyleSheet.hairlineWidth, borderColor: paper.color.surfaceChip,
  },
  reason: { color: paper.color.textSecondary, fontSize: 20, lineHeight: 26 },
  reasonStrong: { color: paper.color.textPrimary, fontWeight: '700' },
  strip: { flexDirection: 'row', backgroundColor: paper.color.surfaceGlass, borderRadius: paper.radius.lg, padding: 6, borderWidth: 1, borderColor: paper.color.surfaceChip },
  dayHit: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: paper.radius.md, gap: 2 },
  dayOn: { backgroundColor: paper.color.surfaceSelected },
  dayLetter: { color: paper.color.textTertiary, fontSize: 13, fontWeight: '700' },
  dayNum: { color: paper.color.textPrimary, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  linkText: { color: paper.color.accentCobalt, fontSize: 15, fontWeight: '700' },
});

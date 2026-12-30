import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { formatDuration, formatHM } from '@parabolic/shared';
import { LOW_CAPACITY_THRESHOLD, freeIntervals, minutesOf, type Ranking } from '@parabolic/scheduler';

import { openFocus } from '@/components/focus/open';
import { DayStrip } from '@/components/activity/day-strip';
import { NothingFitsCard, NowCard } from '@/components/activity/now-card';
import { GlowBackground } from '@/components/home/glow-background';
import { openHealth } from '@/components/open-health';
import { Press } from '@/components/press';
import { BackButton, Icon, IconButton, Ring } from '@/design/primitives';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';

import { buildActivity, type ActivityItem } from '@/state/activity';
import {
  dayStrip, dayTitle, factorChips, freeLeftLine, gapRows, heroMeta, heroWindow, nextPlanned, reasonWeights, type GapRow,
} from '@/state/activity-day';
import { useEngineInput, usePendingAdjustments, usePlans, useRanking } from '@/state/engine';
import { VISIBLE_AFTER, pendingTitle, rowNote, whyLines } from '@/state/next-actions';
import type { TaskRecommendation } from '@/state/recommendations';
import { useStore } from '@/state/store';

const layout = LinearTransition.springify().damping(26).stiffness(260).reduceMotion(ReduceMotion.System);
const EARLIER_SHOWN = 2;

/**
 * Activity (PAR-071): today as one scroll around now. A strip of the whole day, what's been done, the one thing to do
 * now inside its real window, then the shortlist at the times the plan gives it. The five-item cut stays (rule 9).
 * Paper: "Round 7 / Activity".
 */
export default function ActivityScreen() {
  const ranking = useRanking();
  const pending = usePendingAdjustments();
  const plans = usePlans();
  const input = useEngineInput();
  const { now, settings, projects, tasks, events, sessions, recs } = useStore(useShallow(s => ({
    now: s.now, settings: s.settings, projects: s.projects, tasks: s.tasks, events: s.events, sessions: s.sessions, recs: s.recommendations,
  })));
  const { complete, snooze, decide, toast } = useStore(useShallow(s => ({
    complete: s.complete, snooze: s.snooze, decide: s.decideRecommendation, toast: s.showToast,
  })));
  const tz = settings.timeZone;
  const [why, setWhy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [allEarlier, setAllEarlier] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const shift = useRerankNotice(ranking);

  const projectName = (id: string) => projects.find(p => p.id === id)?.name;
  const ctx = useMemo(() => ({ now, tz, window: ranking.window, capacity: ranking.capacity, projectName: (id: string) => projects.find(p => p.id === id)?.name }),
    [now, tz, ranking.window, ranking.capacity, projects]);
  const top = ranking.ranked[0];
  const rest = ranking.ranked.slice(1);
  const shown = showAll ? rest : rest.slice(0, VISIBLE_AFTER);
  const lines = useMemo(() => (top ? whyLines(top, ctx) : []), [top, ctx]);
  const low = ranking.capacity.value < LOW_CAPACITY_THRESHOLD;
  const tone = paper.color.accentCobalt;

  const strip = useMemo(() => dayStrip({
    now, tz, workdayStart: settings.workdayStart, workdayEnd: settings.workdayEnd, events, tasks, plan: plans[0] ?? [], pending, heroId: top?.task.id,
  }), [now, tz, settings.workdayStart, settings.workdayEnd, events, tasks, plans, pending, top?.task.id]);
  const earlier = useMemo(() => buildActivity({ now, tz, tasks, sessions, recs, pending: [], limit: 50 })
    .filter(i => i.kind === 'done' || i.kind === 'focus' || i.kind === 'moved' || i.kind === 'added'), [now, tz, tasks, sessions, recs]);
  const doneToday = earlier.filter(i => i.kind === 'done').length;
  const freeMin = useMemo(() => freeIntervals(now, now, events, tasks, input.settings).reduce((m, iv) => m + minutesOf(iv), 0), [now, events, tasks, input.settings]);
  const rows = useMemo(() => gapRows({ now, tz, shown, plans, events, pending, tasks }), [now, tz, shown, plans, events, pending, tasks]);
  const win = heroWindow(ranking.window, top?.task.estimateMin ?? 0, tz);
  const waitingCount = ranking.blocked.length + ranking.deferred.length;

  const approve = (rec: TaskRecommendation) => {
    const title = pendingTitle(rec, tasks, now, tz);
    try {
      decide(rec, 'approved');
      haptic.success();
      toast(`${title.replace(/^Move/, 'Moved')}. Fixed events untouched.`, () => decide({ ...rec, decision: 'approved' }, 'undone'));
    } catch (e) {
      haptic.warn();
      toast(e instanceof Error ? e.message : 'That move no longer fits.');
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <GlowBackground />
      <View style={styles.bar}>
        <BackButton />
        <View style={styles.barRight}>
          <IconButton icon="plus" label="Capture a task" tint={paper.color.textPrimary} onPress={() => router.push('/capture')} />
          <Press to={0.94} accessibilityRole="button" accessibilityLabel={`Estimated capacity ${ranking.capacity.value}, ${ranking.capacity.label}. Open Health.`}
            onPress={() => { haptic.tap(); openHealth(); }} style={styles.ready}>
            <Ring value={ranking.capacity.value} tone={tone} />
          </Press>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 4 }}>
          <Text style={styles.title} accessibilityRole="header">Activity</Text>
          <Text style={styles.sub}>
            {dayTitle(now, tz)} · {doneToday > 0 && <Text style={styles.doneText}>{doneToday} done</Text>}{doneToday > 0 && ' · '}{freeLeftLine(freeMin)}
          </Text>
        </View>

        <DayStrip strip={strip} tone={tone} label={`Today: ${doneToday} done, ${freeLeftLine(freeMin)}. Now ${formatHM(now, tz)}.`} />

        {earlier.length > 0 && (
          <Animated.View layout={layout} style={{ gap: 12 }}>
            <View style={styles.headRow}>
              <Text style={styles.small} accessibilityRole="header">Earlier today</Text>
              {earlier.length > EARLIER_SHOWN && (
                <Press to={0.94} accessibilityRole="button" accessibilityState={{ expanded: allEarlier }} hitSlop={12} onPress={() => { haptic.tick(); setAllEarlier(v => !v); }}>
                  <Text style={styles.smallLink}>{allEarlier ? 'Show less' : `Show all ${earlier.length}`}</Text>
                </Press>
              )}
            </View>
            {(allEarlier ? earlier : earlier.slice(0, EARLIER_SHOWN)).map(it => <EarlierRow key={it.id} item={it} time={formatHM(it.at, tz)} />)}
          </Animated.View>
        )}

        <View style={styles.nowRow} accessible accessibilityLabel={`Now, ${formatHM(now, tz)}`}>
          <Text style={[styles.nowText, { color: tone }]}>Now {formatHM(now, tz)}</Text>
          <View style={[styles.nowLine, { backgroundColor: tone }]} />
        </View>

        {shift && (
          <Animated.View entering={FadeIn} exiting={FadeOut} layout={layout} style={styles.shift} accessibilityLiveRegion="polite">
            <Icon n="layers" s={14} />
            <Text style={styles.shiftText}>{shift}</Text>
          </Animated.View>
        )}

        <Animated.View layout={layout} style={{ marginTop: -8 }}>
          {top ? (
            <NowCard
              win={win} title={top.task.title} meta={heroMeta(top.task, projectName(top.task.projectId))} reason={top.reason}
              chips={factorChips(lines, top, now, tz)} lines={lines} weights={reasonWeights(lines)}
              why={why} onWhy={() => setWhy(w => !w)}
              onOpen={() => router.push(`/task/${top.task.id}`)}
              startLabel={`Start ${formatDuration(top.task.estimateMin)} focus`}
              onStart={at => openFocus(top.task.id, at)}
              onDone={() => {
                // A task with its own "done when" is confirmed against it first (ADR 0009).
                if (top.task.doneWhen) router.push({ pathname: '/task-done', params: { id: top.task.id } });
                else complete(top.task.id);
                setWhy(false);
              }}
              onLater={() => { snooze(top.task.id, 60); setWhy(false); }}
            />
          ) : (
            <NothingFits ranking={ranking} plans={plans} low={low} tone={tone} tz={tz} now={now} waitingCount={waitingCount} />
          )}
        </Animated.View>

        {rows.length > 0 && (
          <Animated.View layout={layout}>
            <View style={[styles.headRow, { paddingBottom: 4 }]}>
              <Text style={styles.h} accessibilityRole="header">Then, in the gaps</Text>
              <Text style={styles.smallMuted}>{1 + shown.length} of {ranking.ranked.length} open</Text>
            </View>
            {rows.map((r, i) => (
              <Gap key={r.id} row={r} first={i === 0} ctx={{ now, tz, tasks }} note={r.kind === 'task' ? (r.note ?? rowNote(r.item, ctx)) : ''}
                onApprove={approve} onDismiss={rec => { haptic.tick(); decide(rec, 'dismissed'); }} />
            ))}
          </Animated.View>
        )}

        {(rest.length > VISIBLE_AFTER || waitingCount > 0) && (
          <Animated.View layout={layout} style={styles.cut}>
            {!showAll && rest.length > VISIBLE_AFTER && (
              <Text style={styles.smallBody}>That’s the five strongest. Showing more rarely makes the choice easier.</Text>
            )}
            <View style={styles.cutActions}>
              {!showAll && rest.length > VISIBLE_AFTER && (
                <Press to={0.94} accessibilityRole="button" accessibilityLabel={`Show the remaining ${rest.length - VISIBLE_AFTER} tasks`} onPress={() => { haptic.tick(); setShowAll(true); }} style={styles.chip}>
                  <Text style={styles.chipText}>Show {rest.length - VISIBLE_AFTER} more</Text>
                </Press>
              )}
              {waitingCount > 0 && (
                <Press to={0.94} accessibilityRole="button" accessibilityState={{ expanded: waiting }} onPress={() => { haptic.tick(); setWaiting(v => !v); }} style={styles.ghost}>
                  <Text style={styles.ghostText}>{waitingCount} waiting on something</Text>
                </Press>
              )}
            </View>
            {waiting && (
              <Animated.View entering={FadeIn.duration(160)} style={{ gap: 6 }}>
                {ranking.blocked.map(b => <Text key={b.task.id} style={styles.smallBody}>{b.task.title} · after “{b.blockers[0]?.title ?? 'another task'}”</Text>)}
                {ranking.deferred.map(d => <Text key={d.task.id} style={styles.smallBody}>{d.task.title} · back at {formatHM(d.until, tz)}</Text>)}
              </Animated.View>
            )}
          </Animated.View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const EARLIER_ICON: Record<string, string> = { done: 'check', moved: 'right', focus: 'target', added: 'plus' };

function EarlierRow({ item, time }: { item: ActivityItem; time: string }) {
  return (
    <View style={styles.earlier} accessible accessibilityLabel={`${time}. ${item.title}, ${item.detail}.`}>
      <Text style={styles.gutter}>{time}</Text>
      <View style={styles.badge}><Icon n={EARLIER_ICON[item.kind] ?? 'check'} s={16} /></View>
      <Text style={styles.earlierText} numberOfLines={1}><Text style={styles.earlierTitle}>{item.title}</Text> · {item.detail}</Text>
    </View>
  );
}

function Gap({ row, first, note, ctx, onApprove, onDismiss }: {
  row: GapRow; first: boolean; note: string; ctx: { now: number; tz: string; tasks: ReturnType<typeof useStore.getState>['tasks'] };
  onApprove: (r: TaskRecommendation) => void; onDismiss: (r: TaskRecommendation) => void;
}) {
  if (row.kind === 'event') {
    const min = Math.round((row.event.end - row.event.start) / 60_000);
    return (
      <View style={[styles.gap, styles.gapEvent, !first && styles.rule]} accessible accessibilityLabel={`${row.label}. ${row.event.title}, fixed, ${formatDuration(min)}.`}>
        <Text style={styles.gutter}>{row.label}</Text>
        <View style={styles.rail}><View style={styles.post} /></View>
        <Text style={[styles.flex, styles.muted]} numberOfLines={1}>{row.event.title} · fixed</Text>
        <Text style={[styles.trail, styles.mutedSmall]}>{formatDuration(min)}</Text>
      </View>
    );
  }
  if (row.kind === 'approval') {
    const title = pendingTitle(row.rec, ctx.tasks, ctx.now, ctx.tz);
    const task = ctx.tasks.find(t => t.id === row.rec.taskId);
    const keep = task?.scheduledAt != null ? `Keep ${formatHM(task.scheduledAt, ctx.tz)}` : 'Not now';
    return (
      <View style={[styles.approval, !first && styles.rule]}>
        <Text style={[styles.gutter, { color: paper.color.accentYellow, paddingTop: 3 }]}>{row.label}</Text>
        <View style={[styles.badge, { marginTop: 1 }]}><Icon n="right" s={16} /></View>
        <View style={[styles.flex, { gap: 10 }]}>
          <View style={{ gap: 2 }}>
            <Text style={styles.rowTitle}>{title}?</Text>
            <Text style={styles.note}>{row.rec.reason} Fixed events stay put.</Text>
          </View>
          <View style={styles.cutActions}>
            <Press to={0.94} accessibilityRole="button" accessibilityLabel={`Approve: ${title}`} onPress={() => onApprove(row.rec)} style={styles.approve}>
              <Text style={styles.approveText}>Approve move</Text>
            </Press>
            <Press to={0.94} accessibilityRole="button" accessibilityLabel={`${keep}: ${title}`} onPress={() => onDismiss(row.rec)} style={styles.chip}>
              <Text style={styles.chipText}>{keep}</Text>
            </Press>
          </View>
        </View>
      </View>
    );
  }
  const t = row.item.task;
  return (
    <Press to={0.98} accessibilityRole="button" accessibilityLabel={`${row.label}. Number ${row.rank}: ${t.title}. ${note}. ${formatDuration(t.estimateMin)}. Open details.`}
      onPress={() => { haptic.tap(); router.push(`/task/${t.id}`); }} style={[styles.gap, styles.gapTask, !first && styles.rule]}>
      <Text style={[styles.gutter, { color: paper.color.textSecondary }]}>{row.label}</Text>
      <View style={styles.rank}><Text style={styles.rankText}>{row.rank}</Text></View>
      <View style={[styles.flex, { gap: 2 }]}>
        <Text style={styles.rowTitle} numberOfLines={1}>{t.title}</Text>
        <Text style={styles.note} numberOfLines={1}>{note}</Text>
      </View>
      <Text style={styles.trail}>{formatDuration(t.estimateMin)}</Text>
    </Press>
  );
}

function NothingFits({ ranking, plans, low, tone, tz, now, waitingCount }: {
  ranking: Ranking; plans: ReturnType<typeof usePlans>; low: boolean; tone: string; tz: string; now: number; waitingCount: number;
}) {
  const win = heroWindow(ranking.window, 0, tz);
  const next = nextPlanned(plans, now);
  const why = low ? `Capacity is ${ranking.capacity.value}. A short break helps more than squeezing in work.`
    : waitingCount > 0 ? 'Everything open is waiting on something, or has been moved later.'
      : 'Nothing open is left. Capture something new, or take the break.';
  const after = next ? ` Next up: ${next.title} at ${formatHM(next.start, tz)}.` : '';
  return (
    <NothingFitsCard tone={tone} win={win} title="Nothing fits right now"
      sub={waitingCount > 0 ? `${waitingCount} ${waitingCount === 1 ? 'task is' : 'tasks are'} waiting on something.` : 'Your list is clear.'}
      reason={why + after} />
  );
}

/** Announces when the top recommendation changes, and why. */
function useRerankNotice(r: Ranking): string | null {
  const topId = r.ranked[0]?.task.id;
  const cap = r.capacity.value;
  const prev = useRef({ topId, cap });
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = { topId, cap };
    if (!topId || !p.topId || p.topId === topId) return;
    const title = r.ranked[0]?.task.title ?? '';
    const text = Math.abs(p.cap - cap) >= 5
      ? `Capacity ${p.cap} → ${cap}. “${title}” moved to the top.`
      : `“${title}” is now the best use of the next ${formatDuration(r.window?.minutes ?? 60)}.`;
    const show = setTimeout(() => setMsg(text), 0);
    const hide = setTimeout(() => setMsg(null), 7000);
    return () => { clearTimeout(show); clearTimeout(hide); };
  }, [topId, cap]); // eslint-disable-line react-hooks/exhaustive-deps
  return msg;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper.color.bg },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16 },
  barRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ready: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: paper.space.lg, paddingTop: 12, paddingBottom: 48, gap: 24 },
  title: { color: paper.color.textPrimary, ...paper.type.headline },
  sub: { color: paper.color.textSecondary, fontSize: 15, lineHeight: 21 },
  doneText: { color: paper.color.textPrimary, fontWeight: '700' },
  headRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  small: { color: paper.color.textSecondary, ...paper.type.label },
  smallLink: { color: paper.color.textTertiary, ...paper.type.label },
  smallMuted: { color: paper.color.textTertiary, ...paper.type.label },
  smallBody: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 18 },
  earlier: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  earlierText: { flex: 1, color: paper.color.textSecondary, fontSize: 15, lineHeight: 21 },
  earlierTitle: { color: paper.color.textPrimary, fontWeight: '700' },
  gutter: { width: 44, color: paper.color.textTertiary, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  badge: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  nowRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -4 },
  nowText: { fontSize: 13, lineHeight: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  nowLine: { flex: 1, height: 1.5, opacity: 0.5 },
  shift: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10, borderRadius: paper.radius.md, backgroundColor: paper.color.intelFill, borderWidth: 1, borderColor: paper.color.intelLine },
  shiftText: { flex: 1, color: paper.color.textPrimary, fontSize: 13, lineHeight: 17 },
  h: { color: paper.color.textPrimary, ...paper.type.title },
  gap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  gapEvent: { minHeight: 48 },
  gapTask: { minHeight: 64 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: paper.color.hairline },
  rail: { width: 20, alignItems: 'center' },
  post: { width: 4, height: 20, borderRadius: 2, backgroundColor: paper.color.textTertiary },
  rank: { width: 20, height: 20, borderRadius: 999, borderWidth: 1.5, borderColor: '#DCE8FF59', alignItems: 'center', justifyContent: 'center' },
  rankText: { color: paper.color.textSecondary, fontSize: 11, fontWeight: '800' },
  flex: { flex: 1 },
  muted: { color: paper.color.textTertiary, fontSize: 15, lineHeight: 21 },
  mutedSmall: { color: paper.color.textTertiary, fontWeight: '400' },
  rowTitle: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  note: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 18 },
  trail: { width: 56, textAlign: 'right', color: paper.color.textSecondary, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  approval: { flexDirection: 'row', gap: 12, paddingVertical: 14 },
  approve: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: paper.color.fabFill, alignItems: 'center', justifyContent: 'center' },
  approveText: { color: paper.color.bg, fontSize: 15, fontWeight: '800' },
  cut: { gap: 10, paddingTop: 16, marginTop: -8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: paper.color.hairline },
  cutActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: paper.color.surfaceChip, alignItems: 'center', justifyContent: 'center' },
  chipText: { color: paper.color.textPrimary, fontSize: 15, fontWeight: '700' },
  ghost: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  ghostText: { color: paper.color.textSecondary, fontSize: 15, fontWeight: '700' },
});

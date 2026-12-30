import { memo, useCallback, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedScrollHandler, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { addDays, formatDuration, formatHM, startOfDay } from '@parabolic/shared';
import { Press } from '@/components/press';
import { home } from '@/design/home-tokens';
import { LedgerRow } from '@/design/primitives';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { useDayPlan, useRanking } from '@/state/engine';
import { buildDayItems } from '@/state/timeline';
import { dueAndWaiting, todayAgenda, type AgendaRow } from '@/state/vertical-home';
import { useStore } from '@/state/store';
import { useWeather } from '@/state/weather';
import { rainToday, rainWindows, umbrellaText } from '@/weather/rain';

/** Whether a page's own scroll is at its top or bottom edge, so the vertical pager knows when a drag is the pager's. 1 = at the edge. */
export interface Edge { top: SharedValue<number>; bottom: SharedValue<number> }

/** Keeps `edge` up to date for a scroll view: from its layout and content size, and from scrolling. */
export function useEdgeScroll(edge: Edge, y?: SharedValue<number>) {
  const size = useRef({ content: 0, layout: 0 });
  const sync = useCallback((offset: number) => {
    edge.top.set(offset <= 1 ? 1 : 0);
    edge.bottom.set(offset + size.current.layout >= size.current.content - 1 ? 1 : 0);
  }, [edge]);
  const onScroll = useAnimatedScrollHandler(e => {
    y?.set(e.contentOffset.y);
    edge.top.set(e.contentOffset.y <= 1 ? 1 : 0);
    edge.bottom.set(e.contentOffset.y + e.layoutMeasurement.height >= e.contentSize.height - 1 ? 1 : 0);
  });
  return {
    onScroll,
    onLayout: (e: LayoutChangeEvent) => { size.current.layout = e.nativeEvent.layout.height; sync(0); },
    onContentSizeChange: (_w: number, h: number) => { size.current.content = h; sync(0); },
  };
}

const C = paper.color;
const LANE = 84;

type Part = { t: string; s?: boolean };

/** The big sentence at the top, in the Home greeting's voice: light words, heavy figures. */
function Sentence({ parts }: { parts: Part[] }) {
  return <Text style={styles.sentence}>{parts.map((p, i) => <Text key={i} style={p.s && styles.strong}>{p.t}</Text>)}</Text>;
}

/** Swipe up from Home: the rest of today, written the way Home writes its greeting. */
export const TodayPage = memo(function TodayPage({ edge }: { edge: Edge }) {
  const insets = useSafeAreaInsets();
  const { now, tz, tasks, events, sessions, focusing } = useStore(useShallow(s => ({ now: s.now, tz: s.settings.timeZone, tasks: s.tasks, events: s.events, sessions: s.sessions, focusing: s.activeFocus?.taskId })));
  const forecast = useWeather(s => s.forecast);
  const d0 = startOfDay(now, tz);
  const plan = useDayPlan(d0);
  const ranking = useRanking();
  const items = useMemo(() => buildDayItems({ plan, tasks, events, sessions, now, d0, d1: addDays(d0, 1, tz), focusing }), [plan, tasks, events, sessions, now, d0, tz, focusing]);
  const rain = useMemo(() => (forecast ? rainToday(rainWindows(forecast.hours), now, tz) : null), [forecast, now, tz]);
  const rows = useMemo(() => todayAgenda({ now, items, rain }).filter(r => r.kind !== 'now'), [now, items, rain]);
  const scroll = useEdgeScroll(edge);
  const count = rows.filter(r => r.kind === 'item').length;
  const workMin = rows.reduce((n, r) => (r.kind === 'item' && !r.item.fixed ? n + (r.item.end - r.item.start) / 60_000 : n), 0);
  const win = ranking.window;
  const openText = win && !win.later && !win.tomorrow ? `${formatDuration(win.minutes)}` : null;
  const parts: Part[] = count === 0
    ? [{ t: 'The rest of today. Nothing else is planned.' }]
    : [
      { t: 'The rest of today. You have ' }, { t: `${count} ${count === 1 ? 'item' : 'items'}`, s: true }, { t: ' planned' },
      ...(workMin > 0 ? [{ t: ', ' }, { t: formatDuration(Math.round(workMin)), s: true }, { t: ' of work' }] : []),
      ...(openText ? [{ t: workMin > 0 ? ' and ' : ' and ' }, { t: openText, s: true }, { t: win?.until ? ` open before ${win.until}.` : ' open.' }] : [{ t: '.' }]),
    ];

  return (
    <View style={styles.page}>
      <Animated.ScrollView {...scroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.body, { paddingTop: insets.top + 44 }]}>
        <Sentence parts={parts} />
        <View style={styles.list}>
          {rows.map((r, i) => <AgendaRowView key={i} row={r} tz={tz} />)}
        </View>
        {count === 0 && (
          <Press to={0.94} accessibilityRole="button" accessibilityLabel="Capture a task" onPress={() => { haptic.tap(); router.push('/capture'); }} style={styles.pill}>
            <Text style={styles.pillText}>Capture something</Text>
          </Press>
        )}
        <Press to={0.94} accessibilityRole="button" accessibilityLabel="Open Activity: your next actions" onPress={() => { haptic.tap(); router.push('/feed'); }} style={[styles.pill, { alignSelf: 'center', marginTop: 28 }]}>
          <Text style={styles.pillText}>Open Activity</Text>
        </Press>
      </Animated.ScrollView>
    </View>
  );
});

function AgendaRowView({ row, tz }: { row: AgendaRow; tz: string }) {
  if (row.kind === 'gap') return <Text style={styles.gapText}>Then {formatDuration(row.minutes)} free</Text>;
  if (row.kind === 'rain') {
    const u = umbrellaText(row, tz);
    return <LedgerRow lane={formatHM(row.start, tz)} title={u.title} detail={u.detail} />;
  }
  if (row.kind === 'now') return null;
  const it = row.item;
  const open = () => {
    haptic.tap();
    if (it.taskId) router.push(`/task/${it.taskId}`);
    else if (it.eventId && it.editable) router.push({ pathname: '/event', params: { id: it.eventId } });
    else if (it.eventId) router.push({ pathname: '/calendar-event', params: { id: it.eventId } });
  };
  return <LedgerRow lane={formatHM(it.start, tz)} title={it.title} detail={row.note} onPress={open} label={`${it.title} at ${formatHM(it.start, tz)}, ${row.note}`} />;
}

/** Below Today, two swipes up from Home: what is due, soonest first, and what is waiting on something else. Tapping a row opens it. */
export const DuePage = memo(function DuePage({ edge }: { edge: Edge }) {
  const insets = useSafeAreaInsets();
  const { now, tz, tasks } = useStore(useShallow(s => ({ now: s.now, tz: s.settings.timeZone, tasks: s.tasks })));
  const scroll = useEdgeScroll(edge);
  const { due, waiting } = useMemo(() => dueAndWaiting({ now, tz, tasks }), [now, tz, tasks]);
  const soon = due.filter(d => d.group !== 'later').length;
  const overdue = due.filter(d => d.group === 'overdue').length;
  const clauses: Part[][] = [];
  if (soon > 0) clauses.push([{ t: `${soon} ${soon === 1 ? 'task' : 'tasks'}`, s: true }, { t: ' due this week' }]);
  if (overdue > 0) clauses.push([{ t: `${overdue}`, s: true }, { t: ' overdue' }]);
  if (waiting.length > 0) clauses.push([{ t: `${waiting.length}`, s: true }, { t: ' waiting on something else' }]);
  const parts: Part[] = clauses.length === 0
    ? [{ t: due.length ? 'Coming up. Nothing is due this week.' : 'Coming up. Nothing has a deadline and nothing is waiting.' }]
    : [{ t: 'Coming up. ' }, ...clauses.flatMap((c, i) => [...(i === 0 ? [] : [{ t: i === clauses.length - 1 ? ' and ' : ', ' }]), ...c]), { t: '.' }];
  const openTask = (id: string) => { haptic.tap(); router.push(`/task/${id}`); };

  return (
    <View style={styles.page}>
      <Animated.ScrollView {...scroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.body, { paddingTop: insets.top + 44 }]}>
        <Sentence parts={parts} />
        {due.length > 0 && (
          <View style={styles.list}>
            {due.map(d => (
              <LedgerRow key={d.id} lane={d.when} laneWidth={LANE} title={d.title} detail={d.note}
                detailColor={d.group === 'overdue' ? C.accentYellow : undefined} onPress={() => openTask(d.id)}
                label={`${d.title}, due ${d.group === 'overdue' ? 'already' : d.when}. ${d.note}. Open task.`} />
            ))}
          </View>
        )}
        {waiting.length > 0 && (
          <View style={[styles.list, due.length > 0 && { marginTop: 40 }]}>
            {waiting.map((w, i) => (
              <LedgerRow key={w.id} lane={i === 0 ? 'Waiting' : ''} laneWidth={LANE} title={w.title} detail={w.on}
                onPress={() => openTask(w.taskId)}
                label={`${w.title}. ${w.on}. Open task.`} />
            ))}
          </View>
        )}
        {due.length === 0 && waiting.length === 0 && (
          <Press to={0.94} accessibilityRole="button" accessibilityLabel="Capture a task" onPress={() => { haptic.tap(); router.push('/capture'); }} style={styles.pill}>
            <Text style={styles.pillText}>Capture something</Text>
          </Press>
        )}
      </Animated.ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
  body: { paddingHorizontal: home.layout.sideInset, paddingBottom: 150 },
  sentence: { color: paper.color.textOnSky, ...home.type.greeting },
  strong: { color: C.textPrimary, fontWeight: '800' },
  list: { gap: 20, marginTop: 30 },
  gapText: { color: C.textTertiary, fontSize: 15, lineHeight: 20, paddingLeft: 64, marginVertical: -6 },
  pill: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: C.surfaceChip, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  pillText: { color: C.textPrimary, fontSize: 15, fontWeight: '700' },
});

import { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import type { SharedValue } from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';
import { MINUTE, minuteOfDay, startOfDay, type Instant } from '@parabolic/shared';
import { Press } from '@/components/press';
import { useHeadingDay } from '@/components/top/heading-day';
import { paper } from '@/design/paper-tokens';
import { Button, Card } from '@/design/primitives';
import { deviceCalendar } from '@/calendar/device-calendar';
import { CalendarWidget } from './calendar-widget';
import { ActivityStack, OpenActivity, ReviewToday } from './activity';
import { Greeting, salutation, summarize } from './greeting';
import { WeatherRow } from './weather-row';
import { useDayLoads } from '@/state/load';
import { focusElapsedMs, liveFocus } from '@/state/active-focus';
import { buildActivity } from '@/state/activity';
import { missedTasks, showReviewRow } from '@/state/day-review';
import { conflictRow } from '@/state/deadline-conflict';
import { goalsNeedingYou } from '@/state/goals';
import { sameJson, useStable } from '@/state/stable';
import { useWeather, useWeatherRefresh } from '@/state/weather';
import { rainToday, rainWindows, umbrellaText } from '@/weather/rain';
import { usePendingAdjustments, useDeadlineConflict } from '@/state/engine';
import { useStore } from '@/state/store';

/*
 * Home is built from sections that each read only what they show. A day change then renders the date, the
 * calendar and the greeting, and leaves the header, the weather, the activity list and the review row alone;
 * a clock tick renders the few that say something about the time, and no more.
 */

/** The umbrella line, when rain is coming today. The object stays the same until its words change. */
function useRain(): { title: string; detail: string } | undefined {
  const forecast = useWeather(s => s.forecast);
  const windows = useMemo(() => (forecast ? rainWindows(forecast.hours) : null), [forecast]);
  const text = useStore(useShallow(s => {
    const r = windows ? rainToday(windows, s.now, s.settings.timeZone) : null;
    return r ? umbrellaText(r, s.settings.timeZone) : { title: '', detail: '' };
  }));
  return text.title ? text : undefined;
}

/** The month or week card. It follows the day the Timeline is heading for, as the date above it does. */
export const HomeCalendar = memo(function HomeCalendar({ collapse, lock, extra, heading }: {
  collapse: SharedValue<number>; lock: SharedValue<number>; extra: SharedValue<number>; heading: SharedValue<Instant>;
}) {
  const { tz, selectDay } = useStore(useShallow(s => ({ tz: s.settings.timeZone, selectDay: s.selectDay })));
  const today = useStore(s => startOfDay(s.now, s.settings.timeZone));
  const day = useHeadingDay(heading);
  const loads = useDayLoads(day, tz);
  return <CalendarWidget selected={day} today={today} timeZone={tz} onSelect={selectDay} collapse={collapse} extra={extra} loads={loads} lock={lock} />;
});

/** The weather line under the calendar. */
export const HomeWeather = memo(function HomeWeather() {
  useWeatherRefresh();
  const { place, forecast, status } = useWeather(useShallow(s => ({ place: s.place, forecast: s.forecast, status: s.status })));
  const night = useStore(s => { const m = minuteOfDay(s.now, s.settings.timeZone); return m >= 20 * 60 || m < 6 * 60; });
  const rain = useRain();
  return <WeatherRow place={place} forecast={forecast} status={status} night={night} rainy={rain != null} />;
});

/** "Good morning. You have 2 events, 1 meeting and 3 tasks today." */
export const HomeGreeting = memo(function HomeGreeting({ onEvents, onTasks }: { onEvents(): void; onTasks(): void }) {
  const tz = useStore(s => s.settings.timeZone);
  const day = useStore(s => s.selectedDay);
  const { hello, ...summary } = useStore(useShallow(s => ({
    ...summarize(s.selectedDay, s.now, s.settings.timeZone, s.events, s.tasks), hello: salutation(s.now, s.settings.timeZone),
  })));
  return <Greeting day={day} hello={hello} timeZone={tz} summary={summary} onEvents={onEvents} onTasks={onTasks} />;
});

/**
 * The open focus session for its Home row, or null. The store's clock moves every five minutes, so a running session
 * is read against the device clock a few times a minute; Home renders again only when the whole minutes change.
 */
function useFocusRow(): { taskId: string; title: string; min: number } | null {
  const { open, title, now, demo } = useStore(useShallow(s => {
    const open = liveFocus(s.activeFocus, s.tasks);
    return { open, title: s.tasks.find(t => t.id === open?.taskId)?.title ?? '', now: s.now, demo: s.clockMode === 'demo' };
  }));
  const [deviceNow, setDeviceNow] = useState(() => Date.now());
  const running = open?.runningSince != null;
  useEffect(() => {
    if (!running || demo) return;
    const iv = setInterval(() => setDeviceNow(Date.now()), MINUTE / 4);
    return () => clearInterval(iv);
  }, [running, demo]);
  const min = open ? Math.floor(focusElapsedMs(open, demo ? now : Math.max(now, deviceNow)) / MINUTE) : 0;
  const taskId = open?.taskId;
  return useMemo(() => (taskId ? { taskId, title, min } : null), [taskId, title, min]);
}

/** A new phone's one way in: a first task, and the calendar while it is not connected. It goes with the first task. */
const FirstTask = memo(function FirstTask() {
  const loadedAt = useStore(s => s.calendarLoadedAt);
  const [allowed, setAllowed] = useState(true);
  // Asks only whether access is there; the request itself is made on the Calendars screen, by a tap.
  useEffect(() => {
    let live = true;
    void deviceCalendar.permission().catch(() => 'restricted').then(p => { if (live) setAllowed(p === 'granted'); });
    return () => { live = false; };
  }, [loadedAt]);
  return (
    <Card style={styles.first}>
      <Text style={styles.firstText}>Nothing planned yet. Write one thing down and Parabolic suggests when to do it.</Text>
      <Button label="Add your first task" onPress={() => router.push('/capture')} />
      {!allowed && loadedAt == null && <Button kind="secondary" label="Connect your calendar" onPress={() => router.push('/calendars')} />}
    </Card>
  );
});

/** What happened today, and what needs an answer. */
export const HomeActivity = memo(function HomeActivity() {
  const { now, tz, events, tasks, sessions, recs, reports, milestones } = useStore(useShallow(s => ({
    now: s.now, tz: s.settings.timeZone, events: s.events, tasks: s.tasks, sessions: s.sessions, recs: s.recommendations, reports: s.reports,
    milestones: s.milestones,
  })));
  const rain = useRain();
  const pending = usePendingAdjustments();
  const goals = useMemo(() => goalsNeedingYou({ milestones, tasks }, now, tz), [milestones, tasks, now, tz]);
  const conflict = useDeadlineConflict();
  const deadline = useMemo(() => (conflict ? conflictRow(conflict, tasks) : null), [conflict, tasks]);
  const focusing = useFocusRow();
  const missed = useMemo(() => missedTasks(tasks, now, focusing?.taskId).length, [tasks, now, focusing?.taskId]);
  const built = useMemo(() => buildActivity({ now, tz, tasks, sessions, recs, pending, rain, events, reports, goals, deadline, missed, focusing }), [now, tz, tasks, sessions, recs, pending, rain, events, reports, goals, deadline, missed, focusing]);
  const items = useStable(built, sameJson);
  const review = useStore(s => showReviewRow({ now: s.now, tz: s.settings.timeZone, workdayEnd: s.settings.workdayEnd, tasks: s.tasks, sessions: s.sessions }));
  const first = useStore(s => s.tasks.length === 0 && s.events.length === 0);
  return (
    <>
      {first && <FirstTask />}
      <ActivityStack items={items} />
      {review && <ReviewToday />}
      <OpenActivity />
    </>
  );
});

/** In memory mode, a line that stays put: nothing typed from here on is kept. It opens "Your data". */
export const HomeNotSaved = memo(function HomeNotSaved() {
  const memory = useStore(s => s.storage === 'memory');
  const insets = useSafeAreaInsets();
  if (!memory) return null;
  return (
    <View pointerEvents="box-none" style={[styles.notSaved, { bottom: insets.bottom + 92 }]}>
      <Press accessibilityRole="button" accessibilityLabel="Nothing is being saved. Open Your data." onPress={() => router.push('/data')} style={styles.notSavedPill}>
        <Text style={styles.notSavedText}>Nothing is being saved</Text>
      </Press>
    </View>
  );
});

const styles = StyleSheet.create({
  first: { gap: 12 },
  firstText: { color: paper.color.textSecondary, fontSize: 15, lineHeight: 21 },
  notSaved: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  notSavedPill: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 999,
    backgroundColor: paper.color.menu, borderWidth: 1, borderColor: paper.color.accentYellow,
  },
  notSavedText: { color: paper.color.accentYellow, fontSize: 13, fontWeight: '700' },
});

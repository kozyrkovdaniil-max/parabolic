import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { minuteOfDay } from '@parabolic/shared';
import { MIN_BASELINE_DAYS, computeBaseline } from '@parabolic/scheduler';
import { Card, Icon } from '@/design/primitives';
import { Screen } from '@/components/screen';
import { Avatar, WeekBars, WorkdayTrack } from '@/components/profile/charts';
import { Figure, Group, NavRow, StatusLine, profileText, type Tone } from '@/components/profile/parts';
import { openHealth } from '@/components/open-health';
import { Press } from '@/components/press';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { useCalendarAccess } from '@/calendar/use-calendar-access';
import { useAssistant } from '@/state/assistant';
import { useEngineInput } from '@/state/engine';
import { clockOf, focusFigure, hoursWords, learnedEstimates, objectiveSummary, weekRhythm } from '@/state/profile';
import { nameInitial, useStore } from '@/state/store';

const WEEKDAY_LONG: Record<string, string> = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };

/**
 * Profile: who you are to the planner. Your week, the assumptions it plans with (each one editable), and the places
 * those assumptions come from. Nothing here is a score; every figure says what it counts.
 */
export default function YouScreen() {
  const input = useEngineInput();
  const tz = input.settings.timeZone;
  const sessions = useStore(s => s.sessions);
  const projects = useStore(s => s.projects);
  const bias = useStore(s => s.bias);
  const samples = useStore(s => s.samples);
  const demo = useStore(s => s.demo);
  const assistant = useAssistant(s => s.saved);
  const storage = useStore(s => s.storage);
  const consent = useStore(s => s.healthConsent);
  const calendarIds = useStore(s => s.calendarIds);
  const name = useStore(s => s.name);
  const setName = useStore(s => s.setName);
  const { permission, calendars } = useCalendarAccess();

  const week = useMemo(() => weekRhythm({ now: input.now, tz, tasks: input.tasks, sessions }), [input.now, tz, input.tasks, sessions]);
  const learned = useMemo(() => learnedEstimates(bias), [bias]);
  const summaries = useMemo(() => projects.map(p => objectiveSummary({ project: p, tasks: input.tasks, now: input.now, tz })), [projects, input.tasks, input.now, tz]);
  const baseline = useMemo(() => computeBaseline(samples, input.now, tz), [samples, input.now, tz]);
  const cap = input.capacity.at(input.now);
  const { workdayStart, workdayEnd, minWindowMin, adaptToHealth } = input.settings;
  const connected = consent != null && consent.revokedAt == null;

  const open = summaries.reduce((n, s) => n + s.open, 0);
  const next = summaries.map(s => s.next).filter(t => t != null).sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity))[0];
  const calOn = calendars.filter(c => calendarIds == null || calendarIds.includes(c.id)).length;
  const nights = Math.min(MIN_BASELINE_DAYS, Math.max(0, ...Object.values(baseline.days).map(d => d ?? 0)));

  const calendarStatus: [string, Tone] = demo ? ['Demo events · your calendar is paused', 'demo']
    : permission === 'granted' ? [`${calOn} of ${calendars.length} count as protected time · read only`, 'on']
    : permission === 'denied' ? ['Access is off · open to turn it on', 'needs']
    : permission === 'restricted' ? ['Not available on this phone', 'off']
    : permission === 'not_determined' ? ['Not connected · plans ignore your meetings', 'needs']
    : ['Checking access', 'off'];
  const healthStatus: [string, Tone] = demo ? ['Demo data · made-up signals', 'demo']
    : !connected ? ['Check-in and calendar only · no device', 'off']
    : !adaptToHealth ? ['Connected · signals are off', 'off']
    : nights < MIN_BASELINE_DAYS ? [`Learning your baseline · ${nights} of ${MIN_BASELINE_DAYS} days`, 'on']
    : ['Health Connect · against your own baseline', 'on'];

  const best = week.best;
  const weekSentence = week.focusMin === 0
    ? 'Nothing focused in the last seven days yet. Start a focus block from any task and it shows here.'
    : best && best.today ? `Today is your most focused day this week, at ${hoursWords(best.focusMin)}.`
    : best ? `${WEEKDAY_LONG[best.weekday] ?? best.weekday} was your most focused day, at ${hoursWords(best.focusMin)}.` : '';
  const capacitySource = demo ? 'demo signals'
    : connected && adaptToHealth ? 'Health Connect, your check-in and your calendar' : 'your check-in and your calendar';

  return (
    <Screen title="">
      <View style={styles.hero}>
        <Avatar initial={nameInitial(name)} />
        <View style={{ flex: 1, gap: 6 }}>
          <TextInput defaultValue={name} onEndEditing={e => setName(e.nativeEvent.text)} placeholder="Add your name" placeholderTextColor={paper.color.textTertiary}
            accessibilityLabel="Your name" accessibilityHint="Shown on Home. Stays on this phone." returnKeyType="done" maxLength={40} style={styles.name} />
          <StatusLine tone={storage === 'memory' ? 'needs' : 'on'}>{storage === 'memory' ? 'Private · not saved, this session only' : 'Private · everything stays on this phone'}</StatusLine>
        </View>
      </View>

      <Group title="Last seven days" trailing={
        <Press accessibilityRole="button" accessibilityLabel="Open Health" hitSlop={10} onPress={() => { haptic.tap(); openHealth(); }} style={styles.link}>
          <Text style={styles.linkText}>Health</Text>
          <Icon n="right" s={14} c={paper.color.accentCobalt} />
        </Press>
      } flush={false}>
        <View style={styles.figures}>
          <Figure {...focusFigure(week.focusMin)} label="Focused" />
          <Figure value={String(week.done)} label="Tasks done" />
          <Figure value={String(cap.value)} label={`Capacity · ${cap.label}`} color={paper.color.accentCobalt} />
        </View>
        <WeekBars days={week.days} />
        <Text style={profileText.lede}>{weekSentence}</Text>
      </Group>

      <Group title="How Parabolic plans for you" inset={20} note="These are the assumptions behind every suggestion. Change one and the plan follows; nothing moves without your approval.">
        <Block title="Workday" value={`${clockOf(workdayStart)}–${clockOf(workdayEnd)}`} onPress={() => router.push('/settings')} hint="Opens Settings">
          <WorkdayTrack startMin={workdayStart} endMin={workdayEnd} nowMin={minuteOfDay(input.now, tz)} />
          <Text style={profileText.lede}>Tasks are planned inside these hours. Gaps under {minWindowMin} min are left free.</Text>
        </Block>
        <Block icon="spark" title="Your pace">
          <Text style={profileText.lede}>{learned.length
            ? `${learned.slice(0, 2).map(l => `${l.sentence}.`).join(' ')} Plans already allow for it.`
            : 'Still learning. After a few focus sessions, estimates adjust to how long things really take you.'}</Text>
        </Block>
        <Block icon="pulse" title="Your energy" value={String(cap.value)} onPress={() => router.push('/health')} hint="Opens Health intelligence">
          <Text style={profileText.lede}>{`${cap.label}, ${cap.confidence} confidence, from ${capacitySource}. Missing signals count as neutral, never as low.`}</Text>
        </Block>
      </Group>

      <Group title="What it plans around">
        <NavRow icon="target" title="Objectives" href="/objectives" value={String(projects.length)}
          status={open ? `${open} open${next ? ` · next: ${next.title}` : ''}` : 'Nothing open'} tone={open ? 'on' : 'off'} />
        <NavRow icon="calendar" title="Calendars" href="/calendars" status={calendarStatus[0]} tone={calendarStatus[1]} />
        <NavRow icon="heart" title="Health intelligence" href="/health" status={healthStatus[0]} tone={healthStatus[1]} />
        <NavRow icon="spark" title="Assistant" href="/assistant"
          status={assistant ? `${assistant.name} drafts plans · you approve them` : 'Not connected · optional'} tone={assistant ? 'on' : 'off'} />
      </Group>

      <Group title="Privacy and app">
        <NavRow icon="shield" title="Your data" href="/data"
          status={storage === 'memory' ? 'Memory only · nothing is saved' : 'Encrypted on this phone · export or delete'} tone={storage === 'memory' ? 'needs' : 'on'} />
        <NavRow icon="sliders" title="Settings" href="/settings" status={demo ? 'Demo data is on' : 'Workday, setup, developer'} tone={demo ? 'demo' : undefined} />
      </Group>

      <Card style={styles.footer}>
        <Icon n="lock" s={18} c={paper.color.textTertiary} />
        <Text style={styles.footerText}>Tasks, sessions and health signals stay on this phone. Nothing is uploaded. Parabolic is planning support, not medical advice.</Text>
      </Card>
    </Screen>
  );
}

/** One assumption the planner makes. A block that can be changed opens where it is changed. */
function Block({ icon, title, value, hint, onPress, children }: { icon?: string; title: string; value?: string; hint?: string; onPress?(): void; children: ReactNode }) {
  const head = (
    <View style={styles.blockHead}>
      {icon && <Icon n={icon} s={16} c={paper.color.accentCobalt} />}
      <Text style={[styles.blockTitle, { flex: 1 }]}>{title}</Text>
      {value ? <Text style={styles.blockValue}>{value}</Text> : null}
      {onPress && <Icon n="right" s={16} c={paper.color.textTertiary} />}
    </View>
  );
  if (!onPress) return <View style={styles.block} accessible accessibilityLabel={title}>{head}{children}</View>;
  return (
    <Press to={0.985} accessibilityRole="button" accessibilityLabel={`${title}${value ? `, ${value}` : ''}`} accessibilityHint={hint}
      onPress={() => { haptic.tap(); onPress(); }} style={styles.block}>
      {head}{children}
    </Press>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 10, marginBottom: 8 },
  name: { ...paper.type.headline, color: paper.color.textPrimary, padding: 0 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingLeft: 12 },
  linkText: { color: paper.color.accentCobalt, fontSize: 15, fontWeight: '700' },
  figures: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  block: { gap: 10, paddingHorizontal: 20, paddingVertical: 16 },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 },
  blockTitle: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  blockValue: { color: paper.color.textPrimary, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  footer: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 16 },
  footerText: { flex: 1, color: paper.color.textTertiary, fontSize: 13, lineHeight: 18 },
});

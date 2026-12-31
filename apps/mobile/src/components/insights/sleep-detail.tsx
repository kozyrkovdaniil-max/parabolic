import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { capacityParts } from '@parabolic/scheduler';
import { formatDuration, formatHM } from '@parabolic/shared';
import { Screen } from '@/components/screen';
import { NightBreakdown } from '@/components/insights/night-breakdown';
import { Follows } from '@/components/insights/in-place';
import { NightWindowsChart, barShape } from '@/components/insights/night-windows-chart';
import { ChartLegend } from '@/components/insights/parts/chart-legend';
import { ChartOrList } from '@/components/insights/parts/chart-or-list';
import { Verdict } from '@/components/insights/parts/verdict';
import { WorkingRow } from '@/components/insights/parts/working-row';
import { Segmented } from '@/design/primitives';
import { paper } from '@/design/paper-tokens';
import { useEngineInput } from '@/state/engine';
import { sourceName } from '@/state/insights';
import { NIGHTS_SHOWN, countedRows, hasAwakeTime, nightLabel, nightReadout, sleepPage, type SleepPage } from '@/state/insights-sleep';
import { linksDeeper, linksPage } from '@/state/insights-links';
import { useLinks } from '@/components/insights/use-links';
import { useStore } from '@/state/store';

/** Screens reached from the Sleep page. With none, the heading stays hidden. */
export interface DeeperRow { key: string; title: string; value: string; route: string; detail?: string }

type SleepView = 'nights' | 'last';
const VIEWS: { value: SleepView; label: string }[] = [{ value: 'nights', label: `${NIGHTS_SHOWN} nights` }, { value: 'last', label: 'Last night' }];

/** Sleep in detail: last night against your usual times, what it did to today, and what is only being watched. */
export function SleepDetail() {
  const input = useEngineInput();
  const samples = useStore(s => s.samples);
  const reports = useStore(s => s.reports);
  const adapt = useStore(s => s.settings.adaptToHealth);
  const { now } = input;
  const tz = input.settings.timeZone;

  const breakdown = useMemo(
    () => capacityParts({ samples, reports, events: input.events, settings: input.settings, asOf: now }, now),
    [samples, reports, input.events, input.settings, now],
  );
  const page = useMemo(() => sleepPage({ samples, now, tz, breakdown }), [samples, now, tz, breakdown]);
  const { results: links } = useLinks();
  const deeper = useMemo<DeeperRow[]>(() => {
    const d = linksDeeper(linksPage(links));
    return [{ key: 'links', title: 'What goes with your sleep', value: d.value, route: '/insight/links', ...(d.detail ? { detail: d.detail } : {}) }];
  }, [links]);
  const [view, setView] = useState<SleepView>('nights');
  const [held, setHeld] = useState<number | null>(null);
  const onHold = useCallback((i: number | null) => setHeld(i), []);
  const source = useMemo(() => {
    const s = samples.filter(x => x.metric === 'sleep_duration' && x.end <= now).sort((a, b) => b.end - a.end)[0];
    return s ? sourceName(s.source) : null;
  }, [samples, now]);

  if (!adapt) return <Screen title="Sleep"><Text style={styles.off}>Health signals are off in Settings, so nothing is read or shown here.</Text></Screen>;

  const last = page.nights[NIGHTS_SHOWN - 1] ?? null;
  const control = last ? <Segmented small label="Which nights to show" value={view} options={VIEWS} onChange={v => { setHeld(null); setView(v); }} /> : undefined;
  const heldNight = held != null ? page.nights[held] ?? null : null;

  return (
    <Screen title="Sleep">
      <Verdict label="Sleep, last night" {...(last ? { value: formatDuration(last.asleepMin) } : { statement: 'No reading' })} reason={page.verdict} />
      <Follows>
      {last && view === 'last' ? <NightBreakdown control={control} bar={barShape(last, tz, page.axis)} /> : <View style={styles.block}>
        <ChartOrList
          title={held != null ? nightLabel(held - (NIGHTS_SHOWN - 1), now, tz) : 'When you slept'}
          control={control}
          hint="Hold to read a night"
          lead={control ? undefined : 'Last 14 nights'}
          readout={held == null ? '' : heldNight ? nightReadout(heldNight, tz) : 'No reading. Counted as neutral.'}
          summary={chartSummary(page)}
          chart={
            <View style={styles.chart}>
              <NightWindowsChart nights={page.nights} axis={page.axis} usualOnset={page.usualOnset} usualWake={page.usualWake} now={now} tz={tz} onHold={onHold} held={held} />
              <ChartLegend items={[
                { label: 'Your usual times', color: '#2F7CE85C' },
                { label: 'Last night', color: '#FFFFFF' },
                ...(page.nights.some(n => n && hasAwakeTime(n)) ? [{ label: 'In bed, when longer', color: '#4796F066' }] : []),
                ...(page.nights.some(n => !n) ? [{ label: 'No reading', color: paper.color.textTertiary, dashed: true }] : []),
              ]} />
              {page.outside ? <Text style={styles.note}>Some sleep falls outside this view</Text> : null}
            </View>
          }
          list={<View>{page.nights.map((n, i) => (
            <WorkingRow key={i} title={nightLabel(i - (NIGHTS_SHOWN - 1), now, tz)} detail={n ? `${hasAwakeTime(n) ? 'In bed ' : ''}${formatHM(n.onset, tz)} to ${formatHM(n.wake, tz)}` : 'Counted as neutral'} value={n ? formatDuration(n.asleepMin) : 'No reading'} />
          )).reverse()}</View>}
        />
      </View>}
      <View style={styles.block}>
        <Text style={styles.heading} accessibilityRole="header">Counted today</Text>
        {countedRows(breakdown).map(r => <WorkingRow key={r.title} title={r.title} {...(r.detail ? { detail: r.detail } : {})} value={r.value} />)}
      </View>
      {page.watching.length > 0 && (
        <View style={styles.block}>
          <Text style={styles.heading} accessibilityRole="header">Watching, not counted</Text>
          <Text style={styles.sub}>{"These don't change your capacity. They build your range first."}</Text>
          {page.watching.map(r => <WorkingRow key={r.key} title={r.label} {...(r.note ? { detail: r.note } : {})} value={r.value} />)}
        </View>
      )}
      <GoDeeper rows={deeper} />
      <Text style={styles.foot}>{source ? `From ${source}. ` : ''}This stays on your phone.</Text>
      </Follows>
    </Screen>
  );
}

/** "Go deeper": one row for each screen that exists. With none, the heading is not drawn either. */
export function GoDeeper({ rows }: { rows: DeeperRow[] }) {
  if (rows.length === 0) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.heading} accessibilityRole="header">Go deeper</Text>
      {rows.map(r => <WorkingRow key={r.key} title={r.title} value={r.value} {...(r.detail ? { detail: r.detail } : {})} onPress={() => router.push(r.route as never)} />)}
    </View>
  );
}

function chartSummary(p: SleepPage): string {
  const read = p.nights.filter(n => n != null).length;
  return `Time asleep for the last ${NIGHTS_SHOWN} nights, ${read} with a reading, drawn inside the time in bed and against your usual times. Touch and hold to read a night, or use the list.`;
}

const styles = StyleSheet.create({
  block: { gap: paper.space.sm },
  chart: { gap: paper.space.md },
  heading: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 24, fontWeight: '600' },
  sub: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 18 },
  note: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 16 },
  off: { color: paper.color.textSecondary, fontSize: 20, lineHeight: 26 },
  foot: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 18 },
});

import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { capacityParts } from '@parabolic/scheduler';
import { Note } from '@/design/primitives';
import { Screen } from '@/components/screen';
import { SleepDetail } from '@/components/insights/sleep-detail';
import { Follows } from '@/components/insights/in-place';
import { SignalChart } from '@/components/insights/signal-chart';
import { ChartLegend } from '@/components/insights/parts/chart-legend';
import { ChartOrList } from '@/components/insights/parts/chart-or-list';
import { Verdict } from '@/components/insights/parts/verdict';
import { WorkingRow } from '@/components/insights/parts/working-row';
import { paper } from '@/design/paper-tokens';
import { useEngineInput } from '@/state/engine';
import { sourceName } from '@/state/insights';
import { MINUS, nightLabel, signedPoints } from '@/state/insights-sleep';
import { MIN_NIGHTS, SIGNAL_DAYS, UNIT, signalPage, type SignalPage } from '@/state/insights-signal';
import { useStore } from '@/state/store';

const PAGES = {
  hrv: { title: 'HRV', label: 'HRV, last night', metric: 'hrv_rmssd' },
  rhr: { title: 'Resting heart rate', label: 'Resting heart rate, today', metric: 'resting_hr' },
} as const;

/** One health reading in detail. Sleep, HRV and resting heart rate each have their own page. */
export function HealthDetail({ metric }: { metric: string }) {
  if (metric === 'sleep') return <SleepDetail />;
  if (metric === 'hrv' || metric === 'rhr') return <SignalDetail which={metric} />;
  return <Screen title="Insight"><Note>This reading is not available.</Note></Screen>;
}

const signed = (d: number) => `${d < 0 ? MINUS : d > 0 ? '+' : ''}${Math.abs(Math.round(d))}`;

function SignalDetail({ which }: { which: keyof typeof PAGES }) {
  const cfg = PAGES[which];
  const input = useEngineInput();
  const samples = useStore(s => s.samples);
  const reports = useStore(s => s.reports);
  const adapt = useStore(s => s.settings.adaptToHealth);
  const { now } = input;
  const tz = input.settings.timeZone;
  const unit = UNIT[cfg.metric];

  const breakdown = useMemo(
    () => capacityParts({ samples, reports, events: input.events, settings: input.settings, asOf: now }, now),
    [samples, reports, input.events, input.settings, now],
  );
  const page = useMemo(() => signalPage({ metric: cfg.metric, samples, now, tz, breakdown }), [cfg.metric, samples, now, tz, breakdown]);
  const [held, setHeld] = useState<number | null>(null);
  const onHold = useCallback((i: number | null) => setHeld(i), []);
  const source = useMemo(() => {
    const s = samples.filter(x => x.metric === cfg.metric && x.end <= now).sort((a, b) => b.end - a.end)[0];
    return s ? sourceName(s.source) : null;
  }, [samples, now, cfg.metric]);

  if (!adapt) return <Screen title={cfg.title}><Text style={styles.off}>Health signals are off in Settings, so nothing is read or shown here.</Text></Screen>;

  const latest = page.series[SIGNAL_DAYS - 1];
  const dayLabel = (i: number) => nightLabel(i - (SIGNAL_DAYS - 1), now, tz);
  const fromUsual = (d: number | undefined) => (d == null ? undefined : d === 0 ? 'At your usual' : `${signed(d)} from your usual`);
  const readout = (i: number) => {
    const v = page.series[i];
    if (v == null) return 'No reading. Counted as neutral.';
    const diff = fromUsual(page.diffs[i]);
    return `${Math.round(v)} ${unit}${diff ? ` · ${diff.toLowerCase()}` : ''}`;
  };
  const learning = page.state === 'learning';
  const more = MIN_NIGHTS - page.nightsSoFar;
  const isHrv = which === 'hrv';

  const chart = (
    <View style={styles.chart}>
      {learning ? (
        <View>
          <SignalChart page={page} now={now} tz={tz} onHold={onHold} held={held} />
          <View pointerEvents="none" style={styles.centred}><Text style={styles.sub}>Your range appears here</Text></View>
        </View>
      ) : (
        <>
          <SignalChart page={page} now={now} tz={tz} onHold={onHold} held={held} />
          <ChartLegend items={[{ label: 'Your usual range', color: '#2F7CE85C' }, { label: isHrv ? 'Last night' : 'Today', color: '#FFFFFF' }]} />
          {page.series.some(v => v == null) ? <Text style={styles.note}>A gap is a day with no reading</Text> : null}
        </>
      )}
    </View>
  );

  return (
    <Screen title={cfg.title}>
      <Verdict label={cfg.label} {...(latest != null ? { value: String(Math.round(latest)), unit } : { statement: 'No reading' })} reason={page.verdict} />
      <Follows>
      {learning && (
        <View style={styles.block} accessible accessibilityLabel={`${page.nightsSoFar} of ${MIN_NIGHTS} nights`}>
          <Text style={styles.heading} accessibilityRole="header">{`${page.nightsSoFar} of ${MIN_NIGHTS} nights`}</Text>
          <View style={styles.dots}>
            {Array.from({ length: MIN_NIGHTS }, (_, i) => <View key={i} style={[styles.dot, i < page.nightsSoFar && styles.dotOn]} />)}
          </View>
        </View>
      )}
      {page.state !== 'none' && (
        <View style={styles.block}>
          <ChartOrList
            title={held != null ? dayLabel(held) : isHrv ? 'Against your range' : 'Against your usual'}
            hint="Hold to read a day"
            lead="Last 14 days"
            readout={held == null ? '' : readout(held)}
            summary={chartSummary(page, unit, learning)}
            chart={chart}
            list={<View>{page.series.map((v, i) => (
              <WorkingRow key={i} title={dayLabel(i)} detail={v == null ? 'Counted as neutral' : fromUsual(page.diffs[i])}
                value={v == null ? 'No reading' : `${Math.round(v)} ${unit}`} />
            )).reverse()}</View>}
          />
        </View>
      )}
      <View style={styles.block}>
        {page.state === 'ok' && page.usual != null ? (
          <>
            <Text style={styles.heading} accessibilityRole="header">How this was read</Text>
            {isHrv ? (
              <>
                <WorkingRow title="Your average" detail={`Over ${page.baselineDays} nights`} value={`${page.usual.toFixed(1)} ms`} />
                <WorkingRow title="This week" detail="Average of the last 7 nights" value={page.week} />
                <WorkingRow title="Counted today" detail="Against your average" value={signedPoints(page.points)} />
              </>
            ) : (
              <>
                <WorkingRow title="Your usual" detail={`Over ${page.baselineDays} days`} value={`${Math.round(page.usual)} bpm`} />
                <WorkingRow title="Days over your usual" value={`${page.daysOver} of ${page.readings}`} />
                <WorkingRow title="Counted today" detail="Against your usual" value={signedPoints(page.points)} />
              </>
            )}
          </>
        ) : (
          <WorkingRow title="Counted today" detail={learning ? `Needs ${more} more ${more === 1 ? 'night' : 'nights'}` : 'Counted as neutral until it has readings'} value={signedPoints(0)} />
        )}
      </View>
      <Text style={styles.foot}>{`Only ever compared with you, never with other people. ${source ? `${source}. ` : ''}This stays on your phone.`}</Text>
      </Follows>
    </Screen>
  );
}

function chartSummary(p: SignalPage, unit: string, learning: boolean): string {
  const read = p.series.filter(v => v != null).length;
  return learning
    ? `${read} readings so far, ${p.nightsSoFar} of ${MIN_NIGHTS} earlier nights needed. Use the list to read each day.`
    : `The last ${SIGNAL_DAYS} days, ${read} with a reading, against your usual ${p.range ? `${Math.round(p.range.lo)} to ${Math.round(p.range.hi)} ${unit}` : 'range'}. Touch and hold to read a day, or use the list.`;
}

const styles = StyleSheet.create({
  block: { gap: paper.space.sm },
  chart: { gap: paper.space.md },
  heading: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 24, fontWeight: '600' },
  note: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 16 },
  centred: { position: 'absolute', left: 0, right: 0, top: 0, height: 196, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: paper.space.sm },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: paper.color.accentCobalt },
  dotOn: { backgroundColor: paper.color.accentCobalt },
  sub: { color: paper.color.textSecondary, fontSize: 15, lineHeight: 22 },
  off: { color: paper.color.textSecondary, fontSize: 20, lineHeight: 26 },
  foot: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 18 },
});

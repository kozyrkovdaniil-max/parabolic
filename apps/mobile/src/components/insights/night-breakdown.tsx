import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatDuration, formatHM } from '@parabolic/shared';
import { Press } from '@/components/press';
import { DividedBar, NightChart, PhaseRange, SessionBar, type NightHeld } from '@/components/insights/night-chart';
import type { BarShape } from '@/components/insights/night-windows-chart';
import { ChartLegend } from '@/components/insights/parts/chart-legend';
import { ChartOrList } from '@/components/insights/parts/chart-or-list';
import { PhaseSheet } from '@/components/insights/phase-sheet';
import { WorkingRow } from '@/components/insights/parts/working-row';
import { useNightDetail } from '@/components/insights/use-night-detail';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { FOOT_UNAVAILABLE, PHASE_LABEL, UNAVAILABLE_REASON, lastNightRange, nightPage, type NightPage } from '@/state/insights-night';
import { isGuidePhase, type GuidePhase } from '@/state/phase-guide';
import { useStore } from '@/state/store';

/** Space the chart will take, so the page does not jump when the read returns. */
const CHART_RESERVE = 238;

function PhaseRows({ page, ranges, onOpen }: { page: NightPage; ranges: boolean; onOpen?: (p: GuidePhase) => void }) {
  return (
    <View>
      {page.phases.map(r => ranges ? (
        <Press key={r.key} to={0.98} style={styles.phase} accessibilityRole="button" accessibilityHint="Opens what this phase does and how to help it" onPress={isGuidePhase(r.key) && onOpen ? () => { haptic.tap(); onOpen(r.key as GuidePhase); } : undefined} disabled={!isGuidePhase(r.key)} accessibilityLabel={`${r.label}: ${formatDuration(r.minutes)}. ${r.detail}. ${r.out === 'below' ? 'Below your range' : r.out === 'above' ? 'Above your range' : page.ranges[r.key] ? 'Inside your range' : 'Learning your range'}. About ${r.label.toLowerCase()} sleep.`}>
          <View style={[styles.swatch, { backgroundColor: paper.phase[r.key] }]} />
          <View style={styles.phaseName}>
            <Text style={styles.phaseTitle}>{r.label}</Text>
            {r.detail ? <Text style={styles.phaseDetail}>{r.detail}</Text> : null}
          </View>
          <PhaseRange value={r.minutes} band={page.ranges[r.key]} />
          <Text style={styles.phaseValue}>{r.detail === 'Not reported' ? '–' : formatDuration(r.minutes)}</Text>
        </Press>
      ) : <WorkingRow key={r.key} title={r.label} tint={paper.phase[r.key]} value={formatDuration(r.minutes)} />)}
    </View>
  );
}

function NightList({ page }: { page: NightPage }) {
  return (
    <View>
      {page.list.map(i => i.kind === 'cycle'
        ? <Text key={i.key} style={styles.listHead} accessibilityRole="header">{i.label}</Text>
        : <WorkingRow key={i.key} title={`${i.time}  ${PHASE_LABEL[i.stage]}`} tint={paper.phase[i.stage]} value={`${i.minutes} min`} />)}
    </View>
  );
}

/**
 * Last night opened up, inside the Sleep page (PAR-183): cycles, phases in order, heart rate on the same axis, and each
 * phase against your own range. The night's detail is read only while this is on screen.
 */
export function NightBreakdown({ control, bar }: {
  /** The choice of nights, shown beside the title. */
  control: ReactNode;
  /** Last night's bar in the 14 nights, which the phases come out of. */
  bar: BarShape | null;
}) {
  const samples = useStore(s => s.samples);
  const now = useStore(s => s.now);
  const tz = useStore(s => s.settings.timeZone);
  const range = useMemo(() => lastNightRange(samples, now, tz), [samples, now, tz]);
  const { state, detail, retry } = useNightDetail(range);
  const page = useMemo(() => nightPage({ samples, now, tz, detail }), [samples, now, tz, detail]);
  const [held, setHeld] = useState<NightHeld | null>(null);
  const [guide, setGuide] = useState<GuidePhase | null>(null);
  const onHold = useCallback((h: NightHeld | null) => setHeld(h), []);

  const failed = state === 'unavailable';
  const cycles = page.cycles == null || failed ? null : `${page.cycles} ${page.cycles === 1 ? 'cycle' : 'cycles'}${page.usualCycles != null ? `, usually ${page.usualCycles}` : ''}. `;
  const reason = failed && range ? UNAVAILABLE_REASON : page.verdict;
  const heldTitle = held ? `${formatHM(held.t, tz)}, ${PHASE_LABEL[held.stage]}` : 'Through the night';
  const heldReadout = held ? `Cycle ${held.cycle}${held.bpm != null ? ` · ${Math.round(held.bpm)} bpm` : ''}` : '';
  const lowRow = page.low && !detail?.heartRate.length
    ? <WorkingRow title="Lowest heart rate" value={`${Math.round(page.low.bpm)} bpm at ${formatHM(page.low.at, tz)}`} />
    : null;

  // The chart comes first, where the 14 nights were, so the bar and its phases share one place; the words follow it.
  const drawn = !failed && range != null && page.totals != null && state === 'ok' && detail != null && detail.segments.length > 0;
  const waiting = !failed && range != null && page.totals != null && state === 'loading';
  const words = (
    <Text style={styles.reason}>
      {cycles && <Text style={styles.strong}>{cycles}</Text>}
      {reason.map((r, i) => <Text key={i} style={r.strong && styles.strong}>{r.text}</Text>)}
    </Text>
  );

  return (
    <View style={styles.page}>
      {!drawn && <View style={styles.headRow}><Text style={styles.heading} accessibilityRole="header">Last night</Text>{control}</View>}
      {!drawn && !waiting && words}
      {failed && range ? (
        <Press to={0.96} accessibilityRole="button" accessibilityLabel="Try again" onPress={() => { haptic.tap(); retry(); }} style={styles.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </Press>
      ) : null}

      {failed && page.totals ? (
        <View style={styles.block}>
          <Text style={styles.heading} accessibilityRole="header">How the night divided</Text>
          <DividedBar totals={page.totals} />
          <PhaseRows page={page} ranges={false} />
        </View>
      ) : null}

      {!failed && range && page.totals ? (
        state === 'ok' && detail && detail.segments.length > 0 ? (
          <ChartOrList
            control={control}
            title={heldTitle}
            hint="hold to read"
            lead="Estimated"
            readout={heldReadout}
            summary={`The night in order: ${page.cycles ?? 0} cycles from ${formatHM(detail.start, tz)} to ${formatHM(detail.end, tz)}, estimated. Touch and hold to read a moment, or use the list.`}
            chart={<NightChart detail={detail} tz={tz} low={page.low} onHold={onHold} bar={bar} />}
            list={<NightList page={page} />}
          />
        ) : waiting ? <View style={{ height: CHART_RESERVE }} /> : null
      ) : null}
      {drawn && words}

      {!failed && range && !page.totals ? (
        <View style={styles.block}>
          <Text style={styles.heading} accessibilityRole="header">Through the night</Text>
          <SessionBar start={range.start} end={range.end} tz={tz} />
          <WorkingRow title="Deep, REM and light" value="Not reported" />
          {lowRow}
        </View>
      ) : null}

      {!failed && page.totals ? (
        <>
          {lowRow}
          <View style={styles.block}>
            <View style={styles.headRow}>
              <Text style={styles.heading} accessibilityRole="header">Against your own range</Text>
              {page.rangeNights > 0 ? <Text style={styles.note}>{page.rangeNights} {page.rangeNights === 1 ? 'night' : 'nights'}</Text> : null}
            </View>
            <PhaseRows page={page} ranges onOpen={setGuide} />
            <ChartLegend items={[
              { label: 'Your usual range', color: `${paper.color.accentCobalt}42` },
              { label: 'Last night', color: paper.color.textPrimary },
            ]} />
          </View>
          {page.shape.length > 0 ? (
            <View style={styles.block}>
              <Text style={styles.heading} accessibilityRole="header">The shape of the night</Text>
              {page.shape.map(r => <WorkingRow key={r.label} title={r.label} value={r.value} />)}
            </View>
          ) : null}
        </>
      ) : null}

      <PhaseSheet phase={guide} minutes={guide ? page.phases.find(p => p.key === guide)?.minutes ?? 0 : 0} onClose={() => setGuide(null)} />
      {range ? <Text style={styles.foot}>{failed ? FOOT_UNAVAILABLE : page.foot}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: paper.space.sm },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 24, fontWeight: '600' },
  note: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 16, fontVariant: ['tabular-nums'] },
  page: { gap: paper.space.xl },
  reason: { color: paper.color.textSecondary, fontSize: 15, lineHeight: 21 },
  strong: { color: paper.color.textPrimary, fontWeight: '600' },
  foot: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 18 },
  retry: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 20, borderRadius: 999, backgroundColor: paper.color.fabFill, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: paper.color.bg, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  phase: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  phaseName: { width: 92 },
  phaseTitle: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  phaseDetail: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 16 },
  phaseValue: { flex: 1, color: paper.color.textPrimary, fontSize: 15, lineHeight: 18, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] },
  listHead: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: '600', paddingTop: paper.space.md, paddingBottom: paper.space.sm },
});

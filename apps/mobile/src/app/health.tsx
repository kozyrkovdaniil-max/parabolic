import { useMemo } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { formatHM, type Recommendation } from '@parabolic/shared';
import { MIN_BASELINE_DAYS, computeBaseline } from '@parabolic/scheduler';
import { Button, Card, Ring } from '@/design/primitives';
import { Screen } from '@/components/screen';
import { HealthSignals } from '@/components/profile/health-signals';
import { Group, Pill, profileText } from '@/components/profile/parts';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { useEngineInput, usePendingAdjustments } from '@/state/engine';
import { todaysCheckIn } from '@/state/check-in';
import { useStore } from '@/state/store';

const METRICS = [
  { key: 'sleep_duration', label: 'Sleep duration' },
  { key: 'hrv_rmssd', label: 'Heart-rate variability' },
  { key: 'resting_hr', label: 'Resting heart rate' },
] as const;

/** Capacity now and what it is made of, where the signals come from, and how well the app knows your baseline. */
export default function HealthScreen() {
  const input = useEngineInput();
  const pending = usePendingAdjustments();
  const scenario = useStore(s => s.scenario);
  const demo = useStore(s => s.demo);
  const consent = useStore(s => s.healthConsent);
  const connected = consent != null && consent.revokedAt == null;
  const samples = useStore(s => s.samples);
  const reports = useStore(s => s.reports);
  const decideRec = useStore(s => s.decideRecommendation);
  const toast = useStore(s => s.showToast);
  const tz = input.settings.timeZone;
  const cap = input.capacity.at(input.now);
  const baseline = useMemo(() => computeBaseline(samples, input.now, tz), [samples, input.now, tz]);
  const checkedIn = todaysCheckIn(reports, input.now, tz) != null;

  const approve = (rec: Recommendation) => {
    decideRec(rec, 'approved');
    haptic.success();
    // Low-capacity adjustments always carry a proposed start (they move a task to tomorrow).
    toast(`Moved to tomorrow ${formatHM(rec.proposedStart!, tz)}.`, () => decideRec({ ...rec, decision: 'approved' }, 'undone'));
  };
  const source = demo ? (scenario === 'no_wearable' ? 'No wearable' : 'Demo data') : connected ? 'Health Connect' : 'Not connected';

  return (
    <Screen title="Health intelligence">
      <Card style={styles.hero}>
        <View style={styles.heroTop} accessible accessibilityLabel={`Estimated capacity ${cap.value}, ${cap.label}, ${cap.confidence} confidence`}>
          <Ring value={cap.value} size={104} stroke={6} tone={paper.color.accentCobalt}
            label={<Text style={styles.ringValue}>{cap.value}</Text>} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.eyebrow}>Capacity at {formatHM(input.now, tz)}</Text>
            <Text style={styles.label}>{cap.label}</Text>
            <Pill label={`${cap.confidence[0]?.toUpperCase()}${cap.confidence.slice(1)} confidence`} />
          </View>
        </View>
        <View style={styles.parts}>
          <Part label="Recovery" value={cap.recovery} tone={paper.color.accentCobalt} />
          <Part label="How you feel" value={cap.subjective} tone={paper.color.textSecondary} />
          <Part label="Readiness" value={cap.readiness} tone={paper.color.accentCobalt} />
        </View>
        {cap.missing.length > 0 && <Text style={styles.missing}>Not known yet: {cap.missing.join(', ')}. Unknown counts as neutral, never as poor; it only lowers confidence.</Text>}
        <Button compact kind="secondary" icon={checkedIn ? 'check' : 'plus'} label={checkedIn ? 'Update today’s check-in' : 'Check in for today'} onPress={() => router.push('/check-in')} />
      </Card>

      {pending.length > 0 && (
        <Card style={styles.pending}>
          <Text style={[styles.eyebrow, { color: paper.color.accentCobalt }]}>Suggested · needs your approval</Text>
          {pending.map(r => {
            const t = input.tasks.find(x => x.id === r.taskId);
            return (
              <View key={r.id} style={{ gap: 8 }}>
                <Text style={styles.pendingTitle}>{t?.title ?? 'A task'} <Text style={{ color: paper.color.textSecondary, fontWeight: '400' }}>→ tomorrow {r.proposedStart != null ? formatHM(r.proposedStart, tz) : ''}</Text></Text>
                <Text style={profileText.lede}>{r.reason}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button compact kind="secondary" label="Keep today" style={{ flex: 1 }} onPress={() => decideRec(r, 'dismissed')} />
                  <Button compact label="Approve move" style={{ flex: 1 }} onPress={() => approve(r)} />
                </View>
              </View>
            );
          })}
        </Card>
      )}

      <HealthSignals />

      <Group title="Your baselines" trailing={<Pill label={source} />} flush={false}
        note={`Signals count only against your own baseline, once there are ${MIN_BASELINE_DAYS} days. ${demo ? 'Demo data: all values are made up.' : connected ? 'Readings come from Health Connect and stay on this phone.' : 'With no health source, your check-in and calendar set your capacity.'}`}>
        {METRICS.map(m => {
          const days = Math.min(baseline.days[m.key] ?? 0, MIN_BASELINE_DAYS);
          const ready = days >= MIN_BASELINE_DAYS;
          return (
            <View key={m.key} style={styles.metric} accessible accessibilityLabel={`${m.label} baseline, ${days} of ${MIN_BASELINE_DAYS} days${ready ? ', ready' : ''}`}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.metricTitle}>{m.label}</Text>
                <Text style={[styles.metricSub, ready && { color: paper.color.textPrimary }]}>{ready ? 'Baseline ready' : days ? `Learning · ${days} of ${MIN_BASELINE_DAYS} days` : 'No readings yet'}</Text>
              </View>
              <View style={styles.nights}>
                {Array.from({ length: MIN_BASELINE_DAYS }, (_, k) => <View key={k} style={[styles.night, k < days && { backgroundColor: ready ? paper.color.accentCobalt : paper.color.accentCobalt }]} />)}
              </View>
            </View>
          );
        })}
      </Group>
    </Screen>
  );
}

/** One part of capacity. Unknown is drawn as an empty dashed track and said in words, never as a low bar. */
function Part({ label, value, tone }: { label: string; value: number | null; tone: string }) {
  return (
    <View style={{ flex: 1, gap: 6 }} accessible accessibilityLabel={`${label}: ${value ?? 'not known, counts as neutral'}`}>
      <Text style={styles.partLabel}>{label}</Text>
      <Text style={[styles.partValue, value == null && { color: paper.color.textTertiary }]}>{value ?? '–'}</Text>
      <View style={[styles.partTrack, value == null && styles.partUnknown]}>
        {value != null && <View style={[styles.partFill, { width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: tone }]} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  ringValue: { color: paper.color.textPrimary, fontSize: 36, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  eyebrow: { ...paper.type.eyebrow, color: paper.color.textTertiary, textTransform: 'uppercase' },
  label: { ...paper.type.headline, color: paper.color.textPrimary },
  parts: { flexDirection: 'row', gap: 16, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: paper.color.surfaceChip },
  partLabel: { color: paper.color.textSecondary, fontSize: 13 },
  partValue: { color: paper.color.textPrimary, fontSize: 22, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  partTrack: { height: 4, borderRadius: 2, backgroundColor: paper.color.surfaceChip, overflow: 'hidden' },
  partUnknown: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: paper.color.eventOutline },
  partFill: { height: 4, borderRadius: 2 },
  missing: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 18 },
  pending: { borderColor: paper.color.intelLine, backgroundColor: paper.color.intelFill, gap: 12 },
  pendingTitle: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  metric: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  metricTitle: { color: paper.color.textPrimary, fontSize: 15, fontWeight: '700' },
  metricSub: { color: paper.color.textSecondary, fontSize: 13 },
  nights: { flexDirection: 'row', gap: 4 },
  night: { width: 14, height: 14, borderRadius: 999, backgroundColor: paper.color.surfaceChip },
});

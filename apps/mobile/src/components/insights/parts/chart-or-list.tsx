import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { Press } from '@/components/press';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { hintSlot, initialChartMode, type ChartMode } from '@/state/chart-hold';
import { useStore } from '@/state/store';

export interface ChartOrListProps {
  title: string;
  /** Shown beside the title until the person has held a chart once, such as "hold to read". */
  hint?: string;
  /**
   * What a held mark says, in the hint slot beside the title. When this prop is given (even as an empty string) the slot
   * always keeps its line, so holding never changes the height. A non-empty readout wins over the hint.
   */
  readout?: string;
  /** With `readout`: shown while nothing is held, followed by the hint until the chart has been held once, such as "15 sessions · hold to read". */
  lead?: string;
  chart: ReactNode;
  /** Every value, as text. */
  list: ReactNode;
  /** Stands where the Chart and List control does. The list is then only for a screen reader, which starts on it. */
  control?: ReactNode;
  /** What a screen reader says about the chart. */
  summary: string;
}

type Mode = ChartMode;

/** A chart with a Chart and List control. The list holds every value; with a screen reader on, focus starts on the list. */
export function ChartOrList({ title, hint, readout, lead, chart, list, summary, control }: ChartOrListProps) {
  const seen = useStore(s => s.chartHoldSeen);
  // null until the screen reader check resolves; neither pane is drawn before then, so focus never lands on the wrong one.
  const [reader, setReader] = useState<boolean | null>(null);
  const [chosen, setChosen] = useState<Mode | null>(null);
  const mode = chosen ?? initialChartMode(reader);
  const slot = hintSlot({ ...(hint !== undefined ? { hint } : {}), ...(lead !== undefined ? { lead } : {}), ...(readout !== undefined ? { readout } : {}), seen, mode });

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then(on => { if (live) setReader(on); }).catch(() => { if (live) setReader(false); });
    return () => { live = false; };
  }, []);

  const pick = (m: Mode) => { if (m !== mode) haptic.tick(); setChosen(m); };

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={styles.titles}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          {slot != null ? <Text style={styles.hint} numberOfLines={1} adjustsFontSizeToFit>{slot || ' '}</Text> : null}
        </View>
        {control}
        {(!control || reader) && <View style={styles.control} accessibilityRole="tablist">
          {(['chart', 'list'] as const).map(m => (
            <Press key={m} to={0.96} accessibilityRole="tab" accessibilityState={{ selected: mode === m }} accessibilityLabel={m === 'chart' ? 'Chart' : 'List'}
              onPress={() => pick(m)} style={[styles.seg, mode === m && styles.segOn]}>
              <Text style={[styles.segText, mode === m && styles.segTextOn]}>{m === 'chart' ? 'Chart' : 'List'}</Text>
            </Press>
          ))}
        </View>}
      </View>
      {mode === 'chart' ? <View accessible accessibilityLabel={summary}>{chart}</View> : mode === 'list' ? <View>{list}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: paper.space.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: paper.space.md },
  titles: { flex: 1 },
  title: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  hint: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 16, fontVariant: ['tabular-nums'] },
  control: { flexDirection: 'row', backgroundColor: paper.color.surfaceChip, borderRadius: 999, padding: 2 },
  seg: { minHeight: 44, minWidth: 56, paddingHorizontal: paper.space.md, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  segOn: { backgroundColor: paper.color.surfaceSelected },
  segText: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 16, fontWeight: '600' },
  segTextOn: { color: paper.color.textPrimary },
});

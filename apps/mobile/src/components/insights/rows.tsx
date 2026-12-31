import { useRef, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Press } from '@/components/press';
import { Icon } from '@/design/primitives';
import { haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import type { From } from './in-place';
import { Sparkline } from './sparkline';

export interface InsightRowData {
  key: string;
  title: string;
  /** The reason under the title; an amber one marks a reading to look at, never a score. */
  reason: string;
  amber?: boolean;
  value: string;
  trend?: (number | undefined)[];
  color: string;
  /** Rows without a detail page yet have no chevron and do not press. */
  onPress?: (from: From | null) => void;
}

/** A flat list: title and reason, a 7-day trend line, the value, a chevron. Same shape as the Paper "Insights · opening" frame. */
export function InsightRows({ rows }: { rows: InsightRowData[] }) {
  return (
    <View style={styles.list}>
      {rows.map(r => <InsightRow key={r.key} r={r} />)}
    </View>
  );
}

function InsightRow({ r }: { r: InsightRowData }) {
  const number = useRef<ComponentRef<typeof View>>(null);
  // The page that opens grows its headline out of this number, so it is told where the number is.
  const open = () => {
    haptic.tap();
    const node = number.current;
    if (!node?.measureInWindow) { r.onPress!(null); return; }
    node.measureInWindow((x, y, w) => r.onPress!(w > 0 ? { x, y } : null));
  };
  const body = (
    <>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{r.title}</Text>
        <Text style={[styles.reason, r.amber && { color: paper.color.accentYellow }]} numberOfLines={1}>{r.reason}</Text>
      </View>
      {r.trend && <Sparkline values={r.trend} color={r.color} width={78} height={30} dot />}
      <View style={styles.slot}><View ref={number} collapsable={false}><Text style={styles.value} numberOfLines={1}>{r.value}</Text></View></View>
      <View style={styles.chev}>{r.onPress && <Icon n="right" s={14} c={paper.color.textTertiary} />}</View>
    </>
  );
  if (!r.onPress) return <View style={styles.row} accessible accessibilityLabel={`${r.title}: ${r.value}. ${r.reason}`}>{body}</View>;
  return (
    <Press to={0.98} accessibilityRole="button" accessibilityLabel={`${r.title}: ${r.value}. ${r.reason}. Open details.`}
      onPress={open} style={styles.row}>
      {body}
    </Press>
  );
}

const styles = StyleSheet.create({
  list: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: paper.color.surfaceChip },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 66, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: paper.color.surfaceChip },
  title: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  reason: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 18 },
  value: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // One width for every value, so the trend lines stand in one column.
  slot: { minWidth: 76, alignItems: 'flex-end' },
  chev: { width: 14, alignItems: 'flex-end' },
});

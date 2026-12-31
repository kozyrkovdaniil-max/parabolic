import { StyleSheet, Text, View } from 'react-native';
import { Press } from '@/components/press';
import { haptic } from '@/design/motion';
import { Icon } from '@/design/primitives';
import { paper } from '@/design/paper-tokens';

export interface WorkingRowProps {
  title: string;
  detail?: string;
  value?: string;
  /** A small dot in a series colour; text itself never takes it. */
  tint?: string;
  /** Pressable rows show a chevron. */
  onPress?: () => void;
  pressLabelSuffix?: string;
  showChevron?: boolean;
}

/** One line of "how it was read": title, optional detail and value. At least 44 pt tall. */
export function WorkingRow({ title, detail, value, tint, onPress, pressLabelSuffix, showChevron = true }: WorkingRowProps) {
  const body = (
    <>
      {tint ? <View style={[styles.dot, { backgroundColor: tint }]} /> : null}
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      {value ? <Text style={styles.value} numberOfLines={1}>{value}</Text> : null}
      {onPress && showChevron ? <Icon n="right" s={14} c={paper.color.textTertiary} /> : null}
    </>
  );
  const label = `${title}${value ? `: ${value}` : ''}${detail ? `. ${detail}` : ''}`;
  if (!onPress) return <View style={styles.row} accessible accessibilityLabel={label}>{body}</View>;
  const pressLabel = pressLabelSuffix
    ? `${title}. ${value ? `${value}. ` : ''}${pressLabelSuffix}`
    : `${label}. Open details.`;
  return (
    <Press to={0.98} accessibilityRole="button" accessibilityLabel={pressLabel} accessibilityHint={pressLabelSuffix ? detail : undefined} onPress={() => { haptic.tap(); onPress(); }} style={styles.row}>
      {body}
    </Press>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: paper.space.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { flex: 1 },
  title: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 22, fontWeight: '600' },
  detail: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 16 },
  value: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'right' },
});

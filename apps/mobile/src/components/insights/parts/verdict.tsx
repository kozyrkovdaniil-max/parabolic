import { StyleSheet, Text, View } from 'react-native';
import { Follows, HEADLINE, Headline, useInPlace } from '@/components/insights/in-place';
import { paper } from '@/design/paper-tokens';
import type { ReasonPart } from '@/state/insights';

export interface VerdictProps {
  label?: string;
  /** A measurement leads with this number. */
  value?: string;
  unit?: string;
  /** A finding leads with this plain statement instead, when there is no `value`. */
  statement?: string;
  reason: ReasonPart[];
}

/** What happened and what it did to today: a number (or a statement) and one sentence. */
export function Verdict({ label, value, unit, statement, reason }: VerdictProps) {
  const place = useInPlace();
  const spoken = `${label ? `${label}. ` : ''}${value != null ? `${value}${unit ? ` ${unit}` : ''}. ` : statement ? `${statement}. ` : ''}${reason.map(r => r.text).join('')}`;
  return (
    <View style={styles.wrap} accessible accessibilityRole="summary" accessibilityLabel={spoken}>
      {label && !place ? <Text style={styles.label}>{label}</Text> : null}
      {value != null ? <Headline text={unit ? `${value} ${unit}` : value} style={styles.number} /> : statement ? <Headline text={statement} style={styles.statement} /> : null}
      <Follows>
        <Text style={styles.reason}>
          {reason.map((r, i) => <Text key={i} style={r.strong ? styles.strong : undefined}>{r.text}</Text>)}
        </Text>
      </Follows>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { color: paper.color.textSecondary, fontSize: 15, lineHeight: 20, fontWeight: '400' },
  number: { color: paper.color.textPrimary, ...HEADLINE, fontWeight: '700', letterSpacing: -1.4, fontVariant: ['tabular-nums'] },
  statement: { color: paper.color.textPrimary, fontSize: 36, lineHeight: 44, fontWeight: '700', letterSpacing: -0.9 },
  reason: { color: '#C7D3EA', fontSize: 17, lineHeight: 25, fontWeight: '400' },
  strong: { color: paper.color.textPrimary, fontWeight: '600' },
});

import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { NumberFlow, TimeFlow } from 'number-flow-react-native';
import { flowParts } from './flow-parts';
import { FLOW_SPIN_TIMING } from './flow-timing';

/**
 * The RN reimplementation of the web NumberFlow used in the explore demo (`number-flow-react-native`).
 * A little quicker than the library's 900 ms default, so a 15-minute snap and a day change feel immediate.
 * Reduce Motion is honoured inside the library (`respectMotionPreference`).
 */
const INT = { useGrouping: false, maximumFractionDigits: 0 } as const;

function typeStyle(style?: StyleProp<TextStyle>): TextStyle {
  return { fontVariant: ['tabular-nums'], ...(style as TextStyle | undefined) };
}

/** A single integer (a readiness score, an energy %, a day of the month). */
export function FlowNumber({ value, style, prefix, suffix, digits, containerStyle }: {
  value: number; style?: StyleProp<TextStyle>; prefix?: string; suffix?: string; digits?: number; containerStyle?: ViewStyle;
}) {
  return (
    <NumberFlow
      value={value}
      prefix={prefix}
      suffix={suffix}
      format={digits != null ? { ...INT, minimumIntegerDigits: digits } : INT}
      style={typeStyle(style)}
      containerStyle={containerStyle}
      respectMotionPreference
      spinTiming={FLOW_SPIN_TIMING}
      transformTiming={FLOW_SPIN_TIMING}
    />
  );
}

/** A clock `HH:MM` (24-hour, zero-padded), rolling each unit on its own wheel. */
export function FlowClock({ hours, minutes, style, containerStyle }: {
  hours: number; minutes: number; style?: StyleProp<TextStyle>; containerStyle?: ViewStyle;
}) {
  return (
    <TimeFlow
      hours={hours}
      minutes={minutes}
      is24Hour
      padHours
      style={typeStyle(style)}
      containerStyle={containerStyle}
      respectMotionPreference
      spinTiming={FLOW_SPIN_TIMING}
      transformTiming={FLOW_SPIN_TIMING}
    />
  );
}

/**
 * A formatted label whose digits roll in place (week ranges, "Today · 14:30–15:00", durations).
 * Non-numeric runs swap instantly. The whole string is one accessibility label.
 */
export function FlowText({ value, style, containerStyle }: {
  value: string; style?: StyleProp<TextStyle>; containerStyle?: ViewStyle;
}) {
  const parts = flowParts(value);
  const text = typeStyle(style);
  if (parts.length === 1 && parts[0]!.kind === 'text') {
    return <Text style={text}>{value}</Text>;
  }
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={value} style={[{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }, containerStyle]}>
      {parts.map((p, i) => p.kind === 'num'
        ? <FlowNumber key={i} value={p.value} digits={p.digits} style={text} />
        : <Text key={i} style={text} importantForAccessibility="no">{p.value}</Text>)}
    </View>
  );
}

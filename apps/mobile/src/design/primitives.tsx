import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Switch, Text, View, type GestureResponderEvent, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { HIT, radius, space } from './tokens';
import { paper } from './paper-tokens';
import { flow, haptic, spring } from './motion';
import { Press } from '@/components/press';

/* ---------- Text ---------- */

type Variant = 'display' | 'title' | 'heading' | 'body' | 'callout' | 'caption' | 'eyebrow' | 'mono' | 'numeral';
const variants: Record<Variant, TextStyle> = {
  display: { fontSize: 30, fontWeight: '700', letterSpacing: -0.96, lineHeight: 38 },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.52, lineHeight: 32 },
  heading: { fontSize: 17, fontWeight: '700', letterSpacing: -0.34, lineHeight: 22 },
  body: { fontSize: 15, lineHeight: 21 },
  callout: { fontSize: 13, lineHeight: 19 },
  caption: { fontSize: 13, lineHeight: 16 },
  eyebrow: { fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', fontWeight: '700' },
  mono: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  numeral: { fontSize: 48, fontWeight: '700', letterSpacing: -1.9, fontVariant: ['tabular-nums'] },
};

export function T({ v = 'body', c = paper.color.textPrimary, style, ...rest }: TextProps & { v?: Variant; c?: string }) {
  return <Text {...rest} style={[variants[v], { color: c }, style]} />;
}

/* ---------- Icons (one stroke set, cross-platform) ---------- */

const PATHS: Record<string, string> = {
  check: 'M5 12.5l4.2 4.2L19 7',
  clock: 'M12 7.5V12l3 2 M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0z',
  x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  play: 'M8 5.8v12.4a.8.8 0 0 0 1.2.7l10-6.2a.8.8 0 0 0 0-1.4l-10-6.2A.8.8 0 0 0 8 5.8z',
  pause: 'M8.5 6v12M15.5 6v12',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  pulse: 'M3 12h4l2-5 4 10 2-5h6',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM8 14.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  steps: 'M10 7h10M10 12h10M10 17h10M4 6.5l1.2 1.2L7.5 5.5M4 11.5l1.2 1.2 2.3-2.2M4.5 17h2',
  right: 'M9.5 6l6 6-6 6',
  left: 'M14.5 6l-6 6 6 6',
  up: 'M6 14.5l6-6 6 6',
  down: 'M6 9.5l6 6 6-6',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20',
  target: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0zM16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z',
  calendar: 'M4 10h16M8.5 3.5v4M15.5 3.5v4M6.5 5.5h11A2.5 2.5 0 0 1 20 8v9.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5V8a2.5 2.5 0 0 1 2.5-2.5z',
  flag: 'M6 21V4.5M6 5h10.5l-2 3.8 2 3.7H6',
  lock: 'M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M7.5 10.5h9a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2z',
  layers: 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  undo: 'M9 7.5L4.5 12 9 16.5M5 12h9.5a5 5 0 0 1 0 10H12',
  fast: 'M4.5 7v10l7-5zM12.5 7v10l7-5z',
  send: 'M5 12h13M13 6.5l5.5 5.5-5.5 5.5',
  org: 'M10.5 3h3A1.5 1.5 0 0 1 15 4.5v2A1.5 1.5 0 0 1 13.5 8h-3A1.5 1.5 0 0 1 9 6.5v-2A1.5 1.5 0 0 1 10.5 3zM4.5 16h3A1.5 1.5 0 0 1 9 17.5v2A1.5 1.5 0 0 1 7.5 21h-3A1.5 1.5 0 0 1 3 19.5v-2A1.5 1.5 0 0 1 4.5 16zM16.5 16h3a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1-1.5 1.5h-3a1.5 1.5 0 0 1-1.5-1.5v-2a1.5 1.5 0 0 1 1.5-1.5zM12 8v4M6 16v-2h12v2',
  branch: 'M7 4v10M7 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 10c0 4-10 2-10 6',
  pencil: 'M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19zM14 7l3 3',
  spark: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z',
  chat: 'M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-4 3.5V15h-.5A2.5 2.5 0 0 1 4 12.5z',
  tasks: 'M10 7h10M10 12h10M10 17h10M4 7.5l1.3 1.3L8 6M4 12.5l1.3 1.3L8 11M4 17.5l1.3 1.3L8 16',
  make: 'M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19zM14 7l3 3',
  mic: 'M12 4a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3',
  waves: 'M5 10v4M8.5 7v10M12 4.5v15M15.5 8v8M19 10.5v3',
  more2: 'M6 12h.01M12 12h.01M18 12h.01',
  umbrella: 'M3 12a9 9 0 0 1 18 0H3zM12 12v6.2a2 2 0 0 0 4 0',
  pin: 'M12 21s6-5.2 6-10a6 6 0 0 0-12 0c0 4.8 6 10 6 10zM12 8.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0',
  info: 'M12 11v5.5M12 7.8v.2M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0z',
  shield: 'M12 3.5l7 2.8v5.2c0 4.4-3 7.9-7 9-4-1.1-7-4.6-7-9V6.3zM9 12l2.2 2.2L15.5 10',
  download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
  trash: 'M4.5 7h15M9.5 7V5h5v2M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5',
  heart: 'M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4',
  code: 'M9 7.5L4.5 12 9 16.5M15 7.5l4.5 4.5-4.5 4.5',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
};

export function Icon({ n, s = 20, c = paper.color.textPrimary, w = 2.5 }: { n: keyof typeof PATHS | string; s?: number; c?: string; w?: number }) {
  const filled = n === 'play';
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[n] ?? ''} stroke={c} strokeWidth={n === 'more' ? 2.6 : w} strokeLinecap="round" strokeLinejoin="round" fill={filled ? c : 'none'} />
    </Svg>
  );
}

/* ---------- Buttons ---------- */

type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
export function Button({
  label, icon, kind = 'primary', onPress, style, compact, accessibilityLabel, disabled,
}: { label: string; icon?: string; kind?: BtnKind; onPress: (e: GestureResponderEvent) => void; style?: StyleProp<ViewStyle>; compact?: boolean; accessibilityLabel?: string; disabled?: boolean }) {
  const primary = kind === 'primary';
  const fg = primary ? paper.color.bg : kind === 'danger' ? paper.color.danger : paper.color.textPrimary;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={e => {
        if (primary) haptic.firm();
        else haptic.tap();
        onPress(e);
      }}
      style={[
        styles.btn,
        compact && styles.btnCompact,
        primary && styles.btnPrimary,
        kind === 'secondary' && styles.btnSecondary,
        kind === 'quiet' && styles.btnQuiet,
        kind === 'danger' && styles.btnDanger,
        disabled && { opacity: 0.5 },
        style,
      ]}>
      {icon && <Icon n={icon} s={15} c={fg} />}
      <Text style={[styles.btnLabel, primary && styles.btnLabelPrimary, kind === 'quiet' && styles.btnLabelQuiet, { color: fg }, compact && { fontSize: 13 }]}>{label}</Text>
    </Press>
  );
}

export function IconButton({ icon, label, onPress, size = 18, tint = paper.color.textSecondary }: { icon: string; label: string; onPress: () => void; size?: number; tint?: string }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={() => { haptic.tap(); onPress(); }} style={styles.iconBtn}>
      <Icon n={icon} s={size} c={tint} />
    </Press>
  );
}

/* ---------- Segmented control ---------- */

const SEG_PAD = 3, SEG_GAP = 2;

export function Segmented<V extends string>({ value, options, onChange, label, small }: {
  value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; label: string; small?: boolean;
}) {
  // One thumb slides between equal segments. Until the row has been measured the chosen segment carries the fill itself.
  const [w, setW] = useState(0);
  const at = Math.max(0, options.findIndex(o => o.value === value));
  const x = useSharedValue(at);
  useEffect(() => { x.set(withSpring(at, flow.lead)); }, [at, x]);
  const step = (w - SEG_PAD * 2 + SEG_GAP) / options.length;
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * step }] }), [step]);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.seg} onLayout={e => setW(e.nativeEvent.layout.width)}>
      {w > 0 && <Animated.View pointerEvents="none" style={[styles.segThumb, { width: step - SEG_GAP }, thumb]} />}
      {options.map(o => {
        const on = o.value === value;
        return (
          // The pill is 44 pt; the slop brings each segment's touch area up to it (AGENTS.md: ≥ 44 pt targets).
          <Press key={o.value} to={0.97} accessibilityRole="radio" accessibilityState={{ checked: on }} hitSlop={{ top: small ? 6 : 3, bottom: small ? 6 : 3 }} onPress={() => { haptic.tick(); onChange(o.value); }}
            style={[styles.segItem, small && styles.segSmall, on && w === 0 && styles.segOn]}>
            <Text numberOfLines={1} style={[styles.segLabel, { color: on ? paper.color.textPrimary : paper.color.textSecondary }]}>{o.label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

export function Chip({ label, on, onPress, dot }: { label: string; on: boolean; onPress: () => void; dot?: string }) {
  return (
    <Press accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { haptic.tick(); onPress(); }}
      style={[styles.chip, on && styles.chipOn]}>
      {dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
      <Text style={[styles.chipLabel, { color: paper.color.textPrimary }, on && { fontWeight: '700' }]}>{label}</Text>
    </Press>
  );
}

/* ---------- Ring gauge ---------- */

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function Ring({ value, size = 42, stroke = 2.5, tone = paper.color.accentCobalt, label }: { value: number; size?: number; stroke?: number; tone?: string; label?: ReactNode }) {
  const r = (size - stroke) / 2 - 0.5;
  const c = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({ strokeDashoffset: withSpring(c * (1 - Math.max(0, Math.min(100, value)) / 100), spring.gauge) }), [value, c]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={paper.color.surfaceChip} strokeWidth={stroke} fill="none" />
        <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={tone} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} animatedProps={props} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      {typeof label === 'string' || label == null ? <T v="mono" style={{ fontSize: size * 0.32, fontWeight: '400' }}>{label ?? Math.round(value)}</T> : label}
    </View>
  );
}

export function Hairline({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: paper.color.surfaceChip }, style]} />;
}

/** The one surface: glass fill, hairline edge, 30 pt corners. Everything that groups content sits on this. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

/**
 * One line of the activity ledger: a time (or a word) in a fixed lane, a bold title, one quiet line under it. No tile, no
 * icon; the kind is carried by the wording. Home's feed and the vertical pages share it.
 */
export function LedgerRow({ lane, title, detail, detailColor, faded, laneWidth = 52, onPress, label, children }: {
  lane?: string; title: string; detail?: string; detailColor?: string; faded?: boolean; laneWidth?: number; onPress?(): void; label?: string; children?: ReactNode;
}) {
  const body = (
    <View style={[styles.ledger, faded && { opacity: 0.5 }]}>
      <Text style={[styles.ledgerLane, { width: laneWidth }]} numberOfLines={1}>{lane ?? ''}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.ledgerTitle}>{title}</Text>
        {detail ? <Text style={[styles.ledgerDetail, detailColor ? { color: detailColor } : null]}>{detail}</Text> : null}
        {children}
      </View>
    </View>
  );
  const name = label ?? `${lane ? `${lane}, ` : ''}${title}${detail ? `. ${detail}` : ''}`;
  if (!onPress) return <View accessible accessibilityLabel={name}>{body}</View>;
  return <Press to={0.985} accessibilityRole="button" accessibilityLabel={name} onPress={onPress} style={{ minHeight: HIT, justifyContent: 'center' }}>{body}</Press>;
}

/* ---------- Navigation ---------- */

/** Round glass back control, the same on every pushed screen. Falls back to Home on a cold start. */
export function BackButton({ label = 'Back', onPress }: { label?: string; onPress?: () => void }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      onPress={() => { haptic.tap(); if (onPress) onPress(); else if (router.canGoBack()) router.back(); else router.replace('/'); }}
      style={styles.back}>
      <Icon n="left" s={20} c={paper.color.icon} />
    </Press>
  );
}

/** Round solid close control for sheets. Same size and fill as BackButton; the glyph says it dismisses. */
export function CloseButton({ label = 'Close', onPress }: { label?: string; onPress?: () => void }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      onPress={() => { haptic.tap(); if (onPress) onPress(); else if (router.canGoBack()) router.back(); else router.replace('/'); }} style={styles.back}>
      <Icon n="x" s={18} c={paper.color.icon} />
    </Press>
  );
}

/* ---------- Text roles ---------- */

/** Small uppercase label above a group. */
export function Caps({ children }: { children: ReactNode }) {
  return <T v="eyebrow" c={paper.color.textTertiary}>{children}</T>;
}

/** One quiet explanatory line under a group. */
export function Note({ children }: { children: ReactNode }) {
  return <T v="caption" c={paper.color.textTertiary} style={{ paddingHorizontal: 4 }}>{children}</T>;
}

export function SectionTitle({ children }: { children: string }) {
  return <Text style={styles.section} accessibilityRole="header">{children}</Text>;
}

export function Tag({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <T v="caption" c={paper.color.accentYellow} style={{ fontWeight: '700' }}>{label}</T>
    </View>
  );
}

/* ---------- Controls ---------- */

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }} style={styles.track}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(1, value)) * 100}%` }]} />
    </View>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="body" c={paper.color.textPrimary} style={styles.rowTitle}>{label}</T>
        <T v="caption" c={paper.color.textSecondary}>{hint}</T>
      </View>
      <Switch value={value} onValueChange={v => { haptic.tick(); onChange(v); }} accessibilityLabel={label}
        trackColor={{ true: paper.color.accentCobalt, false: paper.color.surfaceSelected }} thumbColor={paper.color.textPrimary} />
    </View>
  );
}

/** − value + pill. Both buttons are 44 pt and announce their effect. */
export function Stepper({ label, display, onStep }: { label: string; display: string; onStep: (dir: -1 | 1) => void }) {
  return (
    <View style={styles.stepper} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: display }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => onStep(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
      <Press to={0.9} accessibilityRole="button" accessibilityLabel={`${label}, less`} onPress={() => { haptic.tick(); onStep(-1); }} style={styles.stepBtn}>
        <Icon n="minus" s={16} />
      </Press>
      <T v="body" c={paper.color.textPrimary} style={styles.stepValue}>{display}</T>
      <Press to={0.9} accessibilityRole="button" accessibilityLabel={`${label}, more`} onPress={() => { haptic.tick(); onStep(1); }} style={styles.stepBtn}>
        <Icon n="plus" s={16} />
      </Press>
    </View>
  );
}

/** A flat list row: leading glyph, title, one line of detail, a text action. Hairline underneath; no card. */
export function Row({ lead, title, sub, subColor, action, onAction, onPress, label, last }: {
  lead: ReactNode; title: string; sub: string; subColor?: string; action?: string; onAction?(): void; onPress?(): void; label: string; last?: boolean;
}) {
  const body = (
    <View style={[styles.row, !last && styles.rowLine]}>
      <View style={styles.rowLead}>{lead}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitleLg} numberOfLines={1}>{title}</Text>
        <Text style={[styles.rowSub, subColor ? { color: subColor } : null]} numberOfLines={2}>{sub}</Text>
      </View>
      {action ? (
        <Press to={0.96} accessibilityRole="button" accessibilityLabel={`${action}: ${title}`} hitSlop={8} onPress={() => { haptic.tap(); onAction?.(); }} style={styles.rowActionBox}>
          <Text style={styles.rowAction}>{action}</Text>
        </Press>
      ) : null}
    </View>
  );
  if (!onPress) return <View accessible accessibilityLabel={label}>{body}</View>;
  return <Press to={0.985} accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptic.tap(); onPress(); }}>{body}</Press>;
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 56, borderRadius: 999, paddingHorizontal: space.xl },
  btnCompact: { minHeight: 44, paddingHorizontal: 16 },
  btnPrimary: { backgroundColor: paper.color.textPrimary },
  btnSecondary: { backgroundColor: paper.color.surfaceChip },
  btnDanger: { backgroundColor: paper.color.surfaceChip },
  btnQuiet: { minHeight: 50, backgroundColor: '#FFFFFF14' },
  btnLabelQuiet: { fontWeight: '600' },
  btnLabel: { fontSize: 15, fontWeight: '700' },
  btnLabelPrimary: { fontWeight: '700', letterSpacing: 0.84, textTransform: 'uppercase', fontSize: 15 },
  iconBtn: { width: HIT, height: HIT, borderRadius: HIT / 2, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', padding: SEG_PAD, backgroundColor: '#FFFFFF12', borderRadius: 999, gap: SEG_GAP },
  segItem: { flex: 1, height: 38, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segSmall: { height: 32, minWidth: 82 },
  segOn: { backgroundColor: '#FFFFFF26' },
  segThumb: { position: 'absolute', left: SEG_PAD, top: SEG_PAD, bottom: SEG_PAD, borderRadius: 999, backgroundColor: '#FFFFFF26' },
  segLabel: { fontSize: 13, fontWeight: '600' },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: 'transparent', backgroundColor: paper.color.surfaceChip, flexDirection: 'row', alignItems: 'center', gap: 7 },
  chipOn: { backgroundColor: paper.color.surfaceSelected, borderColor: paper.color.accentCobalt },
  chipLabel: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dot: { width: 7, height: 7, borderRadius: 4 },
  demo: { backgroundColor: paper.color.surfaceChip, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  back: { width: HIT, height: HIT, borderRadius: 999, backgroundColor: paper.color.surfaceSolid, alignItems: 'center', justifyContent: 'center' },
  section: { color: paper.color.textPrimary, fontSize: 20, fontWeight: '800', letterSpacing: -0.4, marginTop: 24, marginBottom: 4 },
  tag: { backgroundColor: paper.color.surfaceChip, borderRadius: 999, paddingHorizontal: 10, height: 24, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: paper.color.surfaceChip, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: paper.color.accentCobalt },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: HIT },
  rowTitle: { ...paper.type.bodyLg, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: paper.color.surfaceChip, borderRadius: 999, height: HIT, paddingHorizontal: 2 },
  stepBtn: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 60, textAlign: 'center', fontWeight: '700', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingVertical: 10 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: paper.color.surfaceChip },
  rowLead: { width: 24, alignItems: 'center' },
  rowTitleLg: { color: paper.color.textPrimary, fontSize: 17, fontWeight: '700', letterSpacing: -0.17 },
  rowSub: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 17 },
  rowActionBox: { minHeight: HIT, minWidth: HIT, alignItems: 'flex-end', justifyContent: 'center' },
  rowAction: { color: paper.color.accentCobalt, fontSize: 15, fontWeight: '700' },
  ledger: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  ledgerLane: { color: paper.color.textSecondary, fontSize: 13, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
  ledgerTitle: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  ledgerDetail: { color: paper.color.textSecondary, fontSize: 14, lineHeight: 19 },
  panel: { backgroundColor: paper.color.surfaceGlass, borderRadius: radius.xl, borderWidth: 1, borderColor: paper.color.surfaceChip, padding: 20, gap: 14 },
});

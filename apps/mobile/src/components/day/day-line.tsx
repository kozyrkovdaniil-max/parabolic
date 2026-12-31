import { memo, useCallback, useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Press } from '@/components/press';
import { DAY_LINE } from '@/components/top/layout';
import { Say } from '@/components/top/say';
import { home } from '@/design/home-tokens';
import { flow, haptic, spring } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { Icon } from '@/design/primitives';
import { useStore } from '@/state/store';

/** The day view has no arrows, so a screen reader steps through days from the view button. */
const STEPS = [{ name: 'next', label: 'Next' }, { name: 'previous', label: 'Previous' }];

/** What the line says about the days on screen ("7h open"). The words change by lifting out and rising in. */
export const LineText = memo(function LineText({ text }: { text: string }) {
  return <Say text={text} style={styles.text} />;
});

/** A quiet pill in the line. */
export function LinePill({ label, a11y, onPress, children }: { label: string; a11y: string; onPress(): void; children?: ReactNode }) {
  return (
    <Press to={0.93} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={{ top: 5, bottom: 5 }} onPress={onPress} style={styles.pill}>
      {children}<Text style={styles.pillText}>{label}</Text>
    </Press>
  );
}

/** The energy curve's switch. It says whether the curve is simulated, and its dot shrinks when the curve is off. */
const EnergyPill = memo(function EnergyPill({ simulated }: { simulated: boolean }) {
  const on = useStore(s => s.showEnergy);
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => { x.set(withSpring(on ? 1 : 0, flow.wake)); }, [on, x]);
  const dot = useAnimatedStyle(() => ({ opacity: 0.45 + 0.55 * x.get(), transform: [{ scale: 0.45 + 0.55 * x.get() }] }));
  const toggle = useCallback(() => { haptic.tick(); const s = useStore.getState(); s.setShowEnergy(!s.showEnergy); }, []);
  return (
    <Press to={0.93} accessibilityRole="switch" accessibilityState={{ checked: on }} hitSlop={{ top: 5, bottom: 5 }}
      accessibilityLabel={simulated ? 'Energy curve. Simulated until there is a health baseline.' : 'Energy curve'} onPress={toggle} style={styles.pill}>
      <Animated.View style={[styles.dot, dot]} />
      <Text style={[styles.pillText, styles.energy]}>{simulated ? 'Simulated' : 'Energy'}</Text>
    </Press>
  );
});

/**
 * The Day page's one line of its own, under the shared top: what is open (tap it for the other views) on the left,
 * and on the right the day's actions, or the arrows in a view of many days.
 */
export const DayLine = memo(function DayLine({ top, viewLabel, summary, menuOpen, simulated, day, action, onMenu, onPrev, onNext }: {
  top: number;
  /** Names the view for a screen reader, and in words when it is not the day. */
  viewLabel: string; summary: ReactNode; menuOpen: boolean; simulated: boolean;
  /** The day view: it has the energy switch and `action`, and is swiped rather than stepped. */
  day: boolean; action: ReactNode;
  onMenu(): void; onPrev(): void; onNext(): void;
}) {
  return (
    <View pointerEvents="box-none" style={[styles.line, { top: top + DAY_LINE.top }]}>
      <Press accessibilityRole="button" accessibilityLabel={`View: ${viewLabel}`} accessibilityState={{ expanded: menuOpen }} hitSlop={{ top: 5, bottom: 5, left: 8 }}
        accessibilityActions={STEPS} onAccessibilityAction={e => (e.nativeEvent.actionName === 'next' ? onNext() : onPrev())}
        onPress={() => { haptic.tick(); onMenu(); }} style={styles.view}>
        {!day && <Text style={styles.name}>{viewLabel}</Text>}
        {summary}
        <Chevron open={menuOpen} />
      </Press>
      <View style={styles.space} pointerEvents="none" />
      {day ? <>{action}<EnergyPill simulated={simulated} /></> : (
        <>
          <Arrow n="left" label="Previous" onPress={onPrev} />
          <Arrow n="right" label="Next" onPress={onNext} />
        </>
      )}
    </View>
  );
});

function Arrow({ n, label, onPress }: { n: string; label: string; onPress(): void }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} hitSlop={5} onPress={() => { haptic.tick(); onPress(); }} style={[styles.pill, styles.arrow]}>
      <Icon n={n} s={14} c={paper.color.textPrimary} />
    </Press>
  );
}

/** The arrow turns over with the menu. */
function Chevron({ open }: { open: boolean }) {
  const r = useSharedValue(0);
  useEffect(() => { r.set(withSpring(open ? 1 : 0, spring.snappy)); }, [open, r]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get() * 180}deg` }] }));
  return <Animated.View style={style}><Icon n="down" s={11} c={paper.color.textTertiary} /></Animated.View>;
}

const styles = StyleSheet.create({
  line: { position: 'absolute', left: home.layout.sideInset, right: home.layout.sideInset, height: DAY_LINE.height, flexDirection: 'row', alignItems: 'center', gap: 7, zIndex: 5 },
  view: { flexDirection: 'row', alignItems: 'center', gap: 6, height: DAY_LINE.height, paddingLeft: 2, paddingRight: 8 },
  name: { color: paper.color.textPrimary, fontSize: 14, lineHeight: 18, fontWeight: '600' },
  text: { color: '#C7D3EA', fontSize: 14, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  space: { flex: 1 },
  pill: { height: DAY_LINE.height, paddingHorizontal: 13, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: '#FFFFFF14' },
  pillText: { color: paper.color.textPrimary, fontSize: 13, lineHeight: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  energy: { color: '#A9D2FF' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#57A9FF' },
  arrow: { width: DAY_LINE.height, paddingHorizontal: 0 },
});

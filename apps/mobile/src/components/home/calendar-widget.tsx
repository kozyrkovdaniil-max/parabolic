import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Press } from '@/components/press';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, useCompetingGestures, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { WEEKDAY_SHORT, addDays, addMonths, monthGrid, rowOf, startOfDay, type DayCell, type Instant } from '@parabolic/shared';
import { home } from '@/design/home-tokens';
import { MONTH, TOP, monthExtra } from '@/components/top/layout';
import { flow, haptic, spring } from '@/design/motion';
import { paper } from '@/design/paper-tokens';

/** Space between the card's edge and its first and last day. */
const PAD = 6;
/** The selected day's pill in the closed strip, and the middle of the date in it. */
const PILL = 48;
const NUMBER_Y = 36;
const DOT = '#96C8FF';
/** A date outside the month. */
const OUTSIDE = '#76839C';
const WEEK_NAMES = WEEKDAY_SHORT.map((_, i) => WEEKDAY_SHORT[(i + 1) % 7]!.toUpperCase());

export interface CalendarWidgetProps {
  selected: Instant;
  today: Instant;
  timeZone: string;
  onSelect(day: Instant): void;
  /** 0 = month (expanded), 1 = week (collapsed). Owned by the screen so other elements can react. */
  collapse: SharedValue<number>;
  /** Planned work against each day's budget (ratio; above 1 is over capacity), drawn as dots under each date. */
  loads: Map<Instant, number>;
  /** Told how much taller the open month is than the strip, so what is under it can move down by as much. */
  extra: SharedValue<number>;
  /** Set to 1 while a finger is down on this card, so the page pager leaves its sideways swipe to the card. */
  lock: SharedValue<number>;
}

/**
 * Vertical drags collapse the month into the selected week and back; sideways drags slide to the next or
 * previous week (month, when expanded). Taps on days pass through because each pan needs travel to activate.
 * While a finger is down here the page pager stays out of the way (`lock`).
 */
export const CalendarWidget = memo(function CalendarWidget(p: CalendarWidgetProps) {
  const grid = useMemo(() => monthGrid(p.selected, p.timeZone), [p.selected, p.timeZone]);
  const selRow = rowOf(grid, p.selected, p.timeZone);
  const range = monthExtra(grid.weeks.length);
  const { width: W } = useWindowDimensions();
  const cellW = (W - home.layout.sideInset * 2 - PAD * 2) / 7;
  const month = grid.weeks[1]![0]!.day; // names the grid: a new month swaps every row at once
  const { extra } = p;
  useLayoutEffect(() => { extra.set(range); }, [range, extra]);
  // The row the strip shows. Picking a day in the open month moves it; anywhere else the row is simply another one.
  const row = useSharedValue(selRow);
  const last = useRef(month);
  useLayoutEffect(() => {
    const same = last.current === month && p.collapse.get() < 0.5;
    last.current = month;
    row.set(same ? withSpring(selRow, flow.month) : selRow);
  }, [selRow, month, row, p.collapse]);

  const startC = useSharedValue(0);
  /** 1 once the current touch has become a drag; a press that ends a drag is not a tap. */
  const dragged = useSharedValue(0);

  const pan = usePanGesture({
    activeOffsetY: [-10, 10],
    failOffsetX: [-14, 14],
    onBegin: () => {
      'worklet';
      dragged.value = 0;
    },
    onActivate: () => {
      'worklet';
      dragged.value = 1;
      startC.value = p.collapse.get();
    },
    onUpdate: e => {
      'worklet';
      const v = startC.value - e.translationY / Math.max(range, 1);
      p.collapse.set(Math.min(1.04, Math.max(-0.04, v)));
    },
    onDeactivate: e => {
      'worklet';
      const target = e.velocityY < -350 ? 1 : e.velocityY > 350 ? 0 : p.collapse.get() > 0.5 ? 1 : 0;
      p.collapse.set(withSpring(target, flow.month));
    },
  });

  // Sideways: the week (or the month, when expanded) slides with the finger and the next one follows.
  const slide = useSharedValue(0);
  const change = (dir: 1 | -1) => {
    haptic.tick();
    p.onSelect(p.collapse.get() > 0.5 ? addDays(p.selected, dir * 7, p.timeZone) : addMonths(p.selected, dir, p.timeZone));
  };
  const swipe = usePanGesture({
    activeOffsetX: [-14, 14],
    failOffsetY: [-10, 10],
    onBegin: () => {
      'worklet';
      p.lock.set(1);
    },
    onUpdate: e => {
      'worklet';
      slide.set(e.translationX);
    },
    onDeactivate: e => {
      'worklet';
      const go = Math.abs(e.translationX) > W * 0.22 || Math.abs(e.velocityX) > 450;
      if (!go) { slide.set(withSpring(0, spring.settle)); return; }
      const dir = (e.translationX + e.velocityX * 0.1 < 0 ? 1 : -1) as 1 | -1; // dragging left shows the next week
      slide.set(withTiming(-dir * W, { duration: 130 }, done => {
        if (!done) return;
        scheduleOnRN(change, dir);
        slide.set(dir * W);
        slide.set(withSpring(0, spring.settle));
      }));
    },
    onFinalize: () => {
      'worklet';
      p.lock.set(0);
    },
  });
  const gesture = useCompetingGestures(pan, swipe);

  const cardStyle = useAnimatedStyle(() => ({ height: TOP.weekHeight + range * Math.max(0, 1 - p.collapse.get()) }), [range]);
  const fillStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, 1 - p.collapse.get())) }));
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slide.get() }] }));
  // Rows other than the shown one are drawn over it while the strip is closed, so they only take touches once it opens.
  const [open, setOpen] = useState(false);
  useAnimatedReaction(() => p.collapse.get() < 0.5, (now, prev) => { if (now !== prev) scheduleOnRN(setOpen, now); });

  const [reader, setReader] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setReader).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => sub.remove();
  }, []);

  const today0 = startOfDay(p.today, p.timeZone);
  const sel0 = startOfDay(p.selected, p.timeZone);
  const { onSelect } = p;
  const select = useCallback((d: Instant) => {
    if (dragged.get() === 1) return;
    haptic.tick();
    onSelect(d);
  }, [dragged, onSelect]);

  const col = Math.max(0, grid.weeks[selRow]?.findIndex(c => c.day === sel0) ?? 0);
  return (
    <View>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.card, cardStyle]} accessibilityLabel="Calendar">
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.open, fillStyle]} />
          <Droplet col={col} cellW={cellW} row={row} collapse={p.collapse} />
          <View pointerEvents="none" style={styles.names} importantForAccessibility="no-hide-descendants">
            {WEEK_NAMES.map((n, i) => <DayName key={n} name={n} on={i === col} />)}
          </View>
          <Animated.View style={[StyleSheet.absoluteFill, slideStyle]}>
            {grid.weeks.map((week, r) => (
              <WeekRow key={week[0]!.day} week={week} index={r} shown={r === selRow} open={open} row={row} collapse={p.collapse} sel0={sel0} today0={today0} loads={p.loads} onSelect={select} />
            ))}
          </Animated.View>
        </Animated.View>
      </GestureDetector>

      {/* Paper draws no handle: sighted people drag the card. Screen readers still get a button for it. */}
      {reader && (
        <Press accessibilityRole="button" accessibilityLabel="Show the whole month, or just this week"
          onPress={() => { haptic.tap(); p.collapse.set(withSpring(p.collapse.get() < 0.5 ? 1 : 0, flow.month)); }} style={styles.readerToggle} />
      )}
    </View>
  );
});

/** The pill behind the selected day. Its front edge runs ahead and its back edge catches up, so it stretches as it goes. */
const Droplet = memo(function Droplet({ col, cellW, row, collapse }: { col: number; cellW: number; row: SharedValue<number>; collapse: SharedValue<number> }) {
  const left = useSharedValue(col);
  const right = useSharedValue(col + 1);
  useEffect(() => {
    const ahead = col + 0.5 > (left.get() + right.get()) / 2;
    left.set(withSpring(col, ahead ? flow.trail : flow.lead));
    right.set(withSpring(col + 1, ahead ? flow.lead : flow.trail));
  }, [col, left, right]);
  const style = useAnimatedStyle(() => {
    const m = Math.max(0, Math.min(1, 1 - collapse.get()));
    const wide = right.get() - left.get();
    const height = (PILL + (34 - PILL) * m) - Math.min(12, Math.max(0, wide - 1) * 8);
    const mid = TOP.weekHeight / 2 - 1 + (MONTH.head + (row.get() + 0.5) * MONTH.row - TOP.weekHeight / 2 + 1) * m;
    const inset = 5 * m;
    return { width: Math.max(0, wide * cellW - inset * 2), height, transform: [{ translateX: PAD + left.get() * cellW + inset }, { translateY: mid - height / 2 }] };
  });
  const solid = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, 1 - collapse.get())) }));
  return (
    <Animated.View pointerEvents="none" style={[styles.pill, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.pillSolid, solid]} />
    </Animated.View>
  );
});

/** A weekday's name; the selected one lights up as the pill arrives. */
const DayName = memo(function DayName({ name, on }: { name: string; on: boolean }) {
  const lit = useSharedValue(on ? 1 : 0);
  useEffect(() => { lit.set(withSpring(on ? 1 : 0, flow.say)); }, [on, lit]);
  const style = useAnimatedStyle(() => ({ opacity: lit.get() }));
  return (
    <View style={styles.name}>
      <Text style={[home.type.weekday, { color: paper.color.textTertiary }]}>{name}</Text>
      <Animated.Text style={[home.type.weekday, styles.nameOn, style]}>{name}</Animated.Text>
    </View>
  );
});

/** Dots under a date: none for an empty day, then one to three as it fills. */
export const loadDots = (ratio: number | undefined) => (ratio == null || ratio <= 0 ? 0 : ratio <= 0.34 ? 1 : ratio <= 0.75 ? 2 : 3);

/** What one row draws, so a row whose own days did not change is left alone when another day is picked. */
function rowKey(r: { week: DayCell[]; shown: boolean; open: boolean; sel0: number; today0: number; loads: Map<Instant, number> }) {
  const days = r.week.map(c => `${c.day}${c.inMonth ? '+' : '-'}${c.day === r.sel0 ? 's' : ''}${c.day === r.today0 ? 't' : ''}:${r.loads.get(c.day) ?? ''}`).join(' ');
  return `${r.shown}|${r.open}|${days}`;
}

const WeekRow = memo(function WeekRow({ week, index, shown, open, row, collapse, sel0, today0, loads, onSelect }: {
  week: DayCell[]; index: number; shown: boolean; open: boolean; row: SharedValue<number>; collapse: SharedValue<number>; sel0: number; today0: number; loads: Map<Instant, number>; onSelect(d: Instant): void;
}) {
  const style = useAnimatedStyle(() => {
    const m = Math.max(0, 1 - collapse.get());
    const off = index - row.get();
    const shut = NUMBER_Y + off * 26;
    const at = MONTH.head + (index + 0.5) * MONTH.row;
    const near = Math.max(0, 1 - Math.abs(off));
    return { opacity: near + (1 - near) * Math.min(1, m * 1.5), transform: [{ translateY: shut + (at - shut) * m - MONTH.row / 2 }] };
  }, [index]);
  const live = shown || open;
  return (
    <Animated.View pointerEvents={live ? 'auto' : 'none'} importantForAccessibility={live ? 'auto' : 'no-hide-descendants'} style={[styles.row, style]}>
      {week.map(c => {
        const selected = c.day === sel0;
        const isToday = c.day === today0;
        const ratio = loads.get(c.day);
        const dots = loadDots(ratio);
        const color = ratio != null && ratio > 1 ? paper.color.accentYellow : DOT;
        return (
          <Press key={c.day} accessibilityRole="button" accessibilityState={{ selected }} hitSlop={open ? undefined : { top: 14 }}
            accessibilityLabel={`${WEEK_NAMES[c.column] ?? ''} ${c.date}${isToday ? ', today' : ''}`} onPress={() => onSelect(c.day)} style={styles.cell}>
            <Text style={[home.type.dayNumber, { color: isToday && !selected ? paper.color.accentCobalt : c.inMonth ? paper.color.textPrimary : OUTSIDE, fontVariant: ['tabular-nums'] }]}>{c.date}</Text>
            <View style={styles.dots}>
              {dots > 0 && <View style={[styles.dot, { backgroundColor: color }]} />}
              {dots > 1 && <View style={[styles.dot, { backgroundColor: color }]} />}
              {dots > 2 && <View style={[styles.dot, { backgroundColor: color }]} />}
            </View>
          </Press>
        );
      })}
    </Animated.View>
  );
}, (a, b) => a.index === b.index && a.row === b.row && a.collapse === b.collapse && a.onSelect === b.onSelect && rowKey(a) === rowKey(b));

const styles = StyleSheet.create({
  card: { marginHorizontal: home.layout.sideInset, backgroundColor: '#FFFFFF08', borderRadius: 16, overflow: 'hidden', boxShadow: 'inset 0 0 0 1px #FFFFFF17' },
  open: { backgroundColor: '#0A1630E6' },
  names: { position: 'absolute', left: PAD, right: PAD, top: 9, flexDirection: 'row' },
  name: { flex: 1, alignItems: 'center' },
  nameOn: { position: 'absolute', color: '#7CC0FF' },
  row: { position: 'absolute', left: PAD, right: PAD, top: 0, height: MONTH.row, flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dots: { position: 'absolute', bottom: 5, height: 3, flexDirection: 'row', gap: 2 },
  dot: { width: 3, height: 3, borderRadius: 2 },
  pill: { position: 'absolute', left: 0, top: 0, borderRadius: 14, overflow: 'hidden', backgroundColor: '#C8E0FF24' },
  pillSolid: { backgroundColor: '#2F7CE8' },
  readerToggle: { alignSelf: 'center', width: 120, height: 44 },
});

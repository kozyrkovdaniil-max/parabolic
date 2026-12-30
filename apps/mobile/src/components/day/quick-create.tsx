import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputInstance } from 'react-native';
import Animated, {
  FadeIn, FadeOut, useAnimatedKeyboard, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, type SharedValue,
} from 'react-native-reanimated';
import { Unstretched, useUnscale } from './pinch-scale';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { BottomSheet } from '@swmansion/react-native-bottom-sheet';
import { scheduleOnRN } from 'react-native-worklets';
import { formatHM } from '@parabolic/shared';
import { Press } from '@/components/press';
import { FlowText } from '@/components/flow-number';
import { ascendingSheetDetents } from '@/components/sheet-detents';
import { Icon } from '@/design/primitives';
import { day } from '@/design/day-tokens';
import { paper } from '@/design/paper-tokens';
import { haptic, spring } from '@/design/motion';
import { DRAG_SNAP_MIN, adjustDraft, draftEnd, draftStart, type DraftEdge, type QuickDraft } from '@/state/quick-create';

const L = day.layout;
const PER_MIN = L.perMinute;
const AUTO_SCROLL_MAX = 14; // px per 16 ms at the very edge, as for dragged tasks
const HANDLE = 12;

/** What the draft needs from the scrolling grid while it is dragged. The Day page's drag controller fits it. */
export interface DraftDragCtl {
  scrollSV: SharedValue<number>; autoSV: SharedValue<number>; edgeTop: number; edgeBottom: number; setDragging(on: boolean): void;
}

/**
 * One draggable part of the draft. Reports the snapped change in minutes whenever it crosses a quarter hour,
 * including while the grid auto-scrolls under a still finger.
 */
function useDraftPan(edge: DraftEdge, zoomSV: SharedValue<number>, ctl: DraftDragCtl,
  begin: () => void, step: (edge: DraftEdge, min: number) => void, end: (edge: DraftEdge, min: number) => void) {
  const { scrollSV, autoSV, edgeTop, edgeBottom } = ctl;
  const trans = useSharedValue(0);
  const startScroll = useSharedValue(0);
  const active = useSharedValue(0);
  const snapped = useSharedValue(0);
  useAnimatedReaction(() => {
    if (!active.get()) return null;
    const min = (trans.get() + scrollSV.get() - startScroll.get()) / (PER_MIN * zoomSV.get());
    return Math.round(min / DRAG_SNAP_MIN) * DRAG_SNAP_MIN;
  }, (now, prev) => {
    if (now == null || now === prev) return;
    snapped.set(now);
    scheduleOnRN(step, edge, now);
  });
  return usePanGesture({
    activeOffsetY: [-6, 6],
    failOffsetX: [-24, 24], // a sideways swipe still pages the days
    maxPointers: 1,
    onActivate: () => {
      'worklet';
      trans.set(0);
      snapped.set(0);
      startScroll.set(scrollSV.get());
      active.set(1);
      scheduleOnRN(begin);
    },
    onUpdate: e => {
      'worklet';
      trans.set(e.translationY);
      const y = e.absoluteY;
      autoSV.set(y < edgeTop ? -AUTO_SCROLL_MAX * Math.min(1, (edgeTop - y) / 80)
        : y > edgeBottom ? AUTO_SCROLL_MAX * Math.min(1, (y - edgeBottom) / 80) : 0);
    },
    onDeactivate: () => {
      'worklet';
      active.set(0);
      autoSV.set(0);
      scheduleOnRN(end, edge, snapped.get());
    },
  });
}

/**
 * The draft event on the grid, as Google Calendar draws it: an outlined block with a handle at its top-left and
 * bottom-right corners. Drag the block to move it, a handle to change its start or end. Times show in the hour
 * column beside it, in quarter-hour steps, with a tick at each step.
 */
export function DraftBlock({ draft, dayMin, zoomSV, laidZoomSV, ctl, tz, onChange, onDragStart, onOpen, compact = false, toY }: {
  draft: QuickDraft; dayMin: number; zoomSV: SharedValue<number>; laidZoomSV?: SharedValue<number>; ctl: DraftDragCtl; tz: string;
  onChange(d: QuickDraft): void; onDragStart(): void; onOpen(): void;
  /** Inside a 3-day or week column: fills the column, with its times inside it instead of in the hour column. */
  compact?: boolean;
  /** Where a minute of the draft sits on the grid, when the grid is drawn by the wall clock (multi-day columns). */
  toY?(min: number): number;
}) {
  const [live, setLive] = useState<{ edge: DraftEdge; min: number } | null>(null);
  const shown = live ? adjustDraft(draft, live.edge, live.min, dayMin) : draft;
  const latest = useRef({ draft, dayMin, onChange, ctl });
  useLayoutEffect(() => { latest.current = { draft, dayMin, onChange, ctl }; });
  const begin = useCallback(() => { haptic.tap(); latest.current.ctl.setDragging(true); onDragStart(); }, [onDragStart]);
  const step = useCallback((edge: DraftEdge, min: number) => { haptic.tick(); setLive({ edge, min }); }, []);
  const end = useCallback((edge: DraftEdge, min: number) => {
    const { draft: d, dayMin: n, onChange: change, ctl: c } = latest.current;
    c.setDragging(false);
    setLive(null);
    const next = adjustDraft(d, edge, min, n);
    if (next !== d) change(next);
  }, []);
  const move = useDraftPan('move', zoomSV, ctl, begin, step, end);
  const top = useDraftPan('start', zoomSV, ctl, begin, step, end);
  const bottom = useDraftPan('end', zoomSV, ctl, begin, step, end);

  const startMin = toY ? toY(shown.startMin) : shown.startMin;
  const endMin = toY ? toY(shown.endMin) : shown.endMin;
  const layoutZoom = laidZoomSV ?? zoomSV;
  const span = useAnimatedStyle(() => {
    const k = PER_MIN * layoutZoom.get();
    return { top: startMin * k, height: Math.max(HANDLE * 2, (endMin - startMin) * k) };
  });
  const unscale = useUnscale();
  const startLabel = useAnimatedStyle(() => ({ transform: [{ translateY: startMin * PER_MIN * layoutZoom.get() - 10 }, { scaleY: unscale?.get() ?? 1 }] }));
  const endLabel = useAnimatedStyle(() => ({ transform: [{ translateY: endMin * PER_MIN * layoutZoom.get() - 10 }, { scaleY: unscale?.get() ?? 1 }] }));
  const from = formatHM(draftStart(shown), tz);
  const to = formatHM(draftEnd(shown), tz);
  const nudge = (edge: DraftEdge, min: number) => { haptic.tick(); const next = adjustDraft(draft, edge, min, dayMin); if (next !== draft) onChange(next); };

  return (
    <>
      {!compact && <Animated.View pointerEvents="none" style={[styles.timeAt, startLabel]}><Text style={styles.time}>{from}</Text></Animated.View>}
      {!compact && <Animated.View pointerEvents="none" style={[styles.timeAt, endLabel]}><Text style={styles.time}>{to}</Text></Animated.View>}
      <Animated.View entering={FadeIn.duration(140)} style={[styles.frame, compact && styles.frameCompact, span]}>
        <GestureDetector gesture={move}>
          <Press to={0.98} style={[styles.body, compact && styles.bodyCompact, live && styles.bodyLifted]} onPress={() => { haptic.tap(); onOpen(); }}
            accessibilityRole="button" accessibilityLabel={`${draft.title.trim() || 'New event'}, ${from} to ${to}. Drag to move, or use the actions to change the time.`}
            accessibilityActions={[
              { name: 'later', label: 'Move 15 minutes later' }, { name: 'earlier', label: 'Move 15 minutes earlier' },
              { name: 'longer', label: 'End 15 minutes later' }, { name: 'shorter', label: 'End 15 minutes earlier' },
            ]}
            onAccessibilityAction={e => {
              const a = e.nativeEvent.actionName;
              if (a === 'later' || a === 'earlier') nudge('move', a === 'later' ? DRAG_SNAP_MIN : -DRAG_SNAP_MIN);
              else nudge('end', a === 'longer' ? DRAG_SNAP_MIN : -DRAG_SNAP_MIN);
            }}>
            <Unstretched>
              <Text numberOfLines={1} style={[compact ? styles.titleSm : styles.title, !draft.title.trim() && styles.untitled]}>{draft.title.trim() || '(No title)'}</Text>
              {compact && <Text numberOfLines={2} style={styles.timesSm}>{from}–{to}</Text>}
            </Unstretched>
          </Press>
        </GestureDetector>
        <GestureDetector gesture={top}>
          <View style={[styles.handleHit, styles.handleTop, compact && styles.handleTopSm]} accessible={false}><View style={styles.handle} /></View>
        </GestureDetector>
        <GestureDetector gesture={bottom}>
          <View style={[styles.handleHit, styles.handleBottom, compact && styles.handleBottomSm]} accessible={false}><View style={styles.handle} /></View>
        </GestureDetector>
      </Animated.View>
    </>
  );
}

/**
 * The peek sheet under a draft: a title field, when it is, and Save. Swipe it up (or tap the time) for every
 * option, down to fold it to one line while you look at the day. It rides on top of the keyboard.
 */
export function QuickCreateSheet({ draft, when, collapsed, error, bottomInset, row, onTitle, onSave, onClose, onMore, onTask, onCollapse, onPeek, onSheetHeight }: {
  draft: QuickDraft; when: string; collapsed: boolean; error: string; bottomInset: number;
  /** Landscape: everything on one 56 pt row on top of the keyboard, clear of the camera side (Paper: "… landscape v2 · adding"). */
  row?: { left: number; right: number };
  onTitle(t: string): void; onSave(): void; onClose(): void; onMore(): void; onTask(): void; onCollapse(): void; onPeek(): void;
  /** The composer height, so the grid can sit the draft just above it. */
  onSheetHeight?(h: number): void;
}) {
  const kb = useAnimatedKeyboard();
  const enter = useSharedValue(1);
  useEffect(() => { enter.set(withSpring(0, spring.settle)); }, [enter]);
  const drag = useSharedValue(0);
  const input = useRef<TextInputInstance>(null);
  useEffect(() => {
    if (collapsed) input.current?.blur();
    else input.current?.focus();
  }, [collapsed]);
  const swipe = usePanGesture({
    activeOffsetY: [-10, 10],
    onUpdate: e => { 'worklet'; drag.set(Math.max(-60, Math.min(80, e.translationY))); },
    onDeactivate: e => {
      'worklet';
      drag.set(withSpring(0, spring.settle));
      if (e.translationY < -40) scheduleOnRN(collapsed ? onPeek : onMore);
      else if (e.translationY > 40 && !collapsed) scheduleOnRN(onCollapse);
    },
  });
  const ride = useAnimatedStyle(() => ({
    transform: [{ translateY: enter.get() * 320 + drag.get() * 0.5 - kb.height.get() }],
    paddingBottom: row ? (kb.height.get() > 0 ? 0 : bottomInset) : kb.height.get() > 0 ? 12 : bottomInset + 12,
  }));
  const title = draft.title.trim();
  const peek = (
    <Press to={0.98} accessibilityRole="button" accessibilityLabel={`${title || 'New event'}, ${when}. Show the event.`} onPress={() => { haptic.tap(); onPeek(); }} style={styles.peekRow}>
      <Text numberOfLines={1} style={[styles.peekText, !title && styles.untitled]}>{title || '(No title)'}</Text>
    </Press>
  );
  const expanded = row ? (
    <View style={[styles.row, { paddingLeft: row.left + 4, paddingRight: row.right + 4 }]}>
      <Press accessibilityRole="button" accessibilityLabel="Close" onPress={() => { haptic.tap(); onClose(); }} style={styles.close}>
        <Icon n="x" s={20} c={paper.color.icon} />
      </Press>
      <TextInput ref={input} value={draft.title} onChangeText={onTitle} autoFocus placeholder="Add title" placeholderTextColor={paper.color.textTertiary}
        style={[styles.input, styles.inputRow]} accessibilityLabel="Title" returnKeyType="done" onSubmitEditing={onSave} disableFullscreenUI />
      <Press to={0.98} accessibilityRole="button" accessibilityLabel={`${when}. Change the time and more.`} onPress={() => { haptic.tap(); onMore(); }} style={styles.whenRowInline}>
        {error ? <Text numberOfLines={1} style={[styles.when, styles.whenError]}>Overlaps a planned task</Text> : <FlowText value={when} style={styles.when} />}
      </Press>
      <View style={[styles.chip, styles.chipOn]} accessible accessibilityRole="button" accessibilityState={{ selected: true }} accessibilityLabel="Event, selected">
        <Text style={[styles.chipText, styles.chipTextOn]}>Event</Text>
      </View>
      <Press accessibilityRole="button" accessibilityLabel="Make it a task instead" onPress={() => { haptic.tap(); onTask(); }} style={styles.chip}>
        <Text style={styles.chipText}>Task</Text>
      </Press>
      <Press accessibilityRole="button" accessibilityLabel={`Save ${title || 'new event'}`} onPress={onSave} style={styles.save}>
        <Text style={styles.saveText}>Save</Text>
      </Press>
    </View>
  ) : (
    <>
      <View style={styles.bar}>
        <Press accessibilityRole="button" accessibilityLabel="Close" hitSlop={4} onPress={() => { haptic.tap(); onClose(); }} style={styles.close}>
          <Icon n="x" s={22} c={paper.color.icon} />
        </Press>
        <Press accessibilityRole="button" accessibilityLabel={`Save ${title || 'new event'}`} onPress={onSave} style={styles.save}>
          <Text style={styles.saveText}>Save</Text>
        </Press>
      </View>
      <TextInput ref={input} value={draft.title} onChangeText={onTitle} autoFocus placeholder="Add title" placeholderTextColor={paper.color.textTertiary}
        style={styles.input} accessibilityLabel="Title" returnKeyType="done" onSubmitEditing={onSave} disableFullscreenUI />
      <Press to={0.98} accessibilityRole="button" accessibilityLabel={`${when}. Change the time and more.`} onPress={() => { haptic.tap(); onMore(); }} style={styles.whenRow}>
        <FlowText value={when} style={styles.when} />
      </Press>
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <View style={styles.chips}>
        <View style={[styles.chip, styles.chipOn]} accessible accessibilityRole="button" accessibilityState={{ selected: true }} accessibilityLabel="Event, selected">
          <Text style={[styles.chipText, styles.chipTextOn]}>Event</Text>
        </View>
        <Press accessibilityRole="button" accessibilityLabel="Make it a task instead" onPress={() => { haptic.tap(); onTask(); }} style={styles.chip}>
          <Text style={styles.chipText}>Task</Text>
        </Press>
      </View>
    </>
  );

  // Peek includes the home-indicator inset; the collapsed body often does not, so a
  // trailing `content` detent can resolve shorter than the peek and crash the native host.
  const peekH = 12 + 4 + 48 + (bottomInset > 0 ? bottomInset : 12);
  const { height: sheetHeight } = useWindowDimensions();
  const [contentH, setContentH] = useState(0);
  const detents = ascendingSheetDetents(collapsed ? [peekH] : [peekH, 'content'], { contentHeight: contentH, sheetHeight });
  const sheetIndex = collapsed ? 0 : Math.min(1, Math.max(0, detents.length - 1));

  // Landscape, and the portrait expanded composer, ride the keyboard so the sheet sits flush on top of it.
  // Portrait peek stays a native sheet at the bottom of the screen (the keyboard is dismissed).
  if (row || !collapsed) {
    return (
      <GestureDetector gesture={swipe}>
        <Animated.View exiting={FadeOut.duration(120)} style={[styles.sheet, row ? styles.sheetRow : null, ride]}
          onLayout={e => onSheetHeight?.(e.nativeEvent.layout.height)}>
          {!row && <View style={styles.grabber} />}
          {collapsed ? peek : expanded}
        </Animated.View>
      </GestureDetector>
    );
  }

  return (
    <BottomSheet
      style={[StyleSheet.absoluteFill, styles.sheetHost]}
      detents={detents.length > 0 ? detents : [peekH]}
      index={sheetIndex}
      onIndexChange={i => { if (i === 0) onCollapse(); else onPeek(); }}
      animateContentHeight={false}
      surfaceStyle={styles.sheetSurface}
      surface={<View style={[StyleSheet.absoluteFill, { backgroundColor: paper.color.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderColor: paper.color.hairline }]} />}
    >
      <View style={styles.sheetBody} onLayout={e => setContentH(e.nativeEvent.layout.height)}>
        <View style={styles.grabber} />
        {collapsed ? peek : expanded}
      </View>
    </BottomSheet>
  );
}

/** "Discard this event?", shown when closing would lose a title or a time picked by dragging. */
export function DiscardDialog({ onKeep, onDiscard }: { onKeep(): void; onDiscard(): void }) {
  return (
    <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(100)} style={[StyleSheet.absoluteFill, styles.scrim]}>
      <Press accessible={false} style={StyleSheet.absoluteFill} onPress={onKeep} />
      <View style={styles.dialog} accessibilityViewIsModal>
        <Text style={styles.dialogTitle} accessibilityRole="header">Discard this event?</Text>
        <View style={styles.dialogRow}>
          <Press accessibilityRole="button" accessibilityLabel="Keep editing" onPress={() => { haptic.tap(); onKeep(); }} style={styles.dialogBtn}>
            <Text style={styles.dialogBtnText}>Keep editing</Text>
          </Press>
          <Press accessibilityRole="button" accessibilityLabel="Discard" onPress={() => { haptic.firm(); onDiscard(); }} style={styles.dialogBtn}>
            <Text style={styles.dialogBtnText}>Discard</Text>
          </Press>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  timeAt: { position: 'absolute', left: L.hourLabelLeft, top: 0, width: L.hourLabelWidth + 6, height: 20, alignItems: 'flex-end', justifyContent: 'center', zIndex: 4 },
  time: { color: paper.color.accentCobalt, backgroundColor: paper.color.bg, paddingHorizontal: 3, fontSize: 13, lineHeight: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  frame: { position: 'absolute', left: L.blockLeft, right: L.blockRight, zIndex: 6 },
  body: {
    flex: 1, borderRadius: L.blockRadius, borderWidth: 2, borderColor: paper.color.accentCobalt, backgroundColor: paper.gradient.eventTask[1],
    paddingHorizontal: 14, paddingTop: 8, overflow: 'hidden',
  },
  bodyLifted: { backgroundColor: paper.color.intelFill },
  frameCompact: { left: 1, right: 1 },
  bodyCompact: { borderRadius: 8, paddingHorizontal: 4, paddingTop: 4 },
  titleSm: { color: paper.color.textPrimary, fontSize: 11, lineHeight: 13, fontWeight: '700' },
  timesSm: { color: paper.color.accentCobalt, fontSize: 11, lineHeight: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  title: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 18, fontWeight: '600' },
  untitled: { color: paper.color.textSecondary, fontWeight: '400' },
  // Mostly inside the block: Android does not always deliver touches to the part of a child outside its parent.
  handleHit: { position: 'absolute', width: 44, height: 44, alignItems: 'center' },
  handleTop: { left: 4, top: -16, justifyContent: 'flex-start', paddingTop: 10 },
  handleBottom: { right: 4, bottom: -16, justifyContent: 'flex-end', paddingBottom: 10 },
  // In a narrow column the handles are shorter, so the middle of an hour-long draft still moves it.
  handleTopSm: { left: -6, width: 36, height: 28, top: -14, paddingTop: 8 },
  handleBottomSm: { right: -6, width: 36, height: 28, bottom: -14, paddingBottom: 8 },
  handle: { width: HANDLE, height: HANDLE, borderRadius: HANDLE / 2, borderWidth: 2, borderColor: paper.color.accentCobalt, backgroundColor: paper.color.bg },

  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: paper.color.sheet, borderTopLeftRadius: 30, borderTopRightRadius: 30,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: paper.color.hairline, paddingHorizontal: paper.space.lg, zIndex: 20,
  },
  sheetHost: { zIndex: 20 },
  sheetSurface: { borderTopLeftRadius: 30, borderTopRightRadius: 30, borderCurve: 'continuous' },
  sheetBody: { paddingHorizontal: paper.space.lg, paddingBottom: 12 },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: paper.color.grabber, marginTop: 8, marginBottom: 4 },
  sheetRow: { paddingHorizontal: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  row: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 8 },
  inputRow: { flex: 1, fontSize: 17, lineHeight: 22, paddingVertical: 0 },
  whenRowInline: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  whenError: { color: paper.color.danger },
  peekRow: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  peekText: { color: paper.color.textPrimary, fontSize: 15, fontWeight: '600' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  save: { minWidth: 72, height: 40, paddingHorizontal: 20, borderRadius: 999, backgroundColor: paper.color.fabFill, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: paper.color.bg, fontSize: 15, fontWeight: '700' },
  input: { color: paper.color.textPrimary, fontSize: 22, lineHeight: 28, fontWeight: '600', paddingVertical: 8 },
  whenRow: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  when: { color: paper.color.textSecondary, fontSize: 15, fontVariant: ['tabular-nums'] },
  error: { color: paper.color.danger, fontSize: 13, lineHeight: 18, marginBottom: 6 },
  chips: { flexDirection: 'row', gap: 8, paddingTop: 4 },
  chip: { minHeight: 44, minWidth: 64, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: paper.color.eventOutline, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: paper.color.surfaceSelected, borderColor: 'transparent' },
  chipText: { color: paper.color.textSecondary, fontSize: 13, fontWeight: '700' },
  chipTextOn: { color: paper.color.textPrimary },

  scrim: { backgroundColor: paper.color.scrim, alignItems: 'center', justifyContent: 'center', zIndex: 30 },
  dialog: { width: '82%', maxWidth: 340, backgroundColor: paper.color.menu, borderRadius: 20, padding: 22, gap: 18 },
  dialogTitle: { color: paper.color.textPrimary, fontSize: 17, lineHeight: 24, fontWeight: '700' },
  dialogRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  dialogBtn: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  dialogBtnText: { color: paper.color.accentCobalt, fontSize: 15, fontWeight: '700' },
});

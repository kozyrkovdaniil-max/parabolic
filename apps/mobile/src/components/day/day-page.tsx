import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { BackHandler, Keyboard, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';
import Animated, {
  FadeIn, FadeOut, scrollTo, useAnimatedKeyboard, useAnimatedProps, useAnimatedReaction, useFrameCallback, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, type SharedValue,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture, usePinchGesture, type PinchGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useShallow } from 'zustand/react/shallow';
import {
  MINUTE, WEEKDAY_SHORT, addDays, atMinuteOfDay, formatDuration, monthGrid, startOfDay, toWall, type Instant,
} from '@parabolic/shared';
import { slotAt, type EnergyMarker, type PlanBlock } from '@parabolic/scheduler';
import { SunGlyph } from '@/components/home/glyphs';
import { openFocus, tapPoint, type Point } from '@/components/focus/open';
import { Press } from '@/components/press';
import { Icon } from '@/design/primitives';
import { day } from '@/design/day-tokens';
import { home } from '@/design/home-tokens';
import { paper } from '@/design/paper-tokens';
import { haptic, spring } from '@/design/motion';
import { currentEnergyCurve, currentEngineInput, useDayBudget, useDayBuffers, useDayItems, useDayPlan, useEnergyCurve, useHasRecovery, useRangePlans, useTopRanked } from '@/state/engine';
import {
  BUSY_RATIO, VIEW_OPTIONS, allDayOn, buildDayItems, dayLoad, freeSpot, layoutLanes, openMinutes, shiftSelected, stripSpec, stripStart, viewDays, viewTitle, wallMinute,
  type DayItem, type DayLook, type TimelineView,
} from '@/state/timeline';
import { useStore } from '@/state/store';
import { useWeather } from '@/state/weather';
import { cachedRainWindows, columnRainSpan, hasRainOnDay, rainClipStart, rainOnDay, rainWindows, type RainWindow } from '@/weather/rain';
import { CheckDiscGlyph, FigureGlyph, ForkGlyph, GripGlyph, LockGlyph, MarkerGlyph, StackGlyph } from './day-glyphs';
import { blockRadius } from './block-radius';
import { PinchScale, Unstretched, useUnscale } from './pinch-scale';
import { FlowClock, FlowNumber } from '@/components/flow-number';
import { energyAt } from './energy-tint';
import { energyNames, energyReach, energySlices } from './energy-shape';
import { kindFromMode, liveBounds, proposedStartMs, type TaskDragKind } from './task-drag';
import { HEADER_HEIGHT, SummaryChip, TimelineHeader, type HeaderTitle } from './timeline-header';
import { MonthView, type DayData } from './timeline-views';
import { QuarterPanel, quarterSummary, useQuarter } from './quarter-view';
import { StripColumn, useColumnStrip, type StripHandle } from './column-strip';
import { ViewMenu } from './view-menu';
import { LANDSCAPE_BAR, LandscapeBar } from './week-landscape';
import { DaySidePanel } from './day-side-panel';
import { DateCarousel, type DateCarouselHandle } from './date-carousel';
import { DiscardDialog, DraftBlock, QuickCreateSheet } from './quick-create';
import { eventFromDraft, draftConflicts } from '@/state/event-editor';
import { SLOT_STEP_MIN, bestFreeStart } from '@/state/best-slot';
import { QUICK_DEFAULT_MIN, draftEnd, draftStart, draftWhen, needsDiscardConfirm, placeDraft, type QuickDraft } from '@/state/quick-create';
import { SHEET_LANDSCAPE, SHEET_PORTRAIT_EXPANDED, consumeQuickCreate, createFocusCamera, fabTapMinute, subscribeQuickCreate } from '@/state/create-focus';
import { ZOOM_MAX, clampZoom, pinchAnchorMin, pinchScaleY, pinchScrollY, pinchTextTransform } from '@/state/pinch-zoom';

const L = day.layout;

/** Points per minute at zoom 1, as a plain number so worklets can capture it. */
const PER_MIN = L.perMinute;
/** Same-file literals: imported ZOOM_MIN / FOCUS_GAP are invisible on the UI runtime. */
const ZOOM_LO = 0.6;
const ZOOM_HI = 3.2;
const FOCUS_GAP_PT = 16;
/** The wake-up glow is a pill at the gutter's left, clear of the energy fill's edge. */
const SUN_W = 22;
/** The energy curve's widest point, as a share of the space right of the rail. */
const WAVE_SHARE = 0.74;

/**
 * Where a span of the day sits at the live zoom, computed on the UI thread so pinching moves every block, line and
 * marker without a React render. `dy`/`dh` nudge the edges; `minH` keeps short things tappable.
 */
function useSpan(zoomSV: SharedValue<number>, startMin: number, durMin: number | null, dy = 0, minH = 0, dh = 0) {
  const unscale = useUnscale();
  return useAnimatedStyle(() => {
    const k = PER_MIN * zoomSV.get();
    // Laid-out at the committed zoom: mid-pinch the grid wrapper scales, so these styles stay still.
    // A point (a line, a dot) moves by transform, which skips layout; a span has to change its height.
    // A point also cancels the wrapper's stretch, so hour labels, dots and thin lines keep their shape.
    return durMin == null ? { transform: [{ translateY: startMin * k + dy }, { scaleY: unscale?.get() ?? 1 }] } : { top: startMin * k + dy, height: Math.max(minH, durMin * k + dh) };
  });
}

/** 12-hour clock as in the mockup: "2:45" for chips, "2 PM" for the hour rail. */
const clock12 = (t: Instant, tz: string) => {
  const w = toWall(t, tz);
  return `${w.hour % 12 || 12}:${String(w.minute).padStart(2, '0')}`;
};

const clock24 = (t: Instant, tz: string) => { const w = toWall(t, tz); return `${String(w.hour).padStart(2, '0')}:${String(w.minute).padStart(2, '0')}`; };

type Item = DayItem;

/** A colour token with an alpha, as `#RRGGBBAA`. */
const alpha = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
/** A top-to-bottom gradient drawn by the view itself. One native layer per block, instead of an SVG view per block. */
const vertical = (from: string, to: string) => `linear-gradient(to bottom, ${from}, ${to})`;

/** Block fills by what a block is (Paper: "Timeline / Today"), top to bottom. */
const FILL: Record<DayLook, string> = {
  event: vertical(...paper.gradient.eventDefault),
  meal: vertical(...paper.gradient.eventMeal),
  training: vertical(...paper.gradient.eventWorkout),
  task: vertical(...paper.gradient.eventTask),
  focus: vertical(...paper.gradient.eventFocus),
};
/** The wake-up glow: violet fading in to amber at waking. */
const SUN_GRADIENT = `linear-gradient(to bottom, ${alpha(paper.color.textPrimary, 0)} 0%, ${alpha(paper.color.icon, 0.85)} 45%, ${paper.color.textPrimary} 100%)`;
/** The day fades out under the page pill and the FAB. */
const DAY_FADE = vertical(alpha(paper.color.bg, 0), paper.color.bg);

/** What the Day grid calls to place, change and open the quick-create draft. Stable for the page's life. */
interface QuickCtl { place(day: Instant, minute: number, dayMin: number, snapMin?: number): void; change(d: QuickDraft): void; dragStart(): void; open(): void }

/**
 * Screen 2 of 2: the selected day as a timeline beside the energy curve.
 * `onQuickCreate` hears when a draft event opens and closes, so the pager can hide the FAB under its sheet.
 */
export const DayPage = memo(function DayPage({ subscribeFocus, subscribeInView, onQuickCreate }: {
  subscribeFocus(fn: () => void): () => void;
  /** Like `subscribeFocus`, and also calls at once while the Timeline is on screen: the day views build their neighbours on it. */
  subscribeInView(fn: () => void): () => void;
  onQuickCreate?(open: boolean): void;
}) {
  const insets = useSafeAreaInsets();
  const { tz, selected, selectDay, view, setView } = useStore(useShallow(s => ({
    tz: s.settings.timeZone, selected: s.selectedDay, selectDay: s.selectDay, view: s.timelineView, setView: s.setTimelineView,
  })));
  const [menuOpen, setMenuOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  // The side panel is built the first time it is opened, and stays so that it can animate shut.
  const [panelUsed, setPanelUsed] = useState(false);
  if (panelOpen && !panelUsed) setPanelUsed(true);
  // The header shows the day the carousel is heading for as soon as it is known; `selected` follows once the page lands.
  const [preview, setPreview] = useState<{ day: Instant; from: Instant } | null>(null);
  const onPreview = useCallback((d: Instant) => setPreview({ day: d, from: useStore.getState().selectedDay }), []);
  const shownDay = preview && preview.from === selected ? preview.day : selected;

  const [zoom, setZoom] = useState(1);
  // While two fingers pinch, the grid does not scroll natively: Android would follow the second finger and fight the zoom anchor.
  // Read on the UI thread (see DayTimeline's scroll props), so scrolling stops on the frame the pinch starts, with no render.
  const pinchingSV = useSharedValue(0);
  const headerSpace = insets.top + HEADER_HEIGHT;
  const { width: winW, height: winH } = useWindowDimensions();
  const landscape = winW > winH;
  // The 3-day and week views are hour grids too: pinchable, and you can plan in them as in the Day view.
  // On its side, every view becomes the week grid, full screen (Paper: "Timeline / Week · landscape v2 · Pixel 10a").
  const multi = landscape || view === 'three' || view === 'week';
  const multiView: 'three' | 'week' = landscape || view === 'week' ? 'week' : 'three';
  const plannable = view === 'day' || multi;
  // Landscape hides the status bar and keeps a margin only on the side with the camera (or the 3-button bar).
  const sideInset = useMemo(() => ({ left: Math.max(insets.left, 12), right: insets.right }), [insets.left, insets.right]);
  // While a draft is being named in landscape the top bar steps aside, so the day stays visible above the keyboard.
  const [barHidden, setBarHidden] = useState(false);
  const landHeadTop = barHidden ? 8 : 8 + LANDSCAPE_BAR - 2;
  // Where the hours start on screen: under the header, and under the day names in the 3-day and week grids.
  const gridTop = landscape ? landHeadTop + LAND_HEAD : headerSpace + (multi ? MULTI_HEAD : 0);

  // The Day grid's scroll, shared by the three pages so a neighbour slides in at the same hour.
  const scrollSV = useSharedValue(0); // where the current page is scrolled
  const jumpSV = useSharedValue({ y: 0, n: 0 }); // a scroll every page makes at once (zoom anchor, focus, auto-scroll)
  const jump = useCallback((y: number) => { jumpSV.set({ y: Math.max(0, y), n: jumpSV.get().n + 1 }); }, [jumpSV]);
  const autoSV = useSharedValue(0); // px per tick the grid scrolls while a block is dragged near an edge
  const [dragging, setDragging] = useState(false);
  // Auto-scroll runs on the UI thread every frame, so a busy JS thread cannot make the grid stutter mid-drag.
  // Speed is per 16 ms, scaled by the real frame time so 60 Hz and 120 Hz screens scroll alike.
  const autoScroll = useFrameCallback(f => {
    const v = autoSV.get();
    if (!v) return;
    const step = v * Math.min(3, (f.timeSincePreviousFrame ?? 16) / 16);
    jumpSV.set({ y: Math.max(0, scrollSV.get() + step), n: jumpSV.get().n + 1 });
  }, false);
  useEffect(() => {
    autoScroll.setActive(dragging);
    if (!dragging) autoSV.set(0);
  }, [dragging, autoScroll, autoSV]);
  // Pinch: the zoom lives on the UI thread while the fingers move; blocks and lines read it directly (see useSpan).
  // The minute under the fingers stays under them. React lays the day out again once, when the pinch ends.
  const zoomSV = useSharedValue(1);
  // Pages beside the current one follow the zoom React laid out, so a pinch re-lays out one page, not three.
  const laidZoomSV = useSharedValue(1);
  useLayoutEffect(() => { laidZoomSV.set(zoom); }, [zoom, laidZoomSV]);
  // Which day page is the current one, for the UI thread. A page is never told through its props: when the day
  // changes, the two pages that stay would get new props and render every hour row and block again.
  const currentDay = useSharedValue(selected);
  useLayoutEffect(() => { currentDay.set(selected); }, [selected, currentDay]);
  // The day (or first day) the carousel is heading for, set by the carousel on the UI thread. The header's date reads it there.
  const headingDay = useSharedValue<Instant>(selected);
  const baseZoom = useSharedValue(1);
  const anchorMin = useSharedValue(0);
  // Kept until something it reads changes: Gesture Handler rebuilds a gesture, and sends its settings to the native
  // side again, whenever it is handed a new config object. A stable pinch also keeps every block's `memo` intact.
  const pinch = usePinchGesture(useMemo(() => ({
    enabled: plannable,
    onActivate: e => {
      'worklet';
      pinchingSV.set(1);
      baseZoom.set(zoomSV.get());
      anchorMin.set(pinchAnchorMin(scrollSV.get(), e.focalY, gridTop, PER_MIN, zoomSV.get()));
    },
    onUpdate: e => {
      'worklet';
      const z = clampZoom(baseZoom.get() * e.scale);
      zoomSV.set(z);
      jumpSV.set({ y: pinchScrollY(anchorMin.get(), PER_MIN, z, gridTop, e.focalY), n: jumpSV.get().n + 1 });
    },
    onDeactivate: () => {
      'worklet';
      pinchingSV.set(0);
      scheduleOnRN(setZoom, zoomSV.get());
    },
  }), [plannable, gridTop, pinchingSV, baseZoom, zoomSV, anchorMin, scrollSV, jumpSV]));
  const dragCtl = useMemo<DragCtl>(() => ({ scrollSV, autoSV, edgeTop: gridTop + 40, edgeBottom: winH - insets.bottom - 150, setDragging }), [scrollSV, autoSV, gridTop, winH, insets.bottom]);

  // Turned on its side, every view becomes the week (and returns to the chosen view upright).
  const dataView: TimelineView = landscape ? 'week' : view;
  const openDay = useCallback((d: Instant) => { selectDay(d); setView('day'); }, [selectDay, setView]);
  const openWeek = useCallback((d: Instant) => { selectDay(startOfDay(d, tz)); setView('week'); }, [selectDay, setView, tz]);
  const openTask = useCallback((id: string) => router.push({ pathname: '/task/[id]', params: { id } }), []);

  // Long-press a flexible block and drag it to propose a new time. Releasing opens the move sheet with
  // that time previewed; nothing changes until the user approves there.
  // Reads the input when the block is dropped, so the callback (and every Block that holds it) never changes.
  const dropTask = useCallback((taskId: string, startMs: Instant, endMs: Instant, deltaMin: number, kind: TaskDragKind = 'move') => {
    if (!taskId || deltaMin === 0) return;
    const start = proposedStartMs(startMs, endMs, kind, deltaMin);
    if (!slotAt(taskId, start, currentEngineInput())) {
      haptic.warn();
      useStore.getState().showToast('It does not fit there without touching a fixed event or leaving your workday.');
      return;
    }
    router.push({ pathname: '/task/[id]', params: { id: taskId, later: '1', at: String(start) } });
  }, []);

  // Quick create, as in Google Calendar: a tap on an empty spot puts a draft there with a peek sheet; nothing is
  // added until Save. Tapping elsewhere moves the draft (on this day or another), keeping its length and title.
  const [draft, setDraft] = useState<QuickDraft | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [draftError, setDraftError] = useState('');
  const placed = useRef(false); // a tap just placed or moved the draft (see the landscape focus below)
  const qc = useMemo<QuickCtl>(() => ({
    place: (d, minute, dayMin, snapMin) => { setDraft(prev => placeDraft(prev, d, minute, dayMin, snapMin)); setCollapsed(false); setDraftError(''); placed.current = true; },
    change: d => { setDraft(d); setDraftError(''); },
    dragStart: () => { Keyboard.dismiss(); setCollapsed(true); },
    open: () => setCollapsed(false),
  }), []);
  const drafting = draft != null;
  // In landscape the keyboard and the sheet leave a strip of the grid: hide the top bar so the day stays visible.
  const typing = landscape && drafting && !collapsed;
  if (typing !== barHidden) setBarHidden(typing);

  // Create-focus: follow the keyboard on the UI thread so the stack is keyboard, sheet flush on it, draft just above.
  // Zoom and scroll from before the draft are restored when it closes. A draft that is being dragged is left alone.
  const kb = useAnimatedKeyboard();
  const focusingSV = useSharedValue(0);
  const startMinSV = useSharedValue(0);
  const endMinSV = useSharedValue(0);
  const sheetHsv = useSharedValue(landscape ? SHEET_LANDSCAPE : SHEET_PORTRAIT_EXPANDED);
  const gridTopSV = useSharedValue(gridTop);
  const winHsv = useSharedValue(winH);
  const dayMinSV = useSharedValue(24 * 60);
  const savedZoomSV = useSharedValue(1);
  const savedScrollSV = useSharedValue(0);
  const savedRef = useRef<{ zoom: number; scroll: number } | null>(null);
  useEffect(() => {
    const d0 = startOfDay(selected, tz);
    dayMinSV.set((addDays(d0, 1, tz) - d0) / MINUTE);
  }, [selected, tz, dayMinSV]);
  useEffect(() => { gridTopSV.set(gridTop); }, [gridTop, gridTopSV]);
  useEffect(() => { winHsv.set(winH); }, [winH, winHsv]);
  useEffect(() => {
    sheetHsv.set(landscape ? SHEET_LANDSCAPE : SHEET_PORTRAIT_EXPANDED);
  }, [landscape, sheetHsv]);
  useEffect(() => {
    focusingSV.set(drafting && !collapsed && !confirmDiscard ? 1 : 0);
    if (draft) {
      startMinSV.set(draft.startMin);
      endMinSV.set(draft.endMin);
    }
  }, [draft, drafting, collapsed, confirmDiscard, focusingSV, startMinSV, endMinSV]);
  useEffect(() => {
    if (drafting && !savedRef.current) {
      savedRef.current = { zoom: zoomSV.get(), scroll: scrollSV.get() };
      savedZoomSV.set(savedRef.current.zoom);
      savedScrollSV.set(savedRef.current.scroll);
    }
    if (!drafting && savedRef.current) {
      const { zoom: z, scroll: y } = savedRef.current;
      savedRef.current = null;
      zoomSV.set(z);
      laidZoomSV.set(z);
      setZoom(z);
      jump(y);
    }
  }, [drafting, zoomSV, scrollSV, savedZoomSV, savedScrollSV, laidZoomSV, jump]);
  useAnimatedReaction(() => {
    if (!focusingSV.get() || pinchingSV.get()) return -1;
    return kb.height.get() + startMinSV.get() * 0.001 + endMinSV.get() * 0.000001 + sheetHsv.get() + gridTopSV.get();
  }, key => {
    if (key < 0) return;
    const cam = createFocusCamera({
      startMin: startMinSV.get(),
      endMin: endMinSV.get(),
      currentZoom: savedZoomSV.get(),
      perMinute: PER_MIN,
      gridTop: gridTopSV.get(),
      windowHeight: winHsv.get(),
      keyboardHeight: kb.height.get(),
      sheetHeight: sheetHsv.get(),
      dayMin: dayMinSV.get(),
      zoomMin: ZOOM_LO,
      zoomMax: ZOOM_HI,
      gap: FOCUS_GAP_PT,
    });
    zoomSV.set(cam.zoom);
    jumpSV.set({ y: Math.max(0, cam.scroll), n: jumpSV.get().n + 1 });
  });

  // FAB (and any other) create request: jump to a plannable day view and place a draft at the next free half hour.
  useEffect(() => subscribeQuickCreate(() => {
    if (!plannable) setView('day');
    const d0 = startOfDay(useStore.getState().selectedDay, tz);
    const nowAt = useStore.getState().now;
    const dayMin = (addDays(d0, 1, tz) - d0) / MINUTE;
    const today = startOfDay(nowAt, tz) === d0;
    const nowMin = today ? (nowAt - d0) / MINUTE : 0;
    qc.place(d0, fabTapMinute(nowMin, dayMin, today), dayMin);
    consumeQuickCreate();
  }), [plannable, setView, tz, qc]);
  // Month and Quarter have no hours to put a draft on.
  if (draft && !plannable) setDraft(null);
  useEffect(() => { onQuickCreate?.(drafting); }, [drafting, onQuickCreate]);
  const closeDraft = useCallback(() => { setDraft(null); setConfirmDiscard(false); setDraftError(''); Keyboard.dismiss(); }, []);
  const askClose = useCallback(() => {
    if (draft && needsDiscardConfirm(draft)) { Keyboard.dismiss(); setConfirmDiscard(true); } else closeDraft();
  }, [draft, closeDraft]);
  useEffect(() => {
    if (!drafting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (confirmDiscard) setConfirmDiscard(false); else askClose(); return true; });
    return () => sub.remove();
  }, [drafting, confirmDiscard, askClose]);
  const saveDraft = () => {
    if (!draft) return;
    const s = useStore.getState();
    const d = { title: draft.title, notes: '', start: draftStart(draft), end: draftEnd(draft), kind: 'other' as const };
    // As in the full editor: overlapping another event is fine, overlapping a task you approved a time for is not.
    const clash = draftConflicts(d, s.events, s.tasks).tasks[0];
    if (clash) { haptic.warn(); setDraftError(`That overlaps your plan for “${clash}”. Pick another time, or move that task first.`); return; }
    const e = eventFromDraft(d, `e${Date.now().toString(36)}`);
    haptic.success();
    s.addEvent(e);
    s.showToast(`Added “${e.title}”, ${clock24(e.start, tz)} to ${clock24(e.end, tz)}.`, () => useStore.getState().removeEvent(e.id));
    closeDraft();
  };
  const moreOptions = () => {
    if (!draft) return;
    router.push({ pathname: '/event', params: { at: String(draftStart(draft)), end: String(draftEnd(draft)), title: draft.title } });
    closeDraft();
  };
  const asTask = () => {
    if (!draft) return;
    router.push({ pathname: '/capture', params: { title: draft.title, at: String(draftStart(draft)) } });
    closeDraft();
  };

  // Swiping or the arrows page through the carousel. A change from elsewhere (Home, search, the view menu)
  // swaps the pages in place, so it slides the content in from the side it came from instead.
  const carousel = useRef<DateCarouselHandle>(null);
  const paged = useRef(false);
  const onCommit = useCallback((d: Instant) => { paged.current = true; selectDay(d); }, [selectDay]);
  const enter = useSharedValue(1);
  const slideDir = useSharedValue(0);
  const seen = useRef({ selected, view: dataView, landscape });
  useLayoutEffect(() => {
    const prev = seen.current;
    if (prev.selected === selected && prev.view === dataView && prev.landscape === landscape) return;
    seen.current = { selected, view: dataView, landscape };
    // Turning the phone is animated by the system (and the pager's veil); a slide of our own on top reads as a stutter.
    if (prev.landscape !== landscape) { paged.current = false; enter.set(1); return; }
    if (paged.current && prev.view === dataView) { paged.current = false; return; }
    paged.current = false;
    slideDir.set(prev.view !== dataView ? 0 : selected > prev.selected ? 1 : -1);
    enter.set(0);
    enter.set(withSpring(1, spring.settle));
  }, [selected, dataView, landscape, enter, slideDir]);
  const swap = useAnimatedStyle(() => ({
    opacity: Math.min(1, 0.35 + 0.65 * enter.get()),
    transform: [{ translateX: slideDir.get() * 28 * (1 - enter.get()) }, { translateY: slideDir.get() === 0 ? 10 * (1 - enter.get()) : 0 }],
  }));
  const shift = useCallback((d: Instant, dir: -1 | 1) => shiftSelected(view, d, dir, tz), [view, tz]);
  const pageKey = useCallback((d: Instant) => { const t = viewTitle(view, d, tz); return `${view}:${t.big} ${t.small}`; }, [view, tz]);
  const bottom = insets.bottom + 120;
  const strip = useRef<StripHandle>(null);

  const toggleMenu = useCallback(() => setMenuOpen(o => !o), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const selectViewFromMenu = useCallback((v: TimelineView) => { setView(v); setMenuOpen(false); }, [setView]);
  const openPanel = useCallback(() => setPanelOpen(true), []);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const selectViewFromPanel = useCallback((v: TimelineView) => { setView(v); setPanelOpen(false); }, [setView]);
  const goPrev = useCallback(() => (multi ? strip : carousel).current?.go(-1), [multi]);
  const goNext = useCallback(() => (multi ? strip : carousel).current?.go(1), [multi]);
  const onYou = useCallback(() => { setPanelOpen(false); router.push('/you'); }, []);
  const onCalendars = useCallback(() => { setPanelOpen(false); router.push('/calendars'); }, []);
  const onSheetHeight = useCallback((h: number) => sheetHsv.set(h), [sheetHsv]);
  const onDraftTitle = useCallback((t: string) => setDraft(d => (d ? { ...d, title: t } : d)), []);

  const renderPage = useCallback((d: Instant) => (view === 'day'
    ? <DayTimeline day={d} currentDay={currentDay} trackW={winW - L.blockLeft - L.blockRight} zoom={zoom} pinchingSV={pinchingSV} top={headerSpace} bottom={bottom} scrollSV={scrollSV} jumpSV={jumpSV} jump={jump} subscribeFocus={subscribeFocus} liveZoomSV={zoomSV} laidZoomSV={laidZoomSV} ctl={dragCtl} pinch={pinch} onDrop={dropTask}
        draft={draft && draft.day === startOfDay(d, tz) ? draft : null} qc={qc} />
    : view === 'quarter'
      ? <QuarterPanel anchor={d} top={headerSpace} bottom={bottom} onOpenDay={openDay} onOpenWeek={openWeek} onOpenTask={openTask} />
      : <RangePanel view={view} anchor={d} top={headerSpace} bottom={bottom} onSelect={selectDay} onOpenDay={openDay} />),
  [view, zoom, pinchingSV, headerSpace, bottom, scrollSV, jumpSV, jump, subscribeFocus, zoomSV, laidZoomSV, currentDay, dragCtl, pinch, dropTask, selectDay, openDay, openWeek, openTask, draft, tz, qc, winW]);

  return (
    <View style={styles.screen}>
      <Animated.View style={[styles.fill, swap]}>
        {multi ? (
          <MultiDayGrid view={multiView} start={stripStart(multiView, selected, tz)} zoom={zoom} zoomSV={zoomSV} laidZoomSV={laidZoomSV} pinchingSV={pinchingSV} pinch={pinch}
            top={landscape ? landHeadTop : headerSpace} bottom={landscape ? 72 : bottom} inset={landscape ? sideInset : NO_INSET} inline={landscape}
            scrollSV={scrollSV} jumpSV={jumpSV} jump={jump} subscribeFocus={subscribeFocus} subscribeInView={subscribeInView} ctl={dragCtl} onDrop={dropTask} draft={draft} qc={qc} enabled={!dragging && !menuOpen}
            onCommit={onCommit} onPreview={onPreview} heading={headingDay} handle={strip} onOpenDay={openDay} />
        ) : (
          <DateCarousel ref={carousel} day={selected} pageKey={pageKey} width={winW} enabled={!dragging && !menuOpen}
            shift={shift} onCommit={onCommit} onPreview={onPreview} heading={headingDay} renderPage={renderPage} alongside={pinch} wake={subscribeInView} />
        )}
      </Animated.View>

      {/* The day fades out under the page pill and the FAB, as in Paper. */}
      <View pointerEvents="none" style={[styles.fade, landscape && styles.fadeLand]} />
      {landscape && <StatusBar hidden />}
      {!landscape && view === 'day' && <SimulatedEnergyNote bottom={home.layout.fabBottom + home.layout.fab + 8} />}
      <DayHeaderSection
        landscape={landscape} barHidden={barHidden} top={insets.top} sideInset={sideInset}
        dataView={dataView} view={view} multi={multi} multiView={multiView}
        shownDay={shownDay} selected={selected} tz={tz} headingDay={headingDay}
        menuOpen={menuOpen}
        onMenu={toggleMenu} onPrev={goPrev} onNext={goNext} onSidePanel={openPanel}
      />
      {!landscape && view === 'day' && !drafting && !menuOpen && <AddAtBest top={headerSpace} day={selected} tz={tz} onPlace={qc.place} />}
      {menuOpen && <DayViewMenu top={landscape ? 52 : insets.top + HEADER_HEIGHT - 12} value={landscape ? dataView : view} shownDay={shownDay} tz={tz} onClose={closeMenu} onSelect={selectViewFromMenu} />}
      {draft && plannable && (
        <QuickCreateOverlay draft={draft} tz={tz} collapsed={collapsed} error={draftError} bottomInset={insets.bottom} row={landscape ? sideInset : undefined}
          onTitle={onDraftTitle} onSave={saveDraft} onClose={askClose} onMore={moreOptions} onTask={asTask}
          onCollapse={qc.dragStart} onPeek={qc.open} onSheetHeight={onSheetHeight} />
      )}
      {confirmDiscard && <DiscardDialog onKeep={() => setConfirmDiscard(false)} onDiscard={closeDraft} />}
      {panelUsed && (
        <DaySidePanel
          open={panelOpen} selected={selected} tz={tz} view={view}
          onClose={closePanel} onSelectDay={selectDay} onSelectView={selectViewFromPanel}
          onYou={onYou} onCalendars={onCalendars}
        />
      )}
    </View>
  );
});

const SimulatedEnergyNote = memo(function SimulatedEnergyNote({ bottom }: { bottom: number }) {
  const showEnergy = useStore(s => s.showEnergy);
  const hasRecovery = useHasRecovery();
  if (!showEnergy || hasRecovery) return null;
  return (
    // The curve is modelled until there is a health baseline to read it from.
    <View pointerEvents="none" style={[styles.energyNote, { bottom }]} accessible accessibilityLabel="Energy is simulated. It becomes real after your baseline.">
      <Text style={styles.energyNoteTitle}>ENERGY · SIMULATED</Text>
      <Text style={styles.energyNoteSub}>Real after your baseline</Text>
    </View>
  );
});

const DayViewMenu = memo(function DayViewMenu({ top, value, shownDay, tz, onClose, onSelect }: {
  top: number; value: TimelineView; shownDay: Instant; tz: string; onClose(): void; onSelect(v: TimelineView): void;
}) {
  const selWall = toWall(shownDay, tz);
  const hints = useMemo(() => {
    const hint = (v: TimelineView) => { const t = viewTitle(v, shownDay, tz); return `${t.big} ${t.small}`; };
    return { day: `${WEEKDAY_SHORT[selWall.weekday]} ${selWall.day}`, three: hint('three'), week: hint('week'), month: hint('month'), quarter: hint('quarter') } satisfies Record<TimelineView, string>;
  }, [shownDay, tz, selWall.weekday, selWall.day]);
  return <ViewMenu top={top} value={value} hints={hints} onClose={onClose} onSelect={onSelect} />;
});

function QuickCreateOverlay({ draft, tz, collapsed, error, bottomInset, row, onTitle, onSave, onClose, onMore, onTask, onCollapse, onPeek, onSheetHeight }: {
  draft: QuickDraft; tz: string; collapsed: boolean; error: string; bottomInset: number; row?: { left: number; right: number };
  onTitle(t: string): void; onSave(): void; onClose(): void; onMore(): void; onTask(): void; onCollapse(): void; onPeek(): void; onSheetHeight(h: number): void;
}) {
  const now = useStore(s => s.now);
  return (
    <QuickCreateSheet draft={draft} when={draftWhen(draft, now, tz)} collapsed={collapsed} error={error} bottomInset={bottomInset} row={row}
      onTitle={onTitle} onSave={onSave} onClose={onClose} onMore={onMore} onTask={onTask}
      onCollapse={onCollapse} onPeek={onPeek} onSheetHeight={onSheetHeight} />
  );
}

type DayHeaderProps = {
  landscape: boolean; barHidden: boolean; top: number; sideInset: { left: number; right: number };
  dataView: TimelineView; view: TimelineView; multi: boolean; multiView: 'three' | 'week';
  shownDay: Instant; selected: Instant; tz: string; headingDay: SharedValue<Instant>;
  menuOpen: boolean;
  onMenu(): void; onPrev(): void; onNext(): void; onSidePanel(): void;
};

function useHeaderTitles(multi: boolean, multiView: 'three' | 'week', view: TimelineView, dataView: TimelineView, titleDay: Instant, tz: string): HeaderTitle[] {
  return useMemo(() => {
    const reach = multi ? stripSpec(multiView).reach : 1;
    const days = multi
      ? Array.from({ length: reach * 2 + 1 }, (_, i) => addDays(titleDay, i - reach, tz))
      : [shiftSelected(view, titleDay, -1, tz), titleDay, shiftSelected(view, titleDay, 1, tz)];
    const out: HeaderTitle[] = [];
    for (const d of days) {
      const t = viewTitle(dataView, d, tz);
      const key = `${t.big} ${t.small}`;
      const same = out.find(x => x.key === key);
      if (same) same.days.push(d); else out.push({ key, ...t, days: [d] });
    }
    return out;
  }, [multi, multiView, view, dataView, titleDay, tz]);
}

/**
 * Header chrome isolated from DayPage so open-time / range-load updates re-render only the summary chip,
 * and portrait views keep one TimelineHeader mounted across view switches (preserving title roll and chevron spring).
 */
const DayHeaderSection = memo(function DayHeaderSection(props: DayHeaderProps) {
  if (props.landscape) {
    return props.barHidden ? null : <LandscapeHeaderBar {...props} />;
  }
  return <PortraitHeader {...props} />;
});

const PortraitHeader = memo(function PortraitHeader({
  top, dataView, view, multi, multiView, shownDay, selected, tz, headingDay, menuOpen, onMenu, onPrev, onNext, onSidePanel,
}: DayHeaderProps) {
  const isToday = useStore(s => dataView === 'day' && startOfDay(s.now, tz) === startOfDay(shownDay, tz));
  const titleParts = viewTitle(dataView, shownDay, tz);
  const titleDay = multi ? stripStart(multiView, selected, tz) : selected;
  const titles = useHeaderTitles(multi, multiView, view, dataView, titleDay, tz);
  const selWall = toWall(shownDay, tz);
  const viewLabel = dataView === 'day' ? (isToday ? 'Today' : WEEKDAY_SHORT[selWall.weekday]!) : VIEW_OPTIONS.find(o => o.value === dataView)!.label;
  const summary = useMemo(() => <HeaderSummaryChip dataView={dataView} shownDay={shownDay} tz={tz} />, [dataView, shownDay, tz]);
  return (
    <TimelineHeader top={top} big={titleParts.big} small={titleParts.small} titles={titles} heading={headingDay} titleDay={titleDay} viewLabel={viewLabel}
      menuOpen={menuOpen} summary={summary} showEnergyToggle={view === 'day'}
      onMenu={onMenu} onPrev={onPrev} onNext={onNext} onSidePanel={onSidePanel} />
  );
});

const HeaderSummaryChip = memo(function HeaderSummaryChip({ dataView, shownDay, tz }: { dataView: TimelineView; shownDay: Instant; tz: string }) {
  if (dataView === 'day') return <DaySummaryChip shownDay={shownDay} />;
  if (dataView === 'quarter') return <QuarterSummaryChip shownDay={shownDay} />;
  return <MultiSummaryChip dataView={dataView} shownDay={shownDay} tz={tz} />;
});

const DaySummaryChip = memo(function DaySummaryChip({ shownDay }: { shownDay: Instant }) {
  const plan = useDayPlan(shownDay);
  return <SummaryChip text={`${formatDuration(Math.round(openMinutes(plan)))} open`} />;
});

const QuarterSummaryChip = memo(function QuarterSummaryChip({ shownDay }: { shownDay: Instant }) {
  const quarter = useQuarter(shownDay);
  return <SummaryChip text={quarter ? quarterSummary(quarter) : ''} />;
});

const MultiSummaryChip = memo(function MultiSummaryChip({ dataView, shownDay, tz }: { dataView: TimelineView; shownDay: Instant; tz: string }) {
  const { now, tasks, events, sessions } = useStore(useShallow(s => ({
    now: s.now, tasks: s.tasks, events: s.events, sessions: s.sessions,
  })));
  const budgetMin = useDayBudget();
  const rangeDays = useMemo(() => rangeOf(dataView, shownDay, tz), [dataView, shownDay, tz]);
  const plans = useRangePlans(rangeDays);
  const text = useMemo(() => {
    if (dataView !== 'month') return `${formatDuration(Math.round(plans.reduce((sum, p) => sum + openMinutes(p), 0)))} open`;
    const busy = rangeDays.reduce((n, d, i) => {
      const its = buildDayItems({ plan: plans[i] ?? null, tasks, events, sessions, now, d0: d, d1: addDays(d, 1, tz) });
      return n + (dayLoad(its, budgetMin).ratio >= BUSY_RATIO ? 1 : 0);
    }, 0);
    return `${busy} busy day${busy === 1 ? '' : 's'}`;
  }, [dataView, rangeDays, plans, tasks, events, sessions, now, tz, budgetMin]);
  return <SummaryChip text={text} />;
});

const LandscapeHeaderBar = memo(function LandscapeHeaderBar({
  sideInset, dataView, shownDay, tz, menuOpen, onMenu, onPrev, onNext, onSidePanel,
}: DayHeaderProps) {
  const { now, tasks, events, sessions } = useStore(useShallow(s => ({
    now: s.now, tasks: s.tasks, events: s.events, sessions: s.sessions,
  })));
  const budgetMin = useDayBudget();
  const rangeDays = useMemo(() => rangeOf(dataView, shownDay, tz), [dataView, shownDay, tz]);
  const plans = useRangePlans(rangeDays);
  const perDay: DayData[] = useMemo(() => rangeDays.map((d, i) => {
    const its = buildDayItems({ plan: plans[i] ?? null, tasks, events, sessions, now, d0: d, d1: addDays(d, 1, tz) });
    return { day: d, items: its, ...dayLoad(its, budgetMin) };
  }), [rangeDays, plans, tasks, events, sessions, now, tz, budgetMin]);
  const titleParts = viewTitle(dataView, shownDay, tz);
  const viewLabel = VIEW_OPTIONS.find(o => o.value === dataView)!.label;
  const summary = `${formatDuration(Math.round(plans.reduce((sum, p) => sum + openMinutes(p), 0)))} open`;
  const worst = perDay.reduce<DayData | null>((a, b) => (a == null || b.ratio > a.ratio ? b : a), null);
  const overLabel = worst && worst.ratio > 1 ? `${WEEKDAY_SHORT[toWall(worst.day, tz).weekday]} is over capacity` : null;
  return (
    <LandscapeBar top={8} left={sideInset.left + 8} right={sideInset.right + 16} big={titleParts.big} small={titleParts.small}
      viewLabel={viewLabel} menuOpen={menuOpen} summary={summary} overLabel={overLabel}
      onMenu={onMenu} onPrev={onPrev} onNext={onNext} onSidePanel={onSidePanel} />
  );
});

/** Whether a day page is the one on screen, read when asked. Pages use it in effects and handlers, never while rendering. */
const isCurrentDay = (d: Instant) => useStore.getState().selectedDay === d;

/** Every day a multi-day view draws: the visible days, or the whole month grid. */
function rangeOf(view: TimelineView, anchor: Instant, tz: string): Instant[] {
  if (view === 'month') return monthGrid(anchor, tz).weeks.flat().map(c => c.day);
  return viewDays(view, anchor, tz);
}

/** One page of the month view, planned for its own range. */
const RangePanel = memo(function RangePanel({ view, anchor, top, bottom, onSelect, onOpenDay }: {
  view: TimelineView; anchor: Instant; top: number; bottom: number; onSelect(d: Instant): void; onOpenDay(d: Instant): void;
}) {
  const { now, tz, tasks, events, sessions, focusing } = useStore(useShallow(s => ({
    now: s.now, tz: s.settings.timeZone, tasks: s.tasks, events: s.events, sessions: s.sessions, focusing: s.activeFocus?.taskId,
  })));
  const budgetMin = useDayBudget();
  const days = useMemo(() => rangeOf(view, anchor, tz), [view, anchor, tz]);
  const plans = useRangePlans(days);
  const perDay: DayData[] = useMemo(() => days.map((d, i) => {
    const its = buildDayItems({ plan: plans[i] ?? null, tasks, events, sessions, now, d0: d, d1: addDays(d, 1, tz), focusing });
    return { day: d, items: its, ...dayLoad(its, budgetMin) };
  }), [days, plans, tasks, events, sessions, now, tz, budgetMin, focusing]);
  const byDay = useMemo(() => new Map(perDay.map(d => [d.day, d])), [perDay]);
  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      {view === 'month' && <MonthView selected={anchor} byDay={byDay} tz={tz} now={now} top={top} bottom={bottom} onSelect={onSelect} onOpenDay={onOpenDay} />}
    </ScrollView>
  );
});

/** The day names above a 3-day or week grid: weekday, date, load bar and one all-day line. */
const MULTI_HEAD = 78;
/** The one-line day names of the landscape week ("Mon 20" over a load line). */
const LAND_HEAD = 33;
const NO_INSET = { left: 0, right: 0 };
/** The hour labels beside a 3-day or week grid. */
const MULTI_RAIL = 40;

/** One day's blocks, as the Day view draws them. Shared by a column's head (for its load) and its body. */
function useColumnItems(d0: Instant): Item[] {
  return useDayItems(d0);
}

/**
 * The 3-day and week views, as Google Calendar draws them: day columns beside one hour rail, pinch to zoom the
 * hours. Drag sideways to move the days: the 3-day view lands on any day (a slow drag moves one, a flick up to
 * three), the week a week at a time. Tap an empty spot to put a draft event there, hold a task to move it,
 * tap a day's name to open it.
 */
const MultiDayGrid = memo(function MultiDayGrid({ view, start, zoom, zoomSV, laidZoomSV, pinchingSV, pinch, top, bottom, inset, inline, scrollSV, jumpSV, jump, subscribeFocus, subscribeInView, ctl, onDrop, draft, qc, enabled, onCommit, onPreview, heading, handle, onOpenDay }: {
  view: 'three' | 'week'; start: Instant; zoom: number; zoomSV: SharedValue<number>; laidZoomSV: SharedValue<number>; pinchingSV: SharedValue<number>; pinch: PinchGesture;
  /** Space kept clear at each side (the camera, the 3-button bar), and one-line day names: the landscape week. */
  inset: { left: number; right: number }; inline: boolean;
  top: number; bottom: number; scrollSV: SharedValue<number>; jumpSV: SharedValue<{ y: number; n: number }>; jump(y: number): void; subscribeFocus(fn: () => void): () => void;
  subscribeInView(fn: () => void): () => void;
  ctl: DragCtl; onDrop(taskId: string, start: Instant, end: Instant, deltaMin: number, kind?: TaskDragKind): void; draft: QuickDraft | null; qc: QuickCtl; enabled: boolean;
  onCommit(first: Instant): void; onPreview(first: Instant): void; heading: SharedValue<Instant>; handle: Ref<StripHandle>; onOpenDay(d: Instant): void;
}) {
  const tz = useStore(s => s.settings.timeZone);
  const { width } = useWindowDimensions();
  const spec = stripSpec(view);
  const colW = (width - inset.left - MULTI_RAIL - inset.right - 8) / spec.columns;
  const headH = inline ? LAND_HEAD : MULTI_HEAD;
  const shiftDays = useCallback((d: Instant, n: number) => addDays(d, n, tz), [tz]);
  const { gesture, pos, slots } = useColumnStrip({ start, ...spec, colW, enabled, alongside: pinch, shiftDays, onCommit, onPreview, handle, heading, wake: subscribeInView });
  const ppm = PER_MIN * zoom;
  const pinchHeight = useAnimatedStyle(() => ({ height: 24 * 60 * PER_MIN * zoomSV.get() }));
  const pinchScale = useAnimatedStyle(() => {
    const laid = Math.max(0.001, laidZoomSV.get());
    return { height: 24 * 60 * PER_MIN * laid, transform: [{ scaleY: pinchScaleY(zoomSV.get(), laid) }] };
  });
  const hours = useMemo(() => Array.from({ length: 24 }, (_, h) => h), []);

  const scroller = useAnimatedRef<Animated.ScrollView>();
  const scrollProps = useAnimatedProps(() => ({ scrollEnabled: pinchingSV.get() === 0 }));
  const onScroll = useAnimatedScrollHandler({ onScroll: e => { scrollSV.set(e.contentOffset.y); } });
  useAnimatedReaction(() => jumpSV.get(), (j, prev) => { if (prev && j.n !== prev.n) scrollTo(scroller, 0, j.y, false); });
  // Opening the view shows now when today is on screen, otherwise the morning.
  const slotsRef = useRef(slots);
  const ppmRef = useRef(ppm);
  useLayoutEffect(() => { slotsRef.current = slots; ppmRef.current = ppm; }, [slots, ppm]);
  const focusScroll = useCallback(() => {
    const st = useStore.getState();
    const curNow = st.now;
    const curTz = st.settings.timeZone;
    const today = startOfDay(curNow, curTz);
    const onScreen = slotsRef.current.some(c => c.onScreen && c.day === today);
    jump((onScreen ? wallMinute(curNow, today, curTz) : 8 * 60) * ppmRef.current - 160);
  }, [jump]);
  useEffect(() => {
    focusScroll();
    return subscribeFocus(focusScroll);
  }, [subscribeFocus, focusScroll]);

  const strip = { width: colW * spec.columns, left: inset.left + MULTI_RAIL };
  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.fill}>
        <Animated.ScrollView ref={scroller} animatedProps={scrollProps} showsVerticalScrollIndicator={false} scrollEventThrottle={16} onScroll={onScroll}
          contentContainerStyle={{ paddingTop: top + headH, paddingBottom: bottom }}>
          <Animated.View style={pinchHeight}>
            <Animated.View style={[pinchScale, styles.pinchInner]}>
              <PinchScale live={zoomSV} laid={laidZoomSV}>
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { left: inset.left, right: inset.right }]}>
                {hours.map(h => <MultiHour key={h} h={h} zoomSV={laidZoomSV} />)}
              </View>
              <View style={[styles.multiStrip, strip]}>
                {slots.map(c => (
                  <StripColumn key={c.day} slot={c.slot} pos={pos} colW={colW} onScreen={c.onScreen}>
                    <DayColumn day={c.day} trackW={Math.max(1, colW - 2)} ppm={ppm} zoomSV={zoomSV} laidZoomSV={laidZoomSV} ctl={ctl} pinch={pinch} onDrop={onDrop} draft={draft && draft.day === c.day ? draft : null} qc={qc} />
                  </StripColumn>
                ))}
              </View>
              </PinchScale>
            </Animated.View>
          </Animated.View>
        </Animated.ScrollView>
        <View style={[styles.multiHead, { top, height: headH }]}>
          <View style={[styles.multiStrip, strip]}>
            {slots.map(c => (
              <StripColumn key={c.day} slot={c.slot} pos={pos} colW={colW} onScreen={c.onScreen}>
                <ColumnHead day={c.day} narrow={spec.columns > 3} inline={inline} onOpenDay={onOpenDay} />
              </StripColumn>
            ))}
          </View>
        </View>
      </View>
    </GestureDetector>
  );
});

const MultiHour = memo(function MultiHour({ h, zoomSV }: { h: number; zoomSV: SharedValue<number> }) {
  const at = useSpan(zoomSV, h * 60, null);
  return (
    <Animated.View pointerEvents="none" style={[styles.hourRow, at]}>
      {h > 0 && <Text style={styles.multiHourText}>{String(h).padStart(2, '0')}</Text>}
      <View style={styles.multiHourLine} />
    </Animated.View>
  );
});

/** A day's name, date and load above its column. Tap it to open the day. */
const ColumnHead = memo(function ColumnHead({ day: d0, narrow, inline, onOpenDay }: { day: Instant; narrow: boolean; inline: boolean; onOpenDay(d: Instant): void }) {
  const tz = useStore(s => s.settings.timeZone);
  const { today, events, dayLabels } = useStore(useShallow(s => ({
    today: startOfDay(s.now, tz) === d0, events: s.events, dayLabels: s.dayLabels,
  })));
  const items = useColumnItems(d0);
  const { ratio } = dayLoad(items, useDayBudget());
  const d1 = addDays(d0, 1, tz);
  const busy = allDayOn(events, d0, d1);
  const allDay = [...busy, ...allDayOn(dayLabels, d0, d1)];
  const w = toWall(d0, tz);
  const name = `${WEEKDAY_SHORT[w.weekday]} ${w.day}`;
  const label = `${name}${today ? ', today' : ''}${ratio > 1 ? ', over capacity' : ''}${allDay.length ? `, ${allDay.map(e => e.title).join(', ')}` : ''}. Open this day.`;
  const over = ratio > 1;
  if (inline) {
    // Landscape: "Mon 20" on one line, today as a cyan pill, an over-capacity day in amber, the load as a line under it.
    return (
      <Press to={0.96} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 6, bottom: 6 }} onPress={() => { haptic.tick(); onOpenDay(d0); }} style={styles.colHeadInline}>
        <View style={[styles.colPill, today && styles.colPillToday]}>
          <Text style={[styles.colPillDay, over && styles.colOver, today && styles.colPillTodayText]}>{WEEKDAY_SHORT[w.weekday]}</Text>
          <Text style={[styles.colPillDate, today && styles.colPillTodayText]}>{w.day}</Text>
        </View>
        <View style={styles.colLoadInline}>
          <View style={[styles.colLoadFill, { height: 2, width: `${Math.min(1, ratio) * 100}%`, backgroundColor: over ? paper.color.accentYellow : paper.color.accentCobalt }]} />
        </View>
      </Press>
    );
  }
  return (
    <Press to={0.96} accessibilityRole="button" onPress={() => { haptic.tick(); onOpenDay(d0); }} style={styles.colHead}
      accessibilityLabel={label}>
      <Text style={[styles.colWeekday, today && styles.colToday]}>{narrow ? WEEKDAY_SHORT[w.weekday]!.slice(0, 2) : WEEKDAY_SHORT[w.weekday]}</Text>
      <View style={[styles.colDate, today && styles.colDateToday]}><Text style={[styles.colDateText, today && styles.colDateTextToday]}>{w.day}</Text></View>
      <View style={styles.colLoad}>
        <View style={[styles.colLoadFill, { width: `${Math.min(1, ratio) * 100}%`, backgroundColor: ratio > 1 ? paper.color.accentYellow : paper.color.accentCobalt }]} />
      </View>
      <Text numberOfLines={1} style={[styles.colAllDay, busy.length > 0 && styles.colAllDayBusy]}>{allDay[0]?.title ?? ' '}</Text>
    </Press>
  );
});

/** One day of the 3-day or week grid: its blocks by the wall clock, now, and the draft when it is on this day. */
const DayColumn = memo(function DayColumn({ day: d0, trackW, ppm, zoomSV, laidZoomSV, ctl, pinch, onDrop, draft, qc }: {
  day: Instant; trackW: number; ppm: number; zoomSV: SharedValue<number>; laidZoomSV: SharedValue<number>; ctl: DragCtl; pinch: PinchGesture; onDrop(taskId: string, start: Instant, end: Instant, deltaMin: number, kind?: TaskDragKind): void; draft: QuickDraft | null; qc: QuickCtl;
}) {
  const tz = useStore(s => s.settings.timeZone);
  const d1 = addDays(d0, 1, tz);
  const isToday = useStore(s => s.now >= d0 && s.now < d1);
  const items = useColumnItems(d0);
  const lanes = useMemo(() => layoutLanes(items, 26 / ppm), [items, ppm]);
  const dayMin = (d1 - d0) / MINUTE;
  const [live, setLive] = useState<DragLive | null>(null);
  const wm = useCallback((t: Instant) => wallMinute(t, d0, tz), [d0, tz]);
  const toY = useCallback((m: number) => wm(d0 + m * MINUTE), [wm, d0]);
  // A touch that scrolled the grid is not a tap, even if the press survives it.
  const pressedAt = useRef(0);
  const addAt = (y: number) => {
    if (Math.abs(ctl.scrollSV.get() - pressedAt.current) > 2) return;
    const slot = Math.floor(Math.max(0, Math.min(24 * 60 - 1, y / ppm)) / 30) * 30;
    const t = atMinuteOfDay(d0, slot, tz);
    if (t + 30 * MINUTE <= useStore.getState().now) { useStore.getState().showToast('That time has passed.'); haptic.warn(); return; }
    haptic.tap();
    qc.place(d0, (t - d0) / MINUTE, dayMin);
  };
  return (
    <View style={styles.fill}>
      {isToday && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.colTodayWash]} />}
      <View pointerEvents="none" style={styles.colSep} />
      <Press accessible={false} style={StyleSheet.absoluteFill} onPressIn={() => { pressedAt.current = ctl.scrollSV.get(); }} onPress={e => addAt(e.nativeEvent.locationY)} />
      <ColumnRainBands d0={d0} d1={d1} isToday={isToday} tz={tz} zoomSV={laidZoomSV} />
      <View pointerEvents="box-none" style={styles.colLanes}>
        {items.map(it => {
          const m = wm(it.start);
          const dur = Math.max(0, wm(it.end) - m);
          return <Block key={it.id} item={it} m={m} dur={dur} zoomSV={zoomSV} laidZoomSV={laidZoomSV} height={dur * ppm} ppm={ppm} trackW={trackW} dayMin={dayMin} lane={lanes.get(it.id)} ctl={ctl} pinch={pinch} onDrop={onDrop} onPreview={setLive} compact />;
        })}
      </View>
      {isToday && <TodayColumnNow d0={d0} tz={tz} zoomSV={laidZoomSV} />}
      {live && <DayDragPill day={d0} live={live} d0={d0} tz={tz} zoomSV={laidZoomSV} compact />}
      {draft && <DraftBlock draft={draft} dayMin={dayMin} zoomSV={zoomSV} laidZoomSV={laidZoomSV} ctl={ctl} tz={tz} onChange={qc.change} onDragStart={qc.dragStart} onOpen={qc.open} compact toY={toY} />}
    </View>
  );
});

const TodayColumnNow = memo(function TodayColumnNow({ d0, tz, zoomSV }: { d0: Instant; tz: string; zoomSV: SharedValue<number> }) {
  const now = useStore(s => s.now);
  return <ColumnNow m={wallMinute(now, d0, tz)} zoomSV={zoomSV} />;
});

const ColumnNow = memo(function ColumnNow({ m, zoomSV }: { m: number; zoomSV: SharedValue<number> }) {
  const at = useSpan(zoomSV, m, null, -1);
  return (
    <Animated.View pointerEvents="none" style={[styles.colNow, at]}>
      <View style={styles.colNowDot} />
    </Animated.View>
  );
});

/** One day of the Day view: the hour grid beside the energy curve. Neighbours follow the current page's scroll. */
const DayTimeline = memo(function DayTimeline({ day: selected, currentDay, trackW, zoom, pinchingSV, top: headerSpace, bottom, scrollSV, jumpSV, jump, subscribeFocus, liveZoomSV, laidZoomSV, ctl, pinch, onDrop, draft, qc }: {
  /** `currentDay` names the page on screen. It is read on the UI thread, so paging re-renders no page that stays. */
  day: Instant; currentDay: SharedValue<Instant>; trackW: number; zoom: number; pinchingSV: SharedValue<number>; top: number; bottom: number;
  scrollSV: SharedValue<number>; jumpSV: SharedValue<{ y: number; n: number }>; jump(y: number): void; subscribeFocus(fn: () => void): () => void;
  /** The zoom under the fingers, and the zoom React last laid out. The current page follows the first, its neighbours the second. */
  liveZoomSV: SharedValue<number>; laidZoomSV: SharedValue<number>;
  ctl: DragCtl; pinch: PinchGesture; onDrop(taskId: string, start: Instant, end: Instant, deltaMin: number, kind?: TaskDragKind): void; draft: QuickDraft | null; qc: QuickCtl;
}) {
  const zoomSV = useDerivedValue(() => (currentDay.get() === selected ? liveZoomSV.get() : laidZoomSV.get()));
  const tz = useStore(s => s.settings.timeZone);
  const d0 = startOfDay(selected, tz);
  const d1 = addDays(selected, 1, tz);
  // Boolean today flag + content-stable selectors keep DayTimeline from re-rendering on clock ticks or unaffected task changes.
  const isToday = useStore(s => s.now >= d0 && s.now < d1);
  const items: Item[] = useDayItems(selected);
  const buffers: PlanBlock[] = useDayBuffers(selected);
  // Busy ones (out of office) block the day; labels (birthdays, holidays) only say what the day is.
  const allDay = useStore(useShallow(s => allDayOn(s.events, d0, d1)));
  const labels = useStore(useShallow(s => allDayOn(s.dayLabels, d0, d1)));
  const ppm = PER_MIN * zoom; // the zoom React last laid out; positions follow the live zoom (useSpan)
  const dayMin = (d1 - d0) / MINUTE;
  const mOf = useCallback((t: Instant) => (t - d0) / MINUTE, [d0]);
  const yOf = useCallback((t: Instant) => mOf(t) * ppm, [mOf, ppm]);
  const pinchHeight = useAnimatedStyle(() => ({ height: dayMin * PER_MIN * zoomSV.get() }));
  const pinchScale = useAnimatedStyle(() => {
    const laid = Math.max(0.001, laidZoomSV.get());
    return { height: dayMin * PER_MIN * laid, transform: [{ scaleY: pinchScaleY(zoomSV.get(), laid) }] };
  });

  const lanes = useMemo(() => layoutLanes(items, 26 / ppm), [items, ppm]);
  const hours = useMemo(() => Array.from({ length: 24 }, (_, h) => atMinuteOfDay(d0, h * 60, tz)), [d0, tz]);

  // Scroll: the current page reports its offset; the others follow it, all on the UI thread.
  // Whether this page is current is read live on the UI thread: a worklet that captured a prop would keep a
  // page that started as a neighbour following the old offset forever, so it could not be scrolled.
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const scrollProps = useAnimatedProps(() => ({ scrollEnabled: pinchingSV.get() === 0 }));
  const onScroll = useAnimatedScrollHandler({ onScroll: e => { if (currentDay.get() === selected) scrollSV.set(e.contentOffset.y); } });
  useAnimatedReaction(() => scrollSV.get(), y => { if (currentDay.get() !== selected) scrollTo(scroller, 0, y, false); });
  // Only the current page takes a jump. Its neighbours follow its offset through the line above; sending them the
  // jump as well scrolled each of them twice on every frame of a pinch or an auto-scroll.
  useAnimatedReaction(() => jumpSV.get(), (j, prev) => { if (prev && j.n !== prev.n && currentDay.get() === selected) scrollTo(scroller, 0, j.y, false); });
  // Opening the Timeline focuses now (or waking), and so does a day picked from elsewhere, whose page is new.
  // Neighbours ignore focus notifications while waiting beside the current page, so swiping to them keeps the hour.
  const ppmRef = useRef(ppm);
  useLayoutEffect(() => { ppmRef.current = ppm; }, [ppm]);
  const focusScroll = useCallback(() => {
    const st = useStore.getState();
    const curNow = st.now;
    const curTz = st.settings.timeZone;
    const curD0 = startOfDay(selected, curTz);
    const today = startOfDay(curNow, curTz) === curD0;
    const target = today ? curNow : currentEnergyCurve(selected).wakeAt ?? atMinuteOfDay(curD0, 8 * 60, curTz);
    jump(((target - curD0) / MINUTE) * ppmRef.current - 160);
  }, [selected, jump]);
  useEffect(() => {
    if (isCurrentDay(selected)) focusScroll();
    return subscribeFocus(() => { if (isCurrentDay(selected)) focusScroll(); });
  }, [selected, subscribeFocus, focusScroll]);

  // Tap an empty spot to put a draft event there (see QuickCtl). A touch that scrolled the grid is not a tap, even if the press survives it.
  const pressedAt = useRef(0);
  const addAt = (y: number) => {
    if (Math.abs(scrollSV.get() - pressedAt.current) > 2) return;
    const minute = y / ppm;
    if (d0 + (Math.floor(minute / 30) * 30 + 30) * MINUTE <= useStore.getState().now) { useStore.getState().showToast('That time has passed.'); haptic.warn(); return; }
    haptic.tap();
    qc.place(d0, minute, dayMin);
  };
  const [live, setLive] = useState<DragLive | null>(null);

  return (
    <Animated.ScrollView ref={scroller} animatedProps={scrollProps} showsVerticalScrollIndicator={false} scrollEventThrottle={16} onScroll={onScroll}
      onContentSizeChange={() => { if (!isCurrentDay(selected)) scroller.current?.scrollTo({ y: scrollSV.get(), animated: false }); }}
      contentContainerStyle={{ paddingTop: headerSpace, paddingBottom: bottom }}>
      {allDay.length + labels.length > 0 && (
        <View style={styles.allDay} accessible
          accessibilityLabel={`All day: ${[...allDay, ...labels].map(e => e.title).join(', ')}.${allDay.length ? ' Nothing is planned on this day.' : ''}`}>
          <Text style={styles.allDayLane}>All day</Text>
          <Text style={styles.allDayTitle} numberOfLines={2}>
            {allDay.map(e => e.title).join(' · ')}
            {allDay.length > 0 && labels.length > 0 ? ' · ' : ''}
            <Text style={styles.allDayLabel}>{labels.map(e => e.title).join(' · ')}</Text>
          </Text>
        </View>
      )}
      <Animated.View style={pinchHeight}>
        <Animated.View style={[pinchScale, styles.pinchInner]}>
        <PinchScale live={zoomSV} laid={laidZoomSV}>
        <DayEnergyWaveSlot day={selected} d0={d0} d1={d1} ppm={ppm} maxW={(trackW + L.blockLeft - L.rail) * WAVE_SHARE} tz={tz} zoomSV={laidZoomSV} />
        <Press accessible={false} style={StyleSheet.absoluteFill} onPressIn={() => { pressedAt.current = scrollSV.get(); }} onPress={e => addAt(e.nativeEvent.locationY)} />
        {hours.map((t, i) => <HourRow key={t} t={t} m={mOf(t)} zoomSV={laidZoomSV} first={i === 0} />)}
        {zoom >= 1.7 && hours.map(t => <HalfHourRow key={`h${t}`} t={t + 30 * MINUTE} m={mOf(t) + 30} zoomSV={laidZoomSV} />)}
        <Rail dayMin={dayMin} zoomSV={laidZoomSV} />
        {isToday && <TodayRailPast d0={d0} zoomSV={laidZoomSV} />}
        <DayEnergyWakeSlot day={selected} tz={tz} mOf={mOf} zoomSV={laidZoomSV} />

          <DayRainBands d0={d0} d1={d1} isToday={isToday} items={items} ppm={ppm} tz={tz} mOf={mOf} yOf={yOf} zoomSV={laidZoomSV} />
          {buffers.map(b => <Buffer key={b.id} m={mOf(b.start)} dur={(b.end - b.start) / MINUTE} zoomSV={laidZoomSV} />)}
          {isToday && <TodayOpenWindow day={selected} mOf={mOf} zoomSV={laidZoomSV} />}
          <View pointerEvents="box-none" style={styles.lanes}>
            {items.map(it => <Block key={it.id} item={it} m={mOf(it.start)} dur={(it.end - it.start) / MINUTE} zoomSV={zoomSV} laidZoomSV={laidZoomSV} height={((it.end - it.start) / MINUTE) * ppm} ppm={ppm} trackW={trackW} dayMin={dayMin} lane={lanes.get(it.id)} ctl={ctl} pinch={pinch} onDrop={onDrop} onPreview={setLive} />)}
          </View>
          {live && <DayDragPill day={selected} live={live} d0={d0} tz={tz} zoomSV={laidZoomSV} />}
          <DayEnergyMarkersSlot day={selected} tz={tz} mOf={mOf} zoomSV={laidZoomSV} />
          {draft && <DraftBlock draft={draft} dayMin={dayMin} zoomSV={zoomSV} laidZoomSV={laidZoomSV} ctl={ctl} tz={tz} onChange={qc.change} onDragStart={qc.dragStart} onOpen={qc.open} />}
        {isToday && <TodayNowLine d0={d0} tz={tz} zoomSV={laidZoomSV} />}
        </PinchScale>
        </Animated.View>
      </Animated.View>
    </Animated.ScrollView>
  );
});

interface EnergyWaveProps { day: Instant; d0: Instant; d1: Instant; ppm: number; maxW: number; tz: string; zoomSV: SharedValue<number> }

const DayEnergyWaveSlot = memo(function DayEnergyWaveSlot(props: EnergyWaveProps) {
  return useStore(s => s.showEnergy) ? <DayEnergyWave {...props} /> : null;
});

/**
 * The day's energy, behind everything on the grid: time runs down, and energy reaches out from the rail. The slices are
 * laid out at the committed zoom and stretch with the grid during a pinch, as the hours do; the names keep their shape.
 */
const DayEnergyWave = memo(function DayEnergyWave({ day: selected, d0, d1, ppm, maxW, tz, zoomSV }: EnergyWaveProps) {
  const curve = useEnergyCurve(selected);
  const slices = useMemo(() => energySlices(curve, d0, d1, ppm, maxW), [curve, d0, d1, ppm, maxW]);
  const names = useMemo(() => { const reach = energyReach(curve, maxW); return energyNames(curve).map(n => ({ ...n, x: reach(n.t) })); }, [curve, maxW]);
  return (
    <Animated.View pointerEvents="none" entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={styles.wave}>
      {slices.map(s => <View key={s.key} style={{ position: 'absolute', left: 0, top: s.top, width: s.width, height: s.height, backgroundImage: s.image }} />)}
      {names.map(n => <EnergyNameAt key={n.name} m={(n.t - d0) / MINUTE} x={n.x} name={n.name} time={clock12(n.t, tz)} zoomSV={zoomSV} />)}
    </Animated.View>
  );
});

const EnergyNameAt = memo(function EnergyNameAt({ m, x, name, time, zoomSV }: { m: number; x: number; name: string; time: string; zoomSV: SharedValue<number> }) {
  const at = useSpan(zoomSV, m, null, -8);
  return (
    <Animated.View style={[styles.waveName, { left: x - 3 }, at]} accessible accessibilityLabel={`${name}, ${time}`}>
      <View style={styles.waveDot} />
      <Text style={styles.waveText}>{name}</Text>
    </Animated.View>
  );
});

/** Opens a draft on the free hour with the most energy. Nothing is added until the person saves it. */
const AddAtBest = memo(function AddAtBest({ top, day: selected, tz, onPlace }: { top: number; day: Instant; tz: string; onPlace: QuickCtl['place'] }) {
  const plan = useDayPlan(selected);
  const { points } = useEnergyCurve(selected);
  const best = useStore(s => bestFreeStart(plan, points, s.now, QUICK_DEFAULT_MIN));
  if (best == null) return null;
  const d0 = startOfDay(selected, tz);
  const time = clock24(best, tz);
  return (
    <Press accessibilityRole="button" accessibilityLabel={`Add at ${time}, your free hour with the most energy`} hitSlop={5} style={[styles.addAt, { top }]}
      onPress={() => { haptic.tap(); onPlace(d0, (best - d0) / MINUTE, (addDays(d0, 1, tz) - d0) / MINUTE, SLOT_STEP_MIN); }}>
      <Text style={styles.addAtText}>Add at {time}</Text>
    </Press>
  );
});

const DayEnergyWakeSlot = memo(function DayEnergyWakeSlot({ day, tz, mOf, zoomSV }: {
  day: Instant; tz: string; mOf(t: Instant): number; zoomSV: SharedValue<number>;
}) {
  const showEnergy = useStore(s => s.showEnergy);
  return showEnergy ? <DayEnergyWake day={day} tz={tz} mOf={mOf} zoomSV={zoomSV} /> : null;
});

const DayEnergyWake = memo(function DayEnergyWake({ day: selected, tz, mOf, zoomSV }: {
  day: Instant; tz: string; mOf(t: Instant): number; zoomSV: SharedValue<number>;
}) {
  const wake = useEnergyCurve(selected).wakeAt;
  const onPress = useCallback(() => {
    if (wake == null) return;
    useStore.getState().showToast(`Woke at ${clock12(wake, tz)}. Sleep inertia fades by ${clock12(wake + 110 * MINUTE, tz)}.`);
  }, [wake, tz]);
  if (wake == null) return null;
  return (
    <Sun m={mOf(wake)} zoomSV={zoomSV} label={`Woke at ${clock12(wake, tz)}`} onPress={onPress}>
      <Unstretched style={styles.sunIcon}><SunGlyph size={14} color={paper.color.bg} /></Unstretched>
    </Sun>
  );
});

const DayEnergyMarkersSlot = memo(function DayEnergyMarkersSlot({ day, tz, mOf, zoomSV }: {
  day: Instant; tz: string; mOf(t: Instant): number; zoomSV: SharedValue<number>;
}) {
  const showEnergy = useStore(s => s.showEnergy);
  return showEnergy ? <DayEnergyMarkers day={day} tz={tz} mOf={mOf} zoomSV={zoomSV} /> : null;
});

const DayEnergyMarkers = memo(function DayEnergyMarkers({ day: selected, tz, mOf, zoomSV }: {
  day: Instant; tz: string; mOf(t: Instant): number; zoomSV: SharedValue<number>;
}) {
  const curve = useEnergyCurve(selected);
  // What the curve names needs no dot in the gutter as well.
  const dots = useMemo(() => { const named = energyNames(curve).map(n => n.t); return curve.markers.filter(m => !named.includes(m.t)); }, [curve]);
  return (
    <Animated.View pointerEvents="box-none" entering={FadeIn.duration(180).delay(80)} exiting={FadeOut.duration(100)} style={StyleSheet.absoluteFill}>
      {dots.map(m => <MarkerDot key={`${m.kind}${m.t}`} marker={m} m={mOf(m.t)} zoomSV={zoomSV} tz={tz} />)}
    </Animated.View>
  );
});

/** Rain bands isolated from DayTimeline so forecast and clock updates never re-render the day grid. */
const DayRainBands = memo(function DayRainBands({ d0, d1, isToday, items, ppm, tz, mOf, yOf, zoomSV }: {
  d0: Instant; d1: Instant; isToday: boolean; items: Item[]; ppm: number; tz: string;
  mOf(t: Instant): number; yOf(t: Instant): number; zoomSV: SharedValue<number>;
}) {
  const forecast = useWeather(s => s.forecast);
  const rawWindows = useMemo(() => (forecast ? rainOnDay(rainWindows(forecast.hours), d0, d1, d0) : []), [forecast, d0, d1]);
  if (rawWindows.length === 0) return null;
  return <ActiveRainBands rawWindows={rawWindows} d0={d0} d1={d1} isToday={isToday} items={items} ppm={ppm} tz={tz} mOf={mOf} yOf={yOf} zoomSV={zoomSV} />;
});

const ActiveRainBands = memo(function ActiveRainBands({ rawWindows, d0, d1, isToday, items, ppm, tz, mOf, yOf, zoomSV }: {
  rawWindows: { start: Instant; end: Instant }[]; d0: Instant; d1: Instant; isToday: boolean; items: Item[]; ppm: number; tz: string;
  mOf(t: Instant): number; yOf(t: Instant): number; zoomSV: SharedValue<number>;
}) {
  const clipFrom = useStore(s => rainClipStart(rawWindows, d0, s.now, isToday));
  const bands = useMemo(() => rainOnDay(rawWindows, d0, d1, clipFrom).map(w => {
    const chipAt = freeSpot(items, w.start, w.end, 34 / ppm);
    return { ...w, chipAt, label: `Rain ${clock24(w.start, tz)} to ${clock24(w.end, tz)}` };
  }), [rawWindows, d0, d1, clipFrom, items, ppm, tz]);
  return (
    <>
      {bands.map(r => <RainBand key={r.start} m={mOf(r.start)} dur={(r.end - r.start) / MINUTE} zoomSV={zoomSV} label={r.label} chipTop={r.chipAt != null ? yOf(r.chipAt) - yOf(r.start) : null} />)}
    </>
  );
});

/** Rain bands isolated from DayColumn so forecast and clock updates never re-render the multi-day grid. */
const ColumnRainBands = memo(function ColumnRainBands({ d0, d1, isToday, tz, zoomSV }: {
  d0: Instant; d1: Instant; isToday: boolean; tz: string; zoomSV: SharedValue<number>;
}) {
  const forecast = useWeather(s => (s.forecast && hasRainOnDay(cachedRainWindows(s.forecast.hours), d0, d1) ? s.forecast : null));
  const rawWindows = useMemo(() => (forecast ? rainOnDay(cachedRainWindows(forecast.hours), d0, d1, d0) : []), [forecast, d0, d1]);
  if (rawWindows.length === 0) return null;
  return <ActiveColumnRainBands rawWindows={rawWindows} d0={d0} d1={d1} isToday={isToday} tz={tz} zoomSV={zoomSV} />;
});

const ActiveColumnRainBands = memo(function ActiveColumnRainBands({ rawWindows, d0, d1, isToday, tz, zoomSV }: {
  rawWindows: RainWindow[]; d0: Instant; d1: Instant; isToday: boolean; tz: string; zoomSV: SharedValue<number>;
}) {
  const clipFrom = useStore(s => rainClipStart(rawWindows, d0, s.now, isToday));
  const bands = useMemo(() => rainOnDay(rawWindows, d0, d1, clipFrom).map(w => ({
    ...w,
    ...columnRainSpan(w, d0, d1, tz),
    label: `Rain ${clock24(w.start, tz)} to ${clock24(w.end, tz)}`,
  })).filter(r => r.durMin > 0), [rawWindows, d0, d1, clipFrom, tz]);
  return (
    <>
      {bands.map(r => <RainBand key={r.end} m={r.startMin} dur={r.durMin} zoomSV={zoomSV} label={r.label} compact />)}
    </>
  );
});

const DayDragPill = memo(function DayDragPill({ day: selected, live, d0, tz, zoomSV, compact = false }: {
  day: Instant; live: DragLive; d0: Instant; tz: string; zoomSV: SharedValue<number>; compact?: boolean;
}) {
  const curve = useEnergyCurve(selected);
  return <DragPill live={live} d0={d0} tz={tz} points={curve.points} zoomSV={zoomSV} compact={compact} />;
});

/** Today's open-window suggestion, isolated so yesterday and tomorrow never subscribe to the ranking or clock. */
const TodayOpenWindow = memo(function TodayOpenWindow({ day, mOf, zoomSV }: {
  day: Instant; mOf(t: Instant): number; zoomSV: SharedValue<number>;
}) {
  const now = useStore(s => s.now);
  const plan = useDayPlan(day);
  const top = useTopRanked();
  const topId = top?.id;
  const onStart = useCallback((at: Point) => {
    if (!topId) return;
    haptic.firm();
    openFocus(topId, at);
  }, [topId]);
  const open = useMemo(() => {
    if (!top) return null;
    const b = (plan ?? []).find(x => x.type === 'open' && x.end > now && x.start <= now + 30 * MINUTE);
    if (!b) return null;
    const from = Math.max(b.start, now);
    const minutes = Math.round((b.end - from) / MINUTE);
    return minutes >= 40 ? { from, minutes } : null;
  }, [top, plan, now]);
  if (!open || !top) return null;
  return (
    <OpenWindow m={mOf(open.from)} dur={open.minutes} minutes={open.minutes} zoomSV={zoomSV}
      title={top.title} estimate={top.estimateMin} reason={top.reason} onStart={onStart} />
  );
});

const TodayNowLine = memo(function TodayNowLine({ d0, tz, zoomSV }: { d0: Instant; tz: string; zoomSV: SharedValue<number> }) {
  const now = useStore(s => s.now);
  return <NowLine m={(now - d0) / MINUTE} zoomSV={zoomSV} label={clock24(now, tz)} />;
});

const HalfHourRow = memo(function HalfHourRow({ t, m, zoomSV }: { t: Instant; m: number; zoomSV: SharedValue<number> }) {
  const tz = useStore(s => s.settings.timeZone);
  const w = toWall(t, tz);
  const at = useSpan(zoomSV, m, null);
  return (
    <Animated.View pointerEvents="none" style={[styles.hourRow, at]}>
      <Text style={[styles.hourText, styles.halfText]}>{String(w.hour).padStart(2, '0')}:30</Text>
      <View style={[styles.hourLine, styles.halfLine]} />
    </Animated.View>
  );
});

const HourRow = memo(function HourRow({ t, m, zoomSV, first }: { t: Instant; m: number; zoomSV: SharedValue<number>; first: boolean }) {
  const tz = useStore(s => s.settings.timeZone);
  const w = toWall(t, tz);
  const at = useSpan(zoomSV, m, null);
  return (
    <Animated.View pointerEvents="none" style={[styles.hourRow, at]}>
      {!first && <Text style={styles.hourText}>{String(w.hour).padStart(2, '0')}</Text>}
      <View style={styles.hourLine} />
    </Animated.View>
  );
});

type DragLive = { startMin: number; endMin: number; kind: TaskDragKind };

function DragPill({ live, d0, tz, points, zoomSV, compact = false }: {
  live: DragLive; d0: Instant; tz: string; points: { t: number; value: number }[]; zoomSV: SharedValue<number>; compact?: boolean;
}) {
  const edge = live.kind === 'end' ? live.endMin : live.startMin;
  const at = useSpan(zoomSV, edge, null, -14);
  const instant = d0 + edge * MINUTE;
  const pct = Math.round(energyAt(points, instant));
  const w = toWall(instant, tz);
  return (
    <Animated.View pointerEvents="none" style={[styles.dragPill, compact && styles.dragPillCompact, at]}>
      <FlowClock hours={w.hour} minutes={w.minute} style={styles.dragPillTime} />
      <FlowNumber value={pct} suffix="%" style={styles.dragPillEnergy} />
    </Animated.View>
  );
}

const AUTO_SCROLL_MAX = 14; // px per 16 ms at the very edge

/** What a dragged block needs from the scrolling grid: its offset, the auto-scroll speed, and where the edges are. */
interface DragCtl { scrollSV: SharedValue<number>; autoSV: SharedValue<number>; edgeTop: number; edgeBottom: number; setDragging(on: boolean): void }

/**
 * `pinch` is its own prop on purpose: worklets below read `ctl`, and Reanimated freezes what a worklet captures.
 * A gesture inside a frozen object can no longer be wired to others, and Gesture Handler throws.
 */
type BlockProps = {
  item: Item; m: number; dur: number; zoomSV: SharedValue<number>; laidZoomSV: SharedValue<number>; height: number; ppm: number;
  /** Width of the day lane track, before it is split across overlapping items. */
  trackW: number;
  /** Length of this calendar day in minutes; clamps a drag so it never crosses midnight. */
  dayMin: number;
  lane?: { lane: number; lanes: number }; ctl: DragCtl; pinch: PinchGesture; onDrop: (taskId: string, start: Instant, end: Instant, deltaMin: number, kind?: TaskDragKind) => void;
  /** Live time pill and energy % follow the snapped slot while a flexible task is held. */
  onPreview: (live: DragLive | null) => void;
  /** In a 3-day or week column: just the title, small, with tight padding. */
  compact?: boolean;
};

/**
 * Every plan change builds new item and lane objects, even for blocks that did not move. Comparing their fields
 * keeps those blocks (each with its own gestures and animated styles) from re-rendering.
 */
function sameBlock(a: BlockProps, b: BlockProps): boolean {
  if (a.m !== b.m || a.dur !== b.dur || a.height !== b.height || a.ppm !== b.ppm || a.trackW !== b.trackW || a.dayMin !== b.dayMin || a.zoomSV !== b.zoomSV || a.laidZoomSV !== b.laidZoomSV
    || a.ctl !== b.ctl || a.pinch !== b.pinch || a.onDrop !== b.onDrop || a.onPreview !== b.onPreview || a.compact !== b.compact) return false;
  if ((a.lane?.lane ?? 0) !== (b.lane?.lane ?? 0) || (a.lane?.lanes ?? 1) !== (b.lane?.lanes ?? 1)) return false;
  if (a.item === b.item) return true;
  const ka = Object.keys(a.item) as (keyof Item)[];
  return ka.length === Object.keys(b.item).length && ka.every(k => a.item[k] === b.item[k]);
}

function renderBlockContent(item: Item, tz: string, narrow: boolean, short: boolean, compact: boolean, h: number) {
  const done = item.look === 'focus';
  const flexible = !!item.taskId && !item.fixed;
  const times = `${clock24(item.start, tz)} – ${clock24(item.end, tz)}`;
  const glyph = done ? <CheckDiscGlyph /> : item.fromCalendar ? <LockGlyph /> : item.look === 'meal' ? <ForkGlyph /> : item.look === 'training' ? <FigureGlyph /> : null;
  // Paper "Timeline / Today": one line for short blocks and flexible work, title over times for the rest.
  return narrow ? (
    <Text numberOfLines={h > 44 ? 3 : 1} style={compact ? styles.titleXs : styles.titleSm}>{item.title}</Text>
  ) : short ? (
    <>
      <Text numberOfLines={1} style={[styles.titleSm, styles.grow]}>{item.title}</Text>
      <Text style={styles.sub}>{item.missed ? item.note : clock24(item.start, tz)}</Text>
      {item.fromCalendar && <LockGlyph size={11} />}
    </>
  ) : flexible ? (
    <>
      <View style={styles.checkbox} />
      <Text numberOfLines={1} style={[styles.title, styles.grow]}>{item.title}</Text>
      <Text style={styles.sub}>{formatDuration(Math.round((item.end - item.start) / MINUTE))}</Text>
      <GripGlyph />
    </>
  ) : (
    <>
      <View style={styles.grow}>
        <Text numberOfLines={1} style={[styles.title, done && styles.struck]}>{item.title}</Text>
        <Text numberOfLines={1} style={styles.sub}>{item.note ? `${times} · ${item.note}` : times}</Text>
      </View>
      {glyph}
    </>
  );
}

function blockLabel(item: Item, tz: string): string {
  return `${item.title}, ${clock12(item.start, tz)} to ${clock12(item.end, tz)}, ${formatDuration(Math.round((item.end - item.start) / MINUTE))}${item.missed ? ', not done' : item.fixed ? ', fixed' : ', flexible'}`;
}

function makeTaskPanOpts(
  kind: TaskDragKind,
  taskId: string,
  pinch: PinchGesture,
  ctl: DragCtl,
  startScroll: SharedValue<number>,
  active: SharedValue<number>,
  lift: SharedValue<number>,
  trans: SharedValue<number>,
  mode: SharedValue<number>,
  zoomSV: SharedValue<number>,
  mSV: SharedValue<number>,
  durSV: SharedValue<number>,
  dayMinSV: SharedValue<number>,
  startSV: SharedValue<Instant>,
  endSV: SharedValue<Instant>,
  onDrop: (taskId: string, start: Instant, end: Instant, deltaMin: number, kind?: TaskDragKind) => void,
  clearPreview: () => void,
) {
  return {
    enabled: true,
    ...(kind === 'move'
      ? { activateAfterLongPress: 350 }
      : { activeOffsetY: [-6, 6] as [number, number], failOffsetX: [-24, 24] as [number, number] }),
    maxPointers: 1, // a second finger is a pinch, not a drag
    simultaneousWith: pinch, // two fingers on a task zoom the day
    onActivate: () => {
      'worklet';
      mode.set(kind === 'start' ? 1 : kind === 'end' ? 2 : 0);
      startScroll.set(ctl.scrollSV.get());
      trans.set(0);
      active.set(1);
      lift.set(withSpring(1, spring.snappy));
      scheduleOnRN(haptic.firm);
      scheduleOnRN(ctl.setDragging, true);
    },
    onUpdate: (e: { translationY: number; absoluteY: number }) => {
      'worklet';
      trans.set(e.translationY);
      const y = e.absoluteY;
      ctl.autoSV.set(y < ctl.edgeTop ? -AUTO_SCROLL_MAX * Math.min(1, (ctl.edgeTop - y) / 80)
        : y > ctl.edgeBottom ? AUTO_SCROLL_MAX * Math.min(1, (y - ctl.edgeBottom) / 80) : 0);
    },
    onDeactivate: () => {
      'worklet';
      const k = PER_MIN * zoomSV.get();
      const raw = (trans.get() + ctl.scrollSV.get() - startScroll.get()) / k;
      const curM = mSV.get();
      const b = liveBounds(curM, durSV.get(), dayMinSV.get(), kind, raw);
      ctl.autoSV.set(0);
      scheduleOnRN(ctl.setDragging, false);
      scheduleOnRN(clearPreview);
      // Hand the snapped start offset to the spring so the block eases back to its own slot.
      active.set(0);
      startScroll.set(ctl.scrollSV.get());
      trans.set((b.startMin - curM) * k);
      trans.set(withSpring(0, spring.settle));
      lift.set(withSpring(0, spring.settle));
      scheduleOnRN(onDrop, taskId, startSV.get(), endSV.get(), b.delta, kind);
    },
  };
}

const Block = memo(function Block(props: BlockProps) {
  const movable = !!props.item.taskId && !props.item.fixed && !props.item.past;
  if (movable) return <MovableTaskBlock {...props} />;
  return <StaticBlock {...props} />;
}, sameBlock);

/** Calendar events, meals, workouts, and fixed or past tasks: zero drag shared values and zero native gestures. */
const StaticBlock = memo(function StaticBlock({ item, m, dur, laidZoomSV, height, trackW, lane, compact = false }: BlockProps) {
  const { lane: col, lanes: cols } = lane ?? { lane: 0, lanes: 1 };
  const narrow = cols > 1 || compact;
  const short = height < L.shortBlock;
  const h = Math.max(22, height - 2);
  const inset = compact ? 1 : narrow ? 4 : 0;
  const blockW = Math.max(1, trackW / cols - inset);
  const span = useAnimatedStyle(() => {
    const laid = PER_MIN * laidZoomSV.get();
    const liveH = Math.max(22, dur * laid - 2);
    return { top: m * laid + 1, height: liveH, borderRadius: blockRadius(blockW, liveH), zIndex: 0, overflow: 'hidden' as const };
  });
  const radiusAt = useAnimatedStyle(() => {
    const laid = PER_MIN * laidZoomSV.get();
    return { borderRadius: blockRadius(blockW, Math.max(22, dur * laid - 2)) };
  });
  const unscale = useUnscale();
  const textAt = useAnimatedStyle(() => {
    const laid = PER_MIN * laidZoomSV.get();
    const liveH = Math.max(22, dur * laid - 2);
    const tall = liveH > 80;
    return { paddingTop: tall ? 12 : 0, alignItems: tall ? 'flex-start' as const : 'center' as const, transform: pinchTextTransform(unscale?.get() ?? 1, liveH, tall) };
  });
  const tz = useStore(s => s.settings.timeZone);
  const label = blockLabel(item, tz);
  const done = item.look === 'focus';
  const content = renderBlockContent(item, tz, narrow, short, compact, h);
  const body = (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.blockEdge, radiusAt]} />
      <Animated.View pointerEvents="none" style={[styles.blockText, (short || narrow) && styles.blockTextShort, narrow && styles.blockNarrow, compact && styles.blockCompact, textAt]}>{content}</Animated.View>
    </>
  );
  // The fill is the block's own background, so it follows the live height of a pinch without redrawing anything.
  const style = [styles.block, { left: 0, right: inset, top: 0, bottom: 0, backgroundImage: FILL[item.look] }, done && styles.done];
  const frame = [styles.frame, { left: `${(col / cols) * 100}%` as const, width: `${100 / cols}%` as const }, span];
  if (item.taskId) {
    const taskId = item.taskId;
    return (
      <Animated.View style={frame}>
        <Press to={0.97} accessibilityRole="button" accessibilityLabel={`${label}. Open task.`}
          onPress={() => { haptic.tap(); router.push(`/task/${taskId}`); }} style={style}>
          {body}
        </Press>
      </Animated.View>
    );
  }
  if (item.eventId) {
    const eventId = item.eventId;
    return (
      <Animated.View style={frame}>
        <Press to={0.97} accessibilityRole="button" accessibilityLabel={`${label}. ${item.editable ? 'Edit event.' : 'From your calendar. Show details.'}`} style={style}
          onPress={() => {
            haptic.tap();
            if (item.editable) router.push({ pathname: '/event', params: { id: eventId } });
            else router.push({ pathname: '/calendar-event', params: { id: eventId } });
          }}>
          {body}
        </Press>
      </Animated.View>
    );
  }
  return <Animated.View style={frame}><View style={style} accessibilityLabel={label}>{body}</View></Animated.View>;
}, sameBlock);

/** Resize handles for a movable task block; kept in a memo child with SharedValue bounds so shifts never recreate gestures. */
const ResizeHandles = memo(function ResizeHandles({
  taskId, pinch, ctl, startScroll, active, lift, trans, mode, zoomSV, mSV, durSV, dayMinSV, startSV, endSV, onDrop, clearPreview,
}: {
  taskId: string; pinch: PinchGesture; ctl: DragCtl;
  startScroll: SharedValue<number>; active: SharedValue<number>; lift: SharedValue<number>; trans: SharedValue<number>; mode: SharedValue<number>;
  zoomSV: SharedValue<number>; mSV: SharedValue<number>; durSV: SharedValue<number>; dayMinSV: SharedValue<number>;
  startSV: SharedValue<Instant>; endSV: SharedValue<Instant>;
  onDrop: (taskId: string, start: Instant, end: Instant, deltaMin: number, kind?: TaskDragKind) => void; clearPreview: () => void;
}) {
  const startPan = usePanGesture(useMemo(
    () => makeTaskPanOpts('start', taskId, pinch, ctl, startScroll, active, lift, trans, mode, zoomSV, mSV, durSV, dayMinSV, startSV, endSV, onDrop, clearPreview),
    [taskId, pinch, ctl, startScroll, active, lift, trans, mode, zoomSV, mSV, durSV, dayMinSV, startSV, endSV, onDrop, clearPreview],
  ));
  const endPan = usePanGesture(useMemo(
    () => makeTaskPanOpts('end', taskId, pinch, ctl, startScroll, active, lift, trans, mode, zoomSV, mSV, durSV, dayMinSV, startSV, endSV, onDrop, clearPreview),
    [taskId, pinch, ctl, startScroll, active, lift, trans, mode, zoomSV, mSV, durSV, dayMinSV, startSV, endSV, onDrop, clearPreview],
  ));
  return (
    <>
      <GestureDetector gesture={startPan}>
        <View style={styles.handleStart} accessibilityLabel="Resize start" accessibilityRole="adjustable">
          <View style={styles.handleBar} />
        </View>
      </GestureDetector>
      <GestureDetector gesture={endPan}>
        <View style={styles.handleEnd} accessibilityLabel="Resize end" accessibilityRole="adjustable">
          <View style={styles.handleBar} />
        </View>
      </GestureDetector>
    </>
  );
});

/** Flexible upcoming task block: keeps mutable bounds in SharedValues so time shifts never rebuild native gestures. */
const MovableTaskBlock = memo(function MovableTaskBlock({ item, m, dur, zoomSV, laidZoomSV, height, trackW, dayMin, lane, ctl, pinch, onDrop, onPreview, compact = false }: BlockProps) {
  const taskId = item.taskId ?? '';
  const trans = useSharedValue(0); // finger travel since the pick-up
  const startScroll = useSharedValue(0);
  const active = useSharedValue(0);
  const lift = useSharedValue(0);
  const mode = useSharedValue(0); // 0 move, 1 start, 2 end
  const mSV = useSharedValue(m);
  const durSV = useSharedValue(dur);
  const dayMinSV = useSharedValue(dayMin);
  const startSV = useSharedValue(item.start);
  const endSV = useSharedValue(item.end);
  useLayoutEffect(() => {
    mSV.set(m);
    durSV.set(dur);
    dayMinSV.set(dayMin);
    startSV.set(item.start);
    endSV.set(item.end);
  }, [m, dur, dayMin, item.start, item.end, mSV, durSV, dayMinSV, startSV, endSV]);
  const clearPreview = useCallback(() => onPreview(null), [onPreview]);
  const movePan = usePanGesture(useMemo(
    () => makeTaskPanOpts('move', taskId, pinch, ctl, startScroll, active, lift, trans, mode, zoomSV, mSV, durSV, dayMinSV, startSV, endSV, onDrop, clearPreview),
    [taskId, pinch, ctl, startScroll, active, lift, trans, mode, zoomSV, mSV, durSV, dayMinSV, startSV, endSV, onDrop, clearPreview],
  ));
  // Snapped bounds while held, including scroll so the block stays under the finger as the grid auto-scrolls.
  useAnimatedReaction(() => {
    if (!active.get()) return null;
    const k = PER_MIN * zoomSV.get();
    const raw = (trans.get() + ctl.scrollSV.get() - startScroll.get()) / k;
    const b = liveBounds(mSV.get(), durSV.get(), dayMinSV.get(), kindFromMode(mode.get()), raw);
    return `${b.startMin}:${b.endMin}:${mode.get()}`;
  }, (now, prev) => {
    if (now == null) return;
    const [s, e, md] = now.split(':');
    scheduleOnRN(onPreview, { startMin: Number(s), endMin: Number(e), kind: kindFromMode(Number(md)) });
    if (prev != null && now !== prev) scheduleOnRN(haptic.tick);
  });
  const { lane: col, lanes: cols } = lane ?? { lane: 0, lanes: 1 };
  const narrow = cols > 1 || compact;
  const short = height < L.shortBlock;
  const h = Math.max(22, height - 2);
  const inset = compact ? 1 : narrow ? 4 : 0;
  const blockW = Math.max(1, trackW / cols - inset);
  // Live top, height and radius on the UI thread: a pinch and a drag both follow without a React render.
  const span = useAnimatedStyle(() => {
    const laid = PER_MIN * laidZoomSV.get();
    const live = PER_MIN * zoomSV.get();
    const lifted = lift.get() > 0;
    const curM = mSV.get();
    const curDur = durSV.get();
    if (active.get()) {
      const raw = (trans.get() + ctl.scrollSV.get() - startScroll.get()) / live;
      const b = liveBounds(curM, curDur, dayMinSV.get(), kindFromMode(mode.get()), raw);
      const liveH = Math.max(22, (b.endMin - b.startMin) * laid - 2);
      return {
        top: b.startMin * laid + 1,
        height: liveH,
        borderRadius: blockRadius(blockW, liveH),
        transform: [{ scale: 1 + 0.03 * lift.get() }],
        opacity: 1 - 0.15 * lift.get(),
        zIndex: 5,
        overflow: 'hidden' as const,
      };
    }
    const liveH = Math.max(22, curDur * laid - 2);
    return {
      top: curM * laid + 1,
      height: liveH,
      borderRadius: blockRadius(blockW, liveH),
      transform: [{ translateY: trans.get() * laid / live }, { scale: 1 + 0.03 * lift.get() }],
      opacity: 1 - 0.15 * lift.get(),
      zIndex: lifted ? 5 : 0,
      overflow: 'hidden' as const,
    };
  });
  const radiusAt = useAnimatedStyle(() => {
    const laid = PER_MIN * laidZoomSV.get();
    const live = PER_MIN * zoomSV.get();
    const curDur = durSV.get();
    if (active.get()) {
      const raw = (trans.get() + ctl.scrollSV.get() - startScroll.get()) / live;
      const b = liveBounds(mSV.get(), curDur, dayMinSV.get(), kindFromMode(mode.get()), raw);
      return { borderRadius: blockRadius(blockW, Math.max(22, (b.endMin - b.startMin) * laid - 2)) };
    }
    return { borderRadius: blockRadius(blockW, Math.max(22, curDur * laid - 2)) };
  });
  const unscale = useUnscale();
  // Content sits centred in ordinary blocks and near the top of long ones, from the laid-out height (the wrapper scales a pinch).
  const textAt = useAnimatedStyle(() => {
    const laid = PER_MIN * laidZoomSV.get();
    const live = PER_MIN * zoomSV.get();
    const curDur = durSV.get();
    let liveH = Math.max(22, curDur * laid - 2);
    if (active.get()) {
      const raw = (trans.get() + ctl.scrollSV.get() - startScroll.get()) / live;
      const b = liveBounds(mSV.get(), curDur, dayMinSV.get(), kindFromMode(mode.get()), raw);
      liveH = Math.max(22, (b.endMin - b.startMin) * laid - 2);
    }
    const tall = liveH > 80;
    return { paddingTop: tall ? 12 : 0, alignItems: tall ? 'flex-start' as const : 'center' as const, transform: pinchTextTransform(unscale?.get() ?? 1, liveH, tall) };
  });
  const tz = useStore(s => s.settings.timeZone);
  const label = blockLabel(item, tz);
  const done = item.look === 'focus';
  const content = renderBlockContent(item, tz, narrow, short, compact, h);
  const body = (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.blockEdge, radiusAt]} />
      <Animated.View pointerEvents="none" style={[styles.blockText, (short || narrow) && styles.blockTextShort, narrow && styles.blockNarrow, compact && styles.blockCompact, textAt]}>{content}</Animated.View>
    </>
  );
  // The fill is the block's own background, so it follows the live height of a pinch without redrawing anything.
  const style = [styles.block, { left: 0, right: inset, top: 0, bottom: 0, backgroundImage: FILL[item.look] }, done && styles.done];
  const frame = [styles.frame, { left: `${(col / cols) * 100}%` as const, width: `${100 / cols}%` as const }, span];
  return (
    <GestureDetector gesture={movePan}>
      <Animated.View style={frame}>
        <Press to={0.97} accessibilityRole="button" accessibilityLabel={`${label}. Open task. Press and hold, then drag to propose a new time. Drag the edges to propose a new start or end.`}
          onPress={() => { haptic.tap(); router.push(`/task/${taskId}`); }}
          style={style}>
          {body}
        </Press>
        <ResizeHandles
          taskId={taskId} pinch={pinch} ctl={ctl} startScroll={startScroll} active={active} lift={lift} trans={trans} mode={mode}
          zoomSV={zoomSV} mSV={mSV} durSV={durSV} dayMinSV={dayMinSV} startSV={startSV} endSV={endSV} onDrop={onDrop} clearPreview={clearPreview}
        />
      </Animated.View>
    </GestureDetector>
  );
}, sameBlock);

const Buffer = memo(function Buffer({ m, dur, zoomSV }: { m: number; dur: number; zoomSV: SharedValue<number> }) {
  const span = useSpan(zoomSV, m, dur, 0, 26);
  return (
    <Animated.View pointerEvents="none" style={[styles.buffer, span]}>
      <Svg width="100%" height={Math.ceil(dur * PER_MIN * ZOOM_MAX) + 4} style={styles.fill0}>
        <Defs>
          <Pattern id="stripes" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <Line x1={0} y1={0} x2={0} y2={8} stroke={paper.color.bufferStripe} strokeWidth={3} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height={Math.ceil(dur * PER_MIN * ZOOM_MAX) + 4} fill="url(#stripes)" />
      </Svg>
      <Unstretched style={styles.bufferLabel}>
        <StackGlyph />
        <Text style={styles.bufferText}>Buffer & rest zone</Text>
      </Unstretched>
    </Animated.View>
  );
});

/**
 * Expected rain: a soft band over the hours. In the Day view it also draws a line in the gutter and a label
 * where it fits between blocks; in narrow columns (`compact`) only the band renders and its accessibility label
 * carries the text. It never takes a touch.
 */
const RainBand = memo(function RainBand({ m, dur, zoomSV, label, chipTop = null, compact = false }: {
  m: number; dur: number; zoomSV: SharedValue<number>; label: string; chipTop?: number | null; compact?: boolean;
}) {
  const span = useSpan(zoomSV, m, dur);
  return (
    <Animated.View pointerEvents="none" style={[styles.rain, compact && styles.rainCompact, span]} accessible accessibilityLabel={`${label}. Take an umbrella.`}>
      {!compact && <View style={styles.rainLine} />}
      {!compact && chipTop != null && (
        <Unstretched style={[styles.rainChip, { top: chipTop }]}>
          <Icon n="umbrella" s={15} />
          <Text style={styles.rainChipText} numberOfLines={1}>{label} · take an umbrella</Text>
        </Unstretched>
      )}
    </Animated.View>
  );
});

/** A solid dot in the gutter, on the energy line. Tap for what it is; it never covers a block. */
const MarkerDot = memo(function MarkerDot({ marker, m, zoomSV, tz }: { marker: EnergyMarker; m: number; zoomSV: SharedValue<number>; tz: string }) {
  const c = day.chip[marker.kind];
  const at = useSpan(zoomSV, m, null, -11);
  const text = `${clock12(marker.t, tz)} ${marker.label}`;
  // Positioned by a wrapper so the press keeps its own scale response.
  return (
    <Animated.View style={[styles.markerAt, at]}>
      <Press accessibilityRole="button" accessibilityLabel={text} hitSlop={10} onPress={() => { haptic.tap(); useStore.getState().showToast(text); }}
        style={[styles.marker, { borderColor: c.border, backgroundColor: c.bg }]}>
        <MarkerGlyph kind={marker.kind} color={c.text} />
      </Press>
    </Animated.View>
  );
});

/** Now: a cyan line across the day from the rail, a dot on the rail and the time in a chip beside it (Paper: "Timeline / Today"). */
const NowLine = memo(function NowLine({ m, zoomSV, label }: { m: number; zoomSV: SharedValue<number>; label: string }) {
  const at = useSpan(zoomSV, m, null, -10);
  return (
    <Animated.View pointerEvents="none" style={[styles.now, at]} accessible accessibilityLabel={`Now, ${label}`}>
      <View style={styles.nowChip}><Text style={styles.nowText}>{label}</Text></View>
      <View style={styles.nowLine} />
      <View style={styles.nowDot} />
    </Animated.View>
  );
});

/** The static rail down the gutter's edge. */
const Rail = memo(function Rail({ dayMin, zoomSV }: { dayMin: number; zoomSV: SharedValue<number> }) {
  const all = useSpan(zoomSV, 0, dayMin);
  return <Animated.View pointerEvents="none" style={[styles.rail, { backgroundColor: day.color.rail }, all]} />;
});

/** The lit portion of today's rail up to now. */
const TodayRailPast = memo(function TodayRailPast({ d0, zoomSV }: { d0: Instant; zoomSV: SharedValue<number> }) {
  const nowMin = useStore(s => (s.now - d0) / MINUTE);
  const past = useSpan(zoomSV, 0, Math.max(0, nowMin));
  return <Animated.View pointerEvents="none" style={[styles.rail, { backgroundColor: day.color.railPast }, past]} />;
});

/** The wake-up glow in the gutter: from 70 min before waking to 15 min after. Tap for what it means. */
const Sun = memo(function Sun({ m, zoomSV, label, onPress, children }: { m: number; zoomSV: SharedValue<number>; label: string; onPress(): void; children: ReactNode }) {
  const span = useSpan(zoomSV, m - 70, 85);
  return (
    <Animated.View style={[styles.sunAt, span]}>
      <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.sun}>{children}</Press>
    </Animated.View>
  );
});

/** Open time with the top-ranked task in it, as a suggestion: nothing is placed until you start it (Paper: "Timeline / Today"). */
const OpenWindow = memo(function OpenWindow({ m, dur, minutes, zoomSV, title, estimate, reason, onStart }: {
  m: number; dur: number; minutes: number; zoomSV: SharedValue<number>; title: string; estimate: number; reason: string; onStart(at: Point): void;
}) {
  const span = useSpan(zoomSV, m, dur, 1, 61, -2);
  return (
    <Animated.View style={[styles.open, span]}>
      <Unstretched style={styles.grow}>
        <View style={styles.openText} accessible accessibilityLabel={`${minutes} minutes open. Suggested: ${title}, ${formatDuration(estimate)}. ${reason}`}>
          <Text style={styles.openEyebrow}>{minutes} MIN OPEN</Text>
          <Text numberOfLines={1} style={styles.title}>{title}</Text>
          <Text numberOfLines={1} style={styles.sub}>Suggested · {formatDuration(estimate)} · {reason}</Text>
        </View>
      </Unstretched>
      <Press to={0.94} accessibilityRole="button" accessibilityLabel={`Start ${title}`} hitSlop={5} onPress={e => onStart(tapPoint(e))} style={styles.openStart}>
        <Unstretched><Text style={styles.openStartText}>Start</Text></Unstretched>
      </Press>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  multiHead: { position: 'absolute', left: 0, right: 0, height: MULTI_HEAD, backgroundColor: paper.color.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: day.color.hourLine },
  multiStrip: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
  multiHourText: { position: 'absolute', left: 0, width: MULTI_RAIL - 8, textAlign: 'right', top: -8, color: day.color.hourLabel, fontSize: 11, lineHeight: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
  multiHourLine: { position: 'absolute', left: MULTI_RAIL, right: 8, top: 0, height: 1, backgroundColor: day.color.hourLine },
  colHead: { flex: 1, alignItems: 'center', paddingTop: 6, gap: 3, minHeight: 44 },
  colHeadInline: { flex: 1, alignItems: 'center', gap: 4, paddingTop: 1 },
  colPill: { height: 24, paddingHorizontal: 10, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 5 },
  colPillToday: { backgroundColor: paper.color.accentCobalt },
  colPillDay: { color: paper.color.textTertiary, fontSize: 13, lineHeight: 16, fontWeight: '700' },
  colPillDate: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  colPillTodayText: { color: paper.color.bg },
  colOver: { color: paper.color.accentYellow },
  colLoadInline: { width: 44, height: 2, borderRadius: 2, backgroundColor: paper.color.surfaceChip, overflow: 'hidden' },
  colWeekday: { color: paper.color.textTertiary, fontSize: 11, lineHeight: 13, fontWeight: '700' },
  colToday: { color: paper.color.accentCobalt },
  colDate: { width: 28, height: 28, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  colDateToday: { backgroundColor: paper.color.accentCobalt },
  colDateText: { color: paper.color.textPrimary, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  colDateTextToday: { color: paper.color.bg },
  colLoad: { alignSelf: 'stretch', marginHorizontal: 6, height: 3, borderRadius: 2, backgroundColor: paper.color.surfaceChip, overflow: 'hidden' },
  colLoadFill: { height: 3, borderRadius: 2 },
  colAllDay: { alignSelf: 'stretch', marginHorizontal: 2, color: paper.color.textSecondary, fontSize: 11, lineHeight: 14, textAlign: 'center' },
  colAllDayBusy: { color: paper.color.textPrimary, fontWeight: '700', backgroundColor: paper.color.surfaceChip, borderRadius: 4, overflow: 'hidden' },
  colTodayWash: { backgroundColor: paper.color.surfaceChip, opacity: 0.35 },
  colSep: { position: 'absolute', left: 0, top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: day.color.hourLine },
  colLanes: { position: 'absolute', left: 1, right: 1, top: 0, bottom: 0 },
  colNow: { position: 'absolute', left: 0, right: 0, top: 0, height: 2, backgroundColor: paper.color.accentCobalt, zIndex: 3 },
  colNowDot: { position: 'absolute', left: -4, top: -3.5, width: 9, height: 9, borderRadius: 999, backgroundColor: paper.color.accentCobalt },
  screen: { flex: 1, backgroundColor: paper.color.bg },
  allDay: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginHorizontal: 16, marginBottom: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: paper.color.surfaceChip },
  allDayLane: { color: paper.color.textTertiary, fontSize: 13, fontWeight: '700', width: 52 },
  allDayTitle: { flex: 1, color: paper.color.textSecondary, fontSize: 15, fontWeight: '700' },
  allDayLabel: { fontWeight: '400' },
  fill: { flex: 1 },
  pinchInner: { transformOrigin: 'top', overflow: 'visible' },
  halfText: { fontSize: 11, opacity: 0.6 },
  halfLine: { opacity: 0.4 },
  hourRow: { position: 'absolute', left: 0, right: 0, top: 0, height: 0 },
  wave: { position: 'absolute', left: L.rail, right: 0, top: 0, bottom: 0 },
  waveName: { position: 'absolute', top: 0, height: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  waveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: paper.color.textPrimary },
  waveText: { color: paper.color.textPrimary, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  addAt: { position: 'absolute', right: L.blockRight, height: 34, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', backgroundColor: paper.color.fabFill },
  addAtText: { color: paper.color.bg, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hourText: { position: 'absolute', left: L.hourLabelLeft, width: L.hourLabelWidth, textAlign: 'right', top: -8, color: day.color.hourLabel, fontSize: 13, lineHeight: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
  hourLine: { position: 'absolute', left: L.hourLineLeft, right: L.blockRight, top: 0, height: 1, backgroundColor: day.color.hourLine },
  rail: { position: 'absolute', left: L.rail, width: 2 },
  sunAt: { position: 'absolute', left: 0, width: SUN_W },
  sun: { flex: 1, overflow: 'hidden', borderRadius: SUN_W / 2, alignItems: 'center', justifyContent: 'flex-end', backgroundImage: SUN_GRADIENT },
  sunIcon: { marginBottom: 7 },
  lanes: { position: 'absolute', left: L.blockLeft, right: L.blockRight, top: 0, bottom: 0 },
  rain: { position: 'absolute', left: L.blockLeft - 8, right: L.blockRight - 4, borderRadius: 16, backgroundColor: paper.color.accentCobalt + '1F' },
  rainCompact: { left: 1, right: 1, borderRadius: 8 },
  rainLine: { position: 'absolute', left: -(L.blockLeft - 8) + 2, top: 0, bottom: 0, width: 3, borderRadius: 2, backgroundColor: paper.color.accentCobalt },
  rainChip: { position: 'absolute', left: 8, right: 8, height: 30, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, backgroundColor: paper.color.surfaceBadge },
  rainChipText: { color: paper.color.accentCobalt, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  frame: { position: 'absolute' },
  dragPill: {
    position: 'absolute', left: L.rail, zIndex: 8, height: 22, paddingHorizontal: 8, borderRadius: 999,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: paper.color.bg, borderWidth: 1, borderColor: paper.color.accentCobalt,
  },
  dragPillCompact: { left: 2, height: 18, paddingHorizontal: 5, gap: 3 },
  dragPillTime: { color: paper.color.textPrimary, fontSize: 11, lineHeight: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dragPillEnergy: { color: paper.color.accentCobalt, fontSize: 11, lineHeight: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  handleStart: { position: 'absolute', left: 0, right: 0, top: 0, height: 14, zIndex: 3, alignItems: 'center', justifyContent: 'flex-start' },
  handleEnd: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 14, zIndex: 3, alignItems: 'center', justifyContent: 'flex-end' },
  handleBar: { width: 28, height: 3, borderRadius: 2, backgroundColor: paper.color.textPrimary + '73', marginVertical: 3 },
  blockNarrow: { paddingLeft: 10, paddingRight: 6 },
  blockCompact: { paddingLeft: 4, paddingRight: 3 },
  titleXs: { color: paper.color.textPrimary, fontSize: 11, lineHeight: 13, fontWeight: '700' },

  markerAt: { position: 'absolute', left: 0, top: 0, width: 22, height: 22, zIndex: 2 },
  marker: { width: 22, height: 22, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  block: { position: 'absolute', left: L.blockLeft, right: L.blockRight, overflow: 'hidden' },
  blockEdge: { borderWidth: 1, borderColor: day.color.blockBorder },
  blockText: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, paddingHorizontal: 14, flexDirection: 'row', gap: 10 },
  blockTextShort: { paddingHorizontal: 12, gap: 8 },
  done: { opacity: 0.75 },
  grow: { flex: 1, gap: 2 },
  fill0: { position: 'absolute', left: 0, top: 0 },
  title: { color: paper.color.textPrimary, fontSize: 15, lineHeight: 18, fontWeight: '600' },
  titleSm: { color: paper.color.textPrimary, fontSize: 13, lineHeight: 16, fontWeight: '600' },
  sub: { color: day.color.blockSub, fontSize: 13, lineHeight: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through', textDecorationColor: day.color.blockSub },
  checkbox: { width: 20, height: 20, borderRadius: 999, borderWidth: 1.5, borderColor: day.color.checkbox },
  open: {
    position: 'absolute', left: L.blockLeft, right: L.blockRight, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 12,
    borderRadius: L.blockRadius, borderWidth: 1.5, borderStyle: 'dashed', borderColor: paper.color.accentCobalt, backgroundColor: day.color.openFill,
  },
  openText: { gap: 2 },
  openEyebrow: { color: paper.color.accentCobalt, fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.66 },
  openStart: { height: 34, minWidth: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: paper.color.fabFill, alignItems: 'center', justifyContent: 'center' },
  openStartText: { color: paper.color.bg, fontSize: 13, fontWeight: '700' },
  energyNote: { position: 'absolute', left: 20, gap: 2, width: 140 },
  energyNoteTitle: { color: paper.color.accentCobalt, fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.66 },
  energyNoteSub: { color: day.color.hourLabel, fontSize: 11, lineHeight: 14, fontWeight: '500' },
  fadeLand: { height: 56 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 184, backgroundImage: DAY_FADE },
  buffer: { position: 'absolute', left: L.blockLeft, right: L.blockRight, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 2, overflow: 'hidden' },
  bufferLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bufferText: { color: paper.color.textTertiary, fontSize: 13, fontWeight: '400' },
  chip: {
    position: 'absolute', left: 6, height: L.chipHeight, borderRadius: L.chipHeight / 2, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7, zIndex: 2,
  },
  chipTime: { color: paper.color.textPrimary, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chipLabel: { fontSize: 13, fontWeight: '700' },
  now: { position: 'absolute', left: 0, right: 0, top: 0, height: 20, zIndex: 3 },
  nowChip: { position: 'absolute', left: 8, top: 0, width: 42, height: 20, borderRadius: 999, backgroundColor: paper.color.accentCobalt, alignItems: 'center', justifyContent: 'center' },
  nowText: { color: paper.color.bg, fontSize: 13, lineHeight: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  nowLine: { position: 'absolute', left: L.rail, right: L.blockRight, top: 9, height: 2, backgroundColor: paper.color.accentCobalt },
  nowDot: { position: 'absolute', left: L.rail - 4.5, top: 4.5, width: 11, height: 11, borderRadius: 999, backgroundColor: paper.color.accentCobalt },
});

import { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, ReduceMotion, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { sleepCycles } from '@parabolic/scheduler';
import { formatHM, minuteOfDay, MINUTE, type Instant, type NightDetail, type SleepSegment, type SleepStage, type SleepStageMinutes } from '@parabolic/shared';
import { DIMMED, DIM_MS, RESTORE_MS } from '@/components/insights/parts/motion';
import { NIGHTS_SHOWN } from '@/state/insights-sleep';
import { nightX, type BarShape } from '@/components/insights/night-windows-chart';
import { flow, haptic } from '@/design/motion';
import { paper } from '@/design/paper-tokens';
import { latestOnly } from '@/state/chart-hold';
import { PHASE_LABEL, readoutAt } from '@/state/insights-night';
import { useStore } from '@/state/store';

/** Geometry from the "Depth · Night breakdown" frame. */
const LABEL = 46, CYCLE_H = 20, LANES_H = 122, AXIS_H = 30, HR_H = 66, LANE_H = 16;
const LANE_Y: Record<SleepStage, number> = { awake: 8, rem: 38, light: 68, deep: 98 };
const LANES: SleepStage[] = ['awake', 'rem', 'light', 'deep'];
const WIPE_MS = 700;
const HR_FOLLOWS_MS = 520;
const DOT_R = 6, DOT_MS = 80;
const HR_TOP = 22, HR_BOTTOM = 54;
const wipeTiming = { duration: WIPE_MS, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System };

const axisOf = (start: Instant, end: Instant, w: number) => (t: number) => LABEL + ((t - start) / Math.max(1, end - start)) * (w - LABEL);

/** The whole hour nearest the middle of the night, for the middle of the axis. */
function midHour(start: Instant, end: Instant, tz: string): Instant {
  const mid = (start + end) / 2;
  const past = minuteOfDay(mid, tz) % 60;
  return mid + (past < 30 ? -past : 60 - past) * MINUTE;
}

function Axis({ start, end, w, tz, top }: { start: Instant; end: Instant; w: number; tz: string; top: number }) {
  const x = axisOf(start, end, w);
  const mid = midHour(start, end, tz);
  return (
    <G>
      <SvgText x={LABEL} y={top} fontSize={13} fill={paper.color.textPrimary}>{formatHM(start, tz)}</SvgText>
      <SvgText x={x(mid)} y={top} textAnchor="middle" fontSize={13} fill={paper.color.textTertiary}>{formatHM(mid, tz)}</SvgText>
      <SvgText x={w} y={top} textAnchor="end" fontSize={13} fill={paper.color.textPrimary}>{formatHM(end, tz)}</SvgText>
    </G>
  );
}

const Lanes = memo(function Lanes({ detail, w, tz }: { detail: NightDetail; w: number; tz: string }) {
  const x = axisOf(detail.start, detail.end, w);
  const quarters = [0.25, 0.5, 0.75].map(q => LABEL + q * (w - LABEL));
  const joins = detail.segments.slice(1).flatMap((s, i) => {
    const prev = detail.segments[i] as SleepSegment;
    if (s.start !== prev.end) return [];
    const a = LANE_Y[prev.stage] + LANE_H / 2, b = LANE_Y[s.stage] + LANE_H / 2;
    return [`M${x(s.start).toFixed(1)} ${a}V${b}`];
  }).join('');
  return (
    <Svg width={w} height={LANES_H + AXIS_H}>
      {quarters.map(q => <Line key={q} x1={q} x2={q} y1={0} y2={LANES_H} stroke={paper.color.surfaceChip} />)}
      {LANES.map(l => <SvgText key={l} x={0} y={LANE_Y[l] + 12} fontSize={13} fill={paper.color.textSecondary}>{PHASE_LABEL[l]}</SvgText>)}
      <Path d={joins} fill="none" stroke={paper.color.dotInactive} />
      <Axis start={detail.start} end={detail.end} w={w} tz={tz} top={LANES_H + 18} />
    </Svg>
  );
});

/**
 * One phase on its way: it starts as its own slice of last night's bar in the 14 nights, white, and leaves for its lane
 * in its colour, a moment after the phase before it. With no bar to start from it is simply in its lane.
 */
const Phase = memo(function Phase({ k, x, w, y, color, from, open }: {
  k: number; x: number; w: number; y: number; color: string; from: { x: number; y: number; w: number; h: number } | null; open: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    if (!from) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }], backgroundColor: color };
    const p = Math.max(0, Math.min(1, open.get() * 1.45 - k * 0.021));
    const q = p * p * (3 - 2 * p), rest = 1 - q;
    return {
      opacity: 1,
      transform: [
        { translateX: (from.x - (x + w / 2)) * rest },
        { translateY: (from.y - (y + LANE_H / 2)) * rest - Math.sin(q * Math.PI) * 14 },
        { scaleX: 1 + (from.w / w - 1) * rest }, { scaleY: 1 + (from.h / LANE_H - 1) * rest },
      ],
      backgroundColor: interpolateColor(q, [0, 0.62], ['#FFFFFF', color]),
    };
  }, [k, x, w, y, color, from]);
  return <Animated.View pointerEvents="none" style={[styles.phase, { left: x, top: y, width: w, borderRadius: Math.min(4, w / 2) }, style]} />;
});

const Cycles = memo(function Cycles({ detail, w, held }: { detail: NightDetail; w: number; held: number | null }) {
  const x = axisOf(detail.start, detail.end, w);
  const cycles = sleepCycles(detail.segments);
  return (
    <Svg width={w} height={CYCLE_H}>
      {cycles.map((c, i) => {
        const on = held === i + 1;
        const from = x(c.start) + (i ? 1.5 : 0);
        const to = Math.max(from + 1, x(c.end) - 1.5);
        const wide = i === 0 && to - from >= 44;
        const label = wide ? 'Cycle 1' : String(i + 1);
        return (
          <G key={c.start}>
            <Line x1={from} x2={to} y1={16} y2={16} stroke={on ? paper.color.textPrimary : paper.color.textSecondary} strokeWidth={2} strokeLinecap="round" />
            {to - from >= 12 ? <SvgText x={from} y={11} fontSize={13} fontWeight={on ? '700' : '400'} fill={on ? paper.color.textPrimary : paper.color.textSecondary}>{label}</SvgText> : null}
          </G>
        );
      })}
    </Svg>
  );
});

/** The heart rate scale, shared by the line and the held dot so the dot sits exactly on the line. */
function hrScale(detail: NightDetail) {
  const bpms = detail.heartRate.map(p => p.bpm);
  const lo = Math.min(...bpms), hi = Math.max(...bpms);
  return (bpm: number) => HR_TOP + ((hi - bpm) / Math.max(1, hi - lo)) * (HR_BOTTOM - HR_TOP);
}

const Curve = memo(function Curve({ detail, low, w, tz }: { detail: NightDetail; low: { bpm: number; at: Instant } | null; w: number; tz: string }) {
  const x = axisOf(detail.start, detail.end, w);
  const bpms = detail.heartRate.map(p => p.bpm);
  const lo = Math.min(...bpms), hi = Math.max(...bpms);
  const y = hrScale(detail);
  let d = '';
  detail.heartRate.forEach((p, i) => {
    const prev = detail.heartRate[i - 1];
    // A missing window stays a gap in the line: never bridged, never drawn as a low value.
    d += `${prev && p.at - prev.at <= 5 * MINUTE ? 'L' : 'M'}${x(p.at).toFixed(1)} ${y(p.bpm).toFixed(1)}`;
  });
  const lowX = low ? Math.min(w - 30, Math.max(LABEL + 30, x(low.at))) : 0;
  return (
    <Svg width={w} height={HR_H}>
      <SvgText x={0} y={28} fontSize={13} fill={paper.color.textSecondary}>Heart</SvgText>
      <SvgText x={0} y={44} fontSize={13} fill={paper.color.textSecondary}>rate</SvgText>
      <Line x1={LABEL} x2={w} y1={60} y2={60} stroke={paper.color.surfaceChip} />
      <Path d={d} fill="none" stroke={paper.color.textPrimary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {low ? (
        <G>
          <Circle cx={x(low.at)} cy={y(Math.max(lo, Math.min(hi, low.bpm)))} r={6} fill={paper.color.bg} />
          <Circle cx={x(low.at)} cy={y(Math.max(lo, Math.min(hi, low.bpm)))} r={4} fill={paper.color.textPrimary} />
          <SvgText x={lowX} y={13} textAnchor="middle" fontSize={13} fontWeight="700" fill={paper.color.textPrimary}>{`${Math.round(low.bpm)} at ${formatHM(low.at, tz)}`}</SvgText>
        </G>
      ) : null}
    </Svg>
  );
});

const SLOT_PT = 2;

export interface NightHeld { t: Instant; stage: SleepStage; cycle: number; bpm: number | null }

/** Turns a slot along the chart into a reading, with a tick each time the phase changes. */
function holdReader(detail: NightDetail, slots: number, span: number, report: (h: NightHeld | null) => void) {
  let lastStage: SleepStage | null = null;
  return (slot: number) => {
    if (slot < 0) { lastStage = null; report(null); return; }
    const t = detail.start + Math.round((slot / slots) * span);
    const r = readoutAt(detail, t);
    if (r.stage !== lastStage) haptic.tick();
    lastStage = r.stage;
    report({ t, ...r });
  };
}

const markSeen = () => useStore.getState().setChartHoldSeen();

/** The night's phases in lanes with heart rate below, on one time axis. Hold and slide to read a moment. */
export function NightChart({ detail, tz, low, onHold, bar }: {
  detail: NightDetail; tz: string; low: { bpm: number; at: Instant } | null; onHold(h: NightHeld | null): void;
  /** Last night's bar in the chart this one takes the place of, which had the same top and width. */
  bar?: BarShape | null;
}) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  const hasHr = detail.heartRate.length > 0;
  const plotW = Math.max(1, w - LABEL);
  const [held, setHeld] = useState<NightHeld | null>(null);
  const span = detail.end - detail.start;

  // One step per couple of points, however long the night, so a slide updates the readout as often as the eye can use.
  const slots = Math.max(1, Math.round(plotW / SLOT_PT));
  const moved = useMemo(() => holdReader(detail, slots, span, h => { setHeld(h); onHold(h); }), [detail, onHold, slots, span]);
  const show = useMemo(() => latestOnly(moved, requestAnimationFrame), [moved]);

  const slot = useSharedValue(-1);
  const cursor = useSharedValue(LABEL);
  const on = useSharedValue(0);
  const gesture = usePanGesture({
    activateAfterLongPress: 120,
    onActivate: e => {
      'worklet';
      const x = Math.max(LABEL, Math.min(LABEL + plotW, e.x));
      cursor.set(x);
      on.set(1);
      const s = Math.min(slots, Math.round(((x - LABEL) / plotW) * slots));
      slot.set(s);
      scheduleOnRN(markSeen);
      scheduleOnRN(show, s);
    },
    onUpdate: e => {
      'worklet';
      const x = Math.max(LABEL, Math.min(LABEL + plotW, e.x));
      cursor.set(x);
      const s = Math.min(slots, Math.round(((x - LABEL) / plotW) * slots));
      if (s !== slot.get()) { slot.set(s); scheduleOnRN(show, s); }
    },
    onFinalize: () => {
      'worklet';
      if (slot.get() < 0) return;
      slot.set(-1);
      on.set(0);
      scheduleOnRN(show, -1);
    },
  });

  // The bar comes apart into its phases, then the lanes' names and lines fade in and heart rate is drawn below. Reduce
  // Motion shows it at once.
  const open = useSharedValue(0);
  const hrWipe = useSharedValue(0);
  useEffect(() => {
    if (w === 0) return;
    open.set(withSpring(1, flow.draw));
    hrWipe.set(withDelay(bar ? HR_FOLLOWS_MS : 0, withTiming(w, wipeTiming)));
  }, [w, bar, open, hrWipe]);
  const laneStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, open.get() * 3 - 2)) }));
  const hrWipeStyle = useAnimatedStyle(() => ({ width: hrWipe.get() }));
  const dimStyle = useAnimatedStyle(() => {
    const dim = on.get() === 1;
    return { opacity: withTiming(dim ? DIMMED : 1, { duration: dim ? DIM_MS : RESTORE_MS, reduceMotion: ReduceMotion.System }) };
  });
  const hrDimStyle = useAnimatedStyle(() => {
    const dim = on.get() === 1;
    return { opacity: withTiming(dim ? DIMMED : 1, { duration: dim ? DIM_MS : RESTORE_MS, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }) };
  });
  // The dot rides the line: across with the finger on the UI thread, up and down as the reading changes.
  const hrY = useMemo(() => hrScale(detail), [detail]);
  const dotY = useSharedValue(0);
  const heldBpm = held?.bpm ?? null;
  useEffect(() => {
    if (heldBpm == null) return;
    dotY.set(withTiming(hrY(heldBpm), { duration: DOT_MS, reduceMotion: ReduceMotion.System }));
  }, [heldBpm, hrY, dotY]);
  const dotStyle = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ translateX: cursor.get() - DOT_R }, { translateY: dotY.get() - DOT_R }] }));
  const guideStyle = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ translateX: cursor.get() - 1 }] }));

  const heldSeg = useMemo(() => (held ? detail.segments.find(s => held.t >= s.start && held.t < s.end) ?? null : null), [held, detail]);
  const x = axisOf(detail.start, detail.end, w);
  const total = CYCLE_H + LANES_H + AXIS_H + (hasHr ? HR_H : 0);

  return (
    <GestureDetector gesture={gesture}>
      <View onLayout={onLayout} style={{ height: total }}>
        {w > 0 && (
          <>
            <Animated.View style={laneStyle}><Cycles detail={detail} w={w} held={held?.cycle ?? null} /></Animated.View>
            <View>
              <Animated.View style={dimStyle}>
                <Animated.View style={laneStyle}><Lanes detail={detail} w={w} tz={tz} /></Animated.View>
                {detail.segments.map((seg, k) => {
                  const left = x(seg.start), width = Math.max(1.5, x(seg.end) - x(seg.start) - 0.6);
                  const part = (t: number) => (t - detail.start) / Math.max(1, detail.end - detail.start);
                  const from = bar ? { x: nightX(NIGHTS_SHOWN - 1, w), y: bar.top - CYCLE_H + ((part(seg.start) + part(seg.end)) / 2) * bar.height, w: bar.width, h: Math.max(1, (part(seg.end) - part(seg.start)) * bar.height + 0.5) } : null;
                  return <Phase key={seg.start} k={k} x={left} w={width} y={LANE_Y[seg.stage]} color={paper.phase[seg.stage]} from={from} open={open} />;
                })}
              </Animated.View>
              {heldSeg ? (
                <Svg width={w} height={LANES_H} style={StyleSheet.absoluteFill} pointerEvents="none">
                  <Rect x={x(heldSeg.start)} y={LANE_Y[heldSeg.stage]} width={Math.max(4, x(heldSeg.end) - x(heldSeg.start))} height={LANE_H} fill={paper.color.textPrimary} />
                </Svg>
              ) : null}
            </View>
            {hasHr ? <Animated.View style={hrDimStyle}><Animated.View style={[styles.clip, hrWipeStyle]}><Curve detail={detail} low={low} w={w} tz={tz} /></Animated.View></Animated.View> : null}
            {hasHr && heldBpm != null ? <Animated.View pointerEvents="none" style={[styles.dot, { top: CYCLE_H + LANES_H + AXIS_H }, dotStyle]} /> : null}
            <Animated.View pointerEvents="none" style={[styles.guide, { height: total - CYCLE_H }, guideStyle]} />
          </>
        )}
      </View>
    </GestureDetector>
  );
}

/** A night with no phases: only the session, on the same axis. */
export function SessionBar({ start, end, tz }: { start: Instant; end: Instant; tz: string }) {
  const [w, setW] = useState(0);
  return (
    <View onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} style={styles.session}>
      <View style={styles.sessionBar} />
      {w > 0 && (
        <Svg width={w} height={24}>
          <SvgText x={0} y={16} fontSize={13} fill={paper.color.textPrimary}>{formatHM(start, tz)}</SvgText>
          <SvgText x={w / 2} y={16} textAnchor="middle" fontSize={13} fill={paper.color.textTertiary}>{formatHM(midHour(start, end, tz), tz)}</SvgText>
          <SvgText x={w} y={16} textAnchor="end" fontSize={13} fill={paper.color.textPrimary}>{formatHM(end, tz)}</SvgText>
        </Svg>
      )}
    </View>
  );
}

/** The night's totals as one divided bar, for when its order could not be read. */
export function DividedBar({ totals }: { totals: SleepStageMinutes }) {
  const order: (keyof SleepStageMinutes)[] = ['deep', 'rem', 'light', 'awake'];
  return (
    <View style={styles.divided}>
      {order.filter(k => totals[k] > 0).map(k => <View key={k} style={{ flex: totals[k], backgroundColor: paper.phase[k], borderRadius: 3 }} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  phase: { position: 'absolute', height: LANE_H },
  clip: { overflow: 'hidden' },
  dot: { position: 'absolute', left: 0, width: DOT_R * 2, height: DOT_R * 2, borderRadius: DOT_R, borderWidth: 2, borderColor: paper.color.bg, backgroundColor: paper.color.textPrimary },
  guide: { position: 'absolute', top: CYCLE_H, left: 0, width: 2, backgroundColor: paper.color.textPrimary },
  session: { gap: paper.space.sm },
  sessionBar: { height: 22, borderRadius: 4, backgroundColor: paper.color.surfaceSolid },
  divided: { flexDirection: 'row', height: 8, gap: 2 },
});

/** How a phase's minutes sit on its row's scale, from zero up. */
export function PhaseRange({ value, band }: { value: number; band: { lo: number; hi: number } | null }) {
  const W = 108;
  const top = Math.max(value, band?.hi ?? 0) * 1.25 || 1;
  const px = (v: number) => (v / top) * W;
  return (
    <Svg width={W} height={20}>
      <Rect x={0} y={8} width={W} height={4} rx={2} fill={paper.color.surfaceChip} />
      {band ? <Rect x={px(band.lo)} y={4} width={Math.max(4, px(band.hi) - px(band.lo))} height={12} rx={3} fill={`${paper.color.accentCobalt}42`} /> : null}
      <Circle cx={Math.max(5, Math.min(W - 5, px(value)))} cy={10} r={5} fill={paper.color.textPrimary} />
    </Svg>
  );
}


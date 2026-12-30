/**
 * Quick create on the Day grid: tap an empty spot and a draft event appears there, which you can drag, resize,
 * name and save without leaving the day. Pure: positions are minutes from the grid's top (local midnight),
 * the same measure the grid draws with, so the draft lines up with every block on a 23- or 25-hour day too.
 */
import { MINUTE, MONTH_NAMES, dayDiff, formatHM, toWall, type Instant } from '@parabolic/shared';

/** A tap lands on the half hour above the finger, as in calendar apps. */
export const TAP_SNAP_MIN = 30;
/** Dragging moves and resizes in quarter hours. */
export const DRAG_SNAP_MIN = 15;
export const QUICK_DEFAULT_MIN = 60;

export interface QuickDraft {
  /** The grid's local midnight. */
  day: Instant;
  /** Minutes from `day`. */
  startMin: number;
  endMin: number;
  title: string;
  /** Moved or resized since it was placed. With a title, this is what makes closing ask first. */
  touched: boolean;
}

export type DraftEdge = 'move' | 'start' | 'end';

const snap = (min: number, step: number) => Math.round(min / step) * step;

/**
 * Places the draft at a tapped minute. A new one lasts an hour; tapping elsewhere while one is open moves it
 * there with its length and title, so a person can try a few spots before saving. `snapMin` is for a time that was not tapped.
 */
export function placeDraft(prev: QuickDraft | null, day: Instant, tapMin: number, dayMin: number, snapMin = TAP_SNAP_MIN): QuickDraft {
  const len = prev ? prev.endMin - prev.startMin : QUICK_DEFAULT_MIN;
  const startMin = Math.max(0, Math.min(dayMin - len, Math.floor(tapMin / snapMin) * snapMin));
  return { day, startMin, endMin: startMin + len, title: prev?.title ?? '', touched: prev?.touched ?? false };
}

/**
 * The draft after a drag of `deltaMin` on one of its parts, snapped to quarter hours and kept inside the day.
 * The body moves it whole; the handles move one end and never let it shrink below a quarter hour.
 */
export function adjustDraft(d: QuickDraft, edge: DraftEdge, deltaMin: number, dayMin: number): QuickDraft {
  const delta = snap(deltaMin, DRAG_SNAP_MIN);
  if (delta === 0) return d;
  const len = d.endMin - d.startMin;
  if (edge === 'move') {
    const startMin = Math.max(0, Math.min(dayMin - len, d.startMin + delta));
    return startMin === d.startMin ? d : { ...d, startMin, endMin: startMin + len, touched: true };
  }
  if (edge === 'start') {
    const startMin = Math.max(0, Math.min(d.endMin - DRAG_SNAP_MIN, d.startMin + delta));
    return startMin === d.startMin ? d : { ...d, startMin, touched: true };
  }
  const endMin = Math.min(dayMin, Math.max(d.startMin + DRAG_SNAP_MIN, d.endMin + delta));
  return endMin === d.endMin ? d : { ...d, endMin, touched: true };
}

export const draftStart = (d: QuickDraft): Instant => d.day + d.startMin * MINUTE;
export const draftEnd = (d: QuickDraft): Instant => d.day + d.endMin * MINUTE;

const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** "Today", "Tomorrow", "Yesterday" or "Monday, 9 Nov". */
export function dayWord(t: Instant, now: Instant, tz: string): string {
  const dd = dayDiff(now, t, tz);
  if (dd === 0) return 'Today';
  if (dd === 1) return 'Tomorrow';
  if (dd === -1) return 'Yesterday';
  const w = toWall(t, tz);
  return `${WEEKDAY_LONG[w.weekday]}, ${w.day} ${MONTH_NAMES[w.month - 1]!.slice(0, 3)}`;
}

/** The sheet's second line: "Tomorrow · 12:30–13:30". Wall-clock times, so they match the hour labels. */
export function draftWhen(d: QuickDraft, now: Instant, tz: string): string {
  return `${dayWord(draftStart(d), now, tz)} · ${formatHM(draftStart(d), tz)}–${formatHM(draftEnd(d), tz)}`;
}

/** Closing loses work only when there is some: a title typed, or a time picked by dragging. */
export const needsDiscardConfirm = (d: QuickDraft): boolean => d.title.trim() !== '' || d.touched;

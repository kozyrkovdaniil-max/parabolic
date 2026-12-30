/** The best free slot of a day: where "Add at" puts a new block. Pure: the plan and the energy curve in, an instant out. */
import { MINUTE, type Instant } from '@parabolic/shared';
import type { PlanBlock } from '@parabolic/scheduler';
import { energyAt } from '../components/day/energy-tint';

/** Slots start on quarter hours. */
export const SLOT_STEP_MIN = 15;
/** A later slot must beat an earlier one by this much capacity, so a flat stretch picks its start. */
const BETTER = 0.05;

/**
 * The start of the free `lenMin` with the most energy, from `now` on, or null when nothing that long is free. Free means
 * the plan's own open time, the same time the header counts, so it never touches an event, a planned task or a buffer.
 */
export function bestFreeStart(plan: PlanBlock[] | null, points: { t: Instant; value: number }[], now: Instant, lenMin: number): Instant | null {
  const step = SLOT_STEP_MIN * MINUTE;
  const len = lenMin * MINUTE;
  const free: { start: Instant; end: Instant }[] = [];
  for (const b of (plan ?? []).filter(x => x.type === 'open').sort((a, c) => a.start - c.start)) {
    const last = free[free.length - 1];
    if (last && b.start <= last.end) last.end = Math.max(last.end, b.end);
    else free.push({ start: b.start, end: b.end });
  }
  let best: Instant | null = null;
  let most = -Infinity;
  for (const f of free) {
    for (let s = Math.ceil(Math.max(f.start, now) / step) * step; s + len <= f.end; s += step) {
      let sum = 0;
      let n = 0;
      for (let t = s + step / 2; t < s + len; t += step) { sum += energyAt(points, t); n++; }
      if (sum / n > most + BETTER) { most = sum / n; best = s; }
    }
  }
  return best;
}

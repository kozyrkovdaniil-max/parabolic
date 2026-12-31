/**
 * The wide energy curve as slices, each one plain view: a gradient cut along the slice's piece of the line. An SVG as
 * tall as the day would hold a bitmap of its whole size (about 35 MB a page at 3.2x zoom); a gradient holds none.
 */
import { MINUTE, type Instant } from '@parabolic/shared';
import type { EnergyCurve } from '@parabolic/scheduler';
import { day } from '../../design/day-tokens';
import { energyAt, relativeEnergy } from './energy-tint';

/** The engine's own sample step: the curve is no finer than this. */
const STEP = 10 * MINUTE;
/** Samples join one slice while the straight line stays this close to all of them, in points. A night is one slice. */
const NEAR = 0.35;
/** Width of the curve asleep, and at the lowest point of the waking day, as shares of its widest. */
const FLOOR = 0.06;
const AWAKE = 0.42;
const HOUR = 60 * MINUTE;
const ease = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const LINE = 1.5;
/** The line's edges fade over this much, since a gradient's hard stop is not smoothed. */
const SOFT = 0.75;

export interface EnergySlice { key: Instant; top: number; height: number; width: number; image: string }
export interface EnergyName { t: Instant; name: string }

/**
 * How far out the curve reaches at an instant, 0 to `maxW`. Scaled to the settled waking day (inertia over to 13 h
 * awake), so its dips and peaks use the whole width; asleep it is at its narrowest.
 */
export function energyReach(curve: EnergyCurve, maxW: number): (t: Instant) => number {
  const wake = curve.wakeAt;
  const settled = curve.points.filter(p => wake == null || (p.t >= wake + 110 * MINUTE && p.t <= wake + 13 * 60 * MINUTE));
  const values = (settled.length ? settled : curve.points).map(p => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // Awake, even a dip is most of the way out; the base comes in after waking and leaves again towards the night.
  const base = (t: Instant) => (wake == null ? FLOOR : FLOOR + (AWAKE - FLOOR) * ease((t - wake) / (3 * HOUR)) * (1 - ease((t - wake - 12 * HOUR) / (4 * HOUR))));
  return t => { const b = base(t); return maxW * (b + (1 - b) * relativeEnergy(energyAt(curve.points, t), lo, hi, wake != null && t < wake)); };
}

/**
 * The gradient for a slice whose line runs from (x0, 0) to (x1, height): filled left of the line, clear right of it.
 * It runs square to the line, so the line is a single stop and keeps one thickness at any slope.
 */
export function sliceGradient(x0: number, x1: number, width: number, height: number): string {
  const len = Math.hypot(height, x1 - x0);
  const sin = height / len;
  const cos = (x1 - x0) / len;
  const run = width * sin + height * Math.abs(cos);
  const at = 0.5 + ((x0 - width / 2) * sin + (height / 2) * cos) / run;
  const stop = (pt: number) => `${((at + pt / run) * 100).toFixed(3)}%`;
  const { energyFill: fill, energyLine: line } = day.color;
  const deg = (Math.atan2(sin, cos) * 180) / Math.PI;
  return `linear-gradient(${deg.toFixed(3)}deg, ${fill} ${stop(-LINE / 2 - SOFT)}, ${line} ${stop(-LINE / 2)}, ${line} ${stop(LINE / 2)}, ${line.slice(0, 7)}00 ${stop(LINE / 2 + SOFT)})`;
}

/** The day from `from` to `to` (23, 24 or 25 hours) as slices, top to bottom. */
export function energySlices(curve: EnergyCurve, from: Instant, to: Instant, ppm: number, maxW: number): EnergySlice[] {
  if (!curve.points.length) return [];
  const reach = energyReach(curve, maxW);
  const at: { t: Instant; x: number }[] = [];
  for (let t = from; t < to; t += STEP) at.push({ t, x: reach(t) });
  at.push({ t: to, x: reach(to) });
  const straight = (i: number, j: number) => at.slice(i + 1, j).every((p, k) => Math.abs(at[i]!.x + ((at[j]!.x - at[i]!.x) * (k + 1)) / (j - i) - p.x) <= NEAR);
  const out: EnergySlice[] = [];
  for (let i = 0, j = 1; i < at.length - 1; i = j, j = i + 1) {
    while (j < at.length - 1 && straight(i, j + 1)) j++;
    const [a, b] = [at[i]!, at[j]!]; // i < j < at.length
    const width = Math.max(a.x, b.x) + 2 * LINE;
    const height = ((b.t - a.t) / MINUTE) * ppm;
    out.push({ key: a.t, top: ((a.t - from) / MINUTE) * ppm, height, width, image: sliceGradient(a.x, b.x, width, height) });
  }
  return out;
}

/** Names closer together than this would sit on top of each other when zoomed out. */
const APART = 45 * MINUTE;

/**
 * The turning points named on the curve: the peak, the first dip after it, and the first rise after that. They are the
 * engine's own, so a day without a dip names none. A morning rise or an evening fall is neither; it keeps its dot.
 */
export function energyNames({ peak, markers }: EnergyCurve): EnergyName[] {
  if (!peak) return [];
  const dip = markers.find(m => m.kind === 'dip' && m.t >= peak.t + APART);
  const rise = dip && markers.find(m => m.kind === 'rise' && m.t >= dip.t + APART);
  return [{ t: peak.t, name: 'Peak' }, ...(dip ? [{ t: dip.t, name: 'Dip' }] : []), ...(rise ? [{ t: rise.t, name: 'Second wind' }] : [])];
}

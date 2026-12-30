/** Scale a sample to 0…1 against the waking day's range. Asleep sits at the low (dark) end. */
export function relativeEnergy(value: number, lo: number, hi: number, asleep: boolean): number {
  if (asleep) return 0;
  const span = Math.max(hi - lo, 1);
  return Math.max(0, Math.min(1, (value - lo) / span));
}

/** Capacity 0…100 at instant t, linearly interpolated on the day's samples. */
export function energyAt(points: { t: number; value: number }[], t: number): number {
  if (!points.length) return 0;
  if (t <= points[0]!.t) return points[0]!.value;
  const last = points[points.length - 1]!;
  if (t >= last.t) return last.value;
  for (let i = 1; i < points.length; i++) {
    const b = points[i]!;
    if (t <= b.t) {
      const a = points[i - 1]!;
      const u = (t - a.t) / Math.max(1, b.t - a.t);
      return a.value + (b.value - a.value) * u;
    }
  }
  return last.value;
}

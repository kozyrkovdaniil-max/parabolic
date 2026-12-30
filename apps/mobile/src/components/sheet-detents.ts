/**
 * Open heights for each modal route, matching the previous formSheet
 * `sheetAllowedDetents`. A closed detent (`0`) is always added in front by `Sheet`.
 *
 * The native host resolves each detent to a height and throws if a later one
 * comes out shorter than the one before it (points mixed with `content` or a
 * percentage can invert when the content is short or the window is small).
 */
const ROUTES: { test: (path: string) => boolean; open: [`${number}%`, `${number}%`] }[] = [
  { test: p => p.startsWith('/task-done'), open: ['50%', '100%'] },
  { test: p => p.startsWith('/task-edit'), open: ['90%', '100%'] },
  { test: p => p.startsWith('/task'), open: ['70%', '100%'] },
  { test: p => p.startsWith('/deadline-conflict'), open: ['75%', '100%'] },
  { test: p => p.startsWith('/weather-city'), open: ['75%', '100%'] },
  { test: p => p.startsWith('/calendar-event'), open: ['75%', '100%'] },
  { test: p => p.startsWith('/capture'), open: ['75%', '100%'] },
  { test: p => p.startsWith('/check-in'), open: ['85%', '100%'] },
  { test: p => p.startsWith('/goal-new'), open: ['90%', '100%'] },
  { test: p => p.startsWith('/plan'), open: ['90%', '100%'] },
  { test: p => p.startsWith('/event'), open: ['90%', '100%'] },
];

/** A bare snap height, as accepted by Software Mansion's bottom sheet. */
export type SheetDetent = number | `${number}%` | 'content';

/** The two open snap points for a modal route, e.g. `['70%', '100%']`. */
export function sheetOpenDetents(path: string): [`${number}%`, `${number}%`] {
  return ROUTES.find(r => r.test(path))?.open ?? ['90%', '100%'];
}

/**
 * The height a detent would resolve to, in points, or `null` when it cannot be
 * known yet (`content` before the body is measured). Percentages use
 * `sheetHeight`; when that is not yet known they are compared as a fraction of
 * a tall placeholder so `[0, '70%', '100%']` stays in order on the first frame.
 */
export function resolveSheetDetent(detent: SheetDetent, ctx: { contentHeight?: number; sheetHeight: number }): number | null {
  if (detent === 'content') {
    const h = ctx.contentHeight;
    return h != null && Number.isFinite(h) && h >= 0 ? h : null;
  }
  if (typeof detent === 'string') {
    const n = Number(detent.slice(0, -1));
    if (!Number.isFinite(n) || n < 0) return null;
    const sheet = ctx.sheetHeight > 0 ? ctx.sheetHeight : 10_000;
    return (Math.min(n, 100) / 100) * sheet;
  }
  if (typeof detent === 'number' && Number.isFinite(detent) && detent >= 0) return detent;
  return null;
}

/**
 * Keeps detents in the given order, dropping any that would resolve at or below
 * the previous one. The native host throws if a later detent is shorter.
 * `content` is omitted until it has been measured, and is passed as a point
 * height so a later shrink cannot invert the list before React re-renders.
 */
export function ascendingSheetDetents(detents: readonly SheetDetent[], ctx: { contentHeight?: number; sheetHeight: number }): SheetDetent[] {
  const out: SheetDetent[] = [];
  let last = -Infinity;
  for (const detent of detents) {
    const resolved = resolveSheetDetent(detent, ctx);
    if (resolved == null || resolved <= last) continue;
    // Pass measured content as points: the native `content` kind re-resolves on
    // every layout and would throw if the body later shrinks below the peek.
    out.push(detent === 'content' ? resolved : detent);
    last = resolved;
  }
  return out;
}

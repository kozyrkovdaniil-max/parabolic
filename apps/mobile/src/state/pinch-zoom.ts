/**
 * Pinch-zoom maths for the Day grid. Pure worklets: the gesture keeps the minute under the
 * fingers, and a single scale of the committed layout is applied mid-gesture (no React render).
 */
export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 3.2;

/** The minute on the grid that sits under a focal point, given the current scroll and zoom. */
export function pinchAnchorMin(scroll: number, focalY: number, gridTop: number, perMinute: number, zoom: number): number {
  'worklet';
  return (scroll + focalY - gridTop) / (perMinute * zoom);
}

/** Scroll that keeps `anchorMin` under the same focal point after the zoom changes. */
export function pinchScrollY(anchorMin: number, perMinute: number, zoom: number, gridTop: number, focalY: number): number {
  'worklet';
  return Math.max(0, anchorMin * perMinute * zoom + gridTop - focalY);
}

export function clampZoom(zoom: number, min?: number, max?: number): number {
  'worklet';
  // Literals, not the module consts: default arguments of ZOOM_MIN/ZOOM_MAX are
  // not captured on the UI runtime ("Property 'ZOOM_MIN' doesn't exist").
  const lo = min ?? 0.6;
  const hi = max ?? 3.2;
  return Math.max(lo, Math.min(hi, zoom));
}

/** scaleY of a grid laid out at `laid`, so it visually matches `live` mid-pinch. */
export function pinchScaleY(live: number, laid: number): number {
  'worklet';
  return live / Math.max(0.001, laid);
}

/** The scale that cancels `pinchScaleY`, so text inside the stretched grid keeps its own shape. */
export function pinchUnscale(live: number, laid: number): number {
  'worklet';
  return laid / Math.max(0.001, live);
}

/**
 * Where text sits in its block during a pinch. In a tall block it hangs from the top edge, and in an ordinary one it stays
 * centred. A scale runs about the centre, so the top case also moves by half of the height it lost.
 */
export function pinchTextTransform(unscale: number, height: number, fromTop: boolean): [{ translateY: number }, { scaleY: number }] {
  'worklet';
  return [{ translateY: fromTop ? (height / 2) * (unscale - 1) : 0 }, { scaleY: unscale }];
}

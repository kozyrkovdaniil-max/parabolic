/** Short blocks are nearly pills; from 28 pt up the corner stays at 11. */
export const BLOCK_RADIUS_K = 0.4;
export const BLOCK_RADIUS_MIN = 2;
export const BLOCK_RADIUS_MAX = 11;

/** Corner radius for a calendar block, from its rendered size. Safe to call from a Reanimated worklet. */
export function blockRadius(width: number, height: number): number {
  'worklet';
  const m = Math.min(Math.max(0, width), Math.max(0, height));
  return Math.max(BLOCK_RADIUS_MIN, Math.min(m * BLOCK_RADIUS_K, BLOCK_RADIUS_MAX));
}

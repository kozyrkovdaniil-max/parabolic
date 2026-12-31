/**
 * Transitions between the main pages. The top (ring, date, week) stays where it is and the glow stays behind; only
 * what is under them changes. Home's blocks lift away and the next page rises into their place, as in the prototype.
 * Every look is a pure function of the pager position, so it follows the finger and reverses exactly.
 *  - Pushed screens (Activity feed, Profile, Settings, task detail) use the platform's own push and swipe-back.
 *  - Search cross-fades; sheets are native sheets. Focus opens itself over the screen it came from (PAR-072).
 */

/** A tap on a tab two pages away: `from` and `to` name the pages, so the one between never shows. Equal when there is none. */
export interface Leap { from: number; to: number }
export const NO_LEAP: Leap = { from: 0, to: 0 };

/** How much of page `index` is here, 0 to 1, while the pager sits at `pos`. Worklet. */
export function presence(pos: number, index: number, leap: Leap) {
  'worklet';
  if (leap.from !== leap.to) {
    const t = Math.max(0, Math.min(1, (pos - leap.from) / (leap.to - leap.from)));
    return index === leap.from ? 1 - t : index === leap.to ? t : 0;
  }
  return Math.max(0, 1 - Math.abs(pos - index));
}

/** How far a page rises into place, and how far away one that is gone is parked, so nothing of it is drawn or touched. */
const RISE = 56;
const PARKED = 4;

/**
 * Style for a page that is `p` here. `lifts` is for Home, whose blocks move and fade by themselves (`blockStyle`).
 * Worklet: call inside useAnimatedStyle.
 */
export function pageStyle(p: number, width: number, lifts = false) {
  'worklet';
  const gone = p <= 0.002;
  return {
    opacity: lifts ? 1 : Math.max(0, Math.min(1, p * 1.6 - 0.45)),
    transform: [{ translateX: gone ? width * PARKED : 0 }, { translateY: lifts || gone ? 0 : (1 - p) * RISE }],
  };
}

/** Block `i` of Home, counted from the top, while Home is `p` here: lower blocks travel further and go a little later. Worklet. */
export function blockStyle(p: number, i: number) {
  'worklet';
  const away = 1 - p;
  return { opacity: Math.max(0, Math.min(1, 1 - (away * 1.9 - i * 0.1))), y: -away * (26 + i * 9) };
}

/** Native-stack animation per route; the default push everywhere except these. */
export const stackAnimation = {
  search: 'fade',
} as const;

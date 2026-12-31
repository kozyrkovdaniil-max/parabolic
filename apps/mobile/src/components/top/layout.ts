/**
 * Where the shared top sits, in points below the status bar. Home has the wordmark over it; on Day and Health the
 * wordmark leaves and everything rises by `lift`. Pages read these so their content starts where the top ends.
 */
export const TOP = {
  brand: 4,
  date: 44,
  dateHeight: 47,
  week: 102,
  weekHeight: 58,
  /** How far the date and the week rise when Home gives way to another page. */
  lift: 42,
} as const;

/** The first point under the week strip, on Home and on the other pages. */
export const HOME_TOP = TOP.week + TOP.weekHeight;
export const PAGE_TOP = HOME_TOP - TOP.lift;
/** The Day view's one line of controls, and where its hours start. */
export const DAY_LINE = { top: PAGE_TOP + 6, height: 34 } as const;
export const DAY_TOP = DAY_LINE.top + DAY_LINE.height + 6;

/** The month card: the weekday line, then a row per week. Rows keep a 44 pt target. */
export const MONTH = { head: 26, row: 44, foot: 6 } as const;
/** How much taller the card is with `weeks` rows showing. */
export const monthExtra = (weeks: number) => MONTH.head + weeks * MONTH.row + MONTH.foot - TOP.weekHeight;

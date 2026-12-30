/**
 * The main pages, left to right: Holding co. (PAR-104, labs builds only), Home, Timeline, then Health (PAR-178). The
 * app opens on Home.
 * Insights is not a page; the readiness ring opens it (Paper: "Round 6c / Readiness stack · motion and map").
 */
import { LABS } from '../state/labs';

export const PAGE = { holding: 0, home: 1, timeline: 2, health: 3 } as const;
export type PageIndex = (typeof PAGE)[keyof typeof PAGE];
/** The rightmost page; the pager clamps to [0, LAST_PAGE]. */
export const LAST_PAGE = PAGE.health;
/** The leftmost page the pager goes to. Page numbers stay the same without labs, so page requests still hold. */
export const FIRST_PAGE: number = LABS ? PAGE.holding : PAGE.home;

/**
 * Pages that use sideways swipes themselves (the Timeline moves between days). On these the pager
 * listens only on a strip at the edge that faces Home, so a swipe from the very edge still goes back.
 */
export const EDGE_ONLY_PAGES: ReadonlySet<number> = new Set([PAGE.timeline]);

/** Width of that strip, in points. */
export const EDGE_WIDTH = 24;

/** The edge that faces Home: Timeline sits right of Home, so its strip is on the left. Health is reached from its tab. */
export const homeEdge = (page: number): 'left' | 'right' => (page > PAGE.home ? 'left' : 'right');

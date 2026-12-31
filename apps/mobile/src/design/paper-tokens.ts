/**
 * Paper tokens: cobalt and amber on cool neutrals (PAR-079), three weights 400/700/800, from the "Parabolic App" Paper file
 * (design tokens hash 6e263eee, PAR-084). Paper keeps the retired indigo, violet, path, priority and tile tokens as aliases
 * so old frames stay bound; they have no counterpart here. Skies live in `home-tokens.ts`, not in Paper.
 *
 * Used by the feed card, feed background and Focus screen. `tokens.ts`, `home-tokens.ts` and
 * `day-tokens.ts` stay the source for the other screens; adopting this layer is a per-screen change.
 *
 * Conversions from Paper: `em` letter-spacing becomes points (em × font size); 8-digit hex
 * (#RRGGBBAA) is valid in React Native and is kept as written.
 */

export const paper = {
  color: {
    bg: '#010207',
    bgFade: '#050A14',
    surfaceGlass: '#070C169E', // cards, week strip, tiles; pair with blur
    surfaceGlassStrong: '#070C1680', // avatar, action button; pair with 8 px blur
    surfaceChip: '#DCE8FF1A', // search pill, chips, page-dot tray
    surfaceSelected: '#DCE8FF29',
    surfaceBadge: '#111C30',
    surfaceSolid: '#18212F', // opaque control surface: search and dots pill, sheet close, search field, toast
    fabFill: '#F7FAFF',
    textPrimary: '#F7FAFF',
    textSecondary: '#A9B8CF',
    textOnSky: '#D5DFEE', // the light words of a headline over the aura; keeps 3:1 at every sky and drift
    textTertiary: '#8799B4', // check contrast over the aurora
    icon: '#CEDBEE',
    grabber: '#DCE8FF99',
    homeIndicator: '#F7FAFFCC',
    dotActive: '#F7FAFFD9',
    dotInactive: '#DCE8FF33',
    accentYellow: '#FFB347', // amber: needs you,
    accentCobalt: '#38A8FF',
    danger: '#FF7D6E',
    // Feed and timeline additions. Event fills were estimated from a raster; prefer `day.block`
    // in day-tokens.ts where the Day screen is concerned.
    eventOutline: '#DCE8FF40',
    sheet: '#0A101C',
    menu: '#0F1724',
    scrim: '#000000A6',
    shadow: '#000000',
    intelFill: '#38A8FF26', // "Why this, why now?" fill
    intelLine: '#38A8FF4D', // "Why this, why now?" border
    // Merged in from the old home and day token sets.
    raised: '#141C2B',
    control: '#1B2536',
    card: 'rgba(7,12,22,0.62)',
    cellSelected: '#242F42',
    dayMuted: 'rgba(220,232,255,0.28)',
    handle: 'rgba(220,232,255,0.6)',
    hairline: 'rgba(220,232,255,0.12)',
    avatar: '#0F1E38',
    gaugeOff: '#161F2E',
    pill: 'rgba(7,12,22,0.86)',
    bufferStripe: 'rgba(220,232,255,0.05)',
    // Tasks done strip: track at 6% ice, planned at 42% cobalt, meetings at 42% ice.
    stripTrack: '#DCE8FF0F',
    stripPlanned: '#38A8FF6B',
    stripMeeting: '#DCE8FF6B',
    dangerFill: '#FF7D6E1F',
    // Estimates chart: the plan line is ice at 32%.
    planLine: '#DCE8FF52',
  },

  /** Sleep phase colours for the Insights night charts. Awake is the same full-strength amber as `accentYellow`. */
  phase: { light: '#9FD6FF', rem: '#38A8FF', deep: '#2F6BFF', awake: '#FFB347' },

  /** Aurora background stops, top-left to bottom-right (CSS 225°). Used at AD alpha with a 50 px blur. */
  aurora: {
    colors: ['#38A8FF', '#0B62E8', '#073A9C', '#031540', '#020408'],
    locations: [0.005, 0.13, 0.3, 0.48, 0.66],
    start: { x: 1, y: 0 },
    end: { x: 0, y: 1 },
  },

  /** FAB ring and glow, 134°. */
  fab: {
    colors: ['#38A8FF', '#0B62E8'],
    locations: [0.175, 1],
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },

  /** Two-stop vertical gradients, top → bottom. */
  gradient: {
    eventDefault: ['#284A90', '#223F7C'],
    eventMeal: ['#17456F', '#143B60'],
    eventWorkout: ['#2C3F96', '#25357D'],
    eventTask: ['#163061', '#13294F'],
    eventFocus: ['#1A59C0', '#174FA9'],
    /** Swipe-right complete confirmation, left → right. */
    success: ['#38A8FF', '#0B62E8', '#073A9C'],
  },

  space: { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxxl: 48 } as const,
  radius: { xs: 4, sm: 12, md: 16, lg: 20, xl: 30, full: 999 } as const,
  opacity: { pressed: 0.7, disabled: 0.4 },
  layout: { screen: 402, content: 370, tile: 180, fab: 48 },

  /** Sizes, line heights and weights from Paper. Font family is the platform system font. */
  type: {
    display: { fontSize: 48, lineHeight: 52, fontWeight: '800' as const, letterSpacing: -1.92 },
    headline: { fontSize: 30, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.9 },
    title: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const, letterSpacing: -0.44 },
    titleSm: { fontSize: 17, lineHeight: 24, fontWeight: '700' as const, letterSpacing: -0.18 },
    bodyLg: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const, letterSpacing: 0 },
    label: { fontSize: 13, lineHeight: 16, fontWeight: '700' as const, letterSpacing: 0 },
    button: { fontSize: 15, lineHeight: 18, fontWeight: '700' as const, letterSpacing: 0.84 },
    caption: { fontSize: 13, lineHeight: 16, fontWeight: '400' as const, letterSpacing: 0 },
    eyebrow: { fontSize: 11, lineHeight: 14, fontWeight: '700' as const, letterSpacing: 1.32 },
  },
} as const;

/**
 * The only font sizes and corner radii screens may use (a test enforces it). Marks under 7 pt, circles
 * and pills (`999`) are exempt from the radius scale; 72 is for the one hero numeral.
 */
export const scale = {
  fontSize: [10, 11, 12, 13, 14, 15, 17, 18, 20, 22, 24, 26, 30, 36, 38, 48, 72],
  radius: [8, 12, 14, 16, 20, 30, 999],
} as const;

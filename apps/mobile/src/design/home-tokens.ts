/**
 * Home screen tokens, measured from the two mockups (402 × 874 pt, iPhone 16 Pro frame).
 * Every value here was read from pixels; when the Figma file is connected these
 * should be replaced by its variables, keeping the same names.
 */
export const home = {
  /** The aura through the day, as [bright, mid, deep, low]. `state/sky.ts` blends these by the sun's position. */
  sky: {
    firstLight: ['#5B7FE8', '#2A55B8', '#122C72', '#071538'],
    morning: ['#5FB2FF', '#2374D6', '#0D3F96', '#041637'],
    midday: ['#4B9BFF', '#1C63CF', '#0D3F96', '#041637'],
    afternoon: ['#4B9BFF', '#1C63CF', '#0D3F96', '#041637'],
    golden: ['#6F8BFF', '#2F5FD0', '#17398F', '#081838'],
    sunset: ['#7C74FF', '#3A50C8', '#1D3088', '#0A1436'],
    blue: ['#4F7DF0', '#1F55C4', '#0D3688', '#041435'],
    night: ['#4B8BFF', '#1A58BC', '#0C3884', '#041433'],
  },
  /** Distances in points from the mockup frame. */
  layout: {
    sideInset: 16,
    gauge: 40,
    gaugeLeft: 16,
    gaugeToDate: 9,
    avatar: 36,
    cardToHandle: 3, // 417 → 422 (render-calibrated)
    handleW: 79,
    handleH: 4,
    handleToDots: 13, // 425 → 438
    dot: 12,
    dotGap: 4,
    dotsToWeather: 30, // 450 → 483 (render-calibrated)
    weatherIcon: 26,
    weatherToGreeting: 27, // icon bottom 518 → greeting cap top ≈ 545
    fab: 52, // the plus button's size; other controls are placed level with it
    fabBottom: 50, // from the screen's bottom edge
  },
  type: {
    date: { fontSize: 38, lineHeight: 47, fontWeight: '600' as const, letterSpacing: -0.8 },
    month: { fontSize: 18, lineHeight: 24, fontWeight: '400' as const, letterSpacing: -0.1 },
    weekday: { fontSize: 10, lineHeight: 12, fontWeight: '600' as const, letterSpacing: 0.2 },
    dayNumber: { fontSize: 17, lineHeight: 20, fontWeight: '600' as const, letterSpacing: -0.1 },
    temperature: { fontSize: 22, fontWeight: '600' as const, letterSpacing: -0.5 },
    location: { fontSize: 14, fontWeight: '400' as const },
    greeting: { fontSize: 26, lineHeight: 34, fontWeight: '400' as const, letterSpacing: -0.3 },
    gauge: { fontSize: 13, fontWeight: '700' as const },
    avatar: { fontSize: 20, fontWeight: '700' as const },
  },
} as const;

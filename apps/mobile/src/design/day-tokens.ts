/**
 * Day screen tokens, measured from the Day mockup (phone screen ≈ 402 pt wide at 1:1).
 * Replace with Figma variables once the file is connected; keep the names.
 */
export const day = {
  /** Block fills, left → right gradient. Chosen by what the block asks of you. */
  block: {
    high: ['#14285C', '#1B3A7E'], // deep work, meetings: bolt
    medium: ['#0E3470', '#134892'],
    low: ['#1A2C44', '#243B5A'], // light/admin: dashed circle
    physical: ['#4A1F2E', '#6A2A3C'], // movement: walking figure
    done: ['#0D1520', '#111B29'],
  },
  chip: {
    // Solid: markers sit in the gutter beside the grid, never over a block.
    inertia_end: { text: '#CEDBEE', border: '#CEDBEE', bg: '#101725' },
    rise: { text: '#CEDBEE', border: '#CEDBEE', bg: '#101725' },
    dip: { text: '#CEDBEE', border: '#CEDBEE', bg: '#101725' },
    wind_down: { text: '#CEDBEE', border: '#CEDBEE', bg: '#101725' },
  },
  /** The Day view's own colours (Paper: "Timeline / Today"). Block fills come from `paper.gradient`. */
  color: {
    hourLabel: '#B0C0DC',
    hourLine: '#AAC8FF16',
    blockBorder: '#AAD2FF3D',
    blockSub: '#FFFFFFBF',
    lockIcon: '#FFFFFF99',
    checkbox: '#FFFFFFCC',
    grip: '#FFFFFF80',
    doneCheck: '#0B1526',
    openFill: '#0C1C38',
    rail: '#FFFFFF1A',
    railPast: '#38A8FF99',
    energyFill: '#4FA3FF66',
    energyLine: '#8CC8FFBF',
  },
  layout: {
    perMinute: 56 / 60, // 56 pt per hour (09 y172 → 18 y676)
    blockLeft: 54,
    blockRight: 10,
    blockRadius: 14, // open window and similar chrome; event blocks use live blockRadius() instead
    shortBlock: 42, // pt; shorter blocks use one compact line, with the start time on the right
    hourLabelLeft: 0,
    hourLabelWidth: 36, // right-aligned, ending 10 pt before the rail
    hourLineLeft: 46,
    gutter: 58, // energy curve lives in x 0…58; the rail sits on its right edge
    rail: 46,
    pillInset: 6,
    pillTop: 3,
    pillHeight: 52,
    menuButton: 38,
    ring: 40,
    daySelectedW: 40,
    daySelectedH: 44,
    chipHeight: 22,
    sunWidth: 32,
  },
} as const;
